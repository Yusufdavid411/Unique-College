import test from "node:test";
import assert from "node:assert/strict";
import { courseIsActive, canManageTeaching, canReadTeaching, approvedRosterWhere, validateAttendance, validateHeldAt } from "../src/services/teachingAttendance.js";

const course = { id: "course-A", departmentId: "dept-A", programmeId: "programme-A", sessionId: "session-A", levelId: "level-A", semester: 1, published: true, department: { isActive: true }, programme: { isActive: true }, session: { isActive: true, startsAt: new Date("2026-01-01"), endsAt: new Date("2026-12-31") }, level: { isActive: true } };
const db = {
  academicAppointment: { findFirst: async ({ where }) => where.staffId === "hod" && where.departmentId === "dept-A" && where.responsibility === "HOD" && where.isActive ? { id: "appointment" } : null },
  teachingAssignment: { findFirst: async ({ where }) => where.staffId === "lecturer" && where.courseId === "course-A" && where.isActive && where.staff.isActive && where.staff.role === "STAFF" ? { id: "assignment" } : null }
};
const staff = (id) => ({ role: "STAFF", id });
test("only admin and scoped HOD manage teaching; assigned lecturer reads own course", async () => {
  assert.equal(await canManageTeaching(db, { role: "ADMIN" }, course), true);
  assert.equal(await canManageTeaching(db, staff("hod"), course), true);
  assert.equal(await canManageTeaching(db, staff("lecturer"), course), false);
  assert.equal(await canReadTeaching(db, staff("lecturer"), course), true);
  assert.equal(await canReadTeaching(db, staff("lecturer"), { ...course, id: "course-B" }), false);
  assert.equal(await canReadTeaching(db, staff("stranger"), course), false);
  assert.equal(await canReadTeaching(db, { role: "STUDENT", id: "lecturer" }, course), false);
  assert.equal(await canReadTeaching(db, { role: "ADMIN" }, null), false);
});
test("inactive or unpublished courses cannot record new attendance", () => {
  assert.equal(courseIsActive(course), true);
  assert.equal(courseIsActive({ ...course, published: false }), false);
  for (const key of ["department", "programme", "session", "level"]) assert.equal(courseIsActive({ ...course, [key]: { isActive: false } }), false);
});
test("approved roster scopes records to course and confirmed admitted active student", () => {
  const where = approvedRosterWhere(course);
  assert.equal(where.courseId, course.id);
  assert.equal(where.registration.status, "APPROVED");
  assert.equal(where.registration.semester, course.semester);
  assert.equal(where.registration.enrolment.status, "CONFIRMED");
  assert.equal(where.registration.enrolment.programmeId, course.programmeId);
  assert.equal(where.registration.enrolment.sessionId, course.sessionId);
  assert.equal(where.registration.enrolment.levelId, course.levelId);
  assert.deepEqual(where.registration.enrolment.student, { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } });
});
test("attendance requires every current roster member, without duplicates or outsiders", () => {
  const roster = [{ id: "A" }, { id: "B" }];
  const mark = (registrationItemId, status = "PRESENT") => ({ registrationItemId, status });
  assert.doesNotThrow(() => validateAttendance(roster, [mark("A"), mark("B", "ABSENT")]));
  for (const values of [[mark("A")], [mark("A"), mark("A")], [mark("A"), mark("C")], [mark("A"), mark("B", "UNKNOWN")], [mark("A"), mark("B"), mark("C")]]) {
    assert.throws(() => validateAttendance(roster, values), { statusCode: 422 });
  }
  assert.throws(() => validateAttendance([], []), { statusCode: 422 });
});
test("class time must be past and within academic session", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  assert.equal(validateHeldAt(course, "2026-12-23T10:00:00Z", now).toISOString(), "2026-12-23T10:00:00.000Z");
  for (const invalid of ["invalid", "2025-12-31T12:00:00Z", "2026-12-25T12:00:00Z", "2027-01-01T12:00:00Z"]) {
    assert.throws(() => validateHeldAt(course, invalid, now), { statusCode: 422 });
  }
});
