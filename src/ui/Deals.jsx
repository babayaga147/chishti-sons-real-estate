import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, Handshake, Pencil, Archive, ShieldCheck } from "lucide-react";

const blank = { title: "", dealType: "Sale", propertyId: "", clientId: "", agreedPrice: "", advance: "0", monthlyRent: "", securityDeposit: "0", depositMultiplier: "1", rentDurationMonths: "11", status: "Draft", dealDate: "", expectedDate: "", tenancyStartDate: "", tenancyEndDate: "", notes: "" };
const money = value => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 }).format(Number(value || 0));

function DealForm({ initial, properties, clients, onClose, onSave, saving, error }) {
  const [form, setForm] = useState({ ...blank, ...(initial || {}) });
  const change = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const balance = Math.max(0, Number(form.agreedPrice || 0) - Number(form.advance || 0));
  const rental = form.dealType === "Rental";
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="deal-form-title">
      <div className="modal-heading"><div><span className="eyebrow">DEAL RECORD</span><h2 id="deal-form-title">{initial?.id ? "Edit deal" : "Create a deal"}</h2><p>Link a client and property, then record the agreed terms.</p></div><button className="icon-button" type="button" onClick={onClose}>×</button></div>
      <form className="property-form" onSubmit={e => { e.preventDefault(); onSave(form); }}>
        <label className="field"><span>Deal title *</span><input autoFocus required maxLength={140} value={form.title} onChange={change("title")} placeholder={rental ? "e.g. 5 Marla House rental" : "e.g. 5 Marla House sale"}/></label>
        <div className="field-row">
          <label className="field"><span>Deal type *</span><select value={form.dealType} onChange={change("dealType")}><option>Sale</option><option>Rental</option></select></label>
          <label className="field"><span>Status *</span><select value={form.status} onChange={change("status")}><option>Draft</option><option>Negotiation</option><option>Reserved</option><option>Completed</option><option>Cancelled</option></select></label>
        </div>
        <label className="field"><span>Property *</span><select required value={form.propertyId} onChange={change("propertyId")}><option value="">Select a property</option>{properties.map(p => <option key={p.id} value={p.id}>{p.title} — {p.location}</option>)}</select></label>
        <label className="field"><span>{rental ? "Tenant *" : "Client *"}</span><select required value={form.clientId} onChange={change("clientId")}><option value="">Select a client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.fullName}</option>)}</select></label>
        {rental ? <>
          <div className="field-row">
            <label className="field"><span>Monthly rent (PKR) *</span><input required inputMode="decimal" value={form.monthlyRent} onChange={change("monthlyRent")} placeholder="e.g. 30000"/></label>
            <label className="field"><span>Security deposit (PKR) *</span><input required inputMode="decimal" value={form.securityDeposit} onChange={change("securityDeposit")} placeholder="e.g. 90000"/></label>
          </div>
          <div className="field-row">
            <label className="field"><span>Deposit multiplier</span><select value={form.depositMultiplier} onChange={change("depositMultiplier")}><option value="1">1× monthly rent</option><option value="2">2× monthly rent</option><option value="3">3× monthly rent</option><option value="Custom">Custom amount</option></select></label>
            <label className="field"><span>Rental duration (months) *</span><input required type="number" min="1" max="120" step="1" value={form.rentDurationMonths} onChange={change("rentDurationMonths")}/></label>
          </div>
          <div className="deal-balance-preview"><span>Refundable security deposit</span><strong>{money(form.securityDeposit)}</strong></div>
          <p className="rental-note">Security deposit is recorded separately from rent. It is refundable at the end of tenancy, subject to agreed deductions for damages or unpaid dues.</p>
          <div className="field-row">
            <label className="field"><span>Tenancy start date</span><input type="date" value={form.tenancyStartDate} onChange={change("tenancyStartDate")}/></label>
            <label className="field"><span>Tenancy end date</span><input type="date" value={form.tenancyEndDate} onChange={change("tenancyEndDate")}/></label>
          </div>
        </> : <>
          <div className="field-row">
            <label className="field"><span>Agreed sale amount (PKR) *</span><input required inputMode="decimal" value={form.agreedPrice} onChange={change("agreedPrice")} placeholder="e.g. 12500000"/></label>
            <label className="field"><span>Advance payment (PKR)</span><input inputMode="decimal" value={form.advance} onChange={change("advance")} placeholder="0"/></label>
          </div>
          <div className="deal-balance-preview"><span>Remaining sale balance</span><strong>{money(balance)}</strong></div>
          <div className="field-row">
            <label className="field"><span>Deal date</span><input type="date" value={form.dealDate} onChange={change("dealDate")}/></label>
            <label className="field"><span>Expected completion</span><input type="date" value={form.expectedDate} onChange={change("expectedDate")}/></label>
          </div>
        </>}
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
    <section className="welcome-row"><div><div className="eyebrow">DEAL MANAGEMENT</div><h1>Deals & transactions</h1><p>Track property sales, rental agreements and refundable security deposits.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Create a deal</button></section>
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search deals, clients or properties..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e => setFilter(e.target.value)}><option>All</option><option>Draft</option><option>Negotiation</option><option>Reserved</option><option>Completed</option><option>Cancelled</option></select></div><span className="result-count">{visible.length} deals</span></section>
    {visible.length ? <section className="property-grid">{visible.map(d => {
      const property = propertyMap.get(d.propertyId), client = clientMap.get(d.clientId);
      return <article className="property-card" key={d.id}>
        <div className="property-card-top"><div className="property-type-icon"><Handshake size={20}/></div><span className={`status-pill deal-status-${d.status.toLowerCase()}`}>{d.status}</span></div>
        <div className="property-kind">{d.dealType} transaction</div><h2>{d.title}</h2>
        <div className="deal-related"><b>Property</b><span>{property?.title || "Linked property unavailable"}</span><b>{d.dealType === "Rental" ? "Tenant" : "Client"}</b><span>{client?.fullName || "Linked client unavailable"}</span></div>
        {d.dealType === "Rental" ? <>
          <div className="property-details"><span><b>{money(d.monthlyRent)}</b><small>Monthly rent</small></span><span><b>{money(d.securityDeposit)}</b><small>Refundable deposit</small></span></div>
          <div className="deal-advance">Deposit multiplier: {d.depositMultiplier === "Custom" ? "Custom" : `${d.depositMultiplier || "1"}×`}</div>
          <div className="deal-advance">Rental duration: {d.rentDurationMonths || "—"} months</div>
          {d.tenancyStartDate && <div className="deal-advance">Starts: {d.tenancyStartDate}</div>}
          {d.tenancyEndDate && <div className="deal-advance">Ends: {d.tenancyEndDate}</div>}
        </> : <>
          <div className="property-details"><span><b>{money(d.agreedPrice)}</b><small>Agreed sale amount</small></span><span><b>{money(d.balance)}</b><small>Remaining balance</small></span></div>
          <div className="deal-advance">Advance payment: {money(d.advance)}</div>
          {d.expectedDate && <div className="deal-advance">Expected completion: {d.expectedDate}</div>}
        </>}
        <div className="property-card-actions"><button onClick={() => { setEditing(d); setError(""); setShowForm(true); }}><Pencil size={14}/> Edit</button><button onClick={() => onArchive(d)}><Archive size={14}/> Archive</button></div>
      </article>;
    })}</section> : <section className="properties-empty"><div className="empty-illustration"><Handshake size={27}/></div><h2>{deals.length ? "No matching deals" : "Your deal register starts here"}</h2><p>{deals.length ? "Try another search or status filter." : "Create a deal and link it to an existing property and client."}</p>{!deals.length && <button className="outline-button" onClick={openNew}><Plus size={16}/> Create first deal</button>}</section>}
    <div className="module-footnote"><ShieldCheck size={15}/> Deal records are stored locally on this Windows device. Financial amounts are retained as entered.</div>
    {showForm && <DealForm initial={editing} properties={properties} clients={clients} onClose={() => { setShowForm(false); setEditing(null); }} onSave={save} saving={saving} error={error}/>}
  </>;
}
