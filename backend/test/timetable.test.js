import test from "node:test";
import assert from "node:assert/strict";
import { venueDetails, meetingInterval, readInterval, conflictWhere, assignmentAvailable, registrationMatchesCourse, studentTimetableCourseIds } from "../src/services/timetable.js";

const course = {
  id: "c", departmentId: "dept", programmeId: "prog", sessionId: "sess", levelId: "level", semester: 2,
  published: true, department: { isActive: true }, programme: { isActive: true, departmentId: "dept" },
  session: { isActive: true, startsAt: new Date("2030-02-01"), endsAt: new Date("2030-03-01") }, level: { isActive: true }
};
const assignment = { id: "a", courseId: "c", staffId: "lecturer", isActive: true, course, staff: { role: "STAFF", isActive: true } };
test("timetable venue normalisation prevents whitespace/case-only room conflicts", () => {
  assert.deepEqual(venueDetails("  ROOM   １２  "), { venue: "ROOM 12", venueKey: "room 12" });
  assert.equal(venueDetails("room 12").venueKey, "room 12");
  for (const value of [" ", "x".repeat(121), "x\u200By"]) assert.throws(() => venueDetails(value), { statusCode: 422 });
});
test("class time is future and within Nigeria academic session start/end calendar days", () => {
  const now = new Date("2030-01-01");
  const valid = meetingInterval(course, "2030-03-01T23:00:00+01:00", "2030-03-02T00:00:00+01:00", now);
  assert.equal(valid.endsAt.toISOString(), "2030-03-01T23:00:00.000Z");
  for (const [start, end] of [
    ["2030-01-31T22:59:00Z", "2030-02-01T00:01:00Z"],
    ["2030-02-01T10:00Z", "2030-02-01T09:00Z"],
    ["2030-03-01T21:00Z", "2030-03-01T23:01Z"],
    ["garbage", "2030-03-01T21:00Z"]
  ]) assert.throws(() => meetingInterval(course, start, end, now), { statusCode: 422 });
  assert.throws(() => meetingInterval(course, "2030-02-01T09:00Z", "2030-02-01T10:00Z", new Date("2030-02-02")), { statusCode: 422 });
});
test("collision predicate is half-open interval and applies to each school resource", () => {
  const start = new Date("2030-02-01T09:00Z"), end = new Date("2030-02-01T10:00Z");
  const where = conflictWhere(assignment, start, end, "room 12", "current");
  assert.deepEqual(where, { cancelledAt: null, startsAt: { lt: end }, endsAt: { gt: start }, id: { not: "current" },
    OR: [{ assignment: { courseId: "c" } }, { assignment: { staffId: "lecturer" } }, { venueKey: "room 12" },
      { assignment: { course: { programmeId: "prog", sessionId: "sess", levelId: "level", semester: 2 } } }] });
  assert.deepEqual(readInterval(start, end), { startsAt: { lt: end }, endsAt: { gt: start } });
  assert.throws(() => readInterval(end, start), { statusCode: 422 });
  assert.throws(() => readInterval("2030-01-01", "2032-01-01"), { statusCode: 422 });
});
test("availability requires active lecturer and consistent published course scope", () => {
  assert.equal(assignmentAvailable(assignment), true);
  assert.equal(assignmentAvailable({ ...assignment, isActive: false }), false);
  assert.equal(assignmentAvailable({ ...assignment, staff: { role: "STUDENT", isActive: true } }), false);
  assert.equal(assignmentAvailable({ ...assignment, course: { ...course, published: false } }), false);
  assert.equal(assignmentAvailable({ ...assignment, course: { ...course, departmentId: "different" } }), false);
});
test("student course lookup scopes to actual authenticated student and excludes inconsistent registrations", async () => {
  const item = { courseId: course.id, course, registration: { semester: 2, enrolment: { programmeId: "prog", sessionId: "sess", levelId: "level", programme: { departmentId: "dept" } } } };
  assert.equal(registrationMatchesCourse(item), true);
  for (const key of ["programmeId", "sessionId", "levelId"])
    assert.equal(registrationMatchesCourse({ ...item, registration: { ...item.registration, enrolment: { ...item.registration.enrolment, [key]: "different" } } }), false);
  const badSemester = { ...item, registration: { ...item.registration, semester: 1 } };
  const db = { courseRegistrationItem: { findMany: async (query) => {
    assert.equal(query.where.course.published, true);
    assert.equal(query.where.registration.status, "APPROVED");
    assert.equal(query.where.registration.enrolment.status, "CONFIRMED");
    assert.equal(query.where.registration.enrolment.student.userId, "student-id");
    assert.equal(query.where.registration.enrolment.student.application.status, "ADMITTED");
    return [item, item, badSemester];
  } } };
  assert.deepEqual(await studentTimetableCourseIds(db, "student-id"), ["c"]);
});
