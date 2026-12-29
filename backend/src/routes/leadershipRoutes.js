import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { imageUpload, publicUploadPath } from "../middleware/upload.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { created, ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { publicLeadershipWhere, publicLeadershipProfile, leadershipAppointmentInclude } from "../services/leadershipDirectory.js";

const router = Router();
const upload = imageUpload("leadership");
const id = z.string().uuid();
const groups = ["Executive Leadership", "Board Members", "Management Staff", "Departmental HODs"];
const fail = (message, statusCode = 422) => Object.assign(new Error(message), { statusCode });
const list = (max, length) => z.array(z.string().trim().min(1).max(length)).max(max);
const parseList = (value) => typeof value === "string" ? value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean) : value;
const checkbox = z.union([z.boolean(), z.enum(["true", "false"])]).transform((entry) => entry === true || entry === "true");
const nullableId = z.preprocess((value) => value === "" ? null : value, id.nullable());
const dataSchema = z.object({
  group: z.enum(groups), name: z.string().trim().min(2).max(180), role: z.string().trim().min(2).max(200),
  summary: z.string().trim().max(10000),
  achievements: z.preprocess(parseList, list(30, 1500)),
  sortOrder: z.coerce.number().int().min(0).max(10000), isPublished: checkbox,
  appointmentId: nullableId,
  showWelcome: checkbox, welcomeLabel: z.string().trim().max(100), welcomeTitle: z.string().trim().max(250),
  welcomeParagraphs: z.preprocess(parseList, list(20, 3000)), welcomePoints: z.preprocess(parseList, list(20, 1000))
}).strict();
const admin = [requireAuth, requireRole("ADMIN")];
const orderBy = [{ sortOrder: "asc" }, { createdAt: "asc" }];

router.get("/public", asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  const rows = await prisma.leadershipProfile.findMany({ where: publicLeadershipWhere, include: leadershipAppointmentInclude, orderBy });
  const profiles = rows.map(publicLeadershipProfile);
  ok(res, { profiles, welcome: profiles.find((item) => item.welcome) || null });
}));

router.get("/", ...admin, asyncHandler(async (req, res) => {
  const [profiles, appointments] = await Promise.all([
    prisma.leadershipProfile.findMany({ include: leadershipAppointmentInclude, orderBy }),
    prisma.academicAppointment.findMany({
      where: { responsibility: "HOD", isActive: true, staff: { isActive: true, role: "STAFF" }, department: { is: { isActive: true } } },
      select: { id: true, staff: { select: { id: true, name: true } }, department: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" }
    })
  ]);
  ok(res, { profiles, appointments });
}));

async function save(database, req, profileId = null) {
  const data = dataSchema.parse(req.body);
  const existing = profileId ? await database.leadershipProfile.findUnique({ where: { id: profileId } }) : null;
  if (profileId && !existing) throw fail("Leadership profile not found.", 404);
  if (existing?.appointmentId && data.appointmentId !== existing.appointmentId) throw fail("A prior appointment's identity cannot be reassigned. Create a new profile for the new office holder.");
  const legacyUnlinked = !!existing?.legacyUnlinked && !data.appointmentId && data.group === "Departmental HODs";
  if (data.group !== "Departmental HODs" && data.appointmentId) throw fail("Only HOD profiles can be linked to academic appointments.");
  if (data.group === "Departmental HODs" && !data.appointmentId && !legacyUnlinked) throw fail("Choose the current HOD appointment before creating a department profile.");
  if (data.appointmentId) {
    const appointment = await database.academicAppointment.findUnique({
      where: { id: data.appointmentId }, include: { staff: { select: { isActive: true, role: true } }, department: true }
    });
    if (!appointment || appointment.responsibility !== "HOD") throw fail("Choose a valid HOD appointment.");
    if (data.isPublished && (!appointment.isActive || !appointment.staff.isActive || appointment.staff.role !== "STAFF" || !appointment.department?.isActive)) throw fail("Only the current HOD of an active department can be published.");
    const duplicate = await database.leadershipProfile.findUnique({ where: { appointmentId: data.appointmentId }, select: { id: true } });
    if (duplicate && duplicate.id !== profileId) throw fail("This appointment already has a profile; edit that record instead.", 409);
  }
  if (data.showWelcome && data.group !== "Executive Leadership") throw fail("Only an executive profile may provide the homepage welcome.");
  if (data.showWelcome && (!data.welcomeTitle || !data.welcomeLabel || !data.welcomeParagraphs.length)) throw fail("Complete the welcome title, label and paragraphs or turn off the welcome.");
  if (data.isPublished && (!data.summary || (!req.file && !existing?.imagePath))) throw fail("Add a profile photo and writeup before publishing.");
  if (data.showWelcome && data.isPublished) {
    const current = await database.leadershipProfile.findFirst({ where: { isPublished: true, showWelcome: true, ...(profileId ? { id: { not: profileId } } : {}) } });
    if (current) throw fail("Unpublish or turn off the current executive welcome before enabling a new one.", 409);
  }
  const payload = { ...data, legacyUnlinked, ...(req.file ? { imagePath: publicUploadPath("leadership", req.file) } : {}) };
  return profileId
    ? database.leadershipProfile.update({ where: { id: profileId }, data: payload })
    : database.leadershipProfile.create({ data: payload });
}

router.post("/", ...admin, upload.single("image"), asyncHandler(async (req, res) => {
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "leadership.created", targetType: "leadership_profile" }, (database) => save(database, req), { isolationLevel: "Serializable" });
  created(res, result, "Leadership profile saved.");
}));
router.put("/:id", ...admin, upload.single("image"), asyncHandler(async (req, res) => {
  const profileId = id.parse(req.params.id);
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "leadership.updated", targetType: "leadership_profile", targetId: profileId }, (database) => save(database, req, profileId), { isolationLevel: "Serializable" });
  ok(res, result, "Leadership profile saved.");
}));
router.delete("/:id", ...admin, asyncHandler(async (req, res) => {
  const profileId = id.parse(req.params.id);
  // Archive via unpublish, never delete appointment history.
  const result = await auditedMutation(prisma, { actorId: req.user.id, action: "leadership.unpublished", targetType: "leadership_profile", targetId: profileId }, (database) => database.leadershipProfile.update({ where: { id: profileId }, data: { isPublished: false } }));
  ok(res, result, "Leadership profile unpublished.");
}));

export default router;
