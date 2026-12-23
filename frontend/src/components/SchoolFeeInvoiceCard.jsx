import PrivateFileButton from "./PrivateFileButton.jsx";
const states = { PAID: "Paid — verified live", DEMO_VERIFIED: "Demo verified — balance not paid", AWAITING_VERIFICATION:"Awaiting verification", UNPAID:"Unpaid" };

export const feeMoney = (amount, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, minimumFractionDigits: 2 }).format(Number(amount));
export const feePeriod = value => value === 0 ? "Whole academic session" : "Semester " + value;

export default function SchoolFeeInvoiceCard({ invoice, finance = false, gateway, busy, canVerify = true, onCheckout, onVerify }) {
  const path = "/school-fees/" + (finance ? "admin" : "student") + "/invoices/" + invoice.id;
  const current = invoice.payments.find(p => p.mode === gateway?.mode);
  const ready = gateway?.ready === true;
  const canCheckout = !finance && ready && invoice.paymentState !== "PAID" && current?.status !== "VERIFIED";
  return <section className="student-card student-form">
    <div className="student-section-heading"><h2>{invoice.title}</h2><span className="student-badge">{states[invoice.paymentState] || invoice.paymentState}</span></div>
    <dl className="student-definition-grid">
      {finance && <div><dt>Student</dt><dd>{invoice.studentName} · {invoice.studentNumber}</dd></div>}
      <div><dt>Academic session</dt><dd>{invoice.sessionName}</dd></div>
      <div><dt>Programme / level</dt><dd>{invoice.programmeName} · {invoice.levelName}</dd></div>
      <div><dt>Department</dt><dd>{invoice.departmentName}</dd></div><div><dt>Billing period</dt><dd>{feePeriod(invoice.semester)}</dd></div>
      <div><dt>Invoice amount</dt><dd><strong>{feeMoney(invoice.amount, invoice.currency)}</strong></dd></div>
      <div><dt>Real balance</dt><dd><strong>{feeMoney(invoice.balance, invoice.currency)}</strong></dd></div>
    </dl>
    <div className="admin-list">{invoice.lines.map(line => <div className="admin-list-item" key={line.label}><div><strong>{line.label}</strong></div><strong>{feeMoney(line.amount, invoice.currency)}</strong></div>)}</div>
    <div><PrivateFileButton endpoint={path + "/pdf"} filename="school-fee-invoice.pdf">Download invoice</PrivateFileButton></div>
    {invoice.payments.length > 0 && <details><summary>Payment history</summary><div className="admin-list">{invoice.payments.map(payment => <article className="admin-list-item" key={payment.id}>
      <div><strong>{payment.mode === "test" ? "Demo" : "Live"} · {payment.status === "VERIFIED" ? "Verified" : "Pending verification"}</strong><span>{feeMoney(payment.amount, payment.currency)} · Reference: {payment.reference}</span>
        {payment.mode === "test" && <small>No real money is collected in demo mode.</small>}</div>
      {payment.status === "VERIFIED" ? <PrivateFileButton endpoint={path + "/receipts/" + payment.id} filename="school-fee-receipt.pdf">Download {payment.mode === "test" ? "demo " : ""}receipt</PrivateFileButton> : canVerify && <button type="button" className="button secondary" disabled={busy || !ready || payment.mode !== gateway.mode} onClick={() => onVerify(payment.reference)}>Check payment</button>}
    </article>)}</div></details>}
    {!finance && invoice.paymentState !== "PAID" && !ready && <p>Online payment is not available. Contact the school finance office. Do not send payment to an unverified account.</p>}
    {canCheckout && <div>{gateway.mode === "test" && <p><strong>Demo checkout only.</strong> This verifies a simulation and does not settle your real invoice.</p>}
      <button className="button primary" type="button" disabled={busy} onClick={() => onCheckout(invoice)}>{current?.status === "PENDING" ? "Resume checkout" : gateway.mode === "test" ? "Start demo checkout" : "Pay school fee"}</button>
    </div>}
  </section>;
}
