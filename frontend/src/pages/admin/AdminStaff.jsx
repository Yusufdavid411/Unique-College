import {lazy} from "react";
import {useSearchParams} from "react-router-dom";
const AdminUsers=lazy(()=>import("./AdminUsers.jsx"));
const AdminRoles=lazy(()=>import("./AdminRoles.jsx"));
const AcademicWorkspace=lazy(()=>import("../../components/AcademicWorkspace.jsx"));
const tabs=[["accounts","Staff accounts"],["appointments","Academic appointments"],["roles","Permission roles"]];
export default function AdminStaff(){
  const [params,setParams]=useSearchParams();
  const view=tabs.some(([id])=>params.get("view")===id)?params.get("view"):"accounts";
  return <div className="admin-page student-directory-page"><header className="admin-header"><span className="eyebrow">Administration</span><h1>Staff</h1><p>Manage staff accounts, departments, academic appointments and access.</p></header><div className="review-filters" role="group" aria-label="Staff sections">{tabs.map(([id,title])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>setParams(id==="accounts"?{}:{view:id})}>{title}</button>)}</div>{view==="appointments"?<AcademicWorkspace mode="appointments"/>:view==="roles"?<AdminRoles/>:<AdminUsers/>}</div>;
}
