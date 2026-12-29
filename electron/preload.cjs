const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("chishti", {
  getStatus: () => ipcRenderer.invoke("app:status"),
  getDashboardSummary: () => ipcRenderer.invoke("dashboard:summary"),
  listProperties: () => ipcRenderer.invoke("properties:list"),
  saveProperty: (property) => ipcRenderer.invoke("properties:save", property),
  archiveProperty: (id) => ipcRenderer.invoke("properties:archive", id),
  listClients: () => ipcRenderer.invoke("clients:list"),
  saveClient: (client) => ipcRenderer.invoke("clients:save", client),
  archiveClient: (id) => ipcRenderer.invoke("clients:archive", id)
});
