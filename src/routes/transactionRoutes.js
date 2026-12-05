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
router.use(requireAuth);

router.get("/", asyncHandler(async (req, res) => {
    const userId = req.session.user.userId;
    const [transactions] = await db.execute(
        "SELECT t.*, buyer.full_name AS buyer_name, seller.full_name AS seller_name " +
        "FROM transactions t JOIN users buyer ON buyer.user_id = t.buyer_user_id " +
        "JOIN users seller ON seller.user_id = t.seller_user_id " +
        "WHERE t.buyer_user_id = ? OR t.seller_user_id = ? ORDER BY t.updated_at DESC",
        [userId, userId]
    );
    res.render("pages/transactions", { transactions });
}));

router.get("/:id", asyncHandler(async (req, res) => {
    const transactionId = positiveId(req.params.id);
    if (!transactionId) return res.status(404).send("Transaction not found.");
    const userId = req.session.user.userId;
    const [rows] = await db.execute(
        "SELECT t.*, buyer.full_name AS buyer_name, seller.full_name AS seller_name " +
        "FROM transactions t JOIN users buyer ON buyer.user_id = t.buyer_user_id " +
        "JOIN users seller ON seller.user_id = t.seller_user_id " +
        "WHERE t.transaction_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
        [transactionId, userId, userId]
    );
    if (!rows.length) return res.status(404).send("Transaction not found.");
    const [history] = await db.execute(
        "SELECT h.*, u.full_name AS changed_by_name FROM transaction_status_history h " +
        "JOIN users u ON u.user_id = h.changed_by_user_id WHERE h.transaction_id = ? ORDER BY h.created_at ASC",
        [transactionId]
    );
    res.render("pages/transaction-detail", {
        transaction: rows[0],
        history,
        isBuyer: Number(rows[0].buyer_user_id) === Number(userId)
    });
}));

router.post("/:id/fulfillment", asyncHandler(async (req, res) => {
    const transactionId = positiveId(req.params.id);
    if (!transactionId) return res.status(404).send("Transaction not found.");
    const method = req.body.fulfillmentMethod;
    if (!["pickup", "delivery"].includes(method)) {
        return res.status(400).send("Choose pickup or delivery.");
    }
    const [rows] = await db.execute(
        "SELECT buyer_user_id, seller_user_id, status FROM transactions WHERE transaction_id = ?",
        [transactionId]
    );
    if (!rows.length) return res.status(404).send("Transaction not found.");
    const transaction = rows[0];
    const userId = Number(req.session.user.userId);
    if (userId !== Number(transaction.buyer_user_id) && userId !== Number(transaction.seller_user_id)) {
        return res.status(403).send("You cannot update this transaction.");
    }
    if (!["pending", "in_progress"].includes(transaction.status)) {
        return res.status(409).send("Fulfillment can no longer be changed.");
    }
    await db.execute(
        "UPDATE transactions SET fulfillment_method = ? WHERE transaction_id = ?",
        [method, transactionId]
    );
    res.redirect("/transactions/" + transactionId);
}));

router.post("/:id/status", asyncHandler(async (req, res) => {
    const transactionId = positiveId(req.params.id);
    if (!transactionId) return res.status(404).send("Transaction not found.");
    const newStatus = req.body.status;
    if (!["in_progress", "completed", "cancelled"].includes(newStatus)) {
        return res.status(400).send("Invalid transaction status.");
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
            "SELECT * FROM transactions WHERE transaction_id = ? FOR UPDATE",
            [transactionId]
        );
        if (!rows.length) throw Object.assign(new Error("Transaction not found."), { status: 404 });
        const transaction = rows[0];
        const userId = Number(req.session.user.userId);
        if (userId !== Number(transaction.buyer_user_id) && userId !== Number(transaction.seller_user_id)) {
            throw Object.assign(new Error("You cannot update this transaction."), { status: 403 });
        }

        const allowed = {
            pending: ["in_progress", "cancelled"],
            in_progress: ["completed", "cancelled"],
            completed: [],
            cancelled: []
        };
        if (!allowed[transaction.status].includes(newStatus)) {
            throw Object.assign(new Error("This status change is not allowed."), { status: 409 });
        }
        if (newStatus === "completed" && userId !== Number(transaction.buyer_user_id)) {
            throw Object.assign(new Error("Only the buyer/requester can confirm completion."), { status: 403 });
        }

        let exchangedListingId = null;
        if (transaction.offer_id) {
            const [offerRows] = await connection.execute(
                "SELECT offered_listing_id FROM offers WHERE offer_id = ?",
                [transaction.offer_id]
            );
            if (offerRows.length) exchangedListingId = offerRows[0].offered_listing_id;
        } else if (transaction.response_id) {
            const [responseRows] = await connection.execute(
                "SELECT offered_listing_id FROM request_responses WHERE response_id = ?",
                [transaction.response_id]
            );
            if (responseRows.length) exchangedListingId = responseRows[0].offered_listing_id;
        }

        await connection.execute("UPDATE transactions SET status = ? WHERE transaction_id = ?", [newStatus, transactionId]);
        await connection.execute(
            "INSERT INTO transaction_status_history (transaction_id, old_status, new_status, changed_by_user_id, note) " +
            "VALUES (?, ?, ?, ?, ?)",
            [transactionId, transaction.status, newStatus, userId,
             String(req.body.note || "").trim().slice(0, 500) || null]
        );

        if (newStatus === "completed") {
            if (transaction.listing_id) {
                const finalStatus = transaction.transaction_type === "sale" ? "sold" :
                    transaction.transaction_type === "exchange" ? "exchanged" : "donated";
                await connection.execute(
                    "UPDATE listings SET status = ? WHERE listing_id = ? AND status = 'reserved'",
                    [finalStatus, transaction.listing_id]
                );
            }
            if (exchangedListingId) {
                await connection.execute(
                    "UPDATE listings SET status = 'exchanged' WHERE listing_id = ? AND status = 'reserved'",
                    [exchangedListingId]
                );
            }
            if (transaction.request_listing_id) {
                await connection.execute(
                    "UPDATE listings SET status = 'fulfilled' WHERE listing_id = ? AND status = 'reserved'",
                    [transaction.request_listing_id]
                );
            }
        } else if (newStatus === "cancelled") {
            const reservedIds = [transaction.listing_id, transaction.request_listing_id, exchangedListingId]
                .filter(Boolean);
            for (const listingId of reservedIds) {
                await connection.execute(
                    "UPDATE listings SET status = 'active' WHERE listing_id = ? AND status = 'reserved'",
                    [listingId]
                );
            }
        }
        await connection.commit();
        res.redirect("/transactions/" + transactionId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}));

router.use((error, req, res, next) => {
    console.error("Transaction workflow error:", error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this transaction.");
});
module.exports = router;
