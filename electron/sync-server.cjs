const https = require("node:https");
const os = require("node:os");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const selfsigned = require("selfsigned");

const PORT = 47831;
const MAX_BODY = 1024 * 1024;
const PROTOCOL_VERSION = 1;
const CODE_TTL_MS = 2 * 60 * 1000;

function privateLanAddress() {
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const item of entries || []) {
      if (item.internal || item.family !== "IPv4") continue;
      const ip = item.address.split(".").map(Number);
      const privateAddress = ip[0] === 10 ||
        (ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31) ||
        (ip[0] === 192 && ip[1] === 168);
      if (privateAddress) return item.address;
    }
  }
  throw new Error("Connect this PC to a private Wi-Fi network before starting device pairing.");
}

function fingerprint(certPem) {
  const x509 = new crypto.X509Certificate(certPem);
  return crypto.createHash("sha256").update(x509.raw).digest("hex");
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(Object.assign(new Error("Invalid JSON request."), { statusCode: 400 })); }
    });
    request.on("error", reject);
  });
}

class LocalSyncServer {
  constructor({ database, app, safeStorage, mainWindow }) {
    this.database = database;
    this.app = app;
    this.safeStorage = safeStorage;
    this.mainWindow = mainWindow;
    this.server = null;
    this.pairingCode = null;
    this.pairingExpiresAt = 0;
    this.pairingAttempts = 0;
    this.pending = new Map();
    this.peers = new Map();
    this.usedRequests = new Map();
    this.address = null;
    this.certFingerprint = null;
    this.credentialsPath = path.join(app.getPath("userData"), "sync-peer-credentials.bin");
    this.certificatePath = path.join(app.getPath("userData"), "sync-tls-certificate.json");
  }

