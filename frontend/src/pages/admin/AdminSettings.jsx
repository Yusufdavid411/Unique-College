import { lazy, useEffect, useRef, useState } from "react";
import { Link,useLocation, useSearchParams } from "react-router-dom";
import {portalPath} from "../../api/portalLinks.js";
import "../../styles/admin-settings-hub.css";
import AdminNotice from "../../components/AdminNotice.jsx";
import LoadingButton from "../../components/LoadingButton.jsx";
import ChangePassword from "../../components/ChangePassword.jsx";
import AdmissionsDocumentsSettings from "../../components/AdmissionsDocumentsSettings.jsx";
import PlatformReadiness from "../../components/PlatformReadiness.jsx";
import { api, apiErrorMessage } from "../../api/client.js";
import { useAdmissions } from "../../context/AdmissionsContext.jsx";
import { useSchool } from "../../context/SchoolContext.jsx";
import { schoolSettingsFormValues, schoolSettingsSections } from "../../data/schoolSettings.js";
import { exampleSubmissionDeadline, watDate } from "../../data/admissionsExamples.js";

const AdminAcademic = lazy(()=>import("./AdminAcademic.jsx"));
const AdminUsers = lazy(()=>import("./AdminUsers.jsx"));
const AdminRoles = lazy(()=>import("./AdminRoles.jsx"));
const AcademicWorkspace = lazy(()=>import("../../components/AcademicWorkspace.jsx"));
const settingGroups = [
  ["academic","Academic setup","Departments, academic year, levels and subjects"],
  ["staff","Staff & access","Staff accounts, academic appointments and permission roles"],
  ["school","School & admissions","School profile, website information and application policies"],
  ["security","Account security","Change your password"]
];
export default function AdminSettings() {
  const [searchParams,setSearchParams] = useSearchParams();
  const { hash } = useLocation();
  const requested = searchParams.get("tab") || (hash ? "school" : "");
  const tab = settingGroups.some(([id])=>id===requested) ? requested : "";
  const view = searchParams.get("view");
  const group = settingGroups.find(([id])=>id===tab);
  const open = (id, subview) => setSearchParams(id ? {tab:id,...(subview?{view:subview}:{})} : {});
  return <div className="admin-page">
    <header className="admin-header"><span className="eyebrow">Administration</span><h1>Settings</h1><p>Set up the school here. Daily admissions, classes and results have their own workspaces.</p></header>
    {!tab ? <div className="admin-settings-hub" aria-label="Settings sections">{settingGroups.map(([id,title,description])=><button type="button" key={id} className="student-card settings-hub-card" onClick={()=>open(id)}><strong>{title}</strong><span>{description}</span><span className="settings-hub-open">Open →</span></button>)}</div> : <>
      <button className="button secondary" type="button" onClick={()=>open("")}>← All settings</button>
      <section className="settings-hub-heading"><h2>{group[1]}</h2><p>{group[2]}</p></section>
      {tab==="school" && <SchoolSettings />}
      {tab==="security" && <><ChangePassword embedded/><Link className="button secondary" to={portalPath("/admin/audit")}>Audit history</Link></>}
      {tab==="academic" && <AdminAcademic embedded />}
      {tab==="staff" && <>
        <div className="review-filters" role="group" aria-label="Staff settings">
          {[["accounts","Staff accounts"],["appointments","Academic appointments"],["roles","Permission roles"]].map(([id,title])=><button type="button" key={id} aria-pressed={(view||"accounts")===id} onClick={()=>open("staff",id)}>{title}</button>)}
        </div>
        {view==="appointments" ? <AcademicWorkspace mode="appointments" /> : view==="roles" ? <AdminRoles /> : <AdminUsers />}
      </>}
    </>}
  </div>;
}

