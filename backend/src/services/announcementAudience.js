import { z } from "zod";
import { activeCourseWhere } from "./timetable.js";
import { containsSearch } from "./directorySearch.js";

export const announcementAudiences = [
  "STUDENTS", "STAFF", "BOTH", "DEPARTMENT_STAFF", "DEPARTMENT_STUDENTS", "DEPARTMENT_BOTH",
  "HODS", "DEPARTMENT_EXAM_OFFICERS", "GENERAL_EXAM_OFFICERS", "CUSTOM_ROLE", "INDIVIDUAL_STAFF", "INDIVIDUAL_STUDENT"
];
const departmentAudiences = ["DEPARTMENT_STAFF", "DEPARTMENT_STUDENTS", "DEPARTMENT_BOTH"];
const idAudiences = [...departmentAudiences, "CUSTOM_ROLE", "INDIVIDUAL_STAFF", "INDIVIDUAL_STUDENT"];
const broadAudiences = ["STUDENTS", "STAFF", "BOTH"];
const officerResponsibilities = { HODS: "HOD", DEPARTMENT_EXAM_OFFICERS: "DEPARTMENT_EXAM_OFFICER", GENERAL_EXAM_OFFICERS: "GENERAL_EXAM_OFFICER" };
export const audienceSchema = z.enum(announcementAudiences);
export const isTargetedAudience = audience => !broadAudiences.includes(audience);
const staffWhere = { role: "STAFF", isActive: true };
const studentWhere = { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } };
const studentSelect = { userId: true, user: { select: { id: true, name: true, email: true } }, application: { select: { applicantId: true, studentNumber: true } } };
const maxTargetRecipients = 10000;
const optionLimit = 100;
const fail = (message, statusCode = 422) => Object.assign(new Error(message), { statusCode });

export function studentAnnouncementWhere(userId) {
  return { isPublished: true, OR: [
    { audience: { in: ["STUDENTS", "BOTH"] } },
    { recipients: { some: { userId, recipientRole: "STUDENT" } } }
  ] };
}
export function staffAnnouncementWhere(userId) {
  return { isPublished: true, publishedAt: { not: null }, OR: [
    { audience: { in: ["STAFF", "BOTH"] } },
    { recipients: { some: { userId, recipientRole: "STAFF" } } }
  ] };
}
export function checkAudienceTarget(audience, targetId) {
  if (idAudiences.includes(audience) !== Boolean(targetId)) {
    throw fail(idAudiences.includes(audience) ? "Choose the recipient or department." : "This audience does not take a specific recipient.");
  }
}

const personLabel = person => person.name + " (" + person.email + ")";
const studentLabel = row => row.user.name + " (" + (row.application.studentNumber || row.user.email) + ")";
const actualStudent = row => row.application.applicantId === row.userId;

export async function audienceMetadata(db, audience, targetId) {
  checkAudienceTarget(audience, targetId);
  if (departmentAudiences.includes(audience)) {
    const department = await db.academicDepartment.findFirst({ where: { id: targetId, isActive: true }, select: { name: true } });
    if (!department) throw fail("Choose an active academic department.");
    return department.name;
  }
  if (audience === "CUSTOM_ROLE") {
    const role = await db.accessRole.findUnique({ where: { id: targetId }, select: { name: true } });
    if (!role) throw fail("Choose an existing permission role.");
    return role.name;
  }
  if (audience === "INDIVIDUAL_STAFF") {
    const staff = await db.user.findFirst({ where: { ...staffWhere, id: targetId }, select: { name: true, email: true } });
    if (!staff) throw fail("Choose an active staff member.");
    return personLabel(staff);
  }
  if (audience === "INDIVIDUAL_STUDENT") {
    const row = await db.studentProfile.findFirst({ where: { ...studentWhere, userId: targetId }, select: studentSelect });
    if (!row || !actualStudent(row)) throw fail("Choose an active admitted student.");
    return studentLabel(row);
  }
  return null;
}

