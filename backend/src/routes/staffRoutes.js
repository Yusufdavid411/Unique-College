import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole, requirePermission } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { toPublicUser } from "../services/authService.js";
import { assignedStudentScope, staffEnrolmentSelection } from "../services/staffRecords.js";
import { hasPermission } from "../services/permissions.js";
import { departmentStaffAccess } from "../services/departmentStaff.js";

const router = Router();
router.use(requireAuth, requireRole("STAFF"), (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.get("/me", asyncHandler(async (req, res) => {
  const canAdvise = hasPermission(req.user, "advisees.read");
  const [studentCount, appointments, teachingCount, departments] = await Promise.all([
    canAdvise ? prisma.staffStudentAssignment.count({ where: assignedStudentScope(req.user.id) }) : 0,
    prisma.academicAppointment.findMany({ where: { staffId: req.user.id, isActive: true, OR: [{ responsibility: "GENERAL_EXAM_OFFICER", departmentId: null }, { department: { isActive: true } }] },
      select: { responsibility: true, department: { select: { id: true, name: true } } } }),
    prisma.teachingAssignment.count({ where: { staffId: req.user.id, isActive: true, course: { published: true, department: { isActive: true }, programme: { isActive: true }, session: { isActive: true }, level: { isActive: true } } } }),
    departmentStaffAccess(prisma, req.user)
  ]);
  const heads = departments.length ? await prisma.academicAppointment.findMany({
    where: { responsibility: "HOD", isActive: true, departmentId: { in: departments.map(d => d.id) }, department: { isActive: true }, staff: { role: "STAFF", isActive: true } },
    select: { departmentId: true, staff: { select: { name: true } } }
  }) : [];
  const headByDepartment = new Map(heads.map(head => [head.departmentId, head.staff.name]));
  const duties = await prisma.departmentStaffDuty.findMany({
    where: { staffId: req.user.id, endedAt: null, departmentId: { in: departments.map(d => d.id) } },
    select: { id: true, title: true, department: { select: { id: true, name: true } } }, orderBy: { assignedAt: "desc" }
  });
  const departmentHead = appointments.some((item) => item.responsibility === "HOD");
  ok(res, { user: toPublicUser(req.user), studentCount, teachingCount, appointments, departments: departments.map(d => ({ ...d, headName: headByDepartment.get(d.id) || null })), duties,
    capabilities: { academic: appointments.length > 0, teaching: departmentHead || teachingCount > 0, departmentStudents: departmentHead, departmentStaff: departments.length > 0, departmentTimetable: departments.some(d => d.member), advising: canAdvise } });
}));
router.get("/students", requirePermission("advisees.read"), asyncHandler(async (req, res) => {
  const { page } = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).parse(req.query);
  const where = assignedStudentScope(req.user.id);
  const [students, total] = await prisma.$transaction([
    prisma.staffStudentAssignment.findMany({ where, select: { id: true, enrolment: { select: staffEnrolmentSelection } }, orderBy: { id: "asc" }, take: 25, skip: (page - 1) * 25 }),
    prisma.staffStudentAssignment.count({ where })
  ]);
  ok(res, { students, total, page });
}));
router.get("/students/:id", requirePermission("advisees.read"), asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const record = await prisma.staffStudentAssignment.findFirst({ where: { id, ...assignedStudentScope(req.user.id) }, select: { id: true, enrolment: { select: staffEnrolmentSelection } } });
  if (!record) return res.status(404).json({ success: false, message: "Student assignment not found." });
  ok(res, record);
}));
export default router;
