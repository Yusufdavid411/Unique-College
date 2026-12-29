import { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import AdminNotice from "./AdminNotice.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import "../styles/graduation-clearance.css";

const dateLabel = value => value ? new Date(value).toLocaleDateString("en-NG", { timeZone: "UTC" }) : "Not recorded";
const day = value => value ? value.slice(0, 10) : "";
const today = () => new Date().toISOString().slice(0, 10);
const dataOf = response => response.data.data;
const empty = { rows: [], total: 0, pageSize: 25 };
const statusLabel = record => record?.status === "PENDING" ? "Pending proposal" : record?.status === "RETURNED" ? "Proposal returned" : "Confirmed enrolment";

function ClearanceList({ filters, view, revision, enabled = true, onReview }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(empty);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setResult(empty);
    api.get("/graduation-clearance", { params: { ...filters, view, page }, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setResult(dataOf(response)); })
      .catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure, "Graduation records could not load.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, view, enabled, page, revision, retry]);
  if (!enabled) return null;
  const candidates = view === "candidates";
  return <div className="graduation-list">
    {error && <><AdminNotice type="error">{error}</AdminNotice><button type="button" className="button secondary" onClick={() => setRetry(value => value + 1)}>Retry</button></>}
    {!error && (loading ? <p role="status">Loading {candidates ? "confirmed students" : "cleared students"}…</p> : <>
      <p className="graduation-count">{result.total} {candidates ? "confirmed, not yet cleared" : "cleared"}</p>
      {result.rows.length ? <ul className="graduation-records">
        {result.rows.map(row => candidates ? <li key={row.id}>
          <div className="graduation-record-name">
            <strong>{row.student.name}</strong><small>{row.student.studentNumber || "Number not assigned"}</small>
            <span>{row.programme.name} · {row.level.name}</span>
            <small>{statusLabel(row.completion)}</small>
          </div>
          {row.completion?.status === "RETURNED" ? <small>Returned for correction. Review the revised proposal when submitted.</small> :
            <button type="button" className="button secondary" onClick={() => onReview(row)}>{row.completion?.status === "PENDING" ? "Review proposal" : "Clear student"}</button>}
        </li> : <li key={row.id}>
          <div className="graduation-record-name">
            <strong>{row.student.name}</strong><small>{row.student.studentNumber || "Number not assigned"}</small>
            <span>{row.programme.name} · {row.qualification}</span>
            <small>
              Cleared {dateLabel(row.completionDate)}
              {row.completionLevel ? ` · ${row.completionLevel.name}` : ""}
              {row.legacyDateMatch ? " · Historical date match" : !row.completionSession ? " · Session not recorded" : ""}
            </small>
          </div><span className="graduation-status" aria-label="Graduation status">Cleared</span>
        </li>)}
      </ul> : <p>{candidates ? "No confirmed students awaiting clearance match these filters." : "No cleared students match these filters."}</p>}
      {result.total > result.pageSize && <nav aria-label={candidates ? "Graduation candidate pages" : "Cleared student pages"} className="portal-form-actions">
        <button type="button" disabled={page <= 1} onClick={() => setPage(number => number - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(result.total / result.pageSize))}</span>
        <button type="button" disabled={page * result.pageSize >= result.total} onClick={() => setPage(number => number + 1)}>Next</button>
      </nav>}
    </>)}
  </div>;
}

function ReviewForm({ candidate, onClose, onSaved }) {
  const pending = candidate.completion?.status === "PENDING" ? candidate.completion : null;
  const confirm = useConfirmation();
  const formRef = useRef(null);
  useEffect(() => { formRef.current?.scrollIntoView({ block: "start" }); }, []);
  const [qualification, setQualification] = useState(pending?.qualification || "");
  const [completionDate, setCompletionDate] = useState(day(pending?.completionDate));
  const [basis, setBasis] = useState(pending?.reviewBasis || "");
  const [reviewNote, setReviewNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post("/graduation-clearance", {
        enrolmentId: candidate.id, studentId: candidate.studentId, programmeId: candidate.programmeId,
        sessionId: candidate.sessionId, departmentId: candidate.programme.department.id, levelId: candidate.levelId,
        enrolmentVersion: candidate.updatedAt, recordVersion: candidate.completion?.updatedAt || null,
        qualification, completionDate, reviewBasis: basis, reviewNote: pending ? reviewNote : basis, confirmed: true
      });
      onSaved("Graduation clearance recorded successfully.");
    } catch (failure) {
      setError(apiErrorMessage(failure, "The student could not be cleared. Refresh and review again."));
      setConfirmed(false);
    } finally { setBusy(false); }
  }
  async function returnProposal() {
    if (!pending || reviewNote.trim().length < 5 || busy || !await confirm({
      title: "Return graduation proposal?", message: "This sends the pending proposal back for correction. It does not clear the student or change their academic records.", confirmLabel: "Return proposal"
    })) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/academic-records/completion/${pending.id}/review`, { action: "RETURN", note: reviewNote, version: pending.updatedAt, institutionReviewed: true });
      onSaved("Proposal returned for correction.");
    } catch (failure) {
      setError(apiErrorMessage(failure, "The proposal could not be returned."));
    } finally { setBusy(false); }
  }
  return <form ref={formRef} className="form-panel graduation-review" onSubmit={submit} aria-label="Review graduation clearance">
    <h3>{pending ? "Review existing proposal" : "Confirm programme completion"}</h3>
    <p><strong>{candidate.student.name}</strong> · {candidate.programme.name}<br />{candidate.session.name} · {candidate.level.name}</p>
    <p>Only clear a student after the school confirms they have completed the programme and all required approvals. This records clearance without disabling their student account or changing grades.</p>
    <AdminNotice type="error">{error}</AdminNotice>
    <fieldset disabled={busy}>
      <label>Qualification<input required minLength={2} maxLength={150} value={qualification} readOnly={Boolean(pending)} onChange={event => setQualification(event.target.value)} /></label>
      <label>Completion date<input required type="date" max={today()} value={completionDate} readOnly={Boolean(pending)} onChange={event => setCompletionDate(event.target.value)} /></label>
      <label>{pending ? "Submitted review basis" : "School review basis / approval reference"}<textarea required minLength={5} maxLength={1000} value={basis} readOnly={Boolean(pending)} onChange={event => setBasis(event.target.value)} /></label>
      {pending && <label>Administrator review note<textarea required minLength={5} maxLength={1000} value={reviewNote} onChange={event => setReviewNote(event.target.value)} /></label>}
      <label className="graduation-check"><input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>I have reviewed the school’s records and confirm this student has completed the programme for the selected session.</span></label>
      <div className="portal-form-actions"><button className="button primary" disabled={!confirmed || busy} type="submit">{busy ? "Working…" : "Confirm clearance"}</button>{pending && <button className="button secondary" type="button" disabled={busy || reviewNote.trim().length < 5} onClick={returnProposal}>Return for correction</button>}<button className="button secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
    </fieldset>
  </form>;
}

function GraduationContent({ filters }) {
  const [candidate, setCandidate] = useState(null);
  const [revision, setRevision] = useState(0);
  const [clearedOpen, setClearedOpen] = useState(false);
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [notice, setNotice] = useState("");
  return <div className="graduation-clearance">
    <p>Choose a confirmed student and review their completion before clearing them. The selected Students session, department, level and search filters apply below.</p>
    <AdminNotice>{notice}</AdminNotice>
    {candidate ? <ReviewForm key={candidate.id} candidate={candidate} onClose={() => setCandidate(null)} onSaved={message => { setCandidate(null); setNotice(message); setRevision(value => value + 1); }} /> : null}
    <ClearanceList filters={filters} view="candidates" revision={revision} onReview={row => { setNotice(""); setCandidate(row); }} />
    <details className="settings-panel graduation-section" onToggle={event => setClearedOpen(event.currentTarget.open)}>
      <summary>Cleared / graduated students</summary>
      <ClearanceList filters={filters} view="cleared" revision={revision} enabled={clearedOpen} />
    </details>
    <details className="settings-panel graduation-section" onToggle={event => setLegacyOpen(event.currentTarget.open)}>
      <summary>Historical clearances without a recorded session</summary>
      <p>These older approved records cannot be uniquely connected to an academic session by their date. They are not assigned to this selected session or level. Department and search filters still apply.</p>
      <ClearanceList filters={filters} view="legacy" revision={revision} enabled={legacyOpen} />
    </details>
  </div>;
}

export default function GraduationClearancePanel({ sessionId, departmentId, levelId, search }) {
  if (!sessionId || sessionId === "unassigned") return <p>Choose an academic session to review graduation clearance.</p>;
  const filters = { sessionId, departmentId: departmentId || undefined, levelId: levelId || undefined, search: search || "" };
  return <GraduationContent key={[sessionId, departmentId, levelId, search].join("|")} filters={filters} />;
}
