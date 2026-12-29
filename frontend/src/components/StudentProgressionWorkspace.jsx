import {useCurrentAcademicSession} from "../context/AcademicSessionContext.jsx";
import { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { ErrorToast } from "./ToastNotifications.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import "../styles/student-progression.css";

const emptyReview = { departmentId: "", sourceSessionId: "", programmeId: "", levelId: "", search: "" };
const emptyHistory = { departmentId: "", targetSessionId: "", levelId: "", outcome: "", search: "" };
const compact = (filters) => Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ""));
const nextSession = (sessions, sourceId) => {
  const source = sessions.find((session) => session.id === sourceId);
  if (!source?.isActive) return null;
  const next = sessions.find((session) => session.isActive && new Date(session.startsAt) > new Date(source.startsAt));
  return next && new Date(next.startsAt) >= new Date(source.endsAt) ? next : null;
};
const describeOutcome = (outcome) => outcome === "PROMOTE" ? "Promoted" : "Repeat level";
const sessionLabel = (session) => session.name + (session.isActive ? "" : " (inactive)");
const timeLabel = (value) => new Date(value).toLocaleString("en-NG");

function PageBar({ result, page, setPage, loading }) {
  return <div className="portal-action-row">
    <button className="button secondary" disabled={page <= 1 || loading} type="button" onClick={() => setPage((n) => n - 1)}>Previous</button>
    <span>Page {page} of {Math.max(1, Math.ceil(result.total / 25))} · {result.total} records</span>
    <button className="button secondary" disabled={page * 25 >= result.total || loading} type="button" onClick={() => setPage((n) => n + 1)}>Next</button>
  </div>;
}

