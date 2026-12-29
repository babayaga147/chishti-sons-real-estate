import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, Handshake, Pencil, Archive, ShieldCheck } from "lucide-react";

const blank = { title: "", dealType: "Sale", propertyId: "", clientId: "", agreedPrice: "", advance: "0", status: "Draft", dealDate: "", expectedDate: "", notes: "" };
const money = value => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value || 0));

function DealForm({ initial, properties, clients, onClose, onSave, saving, error }) {
  const [form, setForm] = useState(initial || blank);
  const change = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const balance = Math.max(0, Number(form.agreedPrice || 0) - Number(form.advance || 0));
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="deal-form-title">
      <div className="modal-heading"><div><span className="eyebrow">DEAL RECORD</span><h2 id="deal-form-title">{initial?.id ? "Edit deal" : "Create a deal"}</h2><p>Link a client and property, then record the agreed financial terms.</p></div><button className="icon-button" type="button" onClick={onClose}>×</button></div>
      <form className="property-form" onSubmit={e => { e.preventDefault(); onSave(form); }}>
        <label className="field"><span>Deal title *</span><input autoFocus required maxLength={140} value={form.title} onChange={change("title")} placeholder="e.g. 5 Marla House sale"/></label>
        <div className="field-row">
          <label className="field"><span>Deal type *</span><select value={form.dealType} onChange={change("dealType")}><option>Sale</option><option>Rental</option></select></label>
          <label className="field"><span>Status *</span><select value={form.status} onChange={change("status")}><option>Draft</option><option>Negotiation</option><option>Reserved</option><option>Completed</option><option>Cancelled</option></select></label>
        </div>
        <label className="field"><span>Property *</span><select required value={form.propertyId} onChange={change("propertyId")}><option value="">Select a property</option>{properties.map(p => <option key={p.id} value={p.id}>{p.title} — {p.location}</option>)}</select></label>
        <label className="field"><span>Client *</span><select required value={form.clientId} onChange={change("clientId")}><option value="">Select a client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.fullName}</option>)}</select></label>
        <div className="field-row">
          <label className="field"><span>Agreed amount (PKR) *</span><input required inputMode="decimal" value={form.agreedPrice} onChange={change("agreedPrice")} placeholder="e.g. 12500000"/></label>
          <label className="field"><span>Advance received (PKR)</span><input inputMode="decimal" value={form.advance} onChange={change("advance")} placeholder="0"/></label>
        </div>
        <div className="deal-balance-preview"><span>Remaining balance</span><strong>{money(balance)}</strong></div>
        <div className="field-row">
          <label className="field"><span>Deal date</span><input type="date" value={form.dealDate} onChange={change("dealDate")}/></label>
          <label className="field"><span>Expected completion</span><input type="date" value={form.expectedDate} onChange={change("expectedDate")}/></label>
        </div>
        <label className="field"><span>Notes</span><textarea rows={3} maxLength={2000} value={form.notes} onChange={change("notes")} placeholder="Terms, payment schedule or additional notes..."/></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : "Save deal"}</button></div>
      </form>
    </section>
  </div>;
}

export default function DealsPage({ deals, properties, clients, onSave, onArchive }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const propertyMap = useMemo(() => new Map(properties.map(p => [p.id, p])), [properties]);
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const visible = deals.filter(d => [d.title, d.dealType, d.status, clientMap.get(d.clientId)?.fullName, propertyMap.get(d.propertyId)?.title].join(" ").toLowerCase().includes(query.toLowerCase()) && (filter === "All" || d.status === filter));
  const openNew = () => { setEditing(null); setError(""); setShowForm(true); };
  const save = async form => {
    setSaving(true); setError("");
    try { await onSave({ ...form, ...(editing?.id ? { id: editing.id } : {}) }); setShowForm(false); setEditing(null); }
    catch (e) { setError(e.message || "The deal could not be saved."); }
    finally { setSaving(false); }
  };
  return <>
    <section className="welcome-row"><div><div className="eyebrow">DEAL MANAGEMENT</div><h1>Deals & transactions</h1><p>Track property sales, rentals, advances and outstanding balances.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Create a deal</button></section>
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search deals, clients or properties..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e => setFilter(e.target.value)}><option>All</option><option>Draft</option><option>Negotiation</option><option>Reserved</option><option>Completed</option><option>Cancelled</option></select></div><span className="result-count">{visible.length} deals</span></section>
    {visible.length ? <section className="property-grid">{visible.map(d => {
      const property = propertyMap.get(d.propertyId), client = clientMap.get(d.clientId);
      return <article className="property-card" key={d.id}>
        <div className="property-card-top"><div className="property-type-icon"><Handshake size={20}/></div><span className={`status-pill deal-status-${d.status.toLowerCase()}`}>{d.status}</span></div>
        <div className="property-kind">{d.dealType} transaction</div><h2>{d.title}</h2>
        <div className="deal-related"><b>Property</b><span>{property?.title || "Linked property unavailable"}</span><b>Client</b><span>{client?.fullName || "Linked client unavailable"}</span></div>
        <div className="property-details"><span><b>{money(d.agreedPrice)}</b><small>Agreed amount</small></span><span><b>{money(d.balance)}</b><small>Remaining balance</small></span></div>
        <div className="deal-advance">Advance received: {money(d.advance)}</div>
        {d.expectedDate && <div className="deal-advance">Expected completion: {d.expectedDate}</div>}
        <div className="property-card-actions"><button onClick={() => { setEditing(d); setError(""); setShowForm(true); }}><Pencil size={14}/> Edit</button><button onClick={() => onArchive(d)}><Archive size={14}/> Archive</button></div>
      </article>;
    })}</section> : <section className="properties-empty"><div className="empty-illustration"><Handshake size={27}/></div><h2>{deals.length ? "No matching deals" : "Your deal register starts here"}</h2><p>{deals.length ? "Try another search or status filter." : "Create a deal and link it to an existing property and client."}</p>{!deals.length && <button className="outline-button" onClick={openNew}><Plus size={16}/> Create first deal</button>}</section>}
    <div className="module-footnote"><ShieldCheck size={15}/> Deal records are stored locally on this Windows device. Financial amounts are retained as entered.</div>
    {showForm && <DealForm initial={editing} properties={properties} clients={clients} onClose={() => { setShowForm(false); setEditing(null); }} onSave={save} saving={saving} error={error}/>}
  </>;
}
