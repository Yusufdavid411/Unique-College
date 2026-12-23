import { useAuth } from "../context/AuthContext.jsx";
import { useStaffWorkspace } from "../context/StaffWorkspaceContext.jsx";

/** Presentation gate only. Existing API policies stay authoritative. */
export default function StaffPermissionRoute({ permissions, children }) {
  const { user: sessionUser } = useAuth();
  const workspace = useStaffWorkspace();
  if (workspace?.loading && !workspace.record) return <p role="status">Checking staff permissions…</p>;
  const user = workspace ? workspace.record?.user : sessionUser;
  if (user?.role !== "STAFF" || !permissions.every((permission) => user.permissions?.includes(permission))) {
    return <section className="student-card"><h1>Access not assigned</h1><p>Your school administrator has not assigned the permissions needed for this workspace.</p></section>;
  }
  return children;
}
