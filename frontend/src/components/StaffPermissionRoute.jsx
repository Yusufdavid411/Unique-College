import { useAuth } from "../context/AuthContext.jsx";

/** Presentation gate only. Existing API policies stay authoritative. */
export default function StaffPermissionRoute({ permissions, children }) {
  const { user } = useAuth();
  if (user?.role !== "STAFF" || !permissions.every((permission) => user.permissions?.includes(permission))) {
    return <section className="student-card"><h1>Access not assigned</h1><p>Your school administrator has not assigned the permissions needed for this workspace.</p></section>;
  }
  return children;
}
