import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useCurrentAcademicSession } from "../context/AcademicSessionContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";

const registrationLabel = { SUBMITTED: "Submitted", APPROVED: "Approved", RETURNED: "Returned" };

export default function InstitutionalReports() {
  const {session:currentSession}=useCurrentAcademicSession();
  const [options, setOptions] = useState(null), [optionError, setOptionError] = useState(""), [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState({ sessionId: "", departmentId: "", programmeId: "", levelId: "", search: "" });
  const [applied, setApplied] = useState(null), [page, setPage] = useState(1), [report, setReport] = useState(null), [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setOptions(null); setOptionError("");
    api.get("/reporting/options", { signal: controller.signal, notifyOnError: false }).then(({ data }) => { if (!controller.signal.aborted) setOptions(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setOptionError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null); setError("");
    if (!applied || !options) return () => controller.abort();
    setLoading(true);
    api.get("/reporting/academic", { params: { ...Object.fromEntries(Object.entries(applied).filter(([, value]) => Boolean(value))), page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setReport(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applied, page, revision, options]);

  useEffect(()=>{if(currentSession && options?.sessions.some(s=>s.id===currentSession.id))setDraft(old=>old.sessionId?old:{...old,sessionId:currentSession.id});},[currentSession?.id,options]);

  function change(key, value) {
    setDraft((current) => ({ ...current, [key]: value, ...(key === "departmentId" ? { programmeId: "" } : {}) }));
    setApplied(null); setReport(null); setLoading(false); setError("");
  }
  const programmes = (options?.programmes || []).filter((item) => !draft.departmentId || item.departmentId === draft.departmentId);

  return <div className="admin-page academic-report-page"><header className="admin-header"><span className="eyebrow">Academic registry</span><h1>Academic reports</h1><p>Review actual institutional or assigned departmental enrolments, registration progress and published course/result counts. No financial, attendance or private contact records are shown here.</p></header>
    <ErrorToast message={optionError || error} />
    {!options ? <section className="form-panel"><p>{optionError ? "Academic reporting is available to administrators and currently appointed Heads of Department." : "Loading available academic reporting scopes…"}</p>{optionError && <button className="button secondary" type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}</section> : <><section className="form-panel">
      <h2>Report filters</h2><p>Access: {options.scope}. Select an academic session; other filters are optional. Summary counts include active admitted student accounts (excluding test records). Enrollment and registration counts refer to records, not charges or grades. Search filters only the student detail list.</p>
      <form className="student-form" onSubmit={(event) => { event.preventDefault(); setPage(1); setApplied({ ...draft }); }}>
        <fieldset className="student-field-grid">
          <label>Academic session<select value={draft.sessionId} required onChange={(event) => change("sessionId", event.target.value)}><option value="">Select session</option>{options.sessions.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}</select></label>
          <label>Department<select value={draft.departmentId} onChange={(event) => change("departmentId", event.target.value)}><option value="">All permitted departments</option>{options.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Programme<select value={draft.programmeId} onChange={(event) => change("programmeId", event.target.value)}><option value="">All permitted programmes</option>{programmes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Level<select value={draft.levelId} onChange={(event) => change("levelId", event.target.value)}><option value="">All levels</option>{options.levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Student search (optional)<input value={draft.search} maxLength={100} onChange={(event) => change("search", event.target.value)} placeholder="Name or student number" /></label>
        </fieldset><button type="submit" className="button primary" disabled={!draft.sessionId || loading}>{loading ? "Loading report…" : "Run report"}</button>
      </form>
    </section>
    {!report ? <p role="status">{loading ? "Preparing the selected report…" : error ? "Report could not be loaded." : "Select a session and run the report."}</p> : <>
      <section className="form-panel"><h2>Academic summary</h2>
        <div className="admin-stats">{[
          ["Student enrolments", report.summary.enrolments], ["Confirmed", report.summary.confirmed], ["Unconfirmed", report.summary.unconfirmed],
          ["Published courses", report.summary.publishedCourses], ["Published result batches", report.summary.publishedResultBatches]
        ].map(([label, count]) => <article className="stat-card" key={label}><strong>{count}</strong><span>{label}</span></article>)}</div>
        <h3>Course registration records</h3>{!report.summary.registrations.length ? <p>No course registrations in this selection.</p> :
          <div className="admin-list">{report.summary.registrations.map((record) => <article className="admin-list-item" key={record.status}><strong>{registrationLabel[record.status] || record.status}</strong><span>{record.count}</span></article>)}</div>}
      </section>
      <section className="form-panel"><h2>Programme and level cohorts</h2>{!report.cohorts.length ? <p>No student enrolments in this selection.</p> : <div className="admin-list">{report.cohorts.map((item) => <article className="admin-list-item" key={item.programmeId + ":" + item.levelId}><div><strong>{item.programme}</strong><span>{item.department} · {item.level}</span></div><div><strong>{item.enrolments} enrolments</strong><span>{item.confirmed} confirmed · {item.unconfirmed} unconfirmed</span></div></article>)}</div>}</section>
      <section className="form-panel"><h2>Academic student details</h2><p>These records are limited to your authorized academic scope and current filters. Personal contacts, passwords, admission documents, financial information and individual marks are not included.</p>
        {!report.students.length ? <p>No students match the selected filters.</p> : <div className="admin-list">{report.students.map((student) => <article className="admin-list-item" key={student.id}><div><strong>{student.student.application.fullName} · {student.student.application.studentNumber || "No student number"}</strong><span>{student.programme.department.name} · {student.programme.name} · {student.session.name} · {student.level.name}</span><small>{student.status === "CONFIRMED" ? "Confirmed" : "Unconfirmed"} academic enrolment</small></div><div><strong>Registrations</strong>{student.courseRegistrations.length ? student.courseRegistrations.map((registration) => <span key={registration.semester}>Semester {registration.semester}: {registrationLabel[registration.status] || registration.status}</span>) : <span>No registrations</span>}</div></article>)}</div>}
        <div className="portal-action-row"><button className="button secondary" type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(report.total / 25))} · {report.total} records</span><button className="button secondary" type="button" disabled={page * 25 >= report.total || loading} onClick={() => setPage((value) => value + 1)}>Next</button></div>
      </section>
    </>}
    </>}
  </div>;
}
