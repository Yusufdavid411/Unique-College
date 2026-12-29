import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, apiErrorMessage } from "../../api/client.js";
import { portalPath } from "../../api/portalLinks.js";
import { useCurrentAcademicSession, useAcademicCatalogueRevision } from "../../context/AcademicSessionContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { notify } from "../../api/notifications.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import ApplicationDownloads from "../../components/ApplicationDownloads.jsx";
import AdminStudentResults from "../../components/AdminStudentResults.jsx";
export default function AdminStudentRecord() {
  const { id } = useParams();
  const { user } = useAuth();
  const {session:currentSession}=useCurrentAcademicSession();
  const catalogueRevision=useAcademicCatalogueRevision();
  const [sessionOverride,setSessionId]=useState(null);
  const [departmentId,setDepartmentId]=useState("");
  const [programmeId,setProgrammeId]=useState("");
  const [record, setRecord] = useState(null);
  const [options, setOptions] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => { const controller = new AbortController(); setRecord(null); setError(""); Promise.all([api.get(`/students/${id}`, { signal: controller.signal }), api.get("/academic/options", { signal: controller.signal })]).then(([student, setup]) => { if (!controller.signal.aborted) { setRecord(student.data.data); setOptions(setup.data.data); } }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); }); return () => controller.abort(); }, [id, revision]);
  useEffect(()=>{const c=new AbortController();api.get("/academic/options",{signal:c.signal,notifyOnError:false}).then(({data})=>{if(!c.signal.aborted)setOptions(data.data);}).catch(()=>{});return()=>c.abort();},[catalogueRevision]);
  const sessionId=sessionOverride??(options?.sessions.some(item=>item.id===currentSession?.id&&item.isActive)?currentSession.id:"");
  const programmes=options?.programmes.filter(item=>item.isActive&&item.department.isActive&&(item.departmentId||item.department.id)===departmentId)||[];
  const selectedProgramme=programmeId||(programmes.length===1?programmes[0].id:"");

  async function assign(event) {
    event.preventDefault(); if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError("");
    try { await api.post(`/students/${id}/enrolments`, values); notify({ title: "Assignment saved", message: "The student can now review and confirm their academic details.", type: "info" }); setRevision((value) => value + 1); }
    catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <div className="admin-page admin-student-record"><Link to={portalPath(user.role === "STAFF" ? "/staff/registry" : "/admin/students")}>← Students</Link><ErrorToast message={error} />{!record ? <section className="form-panel"><p>{error ? "Student record unavailable." : "Loading student record…"}</p>{error && <button type="button" className="button" onClick={() => setRevision((value) => value + 1)}>Try again</button>}</section> : <><header className="admin-header"><span className="eyebrow">Student record</span><h1>{record.user.name}</h1><p>{record.application.studentNumber} · {record.user.email}</p>{record.application.admissionSource === "DIRECT" && <p><strong>Direct admission</strong>{record.application.directAdmissionReason ? ` · ${record.application.directAdmissionReason}` : ""}</p>}</header><section className="student-card"><h2>Academic assignments</h2>{record.application.admissionSession&&<p>Admission session: <strong>{record.application.admissionSession.name}</strong></p>}{!record.enrolments.length ? <p>No programme and level have been assigned.</p> : record.enrolments.map((entry) => <article key={entry.id} className="student-assignment-row"><strong>{entry.session.name} · {entry.programme.name}</strong><span>{entry.level.name} · {entry.status === "CONFIRMED" ? "Confirmed" : "Awaiting student confirmation"}</span></article>)}</section>{(user.role === "ADMIN" || user.permissions?.includes("students.manage")) && <form className="student-card student-form" onSubmit={assign}><h2>Assign academic details</h2><p>Existing confirmed records cannot be overwritten. An unconfirmed assignment in the selected session can be corrected.</p><fieldset disabled={busy} className="student-field-grid"><label>Department<select aria-label="Assignment department" required value={departmentId} onChange={e=>{setDepartmentId(e.target.value);setProgrammeId("");}}><option value="">Choose department</option>{options.departments.filter(item=>item.isActive).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Programme<select name="programmeId" required value={selectedProgramme} disabled={!departmentId||!programmes.length} onChange={e=>setProgrammeId(e.target.value)}><option value="">Choose programme</option>{programmes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Session<select name="sessionId" required value={sessionId} onChange={event=>setSessionId(event.target.value===currentSession?.id?null:event.target.value)}><option value="">Choose session</option>{options.sessions.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Level<select name="levelId" required defaultValue={options.levels.find(item=>item.isActive&&item.name.trim().toLowerCase()==="100 level")?.id||""}><option value="">Choose level</option>{options.levels.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></fieldset>{departmentId&&!programmes.length&&<p>Set up the department for student enrolment in Academic Settings before assigning it.</p>}<div><button type="submit" className="button" disabled={busy||!selectedProgramme||!sessionId}>{busy ? "Saving…" : "Save assignment"}</button></div>{user.role === "ADMIN" ? <Link to={portalPath("/admin/settings")+"?tab=academic"}>Manage official academic options</Link> : <p>Ask the administrator to configure missing official academic options.</p>}</form>}{user.role === "ADMIN" && <AdminStudentResults key={id} applicationId={id} />}<details className="student-card"><summary>Admission documents and receipts</summary><ApplicationDownloads application={record.application} /></details><details className="student-card"><summary>Contact record</summary><dl className="student-definition-grid"><div><dt>Phone</dt><dd>{record.phoneNumber || "Not recorded"}</dd></div><div><dt>Address</dt><dd>{record.address || "Not recorded"}</dd></div><div><dt>Next of kin</dt><dd>{record.guardianName || "Not recorded"}</dd></div><div><dt>Next-of-kin phone</dt><dd>{record.guardianPhone || "Not recorded"}</dd></div></dl></details></>}</div>;
}
