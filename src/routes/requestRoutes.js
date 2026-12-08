const express = require("express");
const db = require("../config/db");
const imageUpload = require("../config/imageUpload");
const { sendRequestResponseNotification } = require("../services/emailService");

const router = express.Router();
const CATEGORIES = ["Books", "Electronics", "Study supplies", "Hostel & home", "Other"];
const CONDITIONS = ["Like new", "Good", "Usable"];

function requireAuth(req, res, next) {
    if (!req.session.user) return res.redirect("/login");
    next();
}
function asyncHandler(handler) {
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function positiveId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
function money(value) {
    if (value === undefined || value === null || String(value).trim() === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 99999999.99 ? number : undefined;
}

router.use(requireAuth);

// List active item requests.
router.get("/", asyncHandler(async (req, res) => {
    const search = String(req.query.search || "").trim().slice(0, 100);
    const category = CATEGORIES.includes(req.query.category) ? req.query.category : "";
    const params = [];
    let sql = "SELECT l.listing_id, l.title, l.category, l.`condition`, l.description, " +
        "l.request_budget, l.created_at, u.full_name AS requester_name, u.department " +
        "FROM listings l JOIN users u ON u.user_id = l.user_id " +
        "WHERE l.listing_type = 'request' AND l.status = 'active'";
    if (search) {
        sql += " AND (l.title LIKE ? OR l.description LIKE ? OR l.category LIKE ?)";
        const term = "%" + search + "%";
        params.push(term, term, term);
    }
    if (category) {
        sql += " AND l.category = ?";
        params.push(category);
    }
    sql += " ORDER BY l.created_at DESC";
    const [requests] = await db.execute(sql, params);
    res.render("pages/requests", { requests, search, category, created: req.query.created === "1", isMine: false });
}));

router.get("/mine", asyncHandler(async (req, res) => {
    const [requests] = await db.execute(
        "SELECT listing_id, title, category, \`condition\`, description, request_budget, status, created_at " +
        "FROM listings WHERE user_id = ? AND listing_type = 'request' ORDER BY created_at DESC",
        [req.session.user.userId]
    );
    res.render("pages/requests", {
        requests,
        search: "",
        category: "",
        created: false,
        isMine: true
    });
}));

router.get("/new", (req, res) => res.render("pages/add-request", {
    categories: CATEGORIES,
    conditions: CONDITIONS
}));

// Store requests in listings with listing_type = 'request'.
router.post("/", asyncHandler(async (req, res) => {
    const title = String(req.body.itemTitle || "").trim();
    const category = req.body.category;
    const condition = req.body.condition;
    const description = String(req.body.description || "").trim();
    const budget = money(req.body.requestBudget);
    if (!title || title.length > 150 || !CATEGORIES.includes(category) ||
        !CONDITIONS.includes(condition) || !description || description.length > 2000 ||
        budget === undefined) {
        return res.status(400).send("Please provide valid request details. Budget is optional and cannot be negative.");
    }
    await db.execute(
        "INSERT INTO listings (user_id, title, category, `condition`, description, listing_type, request_budget) " +
        "VALUES (?, ?, ?, ?, ?, 'request', ?)",
        [req.session.user.userId, title, category, condition, description, budget]
    );
    res.redirect("/requests?created=1");
}));

// View a request. Its owner can review all incoming responses.
router.get("/:id", asyncHandler(async (req, res) => {
    const requestId = positiveId(req.params.id);
    if (!requestId) return res.status(404).send("Request not found.");
    const [rows] = await db.execute(
        "SELECT l.*, u.full_name AS requester_name, u.department " +
        "FROM listings l JOIN users u ON u.user_id = l.user_id " +
        "WHERE l.listing_id = ? AND l.listing_type = 'request'",
        [requestId]
    );
    if (!rows.length) return res.status(404).send("Request not found.");
    const request = rows[0];
    const isOwner = Number(request.user_id) === Number(req.session.user.userId);
    if (request.status !== "active" && !isOwner) return res.status(404).send("This request is no longer active.");

    let responses = [];
    let myListings = [];
    if (isOwner) {
        const [responseRows] = await db.execute(
            "SELECT rr.*, u.full_name AS responder_name, l.title AS offered_listing_title " +
            "FROM request_responses rr JOIN users u ON u.user_id = rr.responder_user_id " +
            "LEFT JOIN listings l ON l.listing_id = rr.offered_listing_id " +
            "WHERE rr.request_listing_id = ? ORDER BY rr.created_at DESC",
            [requestId]
        );
        responses = responseRows;
    } else {
        const [listingRows] = await db.execute(
            "SELECT listing_id, title FROM listings WHERE user_id = ? AND status = 'active' " +
            "AND listing_type IN ('sell', 'exchange', 'donate') ORDER BY created_at DESC",
            [req.session.user.userId]
        );
        myListings = listingRows;
    }
    res.render("pages/request-detail", { request, responses, myListings, isOwner });
}));

// Respond with an existing listing or a proposed item.
router.post("/:id/respond", imageUpload.single("proposedItemImage"), asyncHandler(async (req, res) => {
    const requestId = positiveId(req.params.id);
    if (!requestId) return res.status(404).send("Request not found.");
    const [requests] = await db.execute(
        "SELECT l.listing_id, l.user_id, l.status, l.title, u.full_name AS owner_name, u.email AS owner_email " +
        "FROM listings l JOIN users u ON u.user_id = l.user_id WHERE l.listing_id = ? AND l.listing_type = 'request'",
        [requestId]
    );
    if (!requests.length || requests[0].status !== "active") {
        return res.status(409).send("This request is no longer accepting responses.");
    }
    if (Number(requests[0].user_id) === Number(req.session.user.userId)) {
        return res.status(403).send("You cannot respond to your own request.");
    }

    const responseType = req.body.responseType;
    const fulfillmentType = req.body.fulfillmentType;
    const offeredListingId = responseType === "existing_listing" ? positiveId(req.body.offeredListingId) : null;
    const proposedTitle = String(req.body.proposedItemTitle || "").trim();
    const proposedDescription = String(req.body.proposedItemDescription || "").trim();
    const proposedCondition = req.body.proposedItemCondition;
    const proposedAmount = money(req.body.proposedAmount);
    const message = String(req.body.message || "").trim().slice(0, 2000);
    const proposedItemImagePath = req.file ? "/uploads/listings/" + req.file.filename : null;

    if (!["existing_listing", "proposed_item"].includes(responseType) ||
        !["sale", "exchange", "donation"].includes(fulfillmentType) || proposedAmount === undefined) {
        return res.status(400).send("Invalid response details.");
    }
    if (fulfillmentType === "sale" && proposedAmount === null) {
        return res.status(400).send("Enter the proposed sale amount.");
    }
    if (responseType === "existing_listing" && !offeredListingId) {
        return res.status(400).send("Select one of your existing listings.");
    }
    if (responseType === "proposed_item" &&
        (!proposedTitle || proposedTitle.length > 150 || !proposedDescription ||
         proposedDescription.length > 2000 || !CONDITIONS.includes(proposedCondition))) {
        return res.status(400).send("Provide the proposed item's title, description, and condition.");
    }
    if (offeredListingId) {
        const [items] = await db.execute(
            "SELECT user_id, status, listing_type FROM listings WHERE listing_id = ?",
            [offeredListingId]
        );
        if (!items.length || Number(items[0].user_id) !== Number(req.session.user.userId) ||
            items[0].status !== "active" || items[0].listing_type === "request") {
            return res.status(400).send("Choose one of your own active item listings.");
        }
    }
    await db.execute(
        "INSERT INTO request_responses " +
        "(request_listing_id, responder_user_id, response_type, offered_listing_id, " +
        "proposed_item_title, proposed_item_description, proposed_item_condition, proposed_item_image_path, " +
        "fulfillment_type, proposed_amount, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [requestId, req.session.user.userId, responseType, offeredListingId,
         responseType === "proposed_item" ? proposedTitle : null,
         responseType === "proposed_item" ? proposedDescription : null,
         responseType === "proposed_item" ? proposedCondition : null,
         responseType === "proposed_item" ? proposedItemImagePath : null,
         fulfillmentType, fulfillmentType === "sale" ? proposedAmount : null, message || null]
    );
    void sendRequestResponseNotification({
        to: requests[0].owner_email,
        recipientName: requests[0].owner_name,
        senderName: req.session.user.fullName || "A CampusLoop student",
        requestTitle: requests[0].title
    });
    res.redirect("/requests/" + requestId + "?responded=1");
}));

router.use((error, req, res, next) => {
    console.error("Item request error:", error);
    if (error.code === "LIMIT_FILE_SIZE") return res.status(400).send("Image size must not exceed 5 MB.");
    if (error.message && error.message.includes("Only JPG, PNG, and WEBP")) return res.status(400).send(error.message);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this item request.");
});

module.exports = router;
