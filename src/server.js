require("dotenv").config();

const express = require("express");
const bcrypt = require("bcrypt");
const http = require("http");
const { Server } = require("socket.io");
const session = require("express-session");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

const signupRouter = require("./signup");
const loginRouter = require("./login");
const db = require("./config/db");
const { sendChatNotificationToOtherParticipant } = require("./services/emailService");
const requestRouter = require("./routes/requestRoutes");
const offerRouter = require("./routes/offerRoutes");
const transactionRouter = require("./routes/transactionRoutes");
const requestResponseRouter = require("./routes/requestResponseRoutes");
const chatRouter = require("./routes/chatRoutes");

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;
const uploadDirectory = path.join(__dirname, "../public/uploads/listings");

fs.mkdirSync(uploadDirectory, { recursive: true });

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "../public")));
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "../views"));

const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: false, // Set true when deployed behind HTTPS.
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000
    }
});
app.use(sessionMiddleware);

app.use((req, res, next) => {
    res.locals.isLoggedIn = Boolean(req.session.user);
    res.locals.currentUser = req.session.user || null;
    next();
});

app.use("/auth/register", signupRouter);
app.use("/auth/login", loginRouter);
app.use("/requests", requestRouter);
app.use("/", offerRouter);
app.use("/", requestResponseRouter);
app.use("/transactions", transactionRouter);
app.use("/messages", chatRouter);

app.post("/auth/logout", (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error("Logout error:", error);
            return res.status(500).send("Unable to log out.");
        }
        res.clearCookie("connect.sid");
        return res.redirect("/");
    });
});

function requireAuth(req, res, next) {
    if (!req.session.user) return res.redirect("/login");
    next();
}

const allowedCategories = [
    "Books", "Electronics", "Study supplies", "Hostel & home", "Other"
];
const allowedConditions = ["Like new", "Good", "Usable"];
const allowedListingTypes = ["sell", "exchange", "donate"];
const allowedSizes = ["Small", "Medium", "Large", "Extra large"];

const storage = multer.diskStorage({
    destination: (req, file, callback) => callback(null, uploadDirectory),
    filename: (req, file, callback) => {
        const extensions = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };
        callback(null, randomUUID() + extensions[file.mimetype]);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, callback) => {
        const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
        if (!allowedTypes.includes(file.mimetype)) {
            return callback(new Error("Only JPG, PNG, and WEBP images are allowed."));
        }
        callback(null, true);
    }
});

function removeUploadedFile(file) {
    if (file && file.path && fs.existsSync(file.path)) {
        fs.unlink(file.path, (error) => {
            if (error) console.error("Unable to remove uploaded file:", error);
        });
    }
}

function removeListingImage(imagePath) {
    if (!imagePath || !imagePath.startsWith("/uploads/listings/")) return;
    const filename = path.basename(imagePath);
    const absolutePath = path.join(uploadDirectory, filename);
    if (fs.existsSync(absolutePath)) {
        fs.unlink(absolutePath, (error) => {
            if (error) console.error("Unable to remove listing image:", error);
        });
    }
}

