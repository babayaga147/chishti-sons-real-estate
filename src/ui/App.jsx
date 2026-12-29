import { useEffect, useState } from "react";
import {
  LayoutDashboard, Building2, Users, Handshake, Wallet,
  CalendarDays, Images, RefreshCw, Settings, Search,
  Bell, Plus, ArrowUpRight, MapPin, Clock3, ShieldCheck
} from "lucide-react";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Properties", icon: Building2 },
  { label: "Clients", icon: Users },
  { label: "Deals", icon: Handshake },
  { label: "Finance", icon: Wallet },
  { label: "Meetings", icon: CalendarDays },
  { label: "Documents & Media", icon: Images }
];

const emptySummary = { contacts: 0, properties: 0, deals: 0, meetings: 0, ledgerEntries: 0 };

export default function App() {
  const [active, setActive] = useState("Overview");
  const [summary, setSummary] = useState(emptySummary);
  const [status, setStatus] = useState({ database: "checking", dataMode: "local" });

  useEffect(() => {
    if (!window.chishti) {
      setStatus({ database: "preview", dataMode: "preview" });
      return;
    }
    window.chishti.getStatus().then(setStatus).catch(() => setStatus({ database: "unavailable", dataMode: "local" }));
    window.chishti.getDashboardSummary().then(setSummary).catch(() => {});
  }, []);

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
        <button className="nav-item" onClick={() => setActive("Settings")}><Settings size={18}/><span>Settings</span></button>
        <div className="local-card"><div className="local-icon"><ShieldCheck size={17}/></div><div><b>Local-first storage</b><small>Your data stays on this device</small></div><span className="status-dot"/></div>
        <div className="profile"><div className="avatar">CS</div><div><b>Chishti & Sons</b><small>Workspace owner</small></div></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumb">Workspace <span>/</span> <b>{active}</b></div>
        <div className="top-actions"><div className="search-box"><Search size={16}/><span>Search records</span><kbd>⌘ K</kbd></div><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="top-avatar">CS</div></div>
      </header>

      <div className="content">
        <section className="welcome-row">
          <div><div className="eyebrow">YOUR BUSINESS, IN ONE PLACE</div><h1>{active === "Overview" ? "Good to see you." : active}</h1><p>Manage your properties, clients and business with clarity.</p></div>
          <button className="primary-button" onClick={() => setActive("Properties")}><Plus size={17}/> Add a property</button>
        </section>

        <section className="stats-grid">{stats.map(({label,value,icon:Icon,note}) =>
          <article className="stat-card" key={label}><div className="stat-top"><span>{label}</span><div className="stat-icon"><Icon size={18}/></div></div><div className="stat-value">{value.toLocaleString()}</div><div className="stat-note">{note}</div></article>
        )}</section>

        <section className="dashboard-grid">
          <article className="panel portfolio-panel">
            <div className="panel-heading"><div><h2>Property portfolio</h2><p>A snapshot of your property records</p></div><button className="text-button" onClick={() => setActive("Properties")}>View properties <ArrowUpRight size={15}/></button></div>
            <div className="empty-state"><div className="empty-illustration"><Building2 size={27}/></div><h3>Your portfolio starts here</h3><p>Once properties are added, your portfolio summary will appear here.</p><button className="outline-button" onClick={() => setActive("Properties")}><Plus size={16}/> Add first property</button></div>
          </article>
          <article className="panel activity-panel">
            <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest changes across your workspace</p></div><button className="icon-button subtle" aria-label="Refresh"><RefreshCw size={16}/></button></div>
            <div className="activity-empty"><div className="activity-line"><span className="activity-bullet"/></div><div><b>All quiet for now</b><p>Your recent updates will show up here.</p></div></div>
            <div className="quick-info"><div><MapPin size={16}/><span>Local workspace</span></div><div><Clock3 size={16}/><span>Offline-ready foundation</span></div></div>
          </article>
        </section>

        <footer className="footer"><span>CHISHTI & SONS REAL ESTATE</span><span className="footer-status"><i/> {status.database === "connected" ? "Database connected" : status.database === "preview" ? "UI preview mode" : "Database " + status.database} · Local mode</span></footer>
      </div>
    </main>
  </div>;
}
