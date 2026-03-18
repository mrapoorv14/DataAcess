// routes/admin.js — Data management, file downloads, API key management
const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");
const { q, db } = require("../db/database");
const { requireAuth } = require("../middleware/auth");

// All admin routes require auth
router.use(requireAuth);

// ─── GET /api/data — list all entries ───────────────────────────────────────
router.get("/data", (req, res) => {
  const {
    source,
    tag,
    from,
    to,
    limit = 50,
    page = 1,
  } = req.query;

  const params = {
    source: source || null,
    tag: tag || null,
    from: from || null,
    to: to || null,
    limit: Math.min(parseInt(limit), 200),
    offset: (parseInt(page) - 1) * Math.min(parseInt(limit), 200),
  };

  const entries = q.listEntries.all(params);
  const { total } = q.countEntries.get({ source: params.source, tag: params.tag });

  res.json({
    total,
    page: parseInt(page),
    limit: params.limit,
    pages: Math.ceil(total / params.limit),
    entries: entries.map(e => ({
      id: e.id,
      source: e.source,
      tag: e.tag,
      dataType: e.data_type,
      contentType: e.content_type,
      fileCount: e.file_count,
      createdAt: e.created_at,
    })),
  });
});

// ─── DELETE /api/data/:id — delete an entry + its files ─────────────────────
router.delete("/data/:id", (req, res) => {
  const entry = q.getEntry.get(req.params.id);
  if (!entry) return res.status(404).json({ error: "Entry not found." });

  // Delete physical files
  const files = q.getFiles.all(req.params.id);
  for (const file of files) {
    try { fs.unlinkSync(file.path); } catch {}
  }

  q.deleteEntry.run(req.params.id);
  res.json({ success: true, deleted: req.params.id });
});

// ─── GET /api/files/:fileId — download a stored file ────────────────────────
router.get("/files/:fileId", (req, res) => {
  const file = db
    .prepare("SELECT * FROM files WHERE id = ?")
    .get(req.params.fileId);

  if (!file) return res.status(404).json({ error: "File not found." });
  if (!fs.existsSync(file.path)) {
    return res.status(410).json({ error: "File no longer exists on disk." });
  }

  res.setHeader("Content-Type", file.mime_type || "application/octet-stream");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${file.original_name}"`
  );
  res.sendFile(path.resolve(file.path));
});

// ─── API Key Management ──────────────────────────────────────────────────────

// GET /api/keys — list all keys
router.get("/keys", (req, res) => {
  res.json(q.listKeys.all());
});

// POST /api/keys — create a new key
router.post("/keys", (req, res) => {
  const label = req.body?.label || "unnamed";
  const key = `ubk_${uuidv4().replace(/-/g, "")}`;
  q.insertKey.run({ key, label });
  res.status(201).json({ key, label, message: "Save this key — it won't be shown again in full." });
});

// DELETE /api/keys/:key — deactivate a key
router.delete("/keys/:key", (req, res) => {
  db.prepare("UPDATE api_keys SET active = 0 WHERE key = ?").run(req.params.key);
  res.json({ success: true });
});

// ─── GET /api/stats — quick stats ───────────────────────────────────────────
router.get("/stats", (req, res) => {
  const totalEntries = db.prepare("SELECT COUNT(*) as n FROM entries").get().n;
  const totalFiles = db.prepare("SELECT COUNT(*) as n FROM files").get().n;
  const bySource = db
    .prepare("SELECT source, COUNT(*) as n FROM entries GROUP BY source ORDER BY n DESC LIMIT 20")
    .all();
  const byType = db
    .prepare("SELECT data_type, COUNT(*) as n FROM entries GROUP BY data_type")
    .all();
  const recent = db
    .prepare("SELECT id, source, tag, data_type, created_at FROM entries ORDER BY created_at DESC LIMIT 5")
    .all();

  res.json({ totalEntries, totalFiles, bySource, byType, recent });
});

module.exports = router;
