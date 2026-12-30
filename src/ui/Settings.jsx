import { useEffect, useState } from "react";
import { Building2, Save, ShieldCheck, Laptop, Database } from "lucide-react";

const emptyProfile = {
  businessName: "Chishti & Sons Real Estate",
  tagline: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  notes: ""
};

export default function SettingsPage() {
  const [profile, setProfile] = useState(emptyProfile);
  const [appInfo, setAppInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!window.chishti?.getBusinessProfile) {
      setLoading(false);
      setError("Business profile settings are available in the Windows desktop app.");
      return () => { active = false; };
    }
    window.chishti.getBusinessProfile()
      .then(value => { if (active) setProfile({ ...emptyProfile, ...value }); })
      .catch(err => { if (active) setError(err.message || "Could not load business profile."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const change = key => event => {
    setProfile(current => ({ ...current, [key]: event.target.value }));
    setMessage("");
    setError("");
  };

  const save = async event => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const saved = await window.chishti.saveBusinessProfile(profile);
      setProfile({ ...emptyProfile, ...saved });
      setMessage("Business profile saved on this device.");
    } catch (err) {
      setError(err.message || "Could not save business profile.");
    } finally {
      setSaving(false);
    }
  };

  return <section className="settings-page">
    <div className="welcome-row properties-welcome">
      <div><div className="eyebrow">WORKSPACE SETTINGS</div><h1>Business profile</h1><p>Set the business details used across your workspace.</p></div>
    </div>
    <div className="settings-layout">
      <aside className="settings-nav-card">
        <div className="settings-nav-active"><Building2 size={17}/><span>Business Profile</span></div>
        <div className="settings-nav-muted"><ShieldCheck size={17}/><span>Stored locally on this device</span></div>
      </aside>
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
    </div>
  </section>;
}
