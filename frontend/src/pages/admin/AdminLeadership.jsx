import { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage, MAX_UPLOAD_BYTES } from "../../api/client.js";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import AdminNotice from "../../components/AdminNotice.jsx";
import CmsImage from "../../components/CmsImage.jsx";
import LoadingButton from "../../components/LoadingButton.jsx";
import { assetPaths } from "../../data/siteData.js";
import "../../styles/leadership-admin.css";

const groups = ["Executive Leadership", "Board Members", "Management Staff", "Departmental HODs"];
const labels = { "Board Members": "Governing Board", "Departmental HODs": "Heads of Departments (HODs)" };
const empty = () => ({ group: groups[0], name: "", role: "", summary: "", achievements: "", sortOrder: 0, isPublished: false, appointmentId: "", showWelcome: false, welcomeTitle: "", welcomeLabel: "", welcomeParagraphs: "", welcomePoints: "" });
const toForm = (profile) => ({
  group: profile.group, name: profile.name, role: profile.role, summary: profile.summary,
  achievements: profile.achievements.join("\n"), sortOrder: profile.sortOrder, isPublished: profile.isPublished && isCurrent(profile),
  appointmentId: profile.appointmentId || "", showWelcome: profile.showWelcome,
  welcomeTitle: profile.welcomeTitle || "", welcomeLabel: profile.welcomeLabel || "",
  welcomeParagraphs: profile.welcomeParagraphs.join("\n"), welcomePoints: profile.welcomePoints.join("\n")
});
function isCurrent(profile) {
  return !profile.appointmentId || (profile.appointment?.isActive && profile.appointment.staff?.isActive && profile.appointment.staff.role === "STAFF" && profile.appointment.department?.isActive);
}

