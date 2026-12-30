import { useMemo, useState } from "react";
import { Plus, Pencil, Handshake, Wallet, ReceiptText, Banknote, ChevronDown } from "lucide-react";

const money = v => new Intl.NumberFormat("en-PK",{style:"currency",currency:"PKR",maximumFractionDigits:0}).format(Number(v||0));
const blank = deal => ({ dealId:deal.id, method:deal.dealType==="Sale"?"Percentage":"Fixed", rate:deal.dealType==="Sale"?"1":"", payers:[], agents:[], notes:"" });

function CommissionForm({deal,initial,onClose,onSave}) {
 const [form,setForm]=useState(initial||blank(deal));
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const change=(k,v)=>setForm(f=>({...f,[k]:v}));
 const suggested = form.method==="Percentage" && deal.dealType==="Sale" ? (Number(deal.agreedPrice||0)*Number(form.rate||0)/100).toFixed(2).replace(/\.00$/,"") : form.method==="Fixed" && form.rate ? form.rate : deal.dealType==="Rental" ? (Number(deal.monthlyRent||0)/2).toFixed(2).replace(/\.00$/,"") : "";
 const addPayer=()=>change("payers",[...form.payers,{role:deal.dealType==="Sale"?"Buyer":"Tenant",amount:form.payers.length===0 || deal.dealType==="Rental" ? suggested : ""}]);
 const addAgent=()=>change("agents",[...form.agents,{name:"",shareAmount:""}]);
 const setRow=(key,i,field,value)=>change(key,form[key].map((r,n)=>n===i?{...r,[field]:value}:r));
 const remove=(key,i)=>change(key,form[key].filter((_,n)=>n!==i));
 const submit=async e=>{e.preventDefault();setBusy(true);setError("");try{await onSave({...form,dealId:deal.id});onClose();}catch(x){setError(x.message||"Could not save commission terms.");}finally{setBusy(false);}};
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="property-modal" role="dialog" aria-modal="true">
 <div className="modal-heading"><div><span className="eyebrow">COMMISSION TERMS</span><h2>{initial?.id?"Edit commission":"Set commission"} · {deal.title}</h2><p>Record agreed amounts by payer and each co-agent's share. Payouts are tracked separately from Finance.</p></div><button className="icon-button" type="button" onClick={onClose}>×</button></div>
 <form className="property-form" onSubmit={submit}>
 <div className="field-row"><label className="field"><span>Commission method</span><select value={form.method} onChange={e=>change("method",e.target.value)}><option>Fixed</option><option>Percentage</option></select></label><label className="field"><span>{form.method==="Percentage"?"Rate (%)":"Total commission pool (PKR)"}</span><input required inputMode="decimal" value={form.rate} onChange={e=>change("rate",e.target.value)} placeholder={form.method==="Percentage"?"1":"Optional"}/></label></div>
 <div className="commission-subhead"><b>Who pays the commission?</b><button type="button" className="outline-button" onClick={addPayer}><Plus size={13}/> Add payer</button></div>
 {form.payers.map((p,i)=><div className="commission-row" key={i}><select value={p.role} onChange={e=>setRow("payers",i,"role",e.target.value)}>{["Buyer","Seller","Landlord","Tenant","Other"].map(x=><option key={x}>{x}</option>)}</select><input required inputMode="decimal" placeholder="Agreed amount (PKR)" value={p.amount} onChange={e=>setRow("payers",i,"amount",e.target.value)}/><button type="button" onClick={()=>remove("payers",i)}>×</button></div>)}
 <div className="commission-subhead"><b>Other agents / co-brokers</b><button type="button" className="outline-button" onClick={addAgent}><Plus size={13}/> Add agent</button></div>
 {form.agents.map((a,i)=><div className="commission-row" key={i}><input required placeholder="Agent / agency name" value={a.name} onChange={e=>setRow("agents",i,"name",e.target.value)}/><input required inputMode="decimal" placeholder="Their agreed share (PKR)" value={a.shareAmount} onChange={e=>setRow("agents",i,"shareAmount",e.target.value)}/><button type="button" onClick={()=>remove("agents",i)}>×</button></div>)}
 <label className="field"><span>Notes</span><textarea rows={2} value={form.notes||""} onChange={e=>change("notes",e.target.value)} maxLength={1500}/></label>
 {error&&<div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy?"Saving...":"Save terms"}</button></div>
 </form></section></div>;
}

