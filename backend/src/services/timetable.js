import { fail } from "./academicFlow.js";
import { courseIsActive } from "./teachingAttendance.js";

// All dates stored as UTC instants, but academic sessions use Nigerian calendar days.
const startOfLagosDay = (date) => new Date(new Date(date).toISOString().slice(0, 10) + "T00:00:00+01:00");
const dayMs = 86400000;
export const timetableCourseInclude = { department: true, programme: true, session: true, level: true };
export const activeCourseWhere = { published: true, department: { isActive: true }, programme: { isActive: true }, session: { isActive: true }, level: { isActive: true } };

export function venueDetails(input) {
  const venue = input.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (!venue || venue.length > 120 || /[\p{Cc}\p{Cf}]/u.test(venue)) throw fail("Enter a venue of 1–120 characters.", 422);
  return { venue, venueKey: venue.toLowerCase() };
}

export function meetingInterval(course, startsAtInput, endsAtInput, now = new Date()) {
  const startsAt = new Date(startsAtInput), endsAt = new Date(endsAtInput);
  if (!Number.isFinite(+startsAt) || !Number.isFinite(+endsAt) || !(startsAt < endsAt)) throw fail("Class end must be after its start.", 422);
  if (startsAt <= now) throw fail("Schedule classes for a future time.", 422);
  const sessionStart = startOfLagosDay(course.session.startsAt);
  const sessionEndExclusive = new Date(+startOfLagosDay(course.session.endsAt) + dayMs);
  if (startsAt < sessionStart || endsAt > sessionEndExclusive) throw fail("Class must be within the academic session dates.", 422);
  return { startsAt, endsAt };
}

export function readInterval(fromInput, toInput) {
  const from = new Date(fromInput), to = new Date(toInput);
  if (!Number.isFinite(+from) || !Number.isFinite(+to) || !(from < to) || (to - from) > 366 * dayMs)
    throw fail("Select a date range of up to 366 days.", 422);
  return { startsAt: { lt: to }, endsAt: { gt: from } };
}

export function conflictWhere(assignment, startsAt, endsAt, venueKey, excludedId) {
  const { courseId, staffId, course } = assignment;
  return {
    cancelledAt: null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
    ...(excludedId ? { id: { not: excludedId } } : {}),
    OR: [
      { assignment: { courseId } },
      { assignment: { staffId } },
      { venueKey },
      { assignment: { course: { programmeId: course.programmeId, sessionId: course.sessionId, levelId: course.levelId, semester: course.semester } } }
    ]
  };
}

export function assignmentAvailable(assignment) {
  return Boolean(assignment?.isActive && assignment.staff?.isActive && assignment.staff.role === "STAFF" && courseIsActive(assignment.course) && assignment.course.programme.departmentId === assignment.course.departmentId);
}

export function registrationMatchesCourse(item) {
  const { course, registration: { semester, enrolment } } = item;
  return semester === course.semester && enrolment.programmeId === course.programmeId &&
    enrolment.sessionId === course.sessionId && enrolment.levelId === course.levelId &&
    course.departmentId === enrolment.programme.departmentId;
}

// Students obtain no timetable through a supplied student id, enrollment id or department filter.
export async function studentTimetableCourseIds(db, userId) {
  const items = await db.courseRegistrationItem.findMany({
    where: {
      course: activeCourseWhere,
      registration: { status: "APPROVED", enrolment: {
        status: "CONFIRMED", student: { userId, user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } }
      } }
    },
    select: {
      courseId: true, course: { select: { programmeId: true, departmentId: true, sessionId: true, levelId: true, semester: true } },
      registration: { select: { semester: true, enrolment: { select: { programmeId: true, sessionId: true, levelId: true, programme: { select: { departmentId: true } } } } } }
    }
  });
  return [...new Set(items.filter(registrationMatchesCourse).map(({ courseId }) => courseId))];
}

export async function managedTimetableDepartments(db, user) {
  if (user.role !== "STAFF") return [];
  return (await db.academicAppointment.findMany({
    where: { staffId: user.id, isActive: true, responsibility: "HOD", staff: { role: "STAFF", isActive: true }, department: { isActive: true } },
    select: { departmentId: true }
  })).map(({ departmentId }) => departmentId);
}