function validateListingInput(body) {
    const title = (body.itemTitle || "").trim();
    const category = body.category;
    const condition = body.condition;
    const description = (body.description || "").trim();
    const listingType = body.listingType;
    const wantedItemDescription = String(body.wantedItemDescription || "").trim();

    if (!title || !category || !condition || !description || !listingType) {
        return { error: "Please complete all required fields." };
    }
    if (title.length > 150) return { error: "Item title must be 150 characters or fewer." };
    if (description.length > 2000) return { error: "Description must be 2000 characters or fewer." };
    if (wantedItemDescription.length > 2000) return { error: "Wanted-item description must be 2000 characters or fewer." };
    if (!allowedCategories.includes(category)) return { error: "Invalid item category." };
    if (!allowedConditions.includes(condition)) return { error: "Invalid item condition." };
    if (!allowedListingTypes.includes(listingType)) return { error: "Invalid listing type." };

    let itemPrice = null;
    if (body.price !== undefined && String(body.price).trim() !== "") {
        itemPrice = Number(body.price);
        if (!Number.isFinite(itemPrice) || itemPrice < 0 || itemPrice > 99999999.99) {
            return { error: "Please enter a valid item price." };
        }
    }
    if (listingType !== "sell") itemPrice = null;

    let itemWeight = null;
    if (body.weightKg !== undefined && String(body.weightKg).trim() !== "") {
        itemWeight = Number(body.weightKg);
        if (!Number.isFinite(itemWeight) || itemWeight < 0) {
            return { error: "Please enter a valid item weight." };
        }
    }

    const itemSize = body.itemSize || null;
    if (itemSize && !allowedSizes.includes(itemSize)) {
        return { error: "Invalid item size." };
    }

    return {
        values: {
            title, category, condition, description, listingType,
            itemPrice, itemWeight, itemSize,
            fragile: body.isFragile === "yes"
        }
    };
}

// Public pages
app.get("/", (req, res) => res.render("pages/home"));
app.get("/login", (req, res) => {
    const loginEmail = req.session.loginEmail || "";

    // Use the saved email only once; the password is never stored in the session.
    delete req.session.loginEmail;

    res.render("pages/login", {
        loginError: req.query.error === "invalid",
        loginEmail
    });
});
app.get("/signup", (req, res) => res.render("pages/signup"));

// Marketplace: search, filters and sorting are all handled with parameterized SQL.
app.get("/marketplace", async (req, res) => {
    try {
        const search = String(req.query.search || "").trim().slice(0, 100);
        const category = allowedCategories.includes(req.query.category) ? req.query.category : "";
        const listingType = allowedListingTypes.includes(req.query.listingType) ? req.query.listingType : "";
        const condition = allowedConditions.includes(req.query.condition) ? req.query.condition : "";

        const sortOptions = {
            newest: "l.created_at DESC",
            price_asc: "l.price IS NULL ASC, l.price ASC, l.created_at DESC",
            price_desc: "l.price IS NULL ASC, l.price DESC, l.created_at DESC"
        };
        const sort = Object.prototype.hasOwnProperty.call(sortOptions, req.query.sort)
            ? req.query.sort
            : "newest";

        const conditions = ["l.status = 'active'", "l.listing_type <> 'request'"];
        const parameters = [];

        if (search) {
            conditions.push("(l.title LIKE ? OR l.description LIKE ? OR l.category LIKE ?)");
            const searchTerm = `%${search}%`;
            parameters.push(searchTerm, searchTerm, searchTerm);
        }
        if (category) {
            conditions.push("l.category = ?");
            parameters.push(category);
        }
        if (listingType) {
            conditions.push("l.listing_type = ?");
            parameters.push(listingType);
        }
        if (condition) {
            conditions.push("l.`condition` = ?");
            parameters.push(condition);
        }

        const sql = `
            SELECT
                l.listing_id, l.title, l.category, l.\`condition\`,
                l.description, l.listing_type, l.price, l.weight_kg,
                l.item_size, l.is_fragile, l.image_path, l.wanted_item_description, l.wanted_item_image_path, l.status, l.created_at,
                u.full_name AS seller_name, u.department AS seller_department
            FROM listings l
            INNER JOIN users u ON u.user_id = l.user_id
            WHERE ${conditions.join(" AND ")}
            ORDER BY ${sortOptions[sort]}
        `;

        const [listings] = await db.execute(sql, parameters);

        res.render("pages/marketplace", {
            listings,
            filters: { search, category, listingType, condition, sort },
            resultCount: listings.length,
            listingCreated: req.query.listing === "created"
        });
    } catch (error) {
        console.error("Marketplace error:", error);
        res.status(500).send("Unable to load marketplace listings.");
    }
});

