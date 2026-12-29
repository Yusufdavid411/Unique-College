import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useCurrentAcademicSession, useAcademicCatalogueRevision } from "../context/AcademicSessionContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";
import AcademicOperations from "./AcademicOperations.jsx";

const responsibilityLabels = { HOD: "Head of Department", DEPARTMENT_EXAM_OFFICER: "Department exam officer", GENERAL_EXAM_OFFICER: "General exam officer" };

export default function AcademicWorkspace({ mode = "all" }) {
  const { user } = useAuth();
  const {session:currentSession,semester:currentSemester,loading:periodLoading}=useCurrentAcademicSession();
  const catalogueRevision=useAcademicCatalogueRevision();
  const [manualSession,setManualSession]=useState(false);
  const confirm = useConfirmation();
  const admin = user.role === "ADMIN";
  const showAppointments = mode === "all" || mode === "appointments";
  const showSubjects = mode === "all" || mode === "subjects";
  const showOperations = mode === "all" || mode === "operations";
  const [options, setOptions] = useState(null);
  const [filter, setFilter] = useState({ departmentId: "", sessionId: "", levelId: "" });
  const [courses, setCourses] = useState([]);
  const [semester,setSemester]=useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [responsibility, setResponsibility] = useState("HOD");
  const missingAcademicRecords = options ? [["departments","departments"],["programmes","programmes"],["sessions","academic sessions"],["levels","levels"]].filter(([key])=>!options[key]?.some(item=>item.isActive)).map(([,label])=>label) : [];
  const sessionCount=options?.sessions.find(item=>item.id===filter.sessionId)?.semesterCount||2;
  const inheritedSemester=filter.sessionId===currentSession?.id&&currentSemester?String(currentSemester):"";
  const rawSemester=semester??inheritedSemester;
  const selectedSemester=rawSemester==="2"&&sessionCount===1?"":rawSemester;
  const visibleCourses=courses.filter(course=>!selectedSemester||course.semester===Number(selectedSemester));
  const availableProgrammes = (options?.programmes || []).filter(item=>item.departmentId===filter.departmentId && item.isActive);
  const canManage = admin || options?.appointments.some((item) => item.isActive && item.responsibility === "HOD" && item.departmentId === filter.departmentId);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/academic-work/workspace", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setOptions(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision,catalogueRevision]);
  useEffect(()=>{
    if(!manualSession&&!periodLoading&&options){const id=options.sessions.some(item=>item.id===currentSession?.id)?currentSession.id:"";setFilter(old=>old.sessionId===id?old:{...old,sessionId:id});}
  },[currentSession?.id,options,manualSession,periodLoading]);
  useEffect(() => {
    const controller = new AbortController();
    setCourses([]);
    if (!showSubjects || !Object.values(filter).every(Boolean)) return () => controller.abort();
    setLoading(true);
    api.get("/academic-work/courses", { params: filter, signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setCourses(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filter, revision, showSubjects]);

  async function mutate(endpoint, method, data, form) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api.request({ url: endpoint, method, data, timeout: 60000 });
      form?.reset();
      setRevision((value) => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function endAppointment(item) {
    if (busy || !await confirm({ title: "End this appointment?", message: `Remove ${item.staff.name}'s ${responsibilityLabels[item.responsibility]} responsibility? Their login and audit history remain.`, confirmLabel: "End appointment", danger: true })) return;
    await mutate(`/academic-work/appointments/${item.id}`, "DELETE");
  }
  async function replaceAppointment(event, item) {
    event.preventDefault();
    const staffId = new FormData(event.currentTarget).get("staffId");
    if (!staffId || busy) return;
    const next = options.staff.find((member) => member.id === staffId);
    if (!next || !await confirm({
      title: "Transfer academic responsibility?",
      message: `Transfer ${responsibilityLabels[item.responsibility]} for ${item.department?.name || "the school"} from ${item.staff.name} to ${next.name}? Existing student records and historical actions remain. Old role access ends, and a new HOD profile will need approval in Leadership.`,
      confirmLabel: "Transfer responsibility"
    })) return;
    await mutate(`/academic-work/appointments/${item.id}/replace`, "POST", { staffId });
  }
  function addAppointment(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.departmentId = responsibility === "GENERAL_EXAM_OFFICER" ? null : data.departmentId;
    mutate("/academic-work/appointments", "POST", data);
  }
  function addCourse(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    mutate("/academic-work/courses", "POST", { ...data, ...filter, semester: Number(data.semester), creditUnits: Number(data.creditUnits) }, form);
  }
  return <div className="school-settings">
    <ErrorToast message={error} />
    {!options ? <section className="form-panel"><p>Loading academic responsibilities…</p>{error && <button className="button secondary" type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}</section> : <>
      {showAppointments && <section className="form-panel"><h2>Academic responsibilities</h2>
        {admin && <form className="student-form" onSubmit={addAppointment}>
          <fieldset className="student-field-grid" disabled={busy}>
            <label>Staff member<select name="staffId" required defaultValue=""><option value="">Select staff</option>{options.staff.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Responsibility<select name="responsibility" value={responsibility} onChange={(event) => setResponsibility(event.target.value)}>{Object.entries(responsibilityLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            {responsibility !== "GENERAL_EXAM_OFFICER" && <label>Department<select name="departmentId" required defaultValue=""><option value="">Select department</option>{options.departments.filter((item) => item.isActive).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
          </fieldset>
          <div><button className="button primary" disabled={busy} type="submit">Assign responsibility</button></div>
        </form>}
        <div className="admin-list">{options.appointments.filter((item) => item.isActive).map((item) => <article key={item.id} className="admin-list-item">
          <div><strong>{item.staff.name}</strong><span>{responsibilityLabels[item.responsibility]} · {item.department?.name || "School-wide"}</span></div>
          {admin && <div>
            <form onSubmit={(event) => replaceAppointment(event, item)}>
              <label>Replace with<select name="staffId" required defaultValue="" disabled={busy}><option value="">Select new staff</option>{options.staff.filter((member) => member.id !== item.staff.id).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
              <button className="button secondary" disabled={busy} type="submit">Transfer</button>
            </form>
            <button className="button secondary" type="button" disabled={busy} onClick={() => endAppointment(item)}>End appointment</button>
          </div>}
        </article>)}</div>
        {!options.appointments.some((item) => item.isActive) && <p>No responsibilities assigned.</p>}
      </section>}
      {(showSubjects || showOperations) && <section className="form-panel"><h2>{showSubjects ? "Department subjects" : "Registrations and results"}</h2>
        {missingAcademicRecords.length>0 && <p role="status">{admin ? "Before adding subjects, configure active " : "Ask your administrator to configure active "} {missingAcademicRecords.join(", ")} {admin ? "in Settings → Academic setup." : "in Academic setup."} No academic session, level or subject is created automatically.</p>}
        <div className="student-field-grid">
          {[["departmentId", "Department", options.departments], ["sessionId", "Academic session", options.sessions], ["levelId", "Level", options.levels]].map(([key, label, items]) => <label key={key}>{label}<select aria-label={label} value={filter[key]} disabled={busy} onChange={(event) => {if(key==="sessionId"){setManualSession(event.target.value!==currentSession?.id);setSemester(null);}setFilter({ ...filter, [key]: event.target.value });}}><option value="">Select {label.toLowerCase()}</option>{items.map((item) => <option value={item.id} key={item.id}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}</select></label>)}
        </div>
        <label>Semester<select aria-label="Semester filter" value={selectedSemester} onChange={e=>setSemester(e.target.value)}><option value="">Both semesters</option><option value="1">First semester</option>{sessionCount===2&&<option value="2">Second semester</option>}</select></label>
        {!Object.values(filter).every(Boolean) ? <p>Select department, session and level.</p> : showSubjects ? <>
          {canManage&&!availableProgrammes.length&&<p role="status">This department has no active enrolment programme yet. {admin?"Use Settings → Academic setup → Use for student enrolment.":"Ask the administrator to enable this department for student enrolment."}</p>}{canManage && availableProgrammes.length>0 && <details><summary>Add subject</summary><form className="student-form" onSubmit={addCourse}><fieldset className="student-field-grid" disabled={busy}>
            {availableProgrammes.length===1 ? <label>Course of study<input type="hidden" name="programmeId" value={availableProgrammes[0].id}/><span>{availableProgrammes[0].name}</span></label> : <label>Course of study<select name="programmeId" required defaultValue=""><option value="">Select course of study</option>{availableProgrammes.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
            <label>Semester<select name="semester" defaultValue={selectedSemester||"1"} key={selectedSemester}><option value="1">First semester</option>{sessionCount===2&&<option value="2">Second semester</option>}</select></label>
            <label>Official course code<input name="code" required maxLength={30} placeholder="e.g. CHS101" /></label>
            <label>Subject title<input name="title" required minLength={2} maxLength={200} /></label>
            <label>Credit units<input name="creditUnits" type="number" required min={1} max={30} step={1} /></label>
            <label>Type<select name="category"><option value="CORE">Core</option><option value="ELECTIVE">Elective</option></select></label>
          </fieldset><div><button className="button primary" type="submit" disabled={busy}>Save draft subject</button></div></form></details>}
          {loading ? <p role="status">Loading courses…</p> : <div className="admin-list">{visibleCourses.map((course) => <article className="admin-list-item" key={course.id}><div><strong>{course.code} · {course.title}</strong><span>{course.creditUnits} units · Semester {course.semester} · {course.programme.name}</span><small>{course.published ? "Published" : "Draft"} · {course.category.toLowerCase()}</small></div>{canManage && <button className="button secondary" type="button" disabled={busy} onClick={() => mutate(`/academic-work/courses/${course.id}`, "PATCH", { published: !course.published })}>{course.published ? "Unpublish" : "Publish"}</button>}</article>)}{!visibleCourses.length && <p>No subjects in this selection.</p>}</div>}
        </> : null}
      </section>}
      {showOperations && Object.values(filter).every(Boolean) && <AcademicOperations key={Object.values(filter).join(":")+selectedSemester} filter={filter} programmes={options.programmes} semester={selectedSemester} semesterCount={sessionCount} />}
    </>}
  </div>;
}
