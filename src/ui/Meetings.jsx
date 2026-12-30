import { useMemo, useState } from "react";
import { Plus, Search, SlidersHorizontal, CalendarDays, Pencil, Archive, Phone, MapPin, Clock3 } from "lucide-react";

const today=()=>new Date().toISOString().slice(0,10);
const blank=()=>({title:"",meetingType:"Client meeting",meetingDate:today(),meetingTime:"",status:"Scheduled",clientId:"",propertyId:"",dealId:"",location:"",notes:""});
const types=["Client meeting","Property visit","Call","Follow-up","Document signing","Other"];
const moneyDate=value=>value?new Date(value+"T00:00:00").toLocaleDateString("en-PK",{day:"numeric",month:"short",year:"numeric"}):"";
function MeetingForm({initial,clients,properties,deals,onClose,onSave}){
 const [form,setForm]=useState({...blank(),...(initial||{})}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const change=k=>e=>setForm(v=>({...v,[k]:e.target.value}));
 const submit=async e=>{e.preventDefault();setBusy(true);setError("");try{await onSave({...form,...(initial?.id?{id:initial.id}:{})});onClose();}catch(x){setError(x.message||"Could not save this meeting.");}finally{setBusy(false);}};
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="property-modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">MEETING & FOLLOW-UP</span><h2>{initial?.id?"Edit appointment":"Schedule an appointment"}</h2><p>Record client meetings, calls, property visits and follow-ups.</p></div><button className="icon-button" type="button" onClick={onClose}>×</button></div>
 <form className="property-form" onSubmit={submit}>
 <label className="field"><span>Title *</span><input autoFocus required maxLength={140} value={form.title} onChange={change("title")} placeholder="e.g. Follow up with buyer"/></label>
 <div className="field-row"><label className="field"><span>Type</span><select value={form.meetingType} onChange={change("meetingType")}>{types.map(x=><option key={x}>{x}</option>)}</select></label><label className="field"><span>Status</span><select value={form.status} onChange={change("status")}>{["Scheduled","Completed","Cancelled","Rescheduled"].map(x=><option key={x}>{x}</option>)}</select></label></div>
 <div className="field-row"><label className="field"><span>Date *</span><input type="date" required value={form.meetingDate} onChange={change("meetingDate")}/></label><label className="field"><span>Time</span><input type="time" value={form.meetingTime} onChange={change("meetingTime")}/></label></div>
 <label className="field"><span>Client</span><select value={form.clientId} onChange={change("clientId")}><option value="">No linked client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.fullName}</option>)}</select></label>
 <label className="field"><span>Property</span><select value={form.propertyId} onChange={change("propertyId")}><option value="">No linked property</option>{properties.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
 <label className="field"><span>Related deal</span><select value={form.dealId} onChange={change("dealId")}><option value="">No linked deal</option>{deals.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
 <label className="field"><span>Meeting location / call details</span><input maxLength={180} value={form.location} onChange={change("location")} placeholder="Office, property address or phone call"/></label>
 <label className="field"><span>Notes / next steps</span><textarea rows={3} maxLength={2000} value={form.notes} onChange={change("notes")} placeholder="Discussion points, documents to bring, next action..."/></label>
 {error&&<div className="form-error">{error}</div>}<div className="modal-actions"><button type="button" className="cancel-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy?"Saving...":"Save appointment"}</button></div>
 </form></section></div>;
}
export default function MeetingsPage({meetings,clients,properties,deals,onSave,onArchive}){
 const [query,setQuery]=useState(""),[filter,setFilter]=useState("Upcoming"),[editing,setEditing]=useState(null),[showForm,setShowForm]=useState(false);
 const clientMap=useMemo(()=>new Map(clients.map(x=>[x.id,x])),[clients]),propertyMap=useMemo(()=>new Map(properties.map(x=>[x.id,x])),[properties]),dealMap=useMemo(()=>new Map(deals.map(x=>[x.id,x])),[deals]);
 const visible=meetings.filter(m=>{
  const q=[m.title,m.meetingType,m.status,m.location,clientMap.get(m.clientId)?.fullName,propertyMap.get(m.propertyId)?.title].join(" ").toLowerCase().includes(query.toLowerCase());
  const dateOk=filter==="All"||(filter==="Upcoming"&&m.meetingDate>=today()&&m.status==="Scheduled")||(filter==="Past"&&(m.meetingDate<today()||m.status==="Completed"))||m.status===filter;
  return q&&dateOk;
 }).sort((a,b)=>(a.meetingDate+(a.meetingTime||"")).localeCompare(b.meetingDate+(b.meetingTime||"")));
 const openNew=()=>{setEditing(null);setShowForm(true);};
 const save=async data=>{await onSave(data);setShowForm(false);setEditing(null);};
 return <>
 <section className="welcome-row"><div><div className="eyebrow">SCHEDULE & FOLLOW-UP</div><h1>Meetings & follow-ups</h1><p>Keep appointments, calls, property visits and next actions in one place.</p></div><button className="primary-button" onClick={openNew}><Plus size={17}/> Schedule appointment</button></section>
 <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search meetings, clients or locations..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e=>setFilter(e.target.value)}><option>Upcoming</option><option>Past</option><option>All</option><option>Scheduled</option><option>Completed</option><option>Cancelled</option><option>Rescheduled</option></select></div><span className="result-count">{visible.length} appointments</span></section>
 {visible.length?<section className="property-grid">{visible.map(m=><article className="property-card" key={m.id}><div className="property-card-top"><div className="property-type-icon"><CalendarDays size={20}/></div><span className={"status-pill "+(m.status==="Completed"?"deal-status-completed":m.status==="Cancelled"?"deal-status-cancelled":"")}>{m.status}</span></div><div className="property-kind">{m.meetingType}</div><h2>{m.title}</h2><div className="client-contact"><CalendarDays size={14}/><span>{moneyDate(m.meetingDate)}</span></div>{m.meetingTime&&<div className="client-contact"><Clock3 size={14}/><span>{m.meetingTime}</span></div>}{clientMap.get(m.clientId)&&<div className="client-contact"><Phone size={14}/><span>{clientMap.get(m.clientId).fullName}</span></div>}{propertyMap.get(m.propertyId)&&<div className="client-contact"><MapPin size={14}/><span>{propertyMap.get(m.propertyId).title}</span></div>}{dealMap.get(m.dealId)&&<div className="client-meta"><b>Related deal</b><span>{dealMap.get(m.dealId).title}</span></div>}{m.location&&<div className="client-meta"><b>Location</b><span>{m.location}</span></div>}{m.notes&&<p className="property-description">{m.notes}</p>}<div className="property-card-actions"><button onClick={()=>{setEditing(m);setShowForm(true);}}><Pencil size={14}/> Edit</button><button onClick={()=>onArchive(m)}><Archive size={14}/> Archive</button></div></article>)}</section>:<section className="properties-empty"><div className="empty-illustration"><CalendarDays size={27}/></div><h2>{meetings.length?"No matching appointments":"Your schedule starts here"}</h2><p>{meetings.length?"Try another filter or search term.":"Schedule a client meeting, property visit, call or follow-up."}</p><button className="outline-button" onClick={openNew}><Plus size={16}/> Schedule first appointment</button></section>}
 <div className="module-footnote"><CalendarDays size={15}/> Appointments are stored locally. This module records dates and follow-ups; it does not send automatic reminders yet.</div>
 {showForm&&<MeetingForm initial={editing} clients={clients} properties={properties} deals={deals} onClose={()=>{setShowForm(false);setEditing(null);}} onSave={save}/>}
 </>;
}
