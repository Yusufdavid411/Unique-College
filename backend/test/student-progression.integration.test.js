import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import express from "express";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";
import progressionRoutes from "../src/routes/studentProgressionRoutes.js";
import studentRoutes from "../src/routes/studentRoutes.js";
import studentPortalRoutes from "../src/routes/studentPortalRoutes.js";
import departmentStudentRoutes from "../src/routes/departmentStudentRoutes.js";
import { errorHandler } from "../src/middleware/errorHandler.js";

test("HOD confirms promotion or repeat for same student in next session without overwriting academic history", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  const url = new URL(process.env.DATABASE_URL);
  assert.match(url.pathname, /test/i);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  const marker = "progression-fixture-" + crypto.randomUUID();
  const app = express();
  app.use(express.json());
  app.use("/api/progression", progressionRoutes);
  app.use("/api/students", studentRoutes);
  app.use("/api/student", studentPortalRoutes);
  app.use("/api/department-students", departmentStudentRoutes);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, user, method = "GET", body) => fetch(base + path, {
    method,
    headers: { ...(user ? { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const good = async (response, status = 200) => { const json = await response.json(); assert.equal(response.status, status, JSON.stringify(json)); return json.data; };
  const users = [], departments = [], programmes = [], sessions = [], levels = [], applications = [], profiles = [];
  let course, registration, registrationItem, batch, score;
  async function user(role, label) {
    const entry = await prisma.user.create({ data: { role, name: marker + " " + label, email: marker + "-" + label + "@example.invalid", passwordHash: "fixture-not-used" } });
    users.push(entry); return entry;
  }
  async function department(label) {
    const entry = await prisma.academicDepartment.create({ data: { code: marker + label, name: label } });
    departments.push(entry); return entry;
  }
  async function programme(departmentId, label) {
    const entry = await prisma.academicProgramme.create({ data: { code: marker + label, name: label, departmentId } });
    programmes.push(entry); return entry;
  }
  async function session(label, from, to) {
    const entry = await prisma.academicSession.create({ data: { name: marker + label, startsAt: new Date(from), endsAt: new Date(to) } });
    sessions.push(entry); return entry;
  }
  async function level(label) {
    const entry = await prisma.academicLevel.create({ data: { code: marker + label, name: label } });
    levels.push(entry); return entry;
  }
  async function student(label, programmeId, sessionId, levelId, assignedBy, status = "CONFIRMED") {
    const account = await user("STUDENT", label);
    const application = await prisma.application.create({ data: { applicantId: account.id, fullName: account.name, email: account.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: marker + label } });
    applications.push(application);
    const profile = await prisma.studentProfile.create({ data: { userId: account.id, applicationId: application.id } }); profiles.push(profile);
    const enrolment = await prisma.studentEnrolment.create({ data: { studentId: profile.id, programmeId, sessionId, levelId, assignedBy, status, ...(status === "CONFIRMED" ? { confirmedAt: new Date() } : {}) } });
    return { account, application, profile, enrolment };
  }
  try {
    const admin = await user("ADMIN", "admin"), hod = await user("STAFF", "hod"), otherHod = await user("STAFF", "other-hod"), ordinary = await user("STAFF", "ordinary");
    const dept = await department("Fixture department A"), otherDept = await department("Fixture department B");
    const prog = await programme(dept.id, "Fixture programme A"), otherProg = await programme(otherDept.id, "Fixture programme B");
    const prior = await session(" prior", "2030-01-01", "2030-12-31"), next = await session(" next", "2031-01-01", "2031-12-31"), later = await session(" later", "2032-01-01", "2032-12-31");
    const initial = await level("Fixture initial level"), upper = await level("Fixture next level"), final = await level("Fixture further level");
    const appointment = await prisma.academicAppointment.create({ data: { staffId: hod.id, departmentId: dept.id, responsibility: "HOD", assignedBy: admin.id } });
    await prisma.academicAppointment.create({ data: { staffId: otherHod.id, departmentId: otherDept.id, responsibility: "HOD", assignedBy: admin.id } });

    const promotion = await student("promotion", prog.id, prior.id, initial.id, admin.id);
    const repeat = await student("repeat", prog.id, prior.id, initial.id, admin.id);
    const outsider = await student("outside", otherProg.id, prior.id, initial.id, admin.id);
    const unconfirmed = await student("unconfirmed", prog.id, prior.id, initial.id, admin.id, "ASSIGNED");
    const conflict = await student("conflict", prog.id, prior.id, initial.id, admin.id);
    await prisma.studentEnrolment.create({ data: { studentId: conflict.profile.id, programmeId: prog.id, sessionId: next.id, levelId: upper.id, assignedBy: admin.id } });
    // Preserve a real historical course registration and published score when the new enrolment is created.
    course = await prisma.academicCourse.create({ data: { departmentId: dept.id, programmeId: prog.id, sessionId: prior.id, levelId: initial.id, semester: 1, code: "TST101", title: "Fixture course", creditUnits: 3, category: "CORE", published: true, createdBy: admin.id } });
    registration = await prisma.courseRegistration.create({ data: { enrolmentId: promotion.enrolment.id, semester: 1, status: "APPROVED" } });
    registrationItem = await prisma.courseRegistrationItem.create({ data: { registrationId: registration.id, courseId: course.id, code: course.code, title: course.title, creditUnits: course.creditUnits } });
    batch = await prisma.courseResultBatch.create({ data: { courseId: course.id, status: "PUBLISHED", createdBy: hod.id, publishedAt: new Date() } });
    score = await prisma.courseResultEntry.create({ data: { batchId: batch.id, registrationItemId: registrationItem.id, score: "73.25" } });

    assert.equal((await call("/progression/options", null)).status, 401);
    assert.equal((await call("/progression/options", ordinary)).status, 403);
    assert.equal((await call("/progression/options", promotion.account)).status, 403);
    const scoped = await good(await call("/progression/options", hod));
    assert.deepEqual(scoped.departments.map((item) => item.id), [dept.id]);
    assert.ok(!scoped.programmes.some((item) => item.id === otherProg.id));
    assert.equal((await call("/progression/rules", hod)).status, 403);
    const ruleInput = { programmeId: prog.id, fromLevelId: initial.id, toLevelId: upper.id, version: null };
    assert.equal((await call("/progression/rules", hod, "PUT", ruleInput)).status, 403);
    const rule = await good(await call("/progression/rules", admin, "PUT", ruleInput));
    assert.equal((await call("/progression/rules", admin, "PUT", ruleInput)).status, 409);
    assert.equal((await call("/progression/rules", admin, "PUT", { programmeId: prog.id, fromLevelId: upper.id, toLevelId: initial.id, version: null })).status, 422);
    assert.equal((await call("/progression/rules", admin, "PUT", { programmeId: prog.id, fromLevelId: final.id, toLevelId: final.id, version: null })).status, 422);
    const candidatePath = "/progression/candidates?" + new URLSearchParams({ departmentId: dept.id, sourceSessionId: prior.id, targetSessionId: next.id });
    assert.equal((await call(candidatePath, admin)).status, 403);
    assert.equal((await call(candidatePath, otherHod)).status, 403);
    assert.equal((await call(candidatePath.replace(next.id, later.id), hod)).status, 422);
    assert.equal((await call(candidatePath.replace(next.id, prior.id), hod)).status, 422);
    const candidates = await good(await call(candidatePath, hod));
    assert.deepEqual(new Set(candidates.items.map((item) => item.id)), new Set([promotion.enrolment.id, repeat.enrolment.id]));
    assert.equal(candidates.items[0].nextLevel.id, upper.id);
    assert.ok(!JSON.stringify(candidates).includes("@example.invalid"));
    assert.ok(!JSON.stringify(candidates).includes("08000000000"));
    const review = await good(await call("/department-students/" + promotion.enrolment.id, hod));
    assert.equal(review.courseRegistrations[0].items[0].results[0].score, 73.25);

    function decision(source, overrides = {}) {
      return { sourceEnrolmentId: source.id, sourceVersion: source.updatedAt.toISOString(), targetSessionId: next.id,
        targetLevelId: upper.id, ruleVersion: rule.updatedAt, outcome: "PROMOTE",
        reason: "Synthetic HOD review of academic records", confirmed: true, ...overrides };
    }
    assert.equal((await call("/progression/decisions", admin, "POST", decision(promotion.enrolment))).status, 403);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(outsider.enrolment))).status, 404);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(unconfirmed.enrolment))).status, 422);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(conflict.enrolment))).status, 409);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(promotion.enrolment, { confirmed: false }))).status, 422);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(promotion.enrolment, { sourceVersion: new Date(0).toISOString() }))).status, 409);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(promotion.enrolment, { targetSessionId: later.id }))).status, 422);
    await prisma.academicSession.update({ where: { id: next.id }, data: { isActive: false } });
    assert.equal((await call("/progression/decisions", hod, "POST", decision(promotion.enrolment))).status, 422);
    await prisma.academicSession.update({ where: { id: next.id }, data: { isActive: true } });
    const changed = await good(await call("/progression/rules", admin, "PUT", { ...ruleInput, toLevelId: final.id, version: rule.updatedAt }));
    assert.equal((await call("/progression/decisions", hod, "POST", decision(promotion.enrolment))).status, 409);
    const restored = await good(await call("/progression/rules", admin, "PUT", { ...ruleInput, version: changed.updatedAt }));
    const input = decision(promotion.enrolment, { ruleVersion: restored.updatedAt });
    // Simultaneous confirmations cannot duplicate or overwrite the next-session record.
    const responses = await Promise.all([call("/progression/decisions", hod, "POST", input), call("/progression/decisions", hod, "POST", input)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
    const promoted = await good(responses.find((response) => response.status === 200));
    assert.equal(promoted.targetEnrolment.level.id, upper.id);
    assert.equal(promoted.targetEnrolment.status, "CONFIRMED");
    assert.equal(promoted.sourceEnrolment.id, promotion.enrolment.id);
    assert.ok(!JSON.stringify(promoted).includes("@example.invalid"));
    assert.equal((await prisma.studentEnrolment.findUnique({ where: { id: promotion.enrolment.id } })).levelId, initial.id);
    assert.equal((await prisma.courseRegistration.findUnique({ where: { id: registration.id } })).enrolmentId, promotion.enrolment.id);
    assert.equal(String((await prisma.courseResultEntry.findUnique({ where: { id: score.id } })).score), "73.25");
    assert.equal(await prisma.studentEnrolment.count({ where: { studentId: promotion.profile.id } }), 2);
    assert.equal(await prisma.academicCompletionRecord.count({ where: { studentId: promotion.profile.id } }), 0);
    assert.equal((await call("/students/" + promotion.application.id + "/enrolments", admin, "POST", { programmeId: prog.id, sessionId: next.id, levelId: initial.id })).status, 409);

    // Repeating is expressly a human decision, independent of promotion rules.
    const disabled = await good(await call("/progression/rules", admin, "PUT", { ...ruleInput, toLevelId: null, version: restored.updatedAt }));
    assert.equal(disabled.isActive, false);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(repeat.enrolment, { ruleVersion: restored.updatedAt }))).status, 422);
    assert.equal((await call("/progression/decisions", hod, "POST", decision(repeat.enrolment, { outcome: "REPEAT", ruleVersion: null }))).status, 422);
    const repeated = await good(await call("/progression/decisions", hod, "POST", decision(repeat.enrolment, {
      outcome: "REPEAT", targetLevelId: initial.id, ruleVersion: null
    })));
    assert.equal(repeated.targetEnrolment.level.id, initial.id);
    assert.equal(repeated.targetEnrolment.session.id, next.id);
    assert.equal((await good(await call(candidatePath, hod))).total, 0);
    // New confirmed assignment appears first in the real student portal record.
    const studentRecord = await good(await call("/student/me", promotion.account));
    assert.equal(studentRecord.enrolments[0].id, promoted.targetEnrolment.id);
    assert.equal(studentRecord.enrolments[0].level.id, upper.id);
    assert.equal(studentRecord.enrolments[1].id, promotion.enrolment.id);
    const history = await good(await call("/progression/history?" + new URLSearchParams({ targetSessionId: next.id, departmentId: dept.id, levelId: upper.id, outcome: "PROMOTE" }), admin));
    assert.equal(history.total, 1);
    assert.equal(history.items[0].id, promoted.id);
    assert.equal((await good(await call("/progression/history?outcome=REPEAT&departmentId=" + dept.id, hod))).items[0].id, repeated.id);
    assert.equal((await good(await call("/progression/history", otherHod))).total, 0);
    assert.equal((await call("/progression/history?departmentId=" + dept.id, otherHod)).status, 403);
    await prisma.academicAppointment.update({ where: { id: appointment.id }, data: { isActive: false, endedAt: new Date() } });
    assert.equal((await call(candidatePath, hod)).status, 403);
    assert.equal((await call("/progression/history", hod)).status, 403);
    assert.equal(await prisma.auditLog.count({ where: { actorId: hod.id, action: "academic.student_progression_confirmed" } }), 2);
  } finally {
    const userIds = users.map((entry) => entry.id);
    const profileIds = profiles.map((entry) => entry.id);
    await prisma.studentProgressionDecision.deleteMany({ where: { decidedBy: { in: userIds } } });
    await prisma.academicProgressionRule.deleteMany({ where: { programmeId: { in: programmes.map((entry) => entry.id) } } });
    if (score) await prisma.courseResultEntry.delete({ where: { id: score.id } });
    if (batch) await prisma.courseResultBatch.delete({ where: { id: batch.id } });
    if (registrationItem) await prisma.courseRegistrationItem.delete({ where: { id: registrationItem.id } });
    if (registration) await prisma.courseRegistration.delete({ where: { id: registration.id } });
    if (course) await prisma.academicCourse.delete({ where: { id: course.id } });
    await prisma.studentEnrolment.deleteMany({ where: { studentId: { in: profileIds } } });
    await prisma.studentProfile.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.application.deleteMany({ where: { id: { in: applications.map((entry) => entry.id) } } });
    await prisma.academicAppointment.deleteMany({ where: { staffId: { in: userIds } } });
    await prisma.academicProgramme.deleteMany({ where: { id: { in: programmes.map((entry) => entry.id) } } });
    await prisma.academicDepartment.deleteMany({ where: { id: { in: departments.map((entry) => entry.id) } } });
    await prisma.academicSession.deleteMany({ where: { id: { in: sessions.map((entry) => entry.id) } } });
    await prisma.academicLevel.deleteMany({ where: { id: { in: levels.map((entry) => entry.id) } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
});
