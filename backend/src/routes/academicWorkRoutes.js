import { resolveDepartmentProgramme } from "../services/studentRecords.js";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { departmentCourseAccess, responsibilities } from "../services/academicResponsibilities.js";
import { canReviewAcademicCourse } from "../services/academicFlow.js";
import { eligibleDepartmentOfficer } from "../services/departmentStaff.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "STAFF"), (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const id = z.string().uuid();
const includes = { department: true, programme: true, session: true, level: true };
const denied = () => Object.assign(new Error("Only the department's appointed HOD or an administrator can manage these courses."), { statusCode: 403 });


async function authorizeAppointment(db, actor, responsibility, departmentId, candidateId) {
  if (actor.role === "ADMIN") return;
  if (responsibility !== "DEPARTMENT_EXAM_OFFICER" || !departmentId || !await departmentCourseAccess(db, actor, departmentId))
    throw Object.assign(new Error("Only administrators may appoint HODs and general exam officers. Department exam officers are managed by the current HOD of that department."), { statusCode: 403 });
  if (candidateId && !await eligibleDepartmentOfficer(db, candidateId, departmentId, actor.id))
    throw Object.assign(new Error("Select another active staff member already assigned to this department; one person may not hold overlapping result approval stages here."), { statusCode: 403 });
}

