import { resolveDepartmentProgramme } from "../services/studentRecords.js";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { departmentCourseAccess } from "../services/academicResponsibilities.js";
import { fail, uuid, versionSchema, hasAcademicResponsibility, canReviewAcademicCourse, activeEnrolment, checkVersion } from "../services/academicFlow.js";
import { policyFieldsSchema, validatePolicy, scoreSchema, componentScoresSchema, weightedScore, effectiveEntry, appliedCorrections, resultEntryInclude, programmeResults, courseRosterWhere, resultSnapshotHash } from "../services/gradingRecords.js";
import { transcriptPdf } from "../services/transcriptPdf.js";

const router = Router();
router.use(requireAuth, (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const admin = requireRole("ADMIN");
const staff = requireRole("ADMIN", "STAFF");
const student = requireRole("STUDENT");
const serial = { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 };
const reason = z.string().trim().min(5).max(1000);
const version = z.string().datetime();
const actionNote = z.string().trim().max(1000).default("");
const policyInput = policyFieldsSchema.extend({ programmeId: uuid.optional(), departmentId:uuid.optional(), sessionId: uuid, version: versionSchema }).strict().refine(value=>value.programmeId||value.departmentId,"Choose a department.");
const programmeSelect = { id: true, name: true, code: true, departmentId: true };
const studentSelect = { id: true, user: { select: { name: true } }, application: { select: { studentNumber: true } } };
const eligibleStudent = { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } };

router.get("/policies", admin, asyncHandler(async (req, res) => {
  const [programmes, sessions, policies, departments] = await Promise.all([
    prisma.academicProgramme.findMany({ where: { isActive: true, department: { isActive: true } }, select: programmeSelect, orderBy: { name: "asc" } }),
    prisma.academicSession.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { startsAt: "desc" } }),
    prisma.academicGradingPolicy.findMany({ include: { programme: { select: programmeSelect }, session: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.academicDepartment.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:"asc"}})
  ]);
  ok(res, { programmes, sessions, policies, departments });
}));
router.put("/policies", admin, asyncHandler(async (req, res) => {
  const { programmeId:providedProgrammeId, departmentId, sessionId, version, ...fields } = policyInput.parse(req.body);
  const data = validatePolicy(fields);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "grading_policy.draft_saved", targetType: "grading_policy" }, async (database) => {
    const programme=await resolveDepartmentProgramme(database,departmentId,providedProgrammeId,req.user.id);
    if (!programme || !await database.academicSession.findFirst({ where: { id: sessionId, isActive: true } })) throw fail("Select an active department and session.", 422);
    const programmeId=programme.id;
    const current = await database.academicGradingPolicy.findUnique({ where: { programmeId_sessionId: { programmeId, sessionId } } });
    checkVersion(current, version);
    if (current?.status === "APPROVED") throw fail("An approved policy is immutable for this programme/session.");
    return current ? database.academicGradingPolicy.update({ where: { id: current.id }, data }) : database.academicGradingPolicy.create({ data: { ...data, programmeId, sessionId, createdBy: req.user.id } });
  }, serial));
}));
router.post("/policies/:id/approve", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.object({ version, institutionalConfirmation: z.literal(true) }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "grading_policy.approved", targetType: "grading_policy", targetId: id }, async (database) => {
    const policy = await database.academicGradingPolicy.findUnique({ where: { id }, include: { programme: { include: { department: true } }, session: true } });
    if (!policy) throw fail("Grading policy not found.", 404);
    checkVersion(policy, input.version);
    if (policy.status !== "DRAFT" || !policy.programme.isActive || !policy.programme.department.isActive || !policy.session.isActive) throw fail("Only a draft for an active programme and session can be approved.");
    validatePolicy({ name: policy.name, scaleMax: Number(policy.scaleMax), components: policy.components, bands: policy.bands, repeatRule: policy.repeatRule });
    if (await database.courseResultBatch.findFirst({ where: { status: { not: "PUBLISHED" }, course: { programmeId: policy.programmeId, sessionId: policy.sessionId } } })) throw fail("Complete existing result batches before approving a new policy. Previously published results are not regraded.");
    return database.academicGradingPolicy.update({ where: { id }, data: { status: "APPROVED", approvedBy: req.user.id, approvedAt: new Date() } });
  }, serial));
}));

