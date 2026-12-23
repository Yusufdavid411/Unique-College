import { departmentCourseAccess } from "./academicResponsibilities.js";
import { fail } from "./academicFlow.js";

export const attendanceStatuses = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];

export const courseIsActive = (course) => Boolean(course?.published && course.department.isActive && course.programme.isActive && course.session.isActive && course.level.isActive);

export async function canManageTeaching(database, user, course) {
  return Boolean(course && await departmentCourseAccess(database, user, course.departmentId));
}

export async function canReadTeaching(database, user, course) {
  if (!course) return false;
  if (await canManageTeaching(database, user, course)) return true;
  if (user.role !== "STAFF") return false;
  return Boolean(await database.teachingAssignment.findFirst({
    where: { courseId: course.id, staffId: user.id, isActive: true, staff: { isActive: true, role: "STAFF" } }
  }));
}

export function approvedRosterWhere(course) {
  return {
    courseId: course.id,
    registration: { status: "APPROVED", semester: course.semester, enrolment: {
      status: "CONFIRMED", programmeId: course.programmeId, sessionId: course.sessionId, levelId: course.levelId,
      student: { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } }
    } }
  };
}

export function validateAttendance(roster, marks) {
  const ids = new Set(roster.map(({ id }) => id));
  const submitted = new Set(marks.map(({ registrationItemId }) => registrationItemId));
  if (!ids.size || submitted.size !== marks.length || submitted.size !== ids.size ||
      marks.some(({ registrationItemId, status }) => !ids.has(registrationItemId) || !attendanceStatuses.includes(status))) {
    throw fail("Mark every current approved student exactly once. Refresh the roster if it changed.", 422);
  }
}

export function validateHeldAt(course, heldAt, now = new Date()) {
  const date = new Date(heldAt);
  // Sessions are dates; allow the complete final calendar day.
  const end = new Date(course.session.endsAt);
  end.setUTCHours(23, 59, 59, 999);
  if (!Number.isFinite(date.getTime()) || date > now || date < new Date(course.session.startsAt) || date > end) {
    throw fail("Choose a past class time within this academic session.", 422);
  }
  return date;
}
