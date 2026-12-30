const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("chishti", {
  getStatus: () => ipcRenderer.invoke("app:status"),
  getAppInfo: () => ipcRenderer.invoke("settings:app-info:get"),
  getBusinessProfile: () => ipcRenderer.invoke("settings:business-profile:get"),
  saveBusinessProfile: profile => ipcRenderer.invoke("settings:business-profile:save", profile),
  createBackup: () => ipcRenderer.invoke("backup:create"),
  restoreBackup: () => ipcRenderer.invoke("backup:restore"),
  getDashboardSummary: () => ipcRenderer.invoke("dashboard:summary"),
  listProperties: () => ipcRenderer.invoke("properties:list"),
  saveProperty: property => ipcRenderer.invoke("properties:save", property),
  archiveProperty: id => ipcRenderer.invoke("properties:archive", id),
  listClients: () => ipcRenderer.invoke("clients:list"),
  saveClient: client => ipcRenderer.invoke("clients:save", client),
  archiveClient: id => ipcRenderer.invoke("clients:archive", id),
  listDeals: () => ipcRenderer.invoke("deals:list"),
  listDealCommissions: () => ipcRenderer.invoke("commission:list"),
  saveDealCommission: input => ipcRenderer.invoke("commission:save", input),
  addCommissionReceipt: input => ipcRenderer.invoke("commission:receipt:add", input),
  saveDeal: deal => ipcRenderer.invoke("deals:save", deal),
  archiveDeal: id => ipcRenderer.invoke("deals:archive", id),
  listFinanceEntries: () => ipcRenderer.invoke("finance:list"),
  listFinancePayments: id => ipcRenderer.invoke("finance:payments:list", id),
  addFinancePayment: payment => ipcRenderer.invoke("finance:payments:add", payment),
  saveFinanceEntry: entry => ipcRenderer.invoke("finance:save", entry),
  archiveFinanceEntry: id => ipcRenderer.invoke("finance:archive", id),
  deleteFinanceEntry: id => ipcRenderer.invoke("finance:delete", id)
});
