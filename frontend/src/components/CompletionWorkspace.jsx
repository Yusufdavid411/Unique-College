import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";

export default function CompletionWorkspace({ embedded = false }) {
  const { user } = useAuth();
  const confirm = useConfirmation();
  const [programmes, setProgrammes] = useState([]);
  const [programmeId, setProgrammeId] = useState("");
  const [record, setRecord] = useState(null);
  const [studentId, setStudentId] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/academic-records/completion/programmes", { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setProgrammes(data.data); }).catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setRecord(null); setStudentId("");
    if (programmeId) api.get("/academic-records/completion", { params: { programmeId, query }, signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setRecord(data.data); }).catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [programmeId, query, revision]);
  const selected = record?.records.find(item => item.studentId === studentId);
  async function propose(event) {
    event.preventDefault(); if (busy) return;
    const fields = new FormData(event.currentTarget); setBusy(true); setError("");
    try {
      await api.put("/academic-records/completion", { programmeId, studentId, qualification: fields.get("qualification"), completionDate: fields.get("completionDate"), reviewBasis: fields.get("reviewBasis"), version: selected?.updatedAt || null });
      setRevision(value => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function review(event, item) {
    event.preventDefault(); if (busy) return;
    const fields = new FormData(event.currentTarget), action = fields.get("action");
    if (!await confirm({ title: action === "APPROVE" ? "Confirm reviewed programme completion?" : "Return completion proposal?", message: "The institution is responsible for checking its graduation and qualification requirements. No eligibility is automatically decided by the portal.", confirmLabel: "Confirm decision" })) return;
    setBusy(true); setError("");
    try {
      await api.post(`/academic-records/completion/${item.id}/review`, { action, note: fields.get("note"), version: item.updatedAt, institutionReviewed: true });
      setRevision(value => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <section className="form-panel">
    {!embedded ? <header className="admin-header"><h1>Programme completion</h1></header> : <h2>Graduation & programme completion</h2>}
    <p>Only confirmed students in the assigned programme are shown. Completion requires the school's manual verification; no grade, fee, attendance threshold or eligibility is guessed.</p>
    <ErrorToast message={error} /><label>Programme<select value={programmeId} disabled={busy} onChange={event => { setProgrammeId(event.target.value); setSearch(""); setQuery(""); }}><option value="">Choose programme</option>{programmes.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
    {programmeId && <form className="student-form" onSubmit={event => { event.preventDefault(); setQuery(search); }}><label>Find student by name or number<input value={search} onChange={event => setSearch(event.target.value)} /></label><button className="button secondary" type="submit" disabled={busy}>Search candidates</button></form>}
    {record && <><form className="student-form" onSubmit={propose}>
      <label>Confirmed student<select value={studentId} onChange={event => setStudentId(event.target.value)} required disabled={busy}><option value="">Choose student</option>{record.candidates.filter(item => !record.records.some(row => row.studentId === item.id && row.status !== "RETURNED")).map(item => <option value={item.id} key={item.id}>{item.user.name} · {item.application.studentNumber}</option>)}</select></label>
      <small>Up to 200 matching confirmed students. Search to find a specific student.</small>
      {studentId && <fieldset className="student-form" key={studentId} disabled={busy}>
        <label>Institution-approved qualification<input name="qualification" maxLength={150} required defaultValue={selected?.qualification || ""} /></label>
        <label>Actual completion date<input name="completionDate" type="date" required defaultValue={selected?.completionDate?.slice(0,10) || ""} /></label>
        <label>School review basis / evidence reference<textarea name="reviewBasis" minLength={5} maxLength={1000} required defaultValue={selected?.reviewBasis || ""} /></label>
        <button className="button primary" disabled={busy}>Submit completion proposal</button>
      </fieldset>}
    </form>
    <h3>Completion records</h3>{record.records.map(item => <article key={item.id} className="student-card">
      <h4>{item.student.user.name} · {item.student.application.studentNumber}</h4><p>{item.qualification} · {item.completionDate.slice(0,10)} · {item.status}</p><p>{item.reviewBasis}</p>{item.reviewNote && <p>Review: {item.reviewNote}</p>}
      {item.status === "PENDING" && user.role === "ADMIN" && <form className="student-form" onSubmit={event => review(event, item)}><label>Decision<select name="action"><option value="APPROVE">Approve institutional completion</option><option value="RETURN">Return for review</option></select></label><label>School decision / reference<textarea required minLength={5} maxLength={1000} name="note" /></label>
        <label className="check-field"><input required type="checkbox" /> I confirm the school has reviewed the actual requirements.</label>
        <button className="button primary" type="submit" disabled={busy}>Record reviewed decision</button></form>}
    </article>)}{!record.records.length && <p>No completion records for this programme.</p>}</>}
  </section>;
}
