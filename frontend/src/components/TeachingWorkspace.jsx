import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useCurrentAcademicSession } from "../context/AcademicSessionContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";
import { notify } from "../api/notifications.js";

const statuses = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const labels = { PRESENT: "Present", ABSENT: "Absent", LATE: "Late", EXCUSED: "Excused" };
const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value));
const lagosNow = () => new Date(Date.now() + 3600000).toISOString().slice(0, 16);

export default function TeachingWorkspace({mode="all"}) {
  const showRegister=mode!=="assignments";
  const confirm = useConfirmation();
  const { user } = useAuth();
  const {session:currentSession}=useCurrentAcademicSession();
  const [sessionId,setSessionId]=useState(null);
  useEffect(()=>{if(currentSession)setSessionId(old=>old===null?currentSession.id:old);},[currentSession?.id]);
  const [workspace, setWorkspace] = useState(null);
  const [courseId, setCourseId] = useState("");
  const [register, setRegister] = useState(null);
  const [marks, setMarks] = useState({});
  const [heldAt, setHeldAt] = useState(lagosNow);
  const [topic, setTopic] = useState("");
  const [staffId, setStaffId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const sessions = [...new Map((workspace?.courses || []).map(course=>[course.session.id,course.session])).values()];
  if(currentSession&&!sessions.some(s=>s.id===currentSession.id))sessions.unshift(currentSession);
  const visibleCourses = (workspace?.courses||[]).filter(item=>!sessionId||item.session.id===sessionId);
  const course = visibleCourses.find((item) => item.id === courseId);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/teaching/workspace", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) {
        setWorkspace(data.data);
        setCourseId((current) => data.data.courses.some((item) => item.id === current) ? current : "");
      }
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    setRegister(null); setMarks({}); setTopic(""); setStaffId(""); setHeldAt(lagosNow());
    if (showRegister && courseId) api.get("/teaching/courses/" + courseId + "/register", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRegister(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [courseId, revision, showRegister]);
  async function mutate(method, path, data, message) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await api.request({ method, url: path, data });
      notify({ title: message, type: "info" }); setRevision((n) => n + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function submit(event) {
    event.preventDefault();
    if (!register || !register.students.length || register.students.some((student) => !marks[student.id])) return;
    if (!await confirm({ title: "Record this class attendance?", message: "Review every student's mark. Recorded attendance is retained as an official register; this release does not offer silent edits.", confirmLabel: "Record attendance" })) return;
    await mutate("POST", "/teaching/courses/" + courseId + "/register", {
      heldAt: new Date(heldAt + ":00+01:00").toISOString(), topic,
      marks: register.students.map((student) => ({ registrationItemId: student.id, status: marks[student.id] }))
    }, "Attendance saved");
  }
  return <div className="school-settings teaching-workspace">
    <header className="admin-header"><span className="eyebrow">Academic operations</span><h1>{showRegister?"Teaching & attendance":"Lecturer assignments"}</h1><p>{showRegister?"Assign lecturers to published courses and record class attendance using the approved course register.":"Choose which lecturer teaches each subject so it can be scheduled in the timetable."}</p></header>
    <ErrorToast message={error} />
    {!workspace ? <section className="form-panel"><p>{error ? "Teaching workspace could not load." : "Loading teaching workspace…"}</p>{error && <button className="button secondary" onClick={() => setRevision((n) => n + 1)}>Retry</button>}</section> : <>
      <section className="form-panel"><h2>Courses</h2><label>Academic session<select value={sessionId||""} onChange={event=>{setSessionId(event.target.value);setCourseId("");}}><option value="">All sessions</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>{visibleCourses.length === 0 ? <p>No courses are assigned to you. Contact the school administrator or HOD.</p> : <label>Select course<select value={courseId} disabled={busy} onChange={(event) => { setCourseId(event.target.value); setStaffId(""); setRegister(null); setError(""); }}><option value="">Choose a course</option>{visibleCourses.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.title} · {item.programme.name} · {item.session.name} · Semester {item.semester}{item.published ? "" : " (draft)"}</option>)}</select></label>}</section>
      {course && <>
        <section className="form-panel"><h2>{course.code} · {course.title}</h2><p>{course.department.name} · {course.level.name} · {course.session.name}</p>
          <h3>Teaching assignments</h3>
          {course.canManage && course.canRecord && <form className="student-form" onSubmit={(event) => { event.preventDefault(); mutate("POST", "/teaching/courses/" + courseId + "/assignments", { staffId }, "Lecturer assigned"); }}>
            <fieldset className="student-field-grid" disabled={busy}><label>Lecturer<select required value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Select active staff</option>{workspace.staff.filter((item) => (user.role === "ADMIN" || item.departmentIds?.includes(course.departmentId)) && !course.teachingAssignments.some((assignment) => assignment.staffId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></fieldset><div><button className="button primary" disabled={busy || !staffId}>Assign lecturer</button></div>
          </form>}
          <div className="admin-list">{course.teachingAssignments.map((item) => <article key={item.id} className="admin-list-item"><div><strong>{item.staff.name}</strong><span>{item.staff.isActive ? "Assigned lecturer" : "Staff account inactive"}</span></div>{course.canManage && <button className="button secondary" disabled={busy} onClick={async () => { if (await confirm({ title: "End teaching assignment?", message: "This lecturer loses course-register access, and future classes on their timetable are cancelled. Existing attendance history is kept.", confirmLabel: "End assignment", danger: true })) mutate("DELETE", "/teaching/courses/" + courseId + "/assignments/" + item.id, undefined, "Assignment ended"); }}>End assignment</button>}</article>)}</div>
          {!course.teachingAssignments.length && <p>No active teaching assignments.</p>}
          {!course.canRecord && <p>Publish the subject and activate its academic records before assigning a lecturer.</p>}
        </section>
        {showRegister&&<section className="form-panel"><h2>Class attendance</h2>
          {!register ? <p role="status">{error ? "Register could not load." : "Loading approved class register…"}</p> : <>
            <p>{register.students.length} approved registered {register.students.length === 1 ? "student" : "students"}. No mark is assumed by default.</p>
            {register.canRecord && register.students.length > 0 && <form className="student-form" onSubmit={submit}>
              <fieldset disabled={busy} className="student-field-grid">
                <label>Class date and time (Nigeria)<input type="datetime-local" required value={heldAt} max={lagosNow()} onChange={(event) => setHeldAt(event.target.value)} /></label>
                <label>Lesson topic<input value={topic} minLength={2} maxLength={200} required onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Introduction to community health" /></label>
              </fieldset>
              <div className="admin-list">{register.students.map((student) => <article key={student.id} className="admin-list-item teaching-mark-row"><div><strong>{student.name}</strong><span>{student.studentNumber || "No student number assigned"}</span></div><label>Attendance<select aria-label={"Attendance for " + student.name} required disabled={busy} value={marks[student.id] || ""} onChange={(event) => setMarks((current) => ({ ...current, [student.id]: event.target.value }))}><option value="">Choose mark</option>{statuses.map((status) => <option key={status} value={status}>{labels[status]}</option>)}</select></label></article>)}</div>
              <div><button className="button primary" disabled={busy || register.students.some((student) => !marks[student.id])}>Record attendance</button></div>
            </form>}
            {register.students.length === 0 && <p>The HOD must approve course registrations before attendance can be recorded.</p>}
          </>}
        </section>}
        {showRegister && register && <section className="form-panel"><h2>Recorded classes</h2>{!register.sessions.length ? <p>No attendance recorded for this course yet.</p> : register.sessions.map((session) => <details key={session.id} className="student-card"><summary>{dateLabel(session.heldAt)} · {session.topic}</summary><p>{session.marks.length} recorded · {statuses.map((status) => labels[status] + ": " + session.marks.filter((mark) => mark.status === status).length).join(" · ")}</p><div className="admin-list">{session.marks.map((mark) => { const student = register.students.find((item) => item.id === mark.registrationItemId); return <div className="admin-list-item" key={mark.registrationItemId}><strong>{student?.name || "Historical registration"}</strong><span>{labels[mark.status]}</span></div>; })}</div></details>)}</section>}
      </>}
    </>}
  </div>;
}
