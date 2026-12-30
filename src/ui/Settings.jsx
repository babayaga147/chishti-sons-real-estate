import { useEffect, useState } from "react";
import { Building2, Save, ShieldCheck, Laptop, Database, Download, Upload, AlertTriangle, RefreshCw, Smartphone, Link2 } from "lucide-react";

const emptyProfile = { businessName: "Chishti & Sons Real Estate", tagline: "", phone: "", email: "", address: "", city: "", notes: "" };

export default function SettingsPage() {
  const [profile, setProfile] = useState(emptyProfile);
  const [appInfo, setAppInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupError, setBackupError] = useState("");
  const [legacyBusy, setLegacyBusy] = useState(false);
  const [legacyMessage, setLegacyMessage] = useState("");
  const [legacyError, setLegacyError] = useState("");
  const [syncInfo, setSyncInfo] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [syncActivity, setSyncActivity] = useState([]);
  const [syncPeers, setSyncPeers] = useState([]);
  const [syncRefreshing, setSyncRefreshing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [pairingInfo, setPairingInfo] = useState(null);
  const [pairRequest, setPairRequest] = useState(null);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState("");

  useEffect(() => {
    let active = true;
    if (!window.chishti?.getBusinessProfile) {
      setLoading(false);
      setError("Settings are available in the Windows desktop app.");
      return () => { active = false; };
    }
    window.chishti.getBusinessProfile().then(value => { if (active) setProfile({ ...emptyProfile, ...value }); })
      .catch(err => { if (active) setError(err.message || "Could not load business profile."); })
      .finally(() => { if (active) setLoading(false); });
    window.chishti.getAppInfo?.().then(value => { if (active) setAppInfo(value); }).catch(() => {});
    Promise.all([window.chishti.getSyncDeviceInfo?.(),window.chishti.getSyncStatus?.(),window.chishti.listSyncActivity?.(),window.chishti.listSyncPeers?.()]).then(([device,status,activity,peers])=>{if(active){setSyncInfo(device);setSyncStatus(status);setSyncActivity(Array.isArray(activity)?activity:[]);setSyncPeers(Array.isArray(peers)?peers:[]);}}).catch(()=>{});
    window.chishti.listPendingSyncPairRequests?.().then(requests=>{if(active && Array.isArray(requests) && requests.length){setPairRequest(requests[0]);setPairingInfo(current=>current?{...current,pairingCode:""}:current);}}).catch(()=>{});
    return () => { active = false; };
  }, []);

  const refreshSyncActivity = async () => {
    if (!window.chishti?.getSyncStatus) return;
    setSyncRefreshing(true);
    setSyncError("");
    try {
      const [status, activity, peers] = await Promise.all([
        window.chishti.getSyncStatus(),
        window.chishti.listSyncActivity?.() || Promise.resolve([]),
        window.chishti.listSyncPeers?.() || Promise.resolve([])
      ]);
      setSyncStatus(status);
      setSyncActivity(Array.isArray(activity) ? activity : []);
      setSyncPeers(Array.isArray(peers) ? peers : []);
    } catch (err) {
      setSyncError(err.message || "Could not refresh sync activity.");
    } finally {
      setSyncRefreshing(false);
    }
  };

  useEffect(() => {
    if (!window.chishti?.onSyncPairRequest) return;
    return window.chishti.onSyncPairRequest(request => { setPairRequest(request); setPairingInfo(current => current ? { ...current, pairingCode: "" } : current); });
  }, []);

  const revokePeer = async peer => {
    if (!window.confirm(`Revoke sync access for ${peer.deviceName}?`)) return;
    setPairBusy(true); setPairError("");
    try {
      await window.chishti.revokeSyncPeer(peer.deviceId);
      setSyncPeers(current => current.filter(item => item.deviceId !== peer.deviceId));
      await refreshSyncActivity();
    } catch (err) { setPairError(err.message || "Could not revoke this device."); }
    finally { setPairBusy(false); }
  };

  const startPairing = async () => {
    setPairBusy(true); setPairError("");
    try {
      const result = await window.chishti.startSyncPairing();
      setPairingInfo(result);
      await refreshSyncActivity();
    } catch (err) { setPairError(err.message || "Could not start secure Wi-Fi pairing."); }
    finally { setPairBusy(false); }
  };

  const stopPairing = async () => {
    setPairBusy(true); setPairError("");
    try { await window.chishti.stopSyncTransport(); setPairingInfo(null); }
    catch (err) { setPairError(err.message || "Could not stop the sync service."); }
    finally { setPairBusy(false); }
  };

  const decidePairing = async approved => {
    if (!pairRequest) return;
    setPairBusy(true); setPairError("");
    try {
      if (approved) await window.chishti.approveSyncPairing(pairRequest.requestId);
      else await window.chishti.rejectSyncPairing(pairRequest.requestId);
      setPairRequest(null);
      await refreshSyncActivity();
    } catch (err) { setPairError(err.message || "Could not process the pairing request."); }
    finally { setPairBusy(false); }
  };

  const change = key => event => { setProfile(current => ({ ...current, [key]: event.target.value })); setMessage(""); setError(""); };
  const save = async event => {
    event.preventDefault(); setSaving(true); setMessage(""); setError("");
    try { const saved = await window.chishti.saveBusinessProfile(profile); setProfile({ ...emptyProfile, ...saved }); setMessage("Business profile saved on this device."); }
    catch (err) { setError(err.message || "Could not save business profile."); }
    finally { setSaving(false); }
  };

  const createBackup = async () => {
    setBackupBusy(true); setBackupMessage(""); setBackupError("");
    try {
      const result = await window.chishti.createBackup();
      if (!result.canceled) setBackupMessage("Backup created successfully. Keep this file somewhere safe.");
    } catch (err) { setBackupError(err.message || "Backup could not be created."); }
    finally { setBackupBusy(false); }
  };

  const restoreBackup = async () => {
    const confirmed = window.confirm("Restore replaces the current V3 database with the selected backup. A separate safety backup of the current database will be created automatically first. Continue?");
    if (!confirmed) return;
    setBackupBusy(true); setBackupMessage(""); setBackupError("");
    try {
      const result = await window.chishti.restoreBackup();
      if (!result.canceled) {
        setBackupMessage("Restore completed. A safety copy of the database that was open before restore has been kept. The app will refresh its data when you reopen the sections.");
      }
    } catch (err) { setBackupError(err.message || "Restore could not be completed."); }
    finally { setBackupBusy(false); }
  };

  const importLegacyBackup = async () => {
    const confirmed = window.confirm("Importing the previous app backup will replace the current V3 business records (clients, properties, deals, finance entries, meetings and current commission breakdowns). A separate SQLite safety backup will be created first. Your business profile, device identity, sync pairing and sync history will be preserved. Continue?");
    if (!confirmed) return;
    setLegacyBusy(true); setLegacyMessage(""); setLegacyError("");
    try {
      const result = await window.chishti.importLegacyJsonBackup();
      if (result.canceled) return;
      if (result.alreadyImported) {
        setLegacyMessage("This exact legacy backup has already been imported. No records were changed.");
      } else {
        const counts = result.imported || {};
        const total = Object.values(counts).reduce((sum, value) => sum + Number(value || 0), 0);
        setLegacyMessage(`Imported ${total} records: ${counts.contacts || 0} clients, ${counts.properties || 0} properties, ${counts.deals || 0} deals and ${counts.ledger || 0} finance entries. Existing V3 business records were replaced. Safety backup: ${result.safetyPath}`);
      }
    } catch (err) { setLegacyError(err.message || "Legacy backup import failed. The database transaction was rolled back."); }
    finally { setLegacyBusy(false); }
  };

  return <section className="settings-page">
    <div className="welcome-row properties-welcome"><div><div className="eyebrow">WORKSPACE SETTINGS</div><h1>Settings</h1><p>Manage your business profile, device information and data safety.</p></div></div>
    <div className="settings-layout">
      <aside className="settings-nav-card">
        <div className="settings-nav-active"><Building2 size={17}/><span>Business Profile</span></div>
        <div className="settings-nav-muted"><ShieldCheck size={17}/><span>Stored locally on this device</span></div>
      </aside>
      <div>
        <form className="panel settings-form" onSubmit={save}>
          <div className="panel-heading"><div><h2>Business information</h2><p>These details can be updated later.</p></div></div>
          {loading ? <p className="settings-hint">Loading saved settings…</p> : <>
            <div className="settings-fields">
              <label className="field full"><span>Business name *</span><input value={profile.businessName} onChange={change("businessName")} required maxLength={120} placeholder="Business name"/></label>
              <label className="field full"><span>Tagline</span><input value={profile.tagline} onChange={change("tagline")} maxLength={180} placeholder="Short business description or slogan"/></label>
              <div className="field-row">
                <label className="field"><span>Phone number</span><input value={profile.phone} onChange={change("phone")} maxLength={50} placeholder="Business phone"/></label>
                <label className="field"><span>Email address</span><input type="email" value={profile.email} onChange={change("email")} maxLength={160} placeholder="Business email"/></label>
              </div>
              <label className="field full"><span>Office address</span><input value={profile.address} onChange={change("address")} maxLength={240} placeholder="Street, office or society"/></label>
              <label className="field full"><span>City</span><input value={profile.city} onChange={change("city")} maxLength={100} placeholder="City"/></label>
              <label className="field full"><span>Internal notes</span><textarea value={profile.notes} onChange={change("notes")} rows={3} maxLength={1000} placeholder="Optional notes for this workspace…"/></label>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            {message && <div className="settings-success" role="status">{message}</div>}
            <div className="settings-save-row"><span className="settings-hint">Saved locally. Sync will be added in a later phase.</span><button className="primary-button" type="submit" disabled={saving}><Save size={16}/>{saving ? "Saving…" : "Save profile"}</button></div>
          </>}
        </form>
        <section className="panel settings-device-panel">
          <div className="panel-heading"><div><h2>Device & application</h2><p>Information about this installation.</p></div><Laptop size={18}/></div>
          <div className="settings-info-grid">
            <div><Laptop size={16}/><span><small>Device</small><b>{appInfo?.deviceName || "Loading…"}</b></span></div>
            <div><Database size={16}/><span><small>Database</small><b>{appInfo?.database || "Checking…"}</b></span></div>
            <div><ShieldCheck size={16}/><span><small>Data mode</small><b>{appInfo?.dataMode || "Checking…"}</b></span></div>
            <div><Laptop size={16}/><span><small>Platform / version</small><b>{appInfo ? appInfo.platform + " · " + appInfo.appVersion : "Loading…"}</b></span></div>
          </div>
          <p className="settings-hint">Local database location: {appInfo?.databasePath || "Loading…"}</p>
        </section>
        <section className="panel settings-device-panel sync-foundation-panel">
          <div className="panel-heading"><div><h2>Device synchronisation</h2><p>Local sync identity and change tracking foundation.</p></div><RefreshCw size={18}/></div>
          <div className="sync-device-card"><div className="sync-device-icon"><Laptop size={19}/></div><div><small>This Windows device</small><b>{syncInfo?.deviceName || appInfo?.deviceName || "Loading…"}</b><span>{syncInfo?.platform || appInfo?.platform || "desktop"} · Local database</span></div><span className="sync-ready-label">Identity ready</span></div>
          <div className="sync-foundation-metrics">
            <div><small>Device ID</small><code>{syncInfo?.deviceId || "Preparing…"}</code></div>
            <div><small>Changes waiting to sync</small><b>{syncStatus?.pendingChanges ?? "—"}</b></div>
            <div><small>Other changes outside V1 sync</small><b>{syncStatus?.unsupportedHeldChanges ?? "—"}</b></div>
            <div><small>Legacy changes held safely</small><b>{syncStatus?.legacyHeldChanges ?? "—"}</b></div>
            <div><small>Paired devices</small><b>{syncStatus?.pairedDevices ?? 0}</b></div>
            <div><small>Open conflicts</small><b>{syncStatus?.openConflicts ?? 0}</b></div>
          </div>
          {syncPeers.length > 0 && <div className="sync-activity-list">
            <b>Trusted devices</b>
            {syncPeers.map(peer => <div className="sync-activity-row" key={peer.deviceId}>
              <span>{peer.deviceName} · {peer.platform}</span>
              <button className="outline-button" type="button" onClick={() => revokePeer(peer)} disabled={pairBusy}>Revoke</button>
            </div>)}
          </div>}
          <div className="sync-next-note"><Smartphone size={16}/><span><b>Private Wi-Fi sync service</b><small>Starts an encrypted HTTPS listener on this PC's private Wi-Fi IPv4 address. Pairing requires the one-time code and your approval here. Only paired devices can exchange records.</small></span></div>
          <div className="backup-actions">
            <button className="primary-button" type="button" onClick={startPairing} disabled={pairBusy || !!pairRequest}>{pairBusy ? "Please wait…" : pairingInfo ? "Restart pairing" : "Start secure pairing"}</button>
            {syncStatus?.transport?.state === "listening" && <button className="outline-button" type="button" onClick={stopPairing} disabled={pairBusy}>Stop sync service</button>}
          </div>
          {pairError && <div className="form-error" role="alert">{pairError}</div>}
          {pairingInfo && <div className="settings-success" role="status">
            <b>Pairing invitation ready — expires in 2 minutes</b>
            <p>PC address: <code>{pairingInfo.host}:{pairingInfo.port}</code></p>
            <p>One-time code: <code>{pairingInfo.pairingCode || "Consumed — awaiting approval"}</code></p>
            <p>Certificate SHA-256: <code>{pairingInfo.certificateSha256}</code></p>
            <small>Enter these details on the Android app. The code is single-use; never share it outside your local Wi-Fi.</small>
          </div>}
          {pairRequest && <div className="backup-explainer">
            <Smartphone size={18}/><p><b>Android device requesting access: {pairRequest.deviceName}</b><br/>Device ID: {pairRequest.deviceId}<br/>Approve only if this is your phone.</p>
            <div className="backup-actions">
              <button className="primary-button" type="button" onClick={() => decidePairing(true)} disabled={pairBusy}>Approve device</button>
              <button className="outline-button" type="button" onClick={() => decidePairing(false)} disabled={pairBusy}>Reject</button>
            </div>
          </div>}
          <div className="sync-activity-head"><div><b>Recent local changes</b><small>Only change type and time are shown here. Record contents stay private.</small></div><button className="outline-button" type="button" onClick={refreshSyncActivity} disabled={syncRefreshing}><RefreshCw size={14}/>{syncRefreshing ? "Refreshing…" : "Refresh"}</button></div>
          {syncError && <div className="form-error" role="alert">{syncError}</div>}
          {syncActivity.length ? <div className="sync-activity-list">{syncActivity.map(item=><div className="sync-activity-row" key={item.changeId}><span className={item.operation === "delete" ? "sync-operation-delete" : "sync-operation-upsert"}>{item.operation === "delete" ? "Delete" : "Change"}</span><b>{item.entityType}</b><time>{new Date(item.createdAt).toLocaleString()}</time></div>)}</div> : <p className="settings-hint">No journalled changes yet. Create or edit a test record, then refresh this list.</p>}
        </section>
        <section className="panel settings-device-panel backup-panel">
          <div className="panel-heading"><div><h2>Import previous app data</h2><p>Move your old JSON records into Chishti & Sons Real Estate V3.</p></div><Upload size={18}/></div>
          <div className="backup-explainer"><Database size={18}/><p><b>One-time migration:</b> imports clients, properties, deals and finance ledger entries. Existing V3 business records and current commission breakdowns are replaced in one database transaction. Legacy commission fields remain preserved inside the imported deal records. A separate SQLite safety backup is created automatically first. Your business profile, Windows device identity, paired devices and sync history are kept. Legacy source fields are retained with imported records.</p></div>
          <div className="backup-actions"><button className="primary-button" type="button" onClick={importLegacyBackup} disabled={legacyBusy}>{legacyBusy ? "Importing…" : "Import old JSON backup"}</button></div>
          {legacyMessage && <div className="settings-success" role="status">{legacyMessage}</div>}
          {legacyError && <div className="form-error" role="alert">{legacyError}</div>}
          <p className="settings-hint backup-warning"><AlertTriangle size={14}/> The JSON does not contain the actual property photo/video files. They must be copied separately if you still have them.</p>
        </section>
        <section className="panel settings-device-panel backup-panel">
          <div className="panel-heading"><div><h2>Backup & restore</h2><p>Protect your V3 records with a separate database backup.</p></div><ShieldCheck size={18}/></div>
          <div className="backup-explainer"><Database size={18}/><p><b>What is included:</b> business profile, properties, clients and deals currently stored in this V3 database. This first backup version does not yet include property photos/videos or the old app's data.</p></div>
          <div className="backup-actions">
            <button className="primary-button" type="button" onClick={createBackup} disabled={backupBusy}><Download size={16}/>{backupBusy ? "Please wait…" : "Create backup"}</button>
            <button className="outline-button" type="button" onClick={restoreBackup} disabled={backupBusy}><Upload size={15}/>Restore from backup</button>
          </div>
          {backupMessage && <div className="settings-success" role="status">{backupMessage}</div>}
          {backupError && <div className="form-error" role="alert">{backupError}</div>}
          <p className="settings-hint backup-warning"><AlertTriangle size={14}/> Restore replaces the current V3 database. Before doing so, the app automatically keeps a separate safety copy of the current database.</p>
        </section>
      </div>
    </div>
  </section>;
}
