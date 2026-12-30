const Database = require("better-sqlite3");
const { randomUUID } = require("node:crypto");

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

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL UNIQUE,
      file_path TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      mime_type TEXT NOT NULL DEFAULT '',
      file_size INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'Other',
      description TEXT NOT NULL DEFAULT '',
      property_id TEXT,
      client_id TEXT,
      deal_id TEXT,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_media_assets_created ON media_assets(created_at);
    
    CREATE TABLE IF NOT EXISTS finance_payments (
      id TEXT PRIMARY KEY,
      ledger_entry_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      amount TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      reference TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_finance_payments_entry ON finance_payments(ledger_entry_id, payment_date, created_at);

    CREATE TABLE IF NOT EXISTS deal_commissions (
      id TEXT PRIMARY KEY,
      deal_id TEXT NOT NULL UNIQUE,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_deal_commissions_deal ON deal_commissions(deal_id);

    CREATE INDEX IF NOT EXISTS idx_records_type ON records(record_type);
    CREATE INDEX IF NOT EXISTS idx_records_updated ON records(updated_at);

    CREATE TABLE IF NOT EXISTS sync_changes (
      change_id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL,
      operation TEXT NOT NULL CHECK (operation IN ('upsert','delete')),
      revision INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      synced_at TEXT,
      source_device_id TEXT,
      entity_type TEXT,
      base_revision INTEGER,
      journal_version INTEGER NOT NULL DEFAULT 1
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_devices (
      device_id TEXT PRIMARY KEY,
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      trusted INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sync_peer_state (
      peer_device_id TEXT PRIMARY KEY REFERENCES sync_devices(device_id) ON DELETE CASCADE,
      last_received_change_id TEXT,
      last_sync_at TEXT,
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS sync_peer_ack (
      change_id TEXT NOT NULL,
      peer_device_id TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      PRIMARY KEY(change_id,peer_device_id)
    );
    CREATE TABLE IF NOT EXISTS sync_applied_changes (
      change_id TEXT PRIMARY KEY NOT NULL,
      source_device_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      record_id TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_conflicts (
      conflict_id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL,
      record_type TEXT NOT NULL,
      local_payload_json TEXT NOT NULL,
      remote_payload_json TEXT NOT NULL,
      detected_at TEXT NOT NULL,
      resolution TEXT,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sync_changes_created ON sync_changes(created_at);
    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_open ON sync_conflicts(resolved_at);

    CREATE TRIGGER IF NOT EXISTS commissions_sync_insert AFTER INSERT ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',1,
        json_object('id',NEW.id,'dealId',NEW.deal_id,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at),NEW.updated_at);
    END;
    CREATE TRIGGER IF NOT EXISTS commissions_sync_update AFTER UPDATE ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',1,
        json_object('id',NEW.id,'dealId',NEW.deal_id,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at),NEW.updated_at);
    END;
    CREATE TRIGGER IF NOT EXISTS commissions_sync_delete AFTER DELETE ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',1,
        json_object('id',OLD.id,'dealId',OLD.deal_id,'data',json(OLD.data_json),'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    END;

    CREATE TRIGGER IF NOT EXISTS finance_payments_sync_insert AFTER INSERT ON finance_payments
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',1,
        json_object('id',NEW.id,'entryId',NEW.ledger_entry_id,'amount',NEW.amount,'paymentDate',NEW.payment_date,'paymentMethod',NEW.payment_method,'reference',NEW.reference,'notes',NEW.notes,'createdAt',NEW.created_at),NEW.created_at);
    END;
    CREATE TRIGGER IF NOT EXISTS finance_payments_sync_delete AFTER DELETE ON finance_payments
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',1,
        json_object('id',OLD.id,'entryId',OLD.ledger_entry_id,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    END;

    CREATE TRIGGER IF NOT EXISTS media_assets_sync_insert AFTER INSERT ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',1,
        json_object('id',NEW.id,'fileName',NEW.file_name,'storedName',NEW.stored_name,'mimeType',NEW.mime_type,'fileSize',NEW.file_size,'category',NEW.category,'description',NEW.description,'propertyId',NEW.property_id,'clientId',NEW.client_id,'dealId',NEW.deal_id,'createdAt',NEW.created_at,'deletedAt',NEW.deleted_at),NEW.created_at);
    END;
    CREATE TRIGGER IF NOT EXISTS media_assets_sync_delete AFTER DELETE ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',1,
        json_object('id',OLD.id,'fileName',OLD.file_name,'storedName',OLD.stored_name,'mimeType',OLD.mime_type,'fileSize',OLD.file_size,'category',OLD.category,'description',OLD.description,'propertyId',OLD.property_id,'clientId',OLD.client_id,'dealId',OLD.deal_id,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    END;

    CREATE TRIGGER IF NOT EXISTS media_assets_sync_update AFTER UPDATE ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES(lower(hex(randomblob(16))),NEW.id,CASE WHEN NEW.deleted_at IS NULL THEN 'upsert' ELSE 'delete' END,1,
        json_object('id',NEW.id,'fileName',NEW.file_name,'storedName',NEW.stored_name,'mimeType',NEW.mime_type,'fileSize',NEW.file_size,'category',NEW.category,'description',NEW.description,'propertyId',NEW.property_id,'clientId',NEW.client_id,'dealId',NEW.deal_id,'createdAt',NEW.created_at,'deletedAt',NEW.deleted_at),NEW.created_at);
    END;

    CREATE TRIGGER IF NOT EXISTS records_sync_insert AFTER INSERT ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES (lower(hex(randomblob(16))),NEW.id,'upsert',NEW.revision,
        json_object('id',NEW.id,'recordType',NEW.record_type,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at,'deletedAt',NEW.deleted_at),NEW.updated_at);
    END;
    CREATE TRIGGER IF NOT EXISTS records_sync_update AFTER UPDATE ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES (lower(hex(randomblob(16))),NEW.id,CASE WHEN NEW.deleted_at IS NULL THEN 'upsert' ELSE 'delete' END,NEW.revision,
        json_object('id',NEW.id,'recordType',NEW.record_type,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at,'deletedAt',NEW.deleted_at),NEW.updated_at);
    END;
    CREATE TRIGGER IF NOT EXISTS records_sync_delete AFTER DELETE ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at)
      VALUES (lower(hex(randomblob(16))),OLD.id,'delete',OLD.revision,
        json_object('id',OLD.id,'recordType',OLD.record_type,'data',json(OLD.data_json),'createdAt',OLD.created_at,'updatedAt',OLD.updated_at,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    END;
  `);

  // Additive V2 journal migration. Existing events remain explicitly legacy/unknown.
  const ensureColumn = (table, column, definition) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  const journalMigration = db.transaction(() => {
    ensureColumn("sync_changes", "source_device_id", "TEXT");
    ensureColumn("sync_changes", "entity_type", "TEXT");
    ensureColumn("sync_changes", "base_revision", "INTEGER");
    ensureColumn("sync_changes", "journal_version", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn("deal_commissions", "revision", "INTEGER NOT NULL DEFAULT 1");
    ensureColumn("media_assets", "revision", "INTEGER NOT NULL DEFAULT 1");
    db.prepare("UPDATE sync_changes SET journal_version=1 WHERE source_device_id IS NULL OR entity_type IS NULL OR base_revision IS NULL").run();
    db.prepare("INSERT INTO app_metadata(key,value) VALUES('sync_journal_schema','2') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  });
  journalMigration();

  // Replace legacy triggers only after the additive columns exist.
  db.exec(`
    DROP TRIGGER IF EXISTS commissions_sync_insert;
    DROP TRIGGER IF EXISTS commissions_sync_update;
    DROP TRIGGER IF EXISTS commissions_sync_delete;
    DROP TRIGGER IF EXISTS finance_payments_sync_insert;
    DROP TRIGGER IF EXISTS finance_payments_sync_delete;
    DROP TRIGGER IF EXISTS media_assets_sync_insert;
    DROP TRIGGER IF EXISTS media_assets_sync_update;
    DROP TRIGGER IF EXISTS media_assets_sync_delete;
    DROP TRIGGER IF EXISTS records_sync_insert;
    DROP TRIGGER IF EXISTS records_sync_update;
    DROP TRIGGER IF EXISTS records_sync_delete;

    CREATE TRIGGER commissions_sync_insert AFTER INSERT ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',NEW.revision,
        json_object('id',NEW.id,'dealId',NEW.deal_id,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at),
        NEW.updated_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),'commission',0,2);
    END;
    CREATE TRIGGER commissions_sync_update AFTER UPDATE ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',NEW.revision,
        json_object('id',NEW.id,'dealId',NEW.deal_id,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at),
        NEW.updated_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),'commission',MAX(0,NEW.revision-1),2);
    END;
    CREATE TRIGGER commissions_sync_delete AFTER DELETE ON deal_commissions
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',OLD.revision,
        json_object('id',OLD.id,'dealId',OLD.deal_id,'data',json(OLD.data_json),'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),(SELECT value FROM app_metadata WHERE key='sync_device_id'),'commission',OLD.revision,2);
    END;

    CREATE TRIGGER finance_payments_sync_insert AFTER INSERT ON finance_payments
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',1,
        json_object('id',NEW.id,'entryId',NEW.ledger_entry_id,'amount',NEW.amount,'paymentDate',NEW.payment_date,'paymentMethod',NEW.payment_method,'reference',NEW.reference,'notes',NEW.notes,'createdAt',NEW.created_at),
        NEW.created_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),'finance_payment',0,2);
    END;
    CREATE TRIGGER finance_payments_sync_delete AFTER DELETE ON finance_payments
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',1,
        json_object('id',OLD.id,'entryId',OLD.ledger_entry_id,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),(SELECT value FROM app_metadata WHERE key='sync_device_id'),'finance_payment',1,2);
    END;

    CREATE TRIGGER media_assets_sync_insert AFTER INSERT ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',NEW.revision,
        json_object('id',NEW.id,'fileName',NEW.file_name,'storedName',NEW.stored_name,'mimeType',NEW.mime_type,'fileSize',NEW.file_size,'category',NEW.category,'description',NEW.description,'propertyId',NEW.property_id,'clientId',NEW.client_id,'dealId',NEW.deal_id,'createdAt',NEW.created_at,'deletedAt',NEW.deleted_at),
        NEW.created_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),'media_asset',0,2);
    END;
    CREATE TRIGGER media_assets_sync_update AFTER UPDATE ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,CASE WHEN NEW.deleted_at IS NULL THEN 'upsert' ELSE 'delete' END,NEW.revision,
        json_object('id',NEW.id,'fileName',NEW.file_name,'storedName',NEW.stored_name,'mimeType',NEW.mime_type,'fileSize',NEW.file_size,'category',NEW.category,'description',NEW.description,'propertyId',NEW.property_id,'clientId',NEW.client_id,'dealId',NEW.deal_id,'createdAt',NEW.created_at,'deletedAt',NEW.deleted_at),
        NEW.created_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),'media_asset',MAX(0,NEW.revision-1),2);
    END;
    CREATE TRIGGER media_assets_sync_delete AFTER DELETE ON media_assets
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',OLD.revision,
        json_object('id',OLD.id,'fileName',OLD.file_name,'storedName',OLD.stored_name,'mimeType',OLD.mime_type,'fileSize',OLD.file_size,'category',OLD.category,'description',OLD.description,'propertyId',OLD.property_id,'clientId',OLD.client_id,'dealId',OLD.deal_id,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),(SELECT value FROM app_metadata WHERE key='sync_device_id'),'media_asset',OLD.revision,2);
    END;

    CREATE TRIGGER records_sync_insert AFTER INSERT ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,'upsert',NEW.revision,
        json_object('id',NEW.id,'recordType',NEW.record_type,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at,'deletedAt',NEW.deleted_at),
        NEW.updated_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),NEW.record_type,0,2);
    END;
    CREATE TRIGGER records_sync_update AFTER UPDATE ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),NEW.id,CASE WHEN NEW.deleted_at IS NULL THEN 'upsert' ELSE 'delete' END,NEW.revision,
        json_object('id',NEW.id,'recordType',NEW.record_type,'data',json(NEW.data_json),'createdAt',NEW.created_at,'updatedAt',NEW.updated_at,'deletedAt',NEW.deleted_at),
        NEW.updated_at,(SELECT value FROM app_metadata WHERE key='sync_device_id'),NEW.record_type,MAX(0,NEW.revision-1),2);
    END;
    CREATE TRIGGER records_sync_delete AFTER DELETE ON records
    WHEN COALESCE((SELECT value FROM app_metadata WHERE key='sync_applying'),'0') <> '1'
    BEGIN
      INSERT INTO sync_changes(change_id,record_id,operation,revision,payload_json,created_at,source_device_id,entity_type,base_revision,journal_version)
      VALUES(lower(hex(randomblob(16))),OLD.id,'delete',OLD.revision,
        json_object('id',OLD.id,'recordType',OLD.record_type,'data',json(OLD.data_json),'createdAt',OLD.created_at,'updatedAt',OLD.updated_at,'deletedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        strftime('%Y-%m-%dT%H:%M:%fZ','now'),(SELECT value FROM app_metadata WHERE key='sync_device_id'),OLD.record_type,OLD.revision,2);
    END;
  `);

  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO app_metadata(key, value) VALUES (?, ?)")
    .run("schema_version", "1");
  db.prepare("INSERT OR IGNORE INTO app_metadata(key, value) VALUES (?, ?)")
    .run("created_at", now);
  db.prepare("INSERT OR IGNORE INTO app_metadata(key,value) VALUES (?,?)").run("sync_device_id", randomUUID());
  const deviceId = db.prepare("SELECT value FROM app_metadata WHERE key='sync_device_id'").get().value;
  const deviceName = require("node:os").hostname();
  const platform = process.platform;
  db.prepare(`INSERT OR IGNORE INTO sync_devices(device_id,device_name,platform,first_seen_at,last_seen_at,trusted)
    VALUES (?,?,?,?,?,1)`).run(deviceId,deviceName,platform,now,now);

  // Preserve existing cumulative payments as one-time opening-history records.
  const legacyPaidEntries = db.prepare(`
    SELECT r.id, r.data_json
    FROM records r
    WHERE r.record_type = 'ledger_entry' AND r.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM finance_payments p WHERE p.ledger_entry_id = r.id)
  `).all();
  const seedPayment = db.prepare(`
    INSERT INTO finance_payments
      (id, ledger_entry_id, amount, payment_date, payment_method, reference, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const row of legacyPaidEntries) {
    const entry = JSON.parse(row.data_json);
    const paid = Number(entry.paidAmount ?? ((entry.paymentStatus || "Paid") === "Paid" ? entry.amount : 0));
    if (Number.isFinite(paid) && paid > 0) {
      seedPayment.run(randomUUID(), row.id, String(paid), entry.entryDate || now.slice(0, 10),
        entry.paymentMethod || "Other", entry.reference || "", "Migrated from the previous cumulative payment field.", now);
    }
  }

  const listPropertiesQuery = db.prepare(`
    SELECT id, data_json, created_at, updated_at, revision
    FROM records
    WHERE record_type = 'property' AND deleted_at IS NULL
    ORDER BY updated_at DESC
  `);

  const insertRecord = db.prepare(`
    INSERT INTO records (id, record_type, data_json, revision, created_at, updated_at)
    VALUES (?, 'property', ?, 1, ?, ?)
  `);

  const updateRecord = db.prepare(`
    UPDATE records
    SET data_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND record_type = 'property' AND deleted_at IS NULL
  `);

  const archiveRecord = db.prepare(`
    UPDATE records SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE id = ? AND record_type = 'property' AND deleted_at IS NULL
  `);

  return {
    getSyncDeviceInfo() {
      const row = db.prepare("SELECT value FROM app_metadata WHERE key='sync_device_id'").get();
      return { deviceId: row?.value || "", deviceName: require("node:os").hostname(), platform: process.platform };
    },
    rotateSyncDeviceIdentity() {
      const previousId = db.prepare("SELECT value FROM app_metadata WHERE key='sync_device_id'").get()?.value || "";
      const nextId = randomUUID();
      const now = new Date().toISOString();
      const rotate = db.transaction(() => {
        db.prepare("UPDATE app_metadata SET value=? WHERE key='sync_device_id'").run(nextId);
        db.prepare("UPDATE sync_devices SET trusted=0").run();
        if (previousId) db.prepare("UPDATE sync_devices SET last_seen_at=? WHERE device_id=?").run(now, previousId);
        db.prepare("DELETE FROM sync_peer_state").run();
        db.prepare("INSERT INTO sync_devices(device_id,device_name,platform,first_seen_at,last_seen_at,trusted) VALUES(?,?,?,?,?,1)")
          .run(nextId, require("node:os").hostname(), process.platform, now, now);
      });
      rotate();
      return { previousId, deviceId: nextId };
    },
    getSyncStatus() {
      const currentId = db.prepare("SELECT value FROM app_metadata WHERE key='sync_device_id'").get()?.value || "";
      const pending = db.prepare(`
        SELECT COUNT(*) AS total FROM sync_changes c
        WHERE c.journal_version=2 AND c.source_device_id=?
          AND c.entity_type IN ('contact','property','deal','ledger_entry','meeting')
          AND (
            NOT EXISTS (SELECT 1 FROM sync_devices p WHERE p.device_id<>? AND p.trusted=1)
            OR EXISTS (SELECT 1 FROM sync_devices p WHERE p.device_id<>? AND p.trusted=1
              AND NOT EXISTS (SELECT 1 FROM sync_peer_ack a WHERE a.change_id=c.change_id AND a.peer_device_id=p.device_id))
          )
      `).get(currentId,currentId,currentId).total;
      const unsupportedHeld = db.prepare("SELECT COUNT(*) AS total FROM sync_changes WHERE synced_at IS NULL AND journal_version=2 AND source_device_id=? AND entity_type NOT IN ('contact','property','deal','ledger_entry','meeting')").get(currentId).total;
      const legacyHeld = db.prepare("SELECT COUNT(*) AS total FROM sync_changes WHERE synced_at IS NULL AND (journal_version < 2 OR source_device_id IS NULL OR entity_type IS NULL OR base_revision IS NULL OR source_device_id <> ?)").get(currentId).total;
      const conflicts = db.prepare("SELECT COUNT(*) AS total FROM sync_conflicts WHERE resolved_at IS NULL").get().total;
      const peers = db.prepare("SELECT COUNT(*) AS total FROM sync_devices WHERE device_id <> (SELECT value FROM app_metadata WHERE key='sync_device_id') AND trusted=1").get().total;
      return { pendingChanges: pending, unsupportedHeldChanges: unsupportedHeld, legacyHeldChanges: legacyHeld, openConflicts: conflicts, pairedDevices: peers, transport: "not_started", journalVersion: 2 };
    },
    listSyncActivity(limit = 12) {
      const safeLimit = Math.max(1, Math.min(30, Number(limit) || 12));
      return db.prepare(`
        SELECT change_id AS changeId, operation, created_at AS createdAt,
          CASE
            WHEN entity_type IS NOT NULL THEN entity_type
            WHEN json_extract(payload_json,'$.recordType') IS NOT NULL THEN json_extract(payload_json,'$.recordType')
            WHEN json_extract(payload_json,'$.dealId') IS NOT NULL THEN 'commission'
            WHEN json_extract(payload_json,'$.entryId') IS NOT NULL THEN 'finance payment'
            WHEN json_extract(payload_json,'$.fileName') IS NOT NULL THEN 'media'
            ELSE 'record'
          END AS entityType
        FROM sync_changes
        ORDER BY created_at DESC, change_id DESC
        LIMIT ?
      `).all(safeLimit);
    },
    listPendingSyncChanges(limit = 200) {
      const safeLimit = Math.max(1,Math.min(1000,Number(limit)||200));
      const currentId = db.prepare("SELECT value FROM app_metadata WHERE key='sync_device_id'").get()?.value || "";
      return db.prepare("SELECT change_id AS changeId,record_id AS recordId,operation,revision,payload_json AS payloadJson,created_at AS createdAt,source_device_id AS sourceDeviceId,entity_type AS entityType,base_revision AS baseRevision,journal_version AS journalVersion FROM sync_changes WHERE synced_at IS NULL AND journal_version >= 2 AND source_device_id = ? AND entity_type IS NOT NULL AND base_revision IS NOT NULL ORDER BY created_at,change_id LIMIT ?").all(currentId,safeLimit).map(row=>({...row,payload:JSON.parse(row.payloadJson)}));
    },
    registerTrustedSyncPeer(peer) {
      const id=String(peer?.deviceId||"").trim();
      const name=String(peer?.deviceName||"").trim();
      const platform=String(peer?.platform||"").trim();
      const own=this.getSyncDeviceInfo().deviceId;
      if(!id || id===own || !name || !platform) throw new Error("Invalid peer identity.");
      const now=new Date().toISOString();
      db.prepare(`INSERT INTO sync_devices(device_id,device_name,platform,first_seen_at,last_seen_at,trusted)
        VALUES(?,?,?,?,?,1) ON CONFLICT(device_id) DO UPDATE SET device_name=excluded.device_name,
        platform=excluded.platform,last_seen_at=excluded.last_seen_at,trusted=1`).run(id,name,platform,now,now);
      return {deviceId:id,deviceName:name,platform,trusted:true};
    },
    listTrustedSyncPeers() {
      return db.prepare("SELECT device_id AS deviceId,device_name AS deviceName,platform,first_seen_at AS firstSeenAt,last_seen_at AS lastSeenAt FROM sync_devices WHERE trusted=1 AND device_id <> (SELECT value FROM app_metadata WHERE key='sync_device_id') ORDER BY device_name").all();
    },
    revokeTrustedSyncPeer(peerId) {
      const id=String(peerId||"").trim();
      if (!id || id===this.getSyncDeviceInfo().deviceId) throw new Error("Invalid paired device.");
      const result=db.prepare("UPDATE sync_devices SET trusted=0 WHERE device_id=?").run(id);
      db.prepare("DELETE FROM sync_peer_state WHERE peer_device_id=?").run(id);
      return {revoked:result.changes>0,deviceId:id};
    },
    listPendingSyncChangesForPeer(peerId, limit=200) {
      const peer=db.prepare("SELECT trusted FROM sync_devices WHERE device_id=?").get(peerId);
      if(!peer?.trusted) throw new Error("Peer is not paired.");
      const safe=Math.max(1,Math.min(1000,Number(limit)||200));
      const own=this.getSyncDeviceInfo().deviceId;
      return db.prepare(`SELECT c.change_id AS changeId,c.record_id AS recordId,c.operation,c.revision,
        c.payload_json AS payloadJson,c.created_at AS createdAt,c.source_device_id AS sourceDeviceId,
        c.entity_type AS entityType,c.base_revision AS baseRevision,c.journal_version AS journalVersion
        FROM sync_changes c LEFT JOIN sync_peer_ack a ON a.change_id=c.change_id AND a.peer_device_id=?
        WHERE a.change_id IS NULL AND c.journal_version=2 AND c.entity_type IN ('contact','property','deal','ledger_entry','meeting') AND c.source_device_id=?
        ORDER BY c.created_at,c.change_id LIMIT ?`).all(peerId,own,safe).map(({payloadJson,...row})=>({...row,payload:JSON.parse(payloadJson)}));
    },
    acknowledgeSyncChangesForPeer(peerId, changeIds) {
      const peer=db.prepare("SELECT trusted FROM sync_devices WHERE device_id=?").get(peerId);
      if(!peer?.trusted || !Array.isArray(changeIds) || changeIds.length>1000) throw new Error("Invalid peer acknowledgement.");
      const own=this.getSyncDeviceInfo().deviceId, now=new Date().toISOString();
      const add=db.prepare(`INSERT OR IGNORE INTO sync_peer_ack(change_id,peer_device_id,acknowledged_at)
        SELECT change_id,?,? FROM sync_changes WHERE change_id=? AND source_device_id=? AND journal_version=2`);
      const tx=db.transaction(ids=>{ for(const id of [...new Set(ids)]) add.run(peerId,now,String(id),own);
        db.prepare("INSERT INTO sync_peer_state(peer_device_id,last_sync_at,last_error) VALUES(?,?,NULL) ON CONFLICT(peer_device_id) DO UPDATE SET last_sync_at=excluded.last_sync_at,last_error=NULL").run(peerId,now);
      });
      tx(changeIds);
      return {acknowledged:changeIds.length};
    },
    applyIncomingRecordChange(change) {
      const allowed=["contact","property","deal","ledger_entry","meeting"];
      const own=this.getSyncDeviceInfo().deviceId;
      const id=String(change?.changeId||""), source=String(change?.sourceDeviceId||"");
      const entity=String(change?.entityType||""), recordId=String(change?.recordId||"");
      const op=String(change?.operation||""), rev=Number(change?.revision), base=Number(change?.baseRevision);
      const payload=change?.payload;
      if(!id||!source||source===own||!allowed.includes(entity)||!recordId||!["upsert","delete"].includes(op)||
        !Number.isInteger(rev)||rev<1||!Number.isInteger(base)||base<0||change?.journalVersion!==2||
        !payload||payload.id!==recordId||payload.recordType!==entity||!payload.data||typeof payload.data!=="object")
        throw new Error("Invalid or unsupported sync change.");
      const peer=db.prepare("SELECT trusted FROM sync_devices WHERE device_id=?").get(source);
      if(!peer?.trusted) throw new Error("Change came from an unpaired device.");
      const now=new Date().toISOString();
      const tx=db.transaction(()=>{
        if(db.prepare("SELECT 1 FROM sync_applied_changes WHERE change_id=?").get(id)) return "duplicate";
        const local=db.prepare("SELECT id,record_type,data_json,revision,created_at,updated_at,deleted_at FROM records WHERE id=?").get(recordId);
        const localRevision=local?.revision||0;
        if(localRevision!==base){
          db.prepare("INSERT INTO sync_conflicts(conflict_id,record_id,record_type,local_payload_json,remote_payload_json,detected_at) VALUES(?,?,?,?,?,?)")
            .run(randomUUID(),recordId,entity,JSON.stringify(local||{}),JSON.stringify(change),now);
          db.prepare("INSERT INTO sync_applied_changes(change_id,source_device_id,entity_type,record_id,applied_at) VALUES(?,?,?,?,?)")
            .run(id,source,entity,recordId,now);
          return "conflict";
        }
        db.prepare("INSERT OR REPLACE INTO app_metadata(key,value) VALUES('sync_applying','1')").run();
        try {
          const deleted=op==="delete" ? String(payload.deletedAt||now) : null;
          db.prepare(`INSERT INTO records(id,record_type,data_json,revision,created_at,updated_at,deleted_at)
            VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET record_type=excluded.record_type,
            data_json=excluded.data_json,revision=excluded.revision,created_at=excluded.created_at,
            updated_at=excluded.updated_at,deleted_at=excluded.deleted_at`)
            .run(recordId,entity,JSON.stringify(payload.data),rev,String(payload.createdAt||now),String(payload.updatedAt||now),deleted);
          db.prepare("INSERT INTO sync_applied_changes(change_id,source_device_id,entity_type,record_id,applied_at) VALUES(?,?,?,?,?)")
            .run(id,source,entity,recordId,now);
          return "applied";
        } finally {
          db.prepare("DELETE FROM app_metadata WHERE key='sync_applying'").run();
        }
      });
      return tx();
    },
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
    listContacts() {
      return db.prepare(`
        SELECT id, data_json, created_at, updated_at, revision
        FROM records
        WHERE record_type = 'contact' AND deleted_at IS NULL
        ORDER BY updated_at DESC
      `).all().map(row => ({
        id: row.id,
        ...JSON.parse(row.data_json),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        revision: row.revision
      }));
    },
    saveContact(input) {
      const now = new Date().toISOString();
      const contact = {
        fullName: String(input.fullName || "").trim(),
        phone: String(input.phone || "").trim(),
        email: String(input.email || "").trim(),
        clientType: String(input.clientType || "Buyer"),
        interestedIn: String(input.interestedIn || "").trim(),
        location: String(input.location || "").trim(),
        notes: String(input.notes || "").trim()
      };
      if (!contact.fullName) throw new Error("Please enter the client's name.");
      if (!contact.phone && !contact.email) throw new Error("Enter at least a phone number or email address.");
      if (!["Buyer", "Seller", "Tenant", "Landlord", "Other"].includes(contact.clientType)) {
        throw new Error("Choose a valid client type.");
      }
      if (input.id) {
        const result = db.prepare(`
          UPDATE records SET data_json = ?, revision = revision + 1, updated_at = ?
          WHERE id = ? AND record_type = 'contact' AND deleted_at IS NULL
        `).run(JSON.stringify(contact), now, input.id);
        if (!result.changes) throw new Error("This client could not be found. Refresh the list and try again.");
        return { id: input.id, ...contact, updatedAt: now };
      }
      const id = randomUUID();
      db.prepare(`
        INSERT INTO records (id, record_type, data_json, revision, created_at, updated_at)
        VALUES (?, 'contact', ?, 1, ?, ?)
      `).run(id, JSON.stringify(contact), now, now);
      return { id, ...contact, createdAt: now, updatedAt: now, revision: 1 };
    },
    archiveContact(id) {
      const now = new Date().toISOString();
      const result = db.prepare(`
        UPDATE records SET deleted_at = ?, updated_at = ?, revision = revision + 1
        WHERE id = ? AND record_type = 'contact' AND deleted_at IS NULL
      `).run(now, now, id);
      if (!result.changes) throw new Error("This client could not be found or is already archived.");
      return { success: true };
    },
    listDeals() {
      return db.prepare(`
        SELECT id, data_json, created_at, updated_at, revision
        FROM records
        WHERE record_type = 'deal' AND deleted_at IS NULL
        ORDER BY updated_at DESC
      `).all().map(row => {
        const deal = JSON.parse(row.data_json);
        const agreed = Number(deal.agreedPrice || 0);
        const advance = Number(deal.advance || 0);
        return { id: row.id, ...deal, balance: deal.dealType === "Rental" ? null : Math.max(0, agreed - advance), createdAt: row.created_at, updatedAt: row.updated_at, revision: row.revision };
      });
    },
    saveDeal(input) {
      const now = new Date().toISOString();
      const dealType = String(input.dealType || "Sale");
      const common = {
        title: String(input.title || "").trim(),
        dealType,
        propertyId: String(input.propertyId || ""),
        clientId: String(input.clientId || ""),
        status: String(input.status || "Draft"),
        notes: String(input.notes || "").trim()
      };
      const validAmount = value => /^\d+(?:\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value));
      if (!common.title || !common.propertyId || !common.clientId) throw new Error("Complete the title, property and client fields.");
      if (!["Sale", "Rental"].includes(dealType)) throw new Error("Choose Sale or Rental.");
      if (!["Draft", "Negotiation", "Reserved", "Completed", "Cancelled"].includes(common.status)) throw new Error("Choose a valid deal status.");
      const property = db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'property' AND deleted_at IS NULL").get(common.propertyId);
      const client = db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'contact' AND deleted_at IS NULL").get(common.clientId);
      if (!property) throw new Error("Select an active property from the Properties module.");
      if (!client) throw new Error("Select an active client from the Clients module.");

      let deal;
      if (dealType === "Rental") {
        const monthlyRent = String(input.monthlyRent ?? "").trim();
        const securityDeposit = String(input.securityDeposit ?? "0").trim();
        const depositMultiplier = String(input.depositMultiplier || "1");
        const rentDurationMonths = String(input.rentDurationMonths ?? "11").trim();
        if (!validAmount(monthlyRent) || !validAmount(securityDeposit)) {
          throw new Error("Enter monthly rent and security deposit as non-negative numbers, without commas or currency symbols.");
        }
        if (!/^\d+$/.test(rentDurationMonths) || Number(rentDurationMonths) < 1 || Number(rentDurationMonths) > 120) {
          throw new Error("Enter a rental duration between 1 and 120 whole months.");
        }
        if (!["1", "2", "3", "Custom"].includes(depositMultiplier)) throw new Error("Choose 1×, 2×, 3× or a custom security deposit.");
        if (["1", "2", "3"].includes(depositMultiplier) && Number(securityDeposit) !== Number(monthlyRent) * Number(depositMultiplier)) {
          throw new Error("Security deposit must match the selected monthly-rent multiplier, or choose Custom amount.");
        }
        deal = {
          ...common,
          monthlyRent,
          securityDeposit,
          depositMultiplier,
          rentDurationMonths,
          tenancyStartDate: String(input.tenancyStartDate || ""),
          tenancyEndDate: String(input.tenancyEndDate || "")
        };
      } else {
        const agreedPrice = String(input.agreedPrice ?? "").trim();
        const advance = String(input.advance ?? "0").trim();
        if (!validAmount(agreedPrice) || !validAmount(advance)) {
          throw new Error("Enter sale amount and advance as non-negative numbers, without commas or currency symbols.");
        }
        if (Number(advance) > Number(agreedPrice)) throw new Error("Advance payment cannot be greater than the agreed sale amount.");
        deal = {
          ...common,
          agreedPrice,
          advance,
          dealDate: String(input.dealDate || ""),
          expectedDate: String(input.expectedDate || "")
        };
      }
      if (input.id) {
        const result = db.prepare(`
          UPDATE records SET data_json = ?, revision = revision + 1, updated_at = ?
          WHERE id = ? AND record_type = 'deal' AND deleted_at IS NULL
        `).run(JSON.stringify(deal), now, input.id);
        if (!result.changes) throw new Error("This deal could not be found. Refresh and try again.");
        return { id: input.id, ...deal, balance: dealType === "Rental" ? null : Number(deal.agreedPrice) - Number(deal.advance), updatedAt: now };
      }
      const id = randomUUID();
      db.prepare(`
        INSERT INTO records (id, record_type, data_json, revision, created_at, updated_at)
        VALUES (?, 'deal', ?, 1, ?, ?)
      `).run(id, JSON.stringify(deal), now, now);
      return { id, ...deal, balance: dealType === "Rental" ? null : Number(deal.agreedPrice) - Number(deal.advance), createdAt: now, updatedAt: now, revision: 1 };
    },
    archiveDeal(id) {
      const now = new Date().toISOString();
      const result = db.prepare(`
        UPDATE records SET deleted_at = ?, updated_at = ?, revision = revision + 1
        WHERE id = ? AND record_type = 'deal' AND deleted_at IS NULL
      `).run(now, now, id);
      if (!result.changes) throw new Error("This deal could not be found or is already archived.");
      return { success: true };
    },
    listMeetings() {
      return db.prepare("SELECT id, data_json, created_at, updated_at, revision FROM records WHERE record_type = 'meeting' AND deleted_at IS NULL ORDER BY json_extract(data_json, '$.meetingDate') ASC, json_extract(data_json, '$.meetingTime') ASC")
        .all().map(row => ({ id: row.id, ...JSON.parse(row.data_json), createdAt: row.created_at, updatedAt: row.updated_at, revision: row.revision }));
    },
    saveMeeting(input) {
      const now = new Date().toISOString();
      const meeting = {
        title: String(input.title || "").trim(),
        meetingType: String(input.meetingType || "Client meeting"),
        meetingDate: String(input.meetingDate || "").trim(),
        meetingTime: String(input.meetingTime || "").trim(),
        status: String(input.status || "Scheduled"),
        clientId: String(input.clientId || ""),
        propertyId: String(input.propertyId || ""),
        dealId: String(input.dealId || ""),
        location: String(input.location || "").trim(),
        notes: String(input.notes || "").trim()
      };
      if (!meeting.title) throw new Error("Enter a meeting or follow-up title.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(meeting.meetingDate) || Number.isNaN(Date.parse(meeting.meetingDate))) throw new Error("Choose a valid date.");
      if (meeting.meetingTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(meeting.meetingTime)) throw new Error("Choose a valid time.");
      if (!["Client meeting","Property visit","Call","Follow-up","Document signing","Other"].includes(meeting.meetingType)) throw new Error("Choose a valid meeting type.");
      if (!["Scheduled","Completed","Cancelled","Rescheduled"].includes(meeting.status)) throw new Error("Choose a valid status.");
      if (meeting.clientId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='contact' AND deleted_at IS NULL").get(meeting.clientId)) throw new Error("Select an active client.");
      if (meeting.propertyId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='property' AND deleted_at IS NULL").get(meeting.propertyId)) throw new Error("Select an active property.");
      if (meeting.dealId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='deal' AND deleted_at IS NULL").get(meeting.dealId)) throw new Error("Select an active deal.");
      if (input.id) {
        const result=db.prepare("UPDATE records SET data_json=?, revision=revision+1, updated_at=? WHERE id=? AND record_type='meeting' AND deleted_at IS NULL").run(JSON.stringify(meeting),now,input.id);
        if (!result.changes) throw new Error("This meeting could not be found. Refresh and try again.");
        return {id:input.id,...meeting,updatedAt:now};
      }
      const id=randomUUID();
      db.prepare("INSERT INTO records (id,record_type,data_json,revision,created_at,updated_at) VALUES (?,'meeting',?,1,?,?)").run(id,JSON.stringify(meeting),now,now);
      return {id,...meeting,createdAt:now,updatedAt:now,revision:1};
    },
    archiveMeeting(id) {
      const now=new Date().toISOString();
      const result=db.prepare("UPDATE records SET deleted_at=?, updated_at=?, revision=revision+1 WHERE id=? AND record_type='meeting' AND deleted_at IS NULL").run(now,now,String(id));
      if (!result.changes) throw new Error("This meeting could not be found or is already archived.");
      return {success:true};
    },
    listDealCommissions() {
      return db.prepare("SELECT id, deal_id AS dealId, data_json, created_at AS createdAt, updated_at AS updatedAt FROM deal_commissions ORDER BY updated_at DESC")
        .all().map(row => ({ id: row.id, ...JSON.parse(row.data_json), dealId: row.dealId, createdAt: row.createdAt, updatedAt: row.updatedAt }));
    },
    saveDealCommission(input) {
      const dealId = String(input.dealId || "");
      const dealRow = db.prepare("SELECT id, data_json FROM records WHERE id = ? AND record_type = 'deal' AND deleted_at IS NULL").get(dealId);
      if (!dealRow) throw new Error("Select an active deal before setting commission terms.");
      const method = String(input.method || "Fixed");
      const rate = String(input.rate ?? "").trim();
      if (!["Fixed", "Percentage"].includes(method)) throw new Error("Choose Fixed or Percentage commission.");
      if (!/^\d+(?:\.\d{1,2})?$/.test(rate) || Number(rate) <= 0 || (method === "Percentage" && Number(rate) > 100))
        throw new Error("Enter a valid commission amount or percentage.");
      if (!Array.isArray(input.payers) || !input.payers.length) throw new Error("Add at least one commission payer.");
      const validMoney = v => /^\d+(?:\.\d{1,2})?$/.test(String(v ?? "")) && Number(v) > 0;
      const payers = input.payers.map(p => {
        const role = String(p.role || "");
        if (!["Buyer", "Seller", "Landlord", "Tenant", "Other"].includes(role) || !validMoney(p.amount))
          throw new Error("Each payer needs a valid role and agreed amount.");
        return { role, amount: String(p.amount), receivedAmount: String(p.receivedAmount || "0") };
      });
      const agents = (Array.isArray(input.agents) ? input.agents : []).map(a => {
        const name = String(a.name || "").trim(), shareAmount = String(a.shareAmount || "");
        if (!name || name.length > 120 || !validMoney(shareAmount)) throw new Error("Each co-agent needs a name and a valid share amount.");
        return { name, shareAmount };
      });
      const total = payers.reduce((n,p) => n + Number(p.amount), 0);
      const otherShares = agents.reduce((n,a) => n + Number(a.shareAmount), 0);
      if (otherShares > total + 0.000001) throw new Error("Co-agent shares cannot exceed the total agreed commission.");
      const now = new Date().toISOString();
      const existing = db.prepare("SELECT id, created_at FROM deal_commissions WHERE deal_id = ?").get(dealId);
      const id = existing?.id || randomUUID();
      const old = existing ? JSON.parse(db.prepare("SELECT data_json FROM deal_commissions WHERE id = ?").get(id).data_json) : null;
      if (old?.receipts?.length && old.payers.map(p => p.role).join("|") !== payers.map(p => p.role).join("|"))
        throw new Error("Payer roles and order cannot be changed after receipts have been recorded. Keep the original payer rows to protect receipt history.");
      if (old?.agents?.some(a => (a.payouts || []).length) && old.agents.map(a => a.name.trim().toLowerCase()).join("|") !== agents.map(a => a.name.trim().toLowerCase()).join("|"))
        throw new Error("Co-agent names and order cannot be changed after payouts have been recorded. Keep the original rows to protect payout history.");
      const record = { method, rate, payers: payers.map((p,i) => {
        const receivedAmount = old?.payers?.[i]?.receivedAmount || p.receivedAmount;
        if (Number(receivedAmount) > Number(p.amount)) throw new Error("An agreed payer amount cannot be lower than receipts already recorded.");
        return {...p, receivedAmount};
      }), agents: agents.map((a) => {
        const previous = old?.agents?.find(x => x.name.trim().toLowerCase() === a.name.trim().toLowerCase());
        const receivedAmount = previous?.receivedAmount || "0";
        if (Number(receivedAmount) > Number(a.shareAmount)) throw new Error("A co-agent share cannot be reduced below the amount already paid.");
        return {...a, receivedAmount, payouts: previous?.payouts || []};
      }), receipts: old?.receipts || [], notes: String(input.notes || "").trim() };
      if (record.notes.length > 1500) throw new Error("Commission notes are too long.");
      db.prepare(`INSERT INTO deal_commissions(id,deal_id,data_json,created_at,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(deal_id) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at, revision=deal_commissions.revision+1`)
        .run(id, dealId, JSON.stringify(record), existing?.created_at || now, now);
      return { id, dealId, ...record, createdAt: existing?.created_at || now, updatedAt: now };
    },
    addCommissionReceipt(input) {
      const commissionId = String(input.commissionId || "");
      const amount = String(input.amount ?? "").trim();
      const payerIndex = Number(input.payerIndex);
      const paymentDate = String(input.paymentDate || "").trim();
      const paymentMethod = String(input.paymentMethod || "Cash");
      const reference = String(input.reference || "").trim();
      const notes = String(input.notes || "").trim();
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new Error("Enter a receipt amount greater than zero.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(Date.parse(paymentDate))) throw new Error("Choose a valid receipt date.");
      if (!["Cash","Bank transfer","Cheque","Online","Other"].includes(paymentMethod)) throw new Error("Choose a valid payment method.");
      const row = db.prepare("SELECT * FROM deal_commissions WHERE id = ?").get(commissionId);
      if (!row) throw new Error("Commission terms were not found.");
      const record = JSON.parse(row.data_json);
      const payer = record.payers[payerIndex];
      if (!payer) throw new Error("Choose a valid commission payer.");
      const remaining = Number(payer.amount) - Number(payer.receivedAmount || 0);
      if (Number(amount) > remaining + 0.000001) throw new Error("Receipt exceeds this payer's outstanding commission.");
      const receipt = { id: randomUUID(), payerRole: payer.role, payerIndex, amount, paymentDate, paymentMethod, reference, notes };
      payer.receivedAmount = (Number(payer.receivedAmount || 0) + Number(amount)).toFixed(2).replace(/\.00$/, "");
      record.receipts = [...(record.receipts || []), receipt];
      const now = new Date().toISOString();
      db.prepare("UPDATE deal_commissions SET data_json = ?, updated_at = ?, revision = revision + 1 WHERE id = ?").run(JSON.stringify(record), now, commissionId);
      return { ...receipt, receivedAmount: payer.receivedAmount };
    },
    addCommissionPayout(input) {
      const commissionId = String(input.commissionId || "");
      const agentIndex = Number(input.agentIndex);
      const amount = String(input.amount ?? "").trim();
      const paymentDate = String(input.paymentDate || "").trim();
      const paymentMethod = String(input.paymentMethod || "Cash");
      const reference = String(input.reference || "").trim();
      const notes = String(input.notes || "").trim();
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new Error("Enter a payout amount greater than zero.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(Date.parse(paymentDate))) throw new Error("Choose a valid payout date.");
      if (!["Cash","Bank transfer","Cheque","Online","Other"].includes(paymentMethod)) throw new Error("Choose a valid payment method.");
      if (reference.length > 120 || notes.length > 1000) throw new Error("Reference or notes are too long.");
      const row = db.prepare("SELECT * FROM deal_commissions WHERE id = ?").get(commissionId);
      if (!row) throw new Error("Commission terms were not found.");
      const record = JSON.parse(row.data_json);
      const agent = record.agents?.[agentIndex];
      if (!agent) throw new Error("Choose a valid co-agent.");
      const paid = Number(agent.receivedAmount || 0);
      const remaining = Number(agent.shareAmount) - paid;
      if (Number(amount) > remaining + 0.000001) throw new Error("Payout exceeds this co-agent's outstanding share.");
      const payout = { id: randomUUID(), agentName: agent.name, agentIndex, amount, paymentDate, paymentMethod, reference, notes };
      agent.receivedAmount = (paid + Number(amount)).toFixed(2).replace(/\.00$/, "");
      agent.payouts = [...(agent.payouts || []), payout];
      const now = new Date().toISOString();
      db.prepare("UPDATE deal_commissions SET data_json = ?, updated_at = ?, revision = revision + 1 WHERE id = ?").run(JSON.stringify(record), now, commissionId);
      return { ...payout, receivedAmount: agent.receivedAmount };
    },
    listLedgerEntries() {
      return db.prepare(`
        SELECT id, data_json, created_at, updated_at, revision
        FROM records
        WHERE record_type = 'ledger_entry' AND deleted_at IS NULL
        ORDER BY json_extract(data_json, '$.entryDate') DESC, created_at DESC
      `).all().map(row => ({
        id: row.id,
        ...JSON.parse(row.data_json),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        revision: row.revision
      }));
    },
    listFinancePayments(entryId) {
      return db.prepare(`
        SELECT id, amount, payment_date AS paymentDate, payment_method AS paymentMethod,
          reference, notes, created_at AS createdAt
        FROM finance_payments
        WHERE ledger_entry_id = ?
        ORDER BY payment_date DESC, created_at DESC
      `).all(String(entryId));
    },
    addFinancePayment(input) {
      const entryId = String(input.entryId || "");
      const amount = String(input.amount ?? "").trim();
      const paymentDate = String(input.paymentDate || "").trim();
      const paymentMethod = String(input.paymentMethod || "Cash");
      const reference = String(input.reference || "").trim();
      const notes = String(input.notes || "").trim();
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isFinite(Number(amount)) || Number(amount) <= 0)
        throw new Error("Enter a payment amount greater than zero, using up to two decimal places.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(Date.parse(paymentDate)))
        throw new Error("Choose a valid payment date.");
      if (!["Cash", "Bank transfer", "Cheque", "Online", "Other"].includes(paymentMethod))
        throw new Error("Choose a valid payment method.");
      if (reference.length > 120 || notes.length > 1000) throw new Error("Reference or notes are too long.");
      const add = db.transaction(() => {
        const row = db.prepare("SELECT data_json FROM records WHERE id = ? AND record_type = 'ledger_entry' AND deleted_at IS NULL").get(entryId);
        if (!row) throw new Error("This finance entry could not be found.");
        const entry = JSON.parse(row.data_json);
        const current = db.prepare("SELECT COALESCE(SUM(CAST(amount AS REAL)), 0) AS total FROM finance_payments WHERE ledger_entry_id = ?").get(entryId).total;
        const remaining = Number(entry.amount) - current;
        if (Number(amount) > remaining + 0.000001) throw new Error("This payment is greater than the remaining balance.");
        const now = new Date().toISOString();
        const id = randomUUID();
        db.prepare(`
          INSERT INTO finance_payments
            (id, ledger_entry_id, amount, payment_date, payment_method, reference, notes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, entryId, amount, paymentDate, paymentMethod, reference, notes, now);
        const paid = current + Number(amount);
        entry.paidAmount = paid.toFixed(2).replace(/\.00$/, "");
        entry.paymentStatus = paid <= 0 ? "Unpaid" : paid >= Number(entry.amount) - 0.000001 ? "Paid" : "Partial";
        db.prepare("UPDATE records SET data_json = ?, revision = revision + 1, updated_at = ? WHERE id = ?")
          .run(JSON.stringify(entry), now, entryId);
        return { id, entryId, amount, paymentDate, paymentMethod, reference, notes, createdAt: now,
          paidAmount: entry.paidAmount, paymentStatus: entry.paymentStatus,
          remaining: Math.max(0, Number(entry.amount) - paid) };
      });
      return add();
    },
    saveLedgerEntry(input) {
      const now = new Date().toISOString();
      const entry = {
        transactionType: String(input.transactionType || "Income"),
        title: String(input.title || "").trim(),
        category: String(input.category || "Other").trim(),
        amount: String(input.amount ?? "").trim(),
        entryDate: String(input.entryDate || "").trim(),
        propertyId: String(input.propertyId || ""),
        clientId: String(input.clientId || ""),
        dealId: String(input.dealId || ""),
        paymentMethod: String(input.paymentMethod || "Cash"),
        reference: String(input.reference || "").trim(),
        notes: String(input.notes || "").trim(),
        dueDate: String(input.dueDate || "").trim(),
        paidAmount: String(input.paidAmount ?? (input.paymentStatus === "Paid" ? input.amount ?? "0" : "0")).trim(),
        paymentStatus: String(input.paymentStatus || "Unpaid")
      };
      if (input.id) {
        const history = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(CAST(amount AS REAL)), 0) AS total FROM finance_payments WHERE ledger_entry_id = ?").get(String(input.id));
        if (history.count > 0) {
          entry.paidAmount = String(Number(history.total).toFixed(2).replace(/\.00$/, ""));
          entry.paymentStatus = history.total <= 0 ? "Unpaid" : history.total >= Number(entry.amount) ? "Paid" : "Partial";
        }
      }
      const validAmount = /^\d+(?:\.\d{1,2})?$/.test(entry.amount) && Number.isFinite(Number(entry.amount)) && Number(entry.amount) > 0;
      if (!["Income", "Expense"].includes(entry.transactionType)) throw new Error("Choose Income or Expense.");
      if (!entry.title) throw new Error("Enter a transaction description.");
      if (!entry.category) throw new Error("Enter a transaction category.");
      if (!validAmount) throw new Error("Enter an amount greater than zero, using digits and up to two decimal places.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.entryDate) || Number.isNaN(Date.parse(entry.entryDate))) throw new Error("Choose a valid transaction date.");
      if (!["Cash", "Bank transfer", "Cheque", "Online", "Other"].includes(entry.paymentMethod)) throw new Error("Choose a valid payment method.");
      if (!/^\d+(?:\.\d{1,2})?$/.test(entry.paidAmount) || !Number.isFinite(Number(entry.paidAmount)) || Number(entry.paidAmount) < 0 || Number(entry.paidAmount) > Number(entry.amount)) throw new Error("Enter a paid amount between zero and the total amount.");
      entry.paymentStatus = Number(entry.paidAmount) === 0 ? "Unpaid" : Number(entry.paidAmount) >= Number(entry.amount) ? "Paid" : "Partial";
      if (entry.dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(entry.dueDate) || Number.isNaN(Date.parse(entry.dueDate)))) throw new Error("Choose a valid payment due date.");

      if (entry.reference.length > 120 || entry.notes.length > 2000) throw new Error("Reference or notes exceed the allowed length.");
      if (entry.propertyId && !db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'property' AND deleted_at IS NULL").get(entry.propertyId)) throw new Error("Select an active property or clear the property field.");
      if (entry.clientId && !db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'contact' AND deleted_at IS NULL").get(entry.clientId)) throw new Error("Select an active client or clear the client field.");
      if (entry.dealId && !db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'deal' AND deleted_at IS NULL").get(entry.dealId)) throw new Error("Select an active deal or clear the deal field.");
      if (input.id) {
        const result = db.prepare(`
          UPDATE records SET data_json = ?, revision = revision + 1, updated_at = ?
          WHERE id = ? AND record_type = 'ledger_entry' AND deleted_at IS NULL
        `).run(JSON.stringify(entry), now, input.id);
        if (!result.changes) throw new Error("This transaction could not be found. Refresh and try again.");
        return { id: input.id, ...entry, updatedAt: now };
      }
      const id = randomUUID();
      db.prepare(`
        INSERT INTO records (id, record_type, data_json, revision, created_at, updated_at)
        VALUES (?, 'ledger_entry', ?, 1, ?, ?)
      `).run(id, JSON.stringify(entry), now, now);
      return { id, ...entry, createdAt: now, updatedAt: now, revision: 1 };
    },
    archiveLedgerEntry(id) {
      const now = new Date().toISOString();
      const result = db.prepare(`
        UPDATE records SET deleted_at = ?, updated_at = ?, revision = revision + 1
        WHERE id = ? AND record_type = 'ledger_entry' AND deleted_at IS NULL
      `).run(now, now, id);
      if (!result.changes) throw new Error("This transaction could not be found or is already archived.");
      return { success: true };
    },
    deleteLedgerEntry(id) {
      const result = db.prepare("DELETE FROM records WHERE id = ? AND record_type = 'ledger_entry'").run(String(id));
      if (!result.changes) throw new Error("This transaction could not be found.");
      return { success: true };
    },
    listMediaAssets() {
      return db.prepare("SELECT id,file_name AS fileName,mime_type AS mimeType,file_size AS fileSize,category,description,property_id AS propertyId,client_id AS clientId,deal_id AS dealId,created_at AS createdAt FROM media_assets WHERE deleted_at IS NULL ORDER BY created_at DESC").all();
    },
    addMediaAsset(input) {
      const id = randomUUID();
      const now = new Date().toISOString();
      const asset = {
        fileName: String(input.fileName || "").trim(),
        storedName: String(input.storedName || "").trim(),
        filePath: String(input.filePath || "").trim(),
        mimeType: String(input.mimeType || "").slice(0,120),
        fileSize: Number(input.fileSize || 0),
        category: String(input.category || "Other"),
        description: String(input.description || "").trim(),
        propertyId: String(input.propertyId || ""),
        clientId: String(input.clientId || ""),
        dealId: String(input.dealId || "")
      };
      if (!asset.fileName || !asset.storedName || !asset.filePath) throw new Error("The selected file could not be saved.");
      if (!Number.isSafeInteger(asset.fileSize) || asset.fileSize < 0) throw new Error("Invalid file size.");
      if (!["Photo","Video","Document","Other"].includes(asset.category)) throw new Error("Choose a valid file category.");
      if (asset.description.length > 500) throw new Error("Description is too long.");
      if (asset.propertyId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='property' AND deleted_at IS NULL").get(asset.propertyId)) throw new Error("Select an active property.");
      if (asset.clientId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='contact' AND deleted_at IS NULL").get(asset.clientId)) throw new Error("Select an active client.");
      if (asset.dealId && !db.prepare("SELECT id FROM records WHERE id=? AND record_type='deal' AND deleted_at IS NULL").get(asset.dealId)) throw new Error("Select an active deal.");
      db.prepare("INSERT INTO media_assets (id,file_name,stored_name,file_path,mime_type,file_size,category,description,property_id,client_id,deal_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(id,asset.fileName,asset.storedName,asset.filePath,asset.mimeType,asset.fileSize,asset.category,asset.description,asset.propertyId,asset.clientId,asset.dealId,now);
      return {id,fileName:asset.fileName,mimeType:asset.mimeType,fileSize:asset.fileSize,category:asset.category,description:asset.description,propertyId:asset.propertyId,clientId:asset.clientId,dealId:asset.dealId,createdAt:now};
    },
    getMediaAsset(id) {
      return db.prepare("SELECT id,file_name AS fileName,stored_name AS storedName,file_path AS filePath,mime_type AS mimeType,file_size AS fileSize,category,description,property_id AS propertyId,client_id AS clientId,deal_id AS dealId FROM media_assets WHERE id=? AND deleted_at IS NULL").get(String(id));
    },
    deleteMediaAsset(id) {
      const result = db.prepare("UPDATE media_assets SET deleted_at=?, revision=revision+1 WHERE id=? AND deleted_at IS NULL").run(new Date().toISOString(),String(id));
      if (!result.changes) throw new Error("This file could not be found or is already removed.");
      return {success:true};
    },
    listProperties() {
      return listPropertiesQuery.all().map(row => ({
        id: row.id,
        ...JSON.parse(row.data_json),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        revision: row.revision
      }));
    },
    saveProperty(input) {
      const now = new Date().toISOString();
      const property = {
        title: String(input.title || "").trim(),
        category: String(input.category || "House"),
        listingType: String(input.listingType || "For Sale"),
        location: String(input.location || "").trim(),
        area: String(input.area || "").trim(),
        areaUnit: String(input.areaUnit || "Marla"),
        price: String(input.price || "").trim(),
        status: String(input.status || "Available"),
        description: String(input.description || "").trim()
      };

      if (!property.title || !property.location || !property.area || !property.price) {
        throw new Error("Please complete the title, location, area and price fields.");
      }
      if (!["House", "Plot", "Apartment", "Commercial"].includes(property.category)) {
        throw new Error("Choose a valid property category.");
      }
      if (!["For Sale", "For Rent"].includes(property.listingType)) {
        throw new Error("Choose Sale or Rent.");
      }
      if (!["Available", "Reserved", "Sold", "Rented"].includes(property.status)) {
        throw new Error("Choose a valid property status.");
      }

      if (input.id) {
        const result = updateRecord.run(JSON.stringify(property), now, input.id);
        if (!result.changes) throw new Error("This property could not be found. Refresh the list and try again.");
        return { id: input.id, ...property, updatedAt: now };
      }

      const id = randomUUID();
      insertRecord.run(id, JSON.stringify(property), now, now);
      return { id, ...property, createdAt: now, updatedAt: now, revision: 1 };
    },
    archiveProperty(id) {
      const now = new Date().toISOString();
      const result = archiveRecord.run(now, now, id);
      if (!result.changes) throw new Error("This property could not be found or is already archived.");
      return { success: true };
    },
    importLegacyBackup(legacy, options = {}) {
      const crypto = require("node:crypto");
      const source = "chishti-legacy-json-v1";
      const sections = ["contacts", "properties", "deals", "ledger"];
      if (!legacy || typeof legacy !== "object" || sections.some(key => !Array.isArray(legacy[key]))) {
        throw new Error("This JSON does not match the supported Chishti legacy backup format.");
      }
      for (const key of sections) {
        const seen = new Set();
        for (const item of legacy[key]) {
          if (!item || typeof item !== "object" || Array.isArray(item) || item.id === undefined || item.id === null) {
            throw new Error("The " + key + " section contains a record without a valid ID.");
          }
          const id = String(item.id);
          if (seen.has(id)) throw new Error("The " + key + " section contains duplicate ID " + id + ".");
          seen.add(id);
        }
      }
      const contactIds = new Map(legacy.contacts.map(item => [String(item.id), "legacy:contact:" + String(item.id)]));
      const propertyIds = new Map(legacy.properties.map(item => [String(item.id), "legacy:property:" + String(item.id)]));
      const dealIds = new Map(legacy.deals.map(item => [String(item.id), "legacy:deal:" + String(item.id)]));
      for (const item of legacy.properties) {
        for (const field of ["owner", "tenant"]) {
          const value = item[field];
          if (value !== undefined && value !== null && value !== "" && !contactIds.has(String(value))) {
            throw new Error("Property " + item.id + " references a missing " + field + " contact.");
          }
        }
      }
      for (const item of legacy.deals) {
        if (!propertyIds.has(String(item.property)) || !contactIds.has(String(item.client))) {
          throw new Error("Deal " + item.id + " references a missing property or client.");
        }
      }
      const hash = crypto.createHash("sha256").update(JSON.stringify(legacy)).digest("hex");
      const previous = db.prepare("SELECT value FROM app_metadata WHERE key='legacy_json_import_sha256'").get()?.value;
      if (previous === hash) return { alreadyImported: true, imported: { contacts: 0, properties: 0, deals: 0, ledger: 0 }, hash };
      const now = new Date().toISOString();
      const dateOrNow = value => {
        const text = String(value || "").trim();
        if (/^\\d{4}-\\d{2}-\\d{2}$/.test(text) && !Number.isNaN(Date.parse(text))) return text + "T12:00:00.000Z";
        return now;
      };
      const numeric = value => {
        if (value === null || value === undefined || value === "") return 0;
        const n = Number(String(value).replace(/,/g, "").replace(/[^0-9.-]/g, ""));
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };
      const money = value => String(numeric(value));
      const validMethod = value => ["Cash", "Bank transfer", "Cheque", "Online", "Other"].includes(String(value)) ? String(value) : "Other";
      const contactType = value => {
        const type = String(value || "").toLowerCase();
        if (type === "buyer") return "Buyer";
        if (type === "seller") return "Seller";
        if (type === "tenant" || type === "rental" || type === "renter") return "Tenant";
        if (type === "landlord" || type === "owner") return "Landlord";
        return "Other";
      };
      const propertyCategory = value => {
        const type = String(value || "").toLowerCase();
        if (type.includes("plot") || type.includes("land")) return "Plot";
        if (type.includes("flat") || type.includes("apartment")) return "Apartment";
        if (type.includes("commercial") || type.includes("shop") || type.includes("office")) return "Commercial";
        return "House";
      };
      const insert = db.prepare("INSERT INTO records(id,record_type,legacy_id,data_json,revision,created_at,updated_at,deleted_at) VALUES(?,?,?,?,1,?,?,NULL)");
      const result = { contacts: 0, properties: 0, deals: 0, ledger: 0 };
      const tx = db.transaction(() => {
        if (options.replaceExisting === true) {
          db.prepare("DELETE FROM deal_commissions").run();
          db.prepare("DELETE FROM records").run();
        }
        const exists = id => !!db.prepare("SELECT 1 FROM records WHERE id=?").get(id);
        for (const old of legacy.contacts) {
          const id = contactIds.get(String(old.id));
          if (exists(id)) continue;
          const fullName = String(old.name || "").trim() || "Unnamed legacy contact";
          const interestedIn = [old.category, old.propType].filter(Boolean).map(String).join(" · ");
          const notes = [old.notes, old.company ? "Company: " + old.company : "", old.budget !== undefined && old.budget !== "" ? "Budget: " + old.budget : "", old.source ? "Source: " + old.source : ""].filter(Boolean).join("\\n");
          const data = { fullName, phone: String(old.phone || "").trim(), email: "", clientType: contactType(old.type), interestedIn, location: String(old.location || "").trim(), notes, legacyData: old };
          insert.run(id, "contact", source + ":contacts:" + old.id, JSON.stringify(data), now, now);
          result.contacts++;
        }
        for (const old of legacy.properties) {
          const id = propertyIds.get(String(old.id));
          if (exists(id)) continue;
          const size = String(old.size || "").trim();
          const match = size.match(/^([0-9]+(?:\\.[0-9]+)?)\\s*(.*)$/);
          const area = match ? match[1] : size;
          const unitText = match?.[2] || "Marla";
          const areaUnit = /kanal/i.test(unitText) ? "Kanal" : /sq/i.test(unitText) ? "Sq Ft" : "Marla";
          const statusText = String(old.status || "").toLowerCase();
          const status = statusText === "sold" ? "Sold" : statusText === "rented" ? "Rented" : statusText === "reserved" ? "Reserved" : "Available";
          const listingType = status === "Rented" || (numeric(old.rent) > 0 && !numeric(old.price)) ? "For Rent" : "For Sale";
          const data = {
            title: String(old.title || "").trim() || "Legacy property " + old.id,
            category: propertyCategory(old.ptype),
            listingType,
            location: String(old.location || "").trim() || "Not specified",
            area: area || "1",
            areaUnit,
            price: money(old.price || old.rent || old.budget || old.soldPrice),
            status,
            description: [old.notes, old.ownership ? "Ownership: " + old.ownership : "", old.rentDue ? "Rent due day: " + old.rentDue : "", old.agreementEnd ? "Agreement ends: " + old.agreementEnd : "", old.soldDate ? "Sold date: " + old.soldDate : ""].filter(Boolean).join("\\n"),
            ownerClientId: old.owner === undefined || old.owner === "" ? "" : contactIds.get(String(old.owner)) || "",
            tenantClientId: old.tenant === undefined || old.tenant === "" ? "" : contactIds.get(String(old.tenant)) || "",
            legacyData: old
          };
          insert.run(id, "property", source + ":properties:" + old.id, JSON.stringify(data), now, now);
          result.properties++;
        }
        for (const old of legacy.deals) {
          const id = dealIds.get(String(old.id));
          if (exists(id)) continue;
          const dealType = String(old.kind || "").toLowerCase().startsWith("rent") ? "Rental" : "Sale";
          const amount = numeric(old.value || old.amount);
          const received = Math.min(amount, numeric(old.received));
          const complete = amount > 0 && received >= amount;
          const common = {
            title: (dealType === "Rental" ? "Rental" : "Sale") + " · " + String(old.date || "Legacy deal"),
            dealType,
            propertyId: propertyIds.get(String(old.property)),
            clientId: contactIds.get(String(old.client)),
            status: complete ? "Completed" : "Reserved",
            notes: [old.notes, old.pct !== undefined && old.pct !== "" ? "Legacy commission rate: " + old.pct : "", old.amount ? "Legacy amount: " + old.amount : "", old.received ? "Legacy received: " + old.received : ""].filter(Boolean).join("\\n"),
            legacyData: old
          };
          const data = dealType === "Rental"
            ? { ...common, monthlyRent: money(amount), securityDeposit: money(amount * Math.max(0, numeric(old.depositMonths))), depositMultiplier: ["1","2","3"].includes(String(old.depositMonths)) ? String(old.depositMonths) : "Custom", rentDurationMonths: "11", tenancyStartDate: String(old.date || ""), tenancyEndDate: "" }
            : { ...common, agreedPrice: money(amount), advance: money(received), dealDate: String(old.date || ""), expectedDate: String(old.receivedDate || "") };
          insert.run(id, "deal", source + ":deals:" + old.id, JSON.stringify(data), dateOrNow(old.date), now);
          result.deals++;
        }
        for (const old of legacy.ledger) {
          const id = "legacy:ledger:" + String(old.id);
          if (exists(id)) continue;
          const party = String(old.party || "").trim().toLocaleLowerCase();
          const matchedContact = legacy.contacts.find(contact => String(contact.name || "").trim().toLocaleLowerCase() === party);
          const propertyId = old.property === undefined || old.property === "" ? "" : propertyIds.get(String(old.property)) || "";
          const amount = money(old.amount);
          const data = {
            transactionType: String(old.dir || "").toLowerCase() === "income" ? "Income" : "Expense",
            title: String(old.cat || "Legacy transaction"),
            category: String(old.cat || "Other"),
            amount,
            entryDate: /^\\d{4}-\\d{2}-\\d{2}$/.test(String(old.date || "")) ? String(old.date) : now.slice(0,10),
            propertyId,
            clientId: matchedContact ? contactIds.get(String(matchedContact.id)) : "",
            dealId: "",
            paymentMethod: validMethod(old.method),
            reference: "",
            notes: [old.notes, old.party ? "Party: " + old.party : ""].filter(Boolean).join("\\n"),
            paidAmount: amount,
            paymentStatus: "Paid",
            legacyData: old
          };
          insert.run(id, "ledger_entry", source + ":ledger:" + old.id, JSON.stringify(data), dateOrNow(old.date), now);
          result.ledger++;
        }
        db.prepare("INSERT INTO app_metadata(key,value) VALUES('legacy_json_import_sha256',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(hash);
        db.prepare("INSERT INTO app_metadata(key,value) VALUES('legacy_json_imported_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(now);
      });
      tx();
      return { alreadyImported: false, imported: result, hash, replacedExisting: options.replaceExisting === true };
    },
    getMonthlyReminderMonth() {
      const row = db.prepare("SELECT value FROM app_metadata WHERE key = ?").get("monthly_payment_reminder_month");
      return row?.value || "";
    },
    setMonthlyReminderMonth(month) {
      db.prepare("INSERT INTO app_metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run("monthly_payment_reminder_month", String(month));
      return { success: true };
    },
    getBusinessProfile() {
      const row = db.prepare("SELECT value FROM app_metadata WHERE key = ?").get("business_profile");
      const defaults = { businessName: "Chishti & Sons Real Estate", tagline: "", phone: "", email: "", address: "", city: "", notes: "" };
      if (!row) return defaults;
      try { return { ...defaults, ...JSON.parse(row.value) }; }
      catch { return defaults; }
    },
    saveBusinessProfile(input) {
      const profile = {
        businessName: String(input.businessName || "").trim(),
        tagline: String(input.tagline || "").trim(),
        phone: String(input.phone || "").trim(),
        email: String(input.email || "").trim(),
        address: String(input.address || "").trim(),
        city: String(input.city || "").trim(),
        notes: String(input.notes || "").trim()
      };
      if (!profile.businessName) throw new Error("Please enter your business name.");
      if (profile.businessName.length > 120 || profile.tagline.length > 180 || profile.phone.length > 50 || profile.email.length > 160 || profile.address.length > 240 || profile.city.length > 100 || profile.notes.length > 1000) {
        throw new Error("One or more fields exceed the allowed length.");
      }
      db.prepare("INSERT INTO app_metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .run("business_profile", JSON.stringify(profile));
      return profile;
    },
    checkpoint() { return db.pragma("wal_checkpoint(FULL)"); },
    backup(filePath) { return db.backup(filePath); },
    close() { db.close(); }
  };
}

module.exports = { openDatabase };
