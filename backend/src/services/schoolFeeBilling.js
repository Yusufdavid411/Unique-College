import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";

export const feeError = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });
const txOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 };
const amount = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Use a valid NGN amount with at most two decimal places.");
const scope = z.object({ programmeId: z.string().uuid(), sessionId: z.string().uuid(), levelId: z.string().uuid(), semester: z.number().int().min(0).max(2) });
export const feeScheduleInput = scope.extend({
  title: z.string().trim().min(2).max(120),
  lines: z.array(z.object({ label: z.string().trim().min(2).max(100), amount }).strict()).min(1).max(20)
}).strict();

export const feeScheduleScope = { programme: { include: { department: true } }, session: true, level: true };
const studentIdentity = { user: { select: { id: true, name: true, email: true, isActive: true, role: true } }, application: { select: { status: true, studentNumber: true, isTest: true } } };
const enrolmentInclude = { student: { include: studentIdentity }, programme: { include: { department: true } }, session: true, level: true };
const paymentView = { id: true, reference: true, status: true, amount: true, currency: true, mode: true, verifiedAt: true, providerTransactionId: true };
export const invoiceInclude = { payments: { select: paymentView } };

export function normalizeFeeLines(lines) {
  const normalized = [];
  const labels = new Set();
  let total = new Prisma.Decimal(0);
  for (const line of lines) {
    const label = line.label.trim();
    if (labels.has(label.toLowerCase())) throw feeError("Each fee line needs a unique description.", 422);
    labels.add(label.toLowerCase());
    const value = new Prisma.Decimal(line.amount);
    if (!value.gt(0) || value.decimalPlaces() > 2) throw feeError("Each fee must be a positive NGN amount with no more than two decimal places.", 422);
    total = total.plus(value);
    normalized.push({ label, amount: value.toFixed(2) });
  }
  if (!total.gt(0) || total.gt("9999999999.99")) throw feeError("Total fee is outside the supported range.", 422);
  return { lines: normalized, amount: total };
}

function periodOverlaps(semester) {
  return semester === 0 ? {} : { semester: { in: [0, semester] } };
}

async function activeScope(database, values) {
  const [programme, session, level] = await Promise.all([
    database.academicProgramme.findUnique({ where: { id: values.programmeId }, include: { department: true } }),
    database.academicSession.findUnique({ where: { id: values.sessionId } }),
    database.academicLevel.findUnique({ where: { id: values.levelId } })
  ]);
  if (!(programme?.isActive && programme.department.isActive && session?.isActive && level?.isActive)) throw feeError("Select an active programme, session and level.", 422);
  return { programme, session, level };
}

async function audit(database, actorId, action, targetType, targetId) {
  await database.auditLog.create({ data: { actorId, action, targetType, targetId } });
}

export async function createFeeSchedule(database, actorId, input) {
  const data = feeScheduleInput.parse(input);
  const totals = normalizeFeeLines(data.lines);
  return database.$transaction(async db => {
    await activeScope(db, data);
    const schedule = await db.schoolFeeSchedule.create({ data: { ...data, ...totals, createdBy: actorId } });
    await audit(db, actorId, "school_fee.schedule.drafted", "school_fee_schedule", schedule.id);
    return schedule;
  }, txOptions);
}

export async function approveFeeSchedule(database, actorId, id, approvalReference) {
  return database.$transaction(async db => {
    const schedule = await db.schoolFeeSchedule.findUnique({ where: { id } });
    if (!schedule) throw feeError("Fee schedule not found.", 404);
    if (schedule.status !== "DRAFT") throw feeError("Only draft fee schedules may be approved.");
    const reference = z.string().trim().min(3).max(200).parse(approvalReference);
    await activeScope(db, schedule);
    const other = await db.schoolFeeSchedule.findFirst({ where: { programmeId: schedule.programmeId, sessionId: schedule.sessionId, levelId: schedule.levelId, status: "APPROVED", ...periodOverlaps(schedule.semester) } });
    if (other) throw feeError("An approved schedule overlaps this period. Retire it explicitly before approving another.");
    const updated = await db.schoolFeeSchedule.update({ where: { id }, data: { status: "APPROVED", approvedBy: actorId, approvedAt: new Date(), approvalReference: reference } });
    await audit(db, actorId, "school_fee.schedule.approved", "school_fee_schedule", id);
    return updated;
  }, txOptions);
}

export async function retireFeeSchedule(database, actorId, id) {
  return database.$transaction(async db => {
    const schedule = await db.schoolFeeSchedule.findUnique({ where: { id } });
    if (!schedule) throw feeError("Fee schedule not found.", 404);
    if (schedule.status === "RETIRED") throw feeError("This schedule is already retired.");
    const updated = await db.schoolFeeSchedule.update({ where: { id }, data: { status: "RETIRED", retiredAt: new Date() } });
    await audit(db, actorId, "school_fee.schedule.retired", "school_fee_schedule", id);
    return updated;
  }, txOptions);
}

