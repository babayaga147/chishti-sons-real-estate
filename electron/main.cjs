const { app, BrowserWindow, ipcMain, dialog, Notification, safeStorage } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const Database = require("better-sqlite3");
const { openDatabase } = require("./storage.cjs");
const { LocalSyncServer } = require("./sync-server.cjs");

let mainWindow;
let database;
let syncServer;
const databasePath = () => path.join(app.getPath("userData"), "chishti-v3.sqlite");
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

async function ensureLocalInstallIdentity() {
  const markerPath = path.join(app.getPath("userData"), "local-installation-id.txt");
  const currentId = database.getSyncDeviceInfo().deviceId;
  let storedId = "";
  try {
    storedId = (await fs.readFile(markerPath, "utf8")).trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  if (!storedId) {
    await fs.writeFile(markerPath, currentId, { flag: "wx" }).catch(async error => {
      if (error.code !== "EEXIST") throw error;
    });
    storedId = (await fs.readFile(markerPath, "utf8")).trim();
  }

  if (!storedId) {
    await fs.writeFile(markerPath, currentId, "utf8");
    storedId = currentId;
  }

  if (storedId !== currentId) {
    const rotated = database.rotateSyncDeviceIdentity();
    await fs.writeFile(markerPath, rotated.deviceId, "utf8");
    return { rotated: true };
  }
  return { rotated: false };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#f4f6f8",
    title: "Chishti & Sons — Real Estate Manager",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  if (syncServer) syncServer.mainWindow = mainWindow;
  if (app.isPackaged) mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  else mainWindow.loadURL("http://127.0.0.1:5173");
}

function checkMonthlyPaymentReminder() {
  const now = new Date();
  if (now.getDate() !== 5) return;
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (database.getMonthlyReminderMonth() === monthKey) return;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const due = database.listLedgerEntries().filter(entry =>
    entry.transactionType === "Expense" &&
    (entry.paymentStatus || "Paid") !== "Paid" &&
    entry.dueDate &&
    entry.dueDate >= today
  );
  if (!due.length || !Notification.isSupported()) return;
  new Notification({
    title: "Chishti & Sons — Monthly payment reminder",
    body: `You have ${due.length} upcoming unpaid payment(s). Open Finance to review them.`
  }).show();
  database.setMonthlyReminderMonth(monthKey);
}

async function createDatabaseBackup() {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: "Create a database backup",
    defaultPath: path.join(app.getPath("documents"), `Chishti-Real-Estate-V3-${stamp()}.sqlite`),
    filters: [{ name: "SQLite database backup", extensions: ["sqlite"] }]
  });
  if (canceled || !filePath) return { canceled: true };
  await database.checkpoint();
  await database.backup(filePath);
  return { success: true, filePath };
}

async function restoreDatabaseBackup() {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: "Select a V3 SQLite backup",
    properties: ["openFile"],
    filters: [{ name: "SQLite database backup", extensions: ["sqlite", "db"] }]
  });
  if (canceled || !filePaths?.[0]) return { canceled: true };
  const sourcePath = filePaths[0];
  if (path.resolve(sourcePath) === path.resolve(databasePath())) throw new Error("Choose a separate backup file, not the currently open database.");

  const checkDb = new Database(sourcePath, { readonly: true, fileMustExist: true });
  try {
    const integrity = checkDb.pragma("integrity_check", { simple: true });
    const required = checkDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('app_metadata','records')").all().map(row => row.name);
    if (integrity !== "ok" || required.length !== 2) throw new Error("This file is not a valid Chishti Real Estate V3 database backup.");
  } finally {
    checkDb.close();
  }

  await syncServer?.stop();
  const activePath = databasePath();
  const safetyPath = path.join(app.getPath("userData"), `chishti-v3-before-restore-${stamp()}.sqlite`);
  const stagedPath = path.join(app.getPath("userData"), `chishti-v3-restore-staged-${stamp()}.sqlite`);
  await database.checkpoint();
  await database.backup(safetyPath);
  await fs.copyFile(sourcePath, stagedPath);
  database.close();
  let movedCurrent = false;
  try {
    await fs.rename(activePath, `${activePath}.pre-restore-${stamp()}`);
    movedCurrent = true;
    await fs.rename(stagedPath, activePath);
    database = openDatabase(activePath);
    if (syncServer) syncServer.database = database;
    await ensureLocalInstallIdentity();
  } catch (error) {
    try { if (database?.open) database.close(); } catch {}
    if (movedCurrent) {
      await fs.rm(activePath, { force: true });
      await fs.copyFile(safetyPath, activePath);
    }
    database = openDatabase(activePath);
    if (syncServer) syncServer.database = database;
    await ensureLocalInstallIdentity();
    throw new Error(`Restore was not completed. The previous database was recovered from its safety copy. ${error.message}`);
  }
  return { success: true, safetyPath };
}

