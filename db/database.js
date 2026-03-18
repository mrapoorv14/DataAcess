// db/database.js — SQLite database setup and queries
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const DB_PATH = path.join(__dirname, "../storage/universal.db");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent performance
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ─── Schema ────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS entries (
    id          TEXT PRIMARY KEY,
    source      TEXT,           -- Which app/project sent this
    tag         TEXT,           -- Optional user-defined tag/label
    content_type TEXT,          -- MIME type of the payload
    data_type   TEXT,           -- 'json' | 'file' | 'text' | 'form' | 'binary'
    payload     TEXT,           -- Stringified data (for non-file types)
    metadata    TEXT,           -- Extra JSON metadata
    ip          TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS files (
    id          TEXT PRIMARY KEY,
    entry_id    TEXT REFERENCES entries(id) ON DELETE CASCADE,
    fieldname   TEXT,
    original_name TEXT,
    stored_name TEXT,
    mime_type   TEXT,
    size        INTEGER,
    path        TEXT,
    created_at  TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    key         TEXT PRIMARY KEY,
    label       TEXT,
    active      INTEGER DEFAULT 1,
    created_at  TEXT DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_entries_source ON entries(source);
  CREATE INDEX IF NOT EXISTS idx_entries_tag    ON entries(tag);
  CREATE INDEX IF NOT EXISTS idx_entries_created ON entries(created_at DESC);
`);

// ─── Queries ────────────────────────────────────────────────────────────────
const q = {
  insertEntry: db.prepare(`
    INSERT INTO entries (id, source, tag, content_type, data_type, payload, metadata, ip)
    VALUES (@id, @source, @tag, @content_type, @data_type, @payload, @metadata, @ip)
  `),

  insertFile: db.prepare(`
    INSERT INTO files (id, entry_id, fieldname, original_name, stored_name, mime_type, size, path)
    VALUES (@id, @entry_id, @fieldname, @original_name, @stored_name, @mime_type, @size, @path)
  `),

  getEntry: db.prepare(`SELECT * FROM entries WHERE id = ?`),

  getFiles: db.prepare(`SELECT * FROM files WHERE entry_id = ?`),

  listEntries: db.prepare(`
    SELECT e.*, COUNT(f.id) as file_count
    FROM entries e
    LEFT JOIN files f ON f.entry_id = e.id
    WHERE (@source IS NULL OR e.source = @source)
      AND (@tag    IS NULL OR e.tag    = @tag)
      AND (@from   IS NULL OR e.created_at >= @from)
      AND (@to     IS NULL OR e.created_at <= @to)
    GROUP BY e.id
    ORDER BY e.created_at DESC
    LIMIT @limit OFFSET @offset
  `),

  countEntries: db.prepare(`
    SELECT COUNT(*) as total
    FROM entries e
    WHERE (@source IS NULL OR e.source = @source)
      AND (@tag    IS NULL OR e.tag    = @tag)
  `),

  deleteEntry: db.prepare(`DELETE FROM entries WHERE id = ?`),

  getKey: db.prepare(`SELECT * FROM api_keys WHERE key = ? AND active = 1`),

  insertKey: db.prepare(`INSERT INTO api_keys (key, label) VALUES (@key, @label)`),

  listKeys: db.prepare(`SELECT key, label, active, created_at FROM api_keys`),
};

module.exports = { db, q };