async function selectStaff(db, extra) {
  const rows = await db.user.findMany({ where: { ...staffWhere, ...extra }, select: { id: true }, take: maxTargetRecipients + 1 });
  return rows.map(row => ({ userId: row.id, recipientRole: "STAFF" }));
}
async function selectStudents(db, extra) {
  const rows = await db.studentProfile.findMany({ where: { ...studentWhere, ...extra }, select: { userId: true, application: { select: { applicantId: true } } }, take: maxTargetRecipients + 1 });
  return rows.filter(actualStudent).map(row => ({ userId: row.userId, recipientRole: "STUDENT" }));
}
export async function recipientSnapshot(db, audience, targetId) {
  if (!isTargetedAudience(audience)) return [];
  checkAudienceTarget(audience, targetId);
  let rows = [];
  if (departmentAudiences.includes(audience)) {
    if (audience !== "DEPARTMENT_STUDENTS") rows.push(...await selectStaff(db, { OR: [
      { departmentMemberships: { some: { departmentId: targetId, endedAt: null, department: { isActive: true } } } },
      { academicAppointments: { some: { departmentId: targetId, isActive: true, department: { isActive: true } } } },
      { teachingAssignments: { some: { isActive: true, course: { ...activeCourseWhere, departmentId: targetId } } } }
    ] }));
    if (audience !== "DEPARTMENT_STAFF") rows.push(...await selectStudents(db, { enrolments: { some: {
      status: "CONFIRMED", session: { isActive: true }, level: { isActive: true },
      programme: { isActive: true, departmentId: targetId, department: { isActive: true } }
    } } }));
  } else if (officerResponsibilities[audience]) {
    const responsibility = officerResponsibilities[audience];
    rows = await selectStaff(db, { academicAppointments: { some: { responsibility, isActive: true,
      ...(responsibility === "GENERAL_EXAM_OFFICER" ? { departmentId: null } : { department: { isActive: true } })
    } } });
  } else if (audience === "CUSTOM_ROLE") {
    rows = await selectStaff(db, { roleAssignments: { some: { roleId: targetId } } });
  } else if (audience === "INDIVIDUAL_STAFF") {
    rows = await selectStaff(db, { id: targetId });
  } else if (audience === "INDIVIDUAL_STUDENT") {
    rows = await selectStudents(db, { userId: targetId });
  }
  const unique = [...new Map(rows.map(row => [row.userId, row])).values()];
  if (!unique.length) throw fail("No eligible recipients match this audience. Keep the notice as a draft or choose another audience.");
  if (unique.length > maxTargetRecipients) throw fail("This targeted audience is too large. Use a broad announcement audience where appropriate.");
  return unique;
}

export async function saveRecipientSnapshot(db, announcementId, rows) {
  await db.announcementRecipient.deleteMany({ where: { announcementId } });
  for (let index = 0; index < rows.length; index += 1000) {
    await db.announcementRecipient.createMany({ data: rows.slice(index, index + 1000).map(row => ({ announcementId, ...row })) });
  }
}

export async function recipientOptions(db, audience, search) {
  const match = containsSearch(search);
  let items = [];
  if (departmentAudiences.includes(audience)) {
    const departments = await db.academicDepartment.findMany({ where: { isActive: true, ...(search ? { OR: [{ name: match }, { code: match }] } : {}) }, orderBy: [{ name: "asc" }, { id: "asc" }], take: optionLimit + 1, select: { id: true, name: true } });
    items = departments.map(row => ({ id: row.id, label: row.name }));
  } else if (audience === "CUSTOM_ROLE") {
    const roles = await db.accessRole.findMany({ where: search ? { name: match } : {}, orderBy: [{ name: "asc" }, { id: "asc" }], take: optionLimit + 1, select: { id: true, name: true } });
    items = roles.map(row => ({ id: row.id, label: row.name }));
  } else if (["INDIVIDUAL_STAFF", "INDIVIDUAL_STUDENT"].includes(audience)) {
    if (search.length < 2) return { items: [], truncated: false, searchRequired: true };
    if (audience === "INDIVIDUAL_STAFF") {
      const staff = await db.user.findMany({ where: { ...staffWhere, OR: [{ name: match }, { email: match }] }, orderBy: [{ name: "asc" }, { id: "asc" }], take: optionLimit + 1, select: { id: true, name: true, email: true } });
      items = staff.map(row => ({ id: row.id, label: personLabel(row) }));
    } else {
      const students = await db.studentProfile.findMany({ where: { ...studentWhere, OR: [
        { user: { name: match } }, { user: { email: match } }, { application: { studentNumber: match } }
      ] }, orderBy: [{ user: { name: "asc" } }, { userId: "asc" }], take: optionLimit + 1, select: studentSelect });
      items = students.filter(actualStudent).map(row => ({ id: row.userId, label: studentLabel(row) }));
    }
  } else throw fail("This audience does not require selecting a specific recipient.");
  return { items: items.slice(0, optionLimit), truncated: items.length > optionLimit, searchRequired: false };
}
