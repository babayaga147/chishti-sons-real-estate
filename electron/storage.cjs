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
        const agreed = Number(deal.agreedPrice);
        const advance = Number(deal.advance);
        return { id: row.id, ...deal, balance: Math.max(0, agreed - advance), createdAt: row.created_at, updatedAt: row.updated_at, revision: row.revision };
      });
    },
    saveDeal(input) {
      const now = new Date().toISOString();
      const deal = {
        title: String(input.title || "").trim(),
        dealType: String(input.dealType || "Sale"),
        propertyId: String(input.propertyId || ""),
        clientId: String(input.clientId || ""),
        agreedPrice: String(input.agreedPrice ?? "").trim(),
        advance: String(input.advance ?? "0").trim(),
        status: String(input.status || "Draft"),
        dealDate: String(input.dealDate || ""),
        expectedDate: String(input.expectedDate || ""),
        notes: String(input.notes || "").trim()
      };
      const validAmount = value => /^\\d+(?:\\.\\d{1,2})?$/.test(value) && Number.isFinite(Number(value));
      if (!deal.title || !deal.propertyId || !deal.clientId || !deal.agreedPrice) throw new Error("Complete the title, property, client and agreed amount fields.");
      if (!validAmount(deal.agreedPrice) || !validAmount(deal.advance)) throw new Error("Enter valid non-negative amounts, using digits and an optional decimal point.");
      if (Number(deal.advance) > Number(deal.agreedPrice)) throw new Error("Advance cannot be greater than the agreed amount.");
      if (!["Sale", "Rental"].includes(deal.dealType)) throw new Error("Choose Sale or Rental.");
      if (!["Draft", "Negotiation", "Reserved", "Completed", "Cancelled"].includes(deal.status)) throw new Error("Choose a valid deal status.");
      const property = db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'property' AND deleted_at IS NULL").get(deal.propertyId);
      const client = db.prepare("SELECT id FROM records WHERE id = ? AND record_type = 'contact' AND deleted_at IS NULL").get(deal.clientId);
      if (!property) throw new Error("Select an active property from the Properties module.");
      if (!client) throw new Error("Select an active client from the Clients module.");
      if (input.id) {
        const result = db.prepare(`
          UPDATE records SET data_json = ?, revision = revision + 1, updated_at = ?
          WHERE id = ? AND record_type = 'deal' AND deleted_at IS NULL
        `).run(JSON.stringify(deal), now, input.id);
        if (!result.changes) throw new Error("This deal could not be found. Refresh and try again.");
        return { id: input.id, ...deal, balance: Number(deal.agreedPrice) - Number(deal.advance), updatedAt: now };
      }
      const id = randomUUID();
      db.prepare(`
        INSERT INTO records (id, record_type, data_json, revision, created_at, updated_at)
        VALUES (?, 'deal', ?, 1, ?, ?)
      `).run(id, JSON.stringify(deal), now, now);
      return { id, ...deal, balance: Number(deal.agreedPrice) - Number(deal.advance), createdAt: now, updatedAt: now, revision: 1 };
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
    close() { db.close(); }
  };
}

module.exports = { openDatabase };
