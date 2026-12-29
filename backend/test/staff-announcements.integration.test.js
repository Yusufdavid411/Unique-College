import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";

test("announcement audiences, publication snapshots and staff inbox receipts remain private and correctly scoped", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  const tag = "Fixture " + crypto.randomUUID().slice(0, 10);
  const users = [], departments = [], programmes = [], applications = [], roleIds = [], announcementIds = [];
  let session, level;
  const passwordHash = await bcrypt.hash("FixtureNoticePassword2027!", 4);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const token = user => jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret);
  const call = (path, user, method = "GET", body) => fetch(base + path, { method, headers: { ...(user ? { Authorization: "Bearer " + token(user) } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  async function data(response) {
    assert.ok(response.ok, response.ok ? "" : `HTTP ${response.status}: ${await response.text()}`);
    return (await response.json()).data;
  }
  async function makeUser(role, name) {
    const record = await prisma.user.create({ data: { role, name: tag + " " + name, email: crypto.randomUUID() + "@fixture.invalid", passwordHash } });
    users.push(record.id); return record;
  }
  async function makeDepartment(label) {
    const record = await prisma.academicDepartment.create({ data: { code: crypto.randomUUID().slice(0, 10), name: tag + " " + label } });
    departments.push(record.id); return record;
  }
  async function makeStudent(label, department, admin) {
    const user = await makeUser("STUDENT", label);
    const application = await prisma.application.create({ data: { applicantId: user.id, fullName: user.name, email: user.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: crypto.randomUUID() } });
    applications.push(application.id);
    const profile = await prisma.studentProfile.create({ data: { userId: user.id, applicationId: application.id } });
    const programme = await prisma.academicProgramme.create({ data: { code: crypto.randomUUID().slice(0, 10), name: tag + " programme", departmentId: department.id } });
    programmes.push(programme.id);
    await prisma.studentEnrolment.create({ data: { studentId: profile.id, sessionId: session.id, programmeId: programme.id, levelId: level.id, assignedBy: admin.id, status: "CONFIRMED", confirmedAt: new Date() } });
    return user;
  }
  async function grant(user, name, permissions) {
    const role = await prisma.accessRole.create({ data: { name: tag + " " + name, permissions } });
    roleIds.push(role.id);
    await prisma.userRoleAssignment.create({ data: { userId: user.id, roleId: role.id } });
    return role;
  }
  async function publish(actor, suffix, audience, targetId = null, isPublished = true) {
    const item = await data(await call("/announcements", actor, "POST", { title: tag + " " + suffix, body: "Synthetic content only.", isPublished, audience, targetId }));
    announcementIds.push(item.id); return item;
  }
  async function staffInbox(actor) {
    const result = await data(await call("/announcements/staff/inbox", actor));
    return result.items.filter(row => row.title.startsWith(tag));
  }
  async function studentInbox(actor) {
    const result = await data(await call("/student/announcements", actor));
    return result.items.filter(row => row.title.startsWith(tag));
  }
  const includes = (rows, item) => rows.some(row => row.id === item.id);

  try {
    const admin = await makeUser("ADMIN", "admin");
    const hodA = await makeUser("STAFF", "HOD A");
    const hodB = await makeUser("STAFF", "HOD B");
    const memberA = await makeUser("STAFF", "member A");
    const memberB = await makeUser("STAFF", "member B");
    const examiner = await makeUser("STAFF", "exam officer");
    const generalExaminer = await makeUser("STAFF", "general exam officer");
    const newHod = await makeUser("STAFF", "future HOD");
    const delegated = await makeUser("STAFF", "delegated publisher");
    const deptA = await makeDepartment("Department A");
    const deptB = await makeDepartment("Department B");
    const oldHod = await prisma.academicAppointment.create({ data: { staffId: hodA.id, departmentId: deptA.id, responsibility: "HOD", assignedBy: admin.id } });
    await prisma.academicAppointment.create({ data: { staffId: hodB.id, departmentId: deptB.id, responsibility: "HOD", assignedBy: admin.id } });
    await prisma.academicAppointment.create({ data: { staffId: examiner.id, departmentId: deptA.id, responsibility: "DEPARTMENT_EXAM_OFFICER", assignedBy: admin.id } });
    await prisma.academicAppointment.create({ data: { staffId: generalExaminer.id, departmentId: null, responsibility: "GENERAL_EXAM_OFFICER", assignedBy: admin.id } });
    await prisma.departmentStaffMembership.create({ data: { staffId: memberA.id, departmentId: deptA.id, assignedBy: admin.id, position: "Staff member" } });
    await prisma.departmentStaffMembership.create({ data: { staffId: memberB.id, departmentId: deptB.id, assignedBy: admin.id, position: "Staff member" } });
    const custom = await grant(memberA, "custom role", ["students.read"]);
    await grant(delegated, "student publishing", ["announcements.manage"]);
    session = await prisma.academicSession.create({ data: { name: tag, startsAt: new Date("2026-01-01"), endsAt: new Date("2027-12-31") } });
    level = await prisma.academicLevel.create({ data: { code: crypto.randomUUID().slice(0, 10), name: tag } });
    const studentA = await makeStudent("student A", deptA, admin);
    const studentB = await makeStudent("student B", deptB, admin);
    const legacy = await prisma.studentAnnouncement.create({ data: { title: tag + " legacy", body: "Legacy student-only notice.", isPublished: true, publishedAt: new Date() } });
    announcementIds.push(legacy.id);
    assert.equal(legacy.audience, "STUDENTS");

    const broadStaff = await publish(admin, "staff wide", "STAFF");
    const broadBoth = await publish(admin, "everyone", "BOTH");
    const studentsOnly = await publish(delegated, "students only", "STUDENTS");
    const aStaff = await publish(admin, "Department A staff", "DEPARTMENT_STAFF", deptA.id);
    const aStudents = await publish(admin, "Department A students", "DEPARTMENT_STUDENTS", deptA.id);
    const aBoth = await publish(admin, "Department A both", "DEPARTMENT_BOTH", deptA.id);
    const hods = await publish(admin, "HOD audience", "HODS");
    const exams = await publish(admin, "exam audience", "DEPARTMENT_EXAM_OFFICERS");
    const generalExams = await publish(admin, "general exam audience", "GENERAL_EXAM_OFFICERS");
    const customOnly = await publish(admin, "permission audience", "CUSTOM_ROLE", custom.id);
    const staffPersonal = await publish(admin, "personal staff", "INDIVIDUAL_STAFF", memberA.id);
    const studentPersonal = await publish(admin, "personal student", "INDIVIDUAL_STUDENT", studentB.id);
    const privateDraft = await publish(admin, "staff draft", "STAFF", null, false);
    const deptNoticeA = await data(await call("/department-staff/notices", hodA, "POST", { departmentId: deptA.id, title: tag + " HOD A notice", body: "Private Department A notice." }));
    const deptNoticeB = await data(await call("/department-staff/notices", hodB, "POST", { departmentId: deptB.id, title: tag + " HOD B notice", body: "Private Department B notice." }));

    assert.equal((await call("/announcements/staff/inbox", null)).status, 401);
    assert.equal((await call("/announcements/staff/inbox", studentA)).status, 403);
    assert.equal((await call("/announcements", memberA)).status, 403);
    assert.equal((await call("/announcements/recipient-options?audience=INDIVIDUAL_STAFF&search=member", delegated)).status, 403);
    assert.equal((await call("/announcements", delegated, "POST", { title: tag + " forbidden", body: "Must not be broadcast", isPublished: true, audience: "STAFF" })).status, 403);
    assert.equal((await call("/announcements/" + broadStaff.id, delegated, "PATCH", { title: tag + " forbidden", body: "Must not edit", isPublished: true, audience: "STUDENTS", version: broadStaff.updatedAt })).status, 404);
    const delegatedList = await data(await call("/announcements", delegated));
    assert.ok(delegatedList.items.every(item => item.audience === "STUDENTS"));
    assert.equal((await call("/announcements/" + broadStaff.id, admin, "PATCH", { title: broadStaff.title, body: broadStaff.body, isPublished: true, audience: "BOTH", version: broadStaff.updatedAt })).status, 409);

    const recipientOptions = await data(await call("/announcements/recipient-options?audience=INDIVIDUAL_STAFF&search=" + encodeURIComponent(memberA.email), admin));
    assert.deepEqual(recipientOptions.items.map(item => item.id), [memberA.id]);
    const studentOptions = await data(await call("/announcements/recipient-options?audience=INDIVIDUAL_STUDENT&search=" + encodeURIComponent(studentB.email), admin));
    assert.deepEqual(studentOptions.items.map(item => item.id), [studentB.id]);
    assert.equal((await data(await call("/announcements/recipient-options?audience=INDIVIDUAL_STAFF&search=A", admin))).searchRequired, true);

    const a = await staffInbox(memberA), b = await staffInbox(memberB);
    for (const required of [broadStaff, broadBoth, aStaff, aBoth, customOnly, staffPersonal, deptNoticeA]) assert.ok(includes(a, required), required.title);
    for (const forbidden of [legacy, studentsOnly, aStudents, hods, exams, generalExams, studentPersonal, privateDraft, deptNoticeB]) assert.equal(includes(a, forbidden), false, forbidden.title);
    for (const required of [broadStaff, broadBoth, deptNoticeB]) assert.ok(includes(b, required), required.title);
    for (const forbidden of [deptNoticeA, aStaff, aBoth, customOnly, staffPersonal]) assert.equal(includes(b, forbidden), false);
    assert.ok(includes(await staffInbox(hodA), hods));
    assert.ok(includes(await staffInbox(hodB), hods));
    assert.ok(includes(await staffInbox(examiner), exams));
    assert.equal(includes(await staffInbox(examiner), generalExams), false);
    assert.ok(includes(await staffInbox(generalExaminer), generalExams));
    assert.equal(includes(await staffInbox(generalExaminer), exams), false);
    assert.equal(includes(await staffInbox(newHod), hods), false);

    const sa = await studentInbox(studentA), sb = await studentInbox(studentB);
    for (const required of [legacy, broadBoth, studentsOnly, aStudents, aBoth]) assert.ok(includes(sa, required), required.title);
    for (const forbidden of [broadStaff, aStaff, staffPersonal, studentPersonal, deptNoticeA]) assert.equal(includes(sa, forbidden), false);
    assert.ok(includes(sb, studentPersonal));
    assert.equal(includes(sb, aStudents), false);
    assert.equal(includes(sb, aBoth), false);
    assert.equal((await call("/student/announcements/" + studentPersonal.id, studentA)).status, 404);
    assert.equal((await call("/student/announcements/" + staffPersonal.id, studentB)).status, 404);
    const detail = await data(await call("/student/announcements/" + studentPersonal.id, studentB));
    assert.deepEqual(Object.keys(detail).sort(), ["body", "id", "publishedAt", "title"]);

    // Read receipt is per user, audience checked, stale version rejected.
    const initialCount = (await data(await call("/announcements/staff/unread-count", memberA))).unreadCount;
    const otherCount = (await data(await call("/announcements/staff/unread-count", memberB))).unreadCount;
    const broad = a.find(item => item.id === broadStaff.id);
    const department = a.find(item => item.id === deptNoticeA.id);
    await data(await call("/announcements/staff/read", memberA, "POST", { source: broad.source, id: broad.id, version: broad.version }));
    await data(await call("/announcements/staff/read", memberA, "POST", { source: department.source, id: department.id, version: department.version }));
    await data(await call("/announcements/staff/read", memberA, "POST", { source: department.source, id: department.id, version: department.version }));
    assert.equal((await data(await call("/announcements/staff/unread-count", memberA))).unreadCount, initialCount - 2);
    assert.equal((await data(await call("/announcements/staff/unread-count", memberB))).unreadCount, otherCount);
    assert.equal((await call("/announcements/staff/read", memberB, "POST", { source: "DEPARTMENT", id: deptNoticeA.id, version: department.version })).status, 404);
    assert.equal((await call("/announcements/staff/read", memberB, "POST", { source: "GENERAL", id: staffPersonal.id, version: a.find(item => item.id === staffPersonal.id).version })).status, 404);
    const marked = await staffInbox(memberA);
    assert.ok(marked.find(item => item.id === broad.id).isRead);
    assert.ok(marked.find(item => item.id === department.id).isRead);
    await data(await call("/announcements/" + broadStaff.id, admin, "PATCH", { title: broadStaff.title, body: "Edited synthetic content.", isPublished: true, audience: "STAFF", version: broadStaff.updatedAt }));
    assert.equal((await call("/announcements/staff/read", memberA, "POST", { source: "GENERAL", id: broad.id, version: broad.version })).status, 409);
    assert.equal((await data(await call("/announcements/staff/unread-count", memberA))).unreadCount, initialCount - 1);

    // Target snapshots do not expand to a later office holder. Current HOD
    // notices remain live-department scoped; revocation is effective next read.
    await prisma.academicAppointment.update({ where: { id: oldHod.id }, data: { isActive: false, endedAt: new Date() } });
    await prisma.academicAppointment.create({ data: { staffId: newHod.id, departmentId: deptA.id, responsibility: "HOD", assignedBy: admin.id } });
    assert.equal(includes(await staffInbox(newHod), hods), false);
    assert.ok(includes(await staffInbox(newHod), deptNoticeA));
    assert.equal(includes(await staffInbox(hodA), deptNoticeA), false);
    assert.equal((await call("/announcements/staff/read", hodA, "POST", { source: "DEPARTMENT", id: deptNoticeA.id, version: deptNoticeA.createdAt })).status, 404);

    const tie = new Date(Date.now() + 1000);
    for (let index = 0; index < 16; index++) {
      const row = await prisma.studentAnnouncement.create({ data: { title: tag + " tied general " + index, body: "Pagination test.", isPublished: true, audience: "STAFF", publishedAt: tie } });
      announcementIds.push(row.id);
      await prisma.departmentStaffNotice.create({ data: { departmentId: deptA.id, senderId: newHod.id, senderName: newHod.name, title: tag + " tied department " + index, body: "Pagination test.", createdAt: tie } });
    }
    const first = await data(await call("/announcements/staff/inbox", memberA));
    const next = await data(await call("/announcements/staff/inbox?cursor=" + encodeURIComponent(first.nextCursor), memberA));
    assert.equal(first.items.length, 25);
    const keys = [...first.items, ...next.items].map(item => item.source + item.id);
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(first.nextCursor);
    assert.equal((await call("/announcements/staff/inbox?cursor=not-valid", memberA)).status, 422);
  } finally {
    await prisma.studentAnnouncement.deleteMany({ where: { id: { in: announcementIds } } });
    await prisma.departmentStaffNotice.deleteMany({ where: { senderId: { in: users } } });
    await prisma.academicAppointment.deleteMany({ where: { staffId: { in: users } } });
    await prisma.departmentStaffMembership.deleteMany({ where: { staffId: { in: users } } });
    await prisma.studentEnrolment.deleteMany({ where: { programmeId: { in: programmes } } });
    await prisma.studentProfile.deleteMany({ where: { userId: { in: users } } });
    await prisma.application.deleteMany({ where: { id: { in: applications } } });
    await prisma.academicProgramme.deleteMany({ where: { id: { in: programmes } } });
    if (session) await prisma.academicSession.delete({ where: { id: session.id } });
    if (level) await prisma.academicLevel.delete({ where: { id: level.id } });
    await prisma.academicDepartment.deleteMany({ where: { id: { in: departments } } });
    await prisma.userRoleAssignment.deleteMany({ where: { userId: { in: users } } });
    await prisma.accessRole.deleteMany({ where: { id: { in: roleIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
  }
});
