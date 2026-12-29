import { useEffect, useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { CalendarDays, MessageSquare, ChartNoAxesCombined, Wallet, BookOpen, ClipboardCheck, FileCheck2, GraduationCap, Bell, LayoutDashboard, Users, Settings, UserRound } from "lucide-react";
import ChangePassword from "../../components/ChangePassword.jsx";
import PortalShell from "../../components/PortalShell.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { api } from "../../api/client.js";
import { portalPath } from "../../api/portalLinks.js";
import { StaffWorkspaceProvider, useStaffWorkspace } from "../../context/StaffWorkspaceContext.jsx";
import { staffCapabilities } from "../../api/staffWorkspace.js";

function staffLinks(record) {
  const access = staffCapabilities(record);
  return [
    ["Dashboard", "/staff", LayoutDashboard],
    ...(access.academic ? [["Academic workspace", "/staff/academic", BookOpen]] : []),
    ...(access.teaching ? [["Teaching & attendance", "/staff/teaching", ClipboardCheck]] : []),
    ...((access.teaching || access.departmentTimetable) ? [["Timetable", "/staff/timetable", CalendarDays]] : []),
    ...(access.departmentStaff ? [["Department notices", "/staff/departments", MessageSquare]] : []),
    ...(access.departmentStudents ? [["Department students", "/staff/department-students", Users], ["Programme completion", "/staff/completion", GraduationCap]] : []),
    ...(access.reporting ? [["Academic reports", "/staff/reporting", ChartNoAxesCombined]] : []),
    ...(access.advising ? [["My students", "/staff/students", Users]] : []),
    ...(access.admissions ? [["Applications", "/staff/applications", FileCheck2]] : []),
    ...(access.screening ? [["Screening & exams", "/staff/screening", ClipboardCheck]] : []),
    ...(access.registry ? [["Student registry", "/staff/registry", Users]] : []),
    ...(access.finance ? [["School fees", "/staff/fees", Wallet]] : []),
    ...(access.announcements ? [["Announcements", "/staff/announcements", Bell]] : []),
    ["Profile & access", "/staff/profile", UserRound], ["Settings", "/staff/settings", Settings]
  ];
}
function StaffContent() {
  const { record } = useStaffWorkspace();
  return <PortalShell title="Staff portal" accountScope="staff" links={staffLinks(record)}><Outlet /></PortalShell>;
}
export default function StaffLayout() {
  return <StaffWorkspaceProvider><StaffContent /></StaffWorkspaceProvider>;
}
const appointmentLabels={HOD:"Head of Department", DEPARTMENT_EXAM_OFFICER:"Department exam officer", GENERAL_EXAM_OFFICER:"General exam officer"};
export function StaffDashboard() {
  const { user } = useAuth();
  const { record, error, loading, refresh } = useStaffWorkspace();
  const links=staffLinks(record).filter(([,path])=>!["/staff","/staff/profile","/staff/settings"].includes(path));
  const roles=record?.user?.assignedRoles || user.assignedRoles || [];
  const access=staffCapabilities(record);
  const departments=record?.departments || [];
  const hasSpecialResponsibilities=Boolean(record?.appointments?.length || record?.duties?.length || record?.teachingCount || roles.length);
  return <><header className="admin-header"><span className="eyebrow">Staff workspace</span><h1>Welcome, {user.name}</h1><p>{departments.length ? departments.map(d=>d.name).join(" · ") : roles.join(" · ") || "Your staff workspace"}</p></header>
    <section className="student-card"><h2>Your responsibilities</h2>{loading && !record ? <p role="status">Loading your workspace…</p> : !record ? <><p>{error || "Your workspace could not be loaded."}</p><button className="button" onClick={()=>refresh()}>Try again</button></> : <>
      {record.appointments?.map((appointment)=> <p key={appointment.responsibility + (appointment.department?.id || "global")}><strong>{appointmentLabels[appointment.responsibility] || appointment.responsibility}</strong> · {appointment.department?.name || "School-wide"}</p>)}
      {departments.length > 0 && <div><h3>Your department{departments.length > 1 ? "s" : ""}</h3>
        {departments.map(d => <div key={d.id} className="student-card"><strong>{d.name}</strong><p>{d.position || (d.canManage ? "Head of Department" : "Department staff")}</p><p>Head of Department: {d.headName || "Not appointed yet"}</p></div>)}
        {!hasSpecialResponsibilities && <p>You are a department staff member. Department notices and the shared timetable are available; no additional duties have been assigned yet.</p>}
      </div>}
      {record.duties?.length > 0 && <p><strong>Assigned department duties:</strong> {record.duties.map(d => d.title + " (" + d.department.name + ")").join(" · ")}</p>}
      {access.teaching && <p><strong>{record.teachingCount}</strong> active course {record.teachingCount===1?"assignment":"assignments"}</p>}
      {access.advising && <p><strong>{record.studentCount}</strong> active student-session {record.studentCount===1?"assignment":"assignments"}</p>}
      {!links.length && <p>Your department has not been assigned yet. Contact the school administrator to link your existing staff account to a department.</p>}
      <p>Each workspace uses your current school permissions. Academic and financial records are separate.</p>
    </>}</section>
    {links.length>0 && <div className="student-quick-grid">{links.map(([label,path,Icon])=><Link className="student-card" to={portalPath(path)} key={path}><Icon size={23} aria-hidden="true"/><h2>{label}</h2><span>Open</span></Link>)}</div>}
  </>;
}

export function StaffSettings() {
  return <><header className="admin-header"><span className="eyebrow">My account</span><h1>Settings</h1><p>You can change your password here whenever you choose.</p></header><ChangePassword embedded /></>;
}

export function StaffProfile() {
  const { user: loginUser } = useAuth();
  const { record } = useStaffWorkspace();
  const user = record?.user || loginUser;
  return <><header className="admin-header"><span className="eyebrow">My account</span><h1>Profile & access</h1><p>Your administrator manages your institutional responsibilities.</p></header><section className="student-card"><dl className="student-definition-grid"><div><dt>Name</dt><dd>{user.name}</dd></div><div><dt>Login email</dt><dd>{user.email}</dd></div><div><dt>Additional permission roles</dt><dd>{user.assignedRoles?.join(", ") || "None"}</dd></div><div><dt>Departments</dt><dd>{record?.departments?.map(d=>d.name).join(", ") || "Not assigned"}</dd></div></dl></section><details className="student-card"><summary>My permissions</summary>{user.permissions.length ? <ul>{user.permissions.map((permission) => <li key={permission}>{permission === "advisees.read" ? "View assigned students" : permission.replaceAll(".", " · ")}</li>)}</ul> : <p>No additional permissions assigned.</p>}</details></>;
}

export function StaffStudents() {
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const allowed = user.permissions.includes("advisees.read");
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController(); setResult(null); setFailed(false);
    api.get("/staff/students", { params: { page }, signal: controller.signal }).then((response) => setResult(response.data.data)).catch((error) => { if (error.code !== "ERR_CANCELED") setFailed(true); });
    return () => controller.abort();
  }, [page, revision, allowed]);
  return <><header className="admin-header"><span className="eyebrow">Academic advising</span><h1>My students</h1><p>Active assignments for your academic sessions. Admission documents, payments and private family records are not shared here.</p></header>{!allowed ? <section className="student-card"><p>Your current role does not permit access to assigned students.</p></section> : !result ? <section className="student-card"><p>{failed ? "Student assignments could not be loaded." : "Loading assignments…"}</p>{failed && <button className="button" onClick={() => setRevision((value) => value + 1)}>Try again</button>}</section> : <>{!result.students.length && <section className="student-card"><h2>No students assigned yet</h2><p>Ask the administrator to assign an admitted student and academic session to you.</p></section>}{result.students.map(({ id, enrolment }) => <article className="student-card" key={id}><h2>{enrolment.student.user.name}</h2><p>{enrolment.student.application.studentNumber}</p><p>{enrolment.programme.name} · {enrolment.level.name} · {enrolment.session.name}</p><details><summary>Academic & contact details</summary><p>Department: {enrolment.programme.department.name}</p><p>Student email: {enrolment.student.user.email}</p><p>Academic assignment: {enrolment.status === "CONFIRMED" ? "Confirmed by student" : "Awaiting student confirmation"}</p></details></article>)}<nav className="document-page-actions" aria-label="Assigned student pages"><button disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page}</span><button disabled={page * 25 >= result.total} onClick={() => setPage((value) => value + 1)}>Next</button></nav></>}</>;
}
