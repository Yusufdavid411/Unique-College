import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";

export default function ResultCorrections({ record, onChange }) {
  const confirm = useConfirmation();
  const [review, setReview] = useState(null);
  const [entryId, setEntryId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = record.batch.entries.find(item => item.id === entryId);
  const studentName = id => record.students.find(item => item.id === id)?.name || "Registered student";
  useEffect(() => {
    const controller = new AbortController();
    api.get(`/academic-records/courses/${record.course.id}/corrections`, { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setReview(data.data); }).catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [record.course.id]);
  async function propose(event) {
    event.preventDefault(); if (busy || !selected) return;
    const form = new FormData(event.currentTarget);
    if (!await confirm({ title: "Propose a formal correction?", message: "The published result remains unchanged until the department and general examination officers approve.", confirmLabel: "Submit for review" })) return;
    setBusy(true); setError("");
    try {
      const policy = record.gradingPolicy;
      await api.post(`/academic-records/results/${entryId}/corrections`, { expectedScore: Number(selected.score), expectedCorrectionId: selected.correctionVersion || null, reason: form.get("reason"), ...(policy ? { componentScores: policy.components.map(({ name }, i) => ({ name, score: Number(form.get("part-" + i)) })) } : { score: Number(form.get("score")) }) });
      onChange();
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function transition(event, item) {
    event.preventDefault(); if (busy) return;
    const fields = new FormData(event.currentTarget), action = fields.get("action");
    if (!await confirm({ title: action === "APPLY" ? "Apply this corrected result?" : "Move the correction?", message: "The original result and audit history will remain on record.", confirmLabel: "Confirm" })) return;
    setBusy(true); setError("");
    try {
      await api.post(`/academic-records/corrections/${item.id}/transition`, { action, note: fields.get("note"), version: item.updatedAt }); onChange();
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <details className="settings-panel"><summary>Formal result corrections</summary><ErrorToast message={error} />
    <p>Published scores cannot be overwritten. A correction must pass the HOD, departmental and general examination review chain.</p>
    {!review ? <p role="status">Loading correction history…</p> : <>
      {review.canPropose && <form className="student-form" onSubmit={propose}>
        <label>Published student result<select required value={entryId} disabled={busy} onChange={event => setEntryId(event.target.value)}><option value="">Select a student</option>{record.batch.entries.map(entry => <option key={entry.id} value={entry.id}>{studentName(entry.registrationItemId)} · {entry.score}/100</option>)}</select></label>
        {selected && <fieldset key={entryId} disabled={busy} className="student-form"><legend>Proposed correction</legend>
          {record.gradingPolicy ? record.gradingPolicy.components.map((part, i) => <label key={part.name}>{part.name} · {part.weight}%<input name={"part-" + i} type="number" min={0} max={100} step="0.01" required defaultValue={selected.componentScores?.find(item => item.name === part.name)?.score ?? ""} /></label>) : <label>Corrected score out of 100<input name="score" type="number" min={0} max={100} step="0.01" required defaultValue={selected.score} /></label>}
          <label>Reason / evidence reference<textarea name="reason" minLength={5} maxLength={1000} required /></label><button className="button primary" type="submit" disabled={busy}>Propose correction</button>
        </fieldset>}
      </form>}
      {review.corrections.map(item => <article className="student-card" key={item.id}>
        <h3>{studentName(item.entry.registrationItemId)}</h3><p>{item.oldScore} → {item.newScore} · {item.status.replaceAll("_"," ")}</p><p>{item.reason}</p>
        {item.componentScores?.length > 0 && <ul>{item.componentScores.map(part => <li key={part.name}>{part.name}: {part.score}/100</li>)}</ul>}
        {item.action && <form className="student-form" onSubmit={event => transition(event, item)}><label>Review action<select name="action"><option value={item.action}>{item.action === "APPLY" ? "Approve and apply correction" : "Forward to general exam officer"}</option><option value="RETURN">Return to HOD</option></select></label><label>Review note<textarea name="note" maxLength={1000} placeholder="Required when returning" /></label><button className="button primary" disabled={busy} type="submit">Confirm decision</button></form>}
        <details><summary>Approval history</summary>{item.history.map((step,i) => <p key={i}>{step.action} · {new Date(step.at).toLocaleString("en-NG")}{step.note ? " · " + step.note : ""}</p>)}</details>
      </article>)}{review.corrections.length === 0 && <p>No corrections have been recorded for this course.</p>}
    </>}
  </details>;
}