  async loadTls() {
    if (!this.safeStorage.isEncryptionAvailable()) {
      throw new Error("Windows secure storage is unavailable; LAN sync has not been started.");
    }
    try {
      const encrypted = JSON.parse(await fs.readFile(this.certificatePath, "utf8"));
      const decoded = this.safeStorage.decryptString(Buffer.from(encrypted.privateKey, "base64"));
      const cert = encrypted.certificate;
      this.certFingerprint = fingerprint(cert);
      return { key: decoded, cert };
    } catch (error) {
      if (error.code !== "ENOENT" && !/Unexpected end|JSON/.test(error.message)) throw error;
    }
    const generated = await selfsigned.generate(
      [{ name: "commonName", value: "Chishti Sons Local Sync" }],
      {
        notAfterDate: new Date(Date.now() + 825 * 24 * 60 * 60 * 1000),
        keySize: 2048,
        algorithm: "sha256",
        extensions: [
          { name: "basicConstraints", cA: false },
          { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
          { name: "extKeyUsage", serverAuth: true }
        ]
      }
    );
    const encryptedKey = this.safeStorage.encryptString(generated.private);
    await fs.writeFile(this.certificatePath, JSON.stringify({
      privateKey: encryptedKey.toString("base64"),
      certificate: generated.cert
    }), { mode: 0o600 });
    this.certFingerprint = fingerprint(generated.cert);
    return { key: generated.private, cert: generated.cert };
  }

  async loadPeers() {
    try {
      const encrypted = await fs.readFile(this.credentialsPath);
      const decoded = this.safeStorage.decryptString(encrypted);
      const rows = JSON.parse(decoded);
      for (const row of rows) this.peers.set(row.deviceId, row);
    } catch (error) {
      if (error.code !== "ENOENT") throw new Error("Saved sync credentials could not be opened securely.");
    }
  }

  async savePeers() {
    const encrypted = this.safeStorage.encryptString(JSON.stringify([...this.peers.values()]));
    await fs.writeFile(this.credentialsPath, encrypted, { mode: 0o600 });
  }

  async startPairing() {
    if (this.server) await this.stop();
    const address = privateLanAddress();
    const tls = await this.loadTls();
    await this.loadPeers();
    this.server = https.createServer(tls, (request, response) => {
      this.handle(request, response).catch(error => this.send(response, error.statusCode || 500, {
        protocolVersion: PROTOCOL_VERSION, error: error.message || "Sync request failed."
      }));
    });
    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(PORT, address, () => {
        this.server.removeListener("error", reject);
        resolve();
      });
    });
    this.address = address;
    this.pairingCode = String(crypto.randomInt(10000000, 100000000));
    this.pairingExpiresAt = Date.now() + CODE_TTL_MS;
    this.pairingAttempts = 0;
    return {
      host: address,
      port: PORT,
      pairingCode: this.pairingCode,
      expiresAt: new Date(this.pairingExpiresAt).toISOString(),
      certificateSha256: this.certFingerprint,
      device: this.database.getSyncDeviceInfo()
    };
  }

  async stop() {
    this.pairingCode = null;
    this.pairingExpiresAt = 0;
    this.pairingAttempts = 0;
    this.pending.clear();
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise(resolve => server.close(() => resolve()));
    this.address = null;
  }

  getTransportStatus() {
    return this.server ? { state: "listening", address: this.address, port: PORT } : { state: "stopped" };
  }

  listPendingPairRequests() {
    return [...this.pending.values()]
      .filter(item => item.status === "pending" && Date.now() - item.createdAt <= 5 * 60 * 1000)
      .map(({ requestId, deviceId, deviceName, platform }) => ({ requestId, deviceId, deviceName, platform }));
  }

  rejectPairing(requestId) {
    const request = this.pending.get(String(requestId));
    if (!request || request.status !== "pending" || Date.now() - request.createdAt > 5 * 60 * 1000) throw new Error("This pairing request is no longer pending.");
    request.status = "rejected";
    return { approved: false };
  }

  async approvePairing(requestId) {
    const request = this.pending.get(String(requestId));
    if (!request || request.status !== "pending" || Date.now() - request.createdAt > 5 * 60 * 1000) throw new Error("This pairing request is no longer pending.");
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const peer = {
      deviceId: request.deviceId,
      deviceName: request.deviceName,
      platform: request.platform,
      tokenHash
    };
    this.peers.set(peer.deviceId, peer);
    try {
      await this.savePeers();
      this.database.registerTrustedSyncPeer(peer);
    } catch (error) {
      this.peers.delete(peer.deviceId);
      await this.savePeers().catch(() => {});
      throw error;
    }
    request.token = token;
    request.status = "approved";
    return { approved: true, deviceId: peer.deviceId };
  }

  async revokePeer(deviceId) {
    const id = String(deviceId || "").trim();
    if (!id) throw new Error("Invalid paired device.");
    const result = this.database.revokeTrustedSyncPeer(id);
    this.peers.delete(id);
    for (const [requestId, request] of this.pending) {
      if (request.deviceId === id) this.pending.delete(requestId);
    }
    await this.savePeers();
    return result;
  }

  authenticate(request) {
    const header = String(request.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token || token.length > 512) return null;
    const candidate = crypto.createHash("sha256").update(token).digest();
    for (const peer of this.peers.values()) {
      const expected = Buffer.from(peer.tokenHash, "hex");
      if (expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate)) return peer;
    }
    return null;
  }

  checkEnvelope(body, peer) {
    if (body?.protocolVersion !== PROTOCOL_VERSION ||
        body?.senderDeviceId !== peer.deviceId ||
        typeof body?.requestId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(body.requestId)) {
      throw Object.assign(new Error("Invalid sync request envelope."), { statusCode: 400 });
    }
    const now = Date.now();
    for (const [key, expiry] of this.usedRequests) if (expiry <= now) this.usedRequests.delete(key);
    const key = peer.deviceId + ":" + body.requestId;
    if (this.usedRequests.has(key)) throw Object.assign(new Error("Repeated sync request rejected."), { statusCode: 409 });
    if (this.usedRequests.size >= 10000) throw Object.assign(new Error("Sync request rate limit reached."), { statusCode: 429 });
    this.usedRequests.set(key, now + 10 * 60 * 1000);
  }

  send(response, status, payload) {
    if (response.headersSent || response.destroyed) return;
    const body = Buffer.from(JSON.stringify(payload));
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": body.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(body);
  }

  async handle(request, response) {
    const url = new URL(request.url, "https://local.sync");
    if (request.method !== "POST") return this.send(response, 405, { protocolVersion: 1, error: "POST required." });
    const body = await readJson(request);

    if (url.pathname === "/v1/pair/request") {
      this.pairingAttempts++;
      if (this.pairingAttempts > 10) {
        return this.send(response, 429, { protocolVersion: 1, error: "Too many pairing attempts. Start a new invitation." });
      }
      const suppliedCode = Buffer.from(String(body.pairingCode || ""));
      const expectedCode = Buffer.from(this.pairingCode || "");
      if (body.protocolVersion !== PROTOCOL_VERSION || !this.pairingCode || Date.now() > this.pairingExpiresAt ||
          suppliedCode.length !== expectedCode.length ||
          !crypto.timingSafeEqual(suppliedCode, expectedCode)) {
        return this.send(response, 403, { protocolVersion: 1, error: "Pairing code is invalid or expired." });
      }
      const deviceId = String(body.deviceId || "");
      const deviceName = String(body.deviceName || "").trim();
      const platform = String(body.platform || "");
      if (!deviceId || deviceId.length > 80 || !deviceName || deviceName.length > 80 || platform !== "android") {
        return this.send(response, 400, { protocolVersion: 1, error: "Invalid Android device identity." });
      }
      const requestId = crypto.randomUUID();
      this.pending.set(requestId, { requestId, deviceId, deviceName, platform, status: "pending", createdAt: Date.now() });
      this.pairingCode = null;
      this.mainWindow?.webContents.send("sync:pair-request", { requestId, deviceId, deviceName, platform });
      return this.send(response, 202, { protocolVersion: 1, requestId, status: "pending" });
    }

    if (url.pathname === "/v1/pair/status") {
      if (body.protocolVersion !== PROTOCOL_VERSION) return this.send(response, 400, { protocolVersion: 1, error: "Unsupported pairing protocol." });
      const item = this.pending.get(String(body.requestId || ""));
      if (!item || Date.now() - item.createdAt > 5 * 60 * 1000) {
        return this.send(response, 404, { protocolVersion: 1, status: "expired" });
      }
      if (item.status === "approved") {
        return this.send(response, 200, {
          protocolVersion: 1, status: "approved", bearerToken: item.token,
          desktopDeviceId: this.database.getSyncDeviceInfo().deviceId,
          desktopName: os.hostname()
        });
      }
      return this.send(response, 200, { protocolVersion: 1, status: item.status });
    }

    const peer = this.authenticate(request);
    if (!peer) return this.send(response, 401, { protocolVersion: 1, error: "Paired-device authentication required." });
    this.checkEnvelope(body, peer);

    if (url.pathname === "/v1/pair/revoke") {
      await this.revokePeer(peer.deviceId);
      return this.send(response, 200, { protocolVersion: 1, revoked: true });
    }

    if (url.pathname === "/v1/pair/complete") {
      const requestId = String(body.pairRequestId || "");
      const item = this.pending.get(requestId);
      if (!item || item.deviceId !== peer.deviceId) {
        return this.send(response, 404, { protocolVersion: 1, error: "Pairing confirmation was not found." });
      }
      this.pending.delete(requestId);
      return this.send(response, 200, { protocolVersion: 1, completed: true });
    }

    if (url.pathname === "/v1/sync/push") {
      if (!Array.isArray(body.changes) || body.changes.length > 200) {
        return this.send(response, 400, { protocolVersion: 1, error: "Invalid change page." });
      }
      const acceptedChangeIds = [];
      const outcomes = [];
      for (const change of body.changes) {
        if (change?.sourceDeviceId !== peer.deviceId) {
          return this.send(response, 403, { protocolVersion: 1, error: "A paired device cannot submit changes for another device." });
        }
        const result = this.database.applyIncomingRecordChange(change);
        acceptedChangeIds.push(change.changeId);
        outcomes.push({ changeId: change.changeId, result });
      }
      return this.send(response, 200, { protocolVersion: 1, acceptedChangeIds, outcomes });
    }

    if (url.pathname === "/v1/sync/pull") {
      const limit = Number(body.limit || 200);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
        return this.send(response, 400, { protocolVersion: 1, error: "Invalid sync page limit." });
      }
      const changes = this.database.listPendingSyncChangesForPeer(peer.deviceId, limit);
      const hadChanges = changes.length > 0;
      while (changes.length > 0 &&
        Buffer.byteLength(JSON.stringify({ protocolVersion: PROTOCOL_VERSION, changes }), "utf8") > 900_000) {
        changes.pop();
      }
      if (hadChanges && changes.length === 0) {
        return this.send(response, 413, { protocolVersion: PROTOCOL_VERSION, error: "A single pending record exceeds the V1 sync page limit." });
      }
      return this.send(response, 200, { protocolVersion: PROTOCOL_VERSION, changes });
    }

    if (url.pathname === "/v1/sync/ack") {
      if (!Array.isArray(body.changeIds) || body.changeIds.length > 200 ||
          body.changeIds.some(id => typeof id !== "string" || id.length > 100)) {
        return this.send(response, 400, { protocolVersion: 1, error: "Invalid acknowledgement page." });
      }
      const result = this.database.acknowledgeSyncChangesForPeer(peer.deviceId, body.changeIds);
      return this.send(response, 200, { protocolVersion: 1, acknowledged: result.acknowledged });
    }

    return this.send(response, 404, { protocolVersion: 1, error: "Unknown sync endpoint." });
  }
}

module.exports = { LocalSyncServer };
