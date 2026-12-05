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
function id(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}
function amount(value) {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 99999999.99 ? number : undefined;
}
// Submit an offer on a sell, exchange, or donation listing.
router.post("/listings/:id/offers", requireAuth, asyncHandler(async (req, res) => {
    const listingId = id(req.params.id);
    if (!listingId) return res.status(404).send("Listing not found.");
    const [rows] = await db.execute(
        "SELECT listing_id, user_id, listing_type, status FROM listings WHERE listing_id = ?",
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

    if (proposedAmount === undefined) return res.status(400).send("Enter a valid amount.");
    if (listing.listing_type === "sell" && proposedAmount === null) {
        return res.status(400).send("Enter your proposed purchase amount.");
    }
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
        "INSERT INTO offers (listing_id, buyer_user_id, proposed_amount, offered_listing_id, offered_item_title, offered_item_description, message) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        [listingId, buyerId,
         listing.listing_type === "sell" ? proposedAmount : null,
         listing.listing_type === "exchange" ? offeredListingId : null,
         listing.listing_type === "exchange" && !offeredListingId ? offeredItemTitle : null,
         listing.listing_type === "exchange" && !offeredListingId ? offeredItemDescription : null,
         message || null]
    );
    res.redirect("/offers/sent?submitted=1");
}));

router.get("/offers/incoming", requireAuth, asyncHandler(async (req, res) => {
    const [offers] = await db.execute(
        "SELECT o.*, l.title AS listing_title, l.listing_type, l.price, " +
        "u.full_name AS buyer_name, ol.title AS offered_listing_title " +
        "FROM offers o JOIN listings l ON l.listing_id = o.listing_id " +
        "JOIN users u ON u.user_id = o.buyer_user_id " +
        "LEFT JOIN listings ol ON ol.listing_id = o.offered_listing_id " +
        "WHERE l.user_id = ? ORDER BY o.created_at DESC",
        [req.session.user.userId]
    );
    res.render("pages/offers", { offers, view: "incoming" });
}));

router.get("/offers/sent", requireAuth, asyncHandler(async (req, res) => {
    const [offers] = await db.execute(
        "SELECT o.*, l.title AS listing_title, l.listing_type, " +
        "u.full_name AS seller_name, ol.title AS offered_listing_title " +
        "FROM offers o JOIN listings l ON l.listing_id = o.listing_id " +
        "JOIN users u ON u.user_id = l.user_id " +
        "LEFT JOIN listings ol ON ol.listing_id = o.offered_listing_id " +
        "WHERE o.buyer_user_id = ? ORDER BY o.created_at DESC",
        [req.session.user.userId]
    );
    res.render("pages/offers", { offers, view: "sent" });
}));

async function decideOffer(req, res, accept) {
    const offerId = id(req.params.id);
    if (!offerId) return res.status(404).send("Offer not found.");
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        // Lock the listing first so concurrent offers on the same item serialize.
        const [referenceRows] = await connection.execute(
            "SELECT listing_id, offered_listing_id FROM offers WHERE offer_id = ?",
            [offerId]
        );
        if (!referenceRows.length) throw Object.assign(new Error("Offer not found."), { status: 404 });
        const listingLocks = [referenceRows[0].listing_id, referenceRows[0].offered_listing_id]
            .filter(Boolean).map(Number).sort((a, b) => a - b);
        for (const listingId of listingLocks) {
            await connection.execute(
                "SELECT listing_id FROM listings WHERE listing_id = ? FOR UPDATE",
                [listingId]
            );
        }
        const [rows] = await connection.execute(
            "SELECT o.*, l.user_id AS seller_user_id, l.title AS item_title, " +
            "l.listing_type, l.status AS listing_status FROM offers o " +
            "JOIN listings l ON l.listing_id = o.listing_id WHERE o.offer_id = ? FOR UPDATE",
            [offerId]
        );
        if (!rows.length) throw Object.assign(new Error("Offer not found."), { status: 404 });
        const offer = rows[0];
        if (Number(offer.seller_user_id) !== Number(req.session.user.userId)) {
            throw Object.assign(new Error("Only the listing owner can decide this offer."), { status: 403 });
        }
        if (offer.status !== "pending") throw Object.assign(new Error("This offer has already been decided."), { status: 409 });

        if (!accept) {
            await connection.execute("UPDATE offers SET status = 'rejected' WHERE offer_id = ?", [offerId]);
            await connection.commit();
            return res.redirect("/offers/incoming");
        }
        if (offer.listing_status !== "active") throw Object.assign(new Error("This listing is no longer available."), { status: 409 });

        const type = offer.listing_type === "sell" ? "sale" :
            offer.listing_type === "exchange" ? "exchange" : "donation";
        if (offer.offered_listing_id) {
            const [offered] = await connection.execute(
                "SELECT user_id, status, listing_type FROM listings WHERE listing_id = ? FOR UPDATE",
                [offer.offered_listing_id]
            );
            if (!offered.length || Number(offered[0].user_id) !== Number(offer.buyer_user_id) ||
                offered[0].status !== "active" || offered[0].listing_type === "request") {
                throw Object.assign(new Error("The offered exchange listing is no longer available."), { status: 409 });
            }
            await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [offer.offered_listing_id]);
        }

        await connection.execute("UPDATE offers SET status = 'accepted' WHERE offer_id = ?", [offerId]);
        await connection.execute(
            "UPDATE offers SET status = 'cancelled' WHERE listing_id = ? AND offer_id <> ? AND status = 'pending'",
            [offer.listing_id, offerId]
        );
        await connection.execute("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [offer.listing_id]);

        const [insert] = await connection.execute(
            "INSERT INTO transactions (offer_id, listing_id, buyer_user_id, seller_user_id, transaction_type, " +
            "item_title_snapshot, agreed_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')",
            [offerId, offer.listing_id, offer.buyer_user_id, offer.seller_user_id, type,
             offer.item_title, type === "sale" ? offer.proposed_amount : null]
        );
        await connection.execute(
            "INSERT INTO transaction_status_history (transaction_id, old_status, new_status, changed_by_user_id, note) " +
            "VALUES (?, NULL, 'pending', ?, 'Transaction created from accepted offer')",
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

router.post("/offers/:id/accept", requireAuth, asyncHandler((req, res) => decideOffer(req, res, true)));
router.post("/offers/:id/reject", requireAuth, asyncHandler((req, res) => decideOffer(req, res, false)));

router.use((error, req, res, next) => {
    console.error("Offer workflow error:", error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this offer.");
});
module.exports = router;