const correctionInclude = { entry: { include: { batch: { include: { course: true, gradingPolicy: true } }, registrationItem: { select: { id: true, registration: { select: { enrolment: { select: { student: { select: studentSelect } } } } } } } } } };
router.get("/courses/:id/corrections", staff, asyncHandler(async (req, res) => {
  const course = await prisma.academicCourse.findUnique({ where: { id: uuid.parse(req.params.id) } });
  if (!course || !await canReviewAcademicCourse(prisma, req.user, course)) throw fail("Course not found in your scope.", 404);
  const corrections = await prisma.academicResultCorrection.findMany({ where: { entry: { batch: { courseId: course.id, status: "PUBLISHED" }, registrationItem: courseRosterWhere(course) } }, include: correctionInclude, orderBy: { createdAt: "desc" }, take: 200 });
  const actions = await Promise.all(corrections.map(async (item) => {
    const allowed = item.status === "DEPARTMENT_REVIEW" ? await hasAcademicResponsibility(prisma, req.user, course.departmentId, "DEPARTMENT_EXAM_OFFICER") : item.status === "GENERAL_REVIEW" ? await hasAcademicResponsibility(prisma, req.user, null, "GENERAL_EXAM_OFFICER") : false;
    return { ...item, action: allowed ? item.status === "DEPARTMENT_REVIEW" ? "FORWARD" : "APPLY" : null };
  }));
  ok(res, { corrections: actions, canPropose: await departmentCourseAccess(prisma, req.user, course.departmentId) });
}));
router.post("/results/:id/corrections", staff, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.object({ expectedScore: scoreSchema, expectedCorrectionId: uuid.nullable(), reason, score: scoreSchema.optional(), componentScores: componentScoresSchema.optional() }).strict().refine(value => (value.score !== undefined) !== (value.componentScores !== undefined), "Supply a corrected overall score or the approved component scores.").parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "result_correction.proposed", targetType: "result_correction" }, async (database) => {
    const entry = await database.courseResultEntry.findUnique({ where: { id }, include: { ...resultEntryInclude, batch: { include: { course: true, gradingPolicy: true } } } });
    if (!entry || !await departmentCourseAccess(database, req.user, entry.batch.course.departmentId)) throw fail("Result not found in your department.", 404);
    if (entry.batch.status !== "PUBLISHED" || !await database.courseRegistrationItem.findFirst({ where: { id: entry.registrationItemId, ...courseRosterWhere(entry.batch.course) } })) throw fail("Only published results for the approved roster can be amended.");
    const current = effectiveEntry(entry);
    if (current.score !== input.expectedScore || (entry.corrections?.[0]?.id || null) !== input.expectedCorrectionId) throw fail("The published result has changed. Refresh.");
    if (await database.academicResultCorrection.findFirst({ where: { entryId: id, status: { in: ["DEPARTMENT_REVIEW", "GENERAL_REVIEW"] } } })) throw fail("A correction is already awaiting approval.");
    let next;
    if (entry.batch.gradingPolicy) {
      if (!input.componentScores) throw fail("Supply the corrected approved assessment components.", 422);
      next = weightedScore(entry.batch.gradingPolicy, input.componentScores);
    } else {
      if (input.score === undefined) throw fail("Legacy results require a corrected overall score.", 422);
      next = { score: input.score };
    }
    if (next.score === current.score && JSON.stringify(next.componentScores || null) === JSON.stringify(current.componentScores || null)) throw fail("No change to this published result.", 422);
    return database.academicResultCorrection.create({ data: { entryId: id, oldScore: current.score, newScore: next.score, ...(next.componentScores ? { componentScores: next.componentScores } : {}), reason: input.reason, createdBy: req.user.id, history: [{ action: "PROPOSE", actorId: req.user.id, at: new Date().toISOString() }] } });
  }, serial));
}));
router.post("/corrections/:id/transition", staff, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.object({ action: z.enum(["FORWARD", "APPLY", "RETURN"]), note: actionNote, version }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "result_correction." + input.action.toLowerCase(), targetType: "result_correction", targetId: id }, async (database) => {
    const item = await database.academicResultCorrection.findUnique({ where: { id }, include: { entry: { include: { batch: { include: { course: true, gradingPolicy: true } }, corrections: appliedCorrections } } } });
    if (!item) throw fail("Correction not found.", 404);
    const course = item.entry.batch.course;
    const stage = { DEPARTMENT_REVIEW: ["FORWARD", "DEPARTMENT_EXAM_OFFICER", "GENERAL_REVIEW"], GENERAL_REVIEW: ["APPLY", "GENERAL_EXAM_OFFICER", "APPLIED"] }[item.status];
    if (!stage || !await hasAcademicResponsibility(database, req.user, course.departmentId, stage[1])) throw fail("You cannot act on this correction stage.", 403);
    checkVersion(item, input.version);
    if (input.action !== stage[0] && !(input.action === "RETURN" && input.note.length >= 5)) throw fail("Choose the next approval stage or explain why this is being returned.", 422);
    if (item.entry.batch.status !== "PUBLISHED" || !await database.courseRegistrationItem.findFirst({ where: { id: item.entry.registrationItemId, ...courseRosterWhere(course) } })) throw fail("This registration is no longer eligible for correction.");
    if (effectiveEntry(item.entry).score !== Number(item.oldScore)) throw fail("The published result changed. Submit a new correction.");
    const next = input.action === "RETURN" ? "RETURNED" : stage[2];
    return database.academicResultCorrection.update({ where: { id }, data: { status: next, ...(next === "APPLIED" ? { appliedAt: new Date() } : {}), history: [...item.history, { action: input.action, actorId: req.user.id, note: input.note, at: new Date().toISOString() }] } });
  }, serial));
}));

