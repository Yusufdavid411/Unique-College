import { fail } from "./academicFlow.js";

export const progressionStudentState = {
  user: { role: "STUDENT", isActive: true },
  application: { status: "ADMITTED" }
};
export const progressionEnrolmentSelect = {
  id: true, studentId: true, updatedAt: true, confirmedAt: true, status: true,
  student: { select: { user: { select: { id: true, name: true } }, application: { select: { fullName: true, applicantId: true, studentNumber: true } } } },
  programme: { select: { id: true, name: true, isActive: true, department: { select: { id: true, name: true, isActive: true } } } },
  session: { select: { id: true, name: true, isActive: true, startsAt: true, endsAt: true } },
  level: { select: { id: true, name: true, isActive: true } }
};
export const progressionRuleSelect = {
  id: true, programmeId: true, fromLevelId: true, toLevelId: true, isActive: true, updatedAt: true,
  programme: { select: { id: true, name: true, isActive: true, department: { select: { id: true, name: true, isActive: true } } } },
  fromLevel: { select: { id: true, name: true, isActive: true } }, toLevel: { select: { id: true, name: true, isActive: true } }
};
export const progressionDecisionSelect = {
  id: true, outcome: true, reason: true, deciderName: true, decidedAt: true,
  sourceEnrolment: { select: progressionEnrolmentSelect }, targetEnrolment: { select: progressionEnrolmentSelect }
};

export function publicProgressionEnrolment(row) {
  // No e-mail, private files, payment data, login identifiers or family details.
  const { student, studentId, ...details } = row;
  return {
    ...details,
    student: { name: student.application.fullName || student.user.name, studentNumber: student.application.studentNumber }
  };
}
export function progressionDecisionDTO(row) {
  return { ...row, sourceEnrolment: publicProgressionEnrolment(row.sourceEnrolment), targetEnrolment: publicProgressionEnrolment(row.targetEnrolment) };
}

export async function progressionScope(database, user) {
  if (user.role === "ADMIN") return null;
  if (user.role !== "STAFF") throw fail("Progression is available only to department HODs and administrators.", 403);
  const appointments = await database.academicAppointment.findMany({
    where: { staffId: user.id, responsibility: "HOD", isActive: true, staff: { isActive: true, role: "STAFF" }, department: { isActive: true } },
    select: { departmentId: true }
  });
  const departmentIds = [...new Set(appointments.map(({ departmentId }) => departmentId).filter(Boolean))];
  if (!departmentIds.length) throw fail("No current HOD appointment authorises this workspace.", 403);
  return departmentIds;
}

export async function hodAppointment(database, user, departmentId) {
  if (user.role !== "STAFF") throw fail("Only the appointed department HOD may confirm progression decisions.", 403);
  const current = await database.academicAppointment.findFirst({
    where: { staffId: user.id, departmentId, responsibility: "HOD", isActive: true, staff: { role: "STAFF", isActive: true }, department: { isActive: true } },
    select: { id: true, staff: { select: { name: true } } }
  });
  if (!current) throw fail("You are not the current appointed HOD of this department.", 403);
  return current;
}

export function assertAcyclicProgression(rules, fromLevelId, toLevelId) {
  const hops = new Map(rules.filter((rule) => rule.isActive && rule.fromLevelId !== fromLevelId).map((rule) => [rule.fromLevelId, rule.toLevelId]));
  hops.set(fromLevelId, toLevelId);
  for (const start of hops.keys()) {
    const seen = new Set();
    let current = start;
    while (hops.has(current)) {
      if (seen.has(current)) throw fail("The next-level mapping would create a cycle.", 422);
      seen.add(current);
      current = hops.get(current);
    }
  }
}

