import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { ErrorToast } from "./ToastNotifications.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";
import "../styles/student-progression.css";

export default function ProgressionSettings() {
  const [options, setOptions] = useState(null);
  const [rules, setRules] = useState([]);
  const [programmeId, setProgramme] = useState("");
  const [fromLevelId, setFromLevel] = useState("");
  const [toLevelId, setToLevel] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const confirm = useConfirmation();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.get("/progression/options", { signal: controller.signal }),
      api.get("/progression/rules", { signal: controller.signal })
    ]).then(([optionResponse, ruleResponse]) => {
      if (controller.signal.aborted) return;
      setOptions(optionResponse.data.data);
      setRules(ruleResponse.data.data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  const current = rules.find((rule) => rule.programmeId === programmeId && rule.fromLevelId === fromLevelId);
  useEffect(() => { setToLevel(current?.isActive ? current.toLevelId : ""); }, [current, programmeId, fromLevelId]);
  const programme = options?.programmes.find((item) => item.id === programmeId);
  const activeProgramme = (item) => item.isActive && options.departments.some((department) => department.id === item.departmentId && department.isActive);
  async function save(event, deactivate = false) {
    event?.preventDefault();
    if (busy || !programmeId || !fromLevelId || (!deactivate && !toLevelId)) return;
    const source = options.levels.find((item) => item.id === fromLevelId);
    const target = options.levels.find((item) => item.id === toLevelId);
    if (!await confirm({
      title: deactivate ? "Disable this next-level rule?" : "Save next-level progression rule?",
      message: deactivate
        ? `Remove the configured promotion from ${source?.name} in ${programme?.name}. Students already progressed remain unchanged.`
        : `For ${programme?.name}, the appointed HOD may promote from ${source?.name} to ${target?.name} only after explicitly reviewing and confirming a student's result. This configuration changes no student enrolments.`,
      confirmLabel: deactivate ? "Disable rule" : "Save rule"
    })) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api.put("/progression/rules", {
        programmeId, fromLevelId, toLevelId: deactivate ? null : toLevelId,
        version: current?.updatedAt || null
      });
      setNotice(deactivate ? "Next-level rule disabled." : "Next-level rule saved. No students changed.");
      setRevision((value) => value + 1);
    } catch (failure) { setError(apiErrorMessage(failure)); }
    finally { setBusy(false); }
  }
  return <section className="form-panel progression-settings">
    <h2>Student progression rules</h2>
    <p>Define the college-approved next level for each department. No automatic pass marks or academic eligibility are assumed. HODs make individual promotion or repeat decisions. Where no next level is defined, promotion is unavailable; completion must follow the separate approved process.</p>
    <ErrorToast message={error} />
    {notice && <p role="status" className="admin-feedback">{notice}</p>}
    {!options ? <><p>{error ? "Unable to load progression settings." : "Loading progression rules…"}</p>{error && <button type="button" className="button secondary" onClick={() => setRevision((n) => n + 1)}>Retry</button>}</> : <>
      <form className="student-form" onSubmit={save}>
        <fieldset className="student-field-grid" disabled={busy}>
          <label>Department<select required value={programmeId} onChange={(event) => { setProgramme(event.target.value); setFromLevel(""); setToLevel(""); }}>
            <option value="">Select department</option>
            {options.programmes.map((item) => <option key={item.id} value={item.id}>{options.departments.find(department=>department.id===item.departmentId)?.name||item.name}{activeProgramme(item) ? "" : " (inactive)"}</option>)}
          </select></label>
          <label>Current level<select required value={fromLevelId} onChange={(event) => { setFromLevel(event.target.value); setToLevel(""); }}><option value="">Select current level</option>{options.levels.map((item) => <option key={item.id} value={item.id}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}</select></label>
          <label>Next level<select required value={toLevelId} onChange={(event) => setToLevel(event.target.value)}><option value="">Choose next level</option>{options.levels.filter((item) => item.id !== fromLevelId).map((item) => <option key={item.id} value={item.id} disabled={!item.isActive}>{item.name}{item.isActive ? "" : " (inactive)"}</option>)}</select></label>
        </fieldset>
        <div className="portal-action-row">
          <button type="submit" className="button primary" disabled={busy || !programme || !activeProgramme(programme) || !options.levels.find((item) => item.id === fromLevelId)?.isActive || !toLevelId}>{busy ? "Saving…" : "Save next level"}</button>
          {current?.isActive && <button type="button" disabled={busy} className="button secondary" onClick={() => save(null, true)}>Disable rule</button>}
        </div>
      </form>
      <h3>Configured level progression</h3>
      {!rules.length ? <p>No progression rules yet. This does not change students' current levels.</p> : <div className="admin-list">{rules.filter((rule) => !programmeId || rule.programmeId === programmeId).map((rule) => <article className="admin-list-item" key={rule.id}>
        <div><strong>{rule.programme.name}</strong><span>{rule.fromLevel.name} → {rule.toLevel.name}</span><small>{rule.isActive && rule.programme.isActive && rule.programme.department.isActive && rule.fromLevel.isActive && rule.toLevel.isActive ? "Available for promotion" : "Disabled or inactive"}</small></div>
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setProgramme(rule.programmeId); setFromLevel(rule.fromLevelId); }}>Edit rule</button>
      </article>)}</div>}
    </>}
  </section>;
}
