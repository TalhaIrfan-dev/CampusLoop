const nodemailer = require("nodemailer");
const db = require("../config/db");

let transporter;

function getTransporter() {
    if (transporter) return transporter;

    const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
        console.warn("SMTP is not configured. Email notifications are disabled until SMTP settings are added to .env.");
        return null;
    }

    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT) || 587,
        secure: String(SMTP_SECURE).toLowerCase() === "true",
        auth: { user: SMTP_USER, pass: SMTP_PASS }
    });
    return transporter;
}

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

async function sendEmail({ to, subject, text, html }) {
    const mailer = getTransporter();
    if (!mailer || !to) return false;

    try {
        await mailer.sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to,
            subject,
            text,
            html
        });
        return true;
    } catch (error) {
        console.error("Email notification failed:", error.message);
        return false;
    }
}

async function sendRegistrationWelcome({ to, recipientName }) {
    const recipient = escapeHtml(recipientName);
    return sendEmail({
        to,
        subject: "Welcome to CampusLoop!",
        text: `Hello ${recipientName},\n\nYour CampusLoop account has been created successfully. Welcome to your campus community marketplace! You can now sign in to explore listings, publish items, make offers, and connect with other students.\n\nThank you for joining CampusLoop.\n\nCampusLoop Team`,
        html: `<p>Hello ${recipient},</p><p>Your CampusLoop account has been created successfully. Welcome to your campus community marketplace!</p><p>You can now sign in to explore listings, publish items, make offers, and connect with other students.</p><p>Thank you for joining CampusLoop.</p><p><strong>CampusLoop Team</strong></p>`
    });
}

async function sendOfferNotification({ to, recipientName, senderName, listingTitle }) {
    const title = escapeHtml(listingTitle);
    const sender = escapeHtml(senderName);
    const recipient = escapeHtml(recipientName);
    return sendEmail({
        to,
        subject: "New offer on your CampusLoop listing",
        text: `Hello ${recipientName},\n\n${senderName} has made an offer on your listing "${listingTitle}". Sign in to CampusLoop to review it.\n\nCampusLoop`,
        html: `<p>Hello ${recipient},</p><p><strong>${sender}</strong> has made an offer on your listing <strong>${title}</strong>.</p><p>Sign in to CampusLoop to review the offer.</p><p>CampusLoop</p>`
    });
}

async function sendRequestResponseNotification({ to, recipientName, senderName, requestTitle }) {
    const title = escapeHtml(requestTitle);
    const sender = escapeHtml(senderName);
    const recipient = escapeHtml(recipientName);
    return sendEmail({
        to,
        subject: "New response to your CampusLoop request",
        text: `Hello ${recipientName},\n\n${senderName} has responded to your request "${requestTitle}". Sign in to CampusLoop to review the response.\n\nCampusLoop`,
        html: `<p>Hello ${recipient},</p><p><strong>${sender}</strong> has responded to your request <strong>${title}</strong>.</p><p>Sign in to CampusLoop to review the response.</p><p>CampusLoop</p>`
    });
}

async function sendChatNotification({ to, recipientName, senderName, itemTitle, messageType }) {
    const recipient = escapeHtml(recipientName);
    const sender = escapeHtml(senderName);
    const item = escapeHtml(itemTitle);
    const description = messageType === "image" ? "sent you an image" : "sent you a new message";
    return sendEmail({
        to,
        subject: "New CampusLoop chat message",
        text: `Hello ${recipientName},\n\n${senderName} ${description} about "${itemTitle}". Sign in to CampusLoop to view the conversation.\n\nCampusLoop`,
        html: `<p>Hello ${recipient},</p><p><strong>${sender}</strong> ${description} about <strong>${item}</strong>.</p><p>Sign in to CampusLoop to view the conversation.</p><p>CampusLoop</p>`
    });
}


async function sendChatNotificationToOtherParticipant({ conversationId, senderId, messageType }) {
    try {
        const [recipients] = await db.execute(
            "SELECT recipient.full_name AS recipient_name, recipient.email AS recipient_email, " +
            "sender.full_name AS sender_name, t.item_title_snapshot " +
            "FROM conversations c JOIN transactions t ON t.transaction_id = c.transaction_id " +
            "JOIN users sender ON sender.user_id = ? " +
            "JOIN users recipient ON recipient.user_id = CASE WHEN t.buyer_user_id = ? THEN t.seller_user_id ELSE t.buyer_user_id END " +
            "WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
            [senderId, senderId, conversationId, senderId, senderId]
        );
        if (!recipients.length) return false;
        const recipient = recipients[0];
        return sendChatNotification({
            to: recipient.recipient_email,
            recipientName: recipient.recipient_name,
            senderName: recipient.sender_name,
            itemTitle: recipient.item_title_snapshot,
            messageType
        });
    } catch (error) {
        console.error("Unable to prepare chat email notification:", error.message);
        return false;
    }
}

module.exports = {
    sendRegistrationWelcome,
    sendOfferNotification,
    sendRequestResponseNotification,
    sendChatNotification,
    sendChatNotificationToOtherParticipant
};
