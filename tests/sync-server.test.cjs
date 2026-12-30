const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { LocalSyncServer } = require("../electron/sync-server.cjs");

function makeServer() {
  return new LocalSyncServer({
    database: {},
    app: { getPath: () => "unused" },
    safeStorage: {},
    mainWindow: null
  });
}

test("HTTPS API authenticates a paired device with its bearer token", () => {
  const server = makeServer();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  server.peers.set("android-a", {
    deviceId: "android-a",
    deviceName: "Synthetic Android",
    platform: "android",
    tokenHash
  });

  assert.equal(server.authenticate({ headers: { authorization: `Bearer ${token}` } }).deviceId, "android-a");
  assert.equal(server.authenticate({ headers: { authorization: "Bearer incorrect-token" } }), null);
  assert.equal(server.authenticate({ headers: {} }), null);
});

test("authenticated sync envelopes reject sender spoofing and replayed request IDs", () => {
  const server = makeServer();
  const peer = { deviceId: "android-a" };
  const envelope = {
    protocolVersion: 1,
    senderDeviceId: "android-a",
    requestId: crypto.randomUUID()
  };

  assert.doesNotThrow(() => server.checkEnvelope(envelope, peer));
  assert.throws(() => server.checkEnvelope(envelope, peer), /Repeated sync request/);
  assert.throws(() => server.checkEnvelope({
    protocolVersion: 1,
    senderDeviceId: "another-device",
    requestId: crypto.randomUUID()
  }, peer), /Invalid sync request envelope/);
});

test("transport status never reports a stopped listener as ready", () => {
  const server = makeServer();
  assert.deepEqual(server.getTransportStatus(), { state: "stopped" });
});

const { Readable } = require("node:stream");
const { openDatabase } = require("../electron/storage.cjs");

function fakeHttpRequest(url, body, token) {
  const request = Readable.from([Buffer.from(JSON.stringify(body))]);
  request.method = "POST";
  request.url = url;
  request.headers = token ? { authorization: `Bearer ${token}` } : {};
  return request;
}

function fakeHttpResponse() {
  return {
    headersSent: false,
    destroyed: false,
    statusCode: 0,
    headers: {},
    body: "",
    writeHead(status, headers) { this.statusCode = status; this.headers = headers; this.headersSent = true; },
    end(body) { this.body = String(body || ""); }
  };
}

test("server rejects a paired phone trying to submit another device's changes", async () => {
  const database = openDatabase(":memory:");
  const server = new LocalSyncServer({
    database, app: { getPath: () => "unused" }, safeStorage: {}, mainWindow: null
  });
  const token = crypto.randomBytes(32).toString("base64url");
  server.peers.set("android-a", {
    deviceId: "android-a", deviceName: "Synthetic Android", platform: "android",
    tokenHash: crypto.createHash("sha256").update(token).digest("hex")
  });
  database.registerTrustedSyncPeer({ deviceId: "android-a", deviceName: "Synthetic Android", platform: "android" });
  try {
    const response = fakeHttpResponse();
    await server.handle(fakeHttpRequest("/v1/sync/push", {
      protocolVersion: 1, requestId: crypto.randomUUID(), senderDeviceId: "android-a",
      changes: [{ changeId: "spoofed", sourceDeviceId: "another-device" }]
    }, token), response);
    assert.equal(response.statusCode, 403);
    assert.equal(database.listContacts().length, 0);
  } finally { database.close(); }
});

