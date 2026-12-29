import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminNotice from "../../components/AdminNotice.jsx";
import { api, apiErrorMessage } from "../../api/client.js";
import { portalPath } from "../../api/portalLinks.js";
import { useCurrentAcademicSession,useAcademicCatalogueRevision } from "../../context/AcademicSessionContext.jsx";
import VisitorAnalytics from "../../components/VisitorAnalytics.jsx";

export default function AdminDashboard() {
  const {session,loading:periodLoading}=useCurrentAcademicSession();
  const revision=useAcademicCatalogueRevision();
  const [stats,setStats]=useState(null);
  const [loading,setLoading]=useState(true);
  const [notice,setNotice]=useState("");
  const [retry,setRetry]=useState(0);
  const load=useCallback(()=>setRetry(value=>value+1),[]);
  useEffect(()=>{if(periodLoading)return;const controller=new AbortController();setLoading(true);setStats(null);setNotice("");api.get("/dashboard/stats",{params:session?.id?{sessionId:session.id}:{},signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setStats(data.data);}).catch(error=>{if(!controller.signal.aborted)setNotice(apiErrorMessage(error,"Dashboard stats could not be loaded."));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[session?.id,periodLoading,revision,retry]);
  const academic=[["Applications",stats?.applications],["Pending review",stats?.pendingApplications],["Accepted",stats?.acceptedApplications],["Admitted students",stats?.admittedStudents]];
  const sitewide=[["News items",stats?.newsItems],["Gallery items",stats?.galleryItems],["Unread messages",stats?.unreadMessages]];
  const renderStats=items=><div className="admin-stats">{items.map(([label,value])=><article className="stat-card" key={label}><strong>{loading?"…":value??"—"}</strong><span>{label}</span></article>)}</div>;
  return <div className="admin-page student-directory-page"><header className="admin-header"><span className="eyebrow">Dashboard</span><h1>Overview</h1></header>
    <AdminNotice type="error">{notice}</AdminNotice>{notice&&<button className="button secondary" type="button" onClick={load}>Try again</button>}
    {!notice&&<><section aria-label="Academic overview"><h2>Academic overview {stats?.session?`· ${stats.session.name}`:session?`· ${session.name}`:""}</h2><p>{stats?.session||session?"Application and student totals for this academic session.":"Choose the current academic session in Settings before viewing intake totals."} <Link to={portalPath("/admin/settings")+"?tab=academic"}>Manage academic session</Link></p>{(stats?.session||session||loading)&&renderStats(academic)}{!!stats?.unassignedApplications&&<AdminNotice>{stats.unassignedApplications} application(s) are not assigned to a session. <Link to={portalPath("/admin/applications")}>Review applications</Link></AdminNotice>}</section><section aria-label="Website overview"><h2>Website overview</h2>{renderStats(sitewide)}</section></>}
    <VisitorAnalytics/>
  </div>;
}
