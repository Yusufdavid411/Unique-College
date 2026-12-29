import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client.js";
import { portalPath } from "../../api/portalLinks.js";
import { useCurrentAcademicSession, useAcademicCatalogueRevision } from "../../context/AcademicSessionContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import AdminNotice from "../../components/AdminNotice.jsx";
import StudentProgressionWorkspace from "../../components/StudentProgressionWorkspace.jsx";
import GraduationClearancePanel from "../../components/GraduationClearancePanel.jsx";
import DirectStudentAdmission from "../../components/DirectStudentAdmission.jsx";
import AdminDirectorySearch from "../../components/AdminDirectorySearch.jsx";

export default function AdminStudents() {
  const { user } = useAuth();
  const {session:currentSession,loading:periodLoading}=useCurrentAcademicSession();
  const catalogueRevision=useAcademicCatalogueRevision();
  const [manualSession,setManualSession]=useState(false);
  const staff = user?.role === "STAFF";
  const listPath = staff ? "/staff/registry" : "/admin/students";
  const [result, setResult] = useState({ students: [], total: 0 });
  const [query, setQuery] = useState({ page: 1, search: "", sessionId: "", departmentId: "", levelId:"" });
  const [options, setOptions] = useState(null);
  const [unassignedCount,setUnassignedCount]=useState(null);
  const [optionsError, setOptionsError] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [showProgression,setShowProgression]=useState(false);
  const [showGraduation,setShowGraduation]=useState(false);
  const [showDirectAdmission,setShowDirectAdmission]=useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setOptionsError("");
    api.get("/students",{params:{sessionId:"unassigned",page:1},signal:controller.signal,notifyOnError:false}).then(({data})=>{if(!controller.signal.aborted)setUnassignedCount(data.data.total);}).catch(()=>{});
    api.get("/academic/options", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setOptions(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setOptionsError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision,catalogueRevision]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(Boolean(query.sessionId));
    setError("");
    setResult({ students: [], total: 0 });
    if (!query.sessionId) return () => controller.abort();
    api.get("/students", { params: { ...query, departmentId: query.departmentId || undefined, levelId:query.levelId||undefined }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure, "Student records could not be loaded.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, revision]);

  useEffect(()=>{if(!manualSession&&!periodLoading&&options){const id=options.sessions.some(item=>item.id===currentSession?.id)?currentSession.id:"";setQuery(old=>old.sessionId===id?old:{...old,sessionId:id,page:1});}},[currentSession?.id,options,manualSession,periodLoading]);

  return <div className="admin-page student-directory-page">
    <header className="admin-header"><span className="eyebrow">Student records</span><h1>Students</h1><p>Choose the academic year first. Department and level are optional filters. Open a student to review their individual details, or expand the relevant student workflow below.</p>{(!staff || user.permissions.includes("applications.read")) && <Link className="button secondary" to={portalPath(staff ? "/staff/applications" : "/admin/applications")}>Review applications</Link>}</header>
    {!staff && <section className="student-card"><button className="button primary" type="button" aria-expanded={showDirectAdmission} onClick={()=>setShowDirectAdmission(value=>!value)}>{showDirectAdmission?"Close add student form":"Add student"}</button>
      {showDirectAdmission && !options && <p>{optionsError?"Academic options could not be loaded. Retry below.":"Loading academic options…"}</p>}
      {showDirectAdmission && options && <DirectStudentAdmission options={options} defaults={query} onSaved={student => {
        setSearch("");
        setManualSession(student.sessionId!==currentSession?.id);
        setQuery({ page: 1, search: "", sessionId: student.sessionId, departmentId: student.departmentId, levelId: student.levelId });
        setRevision(value => value + 1);
      }} />}
    </section>}
    <section className="form-panel student-directory-filters" aria-label="Filter existing students"><div><h2>Filter existing students</h2><p>Choose a session, department or level to view enrolled students.</p></div><div className="settings-field-grid">
      <label>Academic session<select aria-label="Academic session" value={query.sessionId} disabled={!options} onChange={(event) => {setManualSession(event.target.value!==currentSession?.id);setQuery({ page: 1, search, sessionId: event.target.value, departmentId: "", levelId:"" });}}><option value="">Choose a session</option>{options?.sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}{(unassignedCount!==0||query.sessionId==="unassigned")&&<option value="unassigned">Not yet assigned to a session{unassignedCount!==null?` (${unassignedCount})`:""}</option>}</select></label>
      <label>Department<select aria-label="Department" value={query.departmentId} disabled={!options || !query.sessionId || query.sessionId === "unassigned"} onChange={(event) => setQuery({ ...query, page: 1, departmentId: event.target.value })}><option value="">All departments</option>{options?.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
      <label>Level<select aria-label="Level" value={query.levelId} disabled={!options || !query.sessionId || query.sessionId === "unassigned"} onChange={event=>setQuery({...query,page:1,levelId:event.target.value})}><option value="">All levels</option>{options?.levels.map(level=><option key={level.id} value={level.id}>{level.name}</option>)}</select></label>
    </div></section>
    {options && query.sessionId && query.sessionId!=="unassigned" && !options.levels.some(item=>item.isActive) && <AdminNotice>Configure study levels in <Link to={portalPath("/admin/settings")+"?tab=school"}>Settings → School & admissions</Link> to assign or filter students by department and level.</AdminNotice>}
    <AdminDirectorySearch label="Search students" placeholder="Name, email, ID, department or level" value={search} onChange={setSearch} onSearch={(value) => setQuery((current) => ({ ...current, page: 1, search: value }))} disabled={loading || !query.sessionId} />
    {optionsError && <><AdminNotice type="error">{optionsError}</AdminNotice><button className="button secondary" type="button" onClick={() => setRevision((value) => value + 1)}>Retry academic options</button></>}
    <AdminNotice type="error">{error}</AdminNotice>
    {!query.sessionId ? <p>Choose an academic session to browse its students.</p> : error ? <button className="button secondary" type="button" onClick={() => setRevision((value) => value + 1)}>Try again</button> : <>
      <p role="status">{loading?"Loading matching students…":result.total+" matching student"+(result.total===1?"":"s")}</p>
      <div className="admin-table-card"><div className="admin-table-wrap"><table className="review-queue" aria-label="Admitted students" aria-busy={loading}>
        <thead><tr><th>Student</th><th>Student number</th><th>Department / level</th><th>Account</th><th>Admitted</th></tr></thead>
        <tbody>{loading ? <tr><td colSpan={5}>Loading students…</td></tr> : result.students.length ? result.students.map((student) => <tr key={student.id}>
          <td data-label="Student"><Link to={portalPath(`${listPath}/${student.id}`)}><strong>{student.fullName}</strong></Link><small>{student.email}</small><small>{student.admissionSource === "DIRECT" ? "Direct admission" : student.applicationNumber}</small></td>
          <td data-label="Student number">{student.studentNumber || "Not assigned"}</td>
          <td data-label="Department / level">{student.studentProfile?.enrolments?.[0] ? <><strong>{student.studentProfile.enrolments[0].programme.department.name}</strong><small>{student.studentProfile.enrolments[0].level.name}</small></> : <><strong>{student.courseOfInterest || "Not assigned"}</strong><small>Academic department and level not yet assigned</small></>}</td>
          <td data-label="Account"><strong>{student.applicant.portalUsername || "Not assigned"}</strong><small>{student.applicant.isActive ? "Active" : "Inactive"}</small></td>
          <td data-label="Admitted">{student.admittedAt ? new Date(student.admittedAt).toLocaleDateString("en-NG") : "Not recorded"}</td>
        </tr>) : <tr><td colSpan={5}>No admitted students match these filters.</td></tr>}</tbody>
      </table></div></div>
      <nav className="portal-form-actions" aria-label="Student pages"><button type="button" disabled={loading || query.page === 1} onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}>Previous</button><span aria-live="polite">Page {query.page} of {Math.max(1, Math.ceil(result.total / 25))}</span><button type="button" disabled={loading || query.page * 25 >= result.total} onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}>Next</button></nav>
    </>}
    {!staff&&query.sessionId&&query.sessionId!=="unassigned"&&<details className="student-card" onToggle={e=>setShowGraduation(e.currentTarget.open)}><summary>Graduation &amp; clearance</summary>{showGraduation&&<GraduationClearancePanel key={[query.sessionId,query.departmentId,query.levelId,query.search].join(":")} sessionId={query.sessionId} departmentId={query.departmentId} levelId={query.levelId} search={query.search}/>}</details>}
    {!staff&&query.sessionId&&query.sessionId!=="unassigned"&&<details className="student-card" onToggle={e=>setShowProgression(e.currentTarget.open)}><summary>Promotion and repeat history</summary>{showProgression&&<StudentProgressionWorkspace key={[query.sessionId,query.departmentId,query.levelId,query.search].join(":")} mode="history" scopeFilters={query}/>}</details>}
  </div>;
}
