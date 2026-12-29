import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { uuid, versionSchema } from "../services/academicFlow.js";
import { listClearance, clearGraduate } from "../services/graduationClearance.js";

const router = Router();
router.use(requireAuth, requireRole("ADMIN"), (req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const basis = z.string().trim().min(5).max(1000);
router.get("/", asyncHandler(async (req,res) => {
  const filters = z.object({
    sessionId: uuid, departmentId: uuid.optional(), levelId: uuid.optional(),
    search: z.string().trim().max(100).default(""),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    view: z.enum(["candidates","cleared","legacy"]).default("candidates")
  }).strict().parse(req.query);
  ok(res, await listClearance(prisma, filters));
}));
router.post("/", asyncHandler(async (req,res) => {
  const input = z.object({
    enrolmentId: uuid, studentId: uuid, programmeId: uuid, sessionId: uuid, departmentId: uuid, levelId: uuid,
    enrolmentVersion: z.string().datetime(), recordVersion: versionSchema,
    qualification: z.string().trim().min(2).max(150), completionDate: z.string().date(), reviewBasis: basis,
    reviewNote: basis, confirmed: z.literal(true)
  }).strict().parse(req.body);
  const result = await auditedMutation(prisma, {
    actorId: req.user.id, action: "completion.cleared", targetType: "completion_record"
  }, database => clearGraduate(database, req.user.id, input), { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  ok(res, { id: result.id, status: result.status, completionSessionId: result.completionSessionId });
}));
export default router;