export default function AdminLeadership() {
  const [profiles, setProfiles] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ type: "", message: "" });
  const confirm = useConfirmation();
  const editorRef = useRef(null);
  const showEditor = () => { if (window.matchMedia("(max-width: 1000px)").matches) window.requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: "start", behavior: "smooth" })); };
  async function load() {
    setLoading(true);
    try {
      const response = await api.get("/leadership");
      setProfiles(response.data.data.profiles);
      setAppointments(response.data.data.appointments);
    } catch (error) {
      setNotice({ type: "error", message: apiErrorMessage(error, "Leadership directory could not be loaded.") });
    } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  const change = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  function startEdit(profile) { setEditing(profile); setPhoto(null); setForm(toForm(profile)); setNotice({ type: "", message: "" }); showEditor(); }
  function reset() { setEditing(null); setPhoto(null); setForm(empty()); }
  async function submit(event) {
    event.preventDefault();
    if (busy || loading) return;
    if (photo?.size > MAX_UPLOAD_BYTES) { setNotice({ type: "error", message: "Choose a portrait under 4 MB." }); return; }
    if (editing?.legacyUnlinked && form.appointmentId && !await confirm({
      title: "Link this public profile to the selected HOD?",
      message: "Confirm that the name, photo, biography and highlights belong to this actual staff member. If the person has changed, create a fresh profile instead and unpublish this record.",
      confirmLabel: "Confirm profile identity"
    })) return;
    setBusy(true); setNotice({ type: "", message: "" });
    try {
      const body = new FormData();
      Object.entries(form).forEach(([key, value]) => body.append(key, String(value)));
      if (photo) body.append("image", photo);
      await (editing ? api.put(`/leadership/${editing.id}`, body) : api.post("/leadership", body));
      reset();
      setNotice({ type: "success", message: "Leadership profile saved." });
      await load();
    } catch (error) { setNotice({ type: "error", message: apiErrorMessage(error, "Leadership profile could not be saved.") }); }
    finally { setBusy(false); }
  }
  async function unpublish(profile) {
    if (busy || !await confirm({ title: "Unpublish leadership profile?", message: "The profile will be hidden from the public directory. Staff logins and historical records are not affected.", confirmLabel: "Unpublish", danger: true })) return;
    setBusy(true); setNotice({ type: "", message: "" });
    try { await api.delete(`/leadership/${profile.id}`); if (editing?.id === profile.id) reset(); setNotice({ type: "success", message: "Leadership profile unpublished." }); await load(); }
    catch (error) { setNotice({ type: "error", message: apiErrorMessage(error) }); }
    finally { setBusy(false); }
  }
  const available = appointments.filter((appointment) => !profiles.some((profile) => profile.appointmentId === appointment.id && profile.id !== editing?.id));
  const locked = !!editing?.appointmentId;
  const fields = [
    ["name", "Public display name", 180],
    ["role", "Public role/title", 200]
  ];
  return <div className="admin-page admin-two-col leadership-admin">
    <section>
      <header className="admin-header"><span className="eyebrow">Website content</span><h1>Leadership</h1><p>Manage public names, positions, portraits, biographies and welcome messages. These profiles do not grant staff permissions.</p></header>
      <AdminNotice type={notice.type}>{notice.message}</AdminNotice>
      <button type="button" className="button primary" disabled={busy || loading} onClick={() => { reset(); showEditor(); }}>Add new profile</button>
      <label>Category <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All categories</option>{groups.map((group) => <option key={group} value={group}>{labels[group] || group}</option>)}</select></label>
      <div className="admin-gallery-list">
        {loading && <p role="status">Loading leadership directory…</p>}
        {!loading && profiles.filter((profile) => !filter || profile.group === filter).map((profile) => <article key={profile.id}>
          <CmsImage path={profile.imagePath} isPublished={profile.imagePath?.startsWith("/school-assets/") || (profile.isPublished && isCurrent(profile))} fallback={assetPaths.logo} alt={profile.name} />
          <div><strong>{profile.name}</strong><span>{labels[profile.group] || profile.group} · {profile.role}</span>
            <span>{profile.isPublished && isCurrent(profile) ? "Published" : "Unpublished"}{profile.showWelcome ? " · Website welcome" : ""}</span>
            {profile.legacyUnlinked && <span>Existing public profile, not yet linked to an HOD appointment.</span>}
            {profile.appointmentId && <span>{isCurrent(profile) ? "Linked current HOD" : "Former/inactive appointment"}</span>}
          </div>
          <button type="button" disabled={busy} onClick={() => startEdit(profile)}>Edit</button>
          {profile.isPublished && <button className="list-button" type="button" disabled={busy} onClick={() => unpublish(profile)}>Unpublish</button>}
        </article>)}
      </div>
      {!loading && !profiles.filter((profile) => !filter || profile.group === filter).length && <p>No profiles in this category.</p>}
      <button type="button" className="button secondary" onClick={() => { reset(); load(); }} disabled={busy || loading}>Refresh directory</button>
    </section>
    <form ref={editorRef} key={editing?.id || "new"} className="form-panel leadership-editor" onSubmit={submit}>
      <h2>{editing ? "Edit leadership profile" : "Add leadership profile"}</h2>
      <fieldset className="student-field-grid" disabled={busy || loading}>
        <label>Leadership category<select disabled={locked} value={form.group} onChange={(event) => setForm({ ...form, group: event.target.value, appointmentId: "", showWelcome: false })}>{groups.map((group) => <option key={group} value={group}>{labels[group] || group}</option>)}</select></label>
        {form.group === "Departmental HODs" && <label>Current HOD appointment<select required={!editing?.legacyUnlinked} disabled={locked} value={form.appointmentId} onChange={(event) => {
          const selected = available.find((appointment) => appointment.id === event.target.value);
          setForm((previous) => ({ ...previous, appointmentId: event.target.value, ...(!editing && selected ? { name: selected.staff.name, role: `HOD, ${selected.department.name}` } : {}) }));
        }}><option value="">{editing?.legacyUnlinked ? "Not linked (existing public profile)" : "Select assigned HOD"}</option>
          {available.map((appointment) => <option key={appointment.id} value={appointment.id}>{appointment.department.name} · {appointment.staff.name}</option>)}
          {locked && !available.some((appointment) => appointment.id === form.appointmentId) && <option value={form.appointmentId}>{editing.appointment?.department?.name || "Department"} · {editing.appointment?.staff?.name || "Former HOD"}</option>}
        </select></label>}
        {form.group === "Departmental HODs" && <p>Assign or transfer HOD responsibilities in Academic setup. Changes to a linked appointment hide the previous person's profile. Publish a new biography and portrait for the successor; do not reuse a prior person's details.</p>}
        {fields.map(([key, label, max]) => <label key={key}>{label}<input required minLength={2} maxLength={max} value={form[key]} disabled={key === "role" && !!form.appointmentId} onChange={(event) => change(key, event.target.value)} /></label>)}
        <label>Display order<input type="number" min="0" max="10000" step="1" required value={form.sortOrder} onChange={(event) => change("sortOrder", event.target.value)} /></label>
      </fieldset>
      <label>Full profile writeup<textarea rows="8" maxLength={10000} value={form.summary} onChange={(event) => change("summary", event.target.value)} /></label>
      <label>Profile highlights (one per line)<textarea rows="6" value={form.achievements} onChange={(event) => change("achievements", event.target.value)} /></label>
      {editing?.imagePath && <CmsImage path={editing.imagePath} isPublished={editing.imagePath.startsWith("/school-assets/") || (editing.isPublished && isCurrent(editing))} fallback={assetPaths.logo} alt="Current portrait" style={{ maxWidth: 140, maxHeight: 160, objectFit: "contain" }} />}
      <label className="file-field">{editing?.imagePath ? "Replace profile portrait" : "Profile portrait"} (JPG, PNG, WEBP, up to 4 MB)<input accept="image/jpeg,image/png,image/webp" type="file" onChange={(event) => setPhoto(event.target.files?.[0] || null)} /></label>
      {form.group === "Executive Leadership" && <>
        <label className="check-field"><input type="checkbox" checked={form.showWelcome} onChange={(event) => change("showWelcome", event.target.checked)} /> Display welcome message on Home and About pages</label>
        {form.showWelcome && <>
          <label>Welcome label<input required maxLength={100} value={form.welcomeLabel} onChange={(event) => change("welcomeLabel", event.target.value)} /></label>
          <label>Welcome title<input required maxLength={250} value={form.welcomeTitle} onChange={(event) => change("welcomeTitle", event.target.value)} /></label>
          <label>Welcome paragraphs (one per line)<textarea required rows="8" value={form.welcomeParagraphs} onChange={(event) => change("welcomeParagraphs", event.target.value)} /></label>
          <label>Welcome points (one per line)<textarea rows="4" value={form.welcomePoints} onChange={(event) => change("welcomePoints", event.target.value)} /></label>
        </>}
      </>}
      <label className="check-field"><input type="checkbox" checked={form.isPublished} disabled={locked && !isCurrent(editing)} onChange={(event) => change("isPublished", event.target.checked)} /> Publish approved public profile</label>
      {locked && !isCurrent(editing) && <p>This appointment is no longer active. The public profile is hidden automatically.</p>}
      <LoadingButton loading={busy} disabled={loading} type="submit" loadingText="Saving profile…">Save profile</LoadingButton>
      {editing && <button className="button secondary" disabled={busy} type="button" onClick={reset}>Cancel edit / add new profile</button>}
    </form>
  </div>;
}
