const express = require("express");
const db = require("../config/db");
const transactionService = require("../services/transactionService");
const imageUpload = require("../config/imageUpload");
const { sendOfferNotification } = require("../services/emailService");
const router = express.Router();

function requireAuth(req, res, next) {
    if (!req.session.user) return res.redirect("/login");
    next();
}
function asyncHandler(handler) {
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function id(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}
function amount(value) {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 99999999.99 ? number : undefined;
}
router.post("/listings/:id/offers", requireAuth, imageUpload.single("offeredItemImage"), asyncHandler(async (req, res) => {
    const listingId = id(req.params.id);
    if (!listingId) return res.status(404).send("Listing not found.");
    const [rows] = await db.execute(
        "SELECT l.listing_id, l.user_id, l.listing_type, l.status, l.title, u.full_name AS owner_name, u.email AS owner_email " +
        "FROM listings l JOIN users u ON u.user_id = l.user_id WHERE l.listing_id = ?",
        [listingId]
    );
    if (!rows.length || rows[0].status !== "active" || rows[0].listing_type === "request") {
        return res.status(409).send("This listing is not accepting offers.");
    }
    const listing = rows[0];
    const buyerId = Number(req.session.user.userId);
    if (Number(listing.user_id) === buyerId) return res.status(403).send("You cannot make an offer on your own listing.");

    const proposedAmount = amount(req.body.proposedAmount);
    const offeredListingId = id(req.body.offeredListingId);
    const offeredItemTitle = String(req.body.offeredItemTitle || "").trim();
    const offeredItemDescription = String(req.body.offeredItemDescription || "").trim();
    const message = String(req.body.message || "").trim().slice(0, 2000);
    const offeredItemImagePath = req.file ? "/uploads/listings/" + req.file.filename : null;

    if (proposedAmount === undefined) return res.status(400).send("Enter a valid amount.");
    if (listing.listing_type === "sell" && proposedAmount === null) return res.status(400).send("Enter your proposed purchase amount.");
    if (listing.listing_type === "exchange" && !offeredListingId &&
        (!offeredItemTitle || offeredItemTitle.length > 150 || !offeredItemDescription || offeredItemDescription.length > 2000)) {
        return res.status(400).send("Select one of your listings or describe the item you want to exchange.");
    }
    if (listing.listing_type === "exchange" && offeredListingId) {
        const [items] = await db.execute(
            "SELECT user_id, status, listing_type FROM listings WHERE listing_id = ?",
            [offeredListingId]
        );
        if (!items.length || Number(items[0].user_id) !== buyerId ||
            items[0].status !== "active" || items[0].listing_type === "request") {
            return res.status(400).send("Choose one of your own active item listings.");
        }
    }

    await db.execute(
        "INSERT INTO offers (listing_id, buyer_user_id, proposed_amount, offered_listing_id, offered_item_title, offered_item_description, offered_item_image_path, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [listingId, buyerId, listing.listing_type === "sell" ? proposedAmount : null,
            listing.listing_type === "exchange" ? offeredListingId : null,
            listing.listing_type === "exchange" && !offeredListingId ? offeredItemTitle : null,
            listing.listing_type === "exchange" && !offeredListingId ? offeredItemDescription : null,
            listing.listing_type === "exchange" && !offeredListingId ? offeredItemImagePath : null,
            message || null]
    );
    void sendOfferNotification({
        to: listing.owner_email,
        recipientName: listing.owner_name,
        senderName: req.session.user.fullName || req.session.user.name || "A CampusLoop student",
        listingTitle: listing.title
    });
    res.redirect("/offers/sent?submitted=1");
}));

router.get("/offers/incoming", requireAuth, asyncHandler(async (req, res) => {
    const [offers] = await db.execute(
        "SELECT o.*, l.title AS listing_title, l.listing_type, l.price, u.full_name AS buyer_name, ol.title AS offered_listing_title " +
        "FROM offers o JOIN listings l ON l.listing_id = o.listing_id " +
        "JOIN users u ON u.user_id = o.buyer_user_id LEFT JOIN listings ol ON ol.listing_id = o.offered_listing_id " +
        "WHERE l.user_id = ? ORDER BY o.created_at DESC",
        [req.session.user.userId]
    );
    res.render("pages/offers", { offers, view: "incoming" });
}));

router.get("/offers/sent", requireAuth, asyncHandler(async (req, res) => {
    const [offers] = await db.execute(
        "SELECT o.*, l.title AS listing_title, l.listing_type, u.full_name AS seller_name, ol.title AS offered_listing_title " +
        "FROM offers o JOIN listings l ON l.listing_id = o.listing_id " +
        "JOIN users u ON u.user_id = l.user_id LEFT JOIN listings ol ON ol.listing_id = o.offered_listing_id " +
        "WHERE o.buyer_user_id = ? ORDER BY o.created_at DESC",
        [req.session.user.userId]
    );
    res.render("pages/offers", { offers, view: "sent" });
}));

router.post("/offers/:id/accept", requireAuth, asyncHandler(async (req, res) => {
    const offerId = id(req.params.id);
    if (!offerId) return res.status(404).send("Offer not found.");
    const transactionId = await transactionService.acceptOffer(
        offerId, req.session.user.userId,
        { method: req.body.contactMethod, value: req.body.contactValue }
    );
    res.redirect("/transactions/" + transactionId);
}));

router.post("/offers/:id/reject", requireAuth, asyncHandler(async (req, res) => {
    const offerId = id(req.params.id);
    if (!offerId) return res.status(404).send("Offer not found.");
    const [rows] = await db.execute(
        "SELECT l.user_id AS seller_user_id, o.status FROM offers o JOIN listings l ON l.listing_id = o.listing_id WHERE o.offer_id = ?",
        [offerId]
    );
    if (!rows.length) return res.status(404).send("Offer not found.");
    if (Number(rows[0].seller_user_id) !== Number(req.session.user.userId)) return res.status(403).send("Only the listing owner can reject this offer.");
    if (rows[0].status !== "pending") return res.status(409).send("This offer has already been decided.");
    const [result] = await db.execute("UPDATE offers SET status = 'rejected' WHERE offer_id = ? AND status = 'pending'", [offerId]);
    if (!result.affectedRows) return res.status(409).send("This offer has already been decided.");
    res.redirect("/offers/incoming");
}));

router.use((error, req, res, next) => {
    console.error("Offer workflow error:", error);
    if (error.code === "LIMIT_FILE_SIZE") return res.status(400).send("Image size must not exceed 5 MB.");
    if (error.message && error.message.includes("Only JPG, PNG, and WEBP")) return res.status(400).send(error.message);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this offer.");
});
module.exports = router;