import crypto from "node:crypto";
import { assertVerifiedTransaction, trustedFlutterwaveCheckout } from "./flutterwave.js";
import { feeError, ownInvoiceWhere } from "./schoolFeeBilling.js";

export function schoolFeeConfiguration() {
  return {
    enabled: process.env.SCHOOL_FEE_PAYMENT_PROVIDER === "flutterwave",
    mode: process.env.SCHOOL_FEE_FLUTTERWAVE_MODE || "test",
    secretKey: process.env.SCHOOL_FEE_FLUTTERWAVE_SECRET_KEY || "",
    webhookHash: process.env.SCHOOL_FEE_FLUTTERWAVE_WEBHOOK_HASH || "",
    returnUrl: process.env.SCHOOL_FEE_FLUTTERWAVE_RETURN_URL || "https://portal.uniquecollegekwali.com/fees"
  };
}

export function schoolFeeConfigurationReady(config) {
  if (!config.enabled || !config.secretKey || !config.webhookHash || !["test", "live"].includes(config.mode)) return false;
  if ((config.mode === "test") !== config.secretKey.startsWith("FLWSECK_TEST-")) return false;
  if (!config.secretKey.startsWith("FLWSECK")) return false;
  try {
    const url = new URL(config.returnUrl);
    if (url.username || url.password || url.search || url.hash) return false;
    if (url.protocol === "https:" && url.hostname === "portal.uniquecollegekwali.com" && !url.port && url.pathname === "/fees") return true;
    return config.mode === "test" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/student/fees";
  } catch { return false; }
}

export function publicSchoolFeeGateway(config = schoolFeeConfiguration()) {
  return { ready: schoolFeeConfigurationReady(config), mode: config.mode === "live" ? "live" : "test" };
}

function requireReady(config) {
  if (!schoolFeeConfigurationReady(config)) throw feeError("School-fee online payments are not configured. Please contact the school finance office.", 503);
}

