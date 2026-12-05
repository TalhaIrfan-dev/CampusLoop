const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const ejs = require("ejs");

const root = path.join(__dirname, "..");
const sourceDirectories = ["src", "scripts"];
const viewDirectory = path.join(root, "views");
const jsFiles = [];
const ejsFiles = [];

function collect(directory, extension, output) {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isDirectory()) collect(fullPath, extension, output);
        else if (entry.isFile() && fullPath.endsWith(extension)) output.push(fullPath);
    }
}

for (const directory of sourceDirectories) {
    collect(path.join(root, directory), ".js", jsFiles);
}
collect(viewDirectory, ".ejs", ejsFiles);

for (const file of jsFiles) {
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}
for (const file of ejsFiles) {
    ejs.compile(fs.readFileSync(file, "utf8"), { filename: file });
}

console.log("JavaScript syntax checks passed for " + jsFiles.length + " files.");
console.log("EJS compilation checks passed for " + ejsFiles.length + " templates.");
