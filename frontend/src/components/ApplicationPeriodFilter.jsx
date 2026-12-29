import {useEffect,useState} from "react";
import {api,apiErrorMessage} from "../api/client.js";
import {useCurrentAcademicSession,useAcademicCatalogueRevision} from "../context/AcademicSessionContext.jsx";
import {applicationYears,matchesApplicationPeriod} from "../api/applicationYear.js";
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
  return {choice:choice||"",setChoice,years:applicationYears(records),sessions,year,sessionId,loading,error,visible,label:session?session.name:year};
}
export default function ApplicationPeriodFilter({period,disabled,onChange}){
  const {choice,setChoice,years,sessions,loading,error,year,sessionId}=period;
  return <div className="form-panel"><label>Application year or session<select aria-label="Application year or session" value={choice} disabled={disabled||loading} onChange={e=>{setChoice(e.target.value);onChange?.();}}><option value="">All registration dates</option>
    {!!sessions.length&&<optgroup label="Registered during academic session">{sessions.map(s=><option key={s.id} value={"session:"+s.id}>{s.name}</option>)}</optgroup>}
    {(years.length>0||year)&&<optgroup label="Registration year">{year&&!years.includes(year)&&<option value={"year:"+year}>{year}</option>}{years.map(y=><option key={y} value={"year:"+y}>{y}</option>)}</optgroup>}
    {sessionId&&!sessions.some(s=>s.id===sessionId)&&<option value={"session:"+sessionId}>Selected session</option>}
  </select></label><small>Filters the actual application registration date, not the student's eventual enrolment.</small>{error&&<p role="alert">Academic sessions could not load; year filters still work.</p>}</div>;
}
