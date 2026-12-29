import { useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";

export default function AdminBulkAdmissionSession({ applications = [], sessions = [], onUpdated }) {
  const { user } = useAuth();
  const confirm=useConfirmation();
  const [selected,setSelected]=useState([]);
  const [targetId,setTargetId]=useState("");
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const eligible=applications.filter(row=>!row.admissionSessionId && row.canAssignAdmissionSession);
  const chosen=eligible.filter(row=>selected.includes(row.id));
  if(user?.role!=="ADMIN" || !eligible.length)return null;
  async function save(){
    const target=sessions.find(row=>row.id===targetId);
    if(!target||!chosen.length||chosen.length>100)return;
    if(!await confirm({title:"Confirm selected admission intakes",message:`Assign ${chosen.length} selected unassigned application(s) to ${target.name}? Only do this if each record belongs to that intake. Payment, screening, admission and enrolment history will not change.`,confirmLabel:"Assign selected"}))return;
    setSaving(true);setError("");
    try {
      const {data}=await api.patch("/applications/admission-session/bulk",{sessionId:target.id,confirmed:true,applications:chosen.map(({id,updatedAt})=>({id,updatedAt}))});
      setSelected([]);await onUpdated?.(data.data);
    }catch(err){setError(apiErrorMessage(err));}finally{setSaving(false);}
  }
  return <details className="form-card">
    <summary>Assign unclassified applicants ({eligible.length})</summary>
    <p>Choose only applicants whose intake you have verified. Up to 100 at a time.</p>
    <label>Admission session<select value={targetId} disabled={saving} onChange={e=>setTargetId(e.target.value)}>
      <option value="">Choose session</option>{sessions.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <button type="button" className="button secondary" disabled={saving || eligible.length>100} onClick={()=>setSelected(chosen.length===eligible.length?[]:eligible.map(row=>row.id))}>{chosen.length===eligible.length?"Clear selection":"Select all unassigned in this view"}</button>
    <div style={{maxHeight:"15rem",overflowY:"auto"}}>
      {eligible.map(row=><label key={row.id} style={{display:"flex",gap:".5rem",alignItems:"center"}}><input type="checkbox" checked={selected.includes(row.id)} disabled={saving || (!selected.includes(row.id) && chosen.length>=100)} onChange={e=>setSelected(previous=>e.target.checked?[...previous,row.id]:previous.filter(id=>id!==row.id))}/>{row.fullName}</label>)}
    </div>
    <button type="button" className="button primary" disabled={saving||!targetId||!chosen.length||chosen.length>100} onClick={save}>{saving?"Saving…":`Assign selected (${chosen.length})`}</button>
    {error&&<p role="alert">{error}</p>}
  </details>;
}
