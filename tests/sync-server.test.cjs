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
