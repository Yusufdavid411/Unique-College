import { Outlet } from "react-router-dom";
import { CalendarDays, BedDouble, ChartNoAxesCombined, ClipboardCheck, Wallet, Images, LayoutDashboard, MessageSquare, Newspaper, Settings, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import PortalShell from "./PortalShell.jsx";

const items = [
  ["Overview", "/admin", LayoutDashboard],
  ["Applications", "/admin/applications", Users],
  ["Screening & exams", "/admin/screening", LayoutDashboard, "applications.review"],
  ["Students", "/admin/students", Users, "students.read"],
  ["Academic setup", "/admin/academic", LayoutDashboard, "academic.manage"],
  ["Academic records", "/admin/academic-records", ClipboardCheck, "academic.manage"],
  ["Teaching & attendance", "/admin/teaching", ClipboardCheck, "academic.manage"],
  ["Department students", "/admin/department-students", Users, "academic.manage"],
  ["Teaching timetable", "/admin/timetable", CalendarDays, "academic.manage"],
  ["School fees", "/admin/fees", Wallet, "school_fees.read"],
  ["Academic reports", "/admin/reporting", ChartNoAxesCombined],
  ["Hostels", "/admin/hostels", BedDouble],
  ["Announcements", "/admin/announcements", MessageSquare, "announcements.manage"],
  ["News", "/admin/news", Newspaper],
  ["Events", "/admin/events", LayoutDashboard],
  ["Gallery", "/admin/gallery", Images],
  ["Leadership", "/admin/leadership", Users],
  ["Messages", "/admin/messages", MessageSquare],
  ["Settings", "/admin/settings", Settings],
  ["Roles", "/admin/roles", Users],
  ["Staff accounts", "/admin/users", Users],
  ["Audit history", "/admin/audit", LayoutDashboard]
];

export default function AdminLayout() {
  const { user } = useAuth();
  const links = items.filter(([, , , permission]) => !permission || user?.role === "ADMIN" || user?.permissions?.includes(permission));
  return <PortalShell title="Administration" accountScope="admin" links={links} profilePath="/admin/settings" profileLabel="Open settings"><Outlet /></PortalShell>;
}
