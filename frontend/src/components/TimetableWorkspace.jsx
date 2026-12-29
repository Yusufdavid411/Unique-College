import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useCurrentAcademicSession } from "../context/AcademicSessionContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import { ErrorToast } from "./ToastNotifications.jsx";
import WeeklyTimetableMaster, { durationLabel } from "./WeeklyTimetableMaster.jsx";
import TimetableFeedback from "./TimetableFeedback.jsx";
import TimetableLecturerPicker from "./TimetableLecturerPicker.jsx";
import PrivateFileButton from "./PrivateFileButton.jsx";
import { notify } from "../api/notifications.js";

const dayMs = 86400000;
const lagosDate = (date = new Date()) => new Date(+date + 3600000).toISOString().slice(0, 10);
const addDays = (value, days) => new Date(+new Date(value + "T00:00:00Z") + days * dayMs).toISOString().slice(0, 10);
const toLagosIso = (value) => new Date(value + "+01:00").toISOString();
const fromLagosIso = (value) => new Date(+new Date(value) + 3600000).toISOString().slice(0, 16);
const dateLabel = (value) => new Intl.DateTimeFormat("en-NG", { dateStyle: "full", timeZone: "Africa/Lagos" }).format(new Date(value));
const timeLabel = (value) => new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(value));
const labels = { SCHEDULED: "Scheduled", CANCELLED: "Cancelled", UNAVAILABLE: "Awaiting schedule review" };
const monday = (date = lagosDate()) => addDays(date, -((new Date(date+"T00:00:00Z").getUTCDay()+6)%7));
const weekdays = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const weeklyBlank = (period={}) => ({ assignmentId: "", weekday: 1, startTime: "", endTime: "", firstDate: period.firstDate || lagosDate(), lastDate: period.lastDate || "", venue: "" });
const defaultPeriod=(session)=>({firstDate:[lagosDate(),String(session.startsAt).slice(0,10)].sort().at(-1),lastDate:""});
const blank = () => ({ assignmentId: "", startsAt: "", endsAt: "", venue: "" });

