import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, Wallet, Pencil, Archive, ShieldCheck, TrendingUp, TrendingDown, ArrowLeftRight } from "lucide-react";

const today = () => new Date().toISOString().slice(0, 10);
const blank = { transactionType: "Income", title: "", category: "Other", amount: "", entryDate: today(), propertyId: "", clientId: "", dealId: "", paymentMethod: "Cash", reference: "", notes: "" };
const money = value => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 2 }).format(Number(value || 0));

function EntryForm({ initial, properties, clients, deals, onClose, onSave, saving, error }) {
  const [form, setForm] = useState({ ...blank, ...(initial || {}) });
  const change = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="finance-form-title">
      <div className="modal-heading"><div><span className="eyebrow">FINANCIAL RECORD</span><h2 id="finance-form-title">{initial?.id ? "Edit transaction" : "Add transaction"}</h2><p>Record money received or paid. Amounts are entered manually.</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <form className="property-form" onSubmit={e => { e.preventDefault(); onSave(form); }}>
        <div className="field-row">
          <label className="field"><span>Transaction type *</span><select value={form.transactionType} onChange={change("transactionType")}><option>Income</option><option>Expense</option></select></label>
          <label className="field"><span>Category *</span><select value={form.category} onChange={change("category")}>{["Other","Rent received","Security deposit received","Security deposit refund","Sale payment","Commission","Maintenance","Utilities","Marketing","Office expense","Taxes & fees"].map(x => <option key={x}>{x}</option>)}</select></label>
        </div>
        <label className="field"><span>Description *</span><input autoFocus required maxLength={140} value={form.title} onChange={change("title")} placeholder="e.g. Monthly rent received"/></label>
        <div className="field-row">
          <label className="field"><span>Amount (PKR) *</span><input required inputMode="decimal" value={form.amount} onChange={change("amount")} placeholder="e.g. 30000"/></label>
          <label className="field"><span>Date *</span><input required type="date" value={form.entryDate} onChange={change("entryDate")}/></label>
        </div>
        <div className="field-row">
          <label className="field"><span>Payment method</span><select value={form.paymentMethod} onChange={change("paymentMethod")}><option>Cash</option><option>Bank transfer</option><option>Cheque</option><option>Online</option><option>Other</option></select></label>
          <label className="field"><span>Reference / receipt no.</span><input maxLength={120} value={form.reference} onChange={change("reference")} placeholder="Optional"/></label>
        </div>
        <label className="field"><span>Related property</span><select value={form.propertyId} onChange={change("propertyId")}><option value="">None</option>{properties.map(p => <option key={p.id} value={p.id}>{p.title} — {p.location}</option>)}</select></label>
        <div className="field-row">
          <label className="field"><span>Related client</span><select value={form.clientId} onChange={change("clientId")}><option value="">None</option>{clients.map(c => <option key={c.id} value={c.id}>{c.fullName}</option>)}</select></label>
          <label className="field"><span>Related deal</span><select value={form.dealId} onChange={change("dealId")}><option value="">None</option>{deals.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        </div>
        <label className="field"><span>Notes</span><textarea rows={3} maxLength={2000} value={form.notes} onChange={change("notes")} placeholder="Additional details..."/></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving..." : "Save transaction"}</button></div>
      </form>
    </section>
  </div>;
}

export default function FinancePage({ entries, properties, clients, deals, onSave, onArchive }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const propertyMap = useMemo(() => new Map(properties.map(p => [p.id, p])), [properties]);
  const clientMap = useMemo(() => new Map(clients.map(c => [c.id, c])), [clients]);
  const totals = useMemo(() => entries.reduce((a, e) => { const amount = Number(e.amount || 0); if (e.transactionType === "Income") a.income += amount; else a.expense += amount; return a; }, { income: 0, expense: 0 }), [entries]);
  const visible = entries.filter(e => [e.title, e.category, e.transactionType, e.paymentMethod, e.reference, propertyMap.get(e.propertyId)?.title, clientMap.get(e.clientId)?.fullName].join(" ").toLowerCase().includes(query.toLowerCase()) && (filter === "All" || e.transactionType === filter));
  const openNew = () => { setEditing(null); setError(""); setShowForm(true); };
  const save = async form => { setSaving(true); setError(""); try { await onSave({ ...form, ...(editing?.id ? { id: editing.id } : {}) }); setShowForm(false); setEditing(null); } catch (e) { setError(e.message || "The transaction could not be saved."); } finally { setSaving(false); } };
  return <>
    <section className="welcome-row"><div><div className="eyebrow">FINANCE MANAGEMENT</div><h1>Income & expenses</h1><p>Keep a clear record of money received and paid by the business.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Add transaction</button></section>
    <section className="finance-summary">
      <article className="finance-total"><div><span>Total income</span><TrendingUp size={18}/></div><strong>{money(totals.income)}</strong><small>{entries.filter(e => e.transactionType === "Income").length} recorded entries</small></article>
      <article className="finance-total"><div><span>Total expenses</span><TrendingDown size={18}/></div><strong>{money(totals.expense)}</strong><small>{entries.filter(e => e.transactionType === "Expense").length} recorded entries</small></article>
      <article className="finance-total"><div><span>Net recorded</span><ArrowLeftRight size={18}/></div><strong>{money(totals.income - totals.expense)}</strong><small>Income minus expenses</small></article>
    </section>
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search description, category, client or property..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter transactions"><option>All</option><option>Income</option><option>Expense</option></select></div><span className="result-count">{visible.length} transactions</span></section>
    {visible.length ? <section className="finance-list">{visible.map(entry => <article className="finance-entry" key={entry.id}>
      <div className={entry.transactionType === "Income" ? "finance-entry-icon income" : "finance-entry-icon expense"}>{entry.transactionType === "Income" ? <TrendingUp size={18}/> : <TrendingDown size={18}/>}</div>
      <div className="finance-entry-main"><div className="finance-entry-title"><b>{entry.title}</b><span>{entry.category}</span></div><p>{entry.entryDate} · {entry.paymentMethod}{entry.reference ? " · Ref: " + entry.reference : ""}</p><small>{[propertyMap.get(entry.propertyId)?.title, clientMap.get(entry.clientId)?.fullName].filter(Boolean).join(" · ") || "No linked property or client"}</small>{entry.notes && <small>{entry.notes}</small>}</div>
      <strong className={entry.transactionType === "Income" ? "finance-amount income-text" : "finance-amount expense-text"}>{entry.transactionType === "Income" ? "+" : "−"}{money(entry.amount)}</strong>
      <div className="finance-entry-actions"><button onClick={() => { setEditing(entry); setError(""); setShowForm(true); }} aria-label="Edit transaction"><Pencil size={14}/></button><button onClick={() => onArchive(entry)} aria-label="Archive transaction"><Archive size={14}/></button></div>
    </article>)}</section> : <section className="properties-empty"><div className="empty-illustration"><Wallet size={27}/></div><h2>{entries.length ? "No matching transactions" : "Your finance register starts here"}</h2><p>{entries.length ? "Try another search or transaction filter." : "Add an income or expense entry to begin tracking business finances."}</p>{!entries.length && <button className="outline-button" onClick={openNew}><Plus size={16}/> Add first transaction</button>}</section>}
    <div className="module-footnote"><ShieldCheck size={15}/> Entries are saved locally. Transactions are manual records; rent, deposits and deal amounts are not posted automatically.</div>
    {showForm && <EntryForm initial={editing} properties={properties} clients={clients} deals={deals} onClose={() => { setShowForm(false); setEditing(null); }} onSave={save} saving={saving} error={error}/>}
  </>;
}
