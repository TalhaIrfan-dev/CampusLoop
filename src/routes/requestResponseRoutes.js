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
router.post("/request-responses/:id/accept", requireAuth, asyncHandler(async (req, res) => {
    const responseId = positiveId(req.params.id);
    if (!responseId) return res.status(404).send("Request response not found.");
    const transactionId = await transactionService.acceptRequestResponse(
        responseId, req.session.user.userId,
        { method: req.body.contactMethod, value: req.body.contactValue }
    );
    res.redirect("/transactions/" + transactionId);
}));

router.post("/request-responses/:id/reject", requireAuth, asyncHandler(async (req, res) => {
    const responseId = positiveId(req.params.id);
    if (!responseId) return res.status(404).send("Request response not found.");
    const [rows] = await db.execute(
        "SELECT r.user_id AS requester_user_id, rr.status, rr.request_listing_id FROM request_responses rr JOIN listings r ON r.listing_id = rr.request_listing_id WHERE rr.response_id = ?",
        [responseId]
    );
    if (!rows.length) return res.status(404).send("Request response not found.");
    if (Number(rows[0].requester_user_id) !== Number(req.session.user.userId)) return res.status(403).send("Only the request owner can reject this response.");
    if (rows[0].status !== "pending") return res.status(409).send("This response has already been decided.");
    const [result] = await db.execute(
        "UPDATE request_responses SET status = 'rejected' WHERE response_id = ? AND status = 'pending'",
        [responseId]
    );
    if (!result.affectedRows) return res.status(409).send("This response has already been decided.");
    res.redirect("/requests/" + rows[0].request_listing_id);
}));

router.use((error, req, res, next) => {
    console.error("Request response error:", error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).send(error.status ? error.message : "Unable to process this response.");
});
module.exports = router;