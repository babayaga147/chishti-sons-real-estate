import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, Wallet, Pencil, Archive, ShieldCheck, TrendingUp, TrendingDown, ArrowLeftRight, CalendarClock, CircleCheck, CircleAlert, Trash2 } from "lucide-react";

const dateToday = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-"); };
const money = value => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 2 }).format(Number(value || 0));
const expenseCategories = ["Salaries","Salary advance","Office rent","Electricity & utilities","Internet & phone","Marketing","Petrol & transport","Repairs & maintenance","Office supplies","Other"];
const incomeCategories = ["Commission received","Other business income"];
const blank = { transactionType:"Expense", title:"", category:"Office rent", amount:"", paidAmount:"0", entryDate:dateToday(), dueDate:"", paymentStatus:"Unpaid", propertyId:"", clientId:"", dealId:"", paymentMethod:"Cash", reference:"", notes:"" };

function EntryForm({ initial, properties, clients, deals, onClose, onSave, saving, error }) {
  const [form,setForm]=useState({...blank,...(initial||{}),paidAmount:initial?.paidAmount ?? (initial?.paymentStatus==="Unpaid" || initial?.paymentStatus==="Partial" ? "0" : String(initial?.amount||"0"))});
  const change=key=>event=>setForm(current=>({...current,[key]:event.target.value}));
  const categories=form.transactionType==="Income"?incomeCategories:expenseCategories;
  return <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="finance-form-title">
      <div className="modal-heading"><div><span className="eyebrow">MANUAL FINANCIAL ENTRY</span><h2 id="finance-form-title">{initial?.id?"Edit entry":"Add finance entry"}</h2><p>Only record payments you have actually entered or agreed to track.</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <form className="property-form" onSubmit={e=>{e.preventDefault();onSave(form);}}>
        <div className="field-row">
          <label className="field"><span>Entry type *</span><select value={form.transactionType} onChange={e=>setForm(c=>({...c,transactionType:e.target.value,category:e.target.value==="Expense"?"Office rent":"Commission received",paymentStatus:"Unpaid",paidAmount:"0"}))}><option>Expense</option><option>Income</option></select></label>
          <label className="field"><span>Category *</span><select value={form.category} onChange={change("category")}>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
        </div>
        <label className="field"><span>Description *</span><input autoFocus required maxLength={140} value={form.title} onChange={change("title")} placeholder="e.g. December office rent"/></label>
        <div className="field-row">
          <label className="field"><span>Amount (PKR) *</span><input required inputMode="decimal" value={form.amount} onChange={change("amount")} placeholder="e.g. 30000"/></label>
          <label className="field"><span>Entry date *</span><input required type="date" value={form.entryDate} onChange={change("entryDate")}/></label>
        </div>
        <div className="field-row">
          <label className="field"><span>Amount already paid / received (PKR) *</span><input required inputMode="decimal" value={form.paidAmount??"0"} onChange={change("paidAmount")} placeholder="0"/></label>
          <label className="field"><span>Payment due date</span><input type="date" value={form.dueDate||""} onChange={change("dueDate")}/></label>
        </div>
        <small className="field-hint">Enter 0 if nothing has been paid or received. The app calculates Unpaid, Partial or Paid automatically.</small>
        <div className="field-row">
          <label className="field"><span>Payment method</span><select value={form.paymentMethod} onChange={change("paymentMethod")}><option>Cash</option><option>Bank transfer</option><option>Cheque</option><option>Online</option><option>Other</option></select></label>
          <label className="field"><span>Reference / receipt no.</span><input maxLength={120} value={form.reference} onChange={change("reference")} placeholder="Optional"/></label>
        </div>
        <label className="field"><span>Related deal</span><select value={form.dealId} onChange={change("dealId")}><option value="">None</option>{deals.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        <div className="field-row">
          <label className="field"><span>Related property</span><select value={form.propertyId} onChange={change("propertyId")}><option value="">None</option>{properties.map(p=><option key={p.id} value={p.id}>{p.title} — {p.location}</option>)}</select></label>
          <label className="field"><span>Related client</span><select value={form.clientId} onChange={change("clientId")}><option value="">None</option>{clients.map(c=><option key={c.id} value={c.id}>{c.fullName}</option>)}</select></label>
        </div>
        <label className="field"><span>Notes</span><textarea rows={3} maxLength={2000} value={form.notes} onChange={change("notes")} placeholder="Additional details..."/></label>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving?"Saving...":"Save entry"}</button></div>
      </form>
    </section>
  </div>;
}


