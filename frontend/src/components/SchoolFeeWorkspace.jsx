import { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { ErrorToast } from "./ToastNotifications.jsx";
import { useCurrentAcademicSession } from "../context/AcademicSessionContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import SchoolFeeInvoiceCard, { feeMoney, feePeriod } from "./SchoolFeeInvoiceCard.jsx";

const empty = () => ({programmeId:"",sessionId:"",levelId:"",semester:0,title:"",lines:[{label:"",amount:""}]});
export default function SchoolFeeWorkspace({ mode="all" }) {
  const showSettings=mode!=="operations", showOperations=mode!=="settings";
  const { user } = useAuth();
  const {session:currentSession,semester:currentSemester}=useCurrentAcademicSession();
  const [invoiceSession,setInvoiceSession]=useState(null);
  const confirm = useConfirmation();
  const allowed = permission => user.role==="ADMIN" || user.permissions?.includes(permission);
  const read=allowed("school_fees.read"), manage=allowed("school_fees.manage"), approve=allowed("school_fees.approve"), verify=allowed("school_fees.verify");
  const [workspace,setWorkspace] = useState(null), [draft,setDraft]=useState(empty), [invoicePage,setInvoicePage]=useState(null), [page,setPage]=useState(1), [filter,setFilter]=useState(""), [revision,setRevision]=useState(0), [error,setError]=useState(""), [message,setMessage]=useState(""), [busy,setBusy]=useState(false);
  const [selectedSchedule,setSelectedSchedule]=useState(""), [enrolments,setEnrolments]=useState(null), [enrolmentId,setEnrolmentId]=useState(""), [approvalRefs,setApprovalRefs]=useState({});
  const requestBusy=useRef(false);
  useEffect(()=>{if(currentSession && workspace?.sessions.some(s=>s.id===currentSession.id)){
    setDraft(old=>old.sessionId?old:{...old,sessionId:currentSession.id,semester:currentSemester||old.semester});
    setInvoiceSession(old=>old===null?currentSession.id:old);
  }},[currentSession?.id,currentSemester,workspace]);
  useEffect(()=>{
    if(!read)return;
    const controller=new AbortController();
    api.get("/school-fees/admin/workspace",{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setWorkspace(data.data);}).catch(f=>{if(!controller.signal.aborted)setError(apiErrorMessage(f));});
    return ()=>controller.abort();
  },[read,revision]);
  useEffect(()=>{
    if(!read || !showOperations)return;
    const controller=new AbortController();setInvoicePage(null);
    api.get("/school-fees/admin/invoices",{signal:controller.signal,params:{page,...(filter?{scheduleId:filter}:{}),...(invoiceSession?{sessionId:invoiceSession}:{})}}).then(({data})=>{if(!controller.signal.aborted)setInvoicePage(data.data);}).catch(f=>{if(!controller.signal.aborted)setError(apiErrorMessage(f));});
    return ()=>controller.abort();
  },[read,revision,page,filter,showOperations,invoiceSession]);
  useEffect(()=>{
    setEnrolments(null);setEnrolmentId("");
    if(!read||!manage||!selectedSchedule)return;
    const controller=new AbortController();
    api.get("/school-fees/admin/schedules/"+selectedSchedule+"/enrolments",{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setEnrolments(data.data);}).catch(f=>{if(!controller.signal.aborted)setError(apiErrorMessage(f));});
    return ()=>controller.abort();
  },[read,manage,selectedSchedule,revision]);
  async function perform(operation,success,after){
    if(requestBusy.current)return;
    requestBusy.current=true;setBusy(true);setError("");setMessage("");
    try { const response=await operation();setMessage(typeof success==="function"?success(response.data.data):success);after?.();setRevision(n=>n+1); }
    catch(failure){setError(apiErrorMessage(failure));}finally{requestBusy.current=false;setBusy(false);}
  }
  function change(key,value){setDraft(previous=>({...previous,[key]:value}));}
  function lineChange(index,key,value){change("lines",draft.lines.map((line,i)=>i===index?{...line,[key]:value}:line));}
  async function submitDraft(event){
    event.preventDefault();
    await perform(()=>api.post("/school-fees/admin/schedules",draft),"Draft saved. Approval is required before issuing invoices.",()=>setDraft(empty()));
  }
  async function approveDraft(schedule){
    const approvalReference=approvalRefs[schedule.id]?.trim();
    if(!approvalReference || approvalReference.length<3){setError("Enter the school's official approval reference.");return;}
    if(!await confirm({title:"Approve this fee schedule?",message:"Confirm the institution has formally approved these exact fees. "+feeMoney(schedule.amount)+" will be quoted for matching academic enrolments. Existing invoices will never be changed.",confirmLabel:"Approve fees"}))return;
    await perform(()=>api.post("/school-fees/admin/schedules/"+schedule.id+"/approve",{approvalReference}),"Official fee schedule approved.");
  }
  async function retire(schedule){
    if(!await confirm({title:"Retire fee schedule?",message:"This stops new invoices on the schedule. Issued quotes and payment records remain unchanged.",confirmLabel:"Retire schedule"}))return;
    await perform(()=>api.post("/school-fees/admin/schedules/"+schedule.id+"/retire",{}),"Fee schedule retired.",()=>{if(selectedSchedule===schedule.id)setSelectedSchedule("");});
  }
  async function issue(event){
    event.preventDefault();
    const schedule=workspace.schedules.find(item=>item.id===selectedSchedule), enrolment=enrolments.find(item=>item.id===enrolmentId);
    if(!schedule||!enrolment||enrolment.existingInvoice)return;
    if(!await confirm({title:"Issue school-fee invoice?",message:enrolment.name+" · "+feeMoney(schedule.amount)+" · "+feePeriod(schedule.semester)+". This creates an immutable invoice, not a charge.",confirmLabel:"Issue invoice"}))return;
    await perform(()=>api.post("/school-fees/admin/invoices",{scheduleId:selectedSchedule,enrolmentId}),"Invoice issued.");
  }
  async function check(reference){
    await perform(()=>api.post("/school-fees/admin/verify",{reference}),result=>result.status==="VERIFIED"?(result.mode==="test"?"Demo verified; real balance remains unpaid.":"Live payment verified."):"Payment not confirmed by the provider.");
  }
  if(!read)return <section className="student-card"><p>You do not have permission to access school-fee records.</p></section>;
  return <><header className="admin-header"><span className="eyebrow">Finance workspace</span><h1>{showOperations?"School fees":"Fee schedules"}</h1><p>{showOperations?"Issue invoices to confirmed enrolments and verify payment transactions.":"Configure the school’s approved fees. Issued invoices stay unchanged."}</p></header>
    <ErrorToast message={error}/>{message&&<p role="status">{message}</p>}
    {!workspace?<section className="student-card"><p>{error?"School fees could not be loaded.":"Loading school fees…"}</p>{error&&<button className="button" onClick={()=>setRevision(n=>n+1)}>Retry</button>}</section>:<>
      <section className="student-card"><h2>Payment configuration</h2><p>{workspace.gateway.ready?(workspace.gateway.mode==="test"?"Demo verification only; no real fees settle.":"Live school-fee payment gateway is ready."):"School-fee online payment has not been configured. Invoices may be issued after approval but no online collection is enabled."}</p></section>
      {showSettings&&manage&&<form className="student-card student-form" onSubmit={submitDraft}><h2>Draft fee schedule</h2><p>Enter institution-approved particulars. No prices are prefilled. Drafts cannot issue invoices.</p><fieldset className="student-field-grid" disabled={busy}>
        <label>Programme<select required value={draft.programmeId} onChange={e=>change("programmeId",e.target.value)}><option value="">Select programme</option>{workspace.programmes.map(p=><option key={p.id} value={p.id}>{p.department.name} · {p.name}</option>)}</select></label>
        <label>Academic session<select required value={draft.sessionId} onChange={e=>change("sessionId",e.target.value)}><option value="">Select session</option>{workspace.sessions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Level<select required value={draft.levelId} onChange={e=>change("levelId",e.target.value)}><option value="">Select level</option>{workspace.levels.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Billing period<select value={draft.semester} onChange={e=>change("semester",Number(e.target.value))}><option value={0}>Whole academic session</option><option value={1}>Semester 1</option><option value={2}>Semester 2</option></select></label>
        <label>Schedule title<input required maxLength={120} value={draft.title} onChange={e=>change("title",e.target.value)}/></label>
      </fieldset><h3>Fee items</h3>
      {draft.lines.map((line,index)=><fieldset key={index} className="student-field-grid" disabled={busy}><label>Fee description<input required value={line.label} maxLength={100} onChange={e=>lineChange(index,"label",e.target.value)}/></label><label>Amount (NGN)<input required inputMode="decimal" pattern="[0-9]{1,10}(\.[0-9]{1,2})?" value={line.amount} onChange={e=>lineChange(index,"amount",e.target.value)}/></label>{draft.lines.length>1&&<button type="button" className="button secondary" onClick={()=>change("lines",draft.lines.filter((_,i)=>i!==index))}>Remove item</button>}</fieldset>)}
      <div className="document-page-actions"><button className="button secondary" type="button" disabled={busy||draft.lines.length>=20} onClick={()=>change("lines",[...draft.lines,{label:"",amount:""}])}>Add fee item</button><button className="button primary" disabled={busy}>Save draft</button></div></form>}
      {showSettings&&<section className="student-card"><h2>Fee schedules</h2>{workspace.schedules.length===0?<p>No fee schedule has been recorded.</p>:workspace.schedules.map(schedule=><details key={schedule.id}><summary>{schedule.title} · {schedule.status} · {feeMoney(schedule.amount)}</summary><p>{schedule.programme.department.name} · {schedule.programme.name} · {schedule.session.name} · {schedule.level.name} · {feePeriod(schedule.semester)}</p>
        <div className="admin-list">{schedule.lines.map(line=><div className="admin-list-item" key={line.label}><div><strong>{line.label}</strong></div>{feeMoney(line.amount)}</div>)}</div>
        {schedule.approvalReference&&<p>Approval reference: {schedule.approvalReference}</p>}
        {approve&&schedule.status==="DRAFT"&&<div className="student-form"><label>Institutional approval reference<input maxLength={200} value={approvalRefs[schedule.id]||""} onChange={e=>setApprovalRefs(p=>({...p,[schedule.id]:e.target.value}))}/></label><button type="button" className="button primary" disabled={busy} onClick={()=>approveDraft(schedule)}>Approve schedule</button></div>}
        {approve&&schedule.status!=="RETIRED"&&<div><button type="button" className="button secondary" disabled={busy} onClick={()=>retire(schedule)}>Retire schedule</button></div>}
      </details>)}</section>}
      {showOperations&&manage&&<form className="student-card student-form" onSubmit={issue}><h2>Issue invoice</h2><p>Only confirmed admitted students matching the selected approved schedule appear here.</p><label>Approved fee schedule<select required value={selectedSchedule} disabled={busy} onChange={e=>setSelectedSchedule(e.target.value)}><option value="">Select schedule</option>{workspace.schedules.filter(item=>item.status==="APPROVED").map(item=><option key={item.id} value={item.id}>{item.title} · {item.programme.name} · {item.session.name} · {item.level.name} · {feePeriod(item.semester)}</option>)}</select></label>
        {selectedSchedule&&<label>Confirmed enrolment<select required disabled={busy||!enrolments} value={enrolmentId} onChange={e=>setEnrolmentId(e.target.value)}><option value="">{enrolments?"Select student":"Loading matching students…"}</option>{enrolments?.map(item=><option disabled={!!item.existingInvoice} key={item.id} value={item.id}>{item.name} · {item.studentNumber}{item.existingInvoice?" (already invoiced)":""}</option>)}</select></label>}
        {selectedSchedule&&enrolments?.length===0&&<p>No matching confirmed students.</p>}<button disabled={busy||!enrolmentId} className="button primary">Issue invoice</button>
      </form>}
      {showOperations&&<><section className="student-card"><h2>Issued invoices</h2><label>Academic session<select value={invoiceSession||""} onChange={e=>{setInvoiceSession(e.target.value);setFilter("");setPage(1);}}><option value="">All sessions</option>{workspace.sessions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Filter by schedule<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="">All schedules</option>{workspace.schedules.filter(item=>!invoiceSession||item.session.id===invoiceSession).map(item=><option key={item.id} value={item.id}>{item.title} · {item.session.name} · {item.programme.name} · {item.level.name}</option>)}</select></label></section>
      {!invoicePage?<p>Loading invoices…</p>:<>{!invoicePage.items.length&&<section className="student-card"><p>No invoices in this selection.</p></section>}{invoicePage.items.map(invoice=><SchoolFeeInvoiceCard key={invoice.id} invoice={invoice} finance gateway={workspace.gateway} busy={busy} canVerify={verify} onVerify={check}/>)}<nav aria-label="Invoice pages" className="document-page-actions"><button disabled={busy||page===1} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page}</span><button disabled={busy||page*30>=invoicePage.total} onClick={()=>setPage(n=>n+1)}>Next</button></nav></>}</>}
    </>}
  </>;
}