export default function TimetableWorkspace() {
  const { user } = useAuth();
  const student = user.role === "STUDENT";
  const admin = user.role === "ADMIN";
  const confirm = useConfirmation();
  const [searchParams] = useSearchParams();
  const sharedDepartment = searchParams.get("department");
  const [range, setRange] = useState(() => {
    const from = searchParams.get("from"), to = searchParams.get("through");
    const valid = value => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+new Date(value)));
    return valid(from) && valid(to) && from <= to && (+new Date(to) - +new Date(from)) < 366 * dayMs ? { from, to } : { from: monday(), to: addDays(monday(), 6) };
  });
  const [workspace, setWorkspace] = useState(null);
  const editorRef = useRef(null);
  const [weeklyForm, setWeeklyForm] = useState(weeklyBlank);
  const [weeklyEditing, setWeeklyEditing] = useState(null);
  const [replacing,setReplacing]=useState(null);
  const weeklyEditorRef=useRef(null);
  const [department, setDepartment] = useState("");
  const {session:currentSession,semester:currentSemester,teachingPeriod:currentTeachingPeriod,loading:periodLoading}=useCurrentAcademicSession();
  // Null means follow Settings. Empty string is an explicit all-period view.
  const [sessionOverride,setSessionFilter]=useState(null);
  const [semesterOverride,setSemesterFilter]=useState(null);
  const [viewSessionOverride,setViewSession]=useState(null);
  const [draftDepartment,setDraftDepartment]=useState("");
  const [draftLevel,setDraftLevel]=useState("");
  const [academicOptions,setAcademicOptions]=useState(null);
  const [optionRevision,refreshOptions]=useState(0);
  const [optionError,setOptionError]=useState("");
  const sessionFilter=sessionOverride===null?(currentSession?.id||""):sessionOverride;
  const selectedSession=academicOptions?.sessions.find(s=>s.id===sessionFilter)|| (currentSession?.id===sessionFilter?currentSession:null);
  const canHaveSecond=!sessionFilter||!selectedSession||selectedSession.semesterCount!==1;
  const requestedSemester=semesterOverride===null?(sessionFilter===currentSession?.id&&currentSemester?String(currentSemester):""):semesterOverride;
  const semesterFilter=requestedSemester==="2"&&!canHaveSecond?"":requestedSemester;
  const viewSession=viewSessionOverride===null?(currentSession?.id||""):viewSessionOverride;
  const periodKey=sessionFilter+":"+semesterFilter;
  const manualPeriod=useRef("");
  const previousPeriod=useRef(null);
  useEffect(()=>{
    if(!admin)return;
    const controller=new AbortController();setOptionError("");
    api.get("/academic/options",{signal:controller.signal,notifyOnError:false}).then(({data})=>{if(!controller.signal.aborted)setAcademicOptions(data.data);}).catch(e=>{if(!controller.signal.aborted)setOptionError(apiErrorMessage(e));});
    return ()=>controller.abort();
  },[admin,optionRevision,currentSession?.id,currentSemester]);
  useEffect(()=>{
    if(!admin)return;
    const refresh=()=>refreshOptions(n=>n+1);
    window.addEventListener("focus",refresh);const timer=window.setInterval(()=>{if(!document.hidden)refresh();},30000);return ()=>{window.removeEventListener("focus",refresh);window.clearInterval(timer);};
  },[admin]);
  useEffect(()=>{
    if(!admin||weeklyEditing||replacing||periodLoading)return;
    const changed=previousPeriod.current!==periodKey;
    previousPeriod.current=periodKey;
    if(changed) {
      manualPeriod.current="";
      setWeeklyForm(old=>({...old,assignmentId:old.assignmentId && (workspace?.assignments||[]).some(a=>a.id===old.assignmentId&&(!sessionFilter||a.course.sessionId===sessionFilter)&&(!semesterFilter||a.course.semester===Number(semesterFilter)))?old.assignmentId:"",...defaultPeriod(selectedSession||{startsAt:lagosDate()})}));
    }
    if(!sessionFilter||!semesterFilter)return;
    // The inherited period comes from the shared provider; historical choices
    // use their own saved teaching dates instead of reusing the current year.
    if(sessionFilter===currentSession?.id&&Number(semesterFilter)===currentSemester) {
      if(manualPeriod.current!==periodKey)setWeeklyForm(old=>({...old,firstDate:[lagosDate(),currentTeachingPeriod?.startsOn||String(selectedSession?.startsAt||lagosDate()).slice(0,10)].sort().at(-1),lastDate:currentTeachingPeriod?.endsOn||""}));
      return;
    }
    const controller=new AbortController();
    api.get("/academic/semester-period",{params:{sessionId:sessionFilter,semester:semesterFilter},signal:controller.signal,notifyOnError:false}).then(({data})=>{
      const p=data.data.teachingPeriod;
      if(!controller.signal.aborted&&manualPeriod.current!==periodKey)setWeeklyForm(old=>({...old,firstDate:[lagosDate(),p?.startsOn||String(selectedSession?.startsAt||lagosDate()).slice(0,10)].sort().at(-1),lastDate:p?.endsOn||""}));
    }).catch(()=>{});
    return()=>controller.abort();
  },[admin,periodKey,currentSession?.id,currentSemester,currentTeachingPeriod?.startsOn,currentTeachingPeriod?.endsOn,selectedSession?.startsAt,periodLoading,weeklyEditing,replacing]);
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
  async function saveWeekly(event) {
    event.preventDefault();
    if(!draftDepartment||!draftLevel||!weeklyOptions.some(a=>a.id===weeklyForm.assignmentId))return;
    const scopedForm={...weeklyForm,departmentId:draftDepartment,levelId:draftLevel};
    if(replacing){
      if(!await confirm({title:"Replace future classes?",message:"Only future classes in this published rule will be cancelled and replaced from your chosen dates. Prior classes and their history remain. Previously cancelled dates may be included in the new explicit period. Conflicts prevent the whole replacement.",confirmLabel:"Replace future classes"}))return;
      if(await mutate("POST","/timetable/weekly/master/"+replacing.id+"/replace",{...scopedForm,version:replacing.version},"Future classes replaced")){setReplacing(null);setWeeklyForm(weeklyBlank(weeklyForm));}
      return;
    }
    const path = "/timetable/weekly/drafts" + (weeklyEditing ? "/"+weeklyEditing.id : "");
    if (await mutate(weeklyEditing ? "PUT" : "POST", path, { ...scopedForm, ...(weeklyEditing ? { version: weeklyEditing.version } : {}) }, "Weekly class saved as draft")) {
      setWeeklyEditing(null); setWeeklyForm(weeklyBlank(weeklyForm));
    }
  }
  async function publishWeekly() {
    const drafts = visibleDrafts;
    if (!drafts.length || !await confirm({ title: "Publish weekly timetable?", message: "All displayed draft classes will repeat each selected weekday through their chosen date ranges. They become visible to staff and eligible students only after publication. Existing timetable conflicts will prevent publication.", confirmLabel: "Publish timetable" })) return;
    if(await mutate("POST", "/timetable/weekly/publish", { entries: drafts.map(d => ({id:d.id,version:d.version})) }, "Weekly timetable published")) {
      const first = drafts.map(d => d.firstDate).sort()[0]; setDepartment(""); setCourse(""); setRange({from:monday(first),to:addDays(monday(first),6)});
    }
  }
  async function removeWeekly(draft) {
    if (!await confirm({ title: "Remove unpublished draft?", message: "This removes only the unpublished weekly class.", confirmLabel: "Remove draft", danger:true })) return;
    if(await mutate("DELETE", "/timetable/weekly/drafts/"+draft.id, {version:draft.version}, "Draft removed") && weeklyEditing?.id === draft.id) {setWeeklyEditing(null);setWeeklyForm(weeklyBlank());}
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
  const visible = records.filter((item) => (!course || item.course.id === course) && (!department || item.course.departmentId === department) && (!viewSession || item.course.sessionId === viewSession));
  const viewSessionOptions = academicOptions?.sessions.map(s=>[s.id,s.name]) || [...new Map(records.map(item => [item.course.sessionId,item.course.session])).entries()];
  const departmentOptions = academicOptions?.departments.map(d=>[d.id,d.name]) || [...new Map(records.map(item => [item.course.departmentId,item.course.department])).entries()];
  const courseOptions = [...new Map(records.map((item) => [item.course.id, item.course])).values()];
  const weekMode = rangeValid && (+new Date(range.to) - +new Date(range.from)) === 6*dayMs;
  const groups = (weekMode ? Array.from({length:7},(_,i)=>addDays(range.from,i)) : [...new Set(visible.map(item=>lagosDate(new Date(item.startsAt))))]).map(day => [day, visible.filter(item=>lagosDate(new Date(item.startsAt))===day)]);
  const pdfPath = rangeValid ? "/timetable/pdf?" + new URLSearchParams({ from: toLagosIso(range.from+"T00:00"), to:toLagosIso(addDays(range.to,1)+"T00:00"), ...(department || sharedDepartment ? {departmentId: department || sharedDepartment} : {}), ...(course?{courseId:course}:{}), ...(viewSession?{sessionId:viewSession}:{}) }) : "";
  const sessionOptions = (academicOptions?.sessions || [...new Map((workspace?.assignments||[]).map(a=>[a.course.sessionId,{id:a.course.sessionId,name:a.course.session,semesterCount:a.course.semesterCount}])).values()]).filter(s=>s.isActive!==false||s.id===sessionFilter);
  const editorDepartments=(academicOptions?.departments||[...new Map((workspace?.assignments||[]).map(a=>[a.course.departmentId,{id:a.course.departmentId,name:a.course.department}])).values()]).filter(d=>d.isActive!==false);
  const editorLevels=(academicOptions?.levels||[...new Map((workspace?.assignments||[]).map(a=>[a.course.levelId,{id:a.course.levelId,name:a.course.level}])).values()]).filter(l=>l.isActive!==false);
  const weeklyOptions = (workspace?.assignments || []).filter(a=>editorDepartments.some(d=>d.id===draftDepartment)&&editorLevels.some(l=>l.id===draftLevel)&&draftDepartment&&draftLevel&&a.course.departmentId===draftDepartment&&a.course.levelId===draftLevel&&(!sessionFilter || a.course.sessionId===sessionFilter)&&(!semesterFilter||a.course.semester===Number(semesterFilter))&&(!replacing||a.course.id===replacing.course.id));
  const visibleDrafts=(workspace?.drafts||[]).filter(d=>(!sessionFilter||d.course.sessionId===sessionFilter)&&(!semesterFilter||d.course.semester===Number(semesterFilter)));
  function chooseReplacement(rule){setWeeklyEditing(null);setReplacing(rule);setSessionFilter(rule.course.sessionId);setSemesterFilter(String(rule.course.semester));setDraftDepartment(rule.course.departmentId);setDraftLevel(rule.course.levelId);setWeeklyForm({assignmentId:rule.assignmentId,weekday:rule.weekday,startTime:rule.startTime,endTime:rule.endTime,firstDate:[lagosDate(),rule.firstDate].sort().at(-1),lastDate:rule.lastDate,venue:rule.venue});weeklyEditorRef.current?.scrollIntoView({block:"start"});}
  const assignmentOptions = (workspace?.assignments || []).filter((item) => !editing || item.course.id === editing.course.id);

  // Staff receive the school-wide published weekly timetable and private feedback,
  // not the admin's dated scheduling controls or duplicated date navigation.
  if (!admin && !student) return <div className="timetable-workspace">
    <header className="admin-header"><span className="eyebrow">Academic timetable</span><h1>Teaching timetable</h1><p>View or download the published school timetable. All times are in Nigeria.</p></header>
    <WeeklyTimetableMaster currentSession={currentSession} currentSemester={currentSemester} revision={revision}/>
    <TimetableFeedback admin={false} meetings={records} currentSession={currentSession} revision={revision}/>
  </div>;

  return <div className="timetable-workspace">
    <header className={student ? "student-page-heading" : "admin-header"}>
      <span className="eyebrow">Academic timetable</span>
      <h1>{student ? "My timetable" : "Teaching timetable"}</h1>
      <p>{student ? "Scheduled classes for your approved courses, based on your confirmed academic assignment." : "View the published school timetable, with your department’s individual class changes where authorised."} All times are in Nigeria.</p>
    </header>
    <ErrorToast message={error} />
    {!student && <WeeklyTimetableMaster currentSession={currentSession} currentSemester={currentSemester} revision={revision} onReplace={admin?chooseReplacement:null}/>}
    {student ? null : <details className="student-card"><summary>Advanced dated timetable filters</summary><p>Use these only to inspect individual meetings or a particular date range.</p>
      <section>
      <h2>Choose dates</h2>
      <fieldset disabled={busy} className="student-field-grid">
        <label>From<input type="date" value={range.from} onChange={(e) => { setCourse(""); setRange({ ...range, from: e.target.value }); }} /></label>
        <label>Through<input type="date" value={range.to} onChange={(e) => { setCourse(""); setRange({ ...range, to: e.target.value }); }} /></label>
        {!student && <label>Academic session<select value={viewSessionOverride===null?"__current":viewSessionOverride} onChange={e=>setViewSession(e.target.value==="__current"?null:e.target.value)}><option value="__current">Follow Settings{currentSession?" · "+currentSession.name:""}</option><option value="">All sessions</option>{currentSession && !viewSessionOptions.some(([id])=>id===currentSession.id) && <option value={currentSession.id}>{currentSession.name} (current)</option>}{viewSessionOptions.map(([id,name])=><option value={id} key={id}>{name}{id===currentSession?.id?" (current)":""}</option>)}</select></label>}
        {!student && <label>Department<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{departmentOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
        <label>Course<select value={course} onChange={(e) => setCourse(e.target.value)}><option value="">All available courses</option>{courseOptions.map(({ id, code, title }) => <option key={id} value={id}>{code} · {title}</option>)}</select></label>
      </fieldset>
      <div className="timetable-range-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setCourse(""); setRange({ from: monday(), to: addDays(monday(), 6) }); }}>This week</button>
        <button type="button" className="button secondary" disabled={busy || !rangeValid} onClick={()=>setRange({from:addDays(range.from,-7),to:addDays(range.from,-1)})}>Previous week</button>
        <button type="button" className="button secondary" disabled={busy || !rangeValid} onClick={()=>setRange({from:addDays(range.from,7),to:addDays(range.from,13)})}>Next week</button>
        {rangeValid && workspace && !workspace.truncated && <PrivateFileButton endpoint={pdfPath} filename="weekly-timetable.pdf">Download timetable PDF</PrivateFileButton>}
        <button type="button" className="button secondary" disabled={busy || !rangeValid} onClick={() => setRevision((n) => n + 1)}>Refresh</button>
      </div>
      {!rangeValid && <p role="alert">Choose a valid date range of up to 366 days.</p>}
    </section></details>}
    {student && <section className="student-card"><h2>Weekly timetable</h2><fieldset className="student-field-grid"><label>From<input type="date" value={range.from} onChange={e=>setRange({...range,from:e.target.value})}/></label><label>Through<input type="date" value={range.to} onChange={e=>setRange({...range,to:e.target.value})}/></label><label>Course<select value={course} onChange={e=>setCourse(e.target.value)}><option value="">All courses</option>{courseOptions.map(c=><option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></label></fieldset><div className="timetable-range-actions"><button type="button" className="button secondary" onClick={()=>setRange({from:monday(),to:addDays(monday(),6)})}>This week</button><button type="button" className="button secondary" disabled={!rangeValid} onClick={()=>setRange({from:addDays(range.from,7),to:addDays(range.from,13)})}>Next week</button>{rangeValid&&workspace&&!workspace.truncated&&<PrivateFileButton endpoint={pdfPath} filename="weekly-timetable.pdf">Download timetable PDF</PrivateFileButton>}</div></section>}
    {!workspace ? <section className="student-card"><p role="status">{!rangeValid ? "Choose dates to view the timetable." : error ? "Timetable could not be loaded." : "Loading timetable…"}</p></section> : <>
      {workspace.truncated && <p role="status">Part of this timetable is shown. Choose a shorter date range to see all meetings.</p>}
      {admin && <section className="student-card" ref={weeklyEditorRef}>
        <h2>{replacing?"Replace future classes":weeklyEditing ? "Edit weekly draft" : "Draft the weekly timetable"}</h2>
        {optionError&&<p role="alert">Academic options could not load. <button type="button" onClick={()=>refreshOptions(n=>n+1)}>Retry academic options</button></p>}
        <p>Choose each class once; it repeats on the same weekday until the last date you select, within the academic session. Drafts are private until you publish. Different levels can share the same time if they have different lecturers and venues.</p>
        <form className="student-form" onSubmit={saveWeekly}>
          <fieldset className="student-field-grid" disabled={busy}>
            <label>Academic session<select aria-label="Draft academic session" disabled={!!replacing} value={sessionOverride===null?"__current":sessionOverride} onChange={e=>{setSessionFilter(e.target.value==="__current"?null:e.target.value);setSemesterFilter(null);setWeeklyForm(old=>({...old,assignmentId:""}));}}><option value="__current">Follow Settings{currentSession?" · "+currentSession.name:" (no current year)"}</option><option value="">All configured sessions</option>{sessionOptions.map(s=><option key={s.id} value={s.id}>{s.name}{s.id===currentSession?.id?" (current)":""}</option>)}</select></label>
            <label>Semester<select aria-label="Draft semester" value={semesterOverride===null?"__current":semesterOverride==="2"&&!canHaveSecond?"":semesterOverride} disabled={!!replacing} onChange={e=>{setSemesterFilter(e.target.value==="__current"?null:e.target.value);setWeeklyForm(old=>({...old,assignmentId:""}));}}><option value="__current">Follow Settings{semesterFilter&&semesterOverride===null?" · Semester "+semesterFilter:""}</option><option value="">{canHaveSecond?"Both semesters":"All available semesters"}</option><option value="1">First semester</option>{canHaveSecond&&<option value="2">Second semester</option>}</select></label>
            <label>Department<select required disabled={!!replacing} value={draftDepartment} onChange={e=>{setDraftDepartment(e.target.value);setDraftLevel("");setWeeklyForm(old=>({...old,assignmentId:""}));}}><option value="">Choose department</option>{editorDepartments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label>Level<select required disabled={!draftDepartment||!!replacing} value={draftLevel} onChange={e=>{setDraftLevel(e.target.value);setWeeklyForm(old=>({...old,assignmentId:""}));}}><option value="">Choose level</option>{editorLevels.map(l=><option value={l.id} key={l.id}>{l.name}</option>)}</select></label>
            <label>Course and lecturer<select required disabled={!draftDepartment||!draftLevel} value={weeklyForm.assignmentId} onChange={e=>{const a=weeklyOptions.find(a=>a.id===e.target.value);const changed=a&&(a.course.sessionId!==sessionFilter||String(a.course.semester)!==semesterFilter);if(a&&changed){setSessionFilter(a.course.sessionId);setSemesterFilter(String(a.course.semester));}const period=a&&(changed||!weeklyForm.lastDate)?defaultPeriod({startsAt:a.course.sessionStartsAt,endsAt:a.course.sessionEndsAt}):{};setWeeklyForm({...weeklyForm,assignmentId:e.target.value,...period});}}><option value="">Choose assignment</option>{weeklyOptions.map(a=><option key={a.id} value={a.id}>{a.course.code} · {a.course.title} · {a.course.programme} · {a.course.level} · {a.course.session} · Sem {a.course.semester} · {a.lecturer}</option>)}</select></label>
            <label>Weekday<select value={weeklyForm.weekday} onChange={e=>setWeeklyForm({...weeklyForm,weekday:Number(e.target.value)})}>{weekdays.map((name,i)=><option key={name} value={i+1}>{name}</option>)}</select></label>
            <label>Start time<input required type="time" value={weeklyForm.startTime} onChange={e=>setWeeklyForm({...weeklyForm,startTime:e.target.value})}/></label>
            <label>End time<input required type="time" value={weeklyForm.endTime} onChange={e=>setWeeklyForm({...weeklyForm,endTime:e.target.value})}/></label>
            <details open={!weeklyForm.lastDate||!!replacing}><summary>Teaching period {weeklyForm.lastDate?weeklyForm.firstDate+" – "+weeklyForm.lastDate:"(choose dates or configure them in Settings)"}</summary><label>Repeat from (reused for next draft)<input required type="date" min={lagosDate()} value={weeklyForm.firstDate} onChange={e=>{manualPeriod.current=periodKey;setWeeklyForm({...weeklyForm,firstDate:e.target.value});}}/></label>
            <label>Repeat through (reused for next draft)<input readOnly={!!replacing} required type="date" min={weeklyForm.firstDate} value={weeklyForm.lastDate} onChange={e=>{manualPeriod.current=periodKey;setWeeklyForm({...weeklyForm,lastDate:e.target.value});}}/></label></details>
            <label>Venue<input maxLength={120} required value={weeklyForm.venue} onChange={e=>setWeeklyForm({...weeklyForm,venue:e.target.value})}/></label>
          </fieldset>
          {draftDepartment&&draftLevel&&!weeklyOptions.length&&<p role="status">No active teaching assignments for this department and level in the selected session and semester. Publish a subject in Academic Setup and link its lecturer below.</p>}
          <div className="document-page-actions"><button className="button primary" disabled={busy||!draftDepartment||!draftLevel||!weeklyOptions.some(a=>a.id===weeklyForm.assignmentId)}>{replacing?"Replace future classes":weeklyEditing ? "Save draft changes":"Add draft class"}</button>{(weeklyEditing||replacing) && <button className="button secondary" type="button" onClick={()=>{setWeeklyEditing(null);setReplacing(null);setWeeklyForm(weeklyBlank(weeklyForm));}}>Discard changes</button>}</div>
        </form>
        {!replacing&&draftDepartment&&draftLevel&&<TimetableLecturerPicker sessionId={sessionFilter} semester={semesterFilter} departmentId={draftDepartment} levelId={draftLevel} onAssigned={()=>{setRevision(n=>n+1);refreshOptions(n=>n+1);}} openInitially={!weeklyOptions.length}/>}
        <h3>Unpublished weekly classes ({visibleDrafts.length})</h3>
        <div className="weekly-table-wrap"><table className="weekly-table"><caption>Weekly draft schedule</caption><thead><tr><th>Weekday</th><th>Time</th><th>Course and lecturer</th><th>Venue</th><th>Repeats</th><th>Actions</th></tr></thead><tbody>
        {visibleDrafts.map(d=><tr key={d.id}><th scope="row">{weekdays[d.weekday-1]}</th><td>{d.startTime} – {d.endTime}<br/><small>{durationLabel(d.startTime,d.endTime)}</small></td><td><strong>{d.course.code} · {d.course.title}</strong><br/>{d.lecturer}<br/><small>{d.course.department} · {d.course.level}</small></td><td>{d.venue}</td><td>{d.firstDate} through {d.lastDate}</td><td><div className="document-page-actions"><button className="button secondary" disabled={busy} onClick={()=>{setReplacing(null);setWeeklyEditing(d);setSessionFilter(d.course.sessionId);setSemesterFilter(String(d.course.semester));setDraftDepartment(d.course.departmentId);setDraftLevel(d.course.levelId);setWeeklyForm({assignmentId:d.assignmentId,weekday:d.weekday,startTime:d.startTime,endTime:d.endTime,firstDate:d.firstDate,lastDate:d.lastDate,venue:d.venue});}}>Edit draft</button><button className="button secondary" disabled={busy} onClick={()=>removeWeekly(d)}>Remove draft</button></div></td></tr>)}
        {!visibleDrafts.length && <tr><td colSpan={6}>No weekly drafts yet.</td></tr>}</tbody></table></div>
        <button className="button primary" disabled={busy || !visibleDrafts.length || Boolean(weeklyEditing||replacing)} onClick={publishWeekly}>Publish timetable</button>
      </section>}
      {workspace.canManage && <details className="student-card"><summary>Manage individual dated classes and exceptions</summary><section className="student-card" id="timetable-editor" ref={editorRef} tabIndex={-1}>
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
      </section></details>}
      <details className="student-card" open={student||undefined}><summary>{student?"Published schedule":"Advanced: dated meetings and exceptions"}</summary><section><h2>Published schedule</h2><div className="weekly-table-wrap"><table className="weekly-table"><caption>Weekly classes · Nigeria time</caption><thead><tr><th>Day</th><th>Time</th><th>Course and lecturer</th><th>Venue</th><th>Status / individual changes</th></tr></thead><tbody>
      {!groups.length && <tr><td colSpan={5}>No scheduled classes in these dates.</td></tr>}
      {groups.flatMap(([day, items]) => items.length ? items.map((meeting) => {
          const editable = meeting.canManage && meeting.status !== "CANCELLED" && new Date(meeting.startsAt) > new Date();
          return <tr key={meeting.id}><th scope="row">{dateLabel(day+"T12:00:00+01:00")}</th><td>{timeLabel(meeting.startsAt)} – {lagosDate(new Date(meeting.startsAt))===lagosDate(new Date(meeting.endsAt))?timeLabel(meeting.endsAt):dateLabel(meeting.endsAt)+" "+timeLabel(meeting.endsAt)}</td>
            <td>
              <strong>{meeting.course.code} · {meeting.course.title}</strong>
              <br/><span>{meeting.lecturer}</span><br/>
              <small>{meeting.course.programme} · {meeting.course.level} · {meeting.course.session} · Semester {meeting.course.semester}</small>
              </td><td>{meeting.venue}</td><td><p>{labels[meeting.status]}{meeting.canManage && meeting.cancellationReason ? " · " + meeting.cancellationReason : ""}</p>
            {editable && <div className="document-page-actions"><button className="button secondary" disabled={busy} onClick={() => { setCancelling(null); setEditing(meeting); editorRef.current?.parentElement?.setAttribute("open",""); setForm({ assignmentId: meeting.assignmentId, startsAt: fromLagosIso(meeting.startsAt), endsAt: fromLagosIso(meeting.endsAt), venue: meeting.venue }); }}>Edit class</button><button className="button secondary" disabled={busy} onClick={() => { setCancelling(meeting); setReason(""); }}>Cancel class</button></div>}
            {cancelling?.id === meeting.id && <form className="student-form" onSubmit={saveCancellation}>
              <label>Cancellation reason (internal)<textarea required minLength={3} maxLength={250} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></label>
              <div className="document-page-actions"><button className="button primary" disabled={busy || reason.trim().length < 3}>Confirm cancellation</button><button className="button secondary" type="button" disabled={busy} onClick={() => setCancelling(null)}>Keep class</button></div>
            </form>}
          </td></tr>;
        }) : [<tr key={day}><th scope="row">{dateLabel(day+"T12:00:00+01:00")}</th><td colSpan={4}>No scheduled classes.</td></tr>])}</tbody></table></div></section></details>
    </>}
    {!student && <TimetableFeedback admin={admin} meetings={records} currentSession={currentSession} revision={revision}/>}
  </div>;
}
