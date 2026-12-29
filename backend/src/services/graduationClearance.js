import { Prisma } from "@prisma/client";
import { fail, checkVersion } from "./academicFlow.js";

const named = { select: { id: true, name: true } };
const completionFields = {
  id: true, qualification: true, completionDate: true, reviewBasis: true, status: true,
  reviewNote: true, reviewedAt: true, updatedAt: true, programmeId: true
};
const candidateSelect = {
  id: true, updatedAt: true, studentId: true, programmeId: true, sessionId: true, levelId: true, status: true,
  programme: { select: { id: true, name: true, department: named } }, session: named, level: named,
  student: { select: {
    user: { select: { id: true, name: true } }, application: { select: { applicantId: true, fullName: true, studentNumber: true } },
    completionRecords: { select: completionFields }
  } }
};
const recordSelect = {
  ...completionFields, completionSession: named, completionLevel: named, completionDepartment: named,
  programme: { select: { id: true, name: true, department: named } }, student: { select: {
    application: { select: { fullName: true, studentNumber: true } }, user: { select: { name: true } }
  } }
};
const pageSize = 25;
const name = (student) => student.application.fullName || student.user.name;
const candidateDTO = ({ student, ...row }) => ({
  ...row,
  student: { name: name(student), studentNumber: student.application.studentNumber },
  completion: student.completionRecords.find(item => item.programmeId === row.programmeId) || null
});
const recordDTO = ({ student, ...row }) => ({ ...row, student: { name: name(student), studentNumber: student.application.studentNumber } });
const optional = (value, sql) => value ? sql : Prisma.empty;
const searchFilter = (search) => optional(search, Prisma.sql`
  AND (POSITION(LOWER(${search}) IN LOWER(COALESCE(a."fullName", u."name"))) > 0
    OR POSITION(LOWER(${search}) IN LOWER(COALESCE(a."studentNumber", ''))) > 0
    OR POSITION(LOWER(${search}) IN LOWER(p."name")) > 0)
`);
const studentJoins = Prisma.sql`
  JOIN "student_profiles" s ON s."id" = e."studentId"
  JOIN "users" u ON u."id" = s."userId"
  JOIN "applications" a ON a."id" = s."applicationId"
  JOIN "academic_programmes" p ON p."id" = e."programmeId"
`;
const recordJoins = Prisma.sql`
  JOIN "student_profiles" s ON s."id" = c."studentId"
  JOIN "users" u ON u."id" = s."userId"
  JOIN "applications" a ON a."id" = s."applicationId"
  JOIN "academic_programmes" p ON p."id" = c."programmeId"
`;
async function paginatedIds(database, from, order, page) {
  const offset = (page - 1) * pageSize;
  const [rows, counts] = await Promise.all([
    database.$queryRaw(Prisma.sql`SELECT ${order.id} AS id ${from} ORDER BY ${order.sort} LIMIT ${pageSize} OFFSET ${offset}`),
    database.$queryRaw(Prisma.sql`SELECT COUNT(*)::integer AS total ${from}`)
  ]);
  return { ids: rows.map(row => row.id), total: counts[0].total };
}

