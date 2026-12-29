import { useEffect,useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { ErrorToast } from "./ToastNotifications.jsx";
import PrivateFileButton from "./PrivateFileButton.jsx";

const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
export const durationLabel=(start,end)=>{
  const mins=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
  if(!start||!end||mins(end)<=mins(start))return "";
  const duration=mins(end)-mins(start), hours=Math.floor(duration/60), minutes=duration%60;
  return [hours?hours+" hr":"",minutes?minutes+" min":""].filter(Boolean).join(" ");
};

export default function WeeklyTimetableMaster({currentSession,currentSemester,revision,onReplace}) {
  const [data,setData]=useState(null), [error,setError]=useState("");
  const [session,setSession]=useState(null),[department,setDepartment]=useState(""),[semester,setSemester]=useState(null),[level,setLevel]=useState("");
  const [reload,setReload]=useState(0);
  const selected=session===null?(currentSession?.id||""):session;
  const selectedSession=data?.options?.sessions.find(s=>s.id===selected)||(currentSession?.id===selected?currentSession:null);
  const canHaveSecond=!selected||!selectedSession||selectedSession.semesterCount!==1;
  const requestedSemester=semester===null?(selected===currentSession?.id&&currentSemester?String(currentSemester):""):semester;
  const selectedSemester=requestedSemester==="2"&&!canHaveSecond?"":requestedSemester;
  const filterKey=new URLSearchParams({...selected?{sessionId:selected}:{},...department?{departmentId:department}:{},...selectedSemester?{semester:selectedSemester}:{},...level?{levelId:level}:{}}).toString();
  useEffect(()=>{
    const refresh=()=>setReload(n=>n+1);
    window.addEventListener("focus",refresh);
    const timer=window.setInterval(()=>{if(!document.hidden)refresh();},30000);
    return()=>{window.removeEventListener("focus",refresh);window.clearInterval(timer);};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();setError("");
    api.get("/timetable/weekly/master?"+filterKey,{signal:controller.signal}).then(({data:r})=>{if(!controller.signal.aborted)setData({...r.data,filterKey});}).catch(e=>{if(!controller.signal.aborted)setError(apiErrorMessage(e));});
    return ()=>controller.abort();
  },[revision,reload,filterKey]);
  // Every configured scope is selectable even when no class is published yet.
  // Retain inactive/historical records as labelled options for past reports.
  const sessions=data?.options?.sessions||[];
  const departments=data?.options?.departments||[];
  const levels=data?.options?.levels||[];
  const filtered=data?.filterKey===filterKey?data.rules:[];
  const ready=data?.filterKey===filterKey;
  const pdfPath="/timetable/weekly/master.pdf?"+filterKey;
  return <section className="student-card">
    <h2>Official weekly timetable</h2>
    <p>See the complete published school schedule, including classes that start in a future week. Each row repeats on its weekday during the stated teaching period. Any individual date changes are noted in the schedule.</p>
    <ErrorToast message={error}/>
    <fieldset className="student-field-grid">
      <label>Academic session<select aria-label="Published academic session" value={session===null?"__current":session} onChange={e=>{setSession(e.target.value==="__current"?null:e.target.value);setSemester(null);}}><option value="__current">Follow Settings{currentSession?" · "+currentSession.name:" (no current year)"}</option><option value="">All academic sessions</option>{currentSession&&!sessions.some(s=>s.id===currentSession.id)&&<option value={currentSession.id}>{currentSession.name} (current)</option>}{sessions.map(s=><option key={s.id} value={s.id}>{s.name}{s.id===currentSession?.id?" (current)":""}{s.isActive===false?" (inactive)":""}</option>)}</select></label>
      <label>Semester<select aria-label="Published semester" value={semester===null?"__current":semester==="2"&&!canHaveSecond?"":semester} onChange={e=>setSemester(e.target.value==="__current"?null:e.target.value)}><option value="__current">Follow Settings{selectedSemester&&semester===null?" · Semester "+selectedSemester:""}</option><option value="">{canHaveSecond?"Both semesters":"All available semesters"}</option><option value="1">First semester</option>{canHaveSecond&&<option value="2">Second semester</option>}</select></label>
      <label>Department<select aria-label="Published department" value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(d=><option value={d.id} key={d.id}>{d.name}{d.isActive===false?" (inactive)":""}</option>)}</select></label>
      <label>Level<select aria-label="Published level" value={level} onChange={e=>setLevel(e.target.value)}><option value="">All levels</option>{levels.map(l=><option key={l.id} value={l.id}>{l.name}{l.isActive===false?" (inactive)":""}</option>)}</select></label>
    </fieldset>
    {ready&&!data.truncated&&<PrivateFileButton endpoint={pdfPath} filename="school-weekly-timetable.pdf">Download weekly timetable PDF</PrivateFileButton>}
    {ready&&data.truncated&&<p role="status">Some rules may be omitted. Contact the administrator to review the complete schedule.</p>}
    {!ready?<p role="status">{error?"The weekly timetable could not be loaded.":"Loading the published weekly timetable…"}</p>:<div className="weekly-table-wrap"><table className="weekly-table"><caption>Master weekly schedule · Nigeria time</caption><thead><tr><th>Weekday</th><th>Time / duration</th><th>Course and lecturer</th><th>Department / level</th><th>Venue</th><th>Teaching period</th><th>Status</th>{onReplace&&<th>Admin action</th>}</tr></thead><tbody>
      {weekdays.flatMap((day,i)=>{const items=filtered.filter(r=>r.weekday===i+1);return items.length?items.map(r=><tr key={r.id}><th scope="row">{day}</th><td>{r.startTime} – {r.endTime}<br/><small>{durationLabel(r.startTime,r.endTime)}</small></td><td><strong>{r.course.code} · {r.course.title}</strong><br/>{r.lecturer}</td><td>{r.course.department}<br/><small>{r.course.programme} · {r.course.level} · Sem {r.course.semester}</small></td><td>{r.venue}</td><td>{r.firstDate} – {r.lastDate}</td><td>{r.status==="PUBLISHED"?"Published":r.status==="UNAVAILABLE"?"Assignment unavailable":r.status==="REPLACED"?"Replaced":"No remaining classes"}{r.exceptions>0&&<small><br/>{r.exceptions} upcoming dated exceptions</small>}</td>{onReplace&&<td>{r.remaining>0&&r.status==="PUBLISHED"&&<button className="button secondary" type="button" onClick={()=>onReplace(r)}>Replace future classes</button>}</td>}</tr>):[<tr key={day}><th scope="row">{day}</th><td colSpan={onReplace?7:6}>No published weekly class.</td></tr>];})}
      </tbody></table></div>}
  </section>;
}
