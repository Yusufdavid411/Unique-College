import { Outlet } from "react-router-dom";
import { CircleHelp, CalendarDays, BedDouble, ChartNoAxesCombined, ClipboardCheck, Wallet, Images, LayoutDashboard, MessageSquare, Newspaper, Settings, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import PortalShell from "./PortalShell.jsx";
import "../styles/admin-settings-hub.css";
import { AcademicSessionProvider, useCurrentAcademicSession } from "../context/AcademicSessionContext.jsx";

const items = [
  ["Overview", "/admin", LayoutDashboard],
  ["Applications", "/admin/applications", Users],
  ["Screening & exams", "/admin/screening", LayoutDashboard, "applications.review"],
  ["Staff", "/admin/staff", Users],
  ["Students", "/admin/students", Users, "students.read"],
  ["Teaching timetable", "/admin/timetable", CalendarDays, "academic.manage"],
  ["Announcements", "/admin/announcements", MessageSquare, "announcements.manage"],
  ["News", "/admin/news", Newspaper],
  ["Events", "/admin/events", LayoutDashboard],
  ["Gallery", "/admin/gallery", Images],
  ["Leadership", "/admin/leadership", Users],
  ["Messages", "/admin/messages", MessageSquare],
  ["Settings", "/admin/settings", Settings],
  ["Help / How to", "/admin/help", CircleHelp],
  ["Audit history", "/admin/audit", LayoutDashboard]
];

function AdminWorkspace() {
  const {session,semester,loading}=useCurrentAcademicSession();
  const { user } = useAuth();
  const available = items.filter(([, , , permission]) => !permission || user?.role === "ADMIN" || user?.permissions?.includes(permission));
  const groups = [
    {links:available.filter(([,path])=>["/admin","/admin/applications","/admin/screening","/admin/staff","/admin/students","/admin/timetable","/admin/announcements"].includes(path))},
    {title:"Website content",links:available.filter(([,path])=>["/admin/news","/admin/events","/admin/gallery","/admin/leadership","/admin/messages"].includes(path))},
    {links:available.filter(([,path])=>["/admin/settings","/admin/help"].includes(path))}
  ].filter(group=>group.links.length);
  return <PortalShell title="Administration" accountScope="admin" links={available} navGroups={groups} profilePath="/admin/settings" profileLabel="Open settings" sessionLabel={loading ? "Loading academic session…" : session ? session.name+(semester?" · Semester "+semester:"") : "No current session selected"}><Outlet /></PortalShell>;
}

export default function AdminLayout(){return <AcademicSessionProvider><AdminWorkspace/></AcademicSessionProvider>;}
