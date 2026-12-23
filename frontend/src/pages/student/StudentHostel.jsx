import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(value));

export default function StudentHostel() {
  const [records, setRecords] = useState(null), [error, setError] = useState(""), [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRecords(null); setError("");
    api.get("/hostels/student", { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setRecords(data.data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  function Record({ record }) {
    return <article className="admin-list-item"><div><strong>{record.hostelName} · Room {record.roomCode}</strong><span>{record.enrolment.programme.department.name} · {record.enrolment.programme.name} · {record.enrolment.level.name} · {record.enrolment.session.name}</span>{record.location && <span>{record.location}</span>}<small>Allocated {dateLabel(record.assignedAt)}{record.endedAt ? " · Ended " + dateLabel(record.endedAt) : ""}</small></div><strong>{record.endedAt ? "Ended" : "Active allocation"}</strong></article>;
  }
  return <><header className="student-page-heading"><span className="eyebrow">Student services</span><h1>My hostel</h1><p>Your own hostel allocation and history. The school manages room allocation.</p></header><ErrorToast message={error} />
    {!records ? <section className="student-card"><p>{error ? "Hostel record could not be loaded." : "Loading your hostel allocation…"}</p>{error && <button type="button" className="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}</section> : <>
      <section className="student-card"><h2>Current allocation</h2>{records.some((record) => !record.endedAt) ? <div className="admin-list">{records.filter((record) => !record.endedAt).map((record) => <Record key={record.id} record={record} />)}</div> : <p>No active room has been allocated to you. Contact the school if you need accommodation.</p>}</section>
      {records.some((record) => record.endedAt) && <section className="student-card"><h2>Previous allocations</h2><div className="admin-list">{records.filter((record) => record.endedAt).map((record) => <Record key={record.id} record={record} />)}</div></section>}
    </>}
  </>;
}
