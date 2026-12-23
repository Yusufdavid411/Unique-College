import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { uuid } from "../services/academicFlow.js";
import { academicIdentitySelect } from "../services/hostelManagement.js";
import { buildCohortRows, reportFilters, reportOptions, reportingScope } from "../services/institutionalReports.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "STAFF"), (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const reportTxOptions = { isolationLevel: "RepeatableRead", maxWait: 10000, timeout: 20000 };

router.get("/options", asyncHandler(async (req, res) => {
  ok(res, await prisma.$transaction(async (db) => reportOptions(db, await reportingScope(db, req.user)), reportTxOptions));
}));
router.get("/academic", asyncHandler(async (req, res) => {
  const filters = z.object({
    sessionId: uuid, departmentId: uuid.optional(), programmeId: uuid.optional(), levelId: uuid.optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    search: z.string().trim().max(100).default("")
  }).strict().parse(req.query);
  ok(res, await prisma.$transaction(async (db) => {
    const scope = await reportingScope(db, req.user);
    const options = await reportOptions(db, scope);
    const { enrolmentWhere, courseWhere } = reportFilters(scope, options, filters);
    const match = { contains: filters.search, mode: "insensitive" };
    const studentWhere = filters.search ? {
      ...enrolmentWhere, student: { ...enrolmentWhere.student, application: {
        ...enrolmentWhere.student.application, OR: [{ fullName: match }, { studentNumber: match }]
      } }
    } : enrolmentWhere;
    const [groups, registrationGroups, publishedCourses, publishedResultBatches, students, total] = await Promise.all([
      db.studentEnrolment.groupBy({ by: ["programmeId", "levelId", "status"], where: enrolmentWhere, _count: { _all: true } }),
      db.courseRegistration.groupBy({ by: ["status"], where: { enrolment: { ...enrolmentWhere, status: "CONFIRMED" } }, _count: { _all: true } }),
      db.academicCourse.count({ where: { ...courseWhere, published: true } }),
      db.courseResultBatch.count({ where: { status: "PUBLISHED", course: courseWhere } }),
      db.studentEnrolment.findMany({
        where: studentWhere, select: {
          ...academicIdentitySelect,
          courseRegistrations: { select: { semester: true, status: true }, orderBy: { semester: "asc" } }
        },
        orderBy: [{ student: { application: { fullName: "asc" } } }, { id: "asc" }], skip: (filters.page - 1) * 25, take: 25
      }),
      db.studentEnrolment.count({ where: studentWhere })
    ]);
    const cohorts = buildCohortRows(groups, options);
    const summary = {
      enrolments: cohorts.reduce((sum, item) => sum + item.enrolments, 0),
      confirmed: cohorts.reduce((sum, item) => sum + item.confirmed, 0),
      unconfirmed: cohorts.reduce((sum, item) => sum + item.unconfirmed, 0),
      registrations: registrationGroups.map((group) => ({ status: group.status, count: group._count._all })),
      publishedCourses, publishedResultBatches
    };
    // Intentionally no attendance, individual grades, fees, contacts, login IDs,
    // application documents or hostel allocations in this academic report.
    return { scope: options.scope, summary, cohorts, students, total, page: filters.page };
  }, reportTxOptions));
}));
export default router;
