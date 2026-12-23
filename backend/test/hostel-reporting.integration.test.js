import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("hostels enforce concurrent capacity and student privacy; HOD reports cannot cross department boundaries", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = crypto.randomUUID();
  const users = [], departments = [], programmes = [], applications = [], profiles = [], enrolments = [], courses = [], hostels = [];
  let session, level;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const call = (path, user, method = "GET", data) => fetch(base + path, {
    method, headers: { ...(user ? { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } : {}), "Content-Type": "application/json" },
    ...(data ? { body: JSON.stringify(data) } : {})
  });
  const success = async (response) => { const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body.data; };
  async function createUser(role, name) {
    const user = await prisma.user.create({ data: { role, name: marker + "-" + name, email: marker + "-" + name + "@example.invalid", passwordHash: "not-used" } });
    users.push(user.id); return user;
  }
  async function createStudent(name, programme, status = "CONFIRMED", isTest = false) {
    const user = await createUser("STUDENT", name);
    const application = await prisma.application.create({ data: {
      applicantId: user.id, fullName: name + "-" + marker, email: user.email, phoneNumber: "08000000000",
      status: "ADMITTED", isTest, studentNumber: marker + name
    } }); applications.push(application.id);
    const profile = await prisma.studentProfile.create({ data: { userId: user.id, applicationId: application.id } }); profiles.push(profile.id);
    const enrolment = await prisma.studentEnrolment.create({ data: {
      studentId: profile.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, status, assignedBy: admin.id
    } }); enrolments.push(enrolment.id);
    return { user, enrolment, profile, application };
  }
  let admin;
  try {
    admin = await createUser("ADMIN", "admin");
    const hod = await createUser("STAFF", "hod");
    const unrelated = await createUser("STAFF", "unrelated");
    const depA = await prisma.academicDepartment.create({ data: { code: marker + "A", name: marker + "Department A" } }); departments.push(depA.id);
    const depB = await prisma.academicDepartment.create({ data: { code: marker + "B", name: marker + "Department B" } }); departments.push(depB.id);
    const progA = await prisma.academicProgramme.create({ data: { code: marker + "A", name: marker + "Programme A", departmentId: depA.id } }); programmes.push(progA.id);
    const progB = await prisma.academicProgramme.create({ data: { code: marker + "B", name: marker + "Programme B", departmentId: depB.id } }); programmes.push(progB.id);
    session = await prisma.academicSession.create({ data: { name: marker, startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 86400000) } });
    level = await prisma.academicLevel.create({ data: { code: marker, name: "Fixture level" } });
    const appointment = await prisma.academicAppointment.create({ data: { staffId: hod.id, departmentId: depA.id, responsibility: "HOD", assignedBy: admin.id } });
    const a = await createStudent("A1", progA), a2 = await createStudent("A2", progA), b = await createStudent("B1", progB),
      pending = await createStudent("A-pending", progA, "ASSIGNED"), demo = await createStudent("A-test", progA, "CONFIRMED", true);
    const course = await prisma.academicCourse.create({ data: {
      departmentId: depA.id, programmeId: progA.id, sessionId: session.id, levelId: level.id, semester: 1,
      code: "FIX101", title: "Fixture practice", creditUnits: 2, category: "CORE", published: true, createdBy: admin.id
    } }); courses.push(course.id);
    await prisma.courseRegistration.create({ data: { enrolmentId: a.enrolment.id, semester: 1, status: "APPROVED", items: { create: { courseId: course.id, code: course.code, title: course.title, creditUnits: course.creditUnits } } } });
    await prisma.courseResultBatch.create({ data: { courseId: course.id, status: "PUBLISHED", createdBy: admin.id, publishedAt: new Date() } });

    assert.equal((await call("/hostels/inventory", null)).status, 401);
    assert.equal((await call("/hostels/inventory", hod)).status, 403);
    assert.equal((await call("/hostels/student", admin)).status, 403);
    const hostel = await success(await call("/hostels", admin, "POST", { code: marker.replaceAll("-", "").slice(0, 18), name: "Fixture hostel", location: "Fixture campus" })); hostels.push(hostel.id);
    const one = await success(await call("/hostels/" + hostel.id + "/rooms", admin, "POST", { code: "ONE", capacity: 1 }));
    const two = await success(await call("/hostels/" + hostel.id + "/rooms", admin, "POST", { code: "TWO", capacity: 2 }));
    const disabled = await success(await call("/hostels/" + hostel.id + "/rooms", admin, "POST", { code: "CLOSED", capacity: 2 }));
    await success(await call("/hostels/rooms/" + disabled.id, admin, "PATCH", { isActive: false }));
    const eligible = await success(await call("/hostels/eligible?sessionId=" + session.id, admin));
    assert.equal(eligible.total, 3);
    assert.equal(eligible.records.some((record) => record.id === pending.enrolment.id || record.id === demo.enrolment.id), false);
    const allocate = (room, student, who = admin) => call("/hostels/allocations", who, "POST", { roomId: room.id, enrolmentId: student.enrolment.id });
    assert.equal((await allocate(one, a, a.user)).status, 403);
    assert.equal((await allocate(one, pending)).status, 422);
    assert.equal((await allocate(one, demo)).status, 422);
    assert.equal((await allocate(disabled, a)).status, 422);
    const race = await Promise.all([allocate(one, a), allocate(one, a2)]);
    assert.deepEqual(race.map((response) => response.status).sort(), [200, 409]);
    const winner = race[0].status === 200 ? a : a2, loser = winner === a ? a2 : a;
    const active = await success(race.find((response) => response.status === 200));
    assert.equal(await prisma.hostelAllocation.count({ where: { roomId: one.id, endedAt: null } }), 1);
    assert.equal((await allocate(two, winner)).status, 409);
    assert.equal((await call("/hostels/rooms/" + one.id, admin, "PATCH", { isActive: false })).status, 409);
    assert.equal((await call("/hostels/" + hostel.id, admin, "PATCH", { isActive: false })).status, 409);
    assert.equal((await call("/hostels/allocations", hod)).status, 403);
    assert.equal((await call("/hostels/allocations/" + active.id + "/end", winner.user, "POST", {})).status, 403);
    const own = await success(await call("/hostels/student", winner.user));
    assert.equal(own.length, 1); assert.equal(own[0].roomCode, "ONE"); assert.equal(own[0].enrolment.programme.department.name, depA.name);
    assert.equal("studentId" in own[0], false);
    assert.deepEqual(await success(await call("/hostels/student", loser.user)), []);
    assert.deepEqual(await success(await call("/hostels/student", b.user)), []);
    const inventory = await success(await call("/hostels/inventory", admin));
    const room = inventory.hostels.find((record) => record.id === hostel.id).rooms.find((record) => record.id === one.id);
    assert.equal(room.available, 0); assert.equal(room.occupied, 1);

    await success(await allocate(two, loser)); await success(await allocate(two, b));
    assert.equal((await call("/hostels/rooms/" + two.id, admin, "PATCH", { capacity: 1 })).status, 409);
    await success(await call("/hostels/allocations/" + active.id + "/end", admin, "POST", {}));
    assert.equal((await call("/hostels/allocations/" + active.id + "/end", admin, "POST", {})).status, 409);
    assert.ok((await success(await call("/hostels/student", winner.user)))[0].endedAt);
    const winnerAgain = await success(await allocate(one, winner));
    const history = await success(await call("/hostels/student", winner.user));
    assert.equal(history.length, 2);
    assert.equal(history.filter((record) => !record.endedAt).length, 1);
    assert.equal(await prisma.auditLog.count({ where: { targetType: "hostel_allocation", targetId: winnerAgain.id, action: "hostel.allocated" } }), 1);

    // Scoped reporting: no contacts, marks, accommodation, financial details or other department metadata.
    assert.equal((await call("/reporting/options", unrelated)).status, 403);
    assert.equal((await call("/reporting/options", a.user)).status, 403);
    const opts = await success(await call("/reporting/options", hod));
    assert.deepEqual(opts.departments.map(({ id }) => id), [depA.id]);
    assert.deepEqual(opts.programmes.map(({ id }) => id), [progA.id]);
    const reportPath = "/reporting/academic?sessionId=" + session.id;
    assert.equal((await call(reportPath + "&departmentId=" + depB.id, hod)).status, 403);
    assert.equal((await call(reportPath + "&programmeId=" + progB.id, hod)).status, 403);
    const report = await success(await call(reportPath, hod));
    assert.deepEqual(report.summary, { enrolments: 3, confirmed: 2, unconfirmed: 1, registrations: [{ status: "APPROVED", count: 1 }], publishedCourses: 1, publishedResultBatches: 1 });
    assert.equal(report.cohorts.length, 1); assert.equal(report.students.length, 3);
    assert.ok(report.students.every((record) => record.programme.department.id === depA.id));
    assert.ok(report.students.every((record) => Object.keys(record.student.application).sort().join() === "fullName,studentNumber"));
    assert.equal(JSON.stringify(report).includes(b.application.fullName), false);
    const institution = await success(await call(reportPath, admin));
    assert.equal(institution.summary.enrolments, 4); assert.equal(institution.summary.confirmed, 3);
    const narrowed = await success(await call(reportPath + "&programmeId=" + progB.id, admin));
    assert.equal(narrowed.summary.enrolments, 1); assert.equal(narrowed.students[0].id, b.enrolment.id);
    await prisma.academicAppointment.update({ where: { id: appointment.id }, data: { isActive: false, endedAt: new Date() } });
    assert.equal((await call(reportPath, hod)).status, 403);
  } finally {
    await prisma.hostelAllocation.deleteMany({ where: { room: { hostelId: { in: hostels } } } });
    await prisma.hostelRoom.deleteMany({ where: { hostelId: { in: hostels } } }); await prisma.hostel.deleteMany({ where: { id: { in: hostels } } });
    await prisma.courseResultBatch.deleteMany({ where: { courseId: { in: courses } } });
    await prisma.courseRegistrationItem.deleteMany({ where: { courseId: { in: courses } } });
    await prisma.courseRegistration.deleteMany({ where: { enrolmentId: { in: enrolments } } });
    await prisma.academicCourse.deleteMany({ where: { id: { in: courses } } });
    await prisma.studentEnrolment.deleteMany({ where: { id: { in: enrolments } } });
    await prisma.studentProfile.deleteMany({ where: { id: { in: profiles } } });
    await prisma.application.deleteMany({ where: { id: { in: applications } } });
    await prisma.academicAppointment.deleteMany({ where: { departmentId: { in: departments } } });
    await prisma.academicProgramme.deleteMany({ where: { id: { in: programmes } } });
    await prisma.academicDepartment.deleteMany({ where: { id: { in: departments } } });
    if (session) await prisma.academicSession.delete({ where: { id: session.id } });
    if (level) await prisma.academicLevel.delete({ where: { id: level.id } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } }); await prisma.user.deleteMany({ where: { id: { in: users } } });
    await new Promise((resolve) => server.close(resolve)); await prisma.$disconnect();
  }
});
