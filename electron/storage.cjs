const Database = require("better-sqlite3");

function openDatabase(filePath) {
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY,
      record_type TEXT NOT NULL CHECK (record_type IN ('contact','property','deal','ledger_entry','meeting')),
      legacy_id TEXT,
      data_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_records_type ON records(record_type);
    CREATE INDEX IF NOT EXISTS idx_records_updated ON records(updated_at);

    CREATE TABLE IF NOT EXISTS sync_changes (
      change_id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('upsert','delete')),
      revision INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      synced_at TEXT
    );
  `);

  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO app_metadata(key, value) VALUES (?, ?)")
    .run("schema_version", "1");
  db.prepare("INSERT OR IGNORE INTO app_metadata(key, value) VALUES (?, ?)")
    .run("created_at", now);

  return {
    summary() {
      const rows = db.prepare(`
        SELECT record_type, COUNT(*) AS total
        FROM records WHERE deleted_at IS NULL GROUP BY record_type
      `).all();
      const totals = Object.fromEntries(rows.map(row => [row.record_type, row.total]));
      return {
        contacts: totals.contact || 0,
        properties: totals.property || 0,
        deals: totals.deal || 0,
        meetings: totals.meeting || 0,
        ledgerEntries: totals.ledger_entry || 0
      };
    },
    close() { db.close(); }
  };
}

module.exports = { openDatabase };
