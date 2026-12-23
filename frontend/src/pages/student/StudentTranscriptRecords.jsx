import { useEffect, useState } from "react";
import { useStudent } from "../../context/StudentContext.jsx";
import { api, apiErrorMessage } from "../../api/client.js";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import PrivateFilePreview from "../../components/PrivateFilePreview.jsx";

export default function StudentTranscriptRecords() {
  const { record } = useStudent();
  const confirm = useConfirmation();
  const choices = [...new Map(record.enrolments.filter(item => item.status === "CONFIRMED").map(item => [item.programme.id, item])).values()];
  const [enrolmentId, setEnrolmentId] = useState("");
  const [data, setData] = useState(null);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError("");
    if (enrolmentId) api.get("/academic-records/student/records", { params: { enrolmentId }, signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) setData(data.data); }).catch(failure => { if (!controller.signal.aborted) setError(apiErrorMessage(failure)); });
    return () => controller.abort();
  }, [enrolmentId, revision]);
  async function request(event) {
    event.preventDefault(); if (busy) return;
    const fields = new FormData(event.currentTarget);
    if (!await confirm({ title:"Request a transcript?", message:"Your request goes to the registry for review. A private copy of published results will be available here only after approval.", confirmLabel:"Submit request" })) return;
    setBusy(true); setError("");
    try { await api.post("/academic-records/student/transcripts", { enrolmentId, purpose:fields.get("purpose") }); setRevision(value=>value+1); }
    catch(failure){setError(apiErrorMessage(failure));} finally{setBusy(false);}
  }
  return <><header className="student-page-heading"><h1>Transcripts & completion</h1><p>Request private academic records and see the school's confirmed programme completion decision.</p></header>
    <section className="student-card"><label>My confirmed programme<select value={enrolmentId} disabled={busy} onChange={event=>setEnrolmentId(event.target.value)}><option value="">Choose programme</option>{choices.map(item=><option value={item.id} key={item.id}>{item.programme.name}</option>)}</select></label>
      {!choices.length&&<p>Ask the registry to assign your academic programme, then confirm your academic record.</p>}</section>
    <ErrorToast message={error}/>{enrolmentId&&!data&&!error&&<p role="status">Loading your academic records…</p>}
    {data&&<><section className="student-card"><h2>Programme completion</h2>{data.completion?<><p>Confirmed by the school</p><p>{data.completion.qualification} · {data.completion.completionDate.slice(0,10)}</p></>:<p>No approved programme completion record has been released. Course results alone do not establish graduation eligibility.</p>}</section>
      <section className="student-card"><h2>Transcript requests</h2>{!data.requests.some(item=>item.status==="REQUESTED")?<form className="student-form" onSubmit={request}><label>Purpose of request<textarea name="purpose" minLength={5} maxLength={1000} required disabled={busy} /></label><button className="button primary" disabled={busy}>Request transcript</button></form>:<p>Your request is awaiting registry review.</p>}
        {data.requests.map(item=><article key={item.id} className="student-card"><h3>{item.status==="ISSUED"?"Issued private transcript":item.status==="DECLINED"?"Request declined":"Awaiting review"}</h3><p>Requested {new Date(item.createdAt).toLocaleDateString("en-NG")}</p><p>{item.purpose}</p>{item.reviewNote&&<p>{item.reviewNote}</p>}
          {item.status==="ISSUED"&&<><p>Issued {new Date(item.issuedAt).toLocaleDateString("en-NG")}. This is a dated published-result snapshot; subsequent amendments require a new transcript request.</p><PrivateFilePreview endpoint={`/academic-records/transcripts/${item.id}/pdf`} label="Private academic transcript" buttonText="View transcript" filename="private-academic-transcript.pdf" allowDownload/></>}</article>)}
      </section></>}
  </>;
}
