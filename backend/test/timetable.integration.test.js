import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("timetable maps each actor to its own academic scope; collisions, stale writes and revocation are atomic", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = crypto.randomUUID();
  const users = [], departments = [], programmes = [], courseIds = [], apps = [], profiles = [], enrolments = [];
  let session, level;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const call = (path, user, method = "GET", data) => fetch(base + path, { method, headers: { ...(user ? { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } : {}), "Content-Type": "application/json" }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const success = async (response) => { const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data.data; };
  async function makeUser(role, name) {
    const user = await prisma.user.create({ data: { role, name, email: marker + "-" + name + "@example.invalid", passwordHash: "not-used" } });
    users.push(user.id); return user;
  }
  async function makeDepartment(name) {
    const d = await prisma.academicDepartment.create({ data: { code: marker + name, name } }); departments.push(d.id); return d;
  }
  async function makeProgramme(department, name) {
    const p = await prisma.academicProgramme.create({ data: { code: marker + name, name, departmentId: department.id } }); programmes.push(p.id); return p;
  }
  async function makeCourse(programme, code, admin) {
    const c = await prisma.academicCourse.create({ data: { departmentId: programme.departmentId, programmeId: programme.id, sessionId: session.id, levelId: level.id, semester: 1, code, title: code, creditUnits: 2, category: "CORE", published: true, createdBy: admin.id } }); courseIds.push(c.id); return c;
  }
  async function makeRegistration(user, programme, course, status, admin) {
    const application = await prisma.application.create({ data: { applicantId: user.id, fullName: user.name, email: user.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: marker + user.name } }); apps.push(application.id);
    const profile = await prisma.studentProfile.create({ data: { userId: user.id, applicationId: application.id } }); profiles.push(profile.id);
    const enrolment = await prisma.studentEnrolment.create({ data: { studentId: profile.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, status: "CONFIRMED", assignedBy: admin.id } }); enrolments.push(enrolment.id);
    await prisma.courseRegistration.create({ data: { semester: 1, enrolmentId: enrolment.id, status, items: { create: { courseId: course.id, code: course.code, title: course.title, creditUnits: course.creditUnits } } } });
  }
  try {
    const admin = await makeUser("ADMIN", "admin");
    const hodA = await makeUser("STAFF", "hodA"), hodB = await makeUser("STAFF", "hodB");
    const lectA = await makeUser("STAFF", "lectA"), lectB = await makeUser("STAFF", "lectB");
    const student = await makeUser("STUDENT", "student"), pending = await makeUser("STUDENT", "pending"), wrong = await makeUser("STUDENT", "wrong");
    const outsider = await makeUser("STAFF", "outsider");
    const deptA = await makeDepartment("Dept A"), deptB = await makeDepartment("Dept B");
    const progA = await makeProgramme(deptA, "Programme A"), progB = await makeProgramme(deptB, "Programme B");
    session = await prisma.academicSession.create({ data: { name: marker, startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 30*86400000) } });
    level = await prisma.academicLevel.create({ data: { code: marker, name: "Level 1" } });
    await prisma.academicAppointment.createMany({ data: [{ staffId: hodA.id, departmentId: deptA.id, responsibility: "HOD", assignedBy: admin.id }, { staffId: hodB.id, departmentId: deptB.id, responsibility: "HOD", assignedBy: admin.id }] });
    const cA = await makeCourse(progA, "AA101", admin), cA2 = await makeCourse(progA, "AA102", admin);
    const cB = await makeCourse(progB, "BB101", admin), cB2 = await makeCourse(progB, "BB102", admin);
    const assign = (course, staff) => prisma.teachingAssignment.create({ data: { courseId: course.id, staffId: staff.id, assignedBy: admin.id } });
    const aA = await assign(cA, lectA), aAlt = await assign(cA, lectB), aA2 = await assign(cA2, lectB);
    const aB = await assign(cB, lectA), aB2 = await assign(cB2, lectB);
    await makeRegistration(student, progA, cA, "APPROVED", admin);
    await makeRegistration(pending, progA, cA, "SUBMITTED", admin);
    // Intentionally inconsistent approved fixture: B enrolment cannot see programme A classes.
    await makeRegistration(wrong, progB, cA, "APPROVED", admin);
    const initial = Date.now() + 24*3600000;
    const at = (hour) => new Date(initial + hour * 3600000).toISOString();
    const workspace = "/timetable/workspace?from=" + encodeURIComponent(at(0)) + "&to=" + encodeURIComponent(at(8));
    const create = "/timetable/meetings";
    const payload = (assignment, start=1, end=2, venue="Room 12") => ({ assignmentId: assignment.id, startsAt: at(start), endsAt: at(end), venue });
    assert.equal((await call(workspace, null)).status, 401);
    assert.equal((await call(create, student, "POST", payload(aA))).status, 403);
    assert.equal((await call(create, outsider, "POST", payload(aA))).status, 404);
    assert.equal((await call(create, lectA, "POST", payload(aA))).status, 404);
    assert.equal((await call(create, hodB, "POST", payload(aA))).status, 404);
    let a = await success(await call(create, hodA, "POST", payload(aA)));
    assert.equal(a.status, "SCHEDULED");
    assert.equal((await call(create, admin, "POST", payload(aAlt, 1.25, 1.75, "Other room"))).status, 409); // same course
    assert.equal((await call(create, hodA, "POST", payload(aA2, 1.25, 1.75, "Other room"))).status, 409); // same cohort
    assert.equal((await call(create, hodB, "POST", payload(aB, 1.25, 1.75, "Other room"))).status, 409); // same lecturer
    assert.equal((await call(create, hodB, "POST", payload(aB2, 1.25, 1.75, " ROOM   １２ "))).status, 409); // same venue
    const b = await success(await call(create, hodB, "POST", payload(aB2, 1.25, 1.75, "Other room"))); // unrelated cohort
    const adjacent = await success(await call(create, hodA, "POST", payload(aA2, 2, 3, "Room 12"))); // endpoint-adjacent allowed
    assert.equal((await success(await call(workspace, hodA))).meetings.length, 2);
    assert.deepEqual((await success(await call(workspace, hodB))).meetings.map((m) => m.id), [b.id]);
    const mine = await success(await call(workspace, lectA));
    assert.deepEqual(mine.meetings.map((m) => m.id), [a.id]); assert.equal(mine.canManage, false); assert.equal(mine.assignments.length, 0);
    assert.deepEqual((await success(await call(workspace, outsider))).meetings, []);
    const own = await success(await call(workspace, student));
    assert.deepEqual(own.meetings.map((m) => m.id), [a.id]);
    assert.equal(own.meetings[0].assignmentId, undefined); assert.equal(own.meetings[0].cancellationReason, undefined);
    assert.deepEqual((await success(await call(workspace, pending))).meetings, []);
    assert.deepEqual((await success(await call(workspace, wrong))).meetings, []);
    assert.equal((await call(create+"/"+a.id, lectA, "PUT", { ...payload(aA, 3, 4), version:a.version })).status, 404);
    const stale = a.version;
    a = await success(await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA, 3, 4), version:a.version }));
    assert.equal((await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA, 4, 5), version:stale })).status, 409);
    assert.equal((await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA2, 4, 5), version:a.version })).status, 422);
    const cancelled = await success(await call(create+"/"+adjacent.id+"/cancel", hodA, "POST", { reason:"Fixture rescheduling", version:adjacent.version }));
    assert.equal(cancelled.status, "CANCELLED");
    await success(await call(create, hodA, "POST", payload(aA2, 2, 3, "Room 12"))); // cancelled room released
    const concurrent = await Promise.all([call(create, admin, "POST", payload(aB, 5, 6, "Shared room")), call(create, admin, "POST", payload(aA2, 5, 6, "Shared room"))]);
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [200,409]);
    await success(await call("/teaching/courses/"+cA.id+"/assignments/"+aA.id, hodA, "DELETE"));
    const after = await success(await call(workspace, student));
    assert.equal(after.meetings.find((m) => m.id===a.id).status, "CANCELLED");
    assert.equal((await success(await call(workspace, lectA))).meetings.some((m) => m.id === a.id), false);
    assert.ok(await prisma.auditLog.count({ where:{ targetId:a.id, action:"timetable.cancelled_assignment_ended" } }));
    await prisma.departmentStaffMembership.create({ data: { departmentId: deptA.id, staffId: lectA.id, position: "Lecturer", assignedBy: admin.id } });
    await success(await call("/teaching/courses/"+cA.id+"/assignments", hodA, "POST", { staffId:lectA.id }));
    assert.equal((await success(await call(workspace, student))).meetings.find((m) => m.id===a.id).status, "CANCELLED");
  } finally {
    await prisma.timetableMeeting.deleteMany({ where: { assignment:{ courseId:{ in:courseIds } } } });
    await prisma.teachingAssignment.deleteMany({ where:{ courseId:{ in:courseIds } } });
    await prisma.courseRegistrationItem.deleteMany({ where: { courseId:{ in:courseIds } } });
    await prisma.academicCourse.deleteMany({ where:{ id:{ in:courseIds } } });
    await prisma.courseRegistration.deleteMany({ where:{ enrolmentId:{ in:enrolments } } });
    await prisma.studentEnrolment.deleteMany({ where:{ id:{ in:enrolments } } });
    await prisma.studentProfile.deleteMany({ where:{ id:{ in:profiles } } });
    await prisma.application.deleteMany({ where:{ id:{ in:apps } } });
    await prisma.departmentStaffMembership.deleteMany({ where: { departmentId: { in: departments } } });
    await prisma.academicAppointment.deleteMany({ where:{ departmentId:{ in:departments } } });
    await prisma.academicProgramme.deleteMany({ where:{ id:{ in:programmes } } });
    await prisma.academicDepartment.deleteMany({ where:{ id:{ in:departments } } });
    if(session) await prisma.academicSession.delete({ where:{ id:session.id } });
    if(level) await prisma.academicLevel.delete({ where:{ id:level.id } });
    await prisma.auditLog.deleteMany({ where:{ actorId:{ in:users } } });
    await prisma.user.deleteMany({ where:{ id:{ in:users } } });
    await new Promise((resolve)=>server.close(resolve)); await prisma.$disconnect();
  }
});
