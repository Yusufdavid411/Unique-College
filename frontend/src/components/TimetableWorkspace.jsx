import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";
import { notify } from "../api/notifications.js";

const dayMs = 86400000;
const lagosDate = (date = new Date()) => new Date(+date + 3600000).toISOString().slice(0, 10);
const addDays = (value, days) => new Date(+new Date(value + "T00:00:00Z") + days * dayMs).toISOString().slice(0, 10);
const toLagosIso = (value) => new Date(value + "+01:00").toISOString();
const fromLagosIso = (value) => new Date(+new Date(value) + 3600000).toISOString().slice(0, 16);
const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "full", timeZone: "Africa/Lagos" }).format(new Date(value));
const timeLabel = (value) => new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(value));
const labels = { SCHEDULED: "Scheduled", CANCELLED: "Cancelled", UNAVAILABLE: "Awaiting schedule review" };
const blank = () => ({ assignmentId: "", startsAt: "", endsAt: "", venue: "" });

export default function TimetableWorkspace() {
  const { user } = useAuth();
  const student = user.role === "STUDENT";
  const confirm = useConfirmation();
  const [searchParams] = useSearchParams();
  const sharedDepartment = searchParams.get("department");
  const [range, setRange] = useState(() => {
    const from = searchParams.get("from"), to = searchParams.get("through");
    const valid = value => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+new Date(value)));
    return valid(from) && valid(to) && from <= to && (+new Date(to) - +new Date(from)) < 366 * dayMs ? { from, to } : { from: lagosDate(), to: addDays(lagosDate(), 6) };
  });
  const [workspace, setWorkspace] = useState(null);
  const editorRef = useRef(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [course, setCourse] = useState("");
  const rangeValid = Boolean(range.from && range.to && range.from <= range.to && (+new Date(range.to) - +new Date(range.from)) < 366 * dayMs);

  useEffect(() => {
    const controller = new AbortController();
    setWorkspace(null); setError("");
    if (rangeValid) {
      api.get("/timetable/workspace", { params: { from: toLagosIso(range.from + "T00:00"), to: toLagosIso(addDays(range.to, 1) + "T00:00"), ...(sharedDepartment && !student ? { departmentId: sharedDepartment } : {}) }, signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setWorkspace(data.data); })
        .catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    }
    return () => controller.abort();
  }, [range.from, range.to, rangeValid, revision, sharedDepartment, student]);

  useEffect(() => {
    if (editing && editorRef.current) {
      editorRef.current.scrollIntoView({ block: "start" });
      editorRef.current.focus({ preventScroll: true });
    }
  }, [editing]);
  function resetForm() { setEditing(null); setForm(blank()); }
  async function mutate(method, url, payload, message) {
    if (busy) return false;
    setBusy(true); setError("");
    try {
      await api.request({ method, url, data: payload });
      notify({ title: message, type: "info" });
      setRevision((n) => n + 1);
      return true;
    } catch (failure) { setError(apiErrorMessage(failure)); return false; }
    finally { setBusy(false); }
  }
  async function save(event) {
    event.preventDefault();
    if (!await confirm({ title: editing ? "Reschedule class?" : "Schedule this class?", message: "The scheduled date, time, venue and lecturer will appear in the current approved student registrations and assigned staff timetable.", confirmLabel: editing ? "Reschedule" : "Schedule class" })) return;
    const payload = { assignmentId: form.assignmentId, startsAt: toLagosIso(form.startsAt), endsAt: toLagosIso(form.endsAt), venue: form.venue, ...(editing ? { version: editing.version } : {}) };
    if (await mutate(editing ? "PUT" : "POST", editing ? "/timetable/meetings/" + editing.id : "/timetable/meetings", payload, editing ? "Class rescheduled" : "Class scheduled")) {
      const date = form.startsAt.slice(0, 10);
      if (date < range.from || date > range.to) setRange({ from: date, to: addDays(date, 6) });
      resetForm();
    }
  }
  async function saveCancellation(event) {
    event.preventDefault();
    if (!await confirm({ title: "Cancel scheduled class?", message: "This meeting will be marked cancelled and kept in the timetable history.", confirmLabel: "Cancel class", danger: true })) return;
    if (await mutate("POST", "/timetable/meetings/" + cancelling.id + "/cancel", { reason, version: cancelling.version }, "Class cancelled")) { setCancelling(null); setReason(""); }
  }
  const records = workspace?.meetings || [];
  const visible = records.filter((item) => !course || item.course.id === course);
  const courseOptions = [...new Map(records.map((item) => [item.course.id, item.course])).values()];
  const groups = [...new Map(visible.map((item) => [lagosDate(new Date(item.startsAt)), []])).entries()]
    .map(([day]) => [day, visible.filter((item) => lagosDate(new Date(item.startsAt)) === day)]);
  const assignmentOptions = (workspace?.assignments || []).filter((item) => !editing || item.course.id === editing.course.id);

  return <div className="timetable-workspace">
    <header className={student ? "student-page-heading" : "admin-header"}>
      <span className="eyebrow">Academic timetable</span>
      <h1>{student ? "My timetable" : "Teaching timetable"}</h1>
      <p>{student ? "Scheduled classes for your approved courses, based on your confirmed academic assignment." : "View your assigned classes and department schedule, where authorised."} All times are in Nigeria.</p>
    </header>
    <ErrorToast message={error} />
    <section className="student-card">
      <h2>Choose dates</h2>
      <fieldset disabled={busy} className="student-field-grid">
        <label>From<input type="date" value={range.from} onChange={(e) => { setCourse(""); setRange({ ...range, from: e.target.value }); }} /></label>
        <label>Through<input type="date" value={range.to} onChange={(e) => { setCourse(""); setRange({ ...range, to: e.target.value }); }} /></label>
        <label>Course<select value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All available courses</option>{courseOptions.map(({ id, code, title }) => <option key={id} value={id}>{code} · {title}</option>)}</select></label>
      </fieldset>
      <div className="timetable-range-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setCourse(""); setRange({ from: lagosDate(), to: addDays(lagosDate(), 6) }); }}>Next seven days</button>
        <button type="button" className="button secondary" disabled={busy || !rangeValid} onClick={() => setRevision((n) => n + 1)}>Refresh</button>
      </div>
      {!rangeValid && <p role="alert">Choose a valid date range of up to 366 days.</p>}
    </section>
    {!workspace ? <section className="student-card"><p role="status">{!rangeValid ? "Choose dates to view the timetable." : error ? "Timetable could not be loaded." : "Loading timetable…"}</p></section> : <>
      {workspace.truncated && <p role="status">Part of this timetable is shown. Choose a shorter date range to see all meetings.</p>}
      {workspace.canManage && <section className="student-card" id="timetable-editor" ref={editorRef} tabIndex={-1}>
        <h2>{editing ? "Reschedule class" : "Schedule a class"}</h2>
        <p>Choose a published course’s lecturer assignment, then set a date, time and venue. Saving makes the class visible to approved students. Use a consistent venue name to prevent clashes.</p>
        {workspace.assignmentsTruncated && <p role="status">Only the first available teaching assignments are shown. Contact the administrator if a required assignment is missing.</p>}
        {!assignmentOptions.length ? <p>No matching active teaching assignments available. Assign an active lecturer to the published course first.</p> : <form className="student-form" onSubmit={save}>
          <fieldset className="student-field-grid" disabled={busy}>
            <label>Course and lecturer<select value={form.assignmentId} required onChange={(e) => setForm({ ...form, assignmentId: e.target.value })}>
              <option value="">Choose teaching assignment</option>{assignmentOptions.map((a) => <option key={a.id} value={a.id}>{a.course.code} · {a.course.title} · {a.course.programme} · {a.course.level} · {a.course.session} · Sem {a.course.semester} · {a.lecturer}</option>)}
            </select></label>
            <label>Start date & time<input type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
            <label>End date & time<input type="datetime-local" required value={form.endsAt} min={form.startsAt || undefined} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
            <label>Venue<input maxLength={120} required value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></label>
          </fieldset>
          <div className="document-page-actions"><button className="button primary" disabled={busy || !form.assignmentId || !form.startsAt || !form.endsAt || form.startsAt >= form.endsAt || !form.venue.trim()}>{editing ? "Reschedule class" : "Schedule class"}</button>{editing && <button type="button" className="button secondary" disabled={busy} onClick={resetForm}>Discard changes</button>}</div>
        </form>}
      </section>}
      {!groups.length ? <section className="student-card"><h2>No classes in these dates</h2><p>{student ? "Previously approved course registrations will appear here only when classes are scheduled. Check your registration status or try different dates." : "No class meetings are available to you in this date range."}</p></section> : groups.map(([day, items]) => <section key={day} className="student-card">
        <h2>{dateLabel(items[0].startsAt)}</h2>
        <div className="admin-list">{items.map((meeting) => {
          const editable = meeting.canManage && meeting.status !== "CANCELLED" && new Date(meeting.startsAt) > new Date();
          return <article key={meeting.id} className="admin-list-item timetable-meeting">
            <div>
              <strong>{meeting.course.code} · {meeting.course.title}</strong>
              <span>{timeLabel(meeting.startsAt)} – {lagosDate(new Date(meeting.startsAt)) === lagosDate(new Date(meeting.endsAt)) ? timeLabel(meeting.endsAt) : dateLabel(meeting.endsAt) + " " + timeLabel(meeting.endsAt)} · {meeting.venue}</span>
              <span>{meeting.lecturer}</span>
              <small>{meeting.course.programme} · {meeting.course.level} · {meeting.course.session} · Semester {meeting.course.semester}</small>
              <p>{labels[meeting.status]}{meeting.canManage && meeting.cancellationReason ? " · " + meeting.cancellationReason : ""}</p>
            </div>
            {editable && <div className="document-page-actions"><button className="button secondary" disabled={busy} onClick={() => { setCancelling(null); setEditing(meeting); setForm({ assignmentId: meeting.assignmentId, startsAt: fromLagosIso(meeting.startsAt), endsAt: fromLagosIso(meeting.endsAt), venue: meeting.venue }); }}>Edit class</button><button className="button secondary" disabled={busy} onClick={() => { setCancelling(meeting); setReason(""); }}>Cancel class</button></div>}
            {cancelling?.id === meeting.id && <form className="student-form" onSubmit={saveCancellation}>
              <label>Cancellation reason (internal)<textarea required minLength={3} maxLength={250} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
              <div className="document-page-actions"><button className="button primary" disabled={busy || reason.trim().length < 3}>Confirm cancellation</button><button className="button secondary" type="button" disabled={busy} onClick={() => setCancelling(null)}>Keep class</button></div>
            </form>}
          </article>;
        })}</div>
      </section>)}
    </>}
  </div>;
}