router.get("/workspace", asyncHandler(async (req, res) => {
  const admin = req.user.role === "ADMIN";
  const appointments = await prisma.academicAppointment.findMany({
    where: admin ? {} : { staffId: req.user.id, isActive: true },
    include: { staff: { select: { id: true, name: true, isActive: true } }, department: true }, orderBy: { createdAt: "desc" }, take: 1000
  });
  const globalOfficer = appointments.some((item) => item.isActive && item.responsibility === "GENERAL_EXAM_OFFICER");
  const departmentIds = appointments.filter((item) => item.isActive && item.departmentId).map((item) => item.departmentId);
  const [departments, programmes, sessions, levels, staff] = await Promise.all([
    prisma.academicDepartment.findMany({ where: admin || globalOfficer ? {} : { id: { in: departmentIds } }, orderBy: { name: "asc" } }),
    prisma.academicProgramme.findMany({ where: admin || globalOfficer ? {} : { departmentId: { in: departmentIds } }, orderBy: { name: "asc" } }),
    prisma.academicSession.findMany({ orderBy: { startsAt: "desc" } }),
    prisma.academicLevel.findMany({ orderBy: { name: "asc" } }),
    admin ? prisma.user.findMany({ where: { role: "STAFF", isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : []
  ]);
  ok(res, { appointments, departments, programmes, sessions, levels, staff });
}));

router.post("/appointments", asyncHandler(async (req, res) => {
  const data = z.object({ staffId: id, departmentId: id.nullable(), responsibility: z.enum(responsibilities) }).strict()
    .refine((entry) => entry.responsibility === "GENERAL_EXAM_OFFICER" ? entry.departmentId === null : Boolean(entry.departmentId), "Choose a department for department responsibilities.").parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.appointment_created", targetType: "academic_appointment" }, async (database) => {
    await authorizeAppointment(database, req.user, data.responsibility, data.departmentId, data.staffId);
    const staff = await database.user.findUnique({ where: { id: data.staffId } });
    if (!staff?.isActive || staff.role !== "STAFF") throw Object.assign(new Error("Select an active staff account."), { statusCode: 422 });
    if (data.departmentId && !(await database.academicDepartment.findUnique({ where: { id: data.departmentId } }))?.isActive) throw Object.assign(new Error("Select an active department."), { statusCode: 422 });
    const current = await database.academicAppointment.findFirst({ where: { departmentId: data.departmentId, responsibility: data.responsibility, isActive: true } });
    if (current) throw Object.assign(new Error("End the current appointment before assigning its replacement."), { statusCode: 409 });
    return database.academicAppointment.create({ data: { ...data, assignedBy: req.user.id } });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Responsibility assigned.");
}));

router.post("/appointments/:id/replace", asyncHandler(async (req, res) => {
  const oldId = id.parse(req.params.id);
  const { staffId } = z.object({ staffId: id }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.appointment_replaced", targetType: "academic_appointment" }, async (database) => {
    const old = await database.academicAppointment.findUnique({ where: { id: oldId }, include: { department: true } });
    if (!old?.isActive) throw Object.assign(new Error("This appointment is no longer current."), { statusCode: 409 });
    await authorizeAppointment(database, req.user, old.responsibility, old.departmentId, staffId);
    if (old.staffId === staffId) throw Object.assign(new Error("Choose a different staff account."), { statusCode: 422 });
    const next = await database.user.findUnique({ where: { id: staffId }, select: { id: true, name: true, role: true, isActive: true } });
    if (!next?.isActive || next.role !== "STAFF" || (old.departmentId && !old.department?.isActive)) throw Object.assign(new Error("Select active staff and department records."), { statusCode: 422 });
    await database.academicAppointment.update({ where: { id: oldId }, data: { isActive: false, endedAt: new Date() } });
    await database.auditLog.create({ data: { actorId: req.user.id, action: "academic.appointment_ended", targetType: "academic_appointment", targetId: oldId } });
    const replacement = await database.academicAppointment.create({ data: { staffId, responsibility: old.responsibility, departmentId: old.departmentId, assignedBy: req.user.id } });
    if (old.responsibility === "HOD") {
      // The old public biography belongs to the old person. Keep it archived, and prepare a blank private replacement.
      await database.leadershipProfile.updateMany({ where: { appointmentId: oldId }, data: { isPublished: false } });
      await database.leadershipProfile.create({ data: { group: "Departmental HODs", name: next.name, role: `HOD, ${old.department.name}`, summary: "", appointmentId: replacement.id, isPublished: false } });
    }
    return replacement;
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Responsibility transferred. Previous records are retained.");
}));

router.delete("/appointments/:id", asyncHandler(async (req, res) => {
  const appointmentId = id.parse(req.params.id);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.appointment_ended", targetType: "academic_appointment", targetId: appointmentId },
    async (database) => {
      const old = await database.academicAppointment.findUnique({ where: { id: appointmentId } });
      if (!old?.isActive) throw Object.assign(new Error("This appointment is no longer current."), { statusCode: 409 });
      await authorizeAppointment(database, req.user, old.responsibility, old.departmentId);
      return database.academicAppointment.update({ where: { id: appointmentId }, data: { isActive: false, endedAt: new Date() } });
    }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Appointment ended. Historical actions are retained.");
}));

router.get("/courses", asyncHandler(async (req, res) => {
  const filter = z.object({ departmentId: id, sessionId: id, levelId: id }).parse(req.query);
  if (!await canReviewAcademicCourse(prisma, req.user, filter)) throw denied();
  ok(res, await prisma.academicCourse.findMany({ where: filter, include: includes, orderBy: [{ semester: "asc" }, { code: "asc" }], take: 500 }));
}));

router.post("/courses", asyncHandler(async (req, res) => {
  const data = z.object({
    departmentId: id, programmeId: id.optional(), sessionId: id, levelId: id, semester: z.number().int().min(1).max(2),
    code: z.string().trim().min(2).max(30).transform((value) => value.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9 -]+$/)),
    title: z.string().trim().min(2).max(200), creditUnits: z.number().int().min(1).max(30), category: z.enum(["CORE", "ELECTIVE"])
  }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "academic.course_created", targetType: "academic_course" }, async (database) => {
    if (!await departmentCourseAccess(database, req.user, data.departmentId)) throw denied();
    const [programme, session, level] = await Promise.all([
      resolveDepartmentProgramme(database,data.departmentId,data.programmeId,req.user.id),
      database.academicSession.findUnique({ where: { id: data.sessionId } }),
      database.academicLevel.findUnique({ where: { id: data.levelId } })
    ]);
    if (!programme?.isActive || !programme.department.isActive || programme.departmentId !== data.departmentId || !session?.isActive || !level?.isActive) throw Object.assign(new Error("Choose active academic records in this department."), { statusCode: 422 });
    if(data.semester>session.semesterCount)throw Object.assign(new Error("That semester is not available in this session."),{statusCode:422});
    return database.academicCourse.create({ data: { ...data, programmeId:programme.id, createdBy: req.user.id } });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Draft course created.");
}));

router.patch("/courses/:id", asyncHandler(async (req, res) => {
  const courseId = id.parse(req.params.id);
  const data = z.object({ published: z.boolean() }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: data.published ? "academic.course_published" : "academic.course_unpublished", targetType: "academic_course", targetId: courseId }, async (database) => {
    const course = await database.academicCourse.findUnique({ where: { id: courseId }, include: includes });
    if (!course) throw Object.assign(new Error("Course not found."), { statusCode: 404 });
    if (!await departmentCourseAccess(database, req.user, course.departmentId)) throw denied();
    if (data.published && (!course.department.isActive || !course.programme.isActive || !course.session.isActive || !course.level.isActive)) throw Object.assign(new Error("The academic records must be active before publishing."), { statusCode: 409 });
    return database.academicCourse.update({ where: { id: courseId }, data });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result);
}));
export default router;
