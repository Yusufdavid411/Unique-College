import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid, checkVersion } from "../services/academicFlow.js";
import { activeMemberDepartmentIds } from "../services/departmentStaff.js";
import { canManageTeaching } from "../services/teachingAttendance.js";
import { timetableCourseInclude, activeCourseWhere, venueDetails, meetingInterval, readInterval, conflictWhere, assignmentAvailable, studentTimetableCourseIds, managedTimetableDepartments } from "../services/timetable.js";

const router = Router();
router.use(requireAuth, (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const txOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 };
const roles = requireRole("ADMIN", "STAFF", "STUDENT"), managerRoles = requireRole("ADMIN", "STAFF");
const dateTime = z.string().datetime({ offset: true });
const interval = z.object({ from: dateTime, to: dateTime, departmentId: uuid.optional() }).strict();
const meetingData = z.object({ assignmentId: uuid, startsAt: dateTime, endsAt: dateTime, venue: z.string().min(1).max(120) }).strict();
const updateData = meetingData.extend({ version: dateTime }).strict();
const cancellation = z.object({ reason: z.string().trim().min(3).max(250), version: dateTime }).strict();
const assignmentInclude = { staff: { select: { id: true, name: true, role: true, isActive: true } }, course: { include: timetableCourseInclude } };
const meetingInclude = { assignment: { include: assignmentInclude } };

function publicCourse(course) {
  return { id: course.id, code: course.code, title: course.title, programme: course.programme.name, session: course.session.name, level: course.level.name, semester: course.semester };
}
function meetingView(meeting, canManage) {
  const a = meeting.assignment;
  return {
    id: meeting.id, startsAt: meeting.startsAt, endsAt: meeting.endsAt, venue: meeting.venue, course: publicCourse(a.course),
    lecturer: a.staff.name, status: meeting.cancelledAt ? "CANCELLED" : assignmentAvailable(a) ? "SCHEDULED" : "UNAVAILABLE",
    ...(canManage ? { assignmentId: meeting.assignmentId, version: meeting.updatedAt, canManage: true, cancellationReason: meeting.cancelReason } : {})
  };
}
async function writableAssignment(db, user, id) {
  const row = await db.teachingAssignment.findUnique({ where: { id }, include: assignmentInclude });
  if (!row || !await canManageTeaching(db, user, row.course)) throw fail("Teaching assignment not found or outside your department.", 404);
  if (!assignmentAvailable(row)) throw fail("Choose an active teaching assignment for a published, active course.", 422);
  return row;
}
async function writeMeetingData(db, user, input, current) {
  const assignment = await writableAssignment(db, user, input.assignmentId);
  if (current && current.assignment.courseId !== assignment.courseId) throw fail("Choose another lecturer for the same course, or create a new meeting.", 422);
  const { startsAt, endsAt } = meetingInterval(assignment.course, input.startsAt, input.endsAt);
  const { venue, venueKey } = venueDetails(input.venue);
  // Serializable transaction ensures a concurrent conflicting insert is rejected too.
  if (await db.timetableMeeting.findFirst({ where: conflictWhere(assignment, startsAt, endsAt, venueKey, current?.id), select: { id: true } }))
    throw fail("This time overlaps another class for the course, programme cohort, lecturer or venue. Choose another time or venue.");
  return { assignmentId: assignment.id, startsAt, endsAt, venue, venueKey, updatedBy: user.id };
}
async function editableMeeting(db, user, id, version) {
  const row = await db.timetableMeeting.findUnique({ where: { id }, include: meetingInclude });
  if (!row || !await canManageTeaching(db, user, row.assignment.course)) throw fail("Meeting not found or outside your department.", 404);
  checkVersion(row, version);
  if (row.cancelledAt || row.startsAt <= new Date()) throw fail("Past or cancelled meetings cannot be changed.");
  return row;
}

router.get("/workspace", roles, asyncHandler(async (req, res) => {
  const { from, to, departmentId } = interval.parse(req.query);
  const range = readInterval(from, to);
  const user = req.user, admin = user.role === "ADMIN";
  const departments = await managedTimetableDepartments(prisma, user);
  const manager = admin || departments.length > 0;
  const memberDepartments = await activeMemberDepartmentIds(prisma, user);
  const readableDepartments = [...new Set([...departments, ...memberDepartments])];
  const scope = admin ? {} : user.role === "STUDENT"
    ? { assignment: { courseId: { in: await studentTimetableCourseIds(prisma, user.id) } } }
    : { OR: [{ assignment: { course: { departmentId: { in: readableDepartments } } } }, { assignment: { staffId: user.id, isActive: true } }] };
  const records = await prisma.timetableMeeting.findMany({
    where: { ...range, ...scope, ...(departmentId ? { AND: [{ assignment: { course: { departmentId } } }] } : {}) }, include: meetingInclude, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 1501
  });
  const options = !manager ? [] : await prisma.teachingAssignment.findMany({
    where: { isActive: true, staff: { role: "STAFF", isActive: true }, course: { ...activeCourseWhere, ...(admin ? {} : { departmentId: { in: departments } }) } },
    include: assignmentInclude, orderBy: [{ course: { code: "asc" } }, { staff: { name: "asc" } }], take: 2001
  });
  ok(res, {
    meetings: records.slice(0, 1500).map((r) => meetingView(r, admin || departments.includes(r.assignment.course.departmentId))),
    assignments: options.slice(0, 2000).map((a) => ({ id: a.id, lecturer: a.staff.name, course: publicCourse(a.course) })),
    canManage: manager, truncated: records.length > 1500, assignmentsTruncated: options.length > 2000
  });
}));

router.post("/meetings", managerRoles, asyncHandler(async (req, res) => {
  const input = meetingData.parse(req.body);
  const created = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.created", targetType: "timetable_meeting" }, async (db) => {
    const data = await writeMeetingData(db, req.user, input);
    return db.timetableMeeting.create({ data: { ...data, createdBy: req.user.id }, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(created, true), "Class scheduled.");
}));

router.put("/meetings/:id", managerRoles, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), input = updateData.parse(req.body);
  const changed = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.rescheduled", targetType: "timetable_meeting", targetId: id }, async (db) => {
    const current = await editableMeeting(db, req.user, id, input.version);
    const data = await writeMeetingData(db, req.user, input, current);
    return db.timetableMeeting.update({ where: { id }, data, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(changed, true), "Class rescheduled.");
}));

router.post("/meetings/:id/cancel", managerRoles, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), { reason, version } = cancellation.parse(req.body);
  const changed = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.cancelled", targetType: "timetable_meeting", targetId: id }, async (db) => {
    await editableMeeting(db, req.user, id, version);
    return db.timetableMeeting.update({ where: { id }, data: { cancelledAt: new Date(), cancelledBy: req.user.id, cancelReason: reason, updatedBy: req.user.id }, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(changed, true), "Class cancelled.");
}));

export default router;