test("server applies trusted incoming changes and serves peer-specific outgoing changes", async () => {
  const database = openDatabase(":memory:");
  const server = new LocalSyncServer({
    database, app: { getPath: () => "unused" }, safeStorage: {}, mainWindow: null
  });
  const token = crypto.randomBytes(32).toString("base64url");
  server.peers.set("android-b", {
    deviceId: "android-b", deviceName: "Synthetic Android B", platform: "android",
    tokenHash: crypto.createHash("sha256").update(token).digest("hex")
  });
  database.registerTrustedSyncPeer({ deviceId: "android-b", deviceName: "Synthetic Android B", platform: "android" });
  try {
    const incoming = {
      changeId: "android-change-1", recordId: "android-record-1", operation: "upsert",
      revision: 1, sourceDeviceId: "android-b", entityType: "contact", baseRevision: 0,
      journalVersion: 2, payload: {
        id: "android-record-1", recordType: "contact",
        data: { fullName: "Synthetic Android Contact", phone: "03000000000", email: "", clientType: "Buyer" },
        createdAt: "2026-12-30T00:00:00.000Z", updatedAt: "2026-12-30T00:00:00.000Z"
      }
    };
    const pushResponse = fakeHttpResponse();
    await server.handle(fakeHttpRequest("/v1/sync/push", {
      protocolVersion: 1, requestId: crypto.randomUUID(), senderDeviceId: "android-b",
      changes: [incoming]
    }, token), pushResponse);
    assert.equal(pushResponse.statusCode, 200);
    assert.deepEqual(JSON.parse(pushResponse.body).acceptedChangeIds, ["android-change-1"]);
    assert.equal(database.listContacts()[0].fullName, "Synthetic Android Contact");

    database.saveContact({ fullName: "Synthetic Windows Contact", phone: "03000000001" });
    const pullResponse = fakeHttpResponse();
    await server.handle(fakeHttpRequest("/v1/sync/pull", {
      protocolVersion: 1, requestId: crypto.randomUUID(), senderDeviceId: "android-b", limit: 200
    }, token), pullResponse);
    assert.equal(pullResponse.statusCode, 200);
    const changes = JSON.parse(pullResponse.body).changes;
    assert.equal(changes.length, 1);
    assert.equal(changes[0].sourceDeviceId, database.getSyncDeviceInfo().deviceId);

    const ackResponse = fakeHttpResponse();
    await server.handle(fakeHttpRequest("/v1/sync/ack", {
      protocolVersion: 1, requestId: crypto.randomUUID(), senderDeviceId: "android-b",
      changeIds: [changes[0].changeId]
    }, token), ackResponse);
    assert.equal(ackResponse.statusCode, 200);
    assert.equal(JSON.parse(ackResponse.body).acknowledged, 1);
    assert.equal(database.listPendingSyncChangesForPeer("android-b").length, 0);
  } finally { database.close(); }
});

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

test("TLS certificate is generated once and its private key is stored encrypted", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "chishti-sync-test-"));
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: value => Buffer.from(`protected:${value}`),
    decryptString: value => {
      const decoded = value.toString("utf8");
      if (!decoded.startsWith("protected:")) throw new Error("Invalid encrypted test value.");
      return decoded.slice("protected:".length);
    }
  };
  const server = new LocalSyncServer({
    database: {}, app: { getPath: () => directory }, safeStorage, mainWindow: null
  });
  try {
    const first = await server.loadTls();
    const firstFingerprint = server.certFingerprint;
    assert.match(first.key, /BEGIN PRIVATE KEY/);
    assert.match(first.cert, /BEGIN CERTIFICATE/);
    assert.match(firstFingerprint, /^[0-9a-f]{64}$/);
    const stored = JSON.parse(await fs.readFile(path.join(directory, "sync-tls-certificate.json"), "utf8"));
    assert.match(Buffer.from(stored.privateKey, "base64").toString("utf8"), /^protected:/);

    const second = await server.loadTls();
    assert.equal(second.key, first.key);
    assert.equal(server.certFingerprint, firstFingerprint);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("revoking a paired device invalidates its token and outstanding pairing response", async () => {
  const server = makeServer();
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  server.peers.set("android-revoked", {
    deviceId: "android-revoked", deviceName: "Synthetic Android", platform: "android", tokenHash
  });
  server.pending.set("pending-revoke", {
    requestId: "pending-revoke", deviceId: "android-revoked", status: "approved",
    token, createdAt: Date.now()
  });
  let revoked = "";
  server.database.revokeTrustedSyncPeer = id => { revoked = id; return { revoked: true, deviceId: id }; };
  server.savePeers = async () => {};
  await server.revokePeer("android-revoked");
  assert.equal(revoked, "android-revoked");
  assert.equal(server.authenticate({ headers: { authorization: `Bearer ${token}` } }), null);
  assert.equal(server.pending.has("pending-revoke"), false);
});

test("pairing rejects wrong-length codes safely and rate-limits guesses", async () => {
  const server = makeServer();
  server.pairingCode = "12345678";
  server.pairingExpiresAt = Date.now() + 60_000;
  const first = fakeHttpResponse();
  await server.handle(fakeHttpRequest("/v1/pair/request", {
    protocolVersion: 1, pairingCode: "1", deviceId: "android-x",
    deviceName: "Synthetic Android", platform: "android"
  }), first);
  assert.equal(first.statusCode, 403);
  for (let i = 0; i < 9; i++) {
    const response = fakeHttpResponse();
    await server.handle(fakeHttpRequest("/v1/pair/request", {
      protocolVersion: 1, pairingCode: "00000000", deviceId: "android-x",
      deviceName: "Synthetic Android", platform: "android"
    }), response);
  }
  const limited = fakeHttpResponse();
  await server.handle(fakeHttpRequest("/v1/pair/request", {
    protocolVersion: 1, pairingCode: "00000000", deviceId: "android-x",
    deviceName: "Synthetic Android", platform: "android"
  }), limited);
  assert.equal(limited.statusCode, 429);
});
