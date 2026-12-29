import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok, created } from "../utils/apiResponse.js";
import { validWebhookHash } from "../services/flutterwave.js";
import { createFeeSchedule, approveFeeSchedule, retireFeeSchedule, issueSchoolFeeInvoice, feeScheduleScope, feeEnrolmentOptions, invoiceInclude, publicInvoice, ownInvoiceWhere, findOwnFeeInvoice, feeError } from "../services/schoolFeeBilling.js";
import { schoolFeeGateway, schoolFeeConfiguration, publicSchoolFeeGateway } from "../services/schoolFeeGateway.js";
import { schoolFeePdf } from "../services/schoolFeePdf.js";

const router = Router();
const limit = rateLimit({ windowMs: 60000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false });
const finance = requireRole("ADMIN","STAFF");
const read = requirePermission("school_fees.read");
const manage = requirePermission("school_fees.manage");
const approve = requirePermission("school_fees.approve");
const verify = requirePermission("school_fees.verify");
const student = requireRole("STUDENT");
const id = z.string().uuid();
const ref = z.object({ reference: z.string().min(1).max(100) }).strict();
const optionsSelect = { id: true, name: true };

router.post("/webhook", limit, asyncHandler(async (req,res) => {
  const config = schoolFeeConfiguration();
  if (!config.enabled || !validWebhookHash(req.get("verif-hash"), config.webhookHash)) return res.status(401).json({ success: false, message: "Invalid webhook signature" });
  ok(res, await schoolFeeGateway(prisma).webhook(req.body));
}));
router.use(requireAuth, (req,res,next) => { res.set("Cache-Control","private, no-store"); next(); });
router.get("/admin/workspace", finance, read, asyncHandler(async (req,res) => {
  const [programmes,sessions,levels,schedules] = await Promise.all([
    prisma.academicProgramme.findMany({ where: { isActive: true, department: { isActive: true } }, select: { ...optionsSelect, department: { select: optionsSelect } }, orderBy: { name: "asc" } }),
    prisma.academicSession.findMany({ where: { isActive: true }, select: optionsSelect, orderBy: { startsAt: "desc" } }),
    prisma.academicLevel.findMany({ where: { isActive: true }, select: optionsSelect, orderBy: { name: "asc" } }),
    prisma.schoolFeeSchedule.findMany({ include: feeScheduleScope, orderBy: { createdAt: "desc" }, take: 500 })
  ]);
  ok(res, { programmes,sessions,levels,schedules,gateway: publicSchoolFeeGateway() });
}));
router.post("/admin/schedules", finance, read, manage, asyncHandler(async (req,res) => {
  created(res, await createFeeSchedule(prisma,req.user.id, req.body), "Fee schedule drafted.");
}));
router.post("/admin/schedules/:id/approve", finance, read, approve, asyncHandler(async (req,res) => {
  const { approvalReference } = z.object({ approvalReference: z.string().trim().min(3).max(200) }).strict().parse(req.body);
  ok(res, await approveFeeSchedule(prisma,req.user.id,id.parse(req.params.id),approvalReference), "Schedule approved.");
}));
router.post("/admin/schedules/:id/retire", finance, read, approve, asyncHandler(async (req,res) => {
  ok(res, await retireFeeSchedule(prisma,req.user.id,id.parse(req.params.id)), "Schedule retired; issued invoices are unchanged.");
}));
router.get("/admin/schedules/:id/enrolments", finance, read, manage, asyncHandler(async (req,res) => {
  ok(res, await feeEnrolmentOptions(prisma,id.parse(req.params.id)));
}));
router.post("/admin/invoices", finance, read, manage, asyncHandler(async (req,res) => {
  const { scheduleId,enrolmentId } = z.object({ scheduleId:id,enrolmentId:id }).strict().parse(req.body);
  ok(res,publicInvoice(await issueSchoolFeeInvoice(prisma,req.user.id,scheduleId,enrolmentId)),"Invoice issued.");
}));
router.get("/admin/invoices", finance,read, asyncHandler(async (req,res) => {
  const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), scheduleId: id.optional(), sessionId:id.optional() }).strict().parse(req.query);
  const where = { ...(query.scheduleId?{scheduleId:query.scheduleId}:{}), ...(query.sessionId?{schedule:{sessionId:query.sessionId}}:{}) };
  const [items,total] = await Promise.all([
    prisma.schoolFeeInvoice.findMany({ where,include:invoiceInclude,orderBy:{issuedAt:"desc"},skip:(query.page-1)*30,take:30 }),
    prisma.schoolFeeInvoice.count({ where })
  ]);
  ok(res,{items:items.map(publicInvoice),total,page:query.page});
}));
router.post("/admin/verify", finance,read,verify,limit, asyncHandler(async (req,res) => {
  const {reference} = ref.parse(req.body);
  ok(res,await schoolFeeGateway(prisma).verify(reference));
}));
router.get("/student/invoices", student,asyncHandler(async (req,res) => {
  const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().parse(req.query);
  const where = ownInvoiceWhere(req.user.id);
  const [items,total] = await Promise.all([prisma.schoolFeeInvoice.findMany({where,include:invoiceInclude,orderBy:{issuedAt:"desc"},skip:(query.page-1)*30,take:30}),prisma.schoolFeeInvoice.count({where})]);
  ok(res,{items:items.map(publicInvoice),total,page:query.page,gateway:publicSchoolFeeGateway()});
}));
router.post("/student/invoices/:id/checkout", student,limit,asyncHandler(async (req,res) => {
  z.object({}).strict().parse(req.body || {});
  ok(res,await schoolFeeGateway(prisma).start(req.user.id,id.parse(req.params.id)));
}));
router.post("/student/verify", student,limit,asyncHandler(async (req,res) => {
  const {reference} = ref.parse(req.body);
  ok(res,await schoolFeeGateway(prisma).verify(reference,req.user.id));
}));
function pdfResponse(res, invoice, payment) {
  return schoolFeePdf(invoice,payment).then(pdf => {
    res.type("application/pdf").attachment(payment ? "school-fee-receipt.pdf" : "school-fee-invoice.pdf").send(pdf);
  });
}
function receiptFor(invoice, paymentId) {
  const payment = invoice.payments.find(item => item.id === paymentId && item.status === "VERIFIED");
  if (!payment) throw feeError("Verified payment receipt not found.",404);
  return payment;
}
router.get("/student/invoices/:id/pdf", student,asyncHandler(async (req,res) => {
  await pdfResponse(res,await findOwnFeeInvoice(prisma,req.user.id,id.parse(req.params.id)));
}));
router.get("/student/invoices/:id/receipts/:paymentId", student,asyncHandler(async (req,res) => {
  const invoice = await findOwnFeeInvoice(prisma,req.user.id,id.parse(req.params.id));
  await pdfResponse(res,invoice,receiptFor(invoice,id.parse(req.params.paymentId)));
}));
router.get("/admin/invoices/:id/pdf", finance,read,asyncHandler(async (req,res) => {
  const invoice = await prisma.schoolFeeInvoice.findUnique({where:{id:id.parse(req.params.id)},include:invoiceInclude});
  if (!invoice) throw feeError("Invoice not found.",404);
  await pdfResponse(res,invoice);
}));
router.get("/admin/invoices/:id/receipts/:paymentId", finance,read,asyncHandler(async (req,res) => {
  const invoice = await prisma.schoolFeeInvoice.findUnique({where:{id:id.parse(req.params.id)},include:invoiceInclude});
  if (!invoice) throw feeError("Invoice not found.",404);
  await pdfResponse(res,invoice,receiptFor(invoice,id.parse(req.params.paymentId)));
}));
export default router;
