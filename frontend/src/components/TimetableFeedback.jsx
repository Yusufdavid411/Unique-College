import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { notify } from "../api/notifications.js";
import { ErrorToast } from "./ToastNotifications.jsx";

export default function TimetableFeedback({ admin, meetings, currentSession, revision }) {
  const [data,setData]=useState(null), [error,setError]=useState(""), [busy,setBusy]=useState(false), [change,setChange]=useState(0);
  const [sessionId,setSessionId]=useState(""),[meetingId,setMeetingId]=useState(""),[message,setMessage]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    api.get("/timetable/feedback",{signal:controller.signal}).then(({data:result})=>{if(!controller.signal.aborted){setData(result.data);setSessionId(prior=>prior || (result.data.sessions.some(s=>s.id===currentSession?.id)?currentSession.id:result.data.sessions[0]?.id || ""));}}).catch(e=>{if(!controller.signal.aborted)setError(apiErrorMessage(e));});
    return ()=>controller.abort();
  },[revision,change,currentSession?.id]);
  async function submit(event) {
    event.preventDefault();setBusy(true);setError("");
    try { await api.post("/timetable/feedback",{sessionId,...(meetingId?{meetingId}:{}),message});setMessage("");setMeetingId("");setChange(n=>n+1);notify({title:"Suggestion sent privately",type:"info"}); }
    catch(e){setError(apiErrorMessage(e));}finally{setBusy(false);}
  }
  async function resolve(id) {
    setBusy(true);setError("");
    try{await api.post("/timetable/feedback/"+id+"/resolve",{});setChange(n=>n+1);notify({title:"Feedback marked resolved",type:"info"});}
    catch(e){setError(apiErrorMessage(e));}finally{setBusy(false);}
  }
  return <section className="student-card">
    <h2>{admin?"Timetable feedback":"Suggest a timetable change"}</h2>
    <p>{admin?"Review staff complaints and suggestions. Resolving a suggestion does not change the published timetable.":"Send a private complaint or suggestion to the administrator. Your submission does not change the official timetable."}</p>
    <ErrorToast message={error}/>
    {!admin && !!data?.sessions.length && <form className="student-form" onSubmit={submit}><fieldset className="student-field-grid" disabled={busy}>
      <label>Published academic session<select required value={sessionId} onChange={e=>{setSessionId(e.target.value);setMeetingId("");}}>{data.sessions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Class (optional)<select value={meetingId} onChange={e=>setMeetingId(e.target.value)}><option value="">General timetable suggestion</option>{meetings.filter(m=>m.weekly && m.course.sessionId===sessionId).map(m=><option key={m.id} value={m.id}>{m.course.code} · {new Date(m.startsAt).toLocaleString("en-NG",{timeZone:"Africa/Lagos"})}</option>)}</select></label>
      <label>Your complaint or suggestion<textarea required minLength={5} maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/></label>
    </fieldset><button className="button primary" disabled={busy || !sessionId || message.trim().length<5}>Send to administrator</button></form>}
    {!admin && data && !data.sessions.length && <p>Feedback will be available once the administrator publishes a weekly timetable.</p>}
    {data && !data.feedback.length && <p>No timetable feedback yet.</p>}
    {data?.feedback.map(f=><article key={f.id} className="admin-list-item timetable-meeting"><div><strong>{f.session}{admin?" · "+f.staff:""}</strong><span>{f.meeting?f.meeting.course.code+" · "+new Date(f.meeting.startsAt).toLocaleString("en-NG",{timeZone:"Africa/Lagos"}):"General timetable suggestion"}</span><p style={{whiteSpace:"pre-wrap"}}>{f.message}</p><small>{f.resolvedAt?"Resolved":"Awaiting review"}</small></div>{admin && !f.resolvedAt && <button type="button" className="button secondary" disabled={busy} onClick={()=>resolve(f.id)}>Mark resolved</button>}</article>)}
    {data?.truncated && <p>Showing the first 200 feedback records.</p>}
  </section>;
}
