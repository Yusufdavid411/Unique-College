import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useConfirmation } from "../context/ConfirmationContext.jsx";

export default function AdminApplicationSession({ application, sessions = [], onUpdated }) {
  const { user } = useAuth();
  const confirm = useConfirmation();
  const [selected, setSelected] = useState(application.admissionSessionId || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setSelected(application.admissionSessionId || ""); setError(""); }, [application.id, application.admissionSessionId]);
  const current = sessions.find(session => session.id === application.admissionSessionId);
  const editable = user?.role === "ADMIN" && application.canAssignAdmissionSession === true;
  async function save() {
    const target = sessions.find(session => session.id === selected);
    if (!target || !await confirm({ title: "Confirm admission session", message: `Assign this application to ${target.name}? Confirm this is its original or intended admission intake, not its current enrolment year. Existing payments, screening, admission decisions and enrolment records are unchanged.`, confirmLabel: "Assign session" })) return;
    setSaving(true); setError("");
    try {
      const { data } = await api.patch(`/applications/${application.id}/admission-session`, { sessionId: target.id, updatedAt: application.updatedAt, confirmed: true });
      await onUpdated?.(data.data);
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSaving(false); }
  }
  return <section className="form-card">
    <h3>Admission session</h3>
    <p>{current?.name || (application.admissionSessionId ? "Assigned academic session" : "Unassigned")}</p>
    {editable ? <>
      <p>Choose the confirmed intake. This is separate from the student's later academic enrolment.</p>
      <label>Academic session
        <select value={selected} onChange={event => setSelected(event.target.value)} disabled={saving}>
          <option value="">Choose session</option>
          {sessions.map(session => <option key={session.id} value={session.id}>{session.name}</option>)}
        </select>
      </label>
      <button type="button" className="button primary" disabled={saving || !selected || selected === application.admissionSessionId} onClick={save}>{saving ? "Saving…" : "Save admission session"}</button>
    </> : application.admissionSessionLockReason && <p>{application.admissionSessionLockReason}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
