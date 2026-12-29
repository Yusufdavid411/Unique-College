import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../api/client.js";
import { portalPath } from "../api/portalLinks.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";

const blankNotice = () => ({ title: "", body: "", timetableFrom: "", timetableThrough: "" });
const dateLabel = value => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value));

export default function DepartmentStaffWorkspace({ embedded = false }) {
  const { user } = useAuth();
  const admin = user.role === "ADMIN";
  const confirm = useConfirmation();
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState("");
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [staffOptions, setStaffOptions] = useState({ staff: [], truncated: false });
  const [staffId, setStaffId] = useState("");
  const [position, setPosition] = useState("");
  const [editing, setEditing] = useState(null);
  const [dutyStaffId, setDutyStaffId] = useState("");
  const [dutyTitle, setDutyTitle] = useState("");
  const [editingDuty, setEditingDuty] = useState(null);
  const [officerId, setOfficerId] = useState("");
  const [draft, setDraft] = useState(blankNotice);
  const [shareTimetable, setShareTimetable] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/department-staff/options", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) {
        const rows = data.data.departments;
        setDepartments(rows);
        setDepartmentId(current => rows.some(d => d.id === current) ? current : rows[0]?.id || "");
      } }).catch(failure => { if (!controller.signal.aborted) { setDepartments([]); setDepartmentId(""); setError(apiErrorMessage(failure)); } });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController(); setStaffOptions({ staff: [], truncated: false });
    api.get("/department-staff/staff-options", { params: { search: searchQuery }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { setStaffOptions(data.data); setStaffId(current => data.data.staff.some(s => s.id === current) ? current : ""); } })
      .catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [admin, revision, searchQuery]);
  useEffect(() => {
    const controller = new AbortController(); setResult(null); setLoading(true);
    if (!departmentId) { setLoading(false); return; }
    api.get("/department-staff", { params: { departmentId, page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [departmentId, page, revision]);
  function selectDepartment(id) { setDepartmentId(id); setPage(1); setDraft(blankNotice()); setShareTimetable(false); setStaffId(""); setPosition(""); setEditing(null); setDutyStaffId(""); setDutyTitle(""); setEditingDuty(null); setOfficerId(""); setError(""); setNotice(""); }
  async function mutate(method, url, payload, message) {
    if (busy) return false;
    setBusy(true); setError(""); setNotice("");
    try { await api.request({ method, url, data: payload }); setNotice(message); setPage(1); setRevision(n => n+1); return true; }
    catch (failure) { setError(apiErrorMessage(failure)); return false; }
    finally { setBusy(false); }
  }
  async function assign(event) {
    event.preventDefault();
    if (await mutate("POST", "/department-staff/memberships", { departmentId, staffId, position }, "Staff assigned to department.")) { setStaffId(""); setPosition(""); }
  }
  function edit(row) { setEditing(row); setPosition(row.membershipPosition || ""); setNotice(""); }
  function cancelEdit() { setEditing(null); setPosition(""); }
  async function updatePosition(event) {
    event.preventDefault();
    if (await mutate("PUT", "/department-staff/memberships/"+editing.membershipId, { position }, "Department position updated.")) cancelEdit();
  }
  async function end(row) {
    if (!await confirm({ title: "End department assignment?", message: "This removes the selected department membership; separately assigned teaching or academic officer responsibilities remain active.", confirmLabel: "End membership", danger: true })) return;
    await mutate("DELETE", "/department-staff/memberships/" + row.membershipId, undefined, "Department assignment ended.");
  }
  function resetDuty() { setEditingDuty(null); setDutyTitle(""); setDutyStaffId(""); }
  function editDuty(item) { setEditingDuty(item); setDutyTitle(item.title); setDutyStaffId(item.staff.id); setNotice(""); }
  async function saveDuty(event) {
    event.preventDefault();
    const success = editingDuty
      ? await mutate("PUT", "/department-staff/duties/" + editingDuty.id, { title: dutyTitle }, "Department duty updated.")
      : await mutate("POST", "/department-staff/duties", { departmentId, staffId: dutyStaffId, title: dutyTitle }, "Department duty assigned.");
    if (success) resetDuty();
  }
  async function endDuty(item) {
    if (!await confirm({ title: "Cancel this duty?", message: "The duty ends without deleting staff membership, teaching access, or previous records.", confirmLabel: "Cancel duty", danger: true })) return;
    if (await mutate("DELETE", "/department-staff/duties/" + item.id, undefined, "Department duty cancelled.")) resetDuty();
  }
  async function assignOfficer(event) {
    event.preventDefault();
    if (!officerId || busy || !await confirm({ title: result.officer ? "Transfer departmental exam officer?" : "Assign departmental exam officer?", message: "This is formal result review authority for this department only. The general exam officer still publishes the final results.", confirmLabel: "Confirm appointment" })) return;
    const current = result.officer;
    const success = current
      ? await mutate("POST", "/academic-work/appointments/" + current.id + "/replace", { staffId: officerId }, "Department exam officer transferred.")
      : await mutate("POST", "/academic-work/appointments", { departmentId, staffId: officerId, responsibility: "DEPARTMENT_EXAM_OFFICER" }, "Department exam officer appointed.");
    if (success) setOfficerId("");
  }
  async function endOfficer() {
    if (!await confirm({ title: "End departmental exam officer appointment?", message: "Formal review authority ends immediately. Existing student results and audit history remain.", confirmLabel: "End appointment", danger: true })) return;
    if (await mutate("DELETE", "/academic-work/appointments/" + result.officer.id, undefined, "Department exam officer appointment ended.")) setOfficerId("");
  }
  async function publish(event) {
    event.preventDefault();
    if (!await confirm({ title: "Post to department staff?", message: "Only staff with current access to this department and administrators will be able to open this notice.", confirmLabel: "Post notice" })) return;
    const { title, body, timetableFrom, timetableThrough } = draft;
    if (await mutate("POST", "/department-staff/notices", { departmentId, title, body, ...(shareTimetable ? { timetableFrom, timetableThrough } : {}) }, "Department notice posted.")) { setDraft(blankNotice()); setShareTimetable(false); }
  }
  const manager = result?.department.canManage;
  const timetableLink = item => {
    const base = portalPath(admin ? "/admin/timetable" : "/staff/timetable");
    const params = new URLSearchParams({ from: item.timetableFrom, through: item.timetableThrough, department: departmentId });
    return base + "?" + params;
  };
  return <div className={embedded ? "form-panel" : "admin-page"}>
    {embedded ? <h2>Department staff & notices</h2> : <header className="admin-header"><span className="eyebrow">Department workspace</span><h1>Department staff & notices</h1><p>Private updates and shared schedules for your assigned departments.</p></header>}
    <ErrorToast message={error} />
    {notice && <p role="status" className="admin-feedback">{notice}</p>}
    <section className="student-card">
      <div className="student-field-grid"><label>Department<select aria-label="Department" disabled={busy || !departments?.length} value={departmentId} onChange={e => selectDepartment(e.target.value)}><option value="">Choose a department</option>{(departments || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div>
      <div className="portal-form-actions"><button className="button secondary" disabled={busy} type="button" onClick={() => setRevision(n => n+1)}>Refresh</button></div>
      {departments && !departments.length && <p>No current department assignment. Contact your administrator if you need access.</p>}
    </section>
    {loading && departmentId && <p role="status">Loading department workspace…</p>}
    {result && <>
      {manager && <section className="student-card"><h2>Department team</h2><p>Current department assignments, academic appointments and active course lecturers. Contact details stay private.</p>
        {admin && <form onSubmit={editing ? updatePosition : assign} className="student-form">
          <fieldset className="student-field-grid" disabled={busy}>
            {editing ? <p>Editing department position for <strong>{editing.name}</strong>. Their login and separately granted permissions stay intact.</p> : <>
            <label>Find staff account<input value={search} maxLength={100} onChange={e => setSearch(e.target.value)} placeholder="Enter staff name" /></label><div className="portal-form-actions"><button type="button" className="button secondary" onClick={() => setSearchQuery(search.trim())}>Search staff</button></div>
            <label>Staff account<select aria-label="Staff account" value={staffId} required onChange={e => setStaffId(e.target.value)}><option value="">Choose existing staff</option>{staffOptions.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label></>}
            <label>Department position<input value={position} required maxLength={100} onChange={e => setPosition(e.target.value)} placeholder="e.g. Lecturer" /></label>
          </fieldset>
          {staffOptions.truncated && <p>Search by name to find more staff accounts.</p>}
          <div className="portal-form-actions"><button type="submit" disabled={busy || (!editing && !staffId)} className="button">{editing ? "Save position" : "Assign staff"}</button>{editing && <button type="button" className="button secondary" onClick={cancelEdit}>Cancel edit</button>}</div>
          <small>Academic authority, including HOD, is granted separately through Academic setup. This position is not a permission.</small>
        </form>}
        <div className="admin-list">{!result.team.length ? <p>No current staff in this department.</p> : result.team.map(row => <article className="admin-list-item" key={row.id}><div><strong>{row.name}</strong><span>{row.positions.join(" · ")}</span></div>{admin && row.membershipId && <div className="portal-form-actions"><button type="button" disabled={busy} onClick={() => edit(row)}>Edit position</button><button type="button" disabled={busy} onClick={() => end(row)}>End membership</button></div>}</article>)}</div>
      </section>}
      <section className="student-card"><h2>{manager ? "Department duties" : "My department duties"}</h2>
        {manager && <>
          <p>Assign, edit or cancel a custom duty for an existing department team member. A duty is descriptive only; it does not change academic, student, or finance permissions.</p>
          <form className="student-form" onSubmit={saveDuty}>
            <fieldset className="student-field-grid" disabled={busy}>
              {editingDuty ? <p>Editing {editingDuty.staff.name}'s duty.</p> : <label>Duty staff member<select aria-label="Duty staff member" required value={dutyStaffId} onChange={e => setDutyStaffId(e.target.value)}><option value="">Choose existing team member</option>{result.team.filter(row => row.id !== user.id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
              <label>Custom duty title<input required maxLength={100} value={dutyTitle} placeholder="e.g. Level coordinator" onChange={e => setDutyTitle(e.target.value)} /></label>
            </fieldset>
            <div className="portal-form-actions"><button type="submit" className="button" disabled={busy || (!editingDuty && !dutyStaffId)}>{editingDuty ? "Save duty" : "Assign duty"}</button>{editingDuty && <button type="button" className="button secondary" disabled={busy} onClick={resetDuty}>Cancel edit</button>}</div>
          </form>
        </>}
        <div className="admin-list">{!(result.duties || []).length ? <p>No current duties assigned.</p> : result.duties.map(item => <article className="admin-list-item" key={item.id}><div><strong>{item.title}</strong>{manager && <span>{item.staff.name}</span>}</div>{manager && item.staff.id !== user.id && <div className="portal-form-actions">{result.team.some(row => row.id === item.staff.id) && <button type="button" disabled={busy} onClick={() => editDuty(item)}>Edit duty</button>}<button type="button" disabled={busy} onClick={() => endDuty(item)}>Cancel duty</button></div>}</article>)}</div>
      </section>
      {manager && !admin && <section className="student-card"><h2>Department exam officer</h2>
        <p>Formal appointment to review and forward this department's results. Only the general exam officer can complete publication. This is separate from custom duty titles.</p>
        {result.officer ? <div className="admin-list-item"><div><strong>{result.officer.staff.name}</strong><span>{result.officer.staff.isActive ? "Current appointment" : "Account inactive"}</span></div><button type="button" disabled={busy} onClick={endOfficer}>End appointment</button></div> : <p>No department exam officer appointed.</p>}
        <form className="student-form" onSubmit={assignOfficer}><label>Eligible exam officer<select aria-label="Eligible exam officer" required disabled={busy} value={officerId} onChange={e => setOfficerId(e.target.value)}><option value="">Choose team member</option>{(result.officerCandidates || []).filter(row => row.id !== result.officer?.staff.id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label><div className="portal-form-actions"><button type="submit" className="button" disabled={busy || !officerId}>{result.officer ? "Transfer exam officer" : "Appoint exam officer"}</button></div></form>
      </section>}
      {manager && <section className="student-card"><h2>New department notice</h2><form className="student-form" onSubmit={publish}>
        <fieldset disabled={busy} className="student-field-grid">
          <label>Subject<input required maxLength={160} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
          <label>Message<textarea required rows={4} maxLength={4000} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
          <label className="check-field"><input type="checkbox" checked={shareTimetable} onChange={e => setShareTimetable(e.target.checked)} /><span>Include a link to the current timetable</span></label>
          {shareTimetable && <><label>Timetable from<input type="date" required value={draft.timetableFrom} onChange={e => setDraft({ ...draft, timetableFrom: e.target.value })} /></label><label>Timetable through<input type="date" required min={draft.timetableFrom} value={draft.timetableThrough} onChange={e => setDraft({ ...draft, timetableThrough: e.target.value })} /></label></>}
        </fieldset>
        <p>Notices appear inside the staff portal. They do not email staff or appear on the public website.</p>
        <button className="button" disabled={busy} type="submit">Post notice</button>
      </form></section>}
      <section className="student-card"><h2>Department notices</h2>
        {!result.notices.length ? <p>No notices have been posted for this department.</p> : result.notices.map(item => <article className="student-card" key={item.id}>
          <h3 style={{ overflowWrap: "anywhere" }}>{item.title}</h3><p>{item.senderName} · {dateLabel(item.createdAt)}</p><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.body}</p>
          {item.timetableFrom && <Link className="button secondary" to={timetableLink(item)}>Open shared timetable</Link>}
        </article>)}
        <nav className="document-page-actions" aria-label="Department notice pages"><button disabled={busy || page===1} onClick={() => setPage(n=>n-1)}>Previous</button><span>Page {page}</span><button disabled={busy || page*25>=result.total} onClick={()=>setPage(n=>n+1)}>Next</button></nav>
      </section>
    </>}
  </div>;
}
