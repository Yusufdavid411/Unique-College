import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import { notify } from "../../api/notifications.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";

const audiences = [
  ["STUDENTS", "All students"], ["STAFF", "All staff"], ["BOTH", "All students and staff"],
  ["DEPARTMENT_STAFF", "One department — staff"], ["DEPARTMENT_STUDENTS", "One department — students"], ["DEPARTMENT_BOTH", "One department — students and staff"],
  ["HODS", "All Heads of Department"], ["DEPARTMENT_EXAM_OFFICERS", "All departmental exam officers"], ["GENERAL_EXAM_OFFICERS", "General exam officers"],
  ["CUSTOM_ROLE", "Staff with a permission role"], ["INDIVIDUAL_STAFF", "One staff member"], ["INDIVIDUAL_STUDENT", "One student"]
];
const labels = Object.fromEntries(audiences);
const idAudiences = new Set(["DEPARTMENT_STAFF", "DEPARTMENT_STUDENTS", "DEPARTMENT_BOTH", "CUSTOM_ROLE", "INDIVIDUAL_STAFF", "INDIVIDUAL_STUDENT"]);
const broadAudiences = new Set(["STUDENTS", "STAFF", "BOTH"]);
const personAudiences = new Set(["INDIVIDUAL_STAFF", "INDIVIDUAL_STUDENT"]);
const empty = { title: "", body: "", isPublished: false, audience: "STUDENTS", targetId: "" };