export async function assertNextSession(database, source, targetId) {
  if (!source?.isActive) throw fail("Choose an active source academic session.", 422);
  const target = await database.academicSession.findUnique({ where: { id: targetId }, select: { id: true, name: true, isActive: true, startsAt: true, endsAt: true } });
  if (!target?.isActive || target.startsAt <= source.startsAt || target.startsAt < source.endsAt) throw fail("Choose an active later, non-overlapping academic session.", 422);
  const next = await database.academicSession.findFirst({
    where: { isActive: true, startsAt: { gt: source.startsAt } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true }
  });
  if (!next || next.id !== target.id) throw fail("Use the next configured active academic session, not a later skipped session.", 422);
  return target;
}

export async function confirmProgression(database, user, input) {
  // Check current HOD scope inside the same serializable transaction as the write.
  const scope = await progressionScope(database, user);
  if (!scope) throw fail("Administrators configure and review progression; the HOD makes each decision.", 403);
  const source = await database.studentEnrolment.findFirst({ where: { id: input.sourceEnrolmentId, programme: { departmentId: { in: scope } } }, select: progressionEnrolmentSelect });
  if (!source) throw fail("The selected enrolment is outside your department or no longer available.", 404);
  const appointment = await hodAppointment(database, user, source.programme.department.id);
  if (source.updatedAt.toISOString() !== input.sourceVersion) throw fail("The source academic record changed. Refresh and review it again.");
  const eligible = await database.studentEnrolment.findFirst({ where: { id: source.id, status: "CONFIRMED", confirmedAt: { not: null }, student: progressionStudentState }, select: { id: true } });
  if (!eligible || source.student.user.id !== source.student.application.applicantId) throw fail("Only an admitted, active student with a confirmed source enrolment can progress.", 422);
  if (!source.programme.isActive || !source.programme.department.isActive || !source.level.isActive) throw fail("The source programme, department or level is inactive.", 422);
  const target = await assertNextSession(database, source.session, input.targetSessionId);
  if (await database.studentProgressionDecision.findUnique({ where: { sourceEnrolmentId: source.id }, select: { id: true } })) throw fail("A progression decision already exists for this source enrolment.");
  if (await database.studentEnrolment.findFirst({
    where: { studentId: source.studentId, OR: [{ sessionId: target.id }, { session: { startsAt: { gt: source.session.startsAt } } }] }, select: { id: true }
  })) throw fail("A destination or later enrolment already exists. No academic record has been changed.");
  let targetLevel = source.level;
  let ruleVersion = null;
  if (input.outcome === "PROMOTE") {
    const rule = await database.academicProgressionRule.findUnique({
      where: { programmeId_fromLevelId: { programmeId: source.programme.id, fromLevelId: source.level.id } }, select: progressionRuleSelect
    });
    if (!rule?.isActive || !rule.toLevel.isActive) throw fail("The administrator has not configured an active next level for this programme and level.", 422);
    ruleVersion = rule.updatedAt.toISOString();
    if (ruleVersion !== input.ruleVersion || rule.toLevelId !== input.targetLevelId) throw fail("The next-level rule changed. Refresh and confirm the new target level.");
    targetLevel = rule.toLevel;
  } else if (input.ruleVersion !== null || input.targetLevelId !== source.level.id) {
    throw fail("Repeating must retain exactly the current level in the next session.", 422);
  }
  // Student enrolments are unique per session; history remains linked to the old immutable record.
  // No course registration, marks, fee assessment, completion or graduation is inferred.
  const newEnrolment = await database.studentEnrolment.create({
    data: { studentId: source.studentId, programmeId: source.programme.id, sessionId: target.id, levelId: targetLevel.id, status: "CONFIRMED", assignedBy: user.id, confirmedAt: new Date() }
  });
  const decision = await database.studentProgressionDecision.create({
    data: { sourceEnrolmentId: source.id, targetEnrolmentId: newEnrolment.id, appointmentId: appointment.id, outcome: input.outcome, reason: input.reason, decidedBy: user.id, deciderName: appointment.staff.name, ruleVersion },
    select: progressionDecisionSelect
  });
  return progressionDecisionDTO(decision);
}
