const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../electron/storage.cjs");

const legacy = {
  contacts: [
    { id: 1, name: "Legacy Tenant", type: "Rental", phone: "03000000000", location: "Daewoo Road", notes: "Keep this note", last: "2026-12-01", next: "2027-01-01" },
    { id: 2, name: "Legacy Owner", type: "Landlord", phone: "03000000001" }
  ],
  properties: [
    { id: 1, title: "Legacy House", location: "Faisalabad", ptype: "House", size: "5 marla", owner: 2, tenant: 1, price: 30000, status: "Rented", rent: 30000, rentDue: 5 }
  ],
  deals: [
    { id: 1, date: "2026-12-15", kind: "Rent", property: 1, client: 1, value: 30000, amount: 30000, received: 30000, depositMonths: "2", pctClient: 50, pctOwner: 50 }
  ],
  ledger: [
    { id: 1, date: "2026-12-05", dir: "Expense", cat: "Office rent", amount: 22500, property: "", party: "Legacy Owner", method: "Cash", notes: "Paid from office" }
  ],
  mediaNames: ["legacy-house.mp4"]
};

test("legacy JSON import replaces business records, preserves sync identity and maps relationships", () => {
  const db = openDatabase(":memory:");
  try {
    const device = db.getSyncDeviceInfo().deviceId;
    db.registerTrustedSyncPeer({ deviceId: "legacy-import-peer", deviceName: "Paired Android", platform: "android" });
    db.saveContact({ fullName: "Synthetic record to replace", phone: "03000000009" });
    const result = db.importLegacyBackup(legacy, { replaceExisting: true });

    assert.deepEqual(result.imported, { contacts: 2, properties: 1, deals: 1, ledger: 1 });
    assert.equal(db.getSyncDeviceInfo().deviceId, device);
    assert.equal(db.listTrustedSyncPeers().length, 1);
    assert.equal(db.listContacts().some(row => row.fullName === "Synthetic record to replace"), false);
    const tenant = db.listContacts().find(row => row.fullName === "Legacy Tenant");
    assert.equal(tenant.clientType, "Tenant");
    assert.equal(tenant.legacyData.last, "2026-12-01");
    const property = db.listProperties()[0];
    assert.equal(property.ownerClientId, "legacy:contact:2");
    assert.equal(property.tenantClientId, "legacy:contact:1");
    const deal = db.listDeals()[0];
    assert.equal(deal.propertyId, property.id);
    assert.equal(deal.clientId, tenant.id);
    assert.equal(deal.dealType, "Rental");
    const entry = db.listLedgerEntries()[0];
    assert.equal(entry.transactionType, "Expense");
    assert.equal(entry.paymentStatus, "Paid");
    assert.equal(db.getSyncStatus().pendingChanges > 0, true);
  } finally { db.close(); }
});

test("reimporting the same legacy JSON is idempotent", () => {
  const db = openDatabase(":memory:");
  try {
    const first = db.importLegacyBackup(legacy, { replaceExisting: true });
    const second = db.importLegacyBackup(legacy, { replaceExisting: true });
    assert.equal(first.alreadyImported, false);
    assert.equal(second.alreadyImported, true);
    assert.equal(db.listContacts().length, 2);
    assert.equal(db.listProperties().length, 1);
    assert.equal(db.listDeals().length, 1);
    assert.equal(db.listLedgerEntries().length, 1);
  } finally { db.close(); }
});

test("invalid relationships abort import without deleting existing records", () => {
  const db = openDatabase(":memory:");
  try {
    db.saveContact({ fullName: "Keep this record", phone: "03000000002" });
    const invalid = structuredClone(legacy);
    invalid.deals[0].client = 999;
    assert.throws(() => db.importLegacyBackup(invalid, { replaceExisting: true }), /missing property or client/i);
    assert.equal(db.listContacts().length, 1);
    assert.equal(db.listContacts()[0].fullName, "Keep this record");
  } finally { db.close(); }
});