function PaymentForm({record,kind,onClose,onSave}) {
 const isPayout=kind==="payout";
 const [rowIndex,setRowIndex]=useState("0");
 const [form,setForm]=useState({amount:"",paymentDate:new Date().toISOString().slice(0,10),paymentMethod:"Cash",reference:"",notes:""});
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 const rows=isPayout?record.agents:record.payers;
 const submit=async e=>{e.preventDefault();setBusy(true);setError("");try{await onSave({commissionId:record.id,[isPayout?"agentIndex":"payerIndex"]:Number(rowIndex),...form});onClose();}catch(x){setError(x.message||"Could not record transaction.");}finally{setBusy(false);}};
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="property-modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">{isPayout?"CO-AGENT PAYOUT":"COMMISSION RECEIPT"}</span><h2>{isPayout?"Record payment to agent":"Record money received"}</h2></div><button className="icon-button" onClick={onClose}>×</button></div><form className="property-form" onSubmit={submit}>
 <label className="field"><span>{isPayout?"Pay to co-agent":"Received from"}</span><select value={rowIndex} onChange={e=>setRowIndex(e.target.value)}>{rows.map((p,i)=><option value={i} key={i}>{isPayout?p.name:p.role} · {money(isPayout?p.shareAmount:p.amount)}</option>)}</select></label>
 <div className="field-row"><label className="field"><span>Amount (PKR)</span><input required inputMode="decimal" value={form.amount} onChange={e=>setForm(f=>({...f,amount:e.target.value}))}/></label><label className="field"><span>Date</span><input type="date" required value={form.paymentDate} onChange={e=>setForm(f=>({...f,paymentDate:e.target.value}))}/></label></div>
 <div className="field-row"><label className="field"><span>Method</span><select value={form.paymentMethod} onChange={e=>setForm(f=>({...f,paymentMethod:e.target.value}))}>{["Cash","Bank transfer","Cheque","Online","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label className="field"><span>Receipt / reference</span><input value={form.reference} onChange={e=>setForm(f=>({...f,reference:e.target.value}))}/></label></div>
 <label className="field"><span>Notes</span><input value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></label>{error&&<div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy?"Saving...":isPayout?"Save payout":"Save receipt"}</button></div></form></section></div>;
}

export default function CommissionPage({deals,properties,clients,records,onSave,onReceipt,onPayout}) {
 const [editing,setEditing]=useState(null),[payment,setPayment]=useState(null),[expanded,setExpanded]=useState({});
 const byDeal=useMemo(()=>new Map(records.map(r=>[r.dealId,r])),[records]);
 const rows=deals.filter(d=>d.status!=="Cancelled");
 const total=records.reduce((s,r)=>s+r.payers.reduce((n,p)=>n+Number(p.amount||0),0),0);
 const received=records.reduce((s,r)=>s+r.payers.reduce((n,p)=>n+Number(p.receivedAmount||0),0),0);
 const agentShare=records.reduce((s,r)=>s+r.agents.reduce((n,a)=>n+Number(a.shareAmount||0),0),0);
 const agentPaid=records.reduce((s,r)=>s+r.agents.reduce((n,a)=>n+Number(a.receivedAmount||0),0),0);
 const fmtDate=x=>x?new Date(x).toLocaleDateString("en-PK"):"";
 return <>
 <section className="welcome-row"><div><div className="eyebrow">BROKERAGE ACCOUNTING</div><h1>Commission management</h1><p>Track payer agreements, receipts, co-agent shares and payouts separately from property values.</p></div></section>
 <section className="finance-summary commission-summary"><article className="finance-total"><div>Commission agreed <Handshake size={17}/></div><strong>{money(total)}</strong><small>Across configured deals</small></article><article className="finance-total"><div>Received <ReceiptText size={17}/></div><strong>{money(received)}</strong><small>Recorded receipts only</small></article><article className="finance-total"><div>Co-agent shares <Wallet size={17}/></div><strong>{money(agentShare)}</strong><small>Agreed to other agents</small></article><article className="finance-total"><div>Co-agent paid <Banknote size={17}/></div><strong>{money(agentPaid)}</strong><small>Recorded payouts</small></article><article className="finance-total"><div>Still payable <Wallet size={17}/></div><strong>{money(Math.max(0,agentShare-agentPaid))}</strong><small>Outstanding co-agent balances</small></article></section>
 <section className="commission-deal-list">{rows.map(deal=>{const r=byDeal.get(deal.id);const prop=properties.find(p=>p.id===deal.propertyId);const client=clients.find(c=>c.id===deal.clientId);const agreed=r?r.payers.reduce((s,p)=>s+Number(p.amount||0),0):0;const got=r?r.payers.reduce((s,p)=>s+Number(p.receivedAmount||0),0):0;const co=r?r.agents.reduce((s,a)=>s+Number(a.shareAmount||0),0):0;const paid=r?r.agents.reduce((s,a)=>s+Number(a.receivedAmount||0),0):0;return <article className="commission-card" key={deal.id}><div className="commission-card-head"><div><span className="eyebrow">{deal.dealType} · {deal.status}</span><h2>{deal.title}</h2><p>{prop?.title||"Property"} · {client?.fullName||"Client"}</p></div><div className="commission-head-actions"><button className="outline-button" onClick={()=>setExpanded(v=>({...v,[deal.id]:!v[deal.id]}))}>{expanded[deal.id]?"Hide details":"View details"} <ChevronDown size={14} className={expanded[deal.id]?"chevron-open":""}/></button><button className="outline-button" onClick={()=>setEditing({deal,record:r})}><Pencil size={14}/>{r?"Edit terms":"Set commission"}</button></div></div>
 <div className="commission-metrics"><span><small>Agreed</small><b>{money(agreed)}</b></span><span><small>Received</small><b>{money(got)}</b></span><span><small>Outstanding</small><b>{money(Math.max(0,agreed-got))}</b></span><span><small>Co-agent share</small><b>{money(co)}</b></span><span><small>Agency retained*</small><b>{money(Math.max(0,agreed-co))}</b></span></div>
 {expanded[deal.id] && (r?<><div className="commission-payers">{r.payers.map((p,i)=><div key={i}><span>{p.role}</span><b>{money(p.receivedAmount)} / {money(p.amount)}</b></div>)}</div><div className="commission-card-actions"><button className="outline-button" onClick={()=>setPayment({record:r,kind:"receipt"})} disabled={!r.payers.length||agreed<=got}><Plus size={13}/> Record receipt</button><span>{(r.receipts||[]).length} receipt(s) recorded</span></div>
 {r.agents.length>0&&<><div className="commission-payers">{r.agents.map((a,i)=><div key={i}><span>Co-agent · {a.name}</span><b>{money(a.receivedAmount)} / {money(a.shareAmount)}</b></div>)}</div><div className="commission-card-actions"><button className="outline-button" onClick={()=>setPayment({record:r,kind:"payout"})} disabled={paid>=co}><Banknote size={13}/> Record co-agent payout</button><span>{r.agents.reduce((n,a)=>n+(a.payouts||[]).length,0)} payout(s) recorded · {money(Math.max(0,co-paid))} payable</span></div><details className="commission-history"><summary>Co-agent payout history</summary>{r.agents.flatMap(a=>(a.payouts||[]).map(x=>({...x,agentName:a.name}))).sort((a,b)=>b.paymentDate.localeCompare(a.paymentDate)).map(x=><div key={x.id}><span>{fmtDate(x.paymentDate)} · {x.agentName} · {x.paymentMethod}</span><b>{money(x.amount)}</b></div>)}</details></>}
 {r.receipts.length>0&&<details className="commission-history"><summary>Receipt history</summary>{r.receipts.map(x=><div key={x.id}><span>{fmtDate(x.paymentDate)} · {x.payerRole} · {x.paymentMethod}</span><b>{money(x.amount)}</b></div>)}</details>}</>:<p className="commission-unset">No commission terms entered yet. This deal is not included in the commission totals.</p>)}
 </article>;})}</section>
 <div className="module-footnote"><Handshake size={15}/> *Agency retained is agreed commission less co-agent shares. Payouts are recorded here only and do not create Finance expenses automatically.</div>
 {editing&&<CommissionForm deal={editing.deal} initial={editing.record||null} onClose={()=>setEditing(null)} onSave={onSave}/>}
 {payment&&<PaymentForm record={payment.record} kind={payment.kind} onClose={()=>setPayment(null)} onSave={payment.kind==="payout"?onPayout:onReceipt}/>}
 </>;
}
