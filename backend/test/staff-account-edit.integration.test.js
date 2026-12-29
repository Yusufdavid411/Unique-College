import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";

test("admin can correct the same staff identity while directory displays current roles and preserves all assignments", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  const tag = crypto.randomUUID().slice(0, 12);
  const users = [];
  const roles = [];
  const departments = [];
  let programme, session, level, course;
  const password = "FixturePassword2027";
  const passwordHash = await bcrypt.hash(password, 4);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const signed = user => jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret);
  async function call(path, token, method = "GET", body) {
    return fetch(base + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  async function data(response) {
    assert.ok(response.ok, response.ok ? "" : `HTTP ${response.status}: ${await response.text()}`);
    return (await response.json()).data;
  }
  async function user(role, label) {
    const created = await prisma.user.create({ data: { role, name: `Fixture ${tag} ${label}`, email: `${tag}-${label}@fixture.invalid`, passwordHash } });
    users.push(created.id);
    return created;
  }
  async function department(label) {
    const created = await prisma.academicDepartment.create({ data: { code: tag + label, name: "Fixture " + tag + " " + label } });
    departments.push(created.id);
    return created;
  }
  try {
    const admin = await user("ADMIN", "admin");
    const staff = await user("STAFF", "staff");
    const delegated = await user("STAFF", "delegated");
    const existing = await user("STAFF", "existing");
    const adminToken = signed(admin);
    const delegatedToken = signed(delegated);
    for (const [person, roleName, permissions] of [[staff, "Academic adviser fixture", ["students.read"]], [delegated, "User manager fixture", ["users.manage"]]]) {
      const role = await prisma.accessRole.create({ data: { name: tag + " " + roleName, permissions } });
      roles.push(role.id);
      await prisma.userRoleAssignment.create({ data: { userId: person.id, roleId: role.id } });
    }
    const currentDepartment = await department("current");
    const oldDepartment = await department("ended");
    const appointment = await prisma.academicAppointment.create({ data: { staffId: staff.id, departmentId: currentDepartment.id, responsibility: "HOD", assignedBy: admin.id } });
    await prisma.academicAppointment.create({ data: { staffId: staff.id, departmentId: oldDepartment.id, responsibility: "HOD", assignedBy: admin.id, isActive: false, endedAt: new Date() } });
    const membership = await prisma.departmentStaffMembership.create({ data: { staffId: staff.id, departmentId: currentDepartment.id, position: "Senior Lecturer", assignedBy: admin.id } });
    await prisma.departmentStaffMembership.create({ data: { staffId: staff.id, departmentId: oldDepartment.id, position: "Former role", assignedBy: admin.id, assignedAt: new Date(Date.now() - 60000), endedAt: new Date(), endedBy: admin.id } });
    programme = await prisma.academicProgramme.create({ data: { code: tag + "prog", name: "Fixture programme", departmentId: currentDepartment.id } });
    session = await prisma.academicSession.create({ data: { name: tag + " session", startsAt: new Date("2026-01-01"), endsAt: new Date("2027-12-31") } });
    level = await prisma.academicLevel.create({ data: { code: tag + "L", name: "Fixture level" } });
    course = await prisma.academicCourse.create({ data: { departmentId: currentDepartment.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, semester: 1, code: "TEST301", title: "Fixture course", creditUnits: 2, category: "CORE", published: true, createdBy: admin.id } });
    const teaching = await prisma.teachingAssignment.create({ data: { staffId: staff.id, courseId: course.id, assignedBy: admin.id, isActive: true } });
    const reset = await prisma.passwordReset.create({ data: { userId: staff.id, tokenHash: crypto.randomBytes(32).toString("hex"), sessionVersion: staff.sessionVersion, expiresAt: new Date(Date.now() + 600000) } });

    assert.equal((await call("/users", null)).status, 401);
    assert.equal((await call("/users", signed(staff))).status, 403);
    const list = await data(await call("/users?search=" + encodeURIComponent(currentDepartment.name), adminToken));
    const row = list.users.find(person => person.id === staff.id);
    assert.ok(row);
    assert.equal(row.passwordHash, undefined);
    assert.deepEqual(row.academicAppointments.map(item => item.id), [appointment.id]);
    assert.deepEqual(row.departmentMemberships.map(item => item.id), [membership.id]);
    assert.equal(row.teachingAssignments[0].course.department.id, currentDepartment.id);
    assert.equal(row.roleAssignments.length, 1);
    assert.equal(row.academicAppointments[0].department.name, currentDepartment.name);
    assert.equal(row.departmentMemberships[0].position, "Senior Lecturer");
    assert.equal((await data(await call("/users?search=HOD", adminToken))).users.some(person => person.id === staff.id), true);
    assert.equal((await data(await call("/users?search=" + encodeURIComponent(oldDepartment.name), adminToken))).users.some(person => person.id === staff.id), false);
    assert.equal((await data(await call("/users?search=" + encodeURIComponent(currentDepartment.name), delegatedToken))).users.some(person => person.id === staff.id), true);

    const login = await data(await call("/auth/staff/login", null, "POST", { email: staff.email, password }));
    const oldToken = login.token;
    const patch = { name: staff.name + " corrected", email: tag + "-corrected@fixture.invalid", updatedAt: row.updatedAt };
    assert.equal((await call("/users/" + staff.id, delegatedToken, "PUT", patch)).status, 403);
    assert.equal((await call("/users/" + staff.id, signed(staff), "PUT", patch)).status, 403);
    assert.equal((await call("/users/" + admin.id, adminToken, "PUT", patch)).status, 404);
    assert.equal((await call("/users/" + staff.id, adminToken, "PUT", { ...patch, role: "ADMIN" })).status, 422);
    assert.equal((await call("/users/" + staff.id, adminToken, "PUT", { ...patch, email: "invalid-email" })).status, 422);
    assert.equal((await call("/users/" + staff.id, adminToken, "PUT", { ...patch, email: existing.email })).status, 409);
    const saved = await data(await call("/users/" + staff.id, adminToken, "PUT", patch));
    assert.equal(saved.id, staff.id);
    assert.equal(saved.name, patch.name);
    assert.equal(saved.email, patch.email);
    assert.equal(saved.role, "STAFF");
    assert.equal(saved.academicAppointments[0].id, appointment.id);
    assert.equal(saved.departmentMemberships[0].id, membership.id);
    assert.equal(saved.teachingAssignments[0].course.department.id, currentDepartment.id);
    assert.equal(saved.roleAssignments[0].role.id, roles[0]);
    const persisted = await prisma.user.findUnique({ where: { id: staff.id } });
    assert.equal(persisted.passwordHash, passwordHash);
    assert.equal(persisted.sessionVersion, staff.sessionVersion + 1);
    assert.equal(await prisma.passwordReset.findUnique({ where: { userId: reset.userId } }), null);
    assert.equal(await prisma.teachingAssignment.count({ where: { id: teaching.id, isActive: true } }), 1);
    assert.equal(await prisma.academicAppointment.count({ where: { staffId: staff.id } }), 2);
    assert.equal(await prisma.departmentStaffMembership.count({ where: { staffId: staff.id } }), 2);
    assert.equal(await prisma.auditLog.count({ where: { actorId: admin.id, targetId: staff.id, action: "staff.identity_updated" } }), 1);
    assert.equal((await call("/staff/me", oldToken)).status, 401);
    assert.equal((await call("/auth/staff/login", null, "POST", { email: staff.email, password })).status, 401);
    const newLogin = await data(await call("/auth/staff/login", null, "POST", { email: patch.email, password }));
    assert.equal((await call("/staff/me", newLogin.token)).status, 200);
    assert.equal((await call("/users/" + staff.id, adminToken, "PUT", { ...patch, name: "Stale change" })).status, 409);
  } finally {
    await prisma.passwordReset.deleteMany({ where: { userId: { in: users } } });
    await prisma.teachingAssignment.deleteMany({ where: { staffId: { in: users } } });
    if (course) await prisma.academicCourse.delete({ where: { id: course.id } });
    await prisma.academicAppointment.deleteMany({ where: { staffId: { in: users } } });
    await prisma.departmentStaffMembership.deleteMany({ where: { staffId: { in: users } } });
    if (programme) await prisma.academicProgramme.delete({ where: { id: programme.id } });
    if (session) await prisma.academicSession.delete({ where: { id: session.id } });
    if (level) await prisma.academicLevel.delete({ where: { id: level.id } });
    await prisma.academicDepartment.deleteMany({ where: { id: { in: departments } } });
    await prisma.userRoleAssignment.deleteMany({ where: { userId: { in: users } } });
    await prisma.accessRole.deleteMany({ where: { id: { in: roles } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
  }
});
