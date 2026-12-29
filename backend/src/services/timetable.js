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

// Recurring rules use Lagos civil dates and minutes, not elapsed UTC weekdays.
export function weeklyOccurrences(course, rule, now = new Date()) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const parseDate = (s) => {
    if (!day.test(s)) throw fail("Enter valid first and last dates.", 422);
    const date = new Date(s + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== s) throw fail("Enter valid calendar dates.", 422);
    return date;
  };
  const first = parseDate(rule.firstDate), last = parseDate(rule.lastDate);
  if (+last < +first || +last - +first >= 366 * dayMs || !time.test(rule.startTime) || !time.test(rule.endTime) || rule.startTime >= rule.endTime)
    throw fail("Choose a date range up to 366 days and an end time after the start.", 422);
  const sessionFirst = course.session.startsAt.toISOString().slice(0,10), sessionLast = course.session.endsAt.toISOString().slice(0,10);
  if (rule.firstDate < sessionFirst || rule.lastDate > sessionLast) throw fail("The recurring date range must be within the academic session.", 422);
  const occurrences = [];
  for (let cursor = +first; cursor <= +last; cursor += dayMs) {
    const date = new Date(cursor);
    if ((date.getUTCDay() || 7) !== rule.weekday) continue;
    const civil = date.toISOString().slice(0,10);
    occurrences.push(meetingInterval(course, civil + "T" + rule.startTime + ":00+01:00", civil + "T" + rule.endTime + ":00+01:00", now));
  }
  if (!occurrences.length) throw fail("The date range must include the selected weekday.", 422);
  return occurrences;
}

export function recurringConflict(left, right) {
  if (!(left.startsAt < right.endsAt && right.startsAt < left.endsAt)) return false;
  const a = left.assignment, b = right.assignment, ca = a.course, cb = b.course;
  return a.courseId === b.courseId || a.staffId === b.staffId || left.venueKey === right.venueKey ||
    (ca.programmeId === cb.programmeId && ca.sessionId === cb.sessionId && ca.levelId === cb.levelId && ca.semester === cb.semester);
}