// Product detail page: the URL identifies one real listing.
app.get("/product-detail/:id", async (req, res) => {
    const listingId = Number(req.params.id);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        return res.status(404).send("Listing not found.");
    }

    try {
        const [rows] = await db.execute(
            `SELECT
                l.listing_id, l.user_id, l.title, l.category, l.\`condition\`,
                l.description, l.listing_type, l.price, l.weight_kg,
                l.item_size, l.is_fragile, l.image_path, l.status, l.created_at,
                u.full_name AS seller_name, u.email AS seller_email,
                u.department AS seller_department, u.student_id
             FROM listings l
             INNER JOIN users u ON u.user_id = l.user_id
             WHERE l.listing_id = ?`,
            [listingId]
        );

        if (rows.length === 0) return res.status(404).send("Listing not found.");

        const listing = rows[0];
        if (listing.status !== "active" && (!req.session.user ||
            req.session.user.userId !== listing.user_id)) {
            return res.status(404).send("This listing is no longer available.");
        }

        let myListings = [];
        if (req.session.user && Number(req.session.user.userId) !== Number(listing.user_id)) {
            const [ownedListings] = await db.execute(
                "SELECT listing_id, title FROM listings WHERE user_id = ? AND status = 'active' " +
                "AND listing_type IN ('sell', 'exchange', 'donate') ORDER BY created_at DESC",
                [req.session.user.userId]
            );
            myListings = ownedListings;
        }

        res.render("pages/product-detail", { listing, myListings });
    } catch (error) {
        console.error("Product detail error:", error);
        res.status(500).send("Unable to load product details.");
    }
});

// Private student dashboard
app.get("/dashboard", requireAuth, async (req, res) => {
    try {
        const [students] = await db.execute(
            `SELECT user_id, full_name, email, student_id, department, created_at
             FROM users WHERE user_id = ?`,
            [req.session.user.userId]
        );

        if (students.length === 0) {
            return req.session.destroy(() => res.redirect("/login"));
        }

        const [listings] = await db.execute(
            `SELECT listing_id, title, category, listing_type, price,
                    image_path, status, created_at
             FROM listings
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT 5`,
            [req.session.user.userId]
        );

        const userId = req.session.user.userId;
        const [[activeListingRow]] = await db.execute(
            "SELECT COUNT(*) AS total FROM listings WHERE user_id = ? AND status = 'active' AND listing_type <> 'request'",
            [userId]
        );
        const [[incomingOfferRow]] = await db.execute(
            "SELECT COUNT(*) AS total FROM offers o JOIN listings l ON l.listing_id = o.listing_id WHERE l.user_id = ? AND o.status = 'pending'",
            [userId]
        );
        const [[sentOfferRow]] = await db.execute(
            "SELECT COUNT(*) AS total FROM offers WHERE buyer_user_id = ? AND status = 'pending'",
            [userId]
        );
        const [[completedRow]] = await db.execute(
            "SELECT COUNT(*) AS total FROM transactions WHERE (buyer_user_id = ? OR seller_user_id = ?) AND status = 'completed'",
            [userId, userId]
        );
        const [[reusedRow]] = await db.execute(
            "SELECT COUNT(*) AS total FROM listings WHERE user_id = ? AND status IN ('sold', 'exchanged', 'donated', 'fulfilled')",
            [userId]
        );
        const [recentTransactions] = await db.execute(
            "SELECT transaction_id, item_title_snapshot, transaction_type, status, updated_at " +
            "FROM transactions WHERE buyer_user_id = ? OR seller_user_id = ? " +
            "ORDER BY updated_at DESC LIMIT 5",
            [userId, userId]
        );
        const stats = {
            activeListings: activeListingRow.total,
            activeOffers: incomingOfferRow.total + sentOfferRow.total,
            completed: completedRow.total,
            reused: reusedRow.total
        };
        const passwordMessages = {
            changed: req.query.password === "changed" ? "Your password has been changed successfully." : "",
            current: req.query.password === "current" ? "Your current password is incorrect." : "",
            invalid: req.query.password === "invalid" ? "Use a new password between 8 and 72 UTF-8 bytes." : "",
            mismatch: req.query.password === "mismatch" ? "The new password and confirmation do not match." : "",
            same: req.query.password === "same" ? "Your new password must be different from your current password." : "",
            failed: req.query.password === "failed" ? "Unable to change your password. Please try again." : ""
        };
        res.render("pages/dashboard", { student: students[0], listings, stats, recentTransactions, passwordMessages });
    } catch (error) {
        console.error("Dashboard error:", error);
        res.status(500).send("Unable to load your dashboard.");
    }
});

