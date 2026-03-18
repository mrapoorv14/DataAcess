// routes/receive.js — Universal data ingestion endpoint
// Accepts: JSON, multipart/form-data (files + fields), URL-encoded,
//          plain text, VCF, binary, XML — literally anything.

const express = require("express");
const router = express.Router();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");
const mime = require("mime-types");
const { q } = require("../db/database");
const { optionalAuth } = require("../middleware/auth");

// ─── File Storage Config ────────────────────────────────────────────────────
const UPLOAD_DIR = path.join(__dirname, "../storage/uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // Organise by date: uploads/2024/03/18/
    const date = new Date();
    const dir = path.join(
      UPLOAD_DIR,
      String(date.getFullYear()),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    );
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) ||
      "." + (mime.extension(file.mimetype) || "bin");
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE || "52428800") }, // 50 MB default
});

// ─── Helper ─────────────────────────────────────────────────────────────────
function getClientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

function safeStringify(val) {
  try {
    return typeof val === "string" ? val : JSON.stringify(val);
  } catch {
    return String(val);
  }
}

// ─── Route: POST /api/receive ────────────────────────────────────────────────
// This is THE universal endpoint. All apps point here.
router.post("/", optionalAuth, (req, res) => {
  upload.any()(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    }
    if (err) {
      return res.status(500).json({ error: `Server error: ${err.message}` });
    }

    const id = uuidv4();
    const contentType = req.headers["content-type"] || "application/octet-stream";
    const source = req.query.source || req.body?.source || req.headers["x-source"] || "unknown";
    const tag = req.query.tag || req.body?.tag || req.headers["x-tag"] || null;
    const ip = getClientIp(req);

    let dataType;
    let payload;
    let metadata = {};

    // ── Determine data type and extract payload ──
    if (req.files && req.files.length > 0) {
      // Multipart with files
      dataType = "file";
      const bodyWithoutFiles = { ...req.body };
      delete bodyWithoutFiles.source;
      delete bodyWithoutFiles.tag;
      payload = safeStringify(bodyWithoutFiles);
      metadata = {
        fileCount: req.files.length,
        fields: Object.keys(req.body || {}),
      };
    } else if (contentType.includes("application/json")) {
      dataType = "json";
      const body = { ...req.body };
      delete body.source;
      delete body.tag;
      payload = safeStringify(body);
    } else if (
      contentType.includes("application/x-www-form-urlencoded")
    ) {
      dataType = "form";
      const body = { ...req.body };
      delete body.source;
      delete body.tag;
      payload = safeStringify(body);
    } else if (contentType.includes("text/")) {
      // Plain text, CSV, XML, VCF as text, HTML, etc.
      dataType = "text";
      payload = typeof req.body === "string" ? req.body : safeStringify(req.body);
    } else if (Buffer.isBuffer(req.body)) {
      // Raw binary
      dataType = "binary";
      payload = req.body.toString("base64");
      metadata = { encoding: "base64", byteLength: req.body.length };
    } else {
      // Fallback — anything else
      dataType = "raw";
      payload = safeStringify(req.body);
    }

    // ── Save entry ──
    q.insertEntry.run({
      id,
      source,
      tag,
      content_type: contentType,
      data_type: dataType,
      payload: payload || "",
      metadata: JSON.stringify(metadata),
      ip,
    });

    // ── Save file records ──
    const savedFiles = [];
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const fileId = uuidv4();
        q.insertFile.run({
          id: fileId,
          entry_id: id,
          fieldname: file.fieldname,
          original_name: file.originalname,
          stored_name: file.filename,
          mime_type: file.mimetype,
          size: file.size,
          path: file.path,
        });
        savedFiles.push({
          id: fileId,
          fieldname: file.fieldname,
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
        });
      }
    }

    // ── Respond ──
    res.status(201).json({
      success: true,
      id,
      source,
      tag,
      dataType,
      contentType,
      files: savedFiles,
      receivedAt: new Date().toISOString(),
    });
  });
});

// ─── Route: GET /api/receive/:id — retrieve a specific entry ─────────────────
router.get("/:id", optionalAuth, (req, res) => {
  const entry = q.getEntry.get(req.params.id);
  if (!entry) return res.status(404).json({ error: "Entry not found." });

  const files = q.getFiles.all(req.params.id);
  let parsedPayload = entry.payload;
  try {
    parsedPayload = JSON.parse(entry.payload);
  } catch {}

  res.json({
    ...entry,
    payload: parsedPayload,
    metadata: (() => { try { return JSON.parse(entry.metadata); } catch { return {}; } })(),
    files: files.map(f => ({
      id: f.id,
      fieldname: f.fieldname,
      originalName: f.original_name,
      mimeType: f.mime_type,
      size: f.size,
      downloadUrl: `/api/files/${f.id}`,
    })),
  });
});

module.exports = router;
