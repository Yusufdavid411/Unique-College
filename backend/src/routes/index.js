import studentProgressionRoutes from "./studentProgressionRoutes.js";
import { Router } from "express";
import academicWorkRoutes from "./academicWorkRoutes.js";
import academicFlowRoutes from "./academicFlowRoutes.js";
import academicRecordsRoutes from "./academicRecordsRoutes.js";
import graduationClearanceRoutes from "./graduationClearanceRoutes.js";
import teachingRoutes from "./teachingRoutes.js";
import departmentStudentRoutes from "./departmentStudentRoutes.js";
import timetableRoutes from "./timetableRoutes.js";
import hostelRoutes from "./hostelRoutes.js";
import reportingRoutes from "./reportingRoutes.js";
import cbtRoutes from "./cbtRoutes.js";
import staffRoutes from "./staffRoutes.js";
import staffAssignmentRoutes from "./staffAssignmentRoutes.js";
import departmentStaffRoutes from "./departmentStaffRoutes.js";
import { prisma } from "../config/prisma.js";
import applicationRoutes from "./applicationRoutes.js";
import applicantRoutes from "./applicantRoutes.js";
import authRoutes from "./authRoutes.js";
import contactRoutes from "./contactRoutes.js";
import dashboardRoutes from "./dashboardRoutes.js";
import galleryRoutes from "./galleryRoutes.js";
import leadershipRoutes from "./leadershipRoutes.js";
import newsRoutes from "./newsRoutes.js";
import settingsRoutes from "./settingsRoutes.js";
import roleRoutes from "./roleRoutes.js";
import auditRoutes from "./auditRoutes.js";
import fileRoutes from "./fileRoutes.js";
import eventRoutes from "./eventRoutes.js";
import userRoutes from "./userRoutes.js";
import recordRoutes from "./recordRoutes.js";
import paymentGatewayRoutes from "./paymentGatewayRoutes.js";
import schoolFeeRoutes from "./schoolFeeRoutes.js";
import analyticsRoutes from "./analyticsRoutes.js";
import studentRoutes from "./studentRoutes.js";
import screeningRoutes from "./screeningRoutes.js";
import maintenanceRoutes from "./maintenanceRoutes.js";
import schoolFormRoutes from "./schoolFormRoutes.js";
import studentPortalRoutes from "./studentPortalRoutes.js";
import academicRoutes from "./academicRoutes.js";
import announcementRoutes from "./announcementRoutes.js";

const router = Router();

router.get("/health", (req, res) => {
  res.json({ success: true, message: "Unique College API is healthy" });
});

router.get("/health/db", async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, message: "Unique College database is healthy" });
  } catch (error) {
    next(error);
  }
});

router.use("/auth", authRoutes);
router.use("/staff", staffRoutes);
router.use("/staff-assignments", staffAssignmentRoutes);
router.use("/department-staff", departmentStaffRoutes);
router.use("/applications", applicationRoutes);
router.use("/applicant", applicantRoutes);
router.use("/contacts", contactRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/gallery", galleryRoutes);
router.use("/leadership", leadershipRoutes);
router.use("/news", newsRoutes);
router.use("/settings", settingsRoutes);
router.use("/roles", roleRoutes);
router.use("/audit", auditRoutes);
router.use("/files", fileRoutes);
router.use("/events", eventRoutes);
router.use("/users", userRoutes);
router.use("/students", studentRoutes);
router.use("/screening", screeningRoutes);
router.use("/maintenance", maintenanceRoutes);
router.use("/school-forms", schoolFormRoutes);
router.use("/student", studentPortalRoutes);
router.use("/academic", academicRoutes);
router.use("/academic-work", academicWorkRoutes);
router.use("/academic-flow", academicFlowRoutes);
router.use("/academic-records", academicRecordsRoutes);
router.use("/graduation-clearance", graduationClearanceRoutes);
router.use("/teaching", teachingRoutes);
router.use("/department-students", departmentStudentRoutes);
router.use("/progression",studentProgressionRoutes);
router.use("/timetable", timetableRoutes);
router.use("/hostels", hostelRoutes);
router.use("/reporting", reportingRoutes);
router.use("/cbt", cbtRoutes);
router.use("/announcements", announcementRoutes);
router.use("/records", recordRoutes);
router.use("/payments/flutterwave", paymentGatewayRoutes);
router.use("/school-fees", schoolFeeRoutes);
router.use("/analytics", analyticsRoutes);

export default router;
