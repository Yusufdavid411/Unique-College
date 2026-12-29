import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { fail, uuid } from "../services/academicFlow.js";
import { departmentCourseAccess } from "../services/academicResponsibilities.js";
import { effectiveEntry, appliedCorrections } from "../services/gradingRecords.js";
const router = Router();
router.use(requireAuth, requireRole("ADMIN", "STAFF"), (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const enrolmentSelect = {
  id: true, status: true, confirmedAt: true,
  programme: { select: { id: true, name: true, department: { select: { id: true, name: true } } } },
  session: { select: { id: true, name: true } }, level: { select: { id: true, name: true } },
  student: { select: { user: { select: { name: true } }, application: { select: { studentNumber: true } } } }
};
const admitted = { student: { application: { status: "ADMITTED" }, user: { role: "STUDENT", isActive: true } } };
const academicDetails = {
  ...enrolmentSelect, courseRegistrations: { select: {
    id: true, semester: true, status: true, submittedAt: true, reviewedAt: true,
    items: { select: {
      id: true, code: true, title: true, creditUnits: true,
      results: { where: { batch: { status: "PUBLISHED" } }, select: { score: true, batch: { select: { gradingPolicy: true } }, corrections: { ...appliedCorrections, select: { newScore: true } } } },
      attendanceMarks: { select: { status: true } }
    }, orderBy: { code: "asc" } }
  }, orderBy: { semester: "asc" } }
};
async function allowedDepartments(database, user) {
  if (user.role === "ADMIN") return database.academicDepartment.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const appointments = await database.academicAppointment.findMany({
    where: { staffId: user.id, isActive: true, responsibility: "HOD", staff: { isActive: true }, department: { isActive: true } },
    select: { department: { select: { id: true, name: true } } }
  });
  return appointments.map((appointment) => appointment.department).filter(Boolean);
}
router.get("/options", asyncHandler(async (req, res) => ok(res, await allowedDepartments(prisma, req.user))));
router.get("/", asyncHandler(async (req, res) => {
  const { departmentId, sessionId, levelId, search, page } = z.object({ departmentId: uuid, sessionId:uuid.optional(), levelId:uuid.optional(), search: z.string().trim().max(100).default(""), page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().parse(req.query);
  if (!await departmentCourseAccess(prisma, req.user, departmentId)) throw fail("Department not assigned to you.", 403);
  const where = { ...admitted, programme: { departmentId }, ...(sessionId?{sessionId}:{}), ...(levelId?{levelId}:{}),
    ...(search ? { OR: [{ student: { user: { name: { contains: search, mode: "insensitive" } } } }, { student: { application: { studentNumber: { contains: search, mode: "insensitive" } } } }] } : {}) };
  const [items, total] = await Promise.all([
    prisma.studentEnrolment.findMany({ where, select: enrolmentSelect, orderBy: [{ session: { startsAt: "desc" } }, { student: { user: { name: "asc" } } }, { id: "asc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.studentEnrolment.count({ where })
  ]);
  ok(res, { items, total, page });
}));
router.get("/:id", asyncHandler(async (req, res) => {
  const enrolmentId = uuid.parse(req.params.id);
  const departments = await allowedDepartments(prisma, req.user);
  const enrolment = await prisma.studentEnrolment.findFirst({ where: { ...admitted, id: enrolmentId, programme: { departmentId: { in: departments.map(({ id }) => id) } } }, select: academicDetails });
  if (!enrolment || !await departmentCourseAccess(prisma, req.user, enrolment.programme.department.id)) throw fail("Student's academic record not found.", 404);
  // Only academic identifiers and summary records selected above; no raw user, private files, finance, or family details.
  ok(res, {
    ...enrolment, courseRegistrations: enrolment.courseRegistrations.map(registration => ({
      ...registration, items: registration.items.map(({ attendanceMarks, results, ...item }) => ({
        ...item, results: results.map((result) => { const { score, grade, corrected } = effectiveEntry(result); return { score, grade: grade?.label ?? null, corrected }; }), attendance: attendanceMarks.reduce((counts, { status }) => ({ ...counts, [status]: (counts[status] || 0) + 1 }), {})
      }))
    }))
  });
}));
export default router;
