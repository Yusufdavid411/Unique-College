import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("assigned teaching staff record an exact class roster; other staff and students cannot see private records", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = crypto.randomUUID();
  const users = [], apps = [], profiles = [], enrolments = [];
  let department, programme, session, level, course;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const apiBase = "http://127.0.0.1:" + server.address().port + "/api";
  const base = apiBase + "/teaching";
  const call = (path, user, method = "GET", data) => fetch(base + path, { method, headers: { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret), "Content-Type": "application/json" }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const success = async (response) => { const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data.data; };
  async function createUser(role, name) {
    const user = await prisma.user.create({ data: { role, name, email: marker + "-" + name + "@example.invalid", passwordHash: "not-used" } });
    users.push(user); return user;
  }
  try {
    const admin = await createUser("ADMIN", "admin");
    const hod = await createUser("STAFF", "hod");
    const lecturer = await createUser("STAFF", "lecturer");
    const stranger = await createUser("STAFF", "stranger");
    const student = await createUser("STUDENT", "student");
    const other = await createUser("STUDENT", "other");
    department = await prisma.academicDepartment.create({ data: { code: marker, name: "Test department" } });
    programme = await prisma.academicProgramme.create({ data: { code: marker, name: "Test programme", departmentId: department.id } });
    session = await prisma.academicSession.create({ data: { name: marker, startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 86400000) } });
    level = await prisma.academicLevel.create({ data: { code: marker, name: "Test level" } });
    await prisma.academicAppointment.create({ data: { staffId: hod.id, departmentId: department.id, responsibility: "HOD", assignedBy: admin.id } });
    await prisma.departmentStaffMembership.create({ data: { departmentId: department.id, staffId: lecturer.id, position: "Lecturer", assignedBy: admin.id } });
    course = await prisma.academicCourse.create({ data: { departmentId: department.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, semester: 1, code: "TEST101", title: "Test teaching", creditUnits: 2, category: "CORE", published: true, createdBy: admin.id } });
    for (const user of [student, other]) {
      const application = await prisma.application.create({ data: { applicantId: user.id, fullName: user.name, email: user.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: marker + user.name } }); apps.push(application.id);
      const profile = await prisma.studentProfile.create({ data: { userId: user.id, applicationId: application.id } }); profiles.push(profile.id);
      const enrolment = await prisma.studentEnrolment.create({ data: { studentId: profile.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, status: "CONFIRMED", assignedBy: admin.id } }); enrolments.push(enrolment.id);
      await prisma.courseRegistration.create({ data: { semester: 1, enrolmentId: enrolment.id, status: user.id === student.id ? "APPROVED" : "SUBMITTED", items: { create: { courseId: course.id, code: course.code, title: course.title, creditUnits: course.creditUnits } } } });
    }
    const path = "/courses/" + course.id;
    assert.equal((await call(path + "/assignments", stranger, "POST", { staffId: lecturer.id })).status, 404);
    assert.equal((await call(path + "/register", lecturer)).status, 404);
    const assignment = await success(await call(path + "/assignments", hod, "POST", { staffId: lecturer.id }));
    assert.equal((await call(path + "/assignments", hod, "POST", { staffId: lecturer.id })).status, 409);
    assert.equal((await success(await call("/workspace", lecturer))).courses.length, 1);
    const staffMe = (user) => fetch(apiBase + "/staff/me", { headers: { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } });
    assert.equal((await success(await staffMe(hod))).capabilities.departmentStudents, true);
    assert.equal((await success(await staffMe(lecturer))).capabilities.teaching, true);
    assert.equal((await success(await staffMe(lecturer))).capabilities.departmentStudents, false);
    assert.equal((await success(await staffMe(stranger))).capabilities.teaching, false);

    assert.deepEqual((await success(await call("/workspace", stranger))).courses, []);
    const register = await success(await call(path + "/register", lecturer));
    assert.equal(register.students.length, 1);
    assert.equal(register.students[0].name, student.name);
    const heldAt = new Date(Date.now() - 60000).toISOString();
    const mark = { registrationItemId: register.students[0].id, status: "PRESENT" };
    const payload = { heldAt, topic: "Fixture lesson", marks: [mark] };
    assert.equal((await call(path + "/register", lecturer, "POST", { ...payload, marks: [mark, mark] })).status, 422);
    assert.equal((await call(path + "/register", stranger, "POST", payload)).status, 404);
    await success(await call(path + "/register", lecturer, "POST", payload));
    assert.equal((await call(path + "/register", lecturer, "POST", payload)).status, 409);
    const own = await success(await call("/student/attendance", student));
    assert.equal(own.length, 1); assert.equal(own[0].status, "PRESENT");
    assert.deepEqual(await success(await call("/student/attendance", other)), []);
    assert.equal((await call(path + "/register", student)).status, 403);
    await success(await call(path + "/assignments/" + assignment.id, hod, "DELETE"));
    assert.equal((await call(path + "/register", lecturer)).status, 404);
    assert.equal((await success(await call("/student/attendance", student))).length, 1);
    assert.equal((await prisma.attendanceMark.count({ where: { session: { courseId: course.id } } })), 1);
    const directory = (path, user) => fetch(apiBase + "/department-students" + path, { headers: { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } });
    const available = await success(await directory("/options", hod));
    assert.deepEqual(available.map(({id}) => id), [department.id]);
    assert.deepEqual(await success(await directory("/options", stranger)), []);
    assert.equal((await directory("?departmentId=" + department.id, stranger)).status, 403);
    assert.equal((await directory("/" + enrolments[0], lecturer)).status, 404);
    assert.equal((await directory("/" + enrolments[0], student)).status, 403);
    const records = await success(await directory("?departmentId=" + department.id + "&search=student", hod));
    assert.equal(records.total, 1);
    // The directory must show the effective approved corrected result, not an obsolete score.
    const batch = await prisma.courseResultBatch.create({ data: { courseId: course.id, status: "PUBLISHED", publishedAt: new Date(), createdBy: hod.id } });
    const result = await prisma.courseResultEntry.create({ data: { batchId: batch.id, registrationItemId: mark.registrationItemId, score: 70 } });
    await prisma.academicResultCorrection.create({ data: { entryId: result.id, oldScore: 70, newScore: 80, reason: "Synthetic approved correction", status: "APPLIED", appliedAt: new Date(), createdBy: hod.id } });
    const academicRecord = await success(await directory("/" + enrolments[0], hod));
    assert.equal(academicRecord.student.user.name, student.name);
    assert.equal(academicRecord.student.user.email, undefined);
    assert.equal(academicRecord.student.application.documents, undefined);
    assert.equal(academicRecord.student.application.payments, undefined);
    assert.equal(academicRecord.courseRegistrations[0].items[0].attendance.PRESENT, 1);
    assert.equal(academicRecord.courseRegistrations[0].items[0].attendanceMarks, undefined);
    assert.deepEqual(academicRecord.courseRegistrations[0].items[0].results, [{ score: 80, grade: null, corrected: true }]);
    await prisma.academicAppointment.updateMany({ where: { staffId: hod.id, departmentId: department.id }, data: { isActive: false, endedAt: new Date() } });
    assert.equal((await directory("/" + enrolments[0], hod)).status, 404);
    assert.equal((await success(await staffMe(hod))).capabilities.departmentStudents, false);
    assert.equal((await success(await staffMe(lecturer))).capabilities.teaching, false);

  } finally {
    if (course) {
      await prisma.attendanceMark.deleteMany({ where: { session: { courseId: course.id } } });
      await prisma.attendanceSession.deleteMany({ where: { courseId: course.id } });
      await prisma.teachingAssignment.deleteMany({ where: { courseId: course.id } });
      await prisma.academicResultCorrection.deleteMany({ where: { entry: { batch: { courseId: course.id } } } });
      await prisma.courseResultEntry.deleteMany({ where: { batch: { courseId: course.id } } });
      await prisma.courseResultBatch.deleteMany({ where: { courseId: course.id } });
      await prisma.courseRegistrationItem.deleteMany({ where: { courseId: course.id } });
      await prisma.academicCourse.delete({ where: { id: course.id } });
    }
    await prisma.courseRegistration.deleteMany({ where: { enrolmentId: { in: enrolments } } });
    await prisma.studentEnrolment.deleteMany({ where: { id: { in: enrolments } } });
    await prisma.studentProfile.deleteMany({ where: { id: { in: profiles } } });
    await prisma.application.deleteMany({ where: { id: { in: apps } } });
    if (department) await prisma.departmentStaffMembership.deleteMany({ where: { departmentId: department.id } });
    if (department) await prisma.academicAppointment.deleteMany({ where: { departmentId: department.id } });
    if (programme) await prisma.academicProgramme.delete({ where: { id: programme.id } });
    if (department) await prisma.academicDepartment.delete({ where: { id: department.id } });
    if (session) await prisma.academicSession.delete({ where: { id: session.id } });
    if (level) await prisma.academicLevel.delete({ where: { id: level.id } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users.map(({ id }) => id) } } });
    await prisma.user.deleteMany({ where: { id: { in: users.map(({ id }) => id) } } });
    await new Promise((resolve) => server.close(resolve)); await prisma.$disconnect();
  }
});
