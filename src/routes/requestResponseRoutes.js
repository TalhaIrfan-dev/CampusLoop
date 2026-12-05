const express = require("express");
const db = require("../config/db");
const router = express.Router();

function requireAuth(req, res, next) {
    if (!req.session.user) return res.redirect("/login");
    next();
}
function asyncHandler(handler) {
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function positiveId(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}
async function decideResponse(req, res, accept) {
    const responseId = positiveId(req.params.id);
    if (!responseId) return res.status(404).send("Request response not found.");
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        // Lock the request listing first to serialize decisions for its responses.
        const [referenceRows] = await connection.execute(
            "SELECT request_listing_id, offered_listing_id FROM request_responses WHERE response_id = ?",
            [responseId]
        );
        if (!referenceRows.length) throw Object.assign(new Error("Request response not found."), { status: 404 });
        const listingLocks = [referenceRows[0].request_listing_id, referenceRows[0].offered_listing_id]
            .filter(Boolean).map(Number).sort((a, b) => a - b);
        for (const listingId of listingLocks) {
            await connection.execute(
                "SELECT listing_id FROM listings WHERE listing_id = ? FOR UPDATE",
                [listingId]
            );
        }
        const [rows] = await connection.execute(
            "SELECT rr.*, r.user_id AS requester_user_id, r.title AS request_title, " +
            "r.status AS request_status, r.listing_id AS request_id " +
            "FROM request_responses rr JOIN listings r ON r.listing_id = rr.request_listing_id " +
            "WHERE rr.response_id = ? FOR UPDATE",
            [responseId]
        );
        if (!rows.length) throw Object.assign(new Error("Request response not found."), { status: 404 });
        const response = rows[0];
        if (Number(response.requester_user_id) !== Number(req.session.user.userId)) {
            throw Object.assign(new Error("Only the request owner can decide this response."), { status: 403 });
        }
        if (response.status !== "pending") {
            throw Object.assign(new Error("This response has already been decided."), { status: 409 });
        }
        if (!accept) {
            await connection.execute("UPDATE request_responses SET status = 'rejected' WHERE response_id = ?", [responseId]);
            await connection.commit();
            return res.redirect("/requests/" + response.request_id);
        }
        if (response.request_status !== "active") {
            throw Object.assign(new Error("This request is no longer active."), { status: 409 });
        }

        let itemTitle = response.proposed_item_title;
        const offeredListingId = response.offered_listing_id;
        if (offeredListingId) {
            const [items] = await connection.execute(
                "SELECT title, user_id, status, listing_type FROM listings WHERE listing_id = ? FOR UPDATE",
                [offeredListingId]
            );
            if (!items.length || Number(items[0].user_id) !== Number(response.responder_user_id) ||
                items[0].status !== "active" || items[0].listing_type === "request") {
                throw Object.assign(new Error("The offered listing is no longer available."), { status: 409 });
            }
            itemTitle = items[0].title;
            await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [offeredListingId]);
        }

        await connection.execute("UPDATE request_responses SET status = 'accepted' WHERE response_id = ?", [responseId]);
        await connection.execute(
            "UPDATE request_responses SET status = 'cancelled' " +
            "WHERE request_listing_id = ? AND response_id <> ? AND status = 'pending'",
            [response.request_id, responseId]
        );
        await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [response.request_id]);

        const [insert] = await connection.execute(
            "INSERT INTO transactions (response_id, listing_id, request_listing_id, buyer_user_id, seller_user_id, " +
            "transaction_type, item_title_snapshot, agreed_amount, status) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')",
            [responseId, offeredListingId, response.request_id, response.requester_user_id,
             response.responder_user_id, response.fulfillment_type, itemTitle,
             response.fulfillment_type === "sale" ? response.proposed_amount : null]
        );
        await connection.execute(
            "INSERT INTO transaction_status_history (transaction_id, old_status, new_status, changed_by_user_id, note) " +
            "VALUES (?, NULL, 'pending', ?, 'Transaction created from accepted item request response')",
            [insert.insertId, req.session.user.userId]
        );
        await connection.commit();
        return res.redirect("/transactions/" + insert.insertId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

router.post("/request-responses/:id/accept", requireAuth, asyncHandler((req, res) => decideResponse(req, res, true)));
router.post("/request-responses/:id/reject", requireAuth, asyncHandler((req, res) => decideResponse(req, res, false)));

router.use((error, req, res, next) => {
    console.error("Request response error:", error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this response.");
});
module.exports = router;
