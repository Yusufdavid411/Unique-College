import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client.js";
import { portalPath } from "../../api/portalLinks.js";
import { SendPasswordReset } from "../../components/PasswordRecovery.jsx";
import DepartmentStaffWorkspace from "../../components/DepartmentStaffWorkspace.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import AdminDirectorySearch from "../../components/AdminDirectorySearch.jsx";
import "../../styles/staff-account-directory.css";

const responsibilityLabels = {
  HOD: "Head of Department (HOD)",
  DEPARTMENT_EXAM_OFFICER: "Department exam officer",
  GENERAL_EXAM_OFFICER: "General exam officer"
};
function departmentLabel(department) {
  return department ? department.name + (department.isActive ? "" : " (inactive department)") : "College-wide";
}

function StaffResponsibilities({ member }) {
  const appointments = member.academicAppointments || [];
  const memberships = member.departmentMemberships || [];
  const teaching = new Map();
  for (const assignment of member.teachingAssignments || []) {
    if (!assignment.course?.department) continue;
    const department = assignment.course.department;
    const row = teaching.get(department.id) || { department, count: 0 };
    row.count++;
    teaching.set(department.id, row);
  }
  const roles = member.roleAssignments || [];
  if (member.role === "ADMIN") return <small>Administrator</small>;
  return <div className="staff-responsibilities">
    <ul aria-label="Assigned academic responsibilities and department positions">
      {appointments.map(item => <li key={item.id}><strong>{responsibilityLabels[item.responsibility] || "Academic responsibility"}</strong><span>{departmentLabel(item.department)}</span></li>)}
      {memberships.map(item => <li key={item.id}><strong>Department position: {item.position}</strong><span>{departmentLabel(item.department)}</span></li>)}
      {[...teaching.values()].map(({ department, count }) => <li key={department.id}><strong>Lecturer · {count} assigned {count === 1 ? "course" : "courses"}</strong><span>{departmentLabel(department)}</span></li>)}
    </ul>
    {!appointments.length && !memberships.length && !teaching.size && <small>No department or academic responsibility assigned.</small>}
    {roles.length > 0 && <p className="staff-permission-roles"><strong>Permission roles:</strong> {roles.map(item => item.role.name).join(", ")}</p>}
    {!member.isActive && (appointments.length > 0 || memberships.length > 0 || teaching.size > 0 || roles.length > 0) && <small>Assignments are retained, but this account cannot sign in while inactive.</small>}
  </div>;
}

