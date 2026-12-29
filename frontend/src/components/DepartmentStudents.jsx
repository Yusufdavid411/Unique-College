import { Link } from "react-router-dom";
import { portalPath } from "../api/portalLinks.js";
import { useAuth } from "../context/AuthContext.jsx";
import StudentProgressionWorkspace from "./StudentProgressionWorkspace.jsx";
import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useCurrentAcademicSession, useAcademicCatalogueRevision } from "../context/AcademicSessionContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";

export default function DepartmentStudents() {
  const {user}=useAuth();
  const {session:currentSession}=useCurrentAcademicSession();
  const catalogueRevision=useAcademicCatalogueRevision();
  const [sessionOverride,setSessionId]=useState(null);
  const sessionId=sessionOverride??currentSession?.id??"";
  const [levelId,setLevelId]=useState("");
  const [options,setOptions]=useState(null);
  const [showProgression,setShowProgression]=useState(false);
  useEffect(()=>{const c=new AbortController();api.get("/progression/options",{signal:c.signal,notifyOnError:false}).then(({data})=>{if(!c.signal.aborted)setOptions(data.data);}).catch(()=>{});return()=>c.abort();},[catalogueRevision]);
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartment] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [detailId, setDetailId] = useState("");
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/department-students/options", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) {
        setDepartments(data.data);
        setDepartment((old) => data.data.some((item) => item.id === old) ? old : data.data.length === 1 ? data.data[0].id : "");
      }
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision,catalogueRevision]);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setDetailId(""); setDetail(null);
    if (departmentId) api.get("/department-students", { params: { departmentId, search, page, ...(sessionId?{sessionId}:{}), ...(levelId?{levelId}:{}) }, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [departmentId, sessionId, levelId, search, page, revision]);
  useEffect(() => {
    const controller = new AbortController();
    setDetail(null);
    if (detailId) api.get("/department-students/" + detailId, { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setDetail(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [detailId, revision]);
  return <div className="school-settings"><header className="admin-header"><span className="eyebrow">Your students</span><h1>Students</h1><p>View academic enrolments, course registration and published results in your authorised department only.</p></header>
    <ErrorToast message={error} />
    {!departments ? <section className="form-panel"><p>{error ? "Unable to load assigned departments." : "Loading departments…"}</p>{error && <button className="button" onClick={() => setRevision((n) => n + 1)}>Retry</button>}</section> : !departments.length ? <section className="form-panel"><h2>No department assigned</h2><p>Only an administrator or the department's appointed HOD may view these records.</p></section> : <>
      <section className="form-panel"><h2>Select department</h2><label>Academic session<select value={sessionId||""} onChange={event=>{setSessionId(event.target.value===currentSession?.id?null:event.target.value);setPage(1);}}><option value="">All sessions</option>{(options?.sessions||[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}{currentSession&&!options?.sessions?.some(s=>s.id===currentSession.id)&&<option value={currentSession.id}>{currentSession.name}</option>}</select></label><label>Level<select value={levelId} onChange={event=>{setLevelId(event.target.value);setPage(1);}}><option value="">All levels</option>{options?.levels?.map(level=><option value={level.id} key={level.id}>{level.name}</option>)}</select></label><label>Department<select value={departmentId} onChange={(event) => { setDepartment(event.target.value); setPage(1); setError(""); }}><option value="">Choose department</option>{departments.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        {departmentId && <form className="student-form" onSubmit={(event) => { event.preventDefault(); setSearch(searchText); setPage(1); setRevision((n) => n + 1); }}><label>Find student<input value={searchText} onChange={(event) => setSearchText(event.target.value)} maxLength={100} placeholder="Name or student number"/></label><div><button className="button">Search</button></div></form>}
      </section>
      {departmentId && <section className="form-panel"><h2>Academic enrolments</h2>{!result ? <p>{error ? "Records could not load." : "Loading records…"}</p> : <><p>{result.total} matching academic enrolments</p><div className="admin-list">{result.items.map((item) => <article className="admin-list-item" key={item.id}><div><strong>{item.student.user.name}</strong><span>{item.student.application.studentNumber || "Student number not recorded"}</span><span>{item.programme.name} · {item.session.name} · {item.level.name}</span><small>{item.status === "CONFIRMED" ? "Academic assignment confirmed" : "Awaiting confirmation"}</small></div><button className="button secondary" onClick={() => setDetailId(item.id)}>View academic record</button></article>)}</div>{!result.items.length && <p>No matching students in this department.</p>}<nav className="document-page-actions" aria-label="Student record pages"><button disabled={page === 1} onClick={() => setPage((n) => n - 1)}>Previous</button><span>Page {page}</span><button disabled={page * 25 >= result.total} onClick={() => setPage((n) => n + 1)}>Next</button></nav></>}</section>}
      {detailId && <section className="form-panel"><div className="student-section-heading"><h2>{detail?.student.user.name || "Academic record"}</h2><button className="button secondary" onClick={() => setDetailId("")}>Close</button></div>{!detail ? <p>{error ? "Record could not load." : "Loading academic information…"}</p> : <><p>{detail.student.application.studentNumber} · {detail.programme.name} · {detail.session.name} · {detail.level.name}</p>{!detail.courseRegistrations.length ? <p>No course registrations recorded yet.</p> : detail.courseRegistrations.map((registration) => <details className="student-card" key={registration.id} open><summary>Semester {registration.semester} · {registration.status.toLowerCase()}</summary><div className="admin-list">{registration.items.map((item) => <article className="admin-list-item" key={item.id}><div><strong>{item.code} · {item.title}</strong><span>{item.creditUnits} credit units</span><span>Published result: {item.results.length ? item.results[0].score + (item.results[0].grade ? " · " + item.results[0].grade : "") + (item.results[0].corrected ? " (approved correction)" : "") : "Not published"}</span></div></article>)}</div></details>)}</>}</section>}
    </>}
    {user?.role==="STAFF"&&departmentId&&sessionId&&<details className="student-card" onToggle={e=>setShowProgression(e.currentTarget.open)}><summary>Promote or repeat students in the next session</summary>{showProgression&&<StudentProgressionWorkspace key={[sessionId,departmentId,levelId,search].join(":")} mode="hod" scopeFilters={{sessionId,departmentId,levelId,search}}/>}</details>}
  </div>;
}
