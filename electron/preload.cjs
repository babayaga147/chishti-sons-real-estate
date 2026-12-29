const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("chishti", {
  getStatus: () => ipcRenderer.invoke("app:status"),
  getDashboardSummary: () => ipcRenderer.invoke("dashboard:summary")
});
