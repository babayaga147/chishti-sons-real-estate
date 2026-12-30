const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const { openDatabase } = require("./storage.cjs");

let mainWindow;
let database;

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

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  } else {
    mainWindow.loadURL("http://127.0.0.1:5173");
  }
}

app.whenReady().then(() => {
  database = openDatabase(path.join(app.getPath("userData"), "chishti-v3.sqlite"));
  ipcMain.handle("settings:app-info:get", () => ({ appVersion: app.getVersion(), deviceName: require("node:os").hostname(), platform: process.platform, database: "Connected", dataMode: "Local-only", databasePath: path.join(app.getPath("userData"), "chishti-v3.sqlite") }));
  ipcMain.handle("settings:business-profile:get", () => database.getBusinessProfile());
  ipcMain.handle("settings:business-profile:save", (_event, input) => database.saveBusinessProfile(input));
  ipcMain.handle("app:status", () => ({
    appVersion: app.getVersion(),
    database: "connected",
    dataMode: "local"
  }));
  ipcMain.handle("dashboard:summary", () => database.summary());
  ipcMain.handle("properties:list", () => database.listProperties());
  ipcMain.handle("clients:list", () => database.listContacts());
  ipcMain.handle("clients:save", (_event, input) => database.saveContact(input));
  ipcMain.handle("clients:archive", (_event, id) => database.archiveContact(id));
  ipcMain.handle("deals:list", () => database.listDeals());
  ipcMain.handle("deals:save", (_event, input) => database.saveDeal(input));
  ipcMain.handle("deals:archive", (_event, id) => database.archiveDeal(id));
  ipcMain.handle("properties:save", (_event, input) => database.saveProperty(input));
  ipcMain.handle("properties:archive", (_event, id) => database.archiveProperty(id));
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => database?.close());
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
