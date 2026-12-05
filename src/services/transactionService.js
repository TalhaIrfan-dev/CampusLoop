const db = require("../config/db");

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function acceptOffer(offerId, actorId) {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [offers] = await connection.execute(
            "SELECT * FROM offers WHERE offer_id = ? FOR UPDATE", [offerId]
        );
        if (!offers.length) throw httpError(404, "Offer not found.");
        const offer = offers[0];

        const [listings] = await connection.execute(
            "SELECT * FROM listings WHERE listing_id = ? FOR UPDATE", [offer.listing_id]
        );
        if (!listings.length) throw httpError(404, "Listing not found.");
        const listing = listings[0];

        if (Number(listing.user_id) !== Number(actorId)) throw httpError(403, "Only the listing owner can decide this offer.");
        if (listing.listing_type === "request") throw httpError(400, "This is an item request, not a marketplace offer.");
        if (listing.status !== "active" || offer.status !== "pending") throw httpError(409, "This listing or offer is no longer available.");
        if (Number(offer.buyer_user_id) === Number(actorId)) throw httpError(400, "You cannot accept your own offer.");

        const transactionType = listing.listing_type === "sell" ? "sale"
            : listing.listing_type === "exchange" ? "exchange" : "donation";
        const [result] = await connection.execute(
            `INSERT INTO transactions
                (offer_id, listing_id, buyer_user_id, seller_user_id, transaction_type,
                 item_title_snapshot, agreed_amount, fulfillment_method, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pickup', 'pending')`,
            [offer.offer_id, listing.listing_id, offer.buyer_user_id, listing.user_id,
             transactionType, listing.title,
             transactionType === "sale" ? offer.proposed_amount : null]
        );

        await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [listing.listing_id]);
        await connection.execute("UPDATE offers SET status = 'accepted' WHERE offer_id = ?", [offer.offer_id]);
        await connection.execute(
            "UPDATE offers SET status = 'cancelled' WHERE listing_id = ? AND offer_id <> ? AND status = 'pending'",
            [listing.listing_id, offer.offer_id]
        );
        await connection.execute(
            `INSERT INTO transaction_status_history
                (transaction_id, old_status, new_status, changed_by_user_id, note)
             VALUES (?, NULL, 'pending', ?, 'Transaction created after offer acceptance.')`,
            [result.insertId, actorId]
        );

        await connection.commit();
        return result.insertId;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function acceptRequestResponse(responseId, actorId) {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [responses] = await connection.execute(
            "SELECT * FROM request_responses WHERE response_id = ? FOR UPDATE", [responseId]
        );
        if (!responses.length) throw httpError(404, "Request response not found.");
        const response = responses[0];

        const [requests] = await connection.execute(
            "SELECT * FROM listings WHERE listing_id = ? FOR UPDATE", [response.request_listing_id]
        );
        if (!requests.length) throw httpError(404, "Item request not found.");
        const request = requests[0];

        if (request.listing_type !== "request") throw httpError(400, "This listing is not an item request.");
        if (Number(request.user_id) !== Number(actorId)) throw httpError(403, "Only the requester can decide responses.");
        if (request.status !== "active" || response.status !== "pending") throw httpError(409, "This request or response is no longer available.");
        if (Number(response.responder_user_id) === Number(actorId)) throw httpError(400, "You cannot accept your own response.");

        let offeredListing = null;
        if (response.response_type === "existing_listing") {
            const [rows] = await connection.execute(
                "SELECT * FROM listings WHERE listing_id = ? FOR UPDATE", [response.offered_listing_id]
            );
            if (!rows.length) throw httpError(404, "The offered listing no longer exists.");
            offeredListing = rows[0];
            if (Number(offeredListing.user_id) !== Number(response.responder_user_id) ||
                offeredListing.status !== "active" || offeredListing.listing_type === "request") {
                throw httpError(409, "The offered listing is no longer available.");
            }
        }

        const title = offeredListing ? offeredListing.title : response.proposed_item_title;
        const [result] = await connection.execute(
            `INSERT INTO transactions
                (response_id, listing_id, request_listing_id, buyer_user_id, seller_user_id,
                 transaction_type, item_title_snapshot, agreed_amount, fulfillment_method, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pickup', 'pending')`,
            [response.response_id, offeredListing ? offeredListing.listing_id : null,
             request.listing_id, request.user_id, response.responder_user_id,
             response.fulfillment_type, title,
             response.fulfillment_type === "sale" ? response.proposed_amount : null]
        );

        await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [request.listing_id]);
        if (offeredListing) {
            await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [offeredListing.listing_id]);
        }
        await connection.execute("UPDATE request_responses SET status = 'accepted' WHERE response_id = ?", [response.response_id]);
        await connection.execute(
            "UPDATE request_responses SET status = 'cancelled' WHERE request_listing_id = ? AND response_id <> ? AND status = 'pending'",
            [request.listing_id, response.response_id]
        );
        await connection.execute(
            `INSERT INTO transaction_status_history
                (transaction_id, old_status, new_status, changed_by_user_id, note)
             VALUES (?, NULL, 'pending', ?, 'Transaction created after item request response acceptance.')`,
            [result.insertId, actorId]
        );

        await connection.commit();
        return result.insertId;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function changeTransactionStatus(transactionId, actorId, nextStatus) {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
            "SELECT * FROM transactions WHERE transaction_id = ? FOR UPDATE", [transactionId]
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
        if (!transitions[transaction.status]?.includes(nextStatus)) {
            throw httpError(409, "That transaction status change is not allowed.");
        }

        await connection.execute(
            "UPDATE transactions SET status = ? WHERE transaction_id = ?",
            [nextStatus, transactionId]
        );

        if (nextStatus === "completed" || nextStatus === "cancelled") {
            const finalListingStatus = nextStatus === "cancelled" ? "active" :
                transaction.transaction_type === "sale" ? "sold" :
                transaction.transaction_type === "exchange" ? "exchanged" : "donated";

            if (transaction.listing_id) {
                await connection.execute(
                    "UPDATE listings SET status = ? WHERE listing_id = ? AND status = 'reserved'",
                    [finalListingStatus, transaction.listing_id]
                );
            }
            if (transaction.request_listing_id) {
                await connection.execute(
                    "UPDATE listings SET status = ? WHERE listing_id = ? AND status = 'reserved'",
                    [nextStatus === "cancelled" ? "active" : "fulfilled", transaction.request_listing_id]
                );
            }
        }

        await connection.execute(
            `INSERT INTO transaction_status_history
                (transaction_id, old_status, new_status, changed_by_user_id, note)
             VALUES (?, ?, ?, ?, ?)`,
            [transactionId, transaction.status, nextStatus, actorId, null]
        );
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = { acceptOffer, acceptRequestResponse, changeTransactionStatus };
