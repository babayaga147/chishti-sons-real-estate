import { useEffect, useState } from "react";
import { Building2, Save, ShieldCheck, Laptop, Database, Download, Upload, AlertTriangle } from "lucide-react";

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
    return () => { active = false; };
  }, []);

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
