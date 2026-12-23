import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid } from "../services/academicFlow.js";
import {
  academicIdentitySelect, activeOccupantWhere, checkRoomAllocation, checkRoomUpdate,
  eligibleHostelEnrolment, hostelTxOptions, roomInventory
} from "../services/hostelManagement.js";

const router = Router();
router.use(requireAuth, (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const admin = requireRole("ADMIN");
const code = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/).transform((value) => value.toUpperCase());
const name = z.string().trim().min(2).max(120);
const location = z.string().trim().max(200).nullable().optional();
const capacity = z.number().int().min(1).max(1000);
const hostelInput = z.object({ code, name, location }).strict();
const roomInput = z.object({ code, capacity }).strict();
const pageQuery = z.coerce.number().int().min(1).max(100000).default(1);
const roomCount = { _count: { select: { allocations: { where: activeOccupantWhere } } } };

const mutation = (req, event, targetType, work, targetId) =>
  auditedMutation(prisma, { actorId: req.user.id, action: event, targetType, targetId }, work, hostelTxOptions);

router.get("/inventory", admin, asyncHandler(async (_req, res) => {
  const [hostels, sessions] = await prisma.$transaction([
    prisma.hostel.findMany({ include: { rooms: { include: roomCount, orderBy: { code: "asc" } } }, orderBy: { name: "asc" } }),
    prisma.academicSession.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { startsAt: "desc" } })
  ]);
  ok(res, { hostels: hostels.map((hostel) => ({ ...hostel, rooms: hostel.rooms.map(roomInventory) })), sessions });
}));

router.post("/", admin, asyncHandler(async (req, res) => {
  const input = hostelInput.parse(req.body);
  ok(res, await mutation(req, "hostel.created", "hostel", (db) => db.hostel.create({ data: input })), "Hostel saved.");
}));
router.patch("/:id", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = hostelInput.partial().extend({ isActive: z.boolean().optional() }).strict()
    .refine((data) => Object.keys(data).length > 0, "Supply at least one change.").parse(req.body);
  const hostel = await mutation(req, "hostel.updated", "hostel", async (db) => {
    if (input.isActive === false && await db.hostelAllocation.count({ where: { endedAt: null, room: { hostelId: id } } })) {
      throw fail("End all active allocations before disabling this hostel.", 409);
    }
    return db.hostel.update({ where: { id }, data: input });
  }, id);
  ok(res, hostel, "Hostel updated.");
}));
router.post("/:id/rooms", admin, asyncHandler(async (req, res) => {
  const hostelId = uuid.parse(req.params.id), input = roomInput.parse(req.body);
  ok(res, await mutation(req, "hostel.room_created", "hostel_room", async (db) => {
    const hostel = await db.hostel.findUnique({ where: { id: hostelId } });
    if (!hostel?.isActive) throw fail("Choose an active hostel.", 422);
    return db.hostelRoom.create({ data: { ...input, hostelId } });
  }), "Room saved.");
}));
router.patch("/rooms/:id", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  const input = roomInput.partial().extend({ isActive: z.boolean().optional() }).strict()
    .refine((data) => Object.keys(data).length > 0, "Supply at least one change.").parse(req.body);
  const updated = await mutation(req, "hostel.room_updated", "hostel_room", async (db) => {
    const room = await db.hostelRoom.findUnique({ where: { id }, include: { hostel: true } });
    if (!room) throw fail("Room not found.", 404);
    const occupied = await db.hostelAllocation.count({ where: { roomId: id, endedAt: null } });
    checkRoomUpdate(room, input, occupied);
    return db.hostelRoom.update({ where: { id }, data: input });
  }, id);
  ok(res, updated, "Room updated.");
}));

