const express = require("express");
const multer = require("multer");
const fs = require("fs");
const os = require("os");
const path = require("path");
const csv = require("csv-parser");
const ExcelJS = require("exceljs");
const { exec } = require("child_process");
const config = require("./config.json");

const app = express();
const PORT = config.server.port;

const defaultMoveLocation = path.join(os.homedir(), "Desktop", "MovedFiles");
if (!fs.existsSync(defaultMoveLocation)) {
    fs.mkdirSync(defaultMoveLocation, { recursive: true });
}

console.log("====================================================================================================");
console.log("⚠  WARNING ⚠");
console.log("Do not close this window while the app is running.");
console.log(`All files will be moved to: ${defaultMoveLocation}`);
console.log("====================================================================================================\n");

app.use(express.static("public"));

const upload = multer({
    dest: config.paths.uploadDir,
    limits: { fileSize: config.limits.maxFileSizeMB * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/vnd.ms-excel"
        ];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only Excel files are allowed!"));
        }
    }
});

app.post("/upload", upload.single("file"), async (req, res) => {
    try {
        if (!req.file) return res.status(400).send("No file uploaded.");

        const uploadedFilePath = req.file.path;
        const ext = path.extname(req.file.originalname).toLowerCase();

        let result;

        if (ext === ".csv") {
            result = await processCSV(uploadedFilePath);
        } else {
            result = await processExcel(uploadedFilePath);
        }

        res.send(`
            <h3>Processing Completed</h3>
            Moved: ${result.moved} <br>
            Skipped: ${result.skipped} <br>
            Failed: ${result.failed}
        `);

    } catch (err) {
        console.error("UPLOAD ERROR:", err);
        res.status(500).send("Something went wrong during file processing.");
    }
});

async function processCSV(filePath) {
    let summary = { moved: 0, skipped: 0, failed: 0 };
    const rows = [];

    await new Promise((resolve, reject) => {
        fs.createReadStream(filePath)
            .pipe(csv({ headers: false }))
            .on("data", (row) => {
                const values = Object.values(row);
                values.forEach((source) => {
                    if (source) rows.push(source.trim());
                    else summary.failed++;
                });
            })
            .on("end", () => resolve())
            .on("error", (err) => reject(err));
    });

    for (const source of rows) {
        const status = await moveFile(source, defaultMoveLocation);
        summary[status]++;
    }

    return summary;
}

async function processExcel(filePath) {
    let summary = { moved: 0, skipped: 0, failed: 0 };
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return summary;

    const sources = [];

    worksheet.eachRow((row) => {
        row.eachCell((cell) => {
            let value = cell.value;
            let source = "";
            if (typeof value === "object" && value !== null) {
                source = value.text || value.result || "";
            } else {
                source = value;
            }
            if (source) sources.push(source.toString().trim());
            else summary.failed++;
        });
    });

    for (const source of sources) {
        const status = await moveFile(source, defaultMoveLocation);
        summary[status]++;
    }

    return summary;
}

function copyFile(source, destination) {
    return new Promise((resolve, reject) => {
        const readStream = fs.createReadStream(source);
        const writeStream = fs.createWriteStream(destination);

        readStream.on("error", (err) => reject(err));
        writeStream.on("error", (err) => reject(err));
        writeStream.on("close", () => resolve());

        readStream.pipe(writeStream);
    });
}

async function moveFile(source, destination) {
    try {
        const normalizedSource = path.normalize(source.trim());
        const normalizedDestination = path.resolve(destination);

        const allowedExtensions = [".wav", ".mp3", ".aac", ".flac", ".ogg", ".m4a", ".wma"];
        const fileExt = path.extname(normalizedSource).toLowerCase();

        if (!fs.existsSync(normalizedSource)) {
            logFailure(normalizedSource, "FILE NOT FOUND");
            return "failed";
        }

        if (!fs.statSync(normalizedSource).isFile()) {
            logFailure(normalizedSource, "NOT A FILE");
            return "failed";
        }

        if (!allowedExtensions.includes(fileExt)) return "skipped";

        if (!fs.existsSync(normalizedDestination))
            fs.mkdirSync(normalizedDestination, { recursive: true });

        const finalPath = path.join(normalizedDestination, path.basename(normalizedSource));

        await copyFile(normalizedSource, finalPath);

        return "moved";
    } catch (err) {
        logFailure(source, "FAILED: " + err.message);
        return "failed";
    }
}

function logFailure(source, message) {
    const now = new Date();
    let hours = now.getHours();
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;

    const timestamp = `${String(now.getDate()).padStart(2, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${now.getFullYear()} ${String(hours).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}${ampm}`;

    const logMessage = `${timestamp} | ${message} | ${source}\n`;

    const logFile = path.join(__dirname, "logs/file_movement.log");
    fs.appendFileSync(logFile, logMessage);
}

app.listen(PORT, () => {
    const url = `http://localhost:${PORT}`;

    console.log(`Server running at ${url}`);
    console.log("Attempting to open in browser...");

    try {
        exec(`start "" "${url}"`, (err) => {
            if (err) {
                console.log("⚠ Could not open browser automatically.");
                console.log(`Please manually open: ${url} in browser`);
            } else {
                console.log("Browser opened successfully.");
            }
        });
    } catch (error) {
        console.log("⚠ Unexpected error while launching browser.");
        console.log(`Please manually open: ${url} in browser`);
    }
});

process.stdin.resume();