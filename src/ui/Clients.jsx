import { useEffect, useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, Users, UserRound, Phone, Mail, Pencil, Archive, X, ShieldCheck } from "lucide-react";

const blank = { fullName:"", phone:"", email:"", clientType:"Buyer", interestedIn:"", location:"", notes:"" };

function ClientForm({ initial, onClose, onSave, saving, error }) {
  const [form,setForm]=useState(initial||blank);
  const change=key=>event=>setForm(current=>({...current,[key]:event.target.value}));
  return <div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="property-modal" role="dialog" aria-modal="true" aria-labelledby="client-title">
      <div className="modal-heading"><div><span className="eyebrow">CLIENT RECORD</span><h2 id="client-title">{initial?.id?"Edit client":"Add a client"}</h2><p>Contact details and property requirements.</p></div><button className="icon-button" type="button" onClick={onClose}><X size={18}/></button></div>
      <form className="property-form" onSubmit={event=>{event.preventDefault();onSave(form);}}>
        <label className="field full"><span>Full name *</span><input autoFocus required maxLength={120} value={form.fullName} onChange={change("fullName")} placeholder="Client's full name"/></label>
        <div className="field-row"><label className="field"><span>Phone number</span><input maxLength={40} value={form.phone} onChange={change("phone")} placeholder="03xx xxxxxxx"/></label><label className="field"><span>Email address</span><input type="email" maxLength={160} value={form.email} onChange={change("email")} placeholder="name@example.com"/></label></div>
        <div className="field-row"><label className="field"><span>Client type *</span><select value={form.clientType} onChange={change("clientType")}><option>Buyer</option><option>Seller</option><option>Tenant</option><option>Landlord</option><option>Other</option></select></label><label className="field"><span>Interested property</span><input maxLength={120} value={form.interestedIn} onChange={change("interestedIn")} placeholder="e.g. 5 Marla house"/></label></div>
        <label className="field full"><span>Preferred location</span><input maxLength={180} value={form.location} onChange={change("location")} placeholder="Area, society or city"/></label>
        <label className="field full"><span>Notes</span><textarea rows={3} maxLength={2000} value={form.notes} onChange={change("notes")} placeholder="Requirements or follow-up notes..."/></label>
        {error&&<div className="form-error">{error}</div>}
        <div className="modal-actions"><button className="cancel-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={saving}>{saving?"Saving...":"Save client"}</button></div>
      </form>
    </section>
  </div>;
}

export default function ClientsPage() {
  const [clients,setClients]=useState([]);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("All");
  const [showForm,setShowForm]=useState(false);
  const [editing,setEditing]=useState(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [pageError,setPageError]=useState("");
  const refresh=async()=>{if(!window.chishti)throw new Error("Open the Windows desktop app to use the client directory.");setClients(await window.chishti.listClients());};
  useEffect(()=>{refresh().catch(e=>setPageError(e.message));},[]);
  const visible=useMemo(()=>clients.filter(client=>{
    const haystack=[client.fullName,client.phone,client.email,client.clientType,client.interestedIn,client.location].join(" ").toLowerCase();
    return haystack.includes(query.toLowerCase())&&(filter==="All"||client.clientType===filter);
  }),[clients,query,filter]);
  const openNew=()=>{setEditing(null);setError("");setShowForm(true);};
  const save=async form=>{setSaving(true);setError("");try{await window.chishti.saveClient({...form,...(editing?.id?{id:editing.id}:{})});setShowForm(false);setEditing(null);await refresh();}catch(e){setError(e.message||"Could not save client.");}finally{setSaving(false);}};
  const archive=async client=>{if(!window.confirm("Archive this client? It will be hidden from the active directory."))return;try{await window.chishti.archiveClient(client.id);await refresh();}catch(e){setPageError(e.message||"Could not archive client.");}};
  return <>
    <section className="welcome-row"><div><div className="eyebrow">CLIENT MANAGEMENT</div><h1>Your clients</h1><p>Manage buyers, sellers, tenants and landlords.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Add a client</button></section>
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, phone, email or requirement..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Buyer</option><option>Seller</option><option>Tenant</option><option>Landlord</option><option>Other</option></select></div><span className="result-count">{visible.length} clients</span></section>
    {pageError&&<div className="page-error">{pageError}<button onClick={()=>setPageError("")}>Dismiss</button></div>}
    {visible.length?<section className="property-grid">{visible.map(client=><article className="property-card" key={client.id}>
      <div className="property-card-top"><div className="property-type-icon"><UserRound size={20}/></div><span className="status-pill">{client.clientType}</span></div><h2>{client.fullName}</h2>
      {client.phone&&<div className="client-contact"><Phone size={14}/><span>{client.phone}</span></div>}{client.email&&<div className="client-contact"><Mail size={14}/><span>{client.email}</span></div>}
      {client.interestedIn&&<div className="client-meta"><b>Interested in</b><span>{client.interestedIn}</span></div>}{client.location&&<div className="client-meta"><b>Preferred location</b><span>{client.location}</span></div>}
      {client.notes&&<p className="property-description">{client.notes}</p>}<div className="property-card-actions"><button onClick={()=>{setEditing(client);setError("");setShowForm(true);}}><Pencil size={14}/> Edit</button><button onClick={()=>archive(client)}><Archive size={14}/> Archive</button></div>
    </article>)}</section>:<section className="properties-empty"><div className="empty-illustration"><Users size={27}/></div><h2>{clients.length?"No matching clients":"Your client directory starts here"}</h2><p>{clients.length?"Try another search or client type.":"Add your first client to begin building your contact directory."}</p><button className="outline-button" onClick={openNew}><Plus size={16}/> Add a client</button></section>}
    <div className="module-footnote"><ShieldCheck size={15}/> Client records are saved locally on this Windows device.</div>
    {showForm&&<ClientForm initial={editing} onClose={()=>{setShowForm(false);setEditing(null);}} onSave={save} saving={saving} error={error}/>}
  </>;
}