function PaymentForm({ entry, remaining, onClose, onSave, saving, error }) {
  const [form,setForm]=useState({amount:"",paymentDate:dateToday(),paymentMethod:"Cash",reference:"",notes:""});
  const change=key=>event=>setForm(current=>({...current,[key]:event.target.value}));
  return <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="payment-form-title">
      <div className="modal-heading"><div><span className="eyebrow">PAYMENT RECORD</span><h2 id="payment-form-title">Add instalment</h2><p>{entry.title} · {money(remaining)} remaining</p></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <form className="property-form" onSubmit={e=>{e.preventDefault();onSave(form);}}>
        <div className="field-row"><label className="field"><span>Amount (PKR) *</span><input required inputMode="decimal" value={form.amount} onChange={change("amount")} placeholder="e.g. 10000"/></label><label className="field"><span>Payment date *</span><input required type="date" value={form.paymentDate} onChange={change("paymentDate")}/></label></div>
        <div className="field-row"><label className="field"><span>Payment method</span><select value={form.paymentMethod} onChange={change("paymentMethod")}><option>Cash</option><option>Bank transfer</option><option>Cheque</option><option>Online</option><option>Other</option></select></label><label className="field"><span>Reference / receipt no.</span><input maxLength={120} value={form.reference} onChange={change("reference")} placeholder="Optional"/></label></div>
        <label className="field"><span>Notes</span><textarea rows={3} maxLength={1000} value={form.notes} onChange={change("notes")} placeholder="Optional payment details"/></label>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving?"Saving...":"Record payment"}</button></div>
      </form>
    </section>
  </div>;
}

