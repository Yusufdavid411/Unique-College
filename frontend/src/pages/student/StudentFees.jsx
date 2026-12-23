import { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api/client.js";
import { ErrorToast } from "../../components/ToastNotifications.jsx";
import { useConfirmation } from "../../context/ConfirmationContext.jsx";
import SchoolFeeInvoiceCard, { feeMoney } from "../../components/SchoolFeeInvoiceCard.jsx";

export default function StudentFees() {
  const [record,setRecord] = useState(null), [error,setError] = useState(""), [message,setMessage] = useState(""), [revision,setRevision] = useState(0), [page,setPage] = useState(1), [busy,setBusy] = useState(false);
  const confirm = useConfirmation();
  const handledReturn = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    setRecord(null);
    api.get("/school-fees/student/invoices",{params:{page},signal:controller.signal}).then(({data}) => {
      if (!controller.signal.aborted) setRecord(data.data);
    }).catch(failure => {if (!controller.signal.aborted) setError(apiErrorMessage(failure));});
    return () => controller.abort();
  },[page,revision]);
  async function verify(reference) {
    if (busy) return;
    setBusy(true);setError(""); setMessage("");
    try {
      const {data} = await api.post("/school-fees/student/verify",{reference});
      setMessage(data.data.status === "VERIFIED" ? data.data.mode === "test" ? "Demo payment confirmed. Your real balance remains unpaid." : "School-fee payment verified." : "The provider has not confirmed payment yet. Please do not pay again.");
      setRevision(n => n+1);
    } catch(failure) {setError(apiErrorMessage(failure));} finally { setBusy(false); }
  }
  useEffect(() => {
    if (!record || handledReturn.current) return;
    const params = new URLSearchParams(window.location.search), reference = params.get("tx_ref");
    if (!reference) return;
    handledReturn.current = true;
    for (const key of ["tx_ref","status","transaction_id"]) params.delete(key);
    window.history.replaceState(null,"",window.location.pathname+(params.size?"?"+params:"")+window.location.hash);
    if (record.items.some(invoice=>invoice.payments.some(payment => payment.reference===reference))) {
      setMessage("You returned from checkout. Checking payment with the provider; the redirect alone is not proof of payment.");
      void verify(reference);
    } else setMessage("Returned from checkout. Open the corresponding invoice and check its payment reference.");
  },[record]);
  async function checkout(invoice) {
    if (busy || !await confirm({title:record.gateway.mode==="test"?"Start demo checkout?":"Continue to Flutterwave?",message:feeMoney(invoice.amount,invoice.currency)+" for "+invoice.title+". "+(record.gateway.mode==="test"?"No real money will be collected; the real invoice balance remains unpaid.":"You will review the payment on the provider's secure website."),confirmLabel:"Continue"})) return;
    setBusy(true);setError("");
    try {
      const {data} = await api.post("/school-fees/student/invoices/"+invoice.id+"/checkout",{});
      const url = new URL(data.data.link);
      if (url.protocol!=="https:" || !["checkout.flutterwave.com","checkout-v2.dev-flutterwave.com"].includes(url.hostname) || (url.hostname==="checkout-v2.dev-flutterwave.com" && data.data.mode!=="test")) throw new Error("Invalid checkout address.");
      window.location.assign(url.href);
    }catch(failure){setError(apiErrorMessage(failure));setBusy(false);setRevision(n=>n+1);}
  }
  return <><header className="student-page-heading"><span className="eyebrow">Student finance</span><h1>School fees</h1><p>Invoices issued by the finance office for your confirmed academic enrolment. Admission payments and academic clearance remain separate.</p></header>
    <ErrorToast message={error}/>{message&&<p role="status">{message}</p>}
    {!record?<section className="student-card"><p>{error?"School fees could not be loaded.":"Loading invoices…"}</p>{error&&<button className="button" onClick={()=>setRevision(n=>n+1)}>Retry</button>}</section>:<>
      {!record.items.length&&<section className="student-card"><h2>No school-fee invoice yet</h2><p>The finance office must approve the official fees and issue an invoice for your programme, session and level.</p></section>}
      {record.items.map(invoice=><SchoolFeeInvoiceCard key={invoice.id} invoice={invoice} gateway={record.gateway} busy={busy} onCheckout={checkout} onVerify={verify}/>)}
      <nav className="document-page-actions" aria-label="Invoice pages"><button disabled={page===1||busy} onClick={()=>setPage(n=>n-1)}>Previous</button><span>Page {page}</span><button disabled={page*30>=record.total||busy} onClick={()=>setPage(n=>n+1)}>Next</button></nav>
    </>}
  </>;
}