export async function listClearance(database, { sessionId, departmentId, levelId, search, page, view }) {
  if (!await database.academicSession.findUnique({ where: { id: sessionId }, select: { id: true } })) {
    throw fail("Choose a valid academic session.", 422);
  }
  if (view === "candidates") {
    const from = Prisma.sql`
      FROM "student_enrolments" e
      ${studentJoins}
      LEFT JOIN "academic_completion_records" c ON c."studentId"=e."studentId" AND c."programmeId"=e."programmeId"
      WHERE e."sessionId"=${sessionId} AND e."status"='CONFIRMED'
        AND u."role"='STUDENT' AND u."isActive"=true AND a."status"='ADMITTED' AND a."applicantId"=u."id"
        AND c."status" IS DISTINCT FROM 'APPROVED'
      ${optional(departmentId, Prisma.sql`AND p."departmentId"=${departmentId}`)}
      ${optional(levelId, Prisma.sql`AND e."levelId"=${levelId}`)}
      ${searchFilter(search)}
    `;
    const { ids, total } = await paginatedIds(database, from, { id: Prisma.sql`e."id"`, sort: Prisma.sql`a."fullName", e."id"` }, page);
    const rows = await database.studentEnrolment.findMany({ where: { id: { in: ids } }, select: candidateSelect });
    const byId = new Map(rows.map(row => [row.id, row]));
    return { rows: ids.map(id => byId.get(id)).filter(Boolean).map(candidateDTO), total, pageSize };
  }

  // Pre-migration records retain their original IDs, dates and approvals. Only
  // associate legacy dates if exactly one confirmed programme enrolment covers
  // that date. Overlapping sessions or dates outside recorded study remain in
  // a separate unlinked historical view, never guessed as the chosen session.
  const legacyMatch = Prisma.sql`
    LEFT JOIN LATERAL (
      SELECT COUNT(*)::integer AS matches, MIN(e."sessionId") AS "sessionId", MIN(e."levelId") AS "levelId"
      FROM "student_enrolments" e
      JOIN "academic_sessions" sess ON sess."id"=e."sessionId"
      WHERE e."studentId"=c."studentId" AND e."programmeId"=c."programmeId" AND e."status"='CONFIRMED'
        AND c."completionDate"::date BETWEEN sess."startsAt"::date AND sess."endsAt"::date
    ) legacy ON c."completionSessionId" IS NULL
  `;
  const selected = view === "legacy" ? Prisma.sql`
    c."completionSessionId" IS NULL AND legacy.matches <> 1
    ${optional(departmentId, Prisma.sql`AND p."departmentId"=${departmentId}`)}
  ` : Prisma.sql`
    (
      (c."completionSessionId"=${sessionId}
        ${optional(departmentId, Prisma.sql`AND c."completionDepartmentId"=${departmentId}`)}
        ${optional(levelId, Prisma.sql`AND c."completionLevelId"=${levelId}`)})
      OR (c."completionSessionId" IS NULL AND legacy.matches=1 AND legacy."sessionId"=${sessionId}
        ${optional(departmentId, Prisma.sql`AND p."departmentId"=${departmentId}`)}
        ${optional(levelId, Prisma.sql`AND legacy."levelId"=${levelId}`)})
    )
  `;
  const from = Prisma.sql`
    FROM "academic_completion_records" c
    ${recordJoins}
    ${legacyMatch}
    WHERE c."status"='APPROVED' AND (${selected})
    ${searchFilter(search)}
  `;
  const { ids, total } = await paginatedIds(database, from, { id: Prisma.sql`c."id"`, sort: Prisma.sql`c."completionDate" DESC, c."id"` }, page);
  const rows = await database.academicCompletionRecord.findMany({ where: { id: { in: ids } }, select: recordSelect });
  const byId = new Map(rows.map(row => [row.id, row]));
  return { rows: ids.map(id => byId.get(id)).filter(Boolean).map(row => ({
    ...recordDTO(row), legacyDateMatch: !row.completionSession && view !== "legacy"
  })), total, pageSize };
}

export async function clearGraduate(database, actorId, input) {
  const enrolment = await database.studentEnrolment.findFirst({
    where: { id: input.enrolmentId, studentId: input.studentId, programmeId: input.programmeId,
      sessionId: input.sessionId, levelId: input.levelId, status: "CONFIRMED",
      programme: { departmentId: input.departmentId },
      student: { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } }
    },
    include: { session: true, student: { select: { userId: true, application: { select: { applicantId: true } } } } }
  });
  if (!enrolment || enrolment.student.userId !== enrolment.student.application.applicantId) {
    throw fail("Choose an admitted student with a confirmed enrolment matching the selected programme, department, session and level.", 422);
  }
  checkVersion(enrolment, input.enrolmentVersion);
  const date = new Date(input.completionDate + "T00:00:00.000Z");
  const sessionStart = new Date(enrolment.session.startsAt);
  sessionStart.setUTCHours(0,0,0,0);
  if (date < sessionStart || date > new Date()) throw fail("Completion date must be on or after the selected session's start and not in the future.", 422);
  const where = { studentId_programmeId: { studentId: input.studentId, programmeId: input.programmeId } };
  const current = await database.academicCompletionRecord.findUnique({ where });
  checkVersion(current, input.recordVersion);
  const approval = {
    status: "APPROVED", reviewedBy: actorId, reviewedAt: new Date(), reviewNote: input.reviewNote,
    completionSessionId: input.sessionId, completionDepartmentId: input.departmentId, completionLevelId: input.levelId
  };
  if (current) {
    if (current.status !== "PENDING") throw fail("This programme already has an approved or returned completion record. Historical records cannot be overwritten here.");
    if (current.qualification !== input.qualification || current.reviewBasis !== input.reviewBasis || current.completionDate.toISOString().slice(0,10) !== input.completionDate) {
      throw fail("The pending proposal must be reviewed as recorded. The HOD may resubmit a correction after the proposal is returned.", 422);
    }
    return database.academicCompletionRecord.update({ where, data: approval });
  }
  return database.academicCompletionRecord.create({ data: {
    studentId: input.studentId, programmeId: input.programmeId, qualification: input.qualification,
    completionDate: date, reviewBasis: input.reviewBasis, createdBy: actorId, ...approval
  } });
}
