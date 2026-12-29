import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { notify } from "../../api/notifications.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import AdminPublicProgrammes from "../../components/AdminPublicProgrammes.jsx";
import AcademicWorkspace from "../../components/AcademicWorkspace.jsx";

const sections = [["departments", "Departments"], ["programmes", "Programmes"], ["sessions", "Academic sessions"], ["levels", "Levels"]];

export default function AdminAcademic() {
  const confirm = useConfirmation();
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
    setBusy(true); setError("");
    try {
      await api.post(`/academic/${type}`, data); form.reset();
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
  return <div className="admin-page">
    <header className="admin-header"><span className="eyebrow">Academic registry</span><h1>Academic setup</h1><p>Add the school's official departments, programmes, sessions and levels by name. A code is optional for departments, programmes and levels. This is separate from official course codes used in student course registration. Configure the programme, academic session and level before adding department courses below. No student is assigned automatically.</p></header>
    <ErrorToast message={error} /><AdminPublicProgrammes />
    {!options ? <section className="form-panel"><p>{error ? "Academic setup could not load." : "Loading academic setup…"}</p>
      {error && <button type="button" className="button" onClick={() => setRevision(value => value + 1)}>Try again</button>}
    </section> : <div className="staff-accounts">
      {sections.map(([type,title]) => <details className="settings-panel" key={type}>
        <summary>{title}</summary>
        <form className="form-panel" onSubmit={event => create(event,type)}>
          <h2>Add {type === "sessions" ? "academic session" : type.slice(0,-1)}</h2>
          <fieldset className="student-field-grid" disabled={busy}>
            <label>Name<input name="name" required minLength={2} maxLength={200} /></label>
            {type!=="sessions" && <label>Code (optional)<input name="code" maxLength={30} /><small>Leave blank if not used</small></label>}
            {type === "programmes" && <label>Department<select name="departmentId" required defaultValue=""><option value="">Choose an active department</option>{options.departments.filter(item => item.isActive).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
            {type === "sessions" && <><label>Starts<input name="startsAt" type="date" required /></label><label>Ends<input name="endsAt" type="date" required /></label></>}
          </fieldset>
          <div><button className="button" disabled={busy} type="submit">Add record</button></div>
        </form>
        {type === "departments" && <section className="form-panel">
          <h2>Existing published departments</h2>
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
        </section>}
        <div className="admin-list academic-record-list">{!options[type].length ? <p>No records configured.</p> : options[type].map(item => <article className="admin-list-item" key={item.id} style={{flexWrap:"wrap"}}>
          <div><strong>{item.name}</strong>
            {type!=="sessions" && !item.codeGenerated && <span>{item.code}</span>}
            {type === "sessions" && <span>{item.startsAt.slice(0,10)} — {item.endsAt.slice(0,10)}</span>}
            {type === "programmes" && item.department && <span>{item.department.name}</span>}
            <small>{item.isActive ? "Available for assignment" : "Unavailable for new assignments"}</small>
          </div>
          <div className="portal-form-actions">{type!=="sessions" && <button type="button" disabled={busy} onClick={()=>startEdit(type,item)}>Edit</button>}<button type="button" disabled={busy} onClick={() => toggle(type,item)}>{item.isActive ? "Disable" : "Enable"}</button></div>
          {editing?.id===item.id && editing.type===type && <form className="student-form" onSubmit={saveEdit} style={{flexBasis:"100%",minWidth:0}}>
            <fieldset className="student-field-grid" disabled={busy}>
              <label>New name<input required minLength={2} maxLength={200} value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
              <label>New code (optional)<input maxLength={30} value={editing.code} onChange={e=>setEditing({...editing,code:e.target.value})}/><small>Leave blank if not used</small></label>
            </fieldset>
            <div className="portal-form-actions"><button className="button" disabled={busy}>Save changes</button><button type="button" className="button secondary" disabled={busy} onClick={()=>setEditing(null)}>Cancel edit</button></div>
          </form>}
        </article>)}</div>
      </details>)}
      <AcademicWorkspace key={revision} />
    </div>}
  </div>;
}