/** mode="hod" gives a scoped human decision workspace plus history; mode="history" is read-only administration. */
export default function StudentProgressionWorkspace({ mode = "history", scopeFilters = null }) {
  const canReview = mode === "hod";
  const {session:currentSession}=useCurrentAcademicSession();
  const initialPeriodApplied=useRef(false);
  const [tab, setTab] = useState(canReview ? "review" : "history");
  const [options, setOptions] = useState(null);
  const [review, setReview] = useState(()=>({...emptyReview,...(canReview&&scopeFilters?{departmentId:scopeFilters.departmentId||"",sourceSessionId:scopeFilters.sessionId||"",levelId:scopeFilters.levelId||"",search:scopeFilters.search||""}:{})}));
  const [history, setHistory] = useState(()=>({...emptyHistory,...(scopeFilters?{targetSessionId:scopeFilters.sessionId||"",departmentId:scopeFilters.departmentId||"",levelId:scopeFilters.levelId||"",search:scopeFilters.search||""}:{})}));
  const [applied, setApplied] = useState(()=>canReview?null:scopeFilters?compact({targetSessionId:scopeFilters.sessionId,departmentId:scopeFilters.departmentId||"",levelId:scopeFilters.levelId||"",search:scopeFilters.search||""}):{});
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [optionRevision, setOptionRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState(null);
  const [academic, setAcademic] = useState(null);
  const [academicError, setAcademicError] = useState("");
  const [outcome, setOutcome] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirmation();

  useEffect(() => {
    const controller = new AbortController();
    api.get("/progression/options", { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setOptions(data.data);
      if (canReview && data.data.departments.length === 1) setReview((old) => ({ ...old, departmentId: data.data.departments[0].id }));
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [optionRevision, canReview]);

  useEffect(() => {
    if (!options || applied === null) return;
    const controller = new AbortController();
    setLoading(true); setResult(null);
    api.get(tab === "review" ? "/progression/candidates" : "/progression/history", { params: { ...applied, page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setResult(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [options, applied, tab, page, revision]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setAcademic(null); setAcademicError("");
    api.get("/department-students/" + selected.id, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setAcademic(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setAcademicError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [selected]);

  function resetDecision() { setSelected(null); setAcademic(null); setAcademicError(""); setOutcome(""); setReason(""); setConfirmed(false); }
  function switchTab(value) { setTab(value); setApplied(value === "history" ? {} : null); setPage(1); setResult(null); setError(""); setNotice(""); resetDecision(); }
  function startReview(entry) {
    resetDecision(); setSelected(entry);
    window.requestAnimationFrame(() => document.getElementById("student-progression-decision")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  function submitFilters(event) {
    event.preventDefault();
    setPage(1); setResult(null); setError(""); resetDecision();
    setApplied(tab === "review" ? compact({ ...review, targetSessionId: destination?.id || "" }) : compact(history));
  }
  useEffect(()=>{if(scopeFilters||!currentSession||!options||initialPeriodApplied.current)return;initialPeriodApplied.current=true;
    if(canReview){if(nextSession(options.sessions,currentSession.id))setReview(old=>old.sourceSessionId?old:{...old,sourceSessionId:currentSession.id});}
    else if(options.sessions.some(item=>item.id===currentSession.id)){setHistory(old=>({...old,targetSessionId:currentSession.id}));setApplied({targetSessionId:currentSession.id});}
  },[currentSession?.id,options,canReview]);
  const destination = options ? nextSession(options.sessions, review.sourceSessionId) : null;
  const targetLevel = outcome === "PROMOTE" ? selected?.nextLevel : selected?.level;

  async function decide(event) {
    event.preventDefault();
    if (busy || !selected || !academic || !confirmed || !targetLevel || !reason.trim() || !result?.targetSession) return;
    const destinationSession = result.targetSession;
    if (!await confirm({
      title: outcome === "PROMOTE" ? "Confirm promotion?" : "Confirm repeat decision?",
      message: `Confirm ${selected.student.name} for ${destinationSession.name} at ${targetLevel.name}. A new confirmed academic enrolment will be created. The previous record and its results remain unchanged; this recorded decision cannot be overwritten.`,
      confirmLabel: outcome === "PROMOTE" ? "Confirm promotion" : "Confirm repeat"
    })) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api.post("/progression/decisions", {
        sourceEnrolmentId: selected.id, sourceVersion: selected.updatedAt,
        targetSessionId: destinationSession.id, targetLevelId: targetLevel.id,
        ruleVersion: outcome === "PROMOTE" ? selected.nextLevel.ruleVersion : null,
        outcome, reason: reason.trim(), confirmed: true
      });
      setNotice(`${selected.student.name}: ${describeOutcome(outcome)} in ${destinationSession.name}. The student's new enrolment is confirmed.`);
      resetDecision(); setPage(1); setRevision((n) => n + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }

  return <div className="admin-page progression-workspace">
    <header className="admin-header">{!scopeFilters&&<span className="eyebrow">Academic progression</span>}{scopeFilters?<h3>{canReview?"Promote or repeat students":"Promotion history"}</h3>:<h1>{canReview ? "Student progression" : "Student progression history"}</h1>}<p>{canReview ? "Review each student's confirmed prior-session record and make an explicit promotion or repeat decision for the next session. Existing records remain unchanged." : "Review confirmed HOD promotion and repeat decisions. Filter by destination session, department, level or outcome; history is read-only."}</p></header>
    <ErrorToast message={error || academicError} />
    {notice && <p role="status" className="admin-feedback">{notice}</p>}
    {canReview && <div className="portal-action-row"><button type="button" aria-pressed={tab === "review"} className={`button ${tab === "review" ? "primary" : "secondary"}`} disabled={busy} onClick={() => switchTab("review")}>Review students</button><button type="button" aria-pressed={tab === "history"} className={`button ${tab === "history" ? "primary" : "secondary"}`} disabled={busy} onClick={() => switchTab("history")}>Progression history</button></div>}
    {!options ? <section className="form-panel"><p>{error ? "Unable to load your authorised academic scope." : "Loading progression options…"}</p>{error && <button className="button secondary" type="button" onClick={() => { setError(""); setOptionRevision((n) => n + 1); }}>Retry</button>}</section> : tab === "review" ? <>
      <section className="form-panel">
        <h2>Select prior-session cohort</h2>
        <form className="student-form" onSubmit={submitFilters}>
          <fieldset className="student-field-grid" disabled={busy}>
            <label>Department<select required value={review.departmentId} onChange={(e) => setReview({ ...review, departmentId: e.target.value, programmeId: "" })}><option value="">Choose department</option>{options.departments.filter((item) => item.isActive).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            <label>Source academic session<select required value={review.sourceSessionId} onChange={(e) => setReview({ ...review, sourceSessionId: e.target.value })}><option value="">Choose prior session</option>{options.sessions.filter((item) => item.isActive).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            <label>Next academic session<input readOnly value={destination?.name || ""} placeholder="Next session not configured" /></label>
            <label>Programme<select value={review.programmeId} onChange={(e) => setReview({ ...review, programmeId: e.target.value })}><option value="">All programmes</option>{options.programmes.filter((item) => item.departmentId === review.departmentId && item.isActive).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            <label>Current level<select value={review.levelId} onChange={(e) => setReview({ ...review, levelId: e.target.value })}><option value="">All levels</option>{options.levels.filter((item) => item.isActive).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            <label>Student search<input value={review.search} maxLength={100} onChange={(e) => setReview({ ...review, search: e.target.value })} placeholder="Name or student number" /></label>
          </fieldset>
          {review.sourceSessionId && !destination && <p>No active later non-overlapping session has been configured. Contact the registry.</p>}
          <button className="button primary" type="submit" disabled={!destination || !review.departmentId || loading || busy}>Load students for review</button>
        </form>
      </section>
      {!result ? <p role="status">{loading ? "Loading eligible source enrolments…" : "Select a department and prior session to review students."}</p> : <section className="form-panel">
        <h2>Pending HOD review</h2><p>Next session: <strong>{result.targetSession.name}</strong>. Only confirmed, admitted, active students without an existing later enrolment are listed. An unavailable promotion means no approved next level is configured.</p>
        {!result.items.length && <p>No students are awaiting a decision in this selection.</p>}
        <div className="admin-list">{result.items.map((entry) => <article className="admin-list-item" key={entry.id}>
          <div><strong>{entry.student.name}</strong><span>{entry.student.studentNumber || "No student number"} · {entry.programme.name}</span><span>Current: {entry.level.name} · {entry.session.name}</span><small>Promotion target: {entry.nextLevel?.name || "Not configured"}</small></div>
          <button type="button" className="button secondary" disabled={busy} onClick={() => startReview(entry)}>Review & decide</button>
        </article>)}</div>
        <PageBar result={result} page={page} setPage={(update) => { resetDecision(); setPage(update); }} loading={loading || busy} />
      </section>}
      {selected && <section id="student-progression-decision" className="form-panel progression-review">
        <h2>Review {selected.student.name}</h2><p>{selected.student.studentNumber || "No student number"} · {selected.programme.name} · {selected.level.name} · {selected.session.name}</p>
        {!academic ? <p role="status">{academicError ? "Unable to load the student's academic record. Close and review again." : "Loading course registrations, published results and attendance…"}</p> : <>
          <h3>Prior-session academic records</h3>
          {!academic.courseRegistrations.length && <p>No course registration records in this enrolment. Verify the official results and school policy before deciding.</p>}
          {academic.courseRegistrations.map((registration) => <div key={registration.id} className="progression-record">
            <strong>Semester {registration.semester} · {registration.status}</strong>
            {registration.items.map((course) => <div key={course.id}><span>{course.code} · {course.title}</span><small>{course.results.length ? course.results.map((result) => [result.score, result.grade, result.corrected && "Corrected"].filter((entry) => entry !== null && entry !== false).join(" · ")).join("; ") : "No published result"}{Object.entries(course.attendance || {}).length ? " · Attendance: " + Object.entries(course.attendance).map(([status, count]) => `${status} ${count}`).join(", ") : ""}</small></div>)}
          </div>)}
          <form className="student-form" onSubmit={decide}>
            <fieldset disabled={busy} className="progression-choice"><legend>HOD decision (no automatic pass/fail rule)</legend>
              <label className="check-field"><input type="radio" name="outcome" required checked={outcome === "PROMOTE"} onChange={() => { setOutcome("PROMOTE"); setConfirmed(false); }} disabled={!selected.nextLevel} /> Promote to {selected.nextLevel?.name || "unavailable — next level not configured"}</label>
              <label className="check-field"><input type="radio" name="outcome" required checked={outcome === "REPEAT"} onChange={() => { setOutcome("REPEAT"); setConfirmed(false); }} /> Repeat {selected.level.name} in {result?.targetSession.name}</label>
              <label>Decision reason<textarea rows="4" required maxLength={1000} value={reason} onChange={(e) => { setReason(e.target.value); setConfirmed(false); }} /></label>
              <label className="check-field"><input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I reviewed the student's records and confirm this decision. No prior enrolment or result will be changed.</label>
            </fieldset>
            <div className="portal-action-row"><button className="button primary" type="submit" disabled={busy || !outcome || !targetLevel || !confirmed || !reason.trim()}>{busy ? "Confirming…" : "Confirm decision"}</button><button className="button secondary" type="button" disabled={busy} onClick={resetDecision}>Cancel review</button></div>
          </form>
        </>}
        {!academic && <button className="button secondary" type="button" onClick={resetDecision}>Close review</button>}
      </section>}
    </> : <>
      <section className="form-panel"><h2>History filters</h2><form className="student-form" onSubmit={submitFilters}>
        <fieldset className="student-field-grid">
          {!scopeFilters&&<><label>Destination academic session<select value={history.targetSessionId} onChange={(e) => setHistory({ ...history, targetSessionId: e.target.value })}><option value="">All sessions</option>{options.sessions.map((item) => <option key={item.id} value={item.id}>{sessionLabel(item)}</option>)}</select></label>
          <label>Department<select value={history.departmentId} onChange={(e) => setHistory({ ...history, departmentId: e.target.value })}><option value="">All permitted departments</option>{options.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Destination level<select value={history.levelId} onChange={(e) => setHistory({ ...history, levelId: e.target.value })}><option value="">All levels</option>{options.levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          </>}<label>Decision outcome<select value={history.outcome} onChange={(e) => setHistory({ ...history, outcome: e.target.value })}><option value="">All decisions</option><option value="PROMOTE">Promoted</option><option value="REPEAT">Repeat level</option></select></label>
          <label>Student search<input value={history.search} maxLength={100} onChange={(e) => setHistory({ ...history, search: e.target.value })} placeholder="Name or student number" /></label>
        </fieldset><button className="button primary" type="submit" disabled={loading}>Apply filters</button>
      </form></section>
      {!result ? <p role="status">{loading ? "Loading progression history…" : "No history loaded."}</p> : <section className="form-panel"><h2>Confirmed progression decisions</h2>
        {!result.items.length && <p>No recorded progression decisions match the filters.</p>}
        <div className="admin-list">{result.items.map((decision) => <article className="admin-list-item" key={decision.id}><div>
          <strong>{decision.sourceEnrolment.student.name} · {decision.sourceEnrolment.student.studentNumber || "No student number"}</strong>
          <span>{decision.sourceEnrolment.programme.department.name} · {decision.sourceEnrolment.programme.name}</span>
          <span>{decision.sourceEnrolment.session.name} · {decision.sourceEnrolment.level.name} → {decision.targetEnrolment.session.name} · {decision.targetEnrolment.level.name}</span>
          <small>{describeOutcome(decision.outcome)} · Confirmed by {decision.deciderName} on {timeLabel(decision.decidedAt)}</small>
          <span>Decision reason: {decision.reason}</span>
        </div><strong>{describeOutcome(decision.outcome)}</strong></article>)}</div><PageBar result={result} page={page} setPage={setPage} loading={loading} />
      </section>}
    </>}
  </div>;
}