router.get("/student/summary", student, asyncHandler(async (req, res) => {
  const enrolment = await activeEnrolment(prisma, req.user.id, uuid.parse(req.query.enrolmentId), false);
  const result = await programmeResults(prisma, enrolment.studentId, enrolment.programmeId);
  const policy = await prisma.academicGradingPolicy.findFirst({ where: { programmeId: enrolment.programmeId, sessionId: enrolment.sessionId, status: "APPROVED" }, select: { name: true, scaleMax: true, bands: true, components: true, repeatRule: true } });
  ok(res, { programme: enrolment.programme.name, terms: result.terms.filter(term => term.enrolmentId === enrolment.id), cgpa: result.cgpa, policy });
}));
router.get("/student/records", student, asyncHandler(async (req, res) => {
  const enrolment = await activeEnrolment(prisma, req.user.id, uuid.parse(req.query.enrolmentId), false);
  const [requests, completion] = await Promise.all([
    prisma.academicTranscriptRequest.findMany({ where: { studentId: enrolment.studentId, programmeId: enrolment.programmeId }, select: { id: true, purpose: true, status: true, reviewNote: true, issuedAt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.academicCompletionRecord.findFirst({ where: { studentId: enrolment.studentId, programmeId: enrolment.programmeId, status: "APPROVED" }, select: { qualification: true, completionDate: true, reviewedAt: true } })
  ]);
  ok(res, { programme: enrolment.programme.name, requests, completion });
}));
router.post("/student/transcripts", student, asyncHandler(async (req, res) => {
  const input = z.object({ enrolmentId: uuid, purpose: reason }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "transcript.requested", targetType: "transcript_request" }, async (database) => {
    const enrolment = await activeEnrolment(database, req.user.id, input.enrolmentId, false);
    const where = { studentId: enrolment.studentId, programmeId: enrolment.programmeId };
    if (await database.academicTranscriptRequest.findFirst({ where: { ...where, status: "REQUESTED" } })) throw fail("A transcript request for this programme is already pending.");
    return database.academicTranscriptRequest.create({ data: { ...where, purpose: input.purpose } });
  }, serial));
}));
router.get("/transcripts", admin, asyncHandler(async (req, res) => {
  ok(res, await prisma.academicTranscriptRequest.findMany({ select: { id: true, purpose: true, status: true, createdAt: true, updatedAt: true, issuedAt: true, reviewNote: true, programme: { select: programmeSelect }, student: { select: studentSelect } }, orderBy: [{ status: "desc" }, { createdAt: "desc" }], take: 200 }));
}));
router.get("/transcripts/:id/preview", admin, asyncHandler(async (req, res) => {
  const record = await prisma.academicTranscriptRequest.findUnique({ where: { id: uuid.parse(req.params.id) } });
  if (!record) throw fail("Transcript request not found.", 404);
  if (record.status === "ISSUED") return ok(res, record.snapshot);
  const data = await programmeResults(prisma, record.studentId, record.programmeId);
  ok(res, { ...data, reviewHash: resultSnapshotHash(data) });
}));
router.post("/transcripts/:id/review", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.object({ action: z.enum(["ISSUE", "DECLINE"]), note: actionNote, version, reviewed: z.literal(true), reviewHash: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict().refine(value => value.action === "DECLINE" ? value.note.length >= 5 : Boolean(value.reviewHash), "Review the published snapshot before issuing, or explain the reason for declining.").parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "transcript." + input.action.toLowerCase(), targetType: "transcript_request", targetId: id }, async (database) => {
    const record = await database.academicTranscriptRequest.findUnique({ where: { id }, include: { student: { select: studentSelect }, programme: { select: programmeSelect } } });
    if (!record) throw fail("Transcript request not found.", 404);
    checkVersion(record, input.version);
    if (record.status !== "REQUESTED") throw fail("This request has already been reviewed.");
    if (input.action === "DECLINE") return database.academicTranscriptRequest.update({ where: { id }, data: { status: "DECLINED", reviewedBy: req.user.id, reviewNote: input.note } });
    const data = await programmeResults(database, record.studentId, record.programmeId);
    if (resultSnapshotHash(data) !== input.reviewHash) throw fail("Published results changed. Refresh the transcript preview before issuing.");
    if (!data.rows.length) throw fail("No published results in this confirmed programme. Do not issue a blank transcript.");
    const issuedAt = new Date();
    const snapshot = { reference: id, programme: record.programme.name, issuedAt: issuedAt.toISOString(), student: { name: record.student.user.name, number: record.student.application.studentNumber }, ...data };
    return database.academicTranscriptRequest.update({ where: { id }, data: { status: "ISSUED", issuedAt, reviewedBy: req.user.id, reviewNote: input.note || null, snapshot } });
  }, serial));
}));
router.get("/transcripts/:id/pdf", requireRole("ADMIN", "STUDENT"), asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const record = await prisma.academicTranscriptRequest.findFirst({ where: {
    id, status: "ISSUED", ...(req.user.role === "STUDENT" ? { student: { ...eligibleStudent, userId: req.user.id } } : {})
  } });
  if (!record?.snapshot || (req.user.role === "STUDENT" && !await prisma.studentEnrolment.findFirst({ where: { studentId: record.studentId, programmeId: record.programmeId, status: "CONFIRMED" } }))) throw fail("Issued transcript not found.", 404);
  res.type("application/pdf").attachment("private-academic-transcript.pdf").send(Buffer.from(await transcriptPdf(record.snapshot)));
}));

