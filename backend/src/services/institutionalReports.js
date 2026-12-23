import { fail } from "./academicFlow.js";

const academicSelect = { id: true, code: true, name: true, isActive: true };
const scopeError = () => fail("The selected department or programme is outside your academic reporting access.", 403);

// Report authorization never comes from a client-supplied department or a
// generic students.read / analytics permission. Only active administrators and
// current HOD appointments qualify. Staff rights are reevaluated on every call.
export async function reportingScope(db, user) {
  if (user.role === "ADMIN" && user.isActive) return { admin: true, departmentIds: null };
  if (user.role !== "STAFF" || !user.isActive) throw fail("Academic reports require an appointed Head of Department or administrator.", 403);
  const appointments = await db.academicAppointment.findMany({
    where: { staffId: user.id, responsibility: "HOD", isActive: true, staff: { isActive: true, role: "STAFF" }, department: { isActive: true } },
    select: { departmentId: true }
  });
  const departmentIds = [...new Set(appointments.map(({ departmentId }) => departmentId).filter(Boolean))];
  if (!departmentIds.length) throw fail("Academic reports require an active Head of Department appointment.", 403);
  return { admin: false, departmentIds };
}

export async function reportOptions(db, scope) {
  const departmentWhere = scope.admin ? {} : { id: { in: scope.departmentIds } };
  const programmeWhere = scope.admin ? {} : { departmentId: { in: scope.departmentIds } };
  const [departments, programmes, sessions, levels] = await Promise.all([
    db.academicDepartment.findMany({ where: departmentWhere, select: academicSelect, orderBy: { name: "asc" } }),
    db.academicProgramme.findMany({ where: programmeWhere, select: { ...academicSelect, departmentId: true }, orderBy: { name: "asc" } }),
    db.academicSession.findMany({ select: { id: true, name: true, isActive: true }, orderBy: { startsAt: "desc" } }),
    db.academicLevel.findMany({ select: academicSelect, orderBy: { name: "asc" } })
  ]);
  return { scope: scope.admin ? "Institution" : "Assigned departments", departments, programmes, sessions, levels };
}

export function reportFilters(scope, options, filters) {
  const { sessionId, departmentId, programmeId, levelId } = filters;
  if (!options.sessions.some((session) => session.id === sessionId)) throw fail("Choose a valid academic session.", 422);
  if (levelId && !options.levels.some((level) => level.id === levelId)) throw fail("Choose a valid academic level.", 422);
  if (departmentId && !options.departments.some((department) => department.id === departmentId)) throw scopeError();
  const matchingProgramme = programmeId && options.programmes.find((programme) => programme.id === programmeId);
  if (programmeId && (!matchingProgramme || departmentId && matchingProgramme.departmentId !== departmentId)) throw scopeError();
  const scopedDepartmentIds = departmentId ? [departmentId] : scope.admin ? options.departments.map(({ id }) => id) : scope.departmentIds;
  if (matchingProgramme && !scopedDepartmentIds.includes(matchingProgramme.departmentId)) throw scopeError();
  const programmeIds = options.programmes.filter((p) => scopedDepartmentIds.includes(p.departmentId) && (!programmeId || p.id === programmeId)).map(({ id }) => id);
  const enrolmentWhere = {
    sessionId, programmeId: { in: programmeIds },
    ...(levelId ? { levelId } : {}),
    student: { application: { status: "ADMITTED", isTest: false }, user: { role: "STUDENT", isActive: true } }
  };
  const courseWhere = {
    sessionId, programmeId: { in: programmeIds }, departmentId: { in: scopedDepartmentIds },
    ...(levelId ? { levelId } : {})
  };
  return { enrolmentWhere, courseWhere };
}

export function buildCohortRows(groups, options) {
  const cohorts = new Map();
  const programmes = new Map(options.programmes.map((record) => [record.id, record]));
  const levels = new Map(options.levels.map((record) => [record.id, record]));
  const departments = new Map(options.departments.map((record) => [record.id, record]));
  for (const group of groups) {
    const key = group.programmeId + ":" + group.levelId;
    const programme = programmes.get(group.programmeId);
    const current = cohorts.get(key) || {
      programmeId: group.programmeId, levelId: group.levelId,
      programme: programme?.name || "", department: departments.get(programme?.departmentId)?.name || "", level: levels.get(group.levelId)?.name || "",
      enrolments: 0, confirmed: 0, unconfirmed: 0
    };
    current.enrolments += group._count._all;
    if (group.status === "CONFIRMED") current.confirmed += group._count._all;
    else current.unconfirmed += group._count._all;
    cohorts.set(key, current);
  }
  return [...cohorts.values()].sort((left, right) => left.department.localeCompare(right.department) || left.programme.localeCompare(right.programme) || left.level.localeCompare(right.level));
}
