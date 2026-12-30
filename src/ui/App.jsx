import { useEffect, useMemo, useState } from "react";
import ClientsPage from "./Clients.jsx";
import DealsPage from "./Deals.jsx";
import FinancePage from "./Finance.jsx";
import CommissionPage from "./Commission.jsx";
import MeetingsPage from "./Meetings.jsx";
import MediaPage from "./Media.jsx";
import SettingsPage from "./Settings.jsx";
import {
  LayoutDashboard, Building2, Users, Handshake, Wallet,
  CalendarDays, Images, RefreshCw, Settings, Search,
  Bell, Plus, ArrowUpRight, MapPin, Clock3, ShieldCheck,
  X, Pencil, Archive, Home, SlidersHorizontal, Phone, Mail, UserRound
} from "lucide-react";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Properties", icon: Building2 },
  { label: "Clients", icon: Users },
  { label: "Deals", icon: Handshake },
  { label: "Finance", icon: Wallet },
  { label: "Commission", icon: Handshake },
  { label: "Meetings", icon: CalendarDays },
  { label: "Documents & Media", icon: Images }
];

const emptySummary = { contacts: 0, properties: 0, deals: 0, meetings: 0, ledgerEntries: 0 };
const blankClient = { fullName: "", phone: "", email: "", clientType: "Buyer", interestedIn: "", location: "", notes: "" };
const blankProperty = {
  title: "", category: "House", listingType: "For Sale", location: "",
  area: "", areaUnit: "Marla", price: "", status: "Available", description: ""
};
const money = (value) => {
  const amount = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(amount) ? new Intl.NumberFormat("en-PK", {
    style: "currency", currency: "PKR", maximumFractionDigits: 0
  }).format(amount) : `Rs. ${value}`;
};

function PropertyForm({ initial, onClose, onSave, saving, error }) {
  const [form, setForm] = useState(initial || blankProperty);
  const change = (key) => (event) => setForm(current => ({ ...current, [key]: event.target.value }));
  const submit = (event) => {
    event.preventDefault();
    onSave(form);
  };

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="property-form-title">
      <div className="modal-heading">
        <div><span className="eyebrow">PROPERTY RECORD</span><h2 id="property-form-title">{initial?.id ? "Edit property" : "Add a property"}</h2><p>Enter the key details for this listing.</p></div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18}/></button>
      </div>
      <form onSubmit={submit} className="property-form">
        <label className="field full"><span>Property title *</span><input autoFocus value={form.title} onChange={change("title")} placeholder="e.g. 5 Marla House in Lasani Garden" required maxLength={120}/></label>
        <div className="field-row">
          <label className="field"><span>Category *</span><select value={form.category} onChange={change("category")}><option>House</option><option>Plot</option><option>Apartment</option><option>Commercial</option></select></label>
          <label className="field"><span>Listing type *</span><select value={form.listingType} onChange={change("listingType")}><option>For Sale</option><option>For Rent</option></select></label>
        </div>
        <label className="field full"><span>Location *</span><input value={form.location} onChange={change("location")} placeholder="Area, society, city" required maxLength={180}/></label>
        <div className="field-row area-row">
          <label className="field"><span>Area / Size *</span><input value={form.area} onChange={change("area")} placeholder="e.g. 5" required maxLength={30}/></label>
          <label className="field"><span>Unit</span><select value={form.areaUnit} onChange={change("areaUnit")}><option>Marla</option><option>Kanal</option><option>Square Feet</option><option>Square Yards</option><option>Square Meters</option></select></label>
        </div>
        <div className="field-row">
          <label className="field"><span>Price (PKR) *</span><input value={form.price} onChange={change("price")} placeholder="e.g. 12500000" required inputMode="decimal" maxLength={24}/></label>
          <label className="field"><span>Status</span><select value={form.status} onChange={change("status")}><option>Available</option><option>Reserved</option><option>Sold</option><option>Rented</option></select></label>
        </div>
        <label className="field full"><span>Description / Notes</span><textarea value={form.description} onChange={change("description")} placeholder="Optional details, features or directions..." rows={3} maxLength={2000}/></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : "Save property"}</button></div>
      </form>
    </section>
  </div>;
}


