import { z } from "zod";
import { staffAnnouncementWhere } from "./announcementAudience.js";
import { departmentStaffAccess } from "./departmentStaff.js";

const pageSize = 25;
const cursorSchema = z.object({ source: z.enum(["GENERAL", "DEPARTMENT"]), id: z.string().uuid(), timestamp: z.string().datetime() }).strict();
const fail = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const departmentIds = async (database, user) => (await departmentStaffAccess(database, user)).map(department => department.id);

export function parseInboxCursor(value) {
  if (!value) return null;
  try { return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8"))); }
  catch { throw fail("Invalid page cursor. Refresh the announcements inbox.", 422); }
}
function cursorFor(item) {
  return Buffer.from(JSON.stringify({ source: item.source, id: item.id, timestamp: item.timestamp.toISOString() })).toString("base64url");
}
function cursorFilter(cursor, source, field) {
  if (!cursor) return {};
  const timestamp = new Date(cursor.timestamp);
  // Date descending, general before department when dates tie, UUID descending.
  if (cursor.source === source) return { OR: [{ [field]: { lt: timestamp } }, { [field]: timestamp, id: { lt: cursor.id } }] };
  if (cursor.source === "GENERAL" && source === "DEPARTMENT") return { [field]: { lte: timestamp } };
  return { [field]: { lt: timestamp } };
}
function compare(left, right) {
  if (+left.timestamp !== +right.timestamp) return +right.timestamp - +left.timestamp;
  if (left.source !== right.source) return left.source === "GENERAL" ? -1 : 1;
  return left.id === right.id ? 0 : left.id > right.id ? -1 : 1;
}

async function unread(db, userId, departments) {
  // The read receipt records the exact displayed version. Editing or
  // republishing a general notice makes the new version unread.
  const [general, departmental] = await Promise.all([
    db.$queryRaw`
      SELECT count(*)::int AS "count" FROM "student_announcements" a
      WHERE a."isPublished" = true AND a."publishedAt" IS NOT NULL
        AND (a."audience" IN ('STAFF','BOTH') OR EXISTS (
          SELECT 1 FROM "announcement_recipients" r
          WHERE r."announcementId" = a."id" AND r."userId" = ${userId} AND r."recipientRole" = 'STAFF'
        ))
        AND NOT EXISTS (
          SELECT 1 FROM "staff_announcement_reads" r
          WHERE r."announcementId" = a."id" AND r."userId" = ${userId} AND r."readVersion" = a."updatedAt"
        )
    `,
    db.departmentStaffNotice.count({ where: { departmentId: { in: departments }, staffReads: { none: { userId } } } })
  ]);
  return Number(general[0].count) + departmental;
}

export async function staffUnreadCount(database, user) {
  const ids = await departmentIds(database, user);
  return unread(database, user.id, ids);
}
export async function staffInbox(database, user, cursor) {
  const ids = await departmentIds(database, user);
  const [general, departmental, unreadCount] = await Promise.all([
    database.studentAnnouncement.findMany({
      where: { AND: [staffAnnouncementWhere(user.id), cursorFilter(cursor, "GENERAL", "publishedAt")] },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: pageSize + 1,
      select: { id: true, title: true, body: true, publishedAt: true, updatedAt: true, staffReads: { where: { userId: user.id }, select: { readVersion: true } } }
    }),
    database.departmentStaffNotice.findMany({
      where: { AND: [{ departmentId: { in: ids } }, cursorFilter(cursor, "DEPARTMENT", "createdAt")] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1,
      select: { id: true, title: true, body: true, createdAt: true, senderName: true, department: { select: { id: true, name: true } }, timetableFrom: true, timetableThrough: true, staffReads: { where: { userId: user.id }, select: { userId: true } } }
    }),
    unread(database, user.id, ids)
  ]);
  const combined = [
    ...general.map(item => ({
      source: "GENERAL", id: item.id, title: item.title, body: item.body,
      timestamp: item.publishedAt, version: item.updatedAt.toISOString(),
      isRead: item.staffReads.some(receipt => +receipt.readVersion === +item.updatedAt), department: null, senderName: "Administration"
    })),
    ...departmental.map(item => ({
      source: "DEPARTMENT", id: item.id, title: item.title, body: item.body,
      timestamp: item.createdAt, version: item.createdAt.toISOString(),
      isRead: Boolean(item.staffReads.length), department: item.department, senderName: item.senderName,
      timetableFrom: item.timetableFrom, timetableThrough: item.timetableThrough
    }))
  ].sort(compare);
  const items = combined.slice(0, pageSize);
  return { items, nextCursor: combined.length > pageSize ? cursorFor(items[items.length - 1]) : null, unreadCount };
}

export const staffReadSchema = z.object({ source: z.enum(["GENERAL", "DEPARTMENT"]), id: z.string().uuid(), version: z.string().datetime() }).strict();
export async function readStaffNotice(db, user, { source, id, version }) {
  if (source === "GENERAL") {
    const item = await db.studentAnnouncement.findFirst({ where: { ...staffAnnouncementWhere(user.id), id }, select: { id: true, updatedAt: true } });
    if (!item) throw fail("Announcement not found.", 404);
    if (item.updatedAt.toISOString() !== version) throw fail("This announcement changed. Refresh before marking it read.", 409);
    await db.staffAnnouncementRead.upsert({
      where: { userId_announcementId: { userId: user.id, announcementId: id } },
      update: { readVersion: item.updatedAt, readAt: new Date() },
      create: { userId: user.id, announcementId: id, readVersion: item.updatedAt }
    });
  } else {
    const ids = await departmentIds(db, user);
    const item = await db.departmentStaffNotice.findFirst({ where: { id, departmentId: { in: ids } }, select: { id: true, createdAt: true } });
    if (!item) throw fail("Announcement not found.", 404);
    if (item.createdAt.toISOString() !== version) throw fail("This announcement changed. Refresh before marking it read.", 409);
    await db.staffDepartmentNoticeRead.upsert({
      where: { userId_noticeId: { userId: user.id, noticeId: id } },
      update: {}, create: { userId: user.id, noticeId: id }
    });
  }
}
