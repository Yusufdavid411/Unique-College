import { createContext,useCallback,useContext,useEffect,useState } from "react";
import { api,apiErrorMessage } from "../api/client.js";
const AcademicSessionContext=createContext({session:null,semester:null,teachingPeriod:null,loading:false,error:""});
export function AcademicSessionProvider({children}){
  const [state,setState]=useState({session:null,semester:null,teachingPeriod:null,loading:true,error:""});
  const refresh=useCallback(async(signal)=>{
    try{const {data}=await api.get("/academic/current-session",{signal,notifyOnError:false});if(!signal?.aborted)setState({session:data.data.session,semester:data.data.semester??null,teachingPeriod:data.data.teachingPeriod??null,loading:false,error:""});}
    catch(error){if(!signal?.aborted)setState(old=>({...old,loading:false,error:apiErrorMessage(error)}));}
  },[]);
  useEffect(()=>{const controller=new AbortController();refresh(controller.signal);const focus=()=>refresh(controller.signal);window.addEventListener("focus",focus);const timer=window.setInterval(()=>{if(!document.hidden)focus();},30000);return()=>{controller.abort();window.removeEventListener("focus",focus);window.clearInterval(timer);};},[refresh]);
  async function select(sessionId,semester,teachingPeriod){
    const {data}=await api.put("/academic/current-session",{sessionId,semester,...(teachingPeriod?{teachingPeriod}:{})});
    setState({session:data.data.session,semester:data.data.semester??null,teachingPeriod:data.data.teachingPeriod??null,loading:false,error:""});
  }
  return <AcademicSessionContext.Provider value={{...state,select,refresh}}>{children}</AcademicSessionContext.Provider>;
}
export const useCurrentAcademicSession=()=>useContext(AcademicSessionContext);

// Pages with permission-scoped academic catalogues revalidate after the admin
// changes the active period or returns to an open portal tab.
export function useAcademicCatalogueRevision(){
  const {session,semester}=useCurrentAcademicSession();
  const [revision,setRevision]=useState(0);
  useEffect(()=>{const refresh=()=>{if(!document.hidden)setRevision(value=>value+1);};window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);return()=>{window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};},[]);
  return [session?.id||"",semester||"",revision].join(":");
}