function ClientForm({ initial, onClose, onSave, saving, error }) {
  const [form, setForm] = useState(initial || blankClient);
  const change = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="client-form-title">
      <div className="modal-heading"><div><span className="eyebrow">CLIENT RECORD</span><h2 id="client-form-title">{initial?.id ? "Edit client" : "Add a client"}</h2><p>Save contact details and property requirements.</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
      <form onSubmit={event => { event.preventDefault(); onSave(form); }} className="property-form">
        <label className="field full"><span>Full name *</span><input autoFocus value={form.fullName} onChange={change("fullName")} required maxLength={120} placeholder="Client's full name"/></label>
        <div className="field-row"><label className="field"><span>Phone number</span><input value={form.phone} onChange={change("phone")} maxLength={40} placeholder="03xx xxxxxxx"/></label><label className="field"><span>Email address</span><input type="email" value={form.email} onChange={change("email")} maxLength={160} placeholder="name@example.com"/></label></div>
        <div className="field-row"><label className="field"><span>Client type *</span><select value={form.clientType} onChange={change("clientType")}><option>Buyer</option><option>Seller</option><option>Tenant</option><option>Landlord</option><option>Other</option></select></label><label className="field"><span>Interested property</span><input value={form.interestedIn} onChange={change("interestedIn")} maxLength={120} placeholder="e.g. 5 Marla house"/></label></div>
        <label className="field full"><span>Preferred location</span><input value={form.location} onChange={change("location")} maxLength={180} placeholder="Area, society or city"/></label>
        <label className="field full"><span>Notes</span><textarea value={form.notes} onChange={change("notes")} rows={3} maxLength={2000} placeholder="Requirements or follow-up notes..."/></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : "Save client"}</button></div>
      </form>
    </section>
  </div>;
}