// Change password: verify the current password before replacing its bcrypt hash.
app.post("/profile/change-password", requireAuth, async (req, res) => {
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    const confirmPassword = String(req.body.confirmPassword || "");

    if (!currentPassword || !newPassword ||
        Buffer.byteLength(newPassword, "utf8") < 8 ||
        Buffer.byteLength(newPassword, "utf8") > 72) {
        return res.redirect("/dashboard?password=invalid");
    }
    if (newPassword !== confirmPassword) {
        return res.redirect("/dashboard?password=mismatch");
    }

    try {
        const [users] = await db.execute(
            "SELECT password_hash FROM users WHERE user_id = ?",
            [req.session.user.userId]
        );
        if (!users.length) {
            return req.session.destroy(() => res.redirect("/login"));
        }

        const currentMatches = await bcrypt.compare(currentPassword, users[0].password_hash);
        if (!currentMatches) {
            return res.redirect("/dashboard?password=current");
        }
        if (await bcrypt.compare(newPassword, users[0].password_hash)) {
            return res.redirect("/dashboard?password=same");
        }

        const newPasswordHash = await bcrypt.hash(newPassword, 12);
        const [update] = await db.execute(
            "UPDATE users SET password_hash = ? WHERE user_id = ?",
            [newPasswordHash, req.session.user.userId]
        );
        if (update.affectedRows !== 1) {
            return res.redirect("/dashboard?password=failed");
        }

        return res.redirect("/dashboard?password=changed");
    } catch (error) {
        console.error("Change password error:", error);
        return res.redirect("/dashboard?password=failed");
    }
});

// Student profile: view and update only the authenticated student's own account.
app.get("/profile", requireAuth, async (req, res) => {
    try {
        const [rows] = await db.execute(
            "SELECT user_id, full_name, email, student_id, department, created_at FROM users WHERE user_id = ?",
            [req.session.user.userId]
        );
        if (rows.length === 0) {
            return req.session.destroy(() => res.redirect("/login"));
        }

        const messages = {
            updated: req.query.updated === "1" ? "Your profile has been updated successfully." : "",
            invalid: req.query.error === "invalid" ? "Please complete all fields with valid information." : "",
            duplicateEmail: req.query.error === "email" ? "That email address is already in use." : "",
            duplicateStudentId: req.query.error === "student-id" ? "That student ID is already in use." : ""
        };
        res.render("pages/profile", { student: rows[0], messages });
    } catch (error) {
        console.error("Profile page error:", error);
        res.status(500).send("Unable to load your profile.");
    }
});

