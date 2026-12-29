import { activeCourseWhere } from "./timetable.js";

export const membershipScope = { endedAt: null, staff: { role: "STAFF", isActive: true }, department: { isActive: true } };
const appointmentScope = { isActive: true, staff: { role: "STAFF", isActive: true }, department: { isActive: true } };
const teachingScope = { isActive: true, staff: { role: "STAFF", isActive: true }, course: activeCourseWhere };

export async function departmentStaffAccess(db, user) {
  if (user.role === "ADMIN") {
    const departments = await db.academicDepartment.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
    return departments.map(d => ({ ...d, canManage: true, member: false }));
  }
  if (user.role !== "STAFF" || !user.isActive) return [];
  const [memberships, appointments, teaching] = await Promise.all([
    db.departmentStaffMembership.findMany({ where: { ...membershipScope, staffId: user.id }, select: { department: { select: { id: true, name: true } }, position: true } }),
    db.academicAppointment.findMany({ where: { ...appointmentScope, staffId: user.id }, select: { department: { select: { id: true, name: true } }, responsibility: true } }),
    db.teachingAssignment.findMany({ where: { ...teachingScope, staffId: user.id }, select: { course: { select: { department: { select: { id: true, name: true } } } } } })
  ]);
  const rows = new Map();
  const include = (department, canManage = false, member = false, position = null) => {
    if (!department) return;
    const existing = rows.get(department.id);
    rows.set(department.id, { ...department, canManage: canManage || Boolean(existing?.canManage), member: member || Boolean(existing?.member), position: position || existing?.position || null });
  };
  memberships.forEach(x => include(x.department, false, true, x.position));
  appointments.forEach(x => include(x.department, x.responsibility === "HOD"));
  teaching.forEach(x => include(x.course.department));
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function activeMemberDepartmentIds(db, user) {
  if (user.role !== "STAFF" || !user.isActive) return [];
  return (await db.departmentStaffMembership.findMany({ where: { ...membershipScope, staffId: user.id }, select: { departmentId: true } })).map(m => m.departmentId);
}

// This view never returns login emails, passwords, student details or private staff records.
export async function departmentTeam(db, departmentId) {
  const selectStaff = { id: true, name: true };
  const [memberships, appointments, teaching] = await Promise.all([
    db.departmentStaffMembership.findMany({ where: { ...membershipScope, departmentId }, select: { id: true, position: true, staff: { select: selectStaff } } }),
    db.academicAppointment.findMany({ where: { ...appointmentScope, departmentId }, select: { responsibility: true, staff: { select: selectStaff } } }),
    db.teachingAssignment.findMany({ where: { ...teachingScope, course: { ...activeCourseWhere, departmentId } }, select: { staff: { select: selectStaff } } })
  ]);
  const staff = new Map();
  const add = (person, position, membershipId = null) => {
    const row = staff.get(person.id) || { ...person, positions: [], membershipId: null, membershipPosition: null };
    if (!row.positions.includes(position)) row.positions.push(position);
    if (membershipId) { row.membershipId = membershipId; row.membershipPosition = position; }
    staff.set(person.id, row);
  };
  memberships.forEach(x => add(x.staff, x.position, x.id));
  appointments.forEach(x => add(x.staff, x.responsibility === "HOD" ? "Head of Department" : x.responsibility === "DEPARTMENT_EXAM_OFFICER" ? "Department exam officer" : "Academic officer"));
  teaching.forEach(x => add(x.staff, "Lecturer"));
  return [...staff.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// A custom duty never establishes access. Academic examiner eligibility requires
// an independent membership or active published-course teaching assignment.
export async function independentDepartmentStaff(db, staffId, departmentId) {
  const [membership, teaching] = await Promise.all([
    db.departmentStaffMembership.findFirst({ where: { ...membershipScope, staffId, departmentId }, select: { id: true } }),
    db.teachingAssignment.findFirst({ where: { ...teachingScope, staffId, course: { ...activeCourseWhere, departmentId } }, select: { id: true } })
  ]);
  return Boolean(membership || teaching);
}

export async function eligibleDepartmentOfficer(db, staffId, departmentId, actorId) {
  if (staffId === actorId || !await independentDepartmentStaff(db, staffId, departmentId)) return false;
  // A HOD must not use their own department appointment to merge review stages.
  return !await db.academicAppointment.findFirst({ where: { staffId, isActive: true, OR: [
    { responsibility: "GENERAL_EXAM_OFFICER" },
    { responsibility: "HOD", departmentId }
  ] }, select: { id: true } });
}
