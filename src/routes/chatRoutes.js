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
    const [conversations] = await db.execute(
        "SELECT c.conversation_id, c.last_message_at, t.transaction_id, t.item_title_snapshot, " +
        "CASE WHEN t.buyer_user_id = ? THEN seller.full_name ELSE buyer.full_name END AS other_name, " +
        "(SELECT m.message_text FROM messages m WHERE m.conversation_id = c.conversation_id " +
        "ORDER BY m.created_at DESC, m.message_id DESC LIMIT 1) AS last_message, " +
        "(SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.conversation_id " +
        "AND m.sender_user_id <> ? AND m.read_at IS NULL) AS unread_count " +
        "FROM conversations c JOIN transactions t ON t.transaction_id = c.transaction_id " +
        "JOIN users buyer ON buyer.user_id = t.buyer_user_id " +
        "JOIN users seller ON seller.user_id = t.seller_user_id " +
        "WHERE t.buyer_user_id = ? OR t.seller_user_id = ? " +
        "ORDER BY COALESCE(c.last_message_at, c.created_at) DESC",
        [userId, userId, userId, userId]
    );
    res.render("pages/messages", { conversations });
}));

router.get("/:id", asyncHandler(async (req, res) => {
    const conversationId = positiveId(req.params.id);
    if (!conversationId) return res.status(404).send("Conversation not found.");
    const userId = req.session.user.userId;
    const [rows] = await db.execute(
        "SELECT c.conversation_id, t.transaction_id, t.item_title_snapshot, t.buyer_user_id, " +
        "t.seller_user_id, buyer.full_name AS buyer_name, seller.full_name AS seller_name " +
        "FROM conversations c JOIN transactions t ON t.transaction_id = c.transaction_id " +
        "JOIN users buyer ON buyer.user_id = t.buyer_user_id " +
        "JOIN users seller ON seller.user_id = t.seller_user_id " +
        "WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
        [conversationId, userId, userId]
    );
    if (!rows.length) return res.status(404).send("Conversation not found.");
    const conversation = rows[0];
    const [messages] = await db.execute(
        "SELECT m.message_id, m.sender_user_id, m.message_text, m.read_at, m.created_at, u.full_name AS sender_name " +
        "FROM messages m JOIN users u ON u.user_id = m.sender_user_id " +
        "WHERE m.conversation_id = ? ORDER BY m.created_at ASC, m.message_id ASC LIMIT 500",
        [conversationId]
    );
    await db.execute(
        "UPDATE messages SET read_at = CURRENT_TIMESTAMP " +
        "WHERE conversation_id = ? AND sender_user_id <> ? AND read_at IS NULL",
        [conversationId, userId]
    );
    res.render("pages/chat", {
        conversation,
        messages,
        currentUserId: Number(userId)
    });
}));

module.exports = router;