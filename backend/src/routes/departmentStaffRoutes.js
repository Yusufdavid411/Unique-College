import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid } from "../services/academicFlow.js";
import { departmentStaffAccess, departmentTeam } from "../services/departmentStaff.js";
import { departmentCourseAccess } from "../services/academicResponsibilities.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN", "STAFF"), (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const txOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => { const d = new Date(s + "T00:00:00Z"); return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s; });
const noticeData = z.object({ departmentId: uuid, title: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(4000), timetableFrom: date.optional(), timetableThrough: date.optional() }).strict().refine(({ timetableFrom: a, timetableThrough: b }) => (!a && !b) || (a && b && b >= a && +new Date(b) - +new Date(a) < 366 * 86400000), "Choose a timetable range of up to 366 days.");
const membershipData = z.object({ departmentId: uuid, staffId: uuid, position: z.string().trim().min(1).max(100) }).strict();
const noticeSelect = { id: true, title: true, body: true, senderName: true, createdAt: true, timetableFrom: true, timetableThrough: true };

router.get("/options", asyncHandler(async (req,res) => {
  const departments = await departmentStaffAccess(prisma, req.user);
  // Search accounts via existing admin-only user directory to avoid copying private emails here.
  ok(res, { departments });
}));
router.get("/staff-options", requireRole("ADMIN"), asyncHandler(async (req,res) => {
  const { search } = z.object({ search: z.string().trim().max(100).default("") }).strict().parse(req.query);
  const users = await prisma.user.findMany({ where: { role: "STAFF", isActive: true, ...(search ? { name: { contains: search, mode: "insensitive" } } : {}) }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 101 });
  ok(res, { staff: users.slice(0,100), truncated: users.length > 100 });
}));
router.get("/", asyncHandler(async (req,res) => {
  const { departmentId, page } = z.object({ departmentId: uuid, page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().parse(req.query);
  const department = (await departmentStaffAccess(prisma, req.user)).find(d => d.id === departmentId);
  if (!department) throw fail("Department not assigned to you.",403);
  const where = { departmentId };
  const [notices, total, team] = await Promise.all([
    prisma.departmentStaffNotice.findMany({ where, select: noticeSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.departmentStaffNotice.count({ where }),
    department.canManage ? departmentTeam(prisma, departmentId) : []
  ]);
  ok(res, { department, notices, total, page, team });
}));
router.post("/memberships", requireRole("ADMIN"), asyncHandler(async (req,res) => {
  const data = membershipData.parse(req.body);
  const created = await auditedMutation(prisma, { actorId: req.user.id, action: "department_staff.assigned", targetType: "department_staff_membership" }, async db => {
    const [staff, department] = await Promise.all([
      db.user.findUnique({ where: { id: data.staffId }, select: { role: true, isActive: true } }),
      db.academicDepartment.findUnique({ where: { id: data.departmentId }, select: { isActive: true } })
    ]);
    if (staff?.role !== "STAFF" || !staff.isActive || !department?.isActive) throw fail("Choose active staff and an active department.",422);
    if (await db.departmentStaffMembership.findFirst({ where: { departmentId: data.departmentId, staffId: data.staffId, endedAt: null } })) throw fail("This staff member already has an active department assignment.",409);
    return db.departmentStaffMembership.create({ data: { ...data, assignedBy: req.user.id }, select: { id: true } });
  },txOptions);
  ok(res, created, "Department staff assigned.");
}));
router.put("/memberships/:id", requireRole("ADMIN"), asyncHandler(async (req,res) => {
  const id = uuid.parse(req.params.id);
  const { position } = z.object({ position: z.string().trim().min(1).max(100) }).strict().parse(req.body);
  const changed = await auditedMutation(prisma, { actorId: req.user.id, action: "department_staff.position_changed", targetType: "department_staff_membership" }, async db => {
    const current = await db.departmentStaffMembership.findFirst({ where: { id, endedAt: null, staff: { role: "STAFF", isActive: true }, department: { isActive: true } } });
    if (!current) throw fail("Active department assignment not found. Refresh before editing.", 404);
    if (current.position === position) throw fail("This position is unchanged.", 422);
    const now = new Date();
    await db.departmentStaffMembership.update({ where: { id }, data: { endedAt: now, endedBy: req.user.id } });
    return db.departmentStaffMembership.create({ data: { departmentId: current.departmentId, staffId: current.staffId, position, assignedBy: req.user.id, assignedAt: now }, select: { id: true } });
  }, txOptions);
  ok(res, changed, "Department position updated. Staff login and previous assignment history are retained.");
}));
router.delete("/memberships/:id", requireRole("ADMIN"), asyncHandler(async (req,res) => {
  const id = uuid.parse(req.params.id);
  const ended = await auditedMutation(prisma, { actorId: req.user.id, action: "department_staff.ended", targetType: "department_staff_membership" }, async db => {
    const row = await db.departmentStaffMembership.findFirst({ where: { id, endedAt: null } });
    if (!row) throw fail("Active department assignment not found.",404);
    return db.departmentStaffMembership.update({ where: { id }, data: { endedAt: new Date(), endedBy: req.user.id }, select: { id: true } });
  },txOptions);
  ok(res, ended, "Department staff assignment ended.");
}));
router.post("/notices", asyncHandler(async (req,res) => {
  const data = noticeData.parse(req.body);
  const notice = await auditedMutation(prisma, { actorId: req.user.id, action: "department_staff.notice_published", targetType: "department_staff_notice" }, async db => {
    if (!await departmentCourseAccess(db, req.user, data.departmentId) ||
        !(await db.academicDepartment.findUnique({ where: { id: data.departmentId }, select: { isActive: true } }))?.isActive) throw fail("Only this department’s active HOD or an administrator may post staff notices.",403);
    const sender = await db.user.findUnique({ where: { id: req.user.id }, select: { name: true, role: true, isActive: true } });
    if (!sender?.isActive || !["ADMIN","STAFF"].includes(sender.role)) throw fail("An active staff account is required.",403);
    return db.departmentStaffNotice.create({ data: { ...data, senderId: req.user.id, senderName: sender.name }, select: noticeSelect });
  }, txOptions);
  ok(res, notice, "Department notice posted.");
}));

export default router;
