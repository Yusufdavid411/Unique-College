import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { studentRecord, enrolmentInclude, resolveDepartmentProgramme } from "../services/studentRecords.js";
import { auditedMutation } from "../services/audit.js";
import { academicSearch, containsSearch } from "../services/directorySearch.js";
import { createDirectStudentAdmission, directAdmissionSchema } from "../services/directStudentAdmission.js";
import { programmeResults } from "../services/gradingRecords.js";

const router = Router();
router.get("/", requireAuth, requirePermission("students.read"), asyncHandler(async (req, res) => {
  const { page, search, sessionId, departmentId, levelId } = z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    search: z.string().trim().max(100).default(""),
    sessionId: z.union([z.string().uuid(), z.literal("unassigned")]).optional(),
    departmentId: z.string().uuid().optional(), levelId:z.string().uuid().optional()
  }).refine((query) => !(query.departmentId||query.levelId) || (query.sessionId && query.sessionId !== "unassigned"), "Choose a session before filtering by department or level.").parse(req.query);
  const match = containsSearch(search);
  const where = {
    status: "ADMITTED", isTest: false, applicant: { is: { role: "STUDENT" } },
    ...(sessionId === "unassigned" ? { admissionSessionId: null, AND: [{ OR: [{ studentProfile: { is: null } }, { studentProfile: { is: { enrolments: { none: {} } } } }] }] }
      : sessionId ? (departmentId || levelId ? { studentProfile: { is: { enrolments: { some: { sessionId, ...(levelId?{levelId}:{}), ...(departmentId ? { programme: { departmentId } } : {}) } } } } } : { AND: [{ OR: [{ admissionSessionId: sessionId }, { studentProfile: { is: { enrolments: { some: { sessionId } } } } }] }] }) : {}),
    ...(search ? { OR: [
      ...["fullName", "email", "studentNumber", "applicationNumber", "courseOfInterest"].map((field) => ({ [field]: match })),
      { applicant: { is: { OR: [{ email: match }, { portalUsername: match }, { officialEmail: match }] } } },
      { studentProfile: { is: { enrolments: { some: { OR: academicSearch(match) } } } } }
    ] } : {})
  };
  const [students, total] = await prisma.$transaction([
    prisma.application.findMany({
      where,
      select: { id: true, fullName: true, email: true, applicationNumber: true, studentNumber: true, admissionSource: true, courseOfInterest: true, admittedAt: true, ...(sessionId&&sessionId!=="unassigned"?{studentProfile:{select:{enrolments:{where:{sessionId},select:{level:{select:{name:true}},programme:{select:{name:true,department:{select:{name:true}}}},session:{select:{name:true}}}}}}}:{}), applicant: { select: { portalUsername: true, isActive: true, mustChangePassword: true } } },
      orderBy: [{ admittedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25
    }),
    prisma.application.count({ where })
  ]);
  res.set("Cache-Control", "no-store");
  ok(res, { students, total, page });
}));

router.post("/direct-admission", requireAuth, requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const input = directAdmissionSchema.parse(req.body);
  const result = await createDirectStudentAdmission(prisma, req.user.id, input);
  res.set("Cache-Control", "private, no-store");
  ok(res, result, "Direct student admission recorded. Share the initial credentials securely.");
}));

// Published result history is deliberately administrator-only. Existing registrar
// access to student details does not grant examination or result-history access.
router.get("/:id/results", requireAuth, requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const applicationId = z.string().uuid().parse(req.params.id);
  const history = await prisma.$transaction(async (database) => {
    const record = await database.studentProfile.findUnique({
      where: { applicationId }, select: {
        id: true,
        user: { select: { id: true, role: true, isActive: true } },
        application: { select: { status: true, applicantId: true } },
        enrolments: { where: { status: "CONFIRMED" }, orderBy: { session: { startsAt: "desc" } }, select: { programme: { select: { id: true, name: true, department: { select: { name: true } } } } } }
      }
    });
    if (!record || record.user.role !== "STUDENT" || record.application.status !== "ADMITTED" || record.application.applicantId !== record.user.id) throw Object.assign(new Error("Student record not found."), { statusCode: 404 });
    // Use precisely the same existing grade/result history service as the student portal.
    // It contains only approved registrations and PUBLISHED result batches, applies
    // formally approved corrections, and withholds incompatible/incomplete averages.
    const programmes = [];
    for (const programme of new Map(record.enrolments.map(({ programme }) => [programme.id, programme])).values()) {
      const result = await programmeResults(database, record.id, programme.id);
      programmes.push({ programme, ...result });
    }
    return { programmes };
  }, { isolationLevel: "RepeatableRead", timeout: 25000 });
  res.set("Cache-Control", "private, no-store");
  ok(res, history);
}));

router.get("/:id", requireAuth, requirePermission("students.read"), asyncHandler(async (req, res) => {
  const applicationId = z.string().uuid().parse(req.params.id);
  res.set("Cache-Control", "no-store");
  ok(res, await studentRecord(prisma, { applicationId }, { includeDirectReason: req.user.role === "ADMIN" }));
}));
router.post("/:id/enrolments", requireAuth, requirePermission("students.manage"), asyncHandler(async (req, res) => {
  const applicationId = z.string().uuid().parse(req.params.id);
  const data = z.object({ programmeId: z.string().uuid().optional(), departmentId: z.string().uuid().optional(), sessionId: z.string().uuid(), levelId: z.string().uuid() }).strict().refine(v=>v.programmeId||v.departmentId,"Choose a department.").parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "student.academic_assignment", targetType: "application", targetId: applicationId }, async (database) => {
    const record = await studentRecord(database, { applicationId });
    const programme = await resolveDepartmentProgramme(database,data.departmentId,data.programmeId,req.user.id);
    const session = await database.academicSession.findUnique({ where: { id: data.sessionId } });
    const level = await database.academicLevel.findUnique({ where: { id: data.levelId } });
    if (!programme?.isActive || !programme.department.isActive || !session?.isActive || !level?.isActive) throw Object.assign(new Error("Choose an active programme, department, session and level."), { statusCode: 422 });
    const current = await database.studentEnrolment.findUnique({ where: { studentId_sessionId: { studentId: record.id, sessionId: data.sessionId } } });
    if (current?.status === "CONFIRMED") {
      if (current.programmeId === programme.id && current.levelId === data.levelId) return current;
      throw Object.assign(new Error("Confirmed academic records cannot be overwritten. A formal record-correction workflow is required."), { statusCode: 409 });
    }
    const assignment={programmeId:programme.id,sessionId:data.sessionId,levelId:data.levelId,assignedBy:req.user.id};
    return database.studentEnrolment.upsert({ where: { studentId_sessionId: { studentId: record.id, sessionId: data.sessionId } }, update: assignment, create: { ...assignment, studentId: record.id }, include: enrolmentInclude });
  }, { isolationLevel: "Serializable", timeout: 15000 });
  res.set("Cache-Control", "no-store");
  ok(res, result, "Academic assignment saved.");
}));
export default router;