export default function App() {
  const [active, setActive] = useState("Overview");
  const [summary, setSummary] = useState(emptySummary);
  const [status, setStatus] = useState({ database: "checking", dataMode: "local" });
  const [properties, setProperties] = useState([]);
  const [clients, setClients] = useState([]);
  const [deals, setDeals] = useState([]);
  const [financeEntries, setFinanceEntries] = useState([]);
  const [commissionRecords, setCommissionRecords] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [mediaAssets, setMediaAssets] = useState([]);
  const [clientQuery, setClientQuery] = useState("");
  const [clientFilter, setClientFilter] = useState("All");
  const [showClientForm, setShowClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientSaving, setClientSaving] = useState(false);
  const [clientError, setClientError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [pageError, setPageError] = useState("");

  const refresh = async () => {
    if (!window.chishti) {
      setStatus({ database: "preview", dataMode: "preview" });
      return;
    }
    const [nextStatus, nextSummary, nextProperties, nextClients, nextDeals, nextFinanceEntries, nextCommissionRecords, nextMeetings, nextMediaAssets] = await Promise.all([
      window.chishti.getStatus(),
      window.chishti.getDashboardSummary(),
      window.chishti.listProperties(),
      window.chishti.listClients(),
      window.chishti.listDeals(),
      window.chishti.listFinanceEntries(),
      window.chishti.listDealCommissions(),
      window.chishti.listMeetings(),
      window.chishti.listMediaAssets()
    ]);
    setStatus(nextStatus);
    setSummary(nextSummary);
    setProperties(nextProperties);
    setClients(nextClients);
    setDeals(nextDeals);
    setFinanceEntries(nextFinanceEntries);
    setCommissionRecords(nextCommissionRecords);
    setMeetings(nextMeetings);
    setMediaAssets(nextMediaAssets);
  };

  useEffect(() => {
    refresh().catch((error) => {
      setStatus({ database: "unavailable", dataMode: "local" });
      setPageError(error.message || "Unable to load local records.");
    });
  }, []);

  const visibleProperties = useMemo(() => properties.filter(property => {
    const matchesQuery = [property.title, property.location, property.category, property.listingType]
      .join(" ").toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "All" || property.listingType === filter || property.status === filter;
    return matchesQuery && matchesFilter;
  }), [properties, query, filter]);

  const openNewProperty = () => {
    setEditing(null);
    setFormError("");
    setShowForm(true);
  };

  const saveProperty = async (form) => {
    if (!window.chishti) {
      setFormError("Property saving is available in the Windows desktop app. Open the Electron app to save records.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await window.chishti.saveProperty({ ...form, ...(editing?.id ? { id: editing.id } : {}) });
      setShowForm(false);
      setEditing(null);
      await refresh();
    } catch (error) {
      setFormError(error.message || "The property could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const editProperty = (property) => {
    setEditing(property);
    setFormError("");
    setShowForm(true);
  };

  const archiveProperty = async (property) => {
    if (!window.chishti) return;
    if (!window.confirm(`Archive "${property.title}"? It will be hidden from the active property list.`)) return;
    try {
      await window.chishti.archiveProperty(property.id);
      await refresh();
    } catch (error) {
      setPageError(error.message || "The property could not be archived.");
    }
  };


  const visibleClients = useMemo(() => clients.filter(client => {
    const text = [client.fullName, client.phone, client.email, client.clientType, client.interestedIn, client.location].join(" ").toLowerCase();
    return text.includes(clientQuery.toLowerCase()) && (clientFilter === "All" || client.clientType === clientFilter);
  }), [clients, clientQuery, clientFilter]);
  const openNewClient = () => { setEditingClient(null); setClientError(""); setShowClientForm(true); };
  const saveClient = async form => {
    if (!window.chishti) { setClientError("Client saving is available in the Windows desktop app."); return; }
    setClientSaving(true); setClientError("");
    try { await window.chishti.saveClient({ ...form, ...(editingClient?.id ? { id: editingClient.id } : {}) }); setShowClientForm(false); setEditingClient(null); await refresh(); }
    catch (error) { setClientError(error.message || "The client could not be saved."); }
    finally { setClientSaving(false); }
  };
  const archiveClient = async client => {
    if (!window.chishti || !window.confirm(`Archive "${client.fullName}"? It will be hidden from the active directory.`)) return;
    try { await window.chishti.archiveClient(client.id); await refresh(); }
    catch (error) { setPageError(error.message || "The client could not be archived."); }
  };

  const saveDeal = async form => {
    if (!window.chishti) throw new Error("Deal saving is available in the Windows desktop app.");
    await window.chishti.saveDeal(form);
    await refresh();
  };
  const saveCommission = async form => { if (!window.chishti) throw new Error("Commission management is available in the Windows desktop app."); await window.chishti.saveDealCommission(form); await refresh(); };
  const addCommissionReceipt = async form => { if (!window.chishti) throw new Error("Commission receipts are available in the Windows desktop app."); await window.chishti.addCommissionReceipt(form); await refresh(); };
  const addCommissionPayout = async form => { if (!window.chishti) throw new Error("Co-agent payouts are available in the Windows desktop app."); await window.chishti.addCommissionPayout(form); await refresh(); };
  const saveMeeting = async form => { if (!window.chishti) throw new Error("Meetings are available in the Windows desktop app."); await window.chishti.saveMeeting(form); await refresh(); };
  const archiveMeeting = async meeting => { if (!window.chishti || !window.confirm(`Archive "${meeting.title}"?`)) return; await window.chishti.archiveMeeting(meeting.id); await refresh(); };
  const addMediaAssets = async options => { if (!window.chishti) throw new Error("File storage is available in the Windows desktop app."); const added = await window.chishti.addMediaAssets(options); if (added?.length) await refresh(); };
  const openMediaAsset = async id => { if (!window.chishti) return; await window.chishti.openMediaAsset(id); };
  const deleteMediaAsset = async id => { if (!window.chishti) return; await window.chishti.deleteMediaAsset(id); await refresh(); };
  const saveFinanceEntry = async form => {
    if (!window.chishti) throw new Error("Finance records can only be saved in the Windows desktop app.");
    await window.chishti.saveFinanceEntry(form);
    await refresh();
  };
  const listFinancePayments = async entryId => {
    if (!window.chishti) return [];
    return window.chishti.listFinancePayments(entryId);
  };
  const addFinancePayment = async payment => {
    if (!window.chishti) throw new Error("Payment history is available in the Windows desktop app.");
    const result = await window.chishti.addFinancePayment(payment);
    await refresh();
    return result;
  };
  const archiveFinanceEntry = async entry => {
    if (!window.chishti || !window.confirm(`Archive "${entry.title}"? It will be hidden from the active finance register.`)) return;
    try { await window.chishti.archiveFinanceEntry(entry.id); await refresh(); }
    catch (error) { setPageError(error.message || "The transaction could not be archived."); }
  };
  const deleteFinanceEntry = async entry => {
    if (!window.chishti) return;
    try { await window.chishti.deleteFinanceEntry(entry.id); await refresh(); }
    catch (error) { setPageError(error.message || "The transaction could not be permanently deleted."); }
  };

  const archiveDeal = async deal => {
    if (!window.chishti || !window.confirm(`Archive "${deal.title}"? It will be hidden from the active deal list.`)) return;
    try { await window.chishti.archiveDeal(deal.id); await refresh(); }
    catch (error) { setPageError(error.message || "The deal could not be archived."); }
  };

  const stats = [
    { label: "Total Properties", value: summary.properties, icon: Building2, note: "Property portfolio" },
    { label: "Active Clients", value: summary.contacts, icon: Users, note: "Client directory" },
    { label: "Deals", value: summary.deals, icon: Handshake, note: "Sales & rentals" },
    { label: "Meetings", value: summary.meetings, icon: CalendarDays, note: "Follow-ups & visits" }
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">C<span>&</span>S</div>
        <div><strong>CHISHTI & SONS</strong><small>REAL ESTATE</small></div>
      </div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navigation.map(({ label, icon: Icon }) =>
        <button key={label} className={active === label ? "nav-item active" : "nav-item"} onClick={() => setActive(label)}>
          <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
        </button>
      )}</nav>
      <div className="sidebar-bottom">
        <button className={active === "Settings" ? "nav-item active" : "nav-item"} onClick={() => setActive("Settings")}><Settings size={18}/><span>Settings</span></button>
        <div className="local-card"><div className="local-icon"><ShieldCheck size={17}/></div><div><b>Local-first storage</b><small>Your data stays on this device</small></div><span className="status-dot"/></div>
        <div className="profile"><div className="avatar">CS</div><div><b>Chishti & Sons</b><small>Workspace owner</small></div></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumb">Workspace <span>/</span> <b>{active}</b></div>
        <div className="top-actions"><div className="search-box"><Search size={16}/><span>Search records</span><kbd>Ctrl K</kbd></div><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="top-avatar">CS</div></div>
      </header>

      <div className="content">
        {active === "Clients" ? <>
          <section className="welcome-row properties-welcome"><div><div className="eyebrow">CLIENT MANAGEMENT</div><h1>Your clients</h1><p>Keep buyer, seller, tenant and landlord contacts organised.</p></div><button className="primary-button" onClick={openNewClient}><Plus size={17}/> Add a client</button></section>
          <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={clientQuery} onChange={event => setClientQuery(event.target.value)} placeholder="Search name, phone, email or requirement..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={clientFilter} onChange={event => setClientFilter(event.target.value)} aria-label="Filter clients"><option>All</option><option>Buyer</option><option>Seller</option><option>Tenant</option><option>Landlord</option><option>Other</option></select></div><span className="result-count">{visibleClients.length} {visibleClients.length === 1 ? "client" : "clients"}</span></section>
          {pageError && <div className="page-error">{pageError}<button onClick={() => setPageError("")} aria-label="Dismiss"><X size={14}/></button></div>}
          {visibleClients.length ? <section className="property-grid">{visibleClients.map(client => <article className="property-card" key={client.id}>
            <div className="property-card-top"><div className="property-type-icon"><UserRound size={20}/></div><span className="status-pill">{client.clientType}</span></div><h2>{client.fullName}</h2>
            {client.phone && <div className="client-contact"><Phone size={14}/><span>{client.phone}</span></div>}{client.email && <div className="client-contact"><Mail size={14}/><span>{client.email}</span></div>}
            {client.interestedIn && <div className="client-meta"><b>Interested in</b><span>{client.interestedIn}</span></div>}{client.location && <div className="client-meta"><b>Preferred location</b><span>{client.location}</span></div>}
            {client.notes && <p className="property-description">{client.notes}</p>}<div className="property-card-actions"><button onClick={() => { setEditingClient(client); setClientError(""); setShowClientForm(true); }}><Pencil size={14}/> Edit</button><button onClick={() => archiveClient(client)}><Archive size={14}/> Archive</button></div>
          </article>)}</section> : <section className="properties-empty"><div className="empty-illustration"><Users size={27}/></div><h2>{clients.length ? "No matching clients" : "Your client directory starts here"}</h2><p>{clients.length ? "Try another search term or client type." : "Add a client to begin building your contact directory."}</p>{!clients.length && <button className="outline-button" onClick={openNewClient}><Plus size={16}/> Add first client</button>}</section>}
          <div className="module-footnote"><ShieldCheck size={15}/> Client records are saved locally on this Windows device.</div>
        </> : active === "Properties" ? <>
          <section className="welcome-row properties-welcome">
            <div><div className="eyebrow">PROPERTY MANAGEMENT</div><h1>Your properties</h1><p>Keep your sale and rental listings organised in one place.</p></div>
            <button className="primary-button" onClick={openNewProperty}><Plus size={17}/> Add a property</button>
          </section>
          <section className="property-toolbar">
            <div className="property-search"><Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title, location or type..."/></div>
            <div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={event => setFilter(event.target.value)} aria-label="Filter properties"><option>All</option><option>For Sale</option><option>For Rent</option><option>Available</option><option>Reserved</option><option>Sold</option><option>Rented</option></select></div>
            <span className="result-count">{visibleProperties.length} {visibleProperties.length === 1 ? "property" : "properties"}</span>
          </section>
          {pageError && <div className="page-error">{pageError}<button onClick={() => setPageError("")} aria-label="Dismiss"><X size={14}/></button></div>}
          {visibleProperties.length ? <section className="property-grid">
            {visibleProperties.map(property => <article className="property-card" key={property.id}>
              <div className="property-card-top"><div className="property-type-icon"><Home size={20}/></div><span className={`status-pill status-${property.status.toLowerCase()}`}>{property.status}</span></div>
              <div className="property-kind">{property.category} · {property.listingType}</div>
              <h2>{property.title}</h2>
              <div className="property-location"><MapPin size={14}/><span>{property.location}</span></div>
              <div className="property-details"><span><b>{property.area} {property.areaUnit}</b><small>Area</small></span><span><b>{money(property.price)}</b><small>Asking price</small></span></div>
              {property.description && <p className="property-description">{property.description}</p>}
              <div className="property-card-actions"><button onClick={() => editProperty(property)}><Pencil size={14}/> Edit</button><button onClick={() => archiveProperty(property)}><Archive size={14}/> Archive</button></div>
            </article>)}
          </section> : <section className="properties-empty"><div className="empty-illustration"><Building2 size={27}/></div><h2>{properties.length ? "No matching properties" : "Your property portfolio starts here"}</h2><p>{properties.length ? "Try another search term or filter." : "Add your first property to start building your portfolio."}</p>{!properties.length && <button className="outline-button" onClick={openNewProperty}><Plus size={16}/> Add first property</button>}</section>}
          <div className="module-footnote"><ShieldCheck size={15}/> Property records are saved locally on this Windows device.</div>
        </> : active === "Deals" ? <DealsPage deals={deals} properties={properties} clients={clients} onSave={saveDeal} onArchive={archiveDeal}/> : active === "Finance" ? <FinancePage entries={financeEntries} properties={properties} clients={clients} deals={deals} onSave={saveFinanceEntry} onArchive={archiveFinanceEntry} onDelete={deleteFinanceEntry} onListPayments={listFinancePayments} onAddPayment={addFinancePayment}/> : active === "Commission" ? <CommissionPage deals={deals} properties={properties} clients={clients} records={commissionRecords} onSave={saveCommission} onReceipt={addCommissionReceipt} onPayout={addCommissionPayout}/> : active === "Meetings" ? <MeetingsPage meetings={meetings} clients={clients} properties={properties} deals={deals} onSave={saveMeeting} onArchive={archiveMeeting}/> : active === "Documents & Media" ? <MediaPage assets={mediaAssets} clients={clients} properties={properties} deals={deals} onAdd={addMediaAssets} onOpen={openMediaAsset} onDelete={deleteMediaAsset}/> : active === "Settings" ? <SettingsPage/> : active === "Overview" ? <>
          <section className="welcome-row">
            <div><div className="eyebrow">YOUR BUSINESS, IN ONE PLACE</div><h1>Good to see you.</h1><p>Manage your properties, clients and business with clarity.</p></div>
            <button className="primary-button" onClick={() => setActive("Properties")}><Plus size={17}/> Add a property</button>
          </section>
          <section className="stats-grid">{stats.map(({label,value,icon:Icon,note}) =>
            <article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={18}/></div></div><div className="stat-value">{value.toLocaleString()}</div><div className="stat-note">{note}</div></article>
          )}</section>
          <section className="dashboard-grid">
            <article className="panel portfolio-panel">
              <div className="panel-heading"><div><h2>Property portfolio</h2><p>A snapshot of your property records</p></div><button className="text-button" onClick={() => setActive("Properties")}>View properties <ArrowUpRight size={15}/></button></div>
              {properties.length ? <div className="overview-property-list">{properties.slice(0,4).map(property => <button key={property.id} onClick={() => setActive("Properties")}><span className="mini-property-icon"><Building2 size={16}/></span><span><b>{property.title}</b><small>{property.location}</small></span><strong>{money(property.price)}</strong></button>)}</div> : <div className="empty-state"><div className="empty-illustration"><Building2 size={27}/></div><h3>Your portfolio starts here</h3><p>Once properties are added, your portfolio summary will appear here.</p><button className="outline-button" onClick={openNewProperty}><Plus size={16}/> Add first property</button></div>}
            </article>
            <article className="panel activity-panel">
              <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest changes across your workspace</p></div><button className="icon-button subtle" aria-label="Refresh" onClick={() => refresh().catch(error => setPageError(error.message))}><RefreshCw size={16}/></button></div>
              <div className="activity-empty"><div className="activity-line"><span className="activity-bullet"/></div><div><b>Activity timeline coming next</b><p>Changes will be recorded here as more modules are added.</p></div></div>
              <div className="quick-info"><div><MapPin size={16}/><span>Local workspace</span></div><div><Clock3 size={16}/><span>Offline-ready foundation</span></div></div>
            </article>
          </section>
        </> : <section className="coming-soon panel"><div className="empty-illustration"><Settings size={27}/></div><div className="eyebrow">WORKSPACE MODULE</div><h1>{active}</h1><p>This section is reserved for the next development phase. Your existing property module is ready to use.</p><button className="outline-button" onClick={() => setActive("Properties")}><Building2 size={16}/> Open Properties</button></section>}
        <footer className="footer"><span>CHISHTI & SONS REAL ESTATE</span><span className="footer-status"><i/> {status.database === "connected" ? "Database connected" : status.database === "preview" ? "UI preview mode" : "Database " + status.database} · Local mode</span></footer>
      </div>
    </main>
    {showForm && <PropertyForm initial={editing} onClose={() => { setShowForm(false); setEditing(null); }} onSave={saveProperty} saving={saving} error={formError}/>}
    {showClientForm && <ClientForm initial={editingClient} onClose={() => { setShowClientForm(false); setEditingClient(null); }} onSave={saveClient} saving={clientSaving} error={clientError}/>} 
  </div>;
}
