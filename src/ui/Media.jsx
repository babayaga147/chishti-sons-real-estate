import { useMemo, useState } from "react";
import { Images, Video, FileText, FolderOpen, Trash2, Search, SlidersHorizontal, ShieldCheck, Link2, Plus } from "lucide-react";

const sizeLabel = bytes => {
  const n = Number(bytes || 0);
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
  return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
};
const dateLabel = value => value ? new Date(value).toLocaleDateString("en-PK",{day:"numeric",month:"short",year:"numeric"}) : "";

export default function MediaPage({assets,clients,properties,deals,onAdd,onOpen,onDelete}) {
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("All");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const clientMap=useMemo(()=>new Map(clients.map(x=>[x.id,x])),[clients]);
  const propertyMap=useMemo(()=>new Map(properties.map(x=>[x.id,x])),[properties]);
  const dealMap=useMemo(()=>new Map(deals.map(x=>[x.id,x])),[deals]);
  const visible=assets.filter(item=>{
    const linked=[propertyMap.get(item.propertyId)?.title,clientMap.get(item.clientId)?.fullName,dealMap.get(item.dealId)?.title].filter(Boolean).join(" ");
    const matches=[item.fileName,item.category,item.description,linked].join(" ").toLowerCase().includes(query.toLowerCase());
    return matches&&(filter==="All"||item.category===filter);
  });
  const add=async()=>{
    setBusy(true);setError("");
    try { await onAdd(); }
    catch(e){setError(e.message||"Files could not be added.");}
    finally{setBusy(false);}
  };
  const remove=async item=>{
    if(!window.confirm("Permanently remove "+item.fileName+" from this app? The managed copy will be deleted. Your original source file will remain untouched.")) return;
    try{await onDelete(item.id);}catch(e){setError(e.message||"File could not be removed.");}
  };
  const iconFor=item=>item.category==="Photo"?Images:item.category==="Video"?Video:FileText;
  return <>
    <section className="welcome-row"><div><div className="eyebrow">PROPERTY FILE LIBRARY</div><h1>Documents & media</h1><p>Keep property photos, walkthrough videos and business documents together.</p></div><button className="primary-button" onClick={add} disabled={busy}><Plus size={17}/>{busy?"Selecting files...":"Add files"}</button></section>
    <div className="media-storage-note"><ShieldCheck size={17}/><span><b>Stored locally on this Windows device.</b> When you add a file, the app makes its own managed copy. Your original file is not moved or changed.</span></div>
    <section className="property-toolbar"><div className="property-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search file names, descriptions or linked records..."/></div><div className="filter-control"><SlidersHorizontal size={16}/><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Photo</option><option>Video</option><option>Document</option><option>Other</option></select></div><span className="result-count">{visible.length} files · {sizeLabel(assets.reduce((n,x)=>n+Number(x.fileSize||0),0))}</span></section>
    {error&&<div className="page-error">{error}<button onClick={()=>setError("")}>Dismiss</button></div>}
    {visible.length?<section className="media-grid">{visible.map(item=>{const Icon=iconFor(item);const linked=[propertyMap.get(item.propertyId)?.title,clientMap.get(item.clientId)?.fullName,dealMap.get(item.dealId)?.title].filter(Boolean);return <article className="media-card" key={item.id}>
      <div className={"media-icon "+item.category.toLowerCase()}><Icon size={23}/></div>
      <div className="media-card-main"><div className="media-title">{item.fileName}</div><div className="media-meta">{item.category} · {sizeLabel(item.fileSize)} · {dateLabel(item.createdAt)}</div>{item.description&&<p>{item.description}</p>}{linked.length>0&&<div className="media-linked"><Link2 size={13}/>{linked.join(" · ")}</div>}</div>
      <div className="media-actions"><button onClick={()=>onOpen(item.id)} title="Open file"><FolderOpen size={15}/> Open</button><button className="media-delete" onClick={()=>remove(item)} title="Remove file"><Trash2 size={15}/></button></div>
    </article>})}</section>:<section className="properties-empty"><div className="empty-illustration"><Images size={27}/></div><h2>{assets.length?"No matching files":"Your file library is empty"}</h2><p>{assets.length?"Try another search or category.":"Add property photos, videos, PDFs or office documents. The app will copy them into its private local media folder."}</p>{!assets.length&&<button className="outline-button" onClick={add} disabled={busy}><Plus size={16}/> Add your first files</button>}</section>}
    <div className="module-footnote"><ShieldCheck size={15}/> Files are copied into the app's local media folder. Removing a file here does not delete the original you selected.</div>
  </>;
}
