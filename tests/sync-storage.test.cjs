const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../electron/storage.cjs");

function makeDb() {
  const db = openDatabase(":memory:");
  return { db, close: () => db.close() };
}

function incoming(sourceDeviceId, overrides = {}) {
  return {
    changeId: "remote-change-001",
    recordId: "remote-record-001",
    operation: "upsert",
    revision: 1,
    sourceDeviceId,
    entityType: "contact",
    baseRevision: 0,
    journalVersion: 2,
    payload: {
      id: "remote-record-001",
      recordType: "contact",
      data: { fullName: "Synthetic Sync Test", phone: "03000000000", email: "", clientType: "Buyer" },
      createdAt: "2026-12-30T00:00:00.000Z",
      updatedAt: "2026-12-30T00:00:00.000Z"
    },
    ...overrides
  };
}

test("peer acknowledgements are isolated per trusted device", () => {
  const { db, close } = makeDb();
  try {
    db.saveContact({ fullName: "Synthetic Local", phone: "03000000001" });
    assert.equal(db.getSyncStatus().pendingChanges, 1);
    const peerA = { deviceId: "peer-a", deviceName: "Android test A", platform: "android" };
    const peerB = { deviceId: "peer-b", deviceName: "Android test B", platform: "android" };
    db.registerTrustedSyncPeer(peerA);
    db.registerTrustedSyncPeer(peerB);

    const changesA = db.listPendingSyncChangesForPeer(peerA.deviceId);
    assert.equal(changesA.length, 1);
    db.acknowledgeSyncChangesForPeer(peerA.deviceId, [changesA[0].changeId]);

    assert.equal(db.listPendingSyncChangesForPeer(peerA.deviceId).length, 0);
    assert.equal(db.listPendingSyncChangesForPeer(peerB.deviceId).length, 1);
    assert.equal(db.getSyncStatus().pendingChanges, 1);
    const changesB = db.listPendingSyncChangesForPeer(peerB.deviceId);
    db.acknowledgeSyncChangesForPeer(peerB.deviceId, [changesB[0].changeId]);
    assert.equal(db.getSyncStatus().pendingChanges, 0);
    const peerC = { deviceId: "peer-c", deviceName: "Android test C", platform: "android" };
    db.registerTrustedSyncPeer(peerC);
    assert.equal(db.getSyncStatus().pendingChanges, 1);
  } finally { close(); }
});

test("trusted incoming record applies once and duplicate delivery is harmless", () => {
  const { db, close } = makeDb();
  try {
    db.registerTrustedSyncPeer({ deviceId: "android-peer", deviceName: "Android test", platform: "android" });
    const change = incoming("android-peer");
    assert.equal(db.applyIncomingRecordChange(change), "applied");
    assert.equal(db.applyIncomingRecordChange(change), "duplicate");
    assert.equal(db.listContacts().filter(row => row.id === change.recordId).length, 1);
    assert.equal(db.listContacts().find(row => row.id === change.recordId).fullName, "Synthetic Sync Test");
  } finally { close(); }
});

test("concurrent edit creates a conflict without overwriting local data", () => {
  const { db, close } = makeDb();
  try {
    const local = db.saveContact({ fullName: "Local Version", phone: "03000000002" });
    const peerId = "android-conflict-peer";
    db.registerTrustedSyncPeer({ deviceId: peerId, deviceName: "Android conflict test", platform: "android" });
    const change = incoming(peerId, {
      changeId: "remote-conflict-001",
      recordId: local.id,
      baseRevision: 0,
      payload: {
        id: local.id,
        recordType: "contact",
        data: { fullName: "Remote Version", phone: "03000000003", email: "", clientType: "Buyer" },
        createdAt: local.createdAt,
        updatedAt: "2026-12-30T00:01:00.000Z"
      }
    });

    assert.equal(db.applyIncomingRecordChange(change), "conflict");
    assert.equal(db.listContacts().find(row => row.id === local.id).fullName, "Local Version");
    assert.equal(db.getSyncStatus().openConflicts, 1);
  } finally { close(); }
});

test("untrusted peers and incomplete payloads are rejected", () => {
  const { db, close } = makeDb();
  try {
    assert.throws(() => db.applyIncomingRecordChange(incoming("unknown-peer")), /unpaired/i);
    db.registerTrustedSyncPeer({ deviceId: "trusted-peer", deviceName: "Trusted test", platform: "android" });
    const malformed = incoming("trusted-peer", {
      changeId: "malformed-001",
      payload: { id: "remote-record-001", recordType: "contact" }
    });
    assert.throws(() => db.applyIncomingRecordChange(malformed), /invalid or unsupported/i);
  } finally { close(); }
});
