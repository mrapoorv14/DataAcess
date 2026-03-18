// server.js — Universal Backend Server
// One endpoint to rule them all.

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const bodyParser = require("body-parser");

const receiveRouter = require("./routes/receive");
const adminRouter = require("./routes/admin");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Security & Logging ──────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// ─── CORS — accept requests from ANY origin ──────────────────────────────────
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map(o => o.trim())
  : "*";

app.use(cors({
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["*"],
  credentials: allowedOrigins !== "*",
}));
app.options("*", cors()); // Pre-flight for all routes

// ─── Rate Limiting ───────────────────────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT || "500"),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please slow down." },
});
app.use(limiter);

// ─── Body Parsers ────────────────────────────────────────────────────────────
// These run before multer on non-file requests.
// Multer handles multipart — these handle everything else.

// JSON
app.use(bodyParser.json({ limit: "50mb" }));

// URL-encoded forms
app.use(bodyParser.urlencoded({ extended: true, limit: "50mb" }));

// Plain text (covers text/plain, text/csv, text/xml, text/vcard, text/html…)
app.use(bodyParser.text({ type: "text/*", limit: "50mb" }));

// Raw binary (application/octet-stream and any unmatched binary types)
app.use(
  bodyParser.raw({
    type: (req) => {
      const ct = req.headers["content-type"] || "";
      // Let multer handle multipart; handle everything else raw as fallback
      return (
        !ct.includes("multipart") &&
        !ct.includes("json") &&
        !ct.includes("urlencoded") &&
        !ct.startsWith("text/")
      );
    },
    limit: "50mb",
  })
);

// ─── Routes ──────────────────────────────────────────────────────────────────

// Health check — no auth needed
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    server: "Universal Backend",
    version: "1.0.0",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Root — helpful info
app.get("/", (req, res) => {
  res.json({
    name: "Universal Backend Server",
    description: "Accepts any data type from any app via a single endpoint.",
    endpoints: {
      "POST /api/receive":          "Send ANY data here — JSON, files, VCF, images, form data, text, binary",
      "GET  /api/receive/:id":      "Retrieve a specific entry",
      "GET  /api/data":             "List all entries (requires auth)",
      "DELETE /api/data/:id":       "Delete an entry (requires auth)",
      "GET  /api/files/:fileId":    "Download a stored file (requires auth)",
      "GET  /api/stats":            "Usage stats (requires auth)",
      "GET  /api/keys":             "List API keys (requires auth)",
      "POST /api/keys":             "Create an API key (requires auth)",
      "DELETE /api/keys/:key":      "Revoke an API key (requires auth)",
      "GET  /health":               "Health check",
    },
    queryParams: {
      source: "Tag which app sent the data  e.g. ?source=my-crm",
      tag:    "Custom label                 e.g. ?tag=contact",
      apiKey: "Auth key                     e.g. ?apiKey=ubk_xxx  (or use headers)",
    },
    headers: {
      "Authorization": "Bearer <key>",
      "x-api-key":     "<key>",
      "x-source":      "Alternative to ?source",
      "x-tag":         "Alternative to ?tag",
    },
  });
});

// Core receive endpoint
app.use("/api/receive", receiveRouter);

// Admin / data management
app.use("/api", adminRouter);

// ─── 404 ─────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error.", detail: err.message });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║        Universal Backend Server v1.0         ║
╠══════════════════════════════════════════════╣
║  Port  : ${PORT}                               ║
║  Env   : ${(process.env.NODE_ENV || "development").padEnd(12)}                  ║
║  Auth  : ${(process.env.AUTH_DISABLED === "true" ? "disabled" : "enabled").padEnd(12)}                  ║
╚══════════════════════════════════════════════╝

  Receive endpoint: POST http://localhost:${PORT}/api/receive
  Health check    : GET  http://localhost:${PORT}/health
  Master key      : ${process.env.MASTER_KEY || "master-change-me  ← SET IN .env!"}
`);
});

module.exports = app;