export default function AdminAnnouncements() {
  const { user } = useAuth();
  const admin = user?.role === "ADMIN";
  const confirm = useConfirmation();
  const [result, setResult] = useState({ items: [], total: 0 });
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState({ items: [], searchRequired: false, truncated: false });
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionError, setOptionError] = useState("");
  const targeted = idAudiences.has(draft.audience);
  const selectedTargetLabel = options.items.find(item => item.id === draft.targetId)?.label
    || (editing?.targetId === draft.targetId ? editing.targetLabel : "");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    api.get("/announcements", { params: { page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setOptions({ items: [], searchRequired: false, truncated: false });
    setOptionError("");
    if (!admin || !targeted) { setOptionsLoading(false); return; }
    setOptionsLoading(true);
    api.get("/announcements/recipient-options", { params: { audience: draft.audience, search }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setOptions(data.data); })
      .catch(failure => { if (!controller.signal.aborted) setOptionError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setOptionsLoading(false); });
    return () => controller.abort();
  }, [admin, targeted, draft.audience, search]);

  function chooseAudience(audience) {
    setDraft(current => ({ ...current, audience, targetId: "" }));
    setSearchInput(""); setSearch(""); setOptionError("");
  }
  function clearDraft() {
    setDraft(empty); setEditing(null); setSearchInput(""); setSearch("");
  }
  function edit(item) {
    setEditing(item); setDraft({ title: item.title, body: item.body, isPublished: item.isPublished, audience: item.audience || "STUDENTS", targetId: item.targetId || "" });
    setSearchInput(""); setSearch("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (targeted && !draft.targetId) { setError("Choose the intended recipient or department."); return; }
    const destination = labels[draft.audience] + (selectedTargetLabel ? ": " + selectedTargetLabel : "");
    const changedAudience = editing && (draft.audience !== editing.audience || (draft.targetId || null) !== (editing.targetId || null));
    if (editing?.isPublished && draft.isPublished && changedAudience) {
      setError("Uncheck Publish and save before changing recipients. Then publish to the new audience.");
      return;
    }
    if (draft.isPublished && !editing?.isPublished && !await confirm({
      title: "Publish announcement?",
      message: "This notice will be visible to " + destination + ". " + (broadAudiences.has(draft.audience) ? "Only the selected portal audience can view it." : "The eligible recipients are determined now and do not change when staff roles or department assignments change later."),
      confirmLabel: "Publish"
    })) return;
    setBusy(true);
    try {
      const payload = { ...draft, audience: admin ? draft.audience : "STUDENTS", targetId: targeted ? draft.targetId : null };
      if (editing) await api.patch("/announcements/" + editing.id, { ...payload, version: editing.updatedAt });
      else await api.post("/announcements", payload);
      clearDraft(); setPage(1); setRevision(value => value + 1);
      notify({ title: "Announcement saved", message: draft.isPublished ? "The announcement is visible to the selected audience." : "Draft saved. No recipients can see it yet.", type: "info" });
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <div className="admin-page"><header className="admin-header"><span className="eyebrow">School communication</span><h1>Announcements</h1><p>{admin ? "Publish notices to students, staff, a department, specified responsibilities or an individual. Drafts remain private." : "Publish concise notices for admitted students. Drafts remain private."}</p></header>
    <ErrorToast message={error} /><div className="staff-accounts">
      <form className="form-panel" onSubmit={save}>
        <h2>{editing ? "Edit announcement" : "Create announcement"}</h2>
        {admin ? <label>Audience<select aria-label="Audience" value={draft.audience} disabled={busy} onChange={event => chooseAudience(event.target.value)}>{audiences.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : <p><strong>Audience:</strong> All students</p>}
        {admin && targeted && <div className="student-card">
          <label>{personAudiences.has(draft.audience) ? "Find recipient" : "Find department or role"}<input maxLength={100} value={searchInput} disabled={busy || optionsLoading} placeholder={personAudiences.has(draft.audience) ? "Search by name, email or student number" : "Optional name search"} onChange={event => setSearchInput(event.target.value)} /></label>
          <button className="button secondary" type="button" disabled={busy || optionsLoading} onClick={() => setSearch(searchInput.trim())}>Find recipients</button>
          <label>Selected recipient<select aria-label="Selected recipient" required value={draft.targetId} disabled={busy || optionsLoading} onChange={event => setDraft(current => ({ ...current, targetId: event.target.value }))}>
            <option value="">Choose recipient</option>
            {editing?.targetId === draft.targetId && draft.targetId && !options.items.some(item => item.id === draft.targetId) && <option value={draft.targetId}>{editing.targetLabel || "Previously selected recipient"}</option>}
            {options.items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
          {optionsLoading && <p role="status">Loading recipients…</p>}
          {options.searchRequired && <p>Enter at least two characters to find a specific person.</p>}
          {options.truncated && <p>Refine the search to find more recipients.</p>}
          {!optionsLoading && !options.items.length && !options.searchRequired && !optionError && <p>No matching active recipients found.</p>}
          {optionError && <p role="alert">{optionError}</p>}
        </div>}
        {admin && !broadAudiences.has(draft.audience) && <small>Specific recipients are captured at publication. Future staff assignments do not expand an earlier notice.</small>}
        {editing?.isPublished && <small>To change recipients of a published notice, unpublish and save first.</small>}
        <label>Title<input value={draft.title} required minLength={3} maxLength={160} disabled={busy} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} /></label>
        <label>Message<textarea value={draft.body} required minLength={5} maxLength={6000} rows={6} disabled={busy} onChange={event => setDraft(current => ({ ...current, body: event.target.value }))} /></label>
        <label className="check-field"><input type="checkbox" checked={draft.isPublished} disabled={busy} onChange={event => setDraft(current => ({ ...current, isPublished: event.target.checked }))} />Publish to selected audience</label>
        <div className="portal-form-actions"><button className="button" type="submit" disabled={busy || (targeted && optionsLoading)}>{busy ? "Saving…" : "Save announcement"}</button>{editing && <button type="button" className="button secondary" disabled={busy} onClick={clearDraft}>Cancel edit</button>}</div>
      </form>
      <section className="admin-list"><h2>Saved announcements</h2>{loading ? <p>Loading notices…</p> : result.items.map(item => <article className="admin-list-item" key={item.id}><div><strong>{item.title}</strong><span>{item.isPublished ? "Published" : "Draft"} · {labels[item.audience || "STUDENTS"]}{item.targetLabel ? " — " + item.targetLabel : ""}</span>{item.isPublished && !broadAudiences.has(item.audience) && <small>{item._count?.recipients ?? 0} selected recipients</small>}<p>{item.body.slice(0, 140)}{item.body.length > 140 ? "…" : ""}</p></div><button type="button" disabled={busy} onClick={() => edit(item)}>Edit</button></article>)}
        {!loading && !result.items.length && <p>No announcements yet.</p>}
        <nav className="portal-form-actions" aria-label="Saved announcement pages"><button type="button" disabled={loading || page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={loading || page * 25 >= result.total} onClick={() => setPage(value => value + 1)}>Next</button></nav>
      </section>
    </div></div>;
}