function SchoolSettings() {
  const { hash } = useLocation();
  const dirtyFields = useRef(new Set());
  const [values, setValues] = useState(() => schoolSettingsFormValues());
  const [admissions, setAdmissions] = useState(null);
  const [acceptance, setAcceptance] = useState(null);
  const [saving, setSaving] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState({ type: "", message: "" });
  const { updateSchoolSettings } = useSchool();
  const { refresh: refreshAdmissions } = useAdmissions();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    Promise.all([api.get("/settings/school", { signal: controller.signal }), api.get("/settings/admissions", { signal: controller.signal }), api.get("/settings/acceptance-fee", { signal: controller.signal })])
      .then(([profile, policy, fee]) => { if (!controller.signal.aborted) { dirtyFields.current.clear(); setValues(schoolSettingsFormValues(profile.data.data)); setAdmissions(policy.data.data); setAcceptance(fee.data.data); } })
      .catch((error) => { if (!controller.signal.aborted) { setFailed(true); setNotice({ type: "error", message: apiErrorMessage(error, "Settings could not be loaded.") }); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!loading && hash === "#admissions-availability") {
      document.getElementById("admissions-availability")?.scrollIntoView({ block: "start" });
    }
  }, [hash, loading]);

  function changeField(key, value) {
    dirtyFields.current.add(key);
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  async function saveAdmissions(event) {
    event.preventDefault();
    if (saving) return;
    setSaving("admissions");
    setNotice({ type: "", message: "" });
    try {
      const { data } = await api.put("/settings/admissions", { open: admissions.open, message: admissions.message, applicationFee: admissions.applicationFee, closingDate: admissions.closingDate || "" });
      setAdmissions(data.data);
      setNotice({ type: "success", message: "Admissions settings saved." });
      refreshAdmissions();
    } catch (error) { setNotice({ type: "error", message: apiErrorMessage(error) }); }
    finally { setSaving(""); }
  }

  async function saveSection(event, section) {
    event.preventDefault();
    if (saving) return;
    setSaving(section.id);
    setNotice({ type: "", message: "" });
    try {
      const changes = Object.fromEntries(section.fields.map((field) => [field.key, values[field.key]]));
      const { data } = await api.patch("/settings/school", changes);
      updateSchoolSettings(data.data);
      section.fields.forEach((field) => dirtyFields.current.delete(field.key));
      setValues((previous) => ({ ...schoolSettingsFormValues(data.data), ...Object.fromEntries([...dirtyFields.current].map((key) => [key, previous[key]])) }));
      setNotice({ type: "success", message: `${section.title} saved. The website now uses these details.` });
    } catch (error) { setNotice({ type: "error", message: apiErrorMessage(error) }); }
    finally { setSaving(""); }
  }

  async function saveAcceptance(event) {
    event.preventDefault();
    if (saving) return;
    setSaving("acceptance");
    setNotice({ type: "", message: "" });
    try {
      const { data } = await api.put("/settings/acceptance-fee", acceptance);
      setAcceptance(data.data);
      setNotice({ type: "success", message: data.message });
    } catch (error) { setNotice({ type: "error", message: apiErrorMessage(error) }); }
    finally { setSaving(""); }
  }

  return <div className="school-settings">
    <AdminNotice type={notice.type}>{notice.message}</AdminNotice>
    {loading ? <p role="status">Loading school settings…</p> : failed ? <div className="empty-state"><p>Settings could not load.</p><button type="button" className="button" onClick={() => setRevision((value) => value + 1)}>Try again</button></div> : <>
      <section className="admissions-settings-group" aria-labelledby="admissions-settings-title">
      <header><h2 id="admissions-settings-title">Admissions setup</h2><p>Manage applications and reminders, screening fees and messages, acceptance fees, and admission letters in one place.</p></header>
      {admissions && <form className="form-panel" id="admissions-availability" onSubmit={saveAdmissions}>
        <h3>Applications and reminders</h3>
        <div className="settings-field-grid">
          <label>Status<select disabled={Boolean(saving)} value={String(admissions.open)} onChange={(event) => setAdmissions({ ...admissions, open: event.target.value === "true" })}><option value="false">Admissions closed</option><option value="true">Admissions open</option></select></label>
          <label>Application form price (NGN)<input disabled={Boolean(saving)} type="number" min="0" max="10000000" step="0.01" value={admissions.applicationFee ?? ""} onChange={(event) => setAdmissions({ ...admissions, applicationFee: event.target.value === "" ? null : Number(event.target.value) })} /></label>
          <label className="settings-full-width">Public admissions message<textarea disabled={Boolean(saving)} required minLength={5} maxLength={500} rows={3} value={admissions.message} onChange={(event) => setAdmissions({ ...admissions, message: event.target.value })} /></label>
          <label className="settings-full-width">Application submission deadline (WAT)<input type="date" disabled={Boolean(saving)} value={admissions.closingDate || ""} onChange={(event) => setAdmissions({ ...admissions, closingDate: event.target.value })} /><small>Reminders tell applicants to submit by 11:59 pm WAT on this date. It does not automatically close admissions and is separate from registration and O-level deadlines.</small></label>
        </div>
        <p>Review the deadline before sending reminders. Replace any provisional date with the school’s official date.</p>
        {(!admissions.closingDate || admissions.closingDate < watDate()) && <div><button type="button" className="button secondary" disabled={Boolean(saving)} onClick={() => setAdmissions({ ...admissions, closingDate: exampleSubmissionDeadline() })}>Suggest a deadline 30 days from today</button></div>}
        <details className="settings-help"><summary>How these controls work</summary><p>New applicants keep the form price quoted when they register. Closing admissions stops new registrations without removing existing applicants' access. Payments use the configured online checkout; bank instructions are no longer needed here.</p></details>
        <LoadingButton type="submit" disabled={Boolean(saving)} loading={saving === "admissions"} loadingText="Saving…">Save admissions settings</LoadingButton>
      </form>}
      {acceptance && <form className="form-panel" onSubmit={saveAcceptance}><h2>Acceptance fee</h2><label>Acceptance fee (NGN)<input type="number" required min="0" max="10000000" step="0.01" disabled={Boolean(saving)} value={acceptance.amount ?? ""} onChange={(event) => setAcceptance({ amount: event.target.value === "" ? null : Number(event.target.value) })} /></label><p>Applies to newly issued offers. Existing offers keep their quoted fee. Set zero only to waive the fee for new offers.</p><LoadingButton type="submit" disabled={Boolean(saving)} loading={saving === "acceptance"} loadingText="Saving…">Save acceptance fee</LoadingButton></form>}
      <AdmissionsDocumentsSettings />
      </section>
      <PlatformReadiness />
      {schoolSettingsSections.map((section) => <details className="settings-panel" key={section.id}>
        <summary>{section.title}</summary>
        <form className="form-panel" onSubmit={(event) => saveSection(event, section)}>
          <div className="settings-field-grid">{section.fields.map((field) => <label className={field.multiline ? "settings-full-width" : undefined} key={field.key}>{field.label}{field.multiline ? <textarea required rows={4} disabled={Boolean(saving)} maxLength={field.maxLength} value={values[field.key]} onChange={(event) => changeField(field.key, event.target.value)} /> : <input required type={field.type || "text"} disabled={Boolean(saving)} maxLength={field.maxLength} value={values[field.key]} onChange={(event) => changeField(field.key, event.target.value)} />}</label>)}</div>
          <LoadingButton type="submit" disabled={Boolean(saving)} loading={saving === section.id} loadingText="Saving…">Save {section.title.toLowerCase()}</LoadingButton>
        </form>
      </details>)}
    </>}
  </div>;
}
