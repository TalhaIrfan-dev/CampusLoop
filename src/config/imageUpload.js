const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

const directory = path.join(__dirname, "../../public/uploads/listings");
fs.mkdirSync(directory, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, directory),
    filename: (_req, file, callback) => {
        const extensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
        callback(null, randomUUID() + extensions[file.mimetype]);
    }
});

const imageUpload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: 3 },
    fileFilter: (_req, file, callback) => {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
            return callback(new Error("Only JPG, PNG, and WEBP images are allowed."));
        }
        callback(null, true);
    }
});

module.exports = imageUpload;
