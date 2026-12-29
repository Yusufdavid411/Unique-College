import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("administrator sees only published corrected history per programme, session, level and semester with the student's approved averages", {
  skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000
}, async () => {
  const database = new URL(process.env.DATABASE_URL);
  assert.match(database.pathname, /test/i);
  assert.equal(process.env.INTEGRATION_DATABASE_URL, process.env.DATABASE_URL);
  const marker = "result-history-" + crypto.randomUUID();
  const users = [], profiles = [], applications = [], programmes = [], departments = [], sessions = [], levels = [], courses = [];
  let role;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, user) => fetch(base + path, { headers: user ? { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } : {} });
  const success = async (response) => { const json = await response.json(); assert.equal(response.status, 200, JSON.stringify(json)); return json.data; };
  async function account(roleName, name) {
    const entry = await prisma.user.create({ data: { role: roleName, name, email: marker + name + "@example.invalid", passwordHash: "fixture-unused" } });
    users.push(entry); return entry;
  }
  async function department(name) {
    const row = await prisma.academicDepartment.create({ data: { code: marker + name, name } }); departments.push(row); return row;
  }
  async function programme(name, departmentId) {
    const row = await prisma.academicProgramme.create({ data: { code: marker + name, name, departmentId } }); programmes.push(row); return row;
  }
  async function session(name, year) {
    const row = await prisma.academicSession.create({ data: { name: marker + name, startsAt: new Date(year + "-01-01"), endsAt: new Date(year + "-12-31") } }); sessions.push(row); return row;
  }
  async function level(name) {
    const row = await prisma.academicLevel.create({ data: { code: marker + name, name } }); levels.push(row); return row;
  }
  async function approvedPolicy(programmeId, sessionId, adminId) {
    return prisma.academicGradingPolicy.create({ data: { programmeId, sessionId, name: "Fixture approved policy", scaleMax: 5,
      components: [{ name: "Exam", weight: 100 }], bands: [{ label: "F", minimum: 0, points: 0 }, { label: "B", minimum: 60, points: 3 }, { label: "A", minimum: 80, points: 5 }],
      repeatRule: "ALL_ATTEMPTS", status: "APPROVED", createdBy: adminId, approvedBy: adminId, approvedAt: new Date() } });
  }
  async function registeredResult(enrolment, registration, admin, code, units, score, policy, status = "PUBLISHED") {
    const programme = programmes.find((item) => item.id === enrolment.programmeId);
    const course = await prisma.academicCourse.create({ data: {
      departmentId: programme.departmentId, programmeId: programme.id, sessionId: enrolment.sessionId, levelId: enrolment.levelId,
      semester: registration.semester, code, title: "Fixture " + code, creditUnits: units, category: "CORE", published: true, createdBy: admin.id
    } });
    courses.push(course);
    const item = await prisma.courseRegistrationItem.create({ data: { registrationId: registration.id, courseId: course.id, code: course.code, title: course.title, creditUnits: units } });
    const batch = await prisma.courseResultBatch.create({ data: { courseId: course.id, status, createdBy: admin.id, ...(status === "PUBLISHED" ? { publishedAt: new Date() } : {}), ...(policy ? { gradingPolicyId: policy.id } : {}) } });
    const entry = await prisma.courseResultEntry.create({ data: { batchId: batch.id, registrationItemId: item.id, score } });
    return { entry, batch };
  }
  try {
    const admin = await account("ADMIN", "Administrator");
    const registrar = await account("STAFF", "Registrar");
    const hod = await account("STAFF", "HOD");
    const student = await account("STUDENT", "Student");
    const stranger = await account("STUDENT", "OtherStudent");
    role = await prisma.accessRole.create({ data: { name: marker, permissions: ["students.read"] } });
    await prisma.userRoleAssignment.create({ data: { userId: registrar.id, roleId: role.id } });
    const dept = await department("Fixture first department"), otherDept = await department("Fixture other department");
    const prog = await programme("Fixture main programme", dept.id), otherProg = await programme("Fixture other programme", otherDept.id);
    const earlier = await session(" prior", "2030"), later = await session(" next", "2031"), otherSession = await session(" different programme", "2032");
    const first = await level("Fixture level 100"), second = await level("Fixture level 200");
    await prisma.academicAppointment.create({ data: { staffId: hod.id, departmentId: dept.id, responsibility: "HOD", assignedBy: admin.id } });
    const application = await prisma.application.create({ data: { applicantId: student.id, fullName: student.name, email: student.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: marker } }); applications.push(application);
    const profile = await prisma.studentProfile.create({ data: { userId: student.id, applicationId: application.id } }); profiles.push(profile);
    async function enrolment(programmeId, sessionId, levelId) {
      return prisma.studentEnrolment.create({ data: { studentId: profile.id, programmeId, sessionId, levelId, status: "CONFIRMED", confirmedAt: new Date(), assignedBy: admin.id } });
    }
    async function registration(enrolmentId, semester, status = "APPROVED") {
      return prisma.courseRegistration.create({ data: { enrolmentId, semester, status } });
    }
    const firstEnrolment = await enrolment(prog.id, earlier.id, first.id);
    const nextEnrolment = await enrolment(prog.id, later.id, second.id);
    const otherEnrolment = await enrolment(otherProg.id, otherSession.id, first.id);
    const term1 = await registration(firstEnrolment.id, 1), term2 = await registration(firstEnrolment.id, 2);
    const term3 = await registration(nextEnrolment.id, 1), unapproved = await registration(nextEnrolment.id, 2, "SUBMITTED");
    const otherTerm = await registration(otherEnrolment.id, 1);
    const policy1 = await approvedPolicy(prog.id, earlier.id, admin.id), policy2 = await approvedPolicy(prog.id, later.id, admin.id);
    const corrected = await registeredResult(firstEnrolment, term1, admin, "FIX101", 3, 60, policy1);
    await prisma.academicResultCorrection.create({ data: { entryId: corrected.entry.id, oldScore: 60, newScore: 90, reason: "Fixture approved correction", status: "APPLIED", createdBy: hod.id, appliedAt: new Date() } });
    await prisma.academicResultCorrection.create({ data: { entryId: corrected.entry.id, oldScore: 90, newScore: 10, reason: "Fixture unapproved correction", status: "DEPARTMENT_REVIEW", createdBy: hod.id } });
    await registeredResult(firstEnrolment, term2, admin, "FIX102", 2, 80, policy1);
    const draft = await registeredResult(firstEnrolment, term2, admin, "FIX103", 1, 40, policy1, "DRAFT");
    await registeredResult(nextEnrolment, term3, admin, "FIX201", 4, 70, policy2);
    await registeredResult(nextEnrolment, unapproved, admin, "FIX202", 6, 95, policy2);
    await registeredResult(otherEnrolment, otherTerm, admin, "FIX301", 2, 72, null);
    const path = "/students/" + application.id + "/results";
    assert.equal((await call(path, null)).status, 401);
    assert.equal((await call(path, student)).status, 403);
    assert.equal((await call(path, stranger)).status, 403);
    assert.equal((await call(path, hod)).status, 403);
    // Existing permission to read registrar records cannot grant access to result history.
    assert.equal((await call("/students/" + application.id, registrar)).status, 200);
    assert.equal((await call(path, registrar)).status, 403);
    assert.equal((await call("/students/" + crypto.randomUUID() + "/results", admin)).status, 404);

    const response = await call(path, admin);
    assert.match(response.headers.get("cache-control"), /private.*no-store/);
    const history = await success(response);
    assert.ok(!JSON.stringify(history).includes("@example.invalid"));
    assert.ok(!JSON.stringify(history).includes("08000000000"));
    assert.equal(history.programmes.length, 2);
    const primary = history.programmes.find((item) => item.programme.id === prog.id);
    const other = history.programmes.find((item) => item.programme.id === otherProg.id);
    assert.deepEqual(primary.terms.map((term) => [term.session, term.level, term.semester]), [
      [earlier.name, first.name, 1], [earlier.name, first.name, 2], [later.name, second.name, 1]
    ]);
    assert.deepEqual(primary.rows.map((row) => row.code), ["FIX101", "FIX102", "FIX201"]);
    assert.equal(primary.rows[0].score, 90);
    assert.equal(primary.rows[0].grade.label, "A");
    assert.equal(primary.rows[0].corrected, true);
    assert.equal(primary.terms[0].gpa.value, 5);
    assert.equal(primary.terms[1].pendingCount, 1);
    assert.equal(primary.terms[1].gpa.value, null);
    assert.equal(primary.terms[2].gpa.value, 3);
    assert.equal(primary.cgpa.value, null);
    assert.equal(other.rows[0].score, 72);
    assert.equal(other.rows[0].grade, null);
    assert.equal(other.cgpa.value, null);
    assert.match(other.cgpa.reason, /approved grading policy/);
    const studentSummary = await success(await call("/academic-records/student/summary?enrolmentId=" + firstEnrolment.id, student));
    const studentResults = await success(await call("/academic-flow/student/results?enrolmentId=" + firstEnrolment.id, student));
    assert.deepEqual(primary.terms.filter((term) => term.enrolmentId === firstEnrolment.id), studentSummary.terms);
    assert.deepEqual(primary.cgpa, studentSummary.cgpa);
    assert.deepEqual(primary.rows.filter((row) => row.enrolmentId === firstEnrolment.id).map((row) => row.score), studentResults.map((row) => row.score));
    const departmental = await success(await call("/department-students/" + firstEnrolment.id, hod));
    assert.equal(departmental.courseRegistrations[0].items[0].results[0].score, 90);
    // A freshly published fixture becomes visible on the same read endpoint without
    // rewriting any prior term; earlier withheld averages use the existing calculation.
    await prisma.courseResultBatch.update({ where: { id: draft.batch.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    const completed = (await success(await call(path, admin))).programmes.find((item) => item.programme.id === prog.id);
    assert.deepEqual(completed.rows.map((row) => row.code), ["FIX101", "FIX102", "FIX103", "FIX201"]);
    assert.equal(completed.terms[1].gpa.value, 3.33);
    assert.equal(completed.cgpa.value, 3.7);
    assert.equal(Number((await prisma.courseResultEntry.findUnique({ where: { id: corrected.entry.id } })).score), 60);
  } finally {
    const courseIds = courses.map((row) => row.id), programmeIds = programmes.map((row) => row.id), userIds = users.map((row) => row.id);
    const profileIds = profiles.map((row) => row.id);
    await prisma.academicResultCorrection.deleteMany({ where: { entry: { batch: { courseId: { in: courseIds } } } } });
    await prisma.courseResultEntry.deleteMany({ where: { batch: { courseId: { in: courseIds } } } });
    await prisma.courseResultBatch.deleteMany({ where: { courseId: { in: courseIds } } });
    await prisma.courseRegistrationItem.deleteMany({ where: { courseId: { in: courseIds } } });
    await prisma.courseRegistration.deleteMany({ where: { enrolment: { studentId: { in: profileIds } } } });
    await prisma.studentEnrolment.deleteMany({ where: { studentId: { in: profileIds } } });
    await prisma.academicGradingPolicy.deleteMany({ where: { programmeId: { in: programmeIds } } });
    await prisma.academicCourse.deleteMany({ where: { id: { in: courseIds } } });
    await prisma.academicAppointment.deleteMany({ where: { staffId: { in: userIds } } });
    await prisma.academicProgramme.deleteMany({ where: { id: { in: programmeIds } } });
    await prisma.academicDepartment.deleteMany({ where: { id: { in: departments.map((row) => row.id) } } });
    await prisma.academicSession.deleteMany({ where: { id: { in: sessions.map((row) => row.id) } } });
    await prisma.academicLevel.deleteMany({ where: { id: { in: levels.map((row) => row.id) } } });
    await prisma.studentProfile.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.application.deleteMany({ where: { id: { in: applications.map((row) => row.id) } } });
    await prisma.userRoleAssignment.deleteMany({ where: { userId: { in: userIds } } });
    if (role) await prisma.accessRole.delete({ where: { id: role.id } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
});
