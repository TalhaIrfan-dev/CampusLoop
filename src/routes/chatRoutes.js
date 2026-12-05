const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");
const db = require("../config/db");
const { sendChatNotification } = require("../services/emailService");
const router = express.Router();
const privateImageDirectory = path.join(__dirname, "../../storage/chat-images");
fs.mkdirSync(privateImageDirectory, { recursive: true });
const imageUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, callback) => callback(null, privateImageDirectory),
        filename: (_req, file, callback) => {
            const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[file.mimetype];
            callback(null, randomUUID() + ext);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return callback(new Error("Only JPG, PNG, and WEBP images are allowed."));
        callback(null, true);
    }
});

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
        "(SELECT CASE WHEN m.message_type = 'image' THEN 'Image' ELSE m.message_text END FROM messages m WHERE m.conversation_id = c.conversation_id " +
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
        "SELECT m.message_id, m.sender_user_id, m.message_text, m.message_type, m.read_at, m.created_at, u.full_name AS sender_name " +
        "FROM messages m JOIN users u ON u.user_id = m.sender_user_id " +
        "WHERE m.conversation_id = ? ORDER BY m.created_at ASC, m.message_id ASC LIMIT 500",
        [conversationId]
    );
    await db.execute(
        "UPDATE messages SET read_at = CURRENT_TIMESTAMP " +
        "WHERE conversation_id = ? AND sender_user_id <> ? AND read_at IS NULL",
        [conversationId, userId]
    );
    messages.forEach(message => { if (message.message_type === "image") message.image_url = "/messages/" + conversationId + "/images/" + message.message_id; });
    res.render("pages/chat", {
        conversation,
        messages,
        currentUserId: Number(userId)
    });
}));

router.post("/:id/images", imageUpload.single("image"), asyncHandler(async (req, res) => {
    const conversationId = positiveId(req.params.id);
    if (!conversationId) { if (req.file) fs.unlink(req.file.path, () => {}); return res.status(404).json({ error: "Conversation not found." }); }
    if (!req.file) return res.status(400).json({ error: "Choose an image to send." });
    const userId = Number(req.session.user.userId);
    try {
        const [access] = await db.execute("SELECT c.conversation_id FROM conversations c JOIN transactions t ON t.transaction_id = c.transaction_id WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)", [conversationId, userId, userId]);
        if (!access.length) { fs.unlink(req.file.path, () => {}); return res.status(404).json({ error: "Conversation not found." }); }
        const relativePath = "storage/chat-images/" + req.file.filename;
        const [insert] = await db.execute("INSERT INTO messages (conversation_id, sender_user_id, message_text, message_type, image_path) VALUES (?, ?, '', 'image', ?)", [conversationId, userId, relativePath]);
        await db.execute("UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE conversation_id = ?", [conversationId]);
        const [saved] = await db.execute("SELECT m.message_id, m.conversation_id, m.sender_user_id, m.message_text, m.message_type, m.created_at, u.full_name AS sender_name FROM messages m JOIN users u ON u.user_id = m.sender_user_id WHERE m.message_id = ?", [insert.insertId]);
        saved[0].image_url = "/messages/" + conversationId + "/images/" + insert.insertId;
        const io = req.app.get("io"); if (io) io.to("conversation:" + conversationId).emit("message:new", saved[0]);
        const [recipients] = await db.execute(
            "SELECT recipient.full_name AS recipient_name, recipient.email AS recipient_email, " +
            "sender.full_name AS sender_name, t.item_title_snapshot " +
            "FROM conversations c JOIN transactions t ON t.transaction_id = c.transaction_id " +
            "JOIN users sender ON sender.user_id = ? " +
            "JOIN users recipient ON recipient.user_id = CASE WHEN t.buyer_user_id = ? THEN t.seller_user_id ELSE t.buyer_user_id END " +
            "WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
            [userId, userId, conversationId, userId, userId]
        );
        if (recipients.length) void sendChatNotification({
            to: recipients[0].recipient_email,
            recipientName: recipients[0].recipient_name,
            senderName: recipients[0].sender_name,
            itemTitle: recipients[0].item_title_snapshot,
            messageType: "image"
        });
        res.status(201).json({ ok: true, message: saved[0] });
    } catch (error) { fs.unlink(req.file.path, () => {}); throw error; }
}));

router.get("/:conversationId/images/:messageId", asyncHandler(async (req, res) => {
    const conversationId = positiveId(req.params.conversationId); const messageId = positiveId(req.params.messageId);
    if (!conversationId || !messageId) return res.sendStatus(404);
    const userId = Number(req.session.user.userId);
    const [rows] = await db.execute("SELECT m.image_path FROM messages m JOIN conversations c ON c.conversation_id = m.conversation_id JOIN transactions t ON t.transaction_id = c.transaction_id WHERE m.message_id = ? AND m.conversation_id = ? AND m.message_type = 'image' AND (t.buyer_user_id = ? OR t.seller_user_id = ?)", [messageId, conversationId, userId, userId]);
    if (!rows.length) return res.sendStatus(404);
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(path.join(privateImageDirectory, path.basename(rows[0].image_path)));
}));

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "Image size must not exceed 5 MB." });
    if (error.message && error.message.includes("Only JPG, PNG, and WEBP")) return res.status(400).json({ error: error.message });
    next(error);
});

module.exports = router;