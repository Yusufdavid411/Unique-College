import { Fragment, useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { notify } from "../../api/notifications.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import AdminPublicProgrammes from "../../components/AdminPublicProgrammes.jsx";
import AcademicWorkspace from "../../components/AcademicWorkspace.jsx";
import {GradingPolicies} from "./AdminAcademicRecords.jsx";
import ProgressionSettings from "../../components/ProgressionSettings.jsx";
import { useCurrentAcademicSession } from "../../context/AcademicSessionContext.jsx";

const sections = [["sessions", "Academic year (session)"], ["departments", "Departments & courses offered"], ["levels", "Study levels"]];

export default function AdminAcademic({ embedded = false, admissionsSection = null, openSection = "" }) {
  const confirm = useConfirmation();
  const currentSession = useCurrentAcademicSession();
  const [chosenSession,setChosenSession]=useState("");
  const [chosenSemester,setChosenSemester]=useState("");
  const [sessionDates,setSessionDates]=useState({startsAt:"",endsAt:""});
  const currentPeriodCard=useRef(null);
  const [teachingDates,setTeachingDates]=useState({startsOn:"",endsOn:""});
  useEffect(()=>{
    const controller=new AbortController();
    setTeachingDates({startsOn:"",endsOn:""});
    if(chosenSession&&chosenSemester)api.get("/academic/semester-period",{params:{sessionId:chosenSession,semester:chosenSemester},signal:controller.signal,notifyOnError:false}).then(({data})=>{if(!controller.signal.aborted&&data.data.teachingPeriod)setTeachingDates(data.data.teachingPeriod);}).catch(()=>{});
    return()=>controller.abort();
  },[chosenSession,chosenSemester]);
  useEffect(()=>{setChosenSession(currentSession.session?.id||"");setChosenSemester(currentSession.semester?String(currentSession.semester):"");},[currentSession.session?.id,currentSession.semester]);
  const [options, setOptions] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [candidates, setCandidates] = useState(null);
  const [initializerStatus, setInitializerStatus] = useState("");
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/academic/options", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setOptions(data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  async function create(event, type) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (type==="sessions") {
      // The backend generates the official name from these two dates.
      delete data.name;
    }
    setBusy(true); setError("");
    try {
      const response=await api.post(`/academic/${type}`, data); form.reset();
      if(type==="sessions"){setSessionDates({startsAt:"",endsAt:""});setChosenSession(response.data.data.id);setChosenSemester("");if(currentPeriodCard.current)currentPeriodCard.current.open=true;}
      notify({ title: "Academic record saved", message: "You can now use this record for student assignments.", type: "info" });
      if (type === "departments") setCandidates(null);
      setRevision(value => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function toggle(type, item) {
    if (busy) return; setBusy(true); setError("");
    try {
      await api.patch(`/academic/${type}/${item.id}`, { isActive: !item.isActive, ...(type==="sessions"?{}:{revision:item.revision}) });
      if (type === "departments") setCandidates(null);
      setRevision(value => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  function startEdit(type,item) {
    setError("");
    setEditing({type,id:item.id,revision:item.revision,previousName:item.name,previousCode:item.codeGenerated?"":item.code,name:item.name,code:item.codeGenerated?"":item.code});
  }
  async function saveEdit(event) {
    event.preventDefault();
    if(!editing || busy)return;
    const name=editing.name.trim(), code=editing.code.trim().toUpperCase();
    const update={revision:editing.revision,...(name!==editing.previousName?{name}:{}),...(code!==editing.previousCode?{code:code||null}:{})};
    if(Object.keys(update).length===1){setEditing(null);return;}
    setBusy(true);setError("");
    try {
      await api.patch(`/academic/${editing.type}/${editing.id}`,update);
      if(editing.type==="departments")setCandidates(null);
      setEditing(null);setRevision(value=>value+1);
      notify({title:"Academic record updated",message:"Existing student, course and department links are retained.",type:"info"});
    }catch(failure){setError(apiErrorMessage(failure));}
    finally{setBusy(false);}
  }
  async function reviewPublished() {
    if (busy) return; setBusy(true); setError(""); setInitializerStatus("");
    try { setCandidates((await api.get("/academic/departments/published-candidates")).data.data); }
    catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function initializePublished() {
    const names = (candidates || []).filter(row => row.status === "missing").map(row => row.name);
    if (busy || !names.length || !await confirm({
      title: "Add these published department names?",
      message: `Add ${names.join(", ")} to the academic registry. Existing and similarly named records will be left unchanged. No staff, programme or student will be assigned.`,
      confirmLabel: "Add departments"
    })) return;
    setBusy(true); setError(""); setInitializerStatus("");
    try {
      const { data } = await api.post("/academic/departments/initialize-published", { names });
      setInitializerStatus(`${data.data.created.length} department(s) added; ${data.data.skipped.length} already present or needing review.`);
      setRevision(value => value + 1);
      setCandidates((await api.get("/academic/departments/published-candidates")).data.data);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  async function editSession(event,item){
    event.preventDefault();if(busy)return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    const a=values.startsAt.slice(0,4),b=values.endsAt.slice(0,4);
    const data={name:a===b?a:a+"/"+b,startsAt:values.startsAt,endsAt:values.endsAt,semesterCount:Number(values.semesterCount)};
    if(!await confirm({title:"Save academic session changes?",message:"The name, dates and number of semesters will be updated. Existing students, applications and academic records retain the same session ID.",confirmLabel:"Save changes"}))return;
    setBusy(true);setError("");
    try{await api.patch("/academic/sessions/"+item.id,{...data,expected:{name:item.name,startsAt:item.startsAt,endsAt:item.endsAt,semesterCount:item.semesterCount||2}});setRevision(n=>n+1);currentSession.refresh?.();notify({title:"Academic session updated",type:"info"});}
    catch(failure){setError(apiErrorMessage(failure));}finally{setBusy(false);}
  }
  async function removeDepartment(item) {
    if (busy || !await confirm({ title:"Delete unused department?", message:`Permanently remove ${item.name} from the academic registry? Only unused departments can be deleted. Staff, student records and public website courses will not be removed.`, confirmLabel:"Delete department", danger:true })) return;
    setBusy(true); setError("");
    try { await api.delete("/academic/departments/"+item.id,{data:{revision:item.revision}}); setCandidates(null); setEditing(null); setRevision(value=>value+1); }
    catch(failure){ setError(apiErrorMessage(failure)); }
    finally{ setBusy(false); }
  }
  return <div className="admin-page">
    {!embedded && <header className="admin-header"><span className="eyebrow">Academic registry</span><h1>Academic setup</h1><p>Start with the departments, then the academic year and study levels. Add subjects only when the school has supplied them.</p></header>}
    <ErrorToast message={error} />
    {!options ? <section className="form-panel"><p>{error ? "Academic setup could not load." : "Loading academic setup…"}</p>
      {error && <button type="button" className="button" onClick={() => setRevision(value => value + 1)}>Try again</button>}
    </section> : <div className="staff-accounts">
      <h2 className="settings-group-title">Academic session & admissions</h2>
      <details className="settings-panel" ref={currentPeriodCard} open={openSection?true:undefined}><summary>Choose the current academic session</summary><section className="form-panel"><h2>Current academic period</h2><p>Select the school year and semester once. Workspaces use these defaults; earlier records remain available.</p>
      <form className="student-form" onSubmit={async event=>{event.preventDefault();if(busy||!chosenSession||!currentSession.select)return;setBusy(true);setError("");try{await currentSession.select(chosenSession,chosenSemester?Number(chosenSemester):null,teachingDates.startsOn&&teachingDates.endsOn?teachingDates:undefined);notify({title:"Current academic period saved",message:"Academic workspaces use this session and semester by default.",type:"info"});}catch(failure){setError(apiErrorMessage(failure));}finally{setBusy(false);}}}>
        <label>Current session<select aria-label="Current session" value={chosenSession} onChange={event=>{setChosenSession(event.target.value);setChosenSemester("");}} required disabled={currentSession.loading||busy}><option value="">Choose an active session</option>{options.sessions.filter(item=>item.isActive).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Current semester<select aria-label="Current semester" value={chosenSemester} disabled={busy||!chosenSession} onChange={e=>setChosenSemester(e.target.value)}><option value="">Not selected yet</option><option value="1">First semester</option>{(options.sessions.find(item=>item.id===chosenSession)?.semesterCount||2)===2&&<option value="2">Second semester</option>}</select></label>
        {chosenSemester&&<fieldset className="student-field-grid" disabled={busy}><label>Teaching starts (optional)<input type="date" value={teachingDates.startsOn} required={Boolean(teachingDates.endsOn)} onChange={e=>setTeachingDates(old=>({...old,startsOn:e.target.value}))}/></label><label>Teaching ends (optional)<input type="date" value={teachingDates.endsOn} min={teachingDates.startsOn||undefined} required={Boolean(teachingDates.startsOn)} onChange={e=>setTeachingDates(old=>({...old,endsOn:e.target.value}))}/></label><p>Set the approved semester teaching dates once, so the weekly timetable can reuse them. Do not include exam periods or holidays unless the school intends classes there.</p></fieldset>}
        <button className="button" disabled={busy||!chosenSession||Boolean(teachingDates.startsOn)!==Boolean(teachingDates.endsOn)||(chosenSession===currentSession.session?.id&&chosenSemester===String(currentSession.semester||"")&&teachingDates.startsOn===(currentSession.teachingPeriod?.startsOn||"")&&teachingDates.endsOn===(currentSession.teachingPeriod?.endsOn||""))}>Save current academic period</button>
        {!options.sessions.some(item=>item.isActive)&&<p>Create the academic year below first.</p>}{currentSession.error&&<p role="alert">{currentSession.error}</p>}
      </form></section></details>
      {sections.map(([type,title]) => <Fragment key={type}><details className="settings-panel" open={type==="sessions"&&openSection?true:undefined}>
        <summary>{type==="sessions"?"Create or edit academic session":title}</summary>
        <form className="form-panel" onSubmit={event => create(event,type)}>
          <h2>Add {type === "sessions" ? "academic session" : type.slice(0,-1)}</h2>
          <fieldset className="student-field-grid" disabled={busy}>
            {type !== "sessions" && <label>Name<input name="name" required minLength={2} maxLength={200} /></label>}
            {type!=="sessions" && <label>Code (optional)<input name="code" maxLength={30} /><small>Leave blank if not used</small></label>}
            {type === "programmes" && <label>Department<select name="departmentId" required defaultValue=""><option value="">Choose an active department</option>{options.departments.filter(item => item.isActive).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
            {type === "sessions" && <><label>Starts<input name="startsAt" type="date" value={sessionDates.startsAt} onChange={e=>setSessionDates(old=>({...old,startsAt:e.target.value}))} required /></label><label>Ends<input name="endsAt" type="date" value={sessionDates.endsAt} onChange={e=>setSessionDates(old=>({...old,endsAt:e.target.value}))} min={sessionDates.startsAt||undefined} required /></label>{sessionDates.startsAt&&sessionDates.endsAt&&<p role="status">Session: <strong>{sessionDates.startsAt.slice(0,4)===sessionDates.endsAt.slice(0,4)?sessionDates.startsAt.slice(0,4):sessionDates.startsAt.slice(0,4)+"/"+sessionDates.endsAt.slice(0,4)}</strong></p>}<label>Number of semesters<select name="semesterCount" defaultValue="2"><option value="1">One semester</option><option value="2">Two semesters</option></select></label></>}
          </fieldset>
          <div><button className="button" disabled={busy} type="submit">{type==="sessions"?"Create academic session":"Add record"}</button></div>
        </form>
        {type === "departments" && <section className="form-panel">
          <details><summary>Restore missing website department defaults</summary><h3>Existing published departments</h3>
          <p>Review the seven department defaults confirmed from the school's public Courses and leadership directory. Existing departments are never overwritten or re-enabled. The AI healthcare department is planned and remains inactive until the school approves activation.</p>
          <div><button className="button secondary" type="button" disabled={busy} onClick={reviewPublished}>Review existing published departments</button></div>
          {candidates && <>
            <div className="admin-list">{candidates.map(row => <article className="admin-list-item" key={row.name}>
              <div><strong>{row.name}</strong><span>{row.status === "missing" ? (row.planned ? "Ready to add as planned (inactive)" : "Ready to add") : row.status === "existing" ? "Already in the registry" : "Similar name in registry — review manually"}</span>
                {row.matches.map(item => <small key={item.id}>{item.name}{item.isActive ? "" : " (inactive; remains unchanged)"}</small>)}
              </div>
            </article>)}</div>
            <div><button className="button" type="button" disabled={busy || !candidates.some(row => row.status === "missing")} onClick={initializePublished}>Add existing published departments</button></div>
          </>}
          {initializerStatus && <p className="admin-feedback" role="status">{initializerStatus}</p>}
          </details>
        </section>}
        <div className="admin-list academic-record-list">{!options[type].length ? <p>No records configured.</p> : options[type].map(item => <article className="admin-list-item" key={item.id} style={{flexWrap:"wrap"}}>
          <div><strong>{item.name}</strong>
            {type!=="sessions" && !item.codeGenerated && <span>{item.code}</span>}
            {type === "sessions" && <span>{item.startsAt.slice(0,10)} — {item.endsAt.slice(0,10)} · {item.semesterCount||2} semester{item.semesterCount===1?"":"s"}</span>}
            {type === "programmes" && item.department && <span>{item.department.name}</span>}
            <small>{item.isActive ? "Available for assignment" : "Unavailable for new assignments"}</small>

          </div>
          <div className="portal-form-actions">{type==="sessions"&&<details><summary>Edit academic session</summary><form className="student-form" key={item.name+item.startsAt+item.endsAt+item.semesterCount} onSubmit={e=>editSession(e,item)}><p>The session name is generated from the selected start and end years.</p><label>Starts<input type="date" name="startsAt" required defaultValue={item.startsAt.slice(0,10)}/></label><label>Ends<input type="date" name="endsAt" required defaultValue={item.endsAt.slice(0,10)}/></label><label>Number of semesters<select name="semesterCount" defaultValue={item.semesterCount||2}><option value="1">One</option><option value="2">Two</option></select></label><button type="submit" disabled={busy}>Save changes</button></form></details>}{type!=="sessions" && <button type="button" disabled={busy} onClick={()=>startEdit(type,item)}>Edit</button>}

          {type==="departments" && <button type="button" disabled={busy} onClick={()=>removeDepartment(item)}>Delete</button>}
          <button type="button" disabled={busy} onClick={() => toggle(type,item)}>{item.isActive ? "Disable" : "Enable"}</button></div>
          {editing?.id===item.id && editing.type===type && <form className="student-form" onSubmit={saveEdit} style={{flexBasis:"100%",minWidth:0}}>
            <fieldset className="student-field-grid" disabled={busy}>
              <label>New name<input required minLength={2} maxLength={200} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
              <label>New code (optional)<input maxLength={30} value={editing.code} onChange={e=>setEditing({...editing,code:e.target.value})}/><small>Leave blank if not used</small></label>
            </fieldset>
            <div className="portal-form-actions"><button className="button" disabled={busy}>Save changes</button><button type="button" className="button secondary" disabled={busy} onClick={()=>setEditing(null)}>Cancel edit</button></div>
          </form>}
        </article>)}</div>
      {type === "departments" && <AdminPublicProgrammes />}
      {type === "levels" && <details><summary>Set next level for promotion</summary><ProgressionSettings/></details>}
      </details>{type==="sessions"&&<>{admissionsSection}<h2 className="settings-group-title">Departments, levels & subjects</h2></>}</Fragment>)}
      <details className="settings-panel"><summary>Subjects taught in each department</summary><AcademicWorkspace mode="subjects" key={revision} /></details>
      <details className="settings-panel"><summary>Results, grading & CGPA policy</summary><GradingPolicies/></details>
    </div>}
  </div>;
}
