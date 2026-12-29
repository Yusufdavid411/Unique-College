import { useState } from "react";
import { Link } from "react-router-dom";
import { api, apiErrorMessage } from "../api/client.js";
import { portalPath } from "../api/portalLinks.js";
import AdminNotice from "./AdminNotice.jsx";
import "../styles/direct-student-admission.css";

const empty = { fullName: "", email: "", phoneNumber: "", reason: "", confirmed: false };

export default function DirectStudentAdmission({ options, defaults, onSaved }) {
  const [fields, setFields] = useState(empty);
  const [departmentId, setDepartmentId] = useState(defaults.departmentId || "");
  const [programmeId, setProgrammeId] = useState("");
  const [sessionId, setSessionId] = useState(defaults.sessionId === "unassigned" ? "" : defaults.sessionId || "");
  const [levelId, setLevelId] = useState(defaults.levelId || options?.levels.find(item=>item.isActive&&item.name.trim().toLowerCase()==="100 level")?.id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const change = (key, value) => setFields(previous => ({ ...previous, [key]: value, ...(key === "confirmed" ? {} : { confirmed: false }) }));
  const changeScope = setter => event => { setter(event.target.value); change("confirmed", false); };
  const departments = options?.departments.filter(item => item.isActive) || [];
  const programmes = options?.programmes.filter(item => item.isActive && item.department.isActive && item.department.id === departmentId) || [];
  const sessions = options?.sessions.filter(item => item.isActive) || [];
  const levels = options?.levels.filter(item => item.isActive) || [];
  const selectedProgramme=programmeId|| (programmes.length===1?programmes[0].id:"");
  const validScope = departments.some(item => item.id === departmentId) && programmes.some(item => item.id === selectedProgramme) && sessions.some(item => item.id === sessionId) && levels.some(item => item.id === levelId);
  async function submit(event) {
    event.preventDefault();
    if (busy || !fields.confirmed || !validScope) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/students/direct-admission", { ...fields, departmentId, programmeId:selectedProgramme, sessionId, levelId });
      const student = response.data.data;
      setCreated(student);
      setFields(empty);
      onSaved?.(student);
    } catch (failure) {
      setError(apiErrorMessage(failure, "The student could not be added. Check the details and try again."));
      change("confirmed", false);
    } finally { setBusy(false); }
  }
  if (created) {
    return <section className="direct-admission-success" aria-label="New student account credentials">
      <h3>Student added directly</h3><p>{created.name} is now admitted with confirmed academic details.</p>
      <AdminNotice>There is no submitted application, payment receipt or notification email for this direct admission.</AdminNotice>
      <dl className="direct-admission-credentials">
        <div><dt>Student number</dt><dd>{created.studentNumber}</dd></div>
        <div><dt>Student username</dt><dd>{created.portalUsername}</dd></div>
        <div><dt>Login email</dt><dd>{created.email}</dd></div>
        <div><dt>Initial password (shown once)</dt><dd><code>{created.initialPassword}</code></dd></div>
      </dl>
      <p>Give the email or student username and the initial password only to the verified student, through a secure private channel. The student can change their password in the Student Portal. This password is not retrievable after you dismiss it.</p>
      <div className="portal-form-actions">
        <button type="button" className="button primary" onClick={() => setCreated(null)}>Dismiss credentials</button>
        <Link className="button secondary" to={portalPath("/admin/students/" + created.id)}>Open student record</Link>
      </div>
    </section>;
  }
  return <form className="direct-admission-form" onSubmit={submit} aria-label="Direct student admission">
    <p>For students already admitted by the college, including offline admissions. This creates a student account and confirmed academic record without submitting an applicant form, verifying any payment, or sending an email.</p>
    <AdminNotice type="error">{error}</AdminNotice>
    <fieldset disabled={busy}>
      <div className="student-field-grid">
        <label>Student full name<input required minLength={2} maxLength={150} value={fields.fullName} autoComplete="off" onChange={event => change("fullName",event.target.value)} /></label>
        <label>Student email<input required type="email" maxLength={254} value={fields.email} autoComplete="off" onChange={event => change("email",event.target.value)} /></label>
        <label>Contact phone number<input required type="tel" minLength={7} maxLength={30} value={fields.phoneNumber} onChange={event => change("phoneNumber",event.target.value)} /></label>
        <label>Department<select aria-label="Admission department" required value={departmentId} onChange={event => { setDepartmentId(event.target.value); setProgrammeId(""); change("confirmed",false); }}><option value="">Choose a department</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Programme<select aria-label="Admission programme" required value={selectedProgramme} disabled={!departmentId || !programmes.length} onChange={changeScope(setProgrammeId)}><option value="">Choose programme</option>{programmes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Academic session<select aria-label="Admission academic session" required value={sessionId} onChange={changeScope(setSessionId)}><option value="">Choose academic session</option>{sessions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Level<select aria-label="Admission level" required value={levelId} onChange={changeScope(setLevelId)}><option value="">Choose level</option>{levels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      {departmentId&&!programmes.length&&<AdminNotice>No active enrolment programme for this department yet. In <Link to={portalPath("/admin/settings")+"?tab=academic"}>Settings → Academic setup</Link>, select Use for student enrolment for the department, then return here.</AdminNotice>}
      <label>Reason / institutional approval reference<textarea required minLength={5} maxLength={1000} value={fields.reason} onChange={event => change("reason",event.target.value)} /></label>
      <label className="direct-admission-confirm"><input type="checkbox" required checked={fields.confirmed} onChange={event => change("confirmed",event.target.checked)} /><span>I have verified the person's identity and the college has approved this exceptional admission for the selected academic assignment.</span></label>
      <div className="portal-form-actions"><button type="submit" className="button primary" disabled={busy || !fields.confirmed || !validScope}>{busy ? "Adding student…" : "Confirm direct admission"}</button></div>
    </fieldset>
  </form>;
}
