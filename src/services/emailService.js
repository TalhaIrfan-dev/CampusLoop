const nodemailer = require("nodemailer");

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

module.exports = {
    sendOfferNotification,
    sendRequestResponseNotification,
    sendChatNotification
};
