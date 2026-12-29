import { Router } from "express";
import { z } from "zod";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireRole } from "../middleware/auth.js";
import { auditedMutation } from "../services/audit.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { academicSearch, containsSearch } from "../services/directorySearch.js";

const safeSelection = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true };
const departmentSelect = { id: true, name: true, isActive: true };
const directorySelection = {
  ...safeSelection, updatedAt: true,
  roleAssignments: { select: { role: { select: { id: true, name: true } } } },
  academicAppointments: { where: { isActive: true }, select: { id: true, responsibility: true, department: { select: departmentSelect } } },
  departmentMemberships: { where: { endedAt: null }, select: { id: true, position: true, department: { select: departmentSelect } } },
  teachingAssignments: { where: { isActive: true }, select: { course: { select: { department: { select: departmentSelect } } } } }
};
const roleLabels = { HOD: "head of department", DEPARTMENT_EXAM_OFFICER: "department exam officer", GENERAL_EXAM_OFFICER: "general exam officer" };
const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const router = Router();
router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.use(requireAuth, requirePermission("users.manage"));
router.get("/", asyncHandler(async (req, res) => {
  const { page, search } = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), search: z.string().trim().max(100).default("") }).parse(req.query);
  const match = containsSearch(search);
  const selectedRoles = Object.entries(roleLabels).filter(([code, label]) => label.includes(search.toLowerCase()) || code.toLowerCase().includes(search.toLowerCase())).map(([code]) => code);
  const where = { role: { in: ["ADMIN", "STAFF"] }, ...(search ? { OR: [
    { name: match }, { email: match },
    ...(["admin", "staff"].includes(search.toLowerCase()) ? [{ role: search.toUpperCase() }] : []),
    { roleAssignments: { some: { role: { name: match } } } },
    { staffAssignments: { some: { isActive: true, enrolment: { OR: academicSearch(match) } } } },
    { departmentMemberships: { some: { endedAt: null, OR: [{ position: match }, { department: { name: match } }] } } },
    { academicAppointments: { some: { isActive: true, OR: [{ responsibility: { in: selectedRoles } }, { department: { name: match } }] } } },
    { teachingAssignments: { some: { isActive: true, course: { OR: [{ title: match }, { code: match }, { department: { name: match } }] } } } }
  ] } : {}) };
  const [users, total] = await prisma.$transaction([prisma.user.findMany({ where, select: directorySelection, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }), prisma.user.count({ where })]);
  ok(res, { users, total, page });
}));
// Department membership grants scoped access and remains administrator-only.
router.post("/", requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const { departmentId, ...data } = z.object({
    name: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
    departmentId: z.string().uuid()
  }).strict().parse(req.body);
  const temporaryPassword = "Uc!" + crypto.randomBytes(16).toString("base64url") + "7";
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const user = await auditedMutation(prisma, { actorId: req.user.id, action: "staff.created", targetType: "user" }, async transaction => {
    const department = await transaction.academicDepartment.findFirst({ where: { id: departmentId, isActive: true }, select: { id: true } });
    if (!department) throw fail("Choose an active department before creating a staff account.", 422);
    const created = await transaction.user.create({ data: { ...data, passwordHash, role: "STAFF", mustChangePassword: false }, select: safeSelection });
    const membership = await transaction.departmentStaffMembership.create({ data: { departmentId, staffId: created.id, position: "Staff member", assignedBy: req.user.id }, select: { id: true } });
    await transaction.auditLog.create({ data: { actorId: req.user.id, action: "department_staff.assigned", targetType: "department_staff_membership", targetId: membership.id } });
    return transaction.user.findUnique({ where: { id: created.id }, select: directorySelection });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, { user, temporaryPassword }, "Staff account and department membership created. Share credentials securely.");
}));
// Correct an existing person's staff identity only. Assignments and role grants
// remain on their existing separate admin workspaces. An email is a login and
// password-recovery identity, so users.manage alone cannot edit it.
router.put("/:id", requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const { updatedAt, ...data } = z.object({
    name: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    updatedAt: z.string().datetime()
  }).strict().parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "staff.identity_updated", targetType: "user", targetId: id }, async (transaction) => {
    const current = await transaction.user.findFirst({ where: { id, role: "STAFF" } });
    if (!current) throw fail("Staff account not found. Administrator access is managed separately.", 404);
    if (current.updatedAt.toISOString() !== updatedAt) throw fail("This staff account changed. Refresh before editing.", 409);
    if (data.email === current.email && data.name === current.name) throw fail("No staff details changed.", 422);
    // Preserve the same account ID and password. Revoke old login sessions and
    // recovery links; independent academic appointments and history are untouched.
    await transaction.user.update({ where: { id }, data: { ...data, sessionVersion: { increment: 1 } } });
    await transaction.passwordReset.deleteMany({ where: { userId: id } });
    return transaction.user.findUnique({ where: { id }, select: directorySelection });
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, result, "Staff details saved. Existing password, roles and academic history are retained; staff should sign in again.");
}));
router.patch("/:id", asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const data = z.object({ isActive: z.boolean() }).parse(req.body);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: data.isActive ? "staff.activated" : "staff.deactivated", targetType: "user", targetId: id }, async (transaction) => {
    const updated = await transaction.user.updateMany({ where: { id, role: "STAFF" }, data: { isActive: data.isActive, sessionVersion: { increment: 1 } } });
    if (!updated.count) throw Object.assign(new Error("Staff account not found. Administrator access is managed separately."), { statusCode: 404 });
    return updated;
  });
  ok(res, result, "Staff access updated");
}));
export default router;
