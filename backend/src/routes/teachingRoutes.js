import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid } from "../services/academicFlow.js";
import { departmentStaffAccess, departmentTeam } from "../services/departmentStaff.js";
import { attendanceStatuses, courseIsActive, canManageTeaching, canReadTeaching, approvedRosterWhere, validateAttendance, validateHeldAt } from "../services/teachingAttendance.js";

const router = Router();
router.use(requireAuth, (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const staff = requireRole("ADMIN", "STAFF");
const txOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 };
const includes = { department: true, programme: true, session: true, level: true };
const staffSelect = { id: true, name: true, isActive: true };
const studentSelect = { id: true, registration: { select: { enrolment: { select: { student: { select: { user: { select: { name: true } }, application: { select: { studentNumber: true } } } } } } } } };
function rosterEntry(item) {
  const { student } = item.registration.enrolment;
  return { id: item.id, name: student.user.name, studentNumber: student.application.studentNumber };
}
async function courseFor(database, user, courseId, manage = false) {
  const course = await database.academicCourse.findUnique({ where: { id: courseId }, include: includes });
  if (!course || !await (manage ? canManageTeaching : canReadTeaching)(database, user, course)) throw fail("Course not found or not assigned to you.", 404);
  return course;
}
router.get("/workspace", staff, asyncHandler(async (req, res) => {
  const admin = req.user.role === "ADMIN";
  const managed = admin ? [] : (await prisma.academicAppointment.findMany({
    where: { staffId: req.user.id, isActive: true, responsibility: "HOD", department: { isActive: true } },
    select: { departmentId: true }
  })).map((item) => item.departmentId);
  const courses = await prisma.academicCourse.findMany({
    where: admin ? {} : { OR: [{ departmentId: { in: managed } }, { teachingAssignments: { some: { staffId: req.user.id, isActive: true } } }] },
    include: { ...includes, teachingAssignments: { where: { isActive: true }, include: { staff: { select: staffSelect } } } },
    orderBy: [{ session: { startsAt: "desc" } }, { code: "asc" }], take: 500
  });
  const staffList = admin ? await prisma.user.findMany({ where: { role: "STAFF", isActive: true }, select: staffSelect, orderBy: { name: "asc" }, take: 1000 }) : [];
  if (!admin) {
    const scopedStaff = new Map();
    for (const departmentId of managed) {
      for (const member of await departmentTeam(prisma, departmentId)) {
        const record = scopedStaff.get(member.id) || { id: member.id, name: member.name, isActive: true, departmentIds: [] };
        record.departmentIds.push(departmentId);
        scopedStaff.set(member.id, record);
      }
    }
    staffList.push(...[...scopedStaff.values()].sort((a,b) => a.name.localeCompare(b.name)));
  }
  ok(res, { courses: courses.map((course) => {
    const canManage = admin || managed.includes(course.departmentId);
    return { ...course, canManage, canRecord: courseIsActive(course),
      teachingAssignments: canManage ? course.teachingAssignments : course.teachingAssignments.filter((a) => a.staffId === req.user.id) };
  }), staff: staffList });
}));
router.post("/courses/:id/assignments", staff, asyncHandler(async (req, res) => {
  const courseId = uuid.parse(req.params.id);
  const { staffId } = z.object({ staffId: uuid }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "teaching.assigned", targetType: "teaching_assignment" }, async (db) => {
    const course = await courseFor(db, req.user, courseId, true);
    if (!courseIsActive(course)) throw fail("Publish the course and activate its academic records first.", 422);
    const lecturer = await db.user.findUnique({ where: { id: staffId }, select: { id: true, role: true, isActive: true } });
    if (!lecturer?.isActive || lecturer.role !== "STAFF") throw fail("Select an active staff account.", 422);
    if (req.user.role !== "ADMIN" && !(await departmentStaffAccess(db, lecturer)).some(d => d.id === course.departmentId)) {
      throw fail("The selected staff account is not assigned to this department. Ask the administrator to assign it first.", 403);
    }
    const existing = await db.teachingAssignment.findUnique({ where: { courseId_staffId: { courseId, staffId } } });
    if (existing?.isActive) throw fail("This lecturer is already assigned.");
    return existing ? db.teachingAssignment.update({ where: { id: existing.id }, data: { isActive: true, endedAt: null, assignedBy: req.user.id, assignedAt: new Date() } })
      : db.teachingAssignment.create({ data: { courseId, staffId, assignedBy: req.user.id } });
  }, txOptions), "Lecturer assigned.");
}));
router.delete("/courses/:id/assignments/:assignmentId", staff, asyncHandler(async (req, res) => {
  const courseId = uuid.parse(req.params.id), assignmentId = uuid.parse(req.params.assignmentId);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "teaching.revoked", targetType: "teaching_assignment", targetId: assignmentId }, async (db) => {
    await courseFor(db, req.user, courseId, true);
    const assignment = await db.teachingAssignment.findFirst({ where: { id: assignmentId, courseId, isActive: true } });
    if (!assignment) throw fail("Active teaching assignment not found.", 404);
    const endedAt = new Date();
    // Cancel future meetings atomically so reassignment cannot revive stale class slots.
    const meetings = await db.timetableMeeting.findMany({ where: { assignmentId: assignment.id, startsAt: { gt: endedAt }, cancelledAt: null }, select: { id: true } });
    if (meetings.length) {
      await db.timetableMeeting.updateMany({ where: { id: { in: meetings.map(({ id }) => id) } }, data: { cancelledAt: endedAt, cancelledBy: req.user.id, cancelReason: "Teaching assignment ended.", updatedBy: req.user.id } });
      await db.auditLog.createMany({ data: meetings.map(({ id }) => ({ actorId: req.user.id, action: "timetable.cancelled_assignment_ended", targetType: "timetable_meeting", targetId: id })) });
    }
    return db.teachingAssignment.update({ where: { id: assignment.id }, data: { isActive: false, endedAt } });
  }, txOptions), "Assignment ended; attendance history is retained and future scheduled classes are cancelled.");
}));
router.get("/courses/:id/register", staff, asyncHandler(async (req, res) => {
  const course = await courseFor(prisma, req.user, uuid.parse(req.params.id));
  const [roster, sessions] = await Promise.all([
    prisma.courseRegistrationItem.findMany({ where: approvedRosterWhere(course), select: studentSelect }),
    prisma.attendanceSession.findMany({ where: { courseId: course.id }, select: { id: true, heldAt: true, topic: true, marks: { select: { status: true, registrationItemId: true } } }, orderBy: { heldAt: "desc" }, take: 100 })
  ]);
  const students = roster.map(rosterEntry).sort((a,b) => a.name.localeCompare(b.name));
  ok(res, { students, sessions, canRecord: courseIsActive(course) });
}));
router.post("/courses/:id/register", staff, asyncHandler(async (req, res) => {
  const courseId = uuid.parse(req.params.id);
  const input = z.object({ heldAt: z.string().datetime(), topic: z.string().trim().min(2).max(200), marks: z.array(z.object({ registrationItemId: uuid, status: z.enum(attendanceStatuses) }).strict()).min(1).max(2000) }).strict().parse(req.body);
  ok(res, await auditedMutation(prisma, { actorId: req.user.id, action: "attendance.recorded", targetType: "attendance_session" }, async (db) => {
    const course = await courseFor(db, req.user, courseId);
    if (!courseIsActive(course)) throw fail("Only an active published course can record attendance.", 422);
    const heldAt = validateHeldAt(course, input.heldAt);
    const roster = await db.courseRegistrationItem.findMany({ where: approvedRosterWhere(course), select: { id: true } });
    validateAttendance(roster, input.marks);
    if (await db.attendanceSession.findUnique({ where: { courseId_heldAt: { courseId, heldAt } } })) throw fail("Attendance has already been recorded at this class time.");
    return db.attendanceSession.create({ data: { courseId, heldAt, topic: input.topic, recordedBy: req.user.id, marks: { create: input.marks } } });
  }, txOptions), "Attendance recorded.");
}));
router.get("/student/attendance", requireRole("STUDENT"), asyncHandler(async (req, res) => {
  const records = await prisma.attendanceMark.findMany({
    where: { registrationItem: { registration: { status: "APPROVED", enrolment: { status: "CONFIRMED", student: { userId: req.user.id, application: { status: "ADMITTED" } } } } } },
    select: { id: true, status: true, session: { select: { heldAt: true, topic: true } }, registrationItem: { select: { code: true, title: true, registration: { select: { semester: true, enrolment: { select: { session: { select: { name: true } } } } } } } } },
    orderBy: { session: { heldAt: "desc" } }, take: 1000
  });
  ok(res, records);
}));
export default router;
