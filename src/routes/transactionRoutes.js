const express = require("express");
const db = require("../config/db");
const transactionService = require("../services/transactionService");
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
    await transactionService.changeFulfillmentMethod(
        transactionId,
        req.session.user.userId,
        req.body.fulfillmentMethod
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
    await transactionService.changeTransactionStatus(
        transactionId,
        req.session.user.userId,
        newStatus,
        String(req.body.note || "").trim().slice(0, 500)
    );
    res.redirect("/transactions/" + transactionId);
}));

router.use((error, req, res, next) => {
    console.error("Transaction workflow error:", error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this transaction.");
});
module.exports = router;