app.post("/profile/edit", requireAuth, async (req, res) => {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const studentId = String(req.body.studentId || "").trim();
    const department = String(req.body.department || "").trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!fullName || fullName.length > 100 ||
        !emailPattern.test(email) || email.length > 255 ||
        !studentId || studentId.length > 50 ||
        !department || department.length > 100) {
        return res.redirect("/profile?error=invalid");
    }

    try {
        const [duplicates] = await db.execute(
            "SELECT email, student_id FROM users WHERE (email = ? OR student_id = ?) AND user_id <> ?",
            [email, studentId, req.session.user.userId]
        );
        if (duplicates.some(user => user.email === email)) {
            return res.redirect("/profile?error=email");
        }
        if (duplicates.some(user => user.student_id === studentId)) {
            return res.redirect("/profile?error=student-id");
        }

        const [result] = await db.execute(
            "UPDATE users SET full_name = ?, email = ?, student_id = ?, department = ? WHERE user_id = ?",
            [fullName, email, studentId, department, req.session.user.userId]
        );
        if (result.affectedRows !== 1) {
            return res.status(404).send("Student account not found.");
        }

        // Keep the authenticated session consistent with the updated database record.
        req.session.user.fullName = fullName;
        req.session.user.email = email;
        req.session.save(error => {
            if (error) {
                console.error("Profile session update error:", error);
                return res.status(500).send("Profile saved, but the session could not be refreshed. Please log in again.");
            }
            return res.redirect("/profile?updated=1");
        });
    } catch (error) {
        console.error("Profile update error:", error);
        if (error.code === "ER_DUP_ENTRY") {
            return res.redirect("/profile?error=email");
        }
        res.status(500).send("Unable to update your profile.");
    }
});

// Add listing
app.get("/add-listing", requireAuth, (req, res) => res.render("pages/add-listing"));