function admittedActiveEnrolment(enrolment) {
  return Boolean(enrolment?.status === "CONFIRMED" && enrolment.student.user.isActive &&
    enrolment.student.user.role === "STUDENT" && enrolment.student.application.status === "ADMITTED" &&
    enrolment.student.application.studentNumber && enrolment.programme.isActive &&
    enrolment.programme.department.isActive && enrolment.session.isActive && enrolment.level.isActive);
}

export async function issueSchoolFeeInvoice(database, actorId, scheduleId, enrolmentId) {
  return database.$transaction(async db => {
    const schedule = await db.schoolFeeSchedule.findUnique({ where: { id: scheduleId } });
    if (!schedule || schedule.status !== "APPROVED") throw feeError("Choose an approved school fee schedule.", 422);
    const enrolment = await db.studentEnrolment.findUnique({ where: { id: enrolmentId }, include: enrolmentInclude });
    if (!admittedActiveEnrolment(enrolment)) throw feeError("Select an active student with confirmed academic enrolment.", 422);
    if (enrolment.programmeId !== schedule.programmeId || enrolment.sessionId !== schedule.sessionId || enrolment.levelId !== schedule.levelId) throw feeError("This fee schedule does not match the student's programme, session and level.", 422);
    const existing = await db.schoolFeeInvoice.findFirst({ where: { enrolmentId, ...periodOverlaps(schedule.semester) }, include: invoiceInclude });
    if (existing) {
      if (existing.scheduleId === scheduleId && existing.semester === schedule.semester) return existing;
      throw feeError("An invoice already covers this student's billing period. Existing quotes cannot be overwritten.");
    }
    const invoice = await db.schoolFeeInvoice.create({ data: {
      reference: "UCHK-INV-" + crypto.randomUUID(),
      enrolmentId, scheduleId, semester: schedule.semester, title: schedule.title, currency: schedule.currency, lines: schedule.lines, amount: schedule.amount,
      studentName: enrolment.student.user.name, studentNumber: enrolment.student.application.studentNumber,
      programmeName: enrolment.programme.name, departmentName: enrolment.programme.department.name,
      sessionName: enrolment.session.name, levelName: enrolment.level.name, issuedBy: actorId
    }, include: invoiceInclude });
    await audit(db, actorId, "school_fee.invoice.issued", "school_fee_invoice", invoice.id);
    return invoice;
  }, txOptions);
}

export function invoicePaymentState(invoice) {
  if (invoice.payments?.some(p => p.mode === "live" && p.status === "VERIFIED")) return "PAID";
  if (invoice.payments?.some(p => p.mode === "test" && p.status === "VERIFIED")) return "DEMO_VERIFIED";
  return invoice.payments?.some(p => p.status === "PENDING") ? "AWAITING_VERIFICATION" : "UNPAID";
}

export function publicInvoice(invoice) {
  return { ...invoice, paymentState: invoicePaymentState(invoice), balance: invoicePaymentState(invoice) === "PAID" ? "0.00" : String(invoice.amount) };
}

export const ownInvoiceWhere = (userId) => ({ enrolment: { student: { userId, application: { status: "ADMITTED" } } } });

export async function findOwnFeeInvoice(database, userId, invoiceId) {
  const invoice = await database.schoolFeeInvoice.findFirst({ where: { id: invoiceId, ...ownInvoiceWhere(userId) }, include: invoiceInclude });
  if (!invoice) throw feeError("Invoice not found.", 404);
  return invoice;
}

export async function feeEnrolmentOptions(database, scheduleId) {
  const schedule = await database.schoolFeeSchedule.findUnique({ where: { id: scheduleId } });
  if (!schedule || schedule.status !== "APPROVED") throw feeError("Approved fee schedule not found.", 404);
  const enrolments = await database.studentEnrolment.findMany({
    where: { programmeId: schedule.programmeId, sessionId: schedule.sessionId, levelId: schedule.levelId, status: "CONFIRMED", student: { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED", studentNumber: { not: null } } } },
    include: {
      student: { select: { user: { select: { name: true } }, application: { select: { studentNumber: true } } } },
      schoolFeeInvoices: { where: periodOverlaps(schedule.semester), select: { id: true, reference: true } }
    }, take: 2000
  });
  return enrolments.map(item => ({ id: item.id, name: item.student.user.name, studentNumber: item.student.application.studentNumber, existingInvoice: item.schoolFeeInvoices[0] || null })).sort((a,b) => a.name.localeCompare(b.name));
}
