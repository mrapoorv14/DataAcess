// middleware/auth.js — API key authentication
const { q } = require("../db/database");

const MASTER_KEY = process.env.MASTER_KEY || "master-change-me";

/**
 * Extracts the API key from the request.
 * Accepts: Authorization: Bearer <key>  OR  x-api-key: <key>  OR  ?apiKey=<key>
 */
function extractKey(req) {
  const authHeader = req.headers["authorization"];
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.headers["x-api-key"]) {
    return req.headers["x-api-key"].trim();
  }
  if (req.query.apiKey) {
    return req.query.apiKey.trim();
  }
  return null;
}

/**
 * Strict auth — requires a valid key. Used on admin routes.
 */
function requireAuth(req, res, next) {
  // If AUTH_DISABLED is set, skip all auth (useful in local dev)
  if (process.env.AUTH_DISABLED === "true") return next();

  const key = extractKey(req);
  if (!key) {
    return res.status(401).json({ error: "API key required. Send via Authorization: Bearer <key>, x-api-key header, or ?apiKey= query param." });
  }

  // Master key always works
  if (key === MASTER_KEY) return next();

  // Check DB keys
  const row = q.getKey.get(key);
  if (!row) {
    return res.status(403).json({ error: "Invalid or inactive API key." });
  }

  req.apiKeyLabel = row.label;
  next();
}

/**
 * Optional auth — attaches key info if present, but never rejects.
 * Used on /receive so unauthenticated apps can still POST data.
 * Set REQUIRE_AUTH_ON_RECEIVE=true in .env to enforce keys there too.
 */
function optionalAuth(req, res, next) {
  if (process.env.REQUIRE_AUTH_ON_RECEIVE === "true") {
    return requireAuth(req, res, next);
  }

  if (process.env.AUTH_DISABLED === "true") return next();

  const key = extractKey(req);
  if (key) {
    if (key === MASTER_KEY) {
      req.apiKeyLabel = "master";
    } else {
      const row = q.getKey.get(key);
      if (row) req.apiKeyLabel = row.label;
    }
  }
  next();
}

module.exports = { requireAuth, optionalAuth, extractKey };
