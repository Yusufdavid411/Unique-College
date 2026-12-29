import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import {
  catalogueIdSchema, publicProgrammeCatalogueKey, readPublicProgrammeCatalogue, savePublicProgramme
} from "../services/publicProgrammeCatalogue.js";

const router = Router();
router.get("/public", asyncHandler(async (_req, res) => {
  const catalogue = await readPublicProgrammeCatalogue(prisma);
  ok(res, catalogue.items.filter((record) => record.isPublished).map(({ isPublished, ...record }) => record));
}));
router.use(requireAuth, requirePermission("content.manage"));
router.get("/", asyncHandler(async (_req, res) => ok(res, await readPublicProgrammeCatalogue(prisma))));
router.post("/", asyncHandler(async (req, res) => {
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "public_programme.created", targetType: "setting", targetId: publicProgrammeCatalogueKey },
    (database) => savePublicProgramme(database, req.body), { isolationLevel: "Serializable" });
  ok(res, result, "Programme saved.");
}));
router.put("/:id", asyncHandler(async (req, res) => {
  const id = catalogueIdSchema.parse(req.params.id);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "public_programme.updated", targetType: "setting", targetId: publicProgrammeCatalogueKey },
    (database) => savePublicProgramme(database, req.body, id), { isolationLevel: "Serializable" });
  ok(res, result, "Programme saved.");
}));
export default router;