async function managedProgramme(database, user, id) {
  const programme = await database.academicProgramme.findUnique({ where: { id } });
  if (!programme || !await departmentCourseAccess(database, user, programme.departmentId)) throw fail("Programme not found in your department.", 404);
  return programme;
}
router.get("/completion/programmes", staff, asyncHandler(async (req, res) => {
  const departments = req.user.role === "ADMIN" ? null : (await prisma.academicAppointment.findMany({ where: { staffId: req.user.id, responsibility: "HOD", isActive: true, department: { isActive: true } }, select: { departmentId: true } })).map(item => item.departmentId);
  ok(res, await prisma.academicProgramme.findMany({ where: departments ? { departmentId: { in: departments } } : {}, select: programmeSelect, orderBy: { name: "asc" } }));
}));
router.get("/completion", staff, asyncHandler(async (req, res) => {
  const programme = await managedProgramme(prisma, req.user, uuid.parse(req.query.programmeId));
  const query = z.string().trim().max(100).default("").parse(req.query.query);
  const [records, candidates] = await Promise.all([
    prisma.academicCompletionRecord.findMany({ where: { programmeId: programme.id, student: { enrolments: { some: { programmeId: programme.id, status: "CONFIRMED" } } } }, include: { student: { select: studentSelect } }, orderBy: { updatedAt: "desc" }, take: 200 }),
    prisma.studentProfile.findMany({ where: { ...eligibleStudent, enrolments: { some: { programmeId: programme.id, status: "CONFIRMED" } }, ...(query ? { OR: [{ user: { name: { contains: query, mode: "insensitive" } } }, { application: { studentNumber: { contains: query, mode: "insensitive" } } }] } : {}) }, select: studentSelect, take: 200, orderBy: { user: { name: "asc" } } })
  ]);
  ok(res, { records, candidates });
}));
router.put("/completion", staff, asyncHandler(async (req, res) => {
  const input = z.object({ studentId: uuid, programmeId: uuid, qualification: z.string().trim().min(2).max(150), completionDate: z.string().date(), reviewBasis: reason, version: versionSchema }).strict().parse(req.body);
  const date = new Date(input.completionDate + "T00:00:00.000Z");
  if (date > new Date()) throw fail("Completion date cannot be in the future.", 422);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "completion.proposed", targetType: "completion_record" }, async (database) => {
    await managedProgramme(database, req.user, input.programmeId);
    const firstAssignment = await database.studentEnrolment.findFirst({ where: { studentId: input.studentId, programmeId: input.programmeId, status: "CONFIRMED", student: eligibleStudent }, include: { session: true }, orderBy: { session: { startsAt: "asc" } } });
    if (!firstAssignment) throw fail("Select an admitted student with a confirmed assignment in this programme.", 422);
    if (date < firstAssignment.session.startsAt) throw fail("Completion date cannot precede the earliest confirmed academic session.", 422);
    const where = { studentId_programmeId: { studentId: input.studentId, programmeId: input.programmeId } };
    const current = await database.academicCompletionRecord.findUnique({ where });
    checkVersion(current, input.version);
    if (current && current.status !== "RETURNED") throw fail("This programme already has a pending or approved completion record.");
    const data = { qualification: input.qualification, completionDate: date, reviewBasis: input.reviewBasis, status: "PENDING", createdBy: req.user.id };
    return current ? database.academicCompletionRecord.update({ where, data: { ...data, reviewedAt: null, reviewedBy: null, reviewNote: null } }) : database.academicCompletionRecord.create({ data: { ...data, studentId: input.studentId, programmeId: input.programmeId } });
  }, serial));
}));
router.post("/completion/:id/review", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = z.object({ action: z.enum(["APPROVE", "RETURN"]), note: reason, version, institutionReviewed: z.literal(true) }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "completion." + input.action.toLowerCase(), targetType: "completion_record", targetId: id }, async (database) => {
    const item = await database.academicCompletionRecord.findUnique({ where: { id } });
    if (!item) throw fail("Completion record not found.", 404);
    checkVersion(item, input.version);
    if (item.status !== "PENDING") throw fail("Only pending completion records can be reviewed.");
    if (input.action === "APPROVE" && !await database.studentEnrolment.findFirst({ where: { studentId: item.studentId, programmeId: item.programmeId, status: "CONFIRMED", student: eligibleStudent } })) throw fail("The student assignment changed; review with the registry.");
    return database.academicCompletionRecord.update({ where: { id }, data: { status: input.action === "APPROVE" ? "APPROVED" : "RETURNED", reviewedAt: new Date(), reviewedBy: req.user.id, reviewNote: input.note } });
  }, serial));
}));
export default router;
