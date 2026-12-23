import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../api/client.js";
const StaffWorkspaceContext = createContext(null);
export function StaffWorkspaceProvider({ children }) {
  const [record,setRecord] = useState(null);
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const version = useRef(0);
  const pending = useRef(false);
  const refresh = useCallback(async ({ background = false } = {}) => {
    if (background && pending.current) return;
    const request = ++version.current; pending.current = true;
    if (!background) { setLoading(true); setError(""); }
    try {
      const { data } = await api.get("/staff/me", {notifyOnError: !background});
      if (request === version.current) { setRecord(data.data); setError(""); }
    } catch (failure) {
      if (request === version.current) {
        // Do not continue suggesting capabilities after auth/role failure.
        if (!background || [401,403].includes(failure.response?.status)) {
          setRecord(null); setError(apiErrorMessage(failure));
        }
      }
    } finally {
      if (request === version.current) { pending.current = false; setLoading(false); }
    }
  }, []);
  useEffect(() => {
    refresh();
    const check = () => { if (!document.hidden) refresh({background:true}); };
    const interval = window.setInterval(check,15000);
    window.addEventListener("focus",check);
    document.addEventListener("visibilitychange",check);
    return () => { version.current++; window.clearInterval(interval); window.removeEventListener("focus",check); document.removeEventListener("visibilitychange",check); };
  },[refresh]);
  return <StaffWorkspaceContext.Provider value={{record,error,loading,refresh}}>{children}</StaffWorkspaceContext.Provider>;
}
export const useStaffWorkspace = () => useContext(StaffWorkspaceContext);