app.whenReady().then(async () => {
  database = openDatabase(databasePath());
  await ensureLocalInstallIdentity();
  syncServer = new LocalSyncServer({ database, app, safeStorage, get mainWindow() { return mainWindow; } });
  ipcMain.handle("sync:pair:start", () => syncServer.startPairing());
  ipcMain.handle("sync:pair:approve", (_event, requestId) => syncServer.approvePairing(requestId));
  ipcMain.handle("sync:pair:reject", (_event, requestId) => syncServer.rejectPairing(requestId));
  ipcMain.handle("sync:pair:pending", () => syncServer.listPendingPairRequests());
  ipcMain.handle("sync:peers", () => database.listTrustedSyncPeers());
  ipcMain.handle("sync:peer:revoke", (_event, deviceId) => syncServer.revokePeer(deviceId));
  ipcMain.handle("sync:transport:stop", () => syncServer.stop());
  ipcMain.handle("backup:create", () => createDatabaseBackup());
  ipcMain.handle("backup:restore", () => restoreDatabaseBackup());
  ipcMain.handle("backup:import-legacy-json", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: "Select your previous app JSON backup",
      properties: ["openFile"],
      filters: [{ name: "JSON backup", extensions: ["json"] }]
    });
    if (canceled || !filePaths?.[0]) return { canceled: true };
    const sourcePath = filePaths[0];
    const stat = await fs.stat(sourcePath);
    if (!stat.isFile() || stat.size > 25 * 1024 * 1024) throw new Error("Choose a JSON backup smaller than 25 MB.");
    const legacy = JSON.parse(await fs.readFile(sourcePath, "utf8"));
    const safetyPath = path.join(app.getPath("userData"), `chishti-v3-before-legacy-import-${stamp()}.sqlite`);
    await database.checkpoint();
    await database.backup(safetyPath);
    const result = database.importLegacyBackup(legacy, { replaceExisting: true });
    await database.checkpoint();
    return { ...result, safetyPath };
  });
  ipcMain.handle("settings:app-info:get", () => ({ appVersion: app.getVersion(), deviceName: require("node:os").hostname(), platform: process.platform, database: "Connected", dataMode: "Local-only", databasePath: databasePath() }));
  ipcMain.handle("settings:business-profile:get", () => database.getBusinessProfile());
  ipcMain.handle("settings:business-profile:save", (_event, input) => database.saveBusinessProfile(input));
  ipcMain.handle("app:status", () => ({ appVersion: app.getVersion(), database: "connected", dataMode: "local" }));
  ipcMain.handle("sync:device-info", () => database.getSyncDeviceInfo());
  ipcMain.handle("sync:status", () => ({ ...database.getSyncStatus(), transport: syncServer?.getTransportStatus() || { state: "stopped" } }));
  ipcMain.handle("sync:activity", () => database.listSyncActivity());
  ipcMain.handle("dashboard:summary", () => database.summary());
  ipcMain.handle("properties:list", () => database.listProperties());
  ipcMain.handle("clients:list", () => database.listContacts());
  ipcMain.handle("clients:save", (_event, input) => database.saveContact(input));
  ipcMain.handle("clients:archive", (_event, id) => database.archiveContact(id));
  ipcMain.handle("deals:list", () => database.listDeals());
  ipcMain.handle("commission:list", () => database.listDealCommissions());
  ipcMain.handle("commission:save", (_event, input) => database.saveDealCommission(input));
  ipcMain.handle("commission:receipt:add", (_event, input) => database.addCommissionReceipt(input));
  ipcMain.handle("commission:payout:add", (_event, input) => database.addCommissionPayout(input));
  ipcMain.handle("deals:save", (_event, input) => database.saveDeal(input));
  ipcMain.handle("deals:archive", (_event, id) => database.archiveDeal(id));
  ipcMain.handle("meetings:list", () => database.listMeetings());
  ipcMain.handle("meetings:save", (_event, input) => database.saveMeeting(input));
  ipcMain.handle("meetings:archive", (_event, id) => database.archiveMeeting(id));
  ipcMain.handle("media:list", () => database.listMediaAssets());
  ipcMain.handle("media:add", async (_event, input) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Add photos, videos or documents",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Supported files", extensions: ["jpg","jpeg","png","webp","gif","mp4","mov","m4v","avi","pdf","doc","docx","xls","xlsx","txt"] }]
    });
    if (result.canceled || !result.filePaths.length) return [];
    const mediaDirectory = path.join(app.getPath("userData"), "media");
    await fs.mkdir(mediaDirectory, { recursive: true });
    const saved = [];
    for (const sourcePath of result.filePaths) {
      const stat = await fs.stat(sourcePath);
      if (!stat.isFile()) continue;
      const originalName = path.basename(sourcePath);
      const ext = path.extname(originalName).toLowerCase();
      const storedName = require("node:crypto").randomUUID() + ext;
      const destination = path.join(mediaDirectory, storedName);
      await fs.copyFile(sourcePath, destination, require("node:fs").constants.COPYFILE_EXCL);
      try {
        const mimeType = ({".jpg":"image/jpeg",".jpeg":"image/jpeg",".png":"image/png",".webp":"image/webp",".gif":"image/gif",".mp4":"video/mp4",".mov":"video/quicktime",".m4v":"video/x-m4v",".avi":"video/x-msvideo",".pdf":"application/pdf",".doc":"application/msword",".docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",".xls":"application/vnd.ms-excel",".xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",".txt":"text/plain"})[ext] || "application/octet-stream";
        const category = mimeType.startsWith("image/") ? "Photo" : mimeType.startsWith("video/") ? "Video" : mimeType.includes("pdf") || mimeType.includes("word") || mimeType.includes("sheet") || mimeType==="text/plain" ? "Document" : "Other";
        saved.push(database.addMediaAsset({ ...input, fileName: originalName, storedName, filePath: destination, mimeType, fileSize: stat.size, category }));
      } catch (error) {
        await fs.unlink(destination).catch(() => {});
        throw error;
      }
    }
    return saved;
  });
  ipcMain.handle("media:open", async (_event, id) => {
    const asset = database.getMediaAsset(id);
    if (!asset) throw new Error("This file is no longer available.");
    const result = await require("electron").shell.openPath(asset.filePath);
    if (result) throw new Error(result);
    return {success:true};
  });
  ipcMain.handle("media:delete", async (_event, id) => {
    const asset = database.getMediaAsset(id);
    if (!asset) throw new Error("This file is no longer available.");
    const mediaRoot = path.join(app.getPath("userData"), "media") + path.sep;
    if (!asset.filePath.startsWith(mediaRoot)) throw new Error("This file is outside the managed media folder.");
    await fs.unlink(asset.filePath).catch(error => { if (error.code !== "ENOENT") throw error; });
    return database.deleteMediaAsset(id);
  });
  ipcMain.handle("finance:list", () => database.listLedgerEntries());
  ipcMain.handle("finance:payments:list", (_event, id) => database.listFinancePayments(id));
  ipcMain.handle("finance:payments:add", (_event, input) => database.addFinancePayment(input));
  ipcMain.handle("finance:save", (_event, input) => database.saveLedgerEntry(input));
  ipcMain.handle("finance:archive", (_event, id) => database.archiveLedgerEntry(id));
  ipcMain.handle("finance:delete", (_event, id) => database.deleteLedgerEntry(id));
  ipcMain.handle("properties:save", (_event, input) => database.saveProperty(input));
  ipcMain.handle("properties:archive", (_event, id) => database.archiveProperty(id));
  createWindow();
  checkMonthlyPaymentReminder();
  setInterval(checkMonthlyPaymentReminder, 60 * 1000);
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
let shutdownStarted = false;
app.on("before-quit", event => {
  if (shutdownStarted) return;
  shutdownStarted = true;
  event.preventDefault();
  syncServer?.stop().catch(() => {}).finally(() => {
    database?.close();
    app.quit();
  });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
