const db = require("../config/db");

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function validateContact(contact) {
    const method = String(contact && contact.method || "").trim();
    const value = String(contact && contact.value || "").trim();

    if (!["phone", "email"].includes(method)) {
        throw httpError(400, "Choose phone or email as your contact method.");
    }
    if (!value || value.length > 255) {
        throw httpError(400, "Enter valid contact information.");
    }
    if (method === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        throw httpError(400, "Enter a valid email address.");
    }
    if (method === "phone" && !/^\+?[0-9\s()-]{7,20}$/.test(value)) {
        throw httpError(400, "Enter a valid phone number.");
    }
    return { method, value };
}

async function lockRelatedListings(connection, listingIds) {
    const ids = [...new Set(listingIds.filter(Boolean).map(Number))].sort((a, b) => a - b);
    for (const listingId of ids) {
        const [rows] = await connection.execute(
            "SELECT listing_id FROM listings WHERE listing_id = ? FOR UPDATE",
            [listingId]
        );
        if (!rows.length) throw httpError(404, "A related listing no longer exists.");
    }
}

async function createConversation(connection, transactionId) {
    await connection.execute(
        "INSERT INTO conversations (transaction_id) VALUES (?)",
        [transactionId]
    );
}

async function acceptOffer(offerId, actorId, contactInput) {
    const contact = validateContact(contactInput);
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [refs] = await connection.execute(
            "SELECT listing_id, offered_listing_id FROM offers WHERE offer_id = ?",
            [offerId]
        );
        if (!refs.length) throw httpError(404, "Offer not found.");
        await lockRelatedListings(connection, [refs[0].listing_id, refs[0].offered_listing_id]);

        const [rows] = await connection.execute(
            "SELECT o.*, l.user_id AS seller_user_id, l.title AS item_title, " +
            "l.listing_type, l.status AS listing_status " +
            "FROM offers o JOIN listings l ON l.listing_id = o.listing_id " +
            "WHERE o.offer_id = ? FOR UPDATE",
            [offerId]
        );
        if (!rows.length) throw httpError(404, "Offer not found.");
        const offer = rows[0];

        if (Number(offer.seller_user_id) !== Number(actorId)) {
            throw httpError(403, "Only the listing owner can decide this offer.");
        }
        if (Number(offer.buyer_user_id) === Number(actorId)) {
            throw httpError(403, "You cannot accept your own offer.");
        }
        if (offer.status !== "pending" || offer.listing_status !== "active") {
            throw httpError(409, "This offer or listing is no longer available.");
        }
        if (offer.listing_type === "request") {
            throw httpError(400, "Item requests use request responses.");
        }

        if (offer.offered_listing_id) {
            const [items] = await connection.execute(
                "SELECT user_id, status, listing_type FROM listings WHERE listing_id = ? FOR UPDATE",
                [offer.offered_listing_id]
            );
            if (!items.length || Number(items[0].user_id) !== Number(offer.buyer_user_id) ||
                items[0].status !== "active" || items[0].listing_type === "request") {
                throw httpError(409, "The offered exchange listing is no longer available.");
            }
            await connection.execute(
                "UPDATE offers SET status = 'cancelled' WHERE listing_id = ? AND status = 'pending'",
                [offer.offered_listing_id]
            );
            await connection.execute(
                "UPDATE listings SET status = 'reserved' WHERE listing_id = ?",
                [offer.offered_listing_id]
            );
        }

        const transactionType = offer.listing_type === "sell" ? "sale" :
            offer.listing_type === "exchange" ? "exchange" : "donation";

        const [insert] = await connection.execute(
            "INSERT INTO transactions (offer_id, listing_id, buyer_user_id, seller_user_id, " +
            "transaction_type, item_title_snapshot, agreed_amount, contact_method, contact_value, " +
            "contact_provided_by, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
            [offerId, offer.listing_id, offer.buyer_user_id, offer.seller_user_id,
                transactionType, offer.item_title,
                transactionType === "sale" ? offer.proposed_amount : null,
                contact.method, contact.value, actorId]
        );

        await connection.execute(
            "UPDATE listings SET status = 'reserved' WHERE listing_id = ?",
            [offer.listing_id]
        );
        await connection.execute(
            "UPDATE offers SET status = 'accepted' WHERE offer_id = ?",
            [offerId]
        );
        await connection.execute(
            "UPDATE offers SET status = 'cancelled' WHERE listing_id = ? AND offer_id <> ? AND status = 'pending'",
            [offer.listing_id, offerId]
        );
        await connection.execute(
            "INSERT INTO transaction_status_history " +
            "(transaction_id, old_status, new_status, changed_by_user_id, note) " +
            "VALUES (?, NULL, 'pending', ?, 'Transaction created from accepted offer')",
            [insert.insertId, actorId]
        );

        await createConversation(connection, insert.insertId);
        await connection.commit();
        return insert.insertId;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function acceptRequestResponse(responseId, actorId, contactInput) {
    const contact = validateContact(contactInput);
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [refs] = await connection.execute(
            "SELECT request_listing_id, offered_listing_id FROM request_responses WHERE response_id = ?",
            [responseId]
        );
        if (!refs.length) throw httpError(404, "Request response not found.");
        await lockRelatedListings(connection, [refs[0].request_listing_id, refs[0].offered_listing_id]);

        const [rows] = await connection.execute(
            "SELECT rr.*, r.user_id AS requester_user_id, r.title AS request_title, " +
            "r.status AS request_status, r.listing_type AS request_listing_type " +
            "FROM request_responses rr JOIN listings r ON r.listing_id = rr.request_listing_id " +
            "WHERE rr.response_id = ? FOR UPDATE",
            [responseId]
        );
        if (!rows.length) throw httpError(404, "Request response not found.");
        const response = rows[0];

        if (Number(response.requester_user_id) !== Number(actorId)) {
            throw httpError(403, "Only the requester can decide this response.");
        }
        if (Number(response.responder_user_id) === Number(actorId)) {
            throw httpError(403, "You cannot accept your own response.");
        }
        if (response.request_listing_type !== "request") {
            throw httpError(400, "This listing is not an item request.");
        }
        if (response.status !== "pending" || response.request_status !== "active") {
            throw httpError(409, "This request or response is no longer available.");
        }

        let offeredListing = null;
        if (response.offered_listing_id) {
            const [items] = await connection.execute(
                "SELECT * FROM listings WHERE listing_id = ? FOR UPDATE",
                [response.offered_listing_id]
            );
            if (!items.length || Number(items[0].user_id) !== Number(response.responder_user_id) ||
                items[0].status !== "active" || items[0].listing_type === "request") {
                throw httpError(409, "The offered listing is no longer available.");
            }
            offeredListing = items[0];
            await connection.execute(
                "UPDATE offers SET status = 'cancelled' WHERE listing_id = ? AND status = 'pending'",
                [offeredListing.listing_id]
            );
            await connection.execute(
                "UPDATE listings SET status = 'reserved' WHERE listing_id = ?",
                [offeredListing.listing_id]
            );
        }

        const itemTitle = offeredListing ? offeredListing.title : response.proposed_item_title;
        const [insert] = await connection.execute(
            "INSERT INTO transactions (response_id, listing_id, request_listing_id, buyer_user_id, " +
            "seller_user_id, transaction_type, item_title_snapshot, agreed_amount, contact_method, " +
            "contact_value, contact_provided_by, status) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
            [responseId, offeredListing ? offeredListing.listing_id : null,
                response.request_listing_id, response.requester_user_id,
                response.responder_user_id, response.fulfillment_type, itemTitle,
                response.fulfillment_type === "sale" ? response.proposed_amount : null,
                contact.method, contact.value, actorId]
        );

        await connection.execute(
            "UPDATE listings SET status = 'reserved' WHERE listing_id = ?",
            [response.request_listing_id]
        );
        await connection.execute(
            "UPDATE request_responses SET status = 'accepted' WHERE response_id = ?",
            [responseId]
        );
        await connection.execute(
            "UPDATE request_responses SET status = 'cancelled' " +
            "WHERE request_listing_id = ? AND response_id <> ? AND status = 'pending'",
            [response.request_listing_id, responseId]
        );
        await connection.execute(
            "INSERT INTO transaction_status_history " +
            "(transaction_id, old_status, new_status, changed_by_user_id, note) " +
            "VALUES (?, NULL, 'pending', ?, 'Transaction created from accepted item request response')",
            [insert.insertId, actorId]
        );

        await createConversation(connection, insert.insertId);
        await connection.commit();
        return insert.insertId;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function changeTransactionStatus(transactionId, actorId, nextStatus, note = null) {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
            "SELECT * FROM transactions WHERE transaction_id = ? FOR UPDATE",
            [transactionId]
        );
        if (!rows.length) throw httpError(404, "Transaction not found.");
        const transaction = rows[0];

        if (Number(transaction.buyer_user_id) !== Number(actorId) &&
            Number(transaction.seller_user_id) !== Number(actorId)) {
            throw httpError(403, "You are not a participant in this transaction.");
        }

        const transitions = {
            pending: ["in_progress", "cancelled"],
            in_progress: ["completed", "cancelled"],
            completed: [],
            cancelled: []
        };
        if (!transitions[transaction.status].includes(nextStatus)) {
            throw httpError(409, "That transaction status change is not allowed.");
        }
        if (nextStatus === "completed" && Number(transaction.buyer_user_id) !== Number(actorId)) {
            throw httpError(403, "Only the buyer/requester can confirm completion.");
        }

        let offeredListingId = null;
        if (transaction.offer_id) {
            const [offerRows] = await connection.execute(
                "SELECT offered_listing_id FROM offers WHERE offer_id = ?",
                [transaction.offer_id]
            );
            if (offerRows.length) offeredListingId = offerRows[0].offered_listing_id;
        } else if (transaction.response_id) {
            const [responseRows] = await connection.execute(
                "SELECT offered_listing_id FROM request_responses WHERE response_id = ?",
                [transaction.response_id]
            );
            if (responseRows.length) offeredListingId = responseRows[0].offered_listing_id;
        }

        await lockRelatedListings(connection, [
            transaction.listing_id, transaction.request_listing_id, offeredListingId
        ]);

        await connection.execute(
            "UPDATE transactions SET status = ? WHERE transaction_id = ?",
            [nextStatus, transactionId]
        );
        await connection.execute(
            "INSERT INTO transaction_status_history " +
            "(transaction_id, old_status, new_status, changed_by_user_id, note) VALUES (?, ?, ?, ?, ?)",
            [transactionId, transaction.status, nextStatus, actorId, note || null]
        );

        if (nextStatus === "completed") {
            if (transaction.listing_id) {
                const finalStatus = transaction.transaction_type === "sale" ? "sold" :
                    transaction.transaction_type === "exchange" ? "exchanged" : "donated";
                await connection.execute(
                    "UPDATE listings SET status = ? WHERE listing_id = ? AND status = 'reserved'",
                    [finalStatus, transaction.listing_id]
                );
            }
            if (offeredListingId && Number(offeredListingId) !== Number(transaction.listing_id)) {
                await connection.execute(
                    "UPDATE listings SET status = 'exchanged' WHERE listing_id = ? AND status = 'reserved'",
                    [offeredListingId]
                );
            }
            if (transaction.request_listing_id) {
                await connection.execute(
                    "UPDATE listings SET status = 'fulfilled' WHERE listing_id = ? AND status = 'reserved'",
                    [transaction.request_listing_id]
                );
            }
        } else if (nextStatus === "cancelled") {
            const ids = [...new Set([
                transaction.listing_id, transaction.request_listing_id, offeredListingId
            ].filter(Boolean).map(Number))].sort((a, b) => a - b);
            for (const listingId of ids) {
                await connection.execute(
                    "UPDATE listings SET status = 'active' WHERE listing_id = ? AND status = 'reserved'",
                    [listingId]
                );
            }
        }

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = { acceptOffer, acceptRequestResponse, changeTransactionStatus };