export default function AdminUsers() {
  const { user } = useAuth();
  const confirm = useConfirmation();
  const [result, setResult] = useState({ users: [], total: 0 });
  const [{ page, search }, setQuery] = useState({ page: 1, search: "" });
  const [searchInput, setSearchInput] = useState("");
  const [notice, setNotice] = useState("");
  const [credentials, setCredentials] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({ name: "", email: "" });
  const [departmentRevision, setDepartmentRevision] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [departmentLoading, setDepartmentLoading] = useState(true);
  const [departmentError, setDepartmentError] = useState("");
  useEffect(() => {
    if (user?.role !== "ADMIN") return;
    const controller = new AbortController();
    setDepartmentLoading(true); setDepartmentError("");
    api.get("/department-staff/options", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setDepartments(data.data.departments); })
      .catch(error => { if (!controller.signal.aborted) { setDepartments([]); setDepartmentError(apiErrorMessage(error)); } })
      .finally(() => { if (!controller.signal.aborted) setDepartmentLoading(false); });
    return () => controller.abort();
  }, [user?.role, departmentRevision]);
  async function load() { setResult((await api.get("/users", { params: { page, search } })).data.data); }
  useEffect(() => {
    const controller = new AbortController();
    setEditing(null);
    setLoading(true);
    api.get("/users", { params: { page, search }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch((error) => { if (!controller.signal.aborted) { setResult({ users: [], total: 0 }); setNotice(apiErrorMessage(error)); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, search]);
  async function refreshDirectory() {
    setLoading(true); setNotice("");
    try { await load(); }
    catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setLoading(false); }
  }
  function setPage(update) { setQuery((current) => ({ ...current, page: update(current.page) })); }
  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setCredentials(null); setNotice("");
    try {
      const response = await api.post("/users", { name: data.get("name"), email: data.get("email"), departmentId: data.get("departmentId") });
      setCredentials({ email: response.data.data.user.email, password: response.data.data.temporaryPassword });
      form.reset(); await load();
      setDepartmentRevision(value => value + 1);
    } catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setBusy(false); }
  }
  async function toggle(member) {
    setBusy(true);
    try {
      await api.patch("/users/" + member.id, { isActive: !member.isActive });
      await load(); setNotice("Staff access updated."); setEditing(null);
      setDepartmentRevision(value => value + 1);
    }
    catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setBusy(false); }
  }
  function edit(member) {
    setNotice("");
    setEditing(member);
    setDraft({ name: member.name, email: member.email });
  }
  async function saveDetails(event) {
    event.preventDefault();
    if (!editing || busy || !editing.updatedAt) return;
    if (!await confirm({
      title: "Save staff details?",
      message: "Correct this person's account only. Their existing password, staff roles and academic records stay intact, but they will need to sign in again. For a replacement office holder, create a separate staff account and update the appointment under Academic setup.",
      confirmLabel: "Save details"
    })) return;
    setBusy(true); setNotice("");
    try {
      const { data } = await api.put("/users/" + editing.id, { ...draft, updatedAt: editing.updatedAt });
      setEditing(null);
      setResult(current => ({ ...current, users: current.users.map(member => member.id === data.data.id ? data.data : member) }));
      setDepartmentRevision(value => value + 1);
      setNotice("Staff details saved. Their password and assigned responsibilities are unchanged; they should sign in again.");
    } catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setBusy(false); }
  }

  return <div className="admin-page">
    <header className="admin-header"><span className="eyebrow">People</span><h1>Staff accounts</h1><p>Create individual logins and correct staff details. Choose a department when creating a staff account. Academic appointments and permission roles are managed separately.</p></header>
    {notice && <p role="status" className="admin-feedback">{notice}</p>}
    <p><a href="https://staff.uniquecollegekwali.com/" target="_blank" rel="noopener noreferrer">Open staff portal</a> · Staff use the registered email and temporary password issued here.</p>
    {user?.role === "ADMIN" && <div className="staff-account-links">
      <Link className="button secondary" to={portalPath("/admin/settings")+"?tab=staff&view=appointments"}>Manage academic responsibilities</Link>
      <Link className="button secondary" to={portalPath("/admin/settings")+"?tab=staff&view=roles"}>Manage permission roles</Link>
      <a className="button secondary" href="#department-staff-accounts">Manage department staff</a>
    </div>}
    <div className="staff-accounts">
      {user?.role === "ADMIN" && <form className="form-panel" onSubmit={create}><h2>Create staff account</h2>
        <div className="staff-account-fields">
          <label>Full name<input name="name" minLength={2} maxLength={150} required autoComplete="name" /></label>
          <label>Email<input name="email" type="email" maxLength={254} required autoComplete="email" /></label>
          <label>Department<select name="departmentId" required defaultValue="" disabled={departmentLoading || !departments.length || busy}>
            <option value="" disabled>{departmentLoading ? "Loading departments…" : "Choose department"}</option>
            {departments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select></label>
        </div>
        <p>The staff member will join this department immediately. Appoint an HOD or exam officer separately in Academic setup.</p>
        {departmentError && <p role="alert">{departmentError} <button type="button" onClick={() => setDepartmentRevision(value => value + 1)}>Retry</button></p>}
        {!departmentLoading && !departmentError && !departments.length && <p>No active departments. <Link to={portalPath("/admin/academic")}>Add a department in Academic setup</Link> first.</p>}
        <button type="submit" className="button" disabled={busy || departmentLoading || !departments.length}>{busy ? "Creating…" : "Create staff account"}</button></form>}
      {credentials && <section className="admission-credentials"><strong>Share these credentials securely</strong><span>{credentials.email}</span><code>{credentials.password}</code><p>This initial password is shown only now. Staff can change it later in Settings.</p><button type="button" onClick={() => setCredentials(null)}>Hide credentials</button></section>}
      <section className="admin-list" aria-labelledby="staff-directory-title"><div className="staff-account-directory-heading"><h2 id="staff-directory-title">Registered staff</h2><button type="button" className="button secondary" disabled={busy || loading || Boolean(editing)} onClick={refreshDirectory}>Refresh directory</button></div>
        <AdminDirectorySearch label="Search staff accounts" placeholder="Name, email, role or department" value={searchInput} onChange={setSearchInput} onSearch={(value) => setQuery({ page: 1, search: value })} disabled={busy} />
        {loading ? <p role="status">Loading staff accounts…</p> : !result.users.length ? <p>{search ? "No staff accounts match your search." : "No staff accounts to display."}</p> : result.users.map((member) => <div className="staff-account-entry" key={member.id}>
          <article className="admin-list-item staff-account-row">
            <div className="staff-account-summary"><strong>{member.name}</strong><span>{member.email}</span><small>{member.role === "ADMIN" ? "Administrator account" : "Staff account"} · {member.isActive ? "Active" : "Inactive"}</small>
              <StaffResponsibilities member={member} />
            </div>
            {member.role === "STAFF" && <div className="staff-account-actions">
              {user?.role === "ADMIN" && <button type="button" disabled={busy || !member.updatedAt} onClick={() => edit(member)}>Edit details</button>}
              <button type="button" disabled={busy} onClick={() => toggle(member)}>{member.isActive ? "Deactivate" : "Activate"}</button>
            </div>}
          </article>
          {editing?.id === member.id && <form className="form-panel staff-account-editor" onSubmit={saveDetails} aria-label={"Edit " + member.name}>
            <h3>Edit staff details</h3>
            <p>Update this person’s name or login email. Do not reuse an existing account for another person; roles and department appointments are managed separately.</p>
            <fieldset className="staff-account-fields" disabled={busy}>
              <label>Full name<input required minLength={2} maxLength={150} value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} /></label>
              <label>Email<input required type="email" maxLength={254} value={draft.email} onChange={event => setDraft(current => ({ ...current, email: event.target.value }))} /></label>
            </fieldset>
            <div className="staff-account-actions">
              <button type="submit" className="button" disabled={busy || (draft.name.trim() === editing.name && draft.email.trim().toLowerCase() === editing.email)}>Save details</button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>}
        </div>)}
        <nav className="portal-form-actions" aria-label="Staff account pages"><button type="button" disabled={busy || loading || page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={busy || loading || page * 25 >= result.total} onClick={() => setPage((value) => value + 1)}>Next</button></nav>
      </section>
      <SendPasswordReset />
      {user?.role === "ADMIN" && <section id="department-staff-accounts"><DepartmentStaffWorkspace key={departmentRevision} embedded /></section>}
    </div>
  </div>;
}
