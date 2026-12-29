import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid, checkVersion } from "../services/academicFlow.js";
import {
  progressionScope, hodAppointment, assertNextSession, assertAcyclicProgression, confirmProgression,
  progressionStudentState, progressionEnrolmentSelect, progressionRuleSelect, progressionDecisionSelect,
  publicProgressionEnrolment, progressionDecisionDTO
} from "../services/studentProgression.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "STAFF"), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const pageNumber = z.coerce.number().int().min(1).max(10000).default(1);
const searchText = z.string().trim().max(100).default("");
const searchStudent = (search) => search ? { OR: [
  { application: { fullName: { contains: search, mode: "insensitive" } } },
  { application: { studentNumber: { contains: search, mode: "insensitive" } } },
  { user: { name: { contains: search, mode: "insensitive" } } }
] } : {};

router.get("/options", asyncHandler(async (req, res) => {
  const scope = await progressionScope(prisma, req.user);
  const label = { id: true, name: true, isActive: true };
  const allowed = scope ? { in: scope } : undefined;
  const [departments, programmes, sessions, levels] = await Promise.all([
    prisma.academicDepartment.findMany({ where: scope ? { id: allowed } : {}, select: label, orderBy: { name: "asc" } }),
    prisma.academicProgramme.findMany({ where: scope ? { departmentId: allowed } : {}, select: { ...label, departmentId: true }, orderBy: { name: "asc" } }),
    prisma.academicSession.findMany({ select: { ...label, startsAt: true, endsAt: true }, orderBy: [{ startsAt: "asc" }, { id: "asc" }] }),
    prisma.academicLevel.findMany({ select: label, orderBy: { name: "asc" } })
  ]);
  ok(res, { departments, programmes, sessions, levels, canDecide: Boolean(scope) });
}));

router.get("/rules", requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const { programmeId } = z.object({ programmeId: uuid.optional() }).strict().parse(req.query);
  ok(res, await prisma.academicProgressionRule.findMany({
    where: programmeId ? { programmeId } : {}, select: progressionRuleSelect, orderBy: [{ programme: { name: "asc" } }, { fromLevel: { name: "asc" } }]
  }));
}));

router.put("/rules", requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const { programmeId, fromLevelId, toLevelId, version } = z.object({
    programmeId: uuid, fromLevelId: uuid, toLevelId: uuid.nullable(), version: z.string().datetime().nullable()
  }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.progression_rule_updated", targetType: "academic_progression_rule" }, async (database) => {
    const key = { programmeId, fromLevelId };
    const current = await database.academicProgressionRule.findUnique({ where: { programmeId_fromLevelId: key } });
    checkVersion(current, version);
    if (!toLevelId) {
      if (!current || !current.isActive) throw fail("There is no active next-level rule to disable.", 422);
      return database.academicProgressionRule.update({ where: { id: current.id }, data: { isActive: false, updatedBy: req.user.id }, select: progressionRuleSelect });
    }
    const [programme, source, target, rules] = await Promise.all([
      database.academicProgramme.findUnique({ where: { id: programmeId }, include: { department: true } }),
      database.academicLevel.findUnique({ where: { id: fromLevelId } }),
      database.academicLevel.findUnique({ where: { id: toLevelId } }),
      database.academicProgressionRule.findMany({ where: { programmeId }, select: { fromLevelId: true, toLevelId: true, isActive: true } })
    ]);
    if (!programme?.isActive || !programme.department.isActive || !source?.isActive || !target?.isActive) throw fail("Choose an active programme, department and two active levels.", 422);
    assertAcyclicProgression(rules, fromLevelId, toLevelId);
    return database.academicProgressionRule.upsert({
      where: { programmeId_fromLevelId: key }, create: { ...key, toLevelId, updatedBy: req.user.id },
      update: { toLevelId, isActive: true, updatedBy: req.user.id }, select: progressionRuleSelect
    });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Next-level rule saved. No student was promoted.");
}));