export default function FinancePage({entries,properties,clients,deals,onSave,onArchive,onDelete,onListPayments,onAddPayment}) {
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("All");
  const [showForm,setShowForm]=useState(false);
  const [editing,setEditing]=useState(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [paymentEntry,setPaymentEntry]=useState(null);
  const [paymentRows,setPaymentRows]=useState([]);
  const [showPaymentForm,setShowPaymentForm]=useState(false);
  const [paymentSaving,setPaymentSaving]=useState(false);
  const [paymentError,setPaymentError]=useState("");
  const today=dateToday();
  const isReminderDay=new Date().getDate()===5;
  const propertyMap=useMemo(()=>new Map(properties.map(p=>[p.id,p])),[properties]);
  const clientMap=useMemo(()=>new Map(clients.map(c=>[c.id,c])),[clients]);
  const expenses=entries.filter(e=>e.transactionType==="Expense");
  const unpaid=expenses.filter(e=>(e.paymentStatus||"Paid")!=="Paid");
  const upcoming=unpaid.filter(e=>e.dueDate&&e.dueDate>=today).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const overdue=unpaid.filter(e=>e.dueDate&&e.dueDate<today).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
  const totals=useMemo(()=>entries.reduce((a,e)=>{const n=Number(e.amount||0);if(e.transactionType==="Income")a.income+=n;else{a.expense+=n;if((e.paymentStatus||"Paid")!=="Paid")a.outstanding+=Math.max(0,n-Number(e.paidAmount||0));}return a;},{income:0,expense:0,outstanding:0}),[entries]);
  const visible=entries.filter(e=>[e.title,e.category,e.transactionType,e.paymentMethod,e.reference,propertyMap.get(e.propertyId)?.title,clientMap.get(e.clientId)?.fullName].join(" ").toLowerCase().includes(query.toLowerCase())&&(filter==="All"||e.transactionType===filter));
  const togglePayments=async entry=>{if(paymentEntry?.id===entry.id){setPaymentEntry(null);return;}setPaymentEntry(entry);setPaymentError("");try{setPaymentRows(await onListPayments(entry.id));}catch(e){setPaymentError(e.message||"Could not load payment history.");}};
  const savePayment=async form=>{setPaymentSaving(true);setPaymentError("");try{await onAddPayment({entryId:paymentEntry.id,...form});setPaymentRows(await onListPayments(paymentEntry.id));setShowPaymentForm(false);}catch(e){setPaymentError(e.message||"Payment could not be recorded.");}finally{setPaymentSaving(false);}};
  const openNew=()=>{setEditing(null);setError("");setShowForm(true);};
  const save=async form=>{setSaving(true);setError("");try{await onSave({...form,...(editing?.id?{id:editing.id}:{})});setShowForm(false);setEditing(null);}catch(e){setError(e.message||"The entry could not be saved.");}finally{setSaving(false);}};
  return <>
    <section className="welcome-row"><div><div className="eyebrow">BROKERAGE FINANCE</div><h1>Commission & expenses</h1><p>Manually track agency income, expenses and payment due dates.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Add entry</button></section>
    {isReminderDay&&<section className="finance-reminder"><div><CalendarClock size={21}/><span><b>Monthly payment reminder</b><small>Today is the 5th. Review the upcoming payments below.</small></span></div><strong>{upcoming.length} upcoming · {overdue.length} overdue</strong></section>}
    <section className="finance-summary">
      <article className="finance-total"><div><span>Commission / income recorded</span><TrendingUp size={18}/></div><strong>{money(totals.income)}</strong><small>{entries.filter(e=>e.transactionType==="Income").length} manually entered receipts</small></article>
      <article className="finance-total"><div><span>Expenses recorded</span><TrendingDown size={18}/></div><strong>{money(totals.expense)}</strong><small>{expenses.length} manually entered expenses</small></article>
      <article className="finance-total"><div><span>Outstanding expenses</span><ArrowLeftRight size={18}/></div><strong>{money(totals.outstanding)}</strong><small>{unpaid.length} marked unpaid</small></article>
    </section>
    {(upcoming.length>0||overdue.length>0)&&<section className="panel finance-due-panel"><div className="panel-heading"><div><h2>Payment reminders</h2><p>Only expenses you entered and marked unpaid appear here.</p></div><CalendarClock size={19}/></div>
      {[...overdue,...upcoming].map(e=><div className="finance-due-row" key={e.id}><span className={e.dueDate<today?"due-overdue":"due-upcoming"}>{e.dueDate<today?"Overdue":"Due "+e.dueDate}</span><b>{e.title}</b><strong>{money(Number(e.amount)-Number(e.paidAmount||0))} remaining</strong><button className="outline-button" onClick={()=>{setEditing(e);setError("");setShowForm(true);}}>Update</button></div>)}
    </section>}
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search description, category or reference..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter entries"><option>All</option><option>Income</option><option>Expense</option></select></div><span className="result-count">{visible.length} entries</span></section>
    {visible.length?<section className="finance-list">{visible.map(entry=><article className="finance-entry" key={entry.id}>
      <div className={entry.transactionType==="Income"?"finance-entry-icon income":"finance-entry-icon expense"}>{entry.transactionType==="Income"?<TrendingUp size={18}/>:<TrendingDown size={18}/>}</div>
      <div className="finance-entry-main"><div className="finance-entry-title"><b>{entry.title}</b><span>{entry.category}</span><span className={(entry.paymentStatus||"Paid")==="Paid"?"payment-paid":(entry.paymentStatus||"Paid")==="Partial"?"payment-partial":"payment-unpaid"}>{entry.paymentStatus||"Paid"}</span></div><p>{entry.entryDate} · {entry.paymentMethod} · Paid/received {money(entry.paidAmount??((entry.paymentStatus||"Paid")==="Paid"?entry.amount:0))} · Remaining {money(Math.max(0,Number(entry.amount)-Number(entry.paidAmount??((entry.paymentStatus||"Paid")==="Paid"?entry.amount:0))))}{entry.dueDate?" · Due "+entry.dueDate:""}{entry.reference?" · Ref: "+entry.reference:""}</p><small>{[propertyMap.get(entry.propertyId)?.title,clientMap.get(entry.clientId)?.fullName].filter(Boolean).join(" · ")||"No linked property or client"}</small>{entry.notes&&<small>{entry.notes}</small>}</div>
      <strong className={entry.transactionType==="Income"?"finance-amount income-text":"finance-amount expense-text"}>{entry.transactionType==="Income"?"+":"−"}{money(entry.amount)}</strong>
      <div className="finance-entry-actions"><button className="history-toggle" onClick={()=>togglePayments(entry)} aria-expanded={paymentEntry?.id===entry.id} title="Payment history">History</button><button onClick={()=>{setEditing(entry);setError("");setShowForm(true);}} aria-label="Edit entry" title="Edit"><Pencil size={14}/></button><button onClick={()=>{if(window.confirm("Archive this finance entry?"))onArchive(entry);}} aria-label="Archive entry" title="Archive"><Archive size={14}/></button><button className="delete-entry-button" onClick={()=>{if(window.confirm(`Permanently delete "${entry.title}"? This cannot be undone. Consider Archive if you may need this record later.`))onDelete(entry);}} aria-label="Permanently delete entry" title="Permanently delete"><Trash2 size={14}/></button></div>
      {paymentEntry?.id===entry.id&&<div className="finance-payment-history"><div className="panel-heading"><div><h3>Payment history</h3><p>Recorded instalments for this entry</p></div><button className="primary-button" onClick={()=>{setPaymentError("");setShowPaymentForm(true);}}> <Plus size={15}/> Add payment</button></div>
        {paymentRows.length?paymentRows.map(p=><div className="finance-due-row" key={p.id}><span>{p.paymentDate}</span><b>{money(p.amount)}</b><span>{p.paymentMethod}</span><small>{p.reference||p.notes||"—"}</small></div>):<p>No payment records yet.</p>}
        {paymentError&&<div className="form-error" role="alert">{paymentError}</div>}
      </div>}
    </article>)}</section>:<section className="properties-empty"><div className="empty-illustration"><Wallet size={27}/></div><h2>{entries.length?"No matching entries":"Your finance register starts here"}</h2><p>{entries.length?"Try another search or filter.":"Add commission received or a business expense manually."}</p>{!entries.length&&<button className="outline-button" onClick={openNew}><Plus size={16}/> Add first entry</button>}</section>}
    <div className="module-footnote"><ShieldCheck size={15}/> All entries are manual. The 5th-of-month reminder never creates entries or marks payments as paid.</div>
    {showPaymentForm&&paymentEntry&&<PaymentForm entry={paymentEntry} remaining={Math.max(0,Number(paymentEntry.amount)-Number(paymentEntry.paidAmount||0))} onClose={()=>setShowPaymentForm(false)} onSave={savePayment} saving={paymentSaving} error={paymentError}/>}
    {showForm&&<EntryForm initial={editing} properties={properties} clients={clients} deals={deals} onClose={()=>{setShowForm(false);setEditing(null);}} onSave={save} saving={saving} error={error}/>}
  </>;
}
