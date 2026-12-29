import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { portalPath } from "../../api/portalLinks.js";
import { apiErrorMessage } from "../../api/client.js";
import PasswordInput from "../../components/PasswordInput.jsx";
import LoadingButton from "../../components/LoadingButton.jsx";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import { assetPaths } from "../../data/siteData.js";

export default function StudentLogin() {
  const { user, studentLogin } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user?.role === "STUDENT") return <Navigate to={portalPath("/student")} replace />;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try { await studentLogin(fields.get("identifier"), fields.get("password")); navigate(portalPath("/student"), { replace: true }); }
    catch (failure) { setError(apiErrorMessage(failure, "Sign-in could not be completed.")); }
    finally { setBusy(false); }
  }
  return <main className="student-access student-login-simple"><section className="student-access-card"><img className="student-login-logo" src={assetPaths.logo} alt="Unique College logo" /><h1>Student Portal</h1><form onSubmit={submit}><label>Email or student username<input name="identifier" autoComplete="username" maxLength={254} required /></label><label>Password<PasswordInput name="password" label="student password" autoComplete="current-password" required /></label><ErrorToast message={error} /><LoadingButton className="button" type="submit" loading={busy} disabled={busy} loadingText="Signing in…">Sign in</LoadingButton></form><Link to={portalPath("/student/forgot-password")}>Forgot password?</Link></section></main>;
}