const referencePattern = /^UCHK-TUITION-[a-f0-9-]{36}$/i;
export function schoolFeeGateway(database, fetcher = fetch, config = schoolFeeConfiguration()) {
  async function request(path, body) {
    try {
      const response = await fetcher("https://api.flutterwave.com/v3" + path, {
        method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + config.secretKey, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000)
      });
      const result = await response.json();
      if (!response.ok || result.status !== "success" || !result.data) throw feeError("Provider could not confirm the request. Check payment status before any further payment.", 502);
      return result.data;
    } catch (error) {
      if (error.statusCode) throw error;
      throw feeError("Provider unavailable. Do not repeat a payment; check its status shortly.", 503);
    }
  }
  async function start(userId, invoiceId) {
    requireReady(config);
    const reserved = await database.$transaction(async db => {
      const invoice = await db.schoolFeeInvoice.findFirst({ where: { id: invoiceId, ...ownInvoiceWhere(userId) }, include: {
        payments: true, enrolment: { include: { student: { include: { user: { select: { name: true, email: true, isActive: true, role: true } }, application: { select: { isTest: true } } } } } }
      } });
      if (!invoice) throw feeError("Invoice not found.", 404);
      if (!invoice.enrolment.student.user.isActive || invoice.enrolment.student.user.role !== "STUDENT") throw feeError("An active student account is required.", 403);
      if (config.mode === "live" && invoice.enrolment.student.application.isTest) throw feeError("Demo students cannot make live school-fee payments.", 403);
      if (invoice.payments.some(p => p.mode === "live" && p.status === "VERIFIED")) throw feeError("This school fee is already paid. Do not pay again.");
      let payment = invoice.payments.find(p => p.mode === config.mode);
      if (payment?.status === "VERIFIED") throw feeError("This payment has already been verified.");
      if (!payment) {
        payment = await db.schoolFeePayment.create({ data: { invoiceId: invoice.id, reference: "UCHK-TUITION-" + crypto.randomUUID(), amount: invoice.amount, currency: invoice.currency, mode: config.mode } });
        await db.auditLog.create({ data: { actorId: userId, action: "school_fee.checkout.created", targetType: "school_fee_payment", targetId: payment.id } });
      }
      return { payment, user: invoice.enrolment.student.user };
    }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 });
    const { payment, user } = reserved;
    if (payment.checkoutUrl) return { reference: payment.reference, link: payment.checkoutUrl, mode: payment.mode };
    // Never create another hosted payment after an uncertain request. The same
    // reference remains checkable; finance must resolve provider-side uncertainty.
    const claim = await database.schoolFeePayment.updateMany({ where: { id: payment.id, status: "PENDING", checkoutUrl: null, checkoutStartedAt: null }, data: { checkoutStartedAt: new Date() } });
    if (!claim.count) throw feeError("Checkout is being prepared or needs verification. Check the reference; contact finance if unresolved.");
    const amount = String(payment.amount);
    const secretHash = crypto.createHash("sha256").update(config.secretKey).digest("hex");
    const payloadHash = crypto.createHash("sha256").update(amount + payment.currency + user.email + payment.reference + secretHash).digest("hex");
    const result = await request("/payments", {
      tx_ref: payment.reference, amount, currency: payment.currency, redirect_url: config.returnUrl, payload_hash: payloadHash,
      session_duration: 1440, customer: { email: user.email, name: user.name },
      customizations: { title: "Unique College", description: "School tuition / fee invoice" }
    });
    let url;
    try { url = new URL(result.link); } catch { throw feeError("Provider returned an invalid checkout link.", 502); }
    if (!trustedFlutterwaveCheckout(url, config.mode) || url.username || url.password) throw feeError("Provider returned an untrusted checkout link.", 502);
    await database.schoolFeePayment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { checkoutUrl: url.href } });
    return { reference: payment.reference, link: url.href, mode: payment.mode };
  }

  async function findForReference(reference, userId) {
    if (!referencePattern.test(reference)) throw feeError("School-fee payment not found.", 404);
    const payment = await database.schoolFeePayment.findFirst({ where: { reference, ...(userId ? { invoice: ownInvoiceWhere(userId) } : {}) }, include: { invoice: { include: { enrolment: { include: { student: { select: { userId: true } } } } } } } });
    if (!payment) throw feeError("School-fee payment not found.", 404);
    return payment;
  }

  async function reconcile(transaction, userId) {
    const payment = await findForReference(transaction.tx_ref, userId);
    if (payment.mode !== config.mode) throw feeError("Payment belongs to another payment mode.", 403);
    assertVerifiedTransaction(payment, transaction);
    if (transaction.status !== "successful") return { reference: payment.reference, status: payment.status, mode: payment.mode };
    const providerTransactionId = String(transaction.id);
    return database.$transaction(async db => {
      // Reject an ID already allocated to an admission payment, even if the
      // provider somehow returns a different transaction reference later.
      const admission = await db.payment.findFirst({ where: { providerTransactionId }, select: { id: true } });
      if (admission) throw feeError("Transaction belongs to an admissions payment. Contact finance.");
      const current = await db.schoolFeePayment.findUnique({ where: { id: payment.id } });
      if (current.status === "VERIFIED") {
        if (current.providerTransactionId !== providerTransactionId) throw feeError("Another transaction is already recorded for this invoice.");
      } else {
        await db.schoolFeePayment.update({ where: { id: current.id }, data: { status: "VERIFIED", providerTransactionId, verifiedAt: new Date() } });
        await db.auditLog.create({ data: { actorId: userId || "system:school_fee_flutterwave", action: "school_fee.payment.verified", targetType: "school_fee_payment", targetId: payment.id } });
      }
      return { reference: payment.reference, status: "VERIFIED", mode: payment.mode };
    }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 });
  }

  async function verify(reference, userId) {
    requireReady(config);
    const payment = await findForReference(reference, userId);
    if (payment.mode !== config.mode) throw feeError("Payment belongs to another payment mode.", 403);
    if (payment.status === "VERIFIED") return { reference, status: payment.status, mode: payment.mode };
    const transaction = await request("/transactions/verify_by_reference?tx_ref=" + encodeURIComponent(payment.reference));
    assertVerifiedTransaction(payment, transaction);
    return reconcile(transaction, userId);
  }

  async function webhook(body) {
    requireReady(config);
    if (body?.event !== "charge.completed") return { ignored: true };
    if (!/^\d+$/.test(String(body.data?.id))) throw feeError("Invalid transaction ID.", 400);
    const eventReference = body.data?.tx_ref;
    if (eventReference && !referencePattern.test(eventReference)) return { ignored: true };
    const transaction = await request("/transactions/" + body.data.id + "/verify");
    if (String(transaction.id) !== String(body.data.id) || eventReference && eventReference !== transaction.tx_ref) throw feeError("Provider transaction does not match the webhook.");
    if (!referencePattern.test(transaction.tx_ref)) return { ignored: true };
    const existing = await database.schoolFeePayment.findUnique({ where: { reference: transaction.tx_ref }, select: { id: true } });
    if (!existing) return { ignored: true };
    return reconcile(transaction);
  }

  return { start, verify, webhook };
}
