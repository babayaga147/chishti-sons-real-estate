const { app, BrowserWindow, ipcMain, dialog, Notification } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const Database = require("better-sqlite3");
const { openDatabase } = require("./storage.cjs");

let mainWindow;
let database;
const databasePath = () => path.join(app.getPath("userData"), "chishti-v3.sqlite");
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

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
  } catch (error) {
    try { if (database?.open) database.close(); } catch {}
    if (movedCurrent) {
      await fs.rm(activePath, { force: true });
      await fs.copyFile(safetyPath, activePath);
    }
    database = openDatabase(activePath);
    throw new Error(`Restore was not completed. The previous database was recovered from its safety copy. ${error.message}`);
  }
  return { success: true, safetyPath };
}

app.whenReady().then(() => {
  database = openDatabase(databasePath());
  ipcMain.handle("backup:create", () => createDatabaseBackup());
  ipcMain.handle("backup:restore", () => restoreDatabaseBackup());
  ipcMain.handle("settings:app-info:get", () => ({ appVersion: app.getVersion(), deviceName: require("node:os").hostname(), platform: process.platform, database: "Connected", dataMode: "Local-only", databasePath: databasePath() }));
  ipcMain.handle("settings:business-profile:get", () => database.getBusinessProfile());
  ipcMain.handle("settings:business-profile:save", (_event, input) => database.saveBusinessProfile(input));
  ipcMain.handle("app:status", () => ({ appVersion: app.getVersion(), database: "connected", dataMode: "local" }));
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
app.on("before-quit", () => database?.close());
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