router.get("/candidates", requireRole("STAFF"), asyncHandler(async (req, res) => {
  const { departmentId, sourceSessionId, targetSessionId, programmeId, levelId, search, page } = z.object({
    departmentId: uuid, sourceSessionId: uuid, targetSessionId: uuid,
    programmeId: uuid.optional(), levelId: uuid.optional(), search: searchText, page: pageNumber
  }).strict().parse(req.query);
  await hodAppointment(prisma, req.user, departmentId);
  const source = await prisma.academicSession.findUnique({ where: { id: sourceSessionId }, select: { id: true, name: true, isActive: true, startsAt: true, endsAt: true } });
  const target = await assertNextSession(prisma, source, targetSessionId);
  if (programmeId && !await prisma.academicProgramme.findFirst({ where: { id: programmeId, departmentId, isActive: true }, select: { id: true } })) throw fail("Choose a programme in your assigned department.", 403);
  const where = {
    status: "CONFIRMED", confirmedAt: { not: null }, sessionId: sourceSessionId,
    programme: { departmentId, isActive: true, department: { isActive: true }, ...(programmeId ? { id: programmeId } : {}) },
    level: { isActive: true, ...(levelId ? { id: levelId } : {}) },
    progressionFrom: null,
    student: { ...progressionStudentState, ...searchStudent(search), enrolments: { none: { OR: [{ sessionId: target.id }, { session: { startsAt: { gt: source.startsAt } } }] } } }
  };
  const [rows, total, rules] = await prisma.$transaction([
    prisma.studentEnrolment.findMany({ where, select: progressionEnrolmentSelect, orderBy: [{ student: { application: { fullName: "asc" } } }, { id: "asc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.studentEnrolment.count({ where }),
    prisma.academicProgressionRule.findMany({
      where: { isActive: true, programme: { departmentId, isActive: true, department: { isActive: true } }, fromLevel: { isActive: true }, toLevel: { isActive: true } },
      select: progressionRuleSelect
    })
  ]);
  const ruleFor = new Map(rules.map((rule) => [rule.programmeId + ":" + rule.fromLevelId, rule]));
  const items = rows.filter((entry) => entry.student.user.id === entry.student.application.applicantId).map((entry) => {
    const rule = ruleFor.get(entry.programme.id + ":" + entry.level.id);
    return { ...publicProgressionEnrolment(entry), nextLevel: rule ? { ...rule.toLevel, ruleVersion: rule.updatedAt.toISOString() } : null };
  });
  ok(res, { items, page, total, targetSession: target });
}));

router.post("/decisions", requireRole("STAFF"), asyncHandler(async (req, res) => {
  const input = z.object({
    sourceEnrolmentId: uuid, sourceVersion: z.string().datetime(), targetSessionId: uuid, targetLevelId: uuid,
    ruleVersion: z.string().datetime().nullable(), outcome: z.enum(["PROMOTE", "REPEAT"]),
    reason: z.string().trim().min(1).max(1000), confirmed: z.literal(true)
  }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.student_progression_confirmed", targetType: "student_progression_decision" }, (database) => confirmProgression(database, req.user, input),
    { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Progression confirmed. The new academic enrolment is available to the student.");
}));

router.get("/history", asyncHandler(async (req, res) => {
  const { targetSessionId, departmentId, levelId, outcome, search, page } = z.object({
    targetSessionId: uuid.optional(), departmentId: uuid.optional(), levelId: uuid.optional(),
    outcome: z.enum(["PROMOTE", "REPEAT"]).optional(), search: searchText, page: pageNumber
  }).strict().parse(req.query);
  const scope = await progressionScope(prisma, req.user);
  if (scope && departmentId && !scope.includes(departmentId)) throw fail("This department is not assigned to you.", 403);
  const dep = departmentId || (scope ? { in: scope } : undefined);
  const where = {
    ...(outcome ? { outcome } : {}),
    sourceEnrolment: { ...(dep ? { programme: { departmentId: dep } } : {}), ...(search ? { student: searchStudent(search) } : {}) },
    ...(targetSessionId || levelId ? { targetEnrolment: { ...(targetSessionId ? { sessionId: targetSessionId } : {}), ...(levelId ? { levelId } : {}) } } : {})
  };
  const [rows, total] = await prisma.$transaction([
    prisma.studentProgressionDecision.findMany({ where, select: progressionDecisionSelect, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.studentProgressionDecision.count({ where })
  ]);
  ok(res, { items: rows.map(progressionDecisionDTO), total, page });
}));

export default router;
