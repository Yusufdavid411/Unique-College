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
  const selectedSemester=semester===null?(currentSemester?String(currentSemester):""):semester;
  const selected=session===null?(currentSession?.id||""):session;
  useEffect(()=>{
    const controller=new AbortController(); setError("");
    api.get("/timetable/weekly/master",{signal:controller.signal}).then(({data:r})=>{if(!controller.signal.aborted)setData(r.data);}).catch(e=>{if(!controller.signal.aborted)setError(apiErrorMessage(e));});
    return ()=>controller.abort();
  },[revision]);
  const rows=data?.rules||[];
  const sessions=[...new Map(rows.map(r=>[r.course.sessionId,r.course.session])).entries()];
  const departments=[...new Map(rows.filter(r=>!selected||r.course.sessionId===selected).map(r=>[r.course.departmentId,r.course.department])).entries()];
  const levels=[...new Map(rows.filter(r=>(!selected||r.course.sessionId===selected)&&(!department||r.course.departmentId===department)&&(!selectedSemester||r.course.semester===Number(selectedSemester))).map(r=>[r.course.levelId,r.course.level])).entries()];
  const filtered=rows.filter(r=>(!selected||r.course.sessionId===selected)&&(!department||department===r.course.departmentId)&&(!selectedSemester||r.course.semester===Number(selectedSemester))&&(!level||r.course.levelId===level));
  const pdfPath="/timetable/weekly/master.pdf?"+new URLSearchParams({...selected?{sessionId:selected}:{},...department?{departmentId:department}:{},...selectedSemester?{semester:selectedSemester}:{},...level?{levelId:level}:{}});
  return <section className="student-card">
    <h2>Official weekly timetable</h2>
    <p>See the complete published school schedule, including classes that start in a future week. Each row repeats on its weekday during the stated teaching period; individual date changes are shown in the dated schedule below.</p>
    <ErrorToast message={error}/>
    <fieldset className="student-field-grid">
      <label>Academic session<select value={selected} onChange={e=>{setSession(e.target.value);setDepartment("");setLevel("");}}><option value="">All published sessions</option>{currentSession&&!sessions.some(([id])=>id===currentSession.id)&&<option value={currentSession.id}>{currentSession.name} (current)</option>}{sessions.map(([id,name])=><option key={id} value={id}>{name}{id===currentSession?.id?" (current)":""}</option>)}</select></label>
      <label>Semester<select value={selectedSemester} onChange={e=>{setSemester(e.target.value);setLevel("");}}><option value="">Both semesters</option><option value="1">First semester</option><option value="2">Second semester</option></select></label>
      <label>Department<select value={department} onChange={e=>{setDepartment(e.target.value);setLevel("");}}><option value="">All departments</option>{departments.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>
      <label>Level<select value={level} onChange={e=>setLevel(e.target.value)}><option value="">All levels</option>{levels.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    </fieldset>
    {data&&!data.truncated&&<PrivateFileButton endpoint={pdfPath} filename="school-weekly-timetable.pdf">Download weekly timetable PDF</PrivateFileButton>}
    {data?.truncated&&<p role="status">Some rules may be omitted. Contact the administrator to review the complete schedule.</p>}
    {!data?<p role="status">{error?"The weekly timetable could not be loaded.":"Loading the published weekly timetable…"}</p>:<div className="weekly-table-wrap"><table className="weekly-table"><caption>Master weekly schedule · Nigeria time</caption><thead><tr><th>Weekday</th><th>Time / duration</th><th>Course and lecturer</th><th>Department / level</th><th>Venue</th><th>Teaching period</th><th>Status</th>{onReplace&&<th>Admin action</th>}</tr></thead><tbody>
      {weekdays.flatMap((day,i)=>{const items=filtered.filter(r=>r.weekday===i+1);return items.length?items.map(r=><tr key={r.id}><th scope="row">{day}</th><td>{r.startTime} – {r.endTime}<br/><small>{durationLabel(r.startTime,r.endTime)}</small></td><td><strong>{r.course.code} · {r.course.title}</strong><br/>{r.lecturer}</td><td>{r.course.department}<br/><small>{r.course.programme} · {r.course.level} · Sem {r.course.semester}</small></td><td>{r.venue}</td><td>{r.firstDate} – {r.lastDate}</td><td>{r.status==="PUBLISHED"?"Published":r.status==="UNAVAILABLE"?"Assignment unavailable":r.status==="REPLACED"?"Replaced":"No remaining classes"}{r.exceptions>0&&<small><br/>{r.exceptions} upcoming dated exceptions</small>}</td>{onReplace&&<td>{r.remaining>0&&r.status==="PUBLISHED"&&<button className="button secondary" type="button" onClick={()=>onReplace(r)}>Replace future classes</button>}</td>}</tr>):[<tr key={day}><th scope="row">{day}</th><td colSpan={onReplace?7:6}>No published weekly class.</td></tr>];})}
      </tbody></table></div>}
  </section>;
}
