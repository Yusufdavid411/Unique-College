import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import AdminNotice from "./AdminNotice.jsx";
import "../styles/admin-student-results.css";

const averageLabel = (average) => average?.value == null
  ? average?.reason || "Not yet available."
  : `${Number(average.value).toFixed(2)} / ${average.scaleMax}`;
const semesterLabel = (semester) => semester === 1 ? "First semester" : semester === 2 ? "Second semester" : `Semester ${semester}`;

function PublishedHistory({ applicationId }) {
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setHistory(null); setError("");
    api.get(`/students/${applicationId}/results`, { signal: controller.signal, notifyOnError: false })
      .then(({ data }) => { if (!controller.signal.aborted) setHistory(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure, "Published result history could not be loaded.")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applicationId, revision]);
  return <div className="admin-student-results-content">
    <p>Published and formally corrected results only. GPA and CGPA are shown only when complete published results and approved grading policies permit them. Earlier results remain in their actual academic session and level.</p>
    {loading && <p role="status">Loading published results…</p>}
    {error && <AdminNotice type="error">{error}</AdminNotice>}
    {!loading && <button type="button" className="button secondary" onClick={() => setRevision((n) => n + 1)}>{error ? "Retry" : "Refresh results"}</button>}
    {history && !history.programmes.length && <p>No confirmed academic assignment is available for result history.</p>}
    {history?.programmes.map(({ programme, rows, terms, cgpa }) => <section className="admin-result-programme" key={programme.id}>
      <h3>{programme.name}</h3><p>{programme.department.name}</p>
      <p><strong>Cumulative GPA (CGPA):</strong> {averageLabel(cgpa)} <small>Across confirmed assignments and approved registrations in this programme.</small></p>
      {!terms.length && <p>No published results are available for this programme.</p>}
      {terms.map((term) => {
        const termRows = rows.filter((row) => row.enrolmentId === term.enrolmentId && row.semester === term.semester);
        return <section className="admin-result-term" key={term.enrolmentId + ":" + term.semester}>
          <header className="student-section-heading">
            <div><h4>{term.session} · {term.level} · {semesterLabel(term.semester)}</h4><span><strong>Semester GPA:</strong> {averageLabel(term.gpa)}</span></div>
          </header>
          {term.pendingCount > 0 && <p role="status">{term.pendingCount} approved registration result{term.pendingCount === 1 ? " is" : "s are"} not yet published or cannot be matched to this term. Unavailable marks are not treated as zero.</p>}
          {!termRows.length ? <p>No published results for this semester.</p> : <div className="admin-result-rows">
            {termRows.map((row) => <article className="student-card admin-result-row" key={row.id}>
              <div><strong>{row.code} · {row.title}</strong><small>{row.creditUnits} credit units</small>{row.corrected && <span className="student-badge">Approved correction</span>}</div>
              <dl><div><dt>Score</dt><dd>{row.score} / 100</dd></div><div><dt>Grade</dt><dd>{row.grade ? row.grade.label : "Not available"}</dd></div>{row.grade && <div><dt>Grade points</dt><dd>{row.grade.points} / {row.grade.scaleMax}</dd></div>}</dl>
            </article>)}
          </div>}
        </section>;
      })}
    </section>)}
  </div>;
}

export default function AdminStudentResults({ applicationId }) {
  const [open, setOpen] = useState(false);
  // Do not request/expose sensitive academic marks until the administrator opens
  // the existing individual record's Results section.
  return <details className="student-card admin-student-results" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Results</summary>
    {open && <PublishedHistory key={applicationId} applicationId={applicationId} />}
  </details>;
}
