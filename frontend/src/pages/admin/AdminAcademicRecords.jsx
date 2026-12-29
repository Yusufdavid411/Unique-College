import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { useCurrentAcademicSession } from "../../context/AcademicSessionContext.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import PrivateFilePreview from "../../components/PrivateFilePreview.jsx";
import CompletionWorkspace from "../../components/CompletionWorkspace.jsx";

const emptyPolicy = () => ({ name: "", scaleMax: "", components: [{ name: "", weight: "" }], bands: [{ label: "", minimum: "", points: "" }, { label: "", minimum: "", points: "" }], repeatRule: "" });
export function GradingPolicies() {
  const {session:currentSession}=useCurrentAcademicSession();
  const confirm = useConfirmation();
  const [options,setOptions] = useState(null);
  const [scope,setScope] = useState({ departmentId:"", sessionId:"" });
  const [fields,setFields] = useState(emptyPolicy);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{if(currentSession && options?.sessions.some(s=>s.id===currentSession.id))setScope(old=>old.sessionId?old:{...old,sessionId:currentSession.id});},[currentSession?.id,options]);
  const linked=options?.programmes.filter(item=>item.departmentId===scope.departmentId)||[];
  const selected = linked.length===1?options?.policies.find(item => item.programmeId === linked[0].id && item.sessionId === scope.sessionId):null;
  useEffect(() => {
    const controller = new AbortController();
    api.get("/academic-records/policies", { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setOptions(data.data); }).catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    setFields(selected ? { name: selected.name, scaleMax: String(selected.scaleMax), components: selected.components.map(item => ({ ...item, weight: String(item.weight) })), bands: selected.bands.map(item => ({ ...item, minimum: String(item.minimum), points: String(item.points) })), repeatRule: selected.repeatRule } : emptyPolicy());
  }, [scope, selected?.id, selected?.updatedAt]);
  const changeRow = (kind,index,key,value) => setFields(current => ({ ...current, [kind]: current[kind].map((item,i) => i===index ? { ...item,[key]:value } : item) }));
  async function save(event) {
    event.preventDefault(); if (busy) return; setBusy(true); setError("");
    try {
      await api.put("/academic-records/policies", { ...scope, version: selected?.updatedAt || null, name: fields.name, scaleMax: Number(fields.scaleMax), repeatRule: fields.repeatRule, components: fields.components.map(item=>({...item,weight:Number(item.weight)})), bands: fields.bands.map(item=>({...item,minimum:Number(item.minimum),points:Number(item.points)})) });
      setRevision(value=>value+1);
    } catch (failure) { setError(apiErrorMessage(failure)); } finally { setBusy(false); }
  }
  async function approve() {
    if (busy || !await confirm({ title: "Approve institutional grading policy?", message: "Confirm the school has authorized these exact weights, thresholds, points and repeat rule. Approval locks this policy for the department/session; published legacy results will not be regraded.", confirmLabel: "Approve saved policy" })) return;
    setBusy(true);setError("");
    try { await api.post(`/academic-records/policies/${selected.id}/approve`, { version: selected.updatedAt, institutionalConfirmation:true });setRevision(value=>value+1); } catch(failure){setError(apiErrorMessage(failure));} finally{setBusy(false);}
  }
  const locked = selected?.status==="APPROVED";
  const dirty = selected && (fields.name !== selected.name || Number(fields.scaleMax) !== Number(selected.scaleMax) || fields.repeatRule !== selected.repeatRule || JSON.stringify(fields.components.map(part=>[part.name,Number(part.weight)])) !== JSON.stringify(selected.components.map(part=>[part.name,part.weight])) || JSON.stringify(fields.bands.map(band=>[band.label,Number(band.minimum),Number(band.points)])) !== JSON.stringify(selected.bands.map(band=>[band.label,band.minimum,band.points])));
  return <section className="form-panel"><h2>Grading scales & assessment weighting</h2><p>Enter approved policy values for a particular department and session. No grade bands, grade points or assessment weights are assumed.</p><ErrorToast message={error} />
    {!options ? <p role="status">Loading academic options…</p> : <>
      <div className="student-field-grid">
        <label>Department<select aria-label="Grading department" value={scope.departmentId} disabled={busy} onChange={event=>setScope({...scope,departmentId:event.target.value})}><option value="">Choose department</option>{options.departments.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Academic session<select aria-label="Grading academic session" value={scope.sessionId} disabled={busy} onChange={event=>setScope({...scope,sessionId:event.target.value})}><option value="">Choose session</option>{options.sessions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      {linked.length>1&&<p>Conflicting study records need administrator review before policy setup.</p>}{scope.departmentId && scope.sessionId && linked.length<=1 && <form className="student-form" onSubmit={save}><p>Status: {selected?.status || "Not configured"}</p>
        <fieldset className="student-form" disabled={busy||locked}>
          <label>Policy name<input required maxLength={80} value={fields.name} onChange={event=>setFields({...fields,name:event.target.value})} /></label>
          <label>Maximum grade point<input type="number" min=".01" max={100} step=".01" required value={fields.scaleMax} onChange={event=>setFields({...fields,scaleMax:event.target.value})} /></label>
          <label>CGPA repeat rule<select required value={fields.repeatRule} onChange={event=>setFields({...fields,repeatRule:event.target.value})}><option value="">Choose school-approved rule</option><option value="ALL_ATTEMPTS">Include all attempts</option><option value="LATEST_ATTEMPT">Include only latest attempt for repeated course code</option></select></label>
          <h3>Assessment components</h3><p>Each component score is out of 100. Approved weights must add up to exactly 100%.</p>
          {fields.components.map((part,i)=><fieldset key={i} className="student-field-grid"><legend>Component {i+1}</legend><label>Name<input required value={part.name} maxLength={80} onChange={event=>changeRow("components",i,"name",event.target.value)} /></label><label>Weight (%)<input required type="number" min=".01" max={100} step=".01" value={part.weight} onChange={event=>changeRow("components",i,"weight",event.target.value)} /></label>{fields.components.length>1&&<button type="button" className="button secondary" onClick={()=>setFields({...fields,components:fields.components.filter((_,pos)=>pos!==i)})}>Remove</button>}</fieldset>)}
          <button className="button secondary" type="button" disabled={fields.components.length>=20} onClick={()=>setFields({...fields,components:[...fields.components,{name:"",weight:""}]})}>Add component</button>
          <h3>Grade bands</h3><p>Use the inclusive minimum score for each grade; the lowest must start at zero. Enter the actual school-approved grade points.</p>
          {fields.bands.map((band,i)=><fieldset key={i} className="student-field-grid"><legend>Grade band {i+1}</legend><label>Grade label<input required value={band.label} maxLength={20} onChange={event=>changeRow("bands",i,"label",event.target.value)} /></label><label>Minimum score (%)<input required type="number" min={0} max={100} step=".01" value={band.minimum} onChange={event=>changeRow("bands",i,"minimum",event.target.value)} /></label><label>Grade points<input required type="number" min={0} max={100} step=".01" value={band.points} onChange={event=>changeRow("bands",i,"points",event.target.value)} /></label>{fields.bands.length>2&&<button type="button" className="button secondary" onClick={()=>setFields({...fields,bands:fields.bands.filter((_,pos)=>pos!==i)})}>Remove</button>}</fieldset>)}
          <button type="button" className="button secondary" disabled={fields.bands.length>=20} onClick={()=>setFields({...fields,bands:[...fields.bands,{label:"",minimum:"",points:""}]})}>Add grade band</button>
        </fieldset>{!locked&&<div className="document-page-actions"><button className="button primary" disabled={busy} type="submit">Save draft policy</button>{selected&&<button className="button secondary" disabled={busy||dirty} type="button" onClick={approve}>Approve saved school policy</button>}</div>}
      </form>}
    </>}
  </section>;
}
function TranscriptReview() {
  const confirm=useConfirmation();
  const [items,setItems]=useState(null);
  const [preview,setPreview]=useState({});
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{const controller=new AbortController();api.get("/academic-records/transcripts",{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setItems(data.data);}).catch(failure=>{if(!controller.signal.aborted)setError(apiErrorMessage(failure));});return()=>controller.abort();},[revision]);
  async function inspect(item) {
    try {const {data}=await api.get(`/academic-records/transcripts/${item.id}/preview`);setPreview(current=>({...current,[item.id]:data.data}));}catch(failure){setError(apiErrorMessage(failure));}
  }
  async function review(event,item) {
    event.preventDefault();if(busy)return;const fields=new FormData(event.currentTarget),action=fields.get("action");
    if(action==="ISSUE"&&!preview[item.id]){setError("Review the published result snapshot first.");return;}
    if(!await confirm({title:action==="ISSUE"?"Issue private transcript snapshot?":"Decline transcript request?",message:"The transcript contains published results only. It is a dated private student copy, not a graduation certificate or a public document.",confirmLabel:"Confirm decision"}))return;
    setBusy(true);setError("");
    try{await api.post(`/academic-records/transcripts/${item.id}/review`,{action,note:fields.get("note"),version:item.updatedAt,reviewed:true,...(action==="ISSUE"?{reviewHash:preview[item.id].reviewHash}:{})});setPreview({});setRevision(value=>value+1);}catch(failure){setError(apiErrorMessage(failure));}finally{setBusy(false);}
  }
  return <section className="form-panel"><h2>Transcript requests</h2><ErrorToast message={error}/>{!items?<p role="status">Loading requests…</p>:items.length===0?<p>No requests have been submitted.</p>:items.map(item=><article key={item.id} className="student-card"><h3>{item.student.user.name} · {item.student.application.studentNumber}</h3><p>{item.programme.name} · {item.status}</p><p>{item.purpose}</p>
    {item.status==="REQUESTED"&&<><button className="button secondary" type="button" onClick={()=>inspect(item)}>Review published results</button>{preview[item.id]&&<><p>{preview[item.id].rows.length} published result(s); {preview[item.id].terms.reduce((sum,term)=>sum+term.pendingCount,0)} approved registration results pending. {preview[item.id].cgpa.value==null?preview[item.id].cgpa.reason:"CGPA "+preview[item.id].cgpa.value}</p><ul>{preview[item.id].rows.map(row=><li key={row.id}>{row.session} · {row.code} · {row.score}/100 · {row.grade?.label||"Unconfigured"}</li>)}</ul></>}
      <form className="student-form" onSubmit={event=>review(event,item)}><label>Decision<select name="action"><option value="ISSUE">Issue private snapshot</option><option value="DECLINE">Decline request</option></select></label><label>Review note<textarea name="note" maxLength={1000} placeholder="Required when declining"/></label><label className="check-field"><input type="checkbox" required/> I have reviewed this request.</label><button className="button primary" disabled={busy}>Record decision</button></form>
    </>}{item.status==="ISSUED"&&<PrivateFilePreview endpoint={`/academic-records/transcripts/${item.id}/pdf`} label="Issued private transcript" buttonText="View transcript" filename="private-academic-transcript.pdf" allowDownload/>}{item.reviewNote&&<p>{item.reviewNote}</p>}</article>)}</section>;
}
export default function AdminAcademicRecords() {
  return <><header className="admin-header"><h1>Academic records</h1><p>Issue private transcripts and record verified programme completion. Grading policies are under Settings.</p></header><TranscriptReview/><CompletionWorkspace embedded/></>;
}
