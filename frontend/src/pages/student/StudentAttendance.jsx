import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";

const labels = { PRESENT: "Present", ABSENT: "Absent", LATE: "Late", EXCUSED: "Excused" };
const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value));
export default function StudentAttendance() {
  const [records, setRecords] = useState(null), [error, setError] = useState(""), [revision, setRevision] = useState(0), [session, setSession] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    api.get("/teaching/student/attendance", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setRecords(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  const sessions = [...new Set((records || []).map((item) => item.registrationItem.registration.enrolment.session.name))];
  const visible = (records || []).filter((item) => !session || item.registrationItem.registration.enrolment.session.name === session);
  return <><header className="student-page-heading"><span className="eyebrow">Academic record</span><h1>My attendance</h1><p>Recorded class attendance for your approved courses. No attendance penalty or grade is calculated here.</p></header><ErrorToast message={error} />
    {!records ? <section className="student-card"><p>{error ? "Attendance could not be loaded." : "Loading your attendance…"}</p>{error && <button className="button" onClick={() => setRevision((n) => n + 1)}>Retry</button>}</section> : <section className="student-card">
      {sessions.length > 0 && <label>Academic session<select value={session} onChange={(event) => setSession(event.target.value)}><option value="">All sessions</option>{sessions.map((item) => <option key={item}>{item}</option>)}</select></label>}
      {!visible.length ? <p>No recorded attendance is available.</p> : <div className="admin-list">{visible.map((record) => <article className="admin-list-item" key={record.id}><div><strong>{record.registrationItem.code} · {record.registrationItem.title}</strong><span>{dateLabel(record.session.heldAt)} · {record.session.topic}</span><small>{record.registrationItem.registration.enrolment.session.name} · Semester {record.registrationItem.registration.semester}</small></div><strong>{labels[record.status]}</strong></article>)}</div>}
    </section>}</>;
}