// Search only admin-visible, confirmed eligible enrolments; no contacts or financial data.
router.get("/eligible", admin, asyncHandler(async (req, res) => {
  const { sessionId, search, page } = z.object({ sessionId: uuid, search: z.string().trim().max(100).default(""), page: pageQuery }).strict().parse(req.query);
  const match = { contains: search, mode: "insensitive" };
  const where = {
    ...eligibleHostelEnrolment, sessionId,
    ...(search ? { student: { ...eligibleHostelEnrolment.student, application: {
      ...eligibleHostelEnrolment.student.application, OR: [{ fullName: match }, { studentNumber: match }]
    } } } : {})
  };
  const [records, total] = await prisma.$transaction([
    prisma.studentEnrolment.findMany({ where, select: { ...academicIdentitySelect, studentId: true }, orderBy: [{ student: { application: { fullName: "asc" } } }, { id: "asc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.studentEnrolment.count({ where })
  ]);
  const occupied = await prisma.hostelAllocation.findMany({ where: { studentId: { in: records.map((record) => record.studentId) }, endedAt: null }, select: { studentId: true } });
  const allocated = new Set(occupied.map((record) => record.studentId));
  ok(res, { records: records.map(({ studentId, ...record }) => ({ ...record, hasActiveAllocation: allocated.has(studentId) })), total, page });
}));

async function allocate(db, input, actorId) {
  const enrolment = await db.studentEnrolment.findFirst({ where: { id: input.enrolmentId, ...eligibleHostelEnrolment }, select: { id: true, studentId: true } });
  if (!enrolment) throw fail("Choose a confirmed admitted student with active academic records.", 422);
  const room = await db.hostelRoom.findUnique({ where: { id: input.roomId }, include: { hostel: true } });
  const occupied = await db.hostelAllocation.count({ where: { roomId: input.roomId, endedAt: null } });
  checkRoomAllocation(room, occupied);
  if (await db.hostelAllocation.findFirst({ where: { studentId: enrolment.studentId, endedAt: null }, select: { id: true } })) {
    throw fail("This student already has an active hostel allocation. End it before reallocating.", 409);
  }
  return db.hostelAllocation.create({ data: {
    roomId: room.id, enrolmentId: enrolment.id, studentId: enrolment.studentId, assignedBy: actorId,
    hostelName: room.hostel.name, roomCode: room.code
  } });
}
router.post("/allocations", admin, asyncHandler(async (req, res) => {
  const input = z.object({ roomId: uuid, enrolmentId: uuid }).strict().parse(req.body);
  ok(res, await mutation(req, "hostel.allocated", "hostel_allocation", (db) => allocate(db, input, req.user.id)), "Room allocated.");
}));
router.get("/allocations", admin, asyncHandler(async (req, res) => {
  const { page, roomId, status } = z.object({ page: pageQuery, roomId: uuid.optional(), status: z.enum(["ACTIVE", "ENDED", "ALL"]).default("ACTIVE") }).strict().parse(req.query);
  const where = { ...(roomId ? { roomId } : {}), ...(status === "ACTIVE" ? { endedAt: null } : status === "ENDED" ? { endedAt: { not: null } } : {}) };
  const [records, total] = await prisma.$transaction([
    prisma.hostelAllocation.findMany({ where, select: { id: true, assignedAt: true, endedAt: true, hostelName: true, roomCode: true, enrolment: { select: academicIdentitySelect } }, orderBy: [{ assignedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.hostelAllocation.count({ where })
  ]);
  ok(res, { records, total, page });
}));
router.post("/allocations/:id/end", admin, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id);
  z.object({}).strict().parse(req.body || {});
  ok(res, await mutation(req, "hostel.allocation_ended", "hostel_allocation", async (db) => {
    const current = await db.hostelAllocation.findUnique({ where: { id } });
    if (!current) throw fail("Allocation not found.", 404);
    if (current.endedAt) throw fail("This allocation has already ended.", 409);
    return db.hostelAllocation.update({ where: { id }, data: { endedAt: new Date(), endedBy: req.user.id } });
  }, id), "Allocation ended. The historical record is retained.");
}));

router.get("/student", requireRole("STUDENT"), asyncHandler(async (req, res) => {
  const records = await prisma.hostelAllocation.findMany({
    where: { enrolment: { status: "CONFIRMED", student: { userId: req.user.id, application: { status: "ADMITTED", isTest: false } } } },
    select: {
      id: true, assignedAt: true, endedAt: true, hostelName: true, roomCode: true,
      room: { select: { hostel: { select: { name: true, location: true } }, code: true } },
      enrolment: { select: { session: { select: { name: true } }, level: { select: { name: true } }, programme: { select: { name: true, department: { select: { name: true } } } } } }
    }, orderBy: [{ assignedAt: "desc" }, { id: "desc" }]
  });
  ok(res, records.map(({ room, hostelName, roomCode, ...allocation }) => ({
    ...allocation, hostelName: allocation.endedAt ? hostelName : room.hostel.name,
    roomCode: allocation.endedAt ? roomCode : room.code, location: allocation.endedAt ? null : room.hostel.location
  })));
}));
export default router;
