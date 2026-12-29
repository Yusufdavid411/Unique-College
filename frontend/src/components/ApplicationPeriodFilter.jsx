import {useEffect,useState} from "react";
import {api,apiErrorMessage} from "../api/client.js";
import {Link} from "react-router-dom";
import {useAuth} from "../context/AuthContext.jsx";
import {portalPath} from "../api/portalLinks.js";
import {useCurrentAcademicSession,useAcademicCatalogueRevision} from "../context/AcademicSessionContext.jsx";
import {matchesApplicationPeriod} from "../api/applicationYear.js";
export function useApplicationPeriod(records,initialYear,initialSession){
  const context=useCurrentAcademicSession();
  const catalogueRevision=useAcademicCatalogueRevision();
  const [choiceOverride,setChoice]=useState(()=>initialYear?"year:"+initialYear:initialSession?"session:"+initialSession:null);
  const [sessions,setSessions]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[serverSession,setServerSession]=useState(null);
  const defaultSession=context.refresh&&!context.loading?context.session?.id:serverSession;
  const choice=choiceOverride??(defaultSession?"session:"+defaultSession:"");
  useEffect(()=>{const controller=new AbortController();api.get("/applications/registration-periods",{signal:controller.signal,notifyOnError:false}).then(({data})=>{
    if(!controller.signal.aborted){setSessions(data.data.sessions);setServerSession(data.data.currentSessionId);setError("");}
  }).catch(e=>{if(!controller.signal.aborted){setError(apiErrorMessage(e));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[catalogueRevision]);
  const year=choice?.startsWith("year:")?choice.slice(5):"";
  const sessionId=choice?.startsWith("session:")?choice.slice(8):"";
  const session=sessions.find(s=>s.id===sessionId);
  const visible=records.filter(r=>matchesApplicationPeriod(r,choice,sessions));
  const unassignedCount=records.filter(r=>!r.admissionSessionId).length;
  return {choice:choice||"",setChoice,sessions,year,sessionId,loading,error,visible,session,unassignedCount,label:session?session.name:sessionId==="unassigned"?"Not assigned":year};
}
export default function ApplicationPeriodFilter({period,disabled,onChange}){
  const {user}=useAuth();
  const {choice,setChoice,sessions,loading,error,year,sessionId,session,visible,unassignedCount}=period;
  return <div className="form-panel"><label>Academic session<select aria-label="Application academic session" value={choice} disabled={disabled||loading} onChange={e=>{setChoice(e.target.value);onChange?.();}}><option value="">All applications</option>
    {sessions.map(s=><option key={s.id} value={"session:"+s.id}>{s.name}</option>)}
    {(unassignedCount>0||sessionId==="unassigned")&&<option value="session:unassigned">Not assigned to a session ({unassignedCount})</option>}
    {year&&<option value={"year:"+year}>Legacy registration year {year}</option>}
    {sessionId&&sessionId!=="unassigned"&&!sessions.some(s=>s.id===sessionId)&&<option value={"session:"+sessionId}>Selected session</option>}
  </select></label>
  <small>{loading?"Loading academic sessions…":visible.length+" applicant"+(visible.length===1?"":"s")+(session?" in "+session.name:sessionId==="unassigned"?" not assigned to a session":year?" registered in "+year:" across all sessions")}. {user?.role==="ADMIN"&&<Link to={portalPath("/admin/settings")+"?tab=academic"}>Manage academic sessions</Link>}</small>
  {!!unassignedCount&&sessionId!=="unassigned"&&user?.role==="ADMIN"&&<p><button type="button" className="button secondary" disabled={disabled||loading} onClick={()=>{setChoice("session:unassigned");onChange?.();}}>Review {unassignedCount} unassigned applicants</button></p>}
  {error&&<p role="alert">Academic sessions could not load. Choose All applications to see all records.</p>}</div>;
}
