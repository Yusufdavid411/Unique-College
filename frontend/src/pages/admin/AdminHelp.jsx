import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, CircleHelp, Search, X } from "lucide-react";
import { portalPath } from "../../api/portalLinks.js";
import { adminHelp, filterAdminHelp } from "../../data/adminHelp.js";
import "../../styles/admin-help.css";

export default function AdminHelp() {
  const [query, setQuery] = useState("");
  const groups = filterAdminHelp(query);
  const total = adminHelp.reduce((count, group) => count + group.guides.length, 0);
  const visible = groups.reduce((count, group) => count + group.guides.length, 0);
  return <div className="admin-page admin-help">
    <header className="admin-header admin-help-header">
      <span className="eyebrow">Administration support</span>
      <h1><CircleHelp size={28} aria-hidden="true" /> Help / How to</h1>
      <p>Find your way around the school dashboard. Search for a task, expand its short instructions, and open the right workspace.</p>
    </header>
    <section className="form-panel admin-help-search">
      <form role="search" aria-label="Search admin help" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="admin-help-search">Search help guides</label>
        <div className="admin-help-input">
          <Search size={20} aria-hidden="true" />
          <input id="admin-help-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try HOD, student promotion or timetable" maxLength={200} autoComplete="off" />
          {query && <button type="button" onClick={() => { setQuery(""); document.getElementById("admin-help-search")?.focus(); }} aria-label="Clear search"><X size={20} aria-hidden="true" /></button>}
        </div>
      </form>
      <p role="status" aria-live="polite">{query.trim() ? `${visible} matching guide${visible === 1 ? "" : "s"} out of ${total}` : `${total} guides in ${adminHelp.length} topics`}</p>
    </section>
    {!visible && <section className="empty-state admin-help-empty"><CircleHelp size={24} aria-hidden="true" /><h2>No matching guides</h2><p>Try a shorter term such as “staff”, “results” or “gallery”, or clear the search to browse all guides.</p><button className="button secondary" type="button" onClick={() => { setQuery(""); document.getElementById("admin-help-search")?.focus(); }}>Clear search</button></section>}
    {groups.map(({ category, guides }) => <section className="admin-help-group" aria-label={category} key={category}>
      <h2>{category}</h2>
      <div className="admin-help-guides">
        {guides.map((guide) => <details className="admin-help-guide" key={`${guide.id}:${visible === 1 ? "matched" : "list"}`} open={visible === 1 ? true : undefined}>
          <summary><div><strong>{guide.title}</strong><span>{guide.summary}</span></div><ChevronDown size={20} aria-hidden="true" /></summary>
          <div className="admin-help-guide-body">
            <ol>{guide.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
            <div className="admin-help-links">{guide.links.map((link) => <Link className="button secondary" key={link.path} to={portalPath(link.path)}>{link.label}<ArrowRight size={16} aria-hidden="true" /></Link>)}</div>
          </div>
        </details>)}
      </div>
    </section>)}
  </div>;
}