app.post("/add-listing", requireAuth, upload.fields([{ name: "itemImage", maxCount: 1 }, { name: "wantedItemImage", maxCount: 1 }]), async (req, res) => {
    const validation = validateListingInput(req.body);
    if (validation.error) {
        (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
        return res.status(400).send(validation.error);
    }

    const v = validation.values;
    const itemImageFile = req.files?.itemImage?.[0];
    const wantedImageFile = req.files?.wantedItemImage?.[0];
    const imagePath = itemImageFile ? `/uploads/listings/${itemImageFile.filename}` : null;
    const wantedImagePath = v.listingType === "exchange" && wantedImageFile ? `/uploads/listings/${wantedImageFile.filename}` : null;

    try {
        await db.execute(
            `INSERT INTO listings
                (user_id, title, category, \`condition\`, description, listing_type,
                 price, weight_kg, item_size, is_fragile, image_path, wanted_item_description, wanted_item_image_path)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.session.user.userId, v.title, v.category, v.condition,
                v.description, v.listingType, v.itemPrice, v.itemWeight,
                v.itemSize, v.fragile, imagePath,
                v.listingType === "exchange" ? (v.wantedItemDescription || null) : null, wantedImagePath
            ]
        );
        return res.redirect("/marketplace?listing=created");
    } catch (error) {
        console.error("Create listing error:", error);
        (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
        return res.status(500).send("Something went wrong while publishing your listing.");
    }
});

// View only the logged-in student's own listings.
app.get("/my-listings", requireAuth, async (req, res) => {
    try {
        const [listings] = await db.execute(
            `SELECT listing_id, title, category, \`condition\`, listing_type,
                    price, request_budget, image_path, status, created_at
             FROM listings
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.session.user.userId]
        );
        res.render("pages/my-listings", { listings });
    } catch (error) {
        console.error("My listings error:", error);
        res.status(500).send("Unable to load your listings.");
    }
});

// Edit form. Ownership is checked before showing the form.
app.get("/my-listings/:id/edit", requireAuth, async (req, res) => {
    const listingId = Number(req.params.id);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        return res.status(404).send("Listing not found.");
    }

    try {
        const [rows] = await db.execute(
            "SELECT * FROM listings WHERE listing_id = ? AND user_id = ? AND status = 'active'",
            [listingId, req.session.user.userId]
        );
        if (rows.length === 0) return res.status(404).send("Listing not found.");
        res.render("pages/edit-listing", { listing: rows[0] });
    } catch (error) {
        console.error("Edit listing page error:", error);
        res.status(500).send("Unable to open listing for editing.");
    }
});

// Update only a listing owned by the current student.
app.post("/my-listings/:id/edit", requireAuth, upload.fields([{ name: "itemImage", maxCount: 1 }, { name: "wantedItemImage", maxCount: 1 }]), async (req, res) => {
    const listingId = Number(req.params.id);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
        return res.status(404).send("Listing not found.");
    }

    const validation = validateListingInput(req.body);
    if (validation.error) {
        (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
        return res.status(400).send(validation.error);
    }

    try {
        const [existingRows] = await db.execute(
            "SELECT image_path, wanted_item_image_path, status FROM listings WHERE listing_id = ? AND user_id = ?",
            [listingId, req.session.user.userId]
        );
        if (existingRows.length === 0) {
            (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
            return res.status(404).send("Listing not found.");
        }
        if (existingRows[0].status !== "active") {
            (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
            return res.status(409).send("Only active listings can be edited.");
        }

        const v = validation.values;
        const itemImageFile = req.files?.itemImage?.[0];
        const wantedImageFile = req.files?.wantedItemImage?.[0];
        const imagePath = itemImageFile ? `/uploads/listings/${itemImageFile.filename}` : existingRows[0].image_path;
        const wantedImagePath = v.listingType !== "exchange" ? null :
            wantedImageFile ? `/uploads/listings/${wantedImageFile.filename}` : existingRows[0].wanted_item_image_path;

        await db.execute(
            `UPDATE listings
             SET title = ?, category = ?, \`condition\` = ?, description = ?,
                 listing_type = ?, price = ?, weight_kg = ?, item_size = ?,
                 is_fragile = ?, image_path = ?, wanted_item_description = ?, wanted_item_image_path = ?
             WHERE listing_id = ? AND user_id = ?`,
            [
                v.title, v.category, v.condition, v.description, v.listingType,
                v.itemPrice, v.itemWeight, v.itemSize, v.fragile, imagePath,
                v.listingType === "exchange" ? (v.wantedItemDescription || null) : null, wantedImagePath,
                listingId, req.session.user.userId
            ]
        );

        if (itemImageFile) removeListingImage(existingRows[0].image_path);
        if (wantedImageFile || v.listingType !== "exchange") removeListingImage(existingRows[0].wanted_item_image_path);
        return res.redirect("/my-listings?updated=1");
    } catch (error) {
        console.error("Update listing error:", error);
        (req.files?.itemImage || []).concat(req.files?.wantedItemImage || []).forEach(removeUploadedFile);
        return res.status(500).send("Unable to update this listing.");
    }
});

// Delete only a listing owned by the current student.
app.post("/my-listings/:id/delete", requireAuth, async (req, res) => {
    const listingId = Number(req.params.id);
    if (!Number.isSafeInteger(listingId) || listingId <= 0) {
        return res.status(404).send("Listing not found.");
    }

    try {
        const [result] = await db.execute(
            "SELECT status FROM listings WHERE listing_id = ? AND user_id = ?",
            [listingId, req.session.user.userId]
        );
        if (result.length === 0) return res.status(404).send("Listing not found.");
        if (result[0].status !== "active") {
            return res.status(409).send("Only active listings can be removed.");
        }

        // Keep records referenced by offers and transactions; removal is soft.
        await db.execute(
            "UPDATE listings SET status = 'removed' WHERE listing_id = ? AND user_id = ?",
            [listingId, req.session.user.userId]
        );
        return res.redirect("/my-listings?deleted=1");
    } catch (error) {
        console.error("Delete listing error:", error);
        res.status(500).send("Unable to delete this listing.");
    }
});

// Handle Multer and upload errors.
app.use((error, req, res, next) => {
    console.error("Upload error:", error.message);

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).send("Image size must not exceed 5 MB.");
    }
    if (error.message && error.message.includes("Only JPG, PNG, and WEBP")) {
        return res.status(400).send(error.message);
    }
    return res.status(500).send("An error occurred while uploading the image.");
});


const io = new Server(server);
app.set("io", io);

