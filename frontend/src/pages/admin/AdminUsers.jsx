import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { SendPasswordReset } from "../../components/PasswordRecovery.jsx";
import StaffAssignments from "../../components/StaffAssignments.jsx";
import DepartmentStaffWorkspace from "../../components/DepartmentStaffWorkspace.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import AdminDirectorySearch from "../../components/AdminDirectorySearch.jsx";

export default function AdminUsers() {
  const { user } = useAuth();
  const [result, setResult] = useState({ users: [], total: 0 });
  const [{ page, search }, setQuery] = useState({ page: 1, search: "" });
  const [searchInput, setSearchInput] = useState("");
  const [notice, setNotice] = useState("");
  const [credentials, setCredentials] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  async function load() { setResult((await api.get("/users", { params: { page, search } })).data.data); }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.get("/users", { params: { page, search }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch((error) => { if (!controller.signal.aborted) { setResult({ users: [], total: 0 }); setNotice(apiErrorMessage(error)); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, search]);
  function setPage(update) { setQuery((current) => ({ ...current, page: update(current.page) })); }
  async function create(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setCredentials(null); setNotice("");
    try {
      const response = await api.post("/users", { name: data.get("name"), email: data.get("email") });
      setCredentials({ email: response.data.data.user.email, password: response.data.data.temporaryPassword });
      form.reset(); await load();
    } catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setBusy(false); }
  }
  async function toggle(user) {
    setBusy(true);
    try { await api.patch("/users/" + user.id, { isActive: !user.isActive }); await load(); setNotice("Staff access updated."); }
    catch (error) { setNotice(apiErrorMessage(error)); }
    finally { setBusy(false); }
  }
  return <div className="admin-page">
    <header className="admin-header"><span className="eyebrow">People</span><h1>Staff accounts</h1><p>Create staff accounts, then assign responsibilities under Roles.</p></header>
    {notice && <p role="status" className="admin-feedback">{notice}</p>}
    <p><a href="https://staff.uniquecollegekwali.com/" target="_blank" rel="noopener noreferrer">Open staff portal</a> · Staff use the registered email and temporary password issued here.</p>
    <div className="staff-accounts">
      <form className="form-panel" onSubmit={create}><h2>Create staff account</h2><div className="staff-account-fields"><label>Full name<input name="name" minLength={2} maxLength={150} required autoComplete="name" /></label><label>Email<input name="email" type="email" required autoComplete="email" /></label></div><button type="submit" className="button" disabled={busy}>{busy ? "Creating…" : "Create staff account"}</button></form>
      {credentials && <section className="admission-credentials"><strong>Share these credentials securely</strong><span>{credentials.email}</span><code>{credentials.password}</code><p>This initial password is shown only now. Staff can change it later in Settings.</p><button type="button" onClick={() => setCredentials(null)}>Hide credentials</button></section>}
      <section className="admin-list" aria-labelledby="staff-directory-title"><h2 id="staff-directory-title">Registered staff</h2>
        <AdminDirectorySearch label="Search staff accounts" placeholder="Name, email, role or assigned programme" value={searchInput} onChange={setSearchInput} onSearch={(value) => setQuery({ page: 1, search: value })} disabled={busy} />
        {loading ? <p role="status">Loading staff accounts…</p> : !result.users.length ? <p>{search ? "No staff accounts match your search." : "No staff accounts to display."}</p> : result.users.map((user) => <article className="admin-list-item" key={user.id}><div><strong>{user.name}</strong><span>{user.email}</span><small>{user.role} · {user.isActive ? "Active" : "Inactive"}</small></div>{user.role === "STAFF" && <button type="button" disabled={busy} onClick={() => toggle(user)}>{user.isActive ? "Deactivate" : "Activate"}</button>}</article>)}
        <nav className="portal-form-actions" aria-label="Staff account pages"><button type="button" disabled={busy || loading || page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page}</span><button type="button" disabled={busy || loading || page * 25 >= result.total} onClick={() => setPage((value) => value + 1)}>Next</button></nav>
      </section>
      <SendPasswordReset />
      {user?.role === "ADMIN" && <DepartmentStaffWorkspace embedded />}
      {(user?.role === "ADMIN" || user?.permissions?.includes("staff.assignments.manage")) && <StaffAssignments />}
    </div>
  </div>;
}
