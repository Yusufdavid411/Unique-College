import { fail } from "./academicFlow.js";

export const hostelTxOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 };
export const activeOccupantWhere = { endedAt: null };
export const eligibleHostelEnrolment = {
  status: "CONFIRMED",
  session: { isActive: true },
  level: { isActive: true },
  programme: { isActive: true, department: { isActive: true } },
  student: { application: { status: "ADMITTED", isTest: false }, user: { role: "STUDENT", isActive: true } }
};

export const academicIdentitySelect = {
  id: true, status: true,
  student: { select: { application: { select: { fullName: true, studentNumber: true } } } },
  session: { select: { id: true, name: true } },
  level: { select: { id: true, name: true } },
  programme: { select: { id: true, name: true, department: { select: { id: true, name: true } } } }
};

export function roomInventory(room) {
  const occupied = room._count.allocations;
  const { _count, ...details } = room;
  return { ...details, occupied, available: Math.max(0, details.capacity - occupied) };
}

export function checkRoomAllocation(room, occupied) {
  if (!room?.isActive || !room.hostel.isActive) throw fail("Choose an active hostel room.", 422);
  if (occupied >= room.capacity) throw fail("This room has no available spaces.", 409);
}

export function checkRoomUpdate(room, changes, occupied) {
  if (changes.capacity !== undefined && changes.capacity < occupied) throw fail("Capacity cannot be below the current occupancy.", 409);
  if (changes.isActive === false && occupied > 0) throw fail("End all active room allocations before disabling this room.", 409);
  if (changes.isActive === true && !room.hostel.isActive) throw fail("Enable the hostel first.", 422);
}