io.use((socket, next) => {
    sessionMiddleware(socket.request, {}, (error) => {
        if (error) return next(error);
        if (!socket.request.session || !socket.request.session.user) {
            return next(new Error("Authentication required."));
        }
        next();
    });
});

io.on("connection", (socket) => {
    const userId = Number(socket.request.session.user.userId);
    let joinedConversationId = null;

    socket.on("conversation:join", async (rawId) => {
        const conversationId = Number(rawId);
        if (!Number.isSafeInteger(conversationId) || conversationId <= 0) return;
        try {
            const [rows] = await db.execute(
                "SELECT c.conversation_id FROM conversations c " +
                "JOIN transactions t ON t.transaction_id = c.transaction_id " +
                "WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
                [conversationId, userId, userId]
            );
            if (!rows.length) {
                socket.emit("chat:error", "You cannot access this conversation.");
                return;
            }
            if (joinedConversationId) socket.leave("conversation:" + joinedConversationId);
            joinedConversationId = conversationId;
            socket.join("conversation:" + conversationId);
        } catch (error) {
            console.error("Chat join error:", error);
            socket.emit("chat:error", "Unable to open this conversation.");
        }
    });

    socket.on("message:send", async (payload, acknowledge) => {
        const reply = typeof acknowledge === "function" ? acknowledge : () => {};
        const conversationId = Number(payload && payload.conversationId);
        const messageText = String(payload && payload.messageText || "").trim();
        if (!Number.isSafeInteger(conversationId) || conversationId <= 0 ||
            conversationId !== joinedConversationId) {
            return reply({ ok: false, error: "Join a valid conversation first." });
        }
        if (!messageText || messageText.length > 2000) {
            return reply({ ok: false, error: "Messages must contain 1 to 2000 characters." });
        }
        try {
            const [access] = await db.execute(
                "SELECT c.conversation_id FROM conversations c " +
                "JOIN transactions t ON t.transaction_id = c.transaction_id " +
                "WHERE c.conversation_id = ? AND (t.buyer_user_id = ? OR t.seller_user_id = ?)",
                [conversationId, userId, userId]
            );
            if (!access.length) return reply({ ok: false, error: "Conversation access denied." });

            const connection = await db.getConnection();
            let messageId;
            try {
                await connection.beginTransaction();
                const [insert] = await connection.execute(
                    "INSERT INTO messages (conversation_id, sender_user_id, message_text) VALUES (?, ?, ?)",
                    [conversationId, userId, messageText]
                );
                messageId = insert.insertId;
                await connection.execute(
                    "UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE conversation_id = ?",
                    [conversationId]
                );
                await connection.commit();
            } catch (error) {
                await connection.rollback();
                throw error;
            } finally {
                connection.release();
            }

            const [saved] = await db.execute(
                "SELECT m.message_id, m.conversation_id, m.sender_user_id, m.message_text, m.message_type, " +
                "m.created_at, u.full_name AS sender_name FROM messages m " +
                "JOIN users u ON u.user_id = m.sender_user_id WHERE m.message_id = ?",
                [messageId]
            );
            io.to("conversation:" + conversationId).emit("message:new", saved[0]);
            void sendChatNotificationToOtherParticipant({ conversationId, senderId: userId, messageType: "text" });
            reply({ ok: true, messageId });
        } catch (error) {
            console.error("Chat message error:", error);
            reply({ ok: false, error: "Message could not be saved. Please try again." });
        }
    });

    socket.on("conversation:read", async (rawId) => {
        const conversationId = Number(rawId);
        if (conversationId !== joinedConversationId) return;
        try {
            await db.execute(
                "UPDATE messages SET read_at = CURRENT_TIMESTAMP " +
                "WHERE conversation_id = ? AND sender_user_id <> ? AND read_at IS NULL",
                [conversationId, userId]
            );
        } catch (error) {
            console.error("Chat read receipt error:", error);
        }
    });
});

server.listen(PORT, () => {
    console.log(`CampusLoop server running at http://localhost:${PORT}`);
});
