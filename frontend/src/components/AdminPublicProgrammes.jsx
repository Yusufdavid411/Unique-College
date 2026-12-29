import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import AdminNotice from "./AdminNotice.jsx";
import LoadingButton from "./LoadingButton.jsx";

const blank = { title: "", duration: "", summary: "", requirements: "", isPublished: false };

export default function AdminPublicProgrammes() {
  const [catalogue, setCatalogue] = useState(null);
  const [draft, setDraft] = useState(blank);
  const [editing, setEditing] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: "", message: "" });
  async function load(signal) {
    setLoading(true);
    try {
      const { data } = await api.get("/settings/public-programmes", { signal });
      if (!signal?.aborted) setCatalogue(data.data);
    } catch (error) {
      if (!signal?.aborted) setNotice({ type: "error", message: apiErrorMessage(error) });
    } finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, []);
  function change(key, value) { setDraft((current) => ({ ...current, [key]: value })); }
  function edit(record) {
    const { id, ...fields } = record;
    setEditing(id); setDraft(fields);
  }
  function clear() { setEditing(""); setDraft(blank); }
  async function submit(event) {
    event.preventDefault();
    if (!catalogue || saving) return;
    setSaving(true);
    setNotice({ type: "", message: "" });
    try {
      const path = "/settings/public-programmes" + (editing ? "/" + editing : "");
      const { data } = await api[editing ? "put" : "post"](path, { ...draft, revision: catalogue.revision });
      setCatalogue(data.data);
      setNotice({ type: "success", message: draft.isPublished ? "Course information published to the Courses page." : "Course information saved as a private draft." });
      clear();
    } catch (error) {
      setNotice({ type: "error", message: apiErrorMessage(error) });
    } finally { setSaving(false); }
  }
  return <details className="settings-panel">
    <summary>Website course descriptions (optional)</summary>
    <section className="form-panel">
      <h2>Website course information</h2>
      <p>Edit the information applicants see for the school’s offered courses, including duration and entry requirements. This is separate from individual subjects taught in class; editing website text does not change enrolled students.</p>
      <AdminNotice type={notice.type}>{notice.message}</AdminNotice>
      {loading && <p role="status">Loading website courses…</p>}
      <button type="button" className="button secondary" disabled={loading || saving} onClick={() => { clear(); load(); }}>Reload catalogue</button>
      {catalogue && <>
        <div className="admin-list">{catalogue.items.map((record) => <article className="admin-list-item" key={record.id}>
          <div><strong>{record.title}</strong><span>{record.duration} · {record.isPublished ? "Published" : "Draft"}</span></div>
          <button type="button" disabled={saving} onClick={() => edit(record)}>Edit</button>
        </article>)}</div>
        <form className="form-panel" onSubmit={submit}>
          <h3>{editing ? "Edit website course" : "Add website course"}</h3>
          <fieldset disabled={saving || loading} className="student-field-grid">
            <label>Course title<input required minLength={2} maxLength={200} value={draft.title} onChange={(event) => change("title", event.target.value)} /></label>
            <label>Duration<input required maxLength={150} value={draft.duration} onChange={(event) => change("duration", event.target.value)} /></label>
            <label>Overview<textarea required minLength={5} maxLength={4000} rows={4} value={draft.summary} onChange={(event) => change("summary", event.target.value)} /></label>
            <label>Approved admission requirements<textarea required minLength={5} maxLength={6000} rows={4} value={draft.requirements} onChange={(event) => change("requirements", event.target.value)} /></label>
            <label className="permission-option"><input type="checkbox" checked={draft.isPublished} onChange={(event) => change("isPublished", event.target.checked)} />Publish on website and application form</label>
          </fieldset>
          <LoadingButton type="submit" disabled={saving || loading} loading={saving} loadingText="Saving…">Save website course</LoadingButton>
          {editing && <button type="button" disabled={saving} onClick={clear}>Cancel edit</button>}
        </form>
      </>}
    </section>
  </details>;
}
