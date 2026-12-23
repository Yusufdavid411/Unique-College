import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { ErrorToast } from "./ToastNotifications.jsx";

export default function DepartmentStudents() {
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
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setDetailId(""); setDetail(null);
    if (departmentId) api.get("/department-students", { params: { departmentId, search, page }, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setResult(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [departmentId, search, page, revision]);
  useEffect(() => {
    const controller = new AbortController();
    setDetail(null);
    if (detailId) api.get("/department-students/" + detailId, { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setDetail(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [detailId, revision]);
  return <div className="school-settings"><header className="admin-header"><span className="eyebrow">Departmental records</span><h1>Department students</h1><p>View academic enrolments, course registration, published results and recorded attendance in your authorised department only.</p></header>
    <ErrorToast message={error} />
    {!departments ? <section className="form-panel"><p>{error ? "Unable to load assigned departments." : "Loading departments…"}</p>{error && <button className="button" onClick={() => setRevision((n) => n + 1)}>Retry</button>}</section> : !departments.length ? <section className="form-panel"><h2>No department assigned</h2><p>Only an administrator or the department's appointed HOD may view these records.</p></section> : <>
      <section className="form-panel"><h2>Select department</h2><label>Department<select value={departmentId} onChange={(event) => { setDepartment(event.target.value); setPage(1); setError(""); }}><option value="">Choose department</option>{departments.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        {departmentId && <form className="student-form" onSubmit={(event) => { event.preventDefault(); setSearch(searchText); setPage(1); setRevision((n) => n + 1); }}><label>Find student<input value={searchText} onChange={(event) => setSearchText(event.target.value)} maxLength={100} placeholder="Name or student number"/></label><div><button className="button">Search</button></div></form>}
      </section>
      {departmentId && <section className="form-panel"><h2>Academic enrolments</h2>{!result ? <p>{error ? "Records could not load." : "Loading records…"}</p> : <><p>{result.total} matching academic enrolments</p><div className="admin-list">{result.items.map((item) => <article className="admin-list-item" key={item.id}><div><strong>{item.student.user.name}</strong><span>{item.student.application.studentNumber || "Student number not recorded"}</span><span>{item.programme.name} · {item.session.name} · {item.level.name}</span><small>{item.status === "CONFIRMED" ? "Academic assignment confirmed" : "Awaiting confirmation"}</small></div><button className="button secondary" onClick={() => setDetailId(item.id)}>View academic record</button></article>)}</div>{!result.items.length && <p>No matching students in this department.</p>}<nav className="document-page-actions" aria-label="Student record pages"><button disabled={page === 1} onClick={() => setPage((n) => n - 1)}>Previous</button><span>Page {page}</span><button disabled={page * 25 >= result.total} onClick={() => setPage((n) => n + 1)}>Next</button></nav></>}</section>}
      {detailId && <section className="form-panel"><div className="student-section-heading"><h2>{detail?.student.user.name || "Academic record"}</h2><button className="button secondary" onClick={() => setDetailId("")}>Close</button></div>{!detail ? <p>{error ? "Record could not load." : "Loading academic information…"}</p> : <><p>{detail.student.application.studentNumber} · {detail.programme.name} · {detail.session.name} · {detail.level.name}</p>{!detail.courseRegistrations.length ? <p>No course registrations recorded yet.</p> : detail.courseRegistrations.map((registration) => <details className="student-card" key={registration.id} open><summary>Semester {registration.semester} · {registration.status.toLowerCase()}</summary><div className="admin-list">{registration.items.map((item) => <article className="admin-list-item" key={item.id}><div><strong>{item.code} · {item.title}</strong><span>{item.creditUnits} credit units</span><span>Published result: {item.results.length ? item.results[0].score + (item.results[0].grade ? " · " + item.results[0].grade : "") + (item.results[0].corrected ? " (approved correction)" : "") : "Not published"}</span><small>Attendance: {Object.keys(item.attendance).length ? Object.entries(item.attendance).map(([status, count]) => status.toLowerCase() + " " + count).join(" · ") : "No classes recorded"}</small></div></article>)}</div></details>)}</>}</section>}
    </>}
  </div>;
}
