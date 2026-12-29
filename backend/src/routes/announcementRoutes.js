import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { auditedMutation } from "../services/audit.js";
import { ok } from "../utils/apiResponse.js";
import { audienceSchema, audienceMetadata, isTargetedAudience, recipientOptions, recipientSnapshot, saveRecipientSnapshot } from "../services/announcementAudience.js";
import { parseInboxCursor, readStaffNotice, staffInbox, staffReadSchema, staffUnreadCount } from "../services/staffAnnouncementInbox.js";

const router = Router();
const fields = z.object({
  title: z.string().trim().min(3).max(160), body: z.string().trim().min(5).max(6000),
  isPublished: z.boolean(), audience: audienceSchema.optional(), targetId: z.string().uuid().nullable().optional()
});
const txOptions = { isolationLevel: "Serializable", timeout: 25000 };
const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const staff = [requireAuth, requireRole("STAFF")];
router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

// Authenticated inbox access needs no publication permission.
router.get("/staff/inbox", ...staff, asyncHandler(async (req, res) => {
  const { cursor } = z.object({ cursor: z.string().max(300).optional() }).strict().parse(req.query);
  ok(res, await prisma.$transaction(database => staffInbox(database, req.user, parseInboxCursor(cursor)), { isolationLevel: "RepeatableRead" }));
}));
router.get("/staff/unread-count", ...staff, asyncHandler(async (req, res) => {
  const count = await prisma.$transaction(database => staffUnreadCount(database, req.user), { isolationLevel: "RepeatableRead" });
  ok(res, { unreadCount: count });
}));
router.post("/staff/read", ...staff, asyncHandler(async (req, res) => {
  const data = staffReadSchema.parse(req.body);
  await prisma.$transaction(database => readStaffNotice(database, req.user, data), txOptions);
  ok(res, null, "Announcement marked as read.");
}));

router.use(requireAuth, requirePermission("announcements.manage"));
router.get("/recipient-options", requireRole("ADMIN"), asyncHandler(async (req, res) => {
  const { audience, search } = z.object({ audience: audienceSchema, search: z.string().trim().max(100).default("") }).strict().parse(req.query);
  ok(res, await recipientOptions(prisma, audience, search));
}));
router.get("/", asyncHandler(async (req, res) => {
  const { page } = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).parse(req.query);
  const where = req.user.role === "ADMIN" ? {} : { audience: "STUDENTS" };
  const [items, total] = await prisma.$transaction([prisma.studentAnnouncement.findMany({ where, include: { _count: { select: { recipients: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }), prisma.studentAnnouncement.count({ where })]);
  ok(res, { items, total, page });
}));
router.post("/", asyncHandler(async (req, res) => {
  const { audience = "STUDENTS", targetId = null, ...data } = fields.strict().parse(req.body);
  if (req.user.role !== "ADMIN" && audience !== "STUDENTS") throw fail("Only administrators can publish or manage staff and targeted announcements.", 403);
  const saved = await auditedMutation(prisma, { actorId: req.user.id, action: "announcement.created", targetType: "announcement" }, async database => {
    const targetLabel = await audienceMetadata(database, audience, targetId);
    const recipients = data.isPublished ? await recipientSnapshot(database, audience, targetId) : [];
    const announcement = await database.studentAnnouncement.create({ data: { ...data, audience, targetId, targetLabel, publishedAt: data.isPublished ? new Date() : null } });
    if (recipients.length) await saveRecipientSnapshot(database, announcement.id, recipients);
    return announcement;
  }, txOptions);
  ok(res, saved, "Announcement saved.");
}));
router.patch("/:id", asyncHandler(async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const { version, audience: requestedAudience, targetId: requestedTargetId, ...data } = fields.extend({ version: z.string().datetime() }).strict().parse(req.body);
  await auditedMutation(prisma, { actorId: req.user.id, action: "announcement.updated", targetType: "announcement", targetId: id }, async (database) => {
    const current = await database.studentAnnouncement.findUnique({ where: { id } });
    if (!current || (req.user.role !== "ADMIN" && current.audience !== "STUDENTS")) throw fail("Announcement not found", 404);
    const audience = requestedAudience ?? current.audience;
    const targetId = requestedTargetId === undefined ? current.targetId : requestedTargetId;
    if (req.user.role !== "ADMIN" && audience !== "STUDENTS") throw fail("Only administrators can publish or manage staff and targeted announcements.", 403);
    if (current.updatedAt.toISOString() !== version) throw fail("The announcement changed. Refresh before saving again.", 409);
    const changedAudience = audience !== current.audience || targetId !== current.targetId;
    if (current.isPublished && data.isPublished && changedAudience) throw fail("Unpublish this notice before changing its recipients.", 409);
    const republish = data.isPublished && !current.isPublished;
    // Preserve the original target label and snapshot when editing content of
    // a published notice. A fresh publication computes its eligible recipients.
    const targetLabel = changedAudience || republish ? await audienceMetadata(database, audience, targetId) : current.targetLabel;
    const recipients = republish ? await recipientSnapshot(database, audience, targetId) : null;
    const changed = await database.studentAnnouncement.updateMany({
      where: { id, updatedAt: new Date(version) },
      data: { ...data, audience, targetId, targetLabel, publishedAt: republish ? new Date() : current.publishedAt }
    });
    if (!changed.count) throw fail("The announcement changed. Refresh before saving again.", 409);
    if (republish) await saveRecipientSnapshot(database, id, recipients);
    return changed;
  }, txOptions);
  ok(res, null, "Announcement updated.");
}));
export default router;
