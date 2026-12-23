import { z } from "zod";
import { createHash } from "node:crypto";
import { fail } from "./academicFlow.js";

const cent = (n) => Math.round(Number(n) * 100);
const checkedNumber = (max) => z.number().finite().min(0).max(max).refine((value) => Math.abs(value * 100 - cent(value)) < 1e-8, "Use at most two decimal places.");
const title = z.string().trim().min(1).max(80);
export const scoreSchema = checkedNumber(100);
export const componentScoresSchema = z.array(z.object({ name: title, score: scoreSchema }).strict()).min(1).max(20);
export const policyFieldsSchema = z.object({
  name: title, scaleMax: checkedNumber(100).refine((value) => value > 0),
  components: z.array(z.object({ name: title, weight: checkedNumber(100).refine((value) => value > 0) }).strict()).min(1).max(20),
  bands: z.array(z.object({ label: z.string().trim().min(1).max(20), minimum: scoreSchema, points: checkedNumber(100) }).strict()).min(2).max(20),
  repeatRule: z.enum(["ALL_ATTEMPTS", "LATEST_ATTEMPT"])
}).strict();

export function validatePolicy(input) {
  const policy = policyFieldsSchema.parse(input);
  const unique = (values) => new Set(values.map((text) => text.toLocaleLowerCase("en"))).size === values.length;
  if (!unique(policy.components.map((part) => part.name)) || policy.components.reduce((sum, item) => sum + cent(item.weight), 0) !== 10000) throw fail("Assessment components must be unique and their weights must total exactly 100%.", 422);
  const bands = [...policy.bands].sort((a, b) => a.minimum - b.minimum);
  if (!unique(bands.map((band) => band.label)) || bands[0].minimum !== 0 || bands.at(-1).points !== policy.scaleMax ||
      bands.some((band, index) => band.points > policy.scaleMax || (index > 0 && (band.minimum === bands[index - 1].minimum || band.points < bands[index - 1].points)))) {
    throw fail("Grade bands must begin at 0, use distinct thresholds and labels, and have non-decreasing points ending at the declared scale maximum.", 422);
  }
  return { ...policy, bands };
}

export function weightedScore(policy, submitted) {
  const scores = componentScoresSchema.parse(submitted);
  if (!policy || policy.status !== "APPROVED") throw fail("An approved assessment policy is required.", 409);
  if (new Set(scores.map((part) => part.name)).size !== policy.components.length || scores.length !== policy.components.length || policy.components.some((part) => !scores.some(({ name }) => name === part.name))) throw fail("Supply exactly one score out of 100 for every approved assessment component.", 422);
  const total = policy.components.reduce((sum, part) => sum + cent(part.weight) * cent(scores.find(({ name }) => name === part.name).score), 0);
  const score = Math.round(total / 10000) / 100;
  return { score, componentScores: policy.components.map((part) => ({ name: part.name, score: scores.find(({ name }) => name === part.name).score })) };
}

export function gradeForScore(score, policy) {
  if (!policy || policy.status !== "APPROVED") return null;
  const band = [...policy.bands].sort((a, b) => b.minimum - a.minimum).find((band) => Number(score) >= band.minimum);
  return band ? { label: band.label, points: band.points, scaleMax: Number(policy.scaleMax), repeatRule: policy.repeatRule } : null;
}

export async function policyForCourse(database, course) {
  return database.academicGradingPolicy.findFirst({ where: { programmeId: course.programmeId, sessionId: course.sessionId, status: "APPROVED" } });
}

export const appliedCorrections = { where: { status: "APPLIED" }, orderBy: [{ appliedAt: "desc" }, { id: "desc" }], take: 1 };
export function effectiveEntry(entry, policy = entry.batch?.gradingPolicy) {
  const latest = entry.corrections?.[0];
  const score = Number(latest?.newScore ?? entry.score);
  const grade = gradeForScore(score, policy);
  return { score, grade, corrected: Boolean(latest), componentScores: latest?.componentScores ?? entry.componentScores ?? null };
}
export const resultEntryInclude = { batch: { include: { gradingPolicy: true } }, corrections: appliedCorrections };
const enrolmentScope = (enrolment) => ({ programmeId: enrolment.programmeId, sessionId: enrolment.sessionId, levelId: enrolment.levelId });

export function averageGrades(rows, pendingCount = 0, cumulative = false) {
  if (!rows.length) return { value: null, reason: "No published course results.", pendingCount };
  if (pendingCount) return { value: null, reason: "Some approved registration results are not yet published.", pendingCount };
  if (rows.some((row) => !row.grade)) return { value: null, reason: "One or more results do not have an approved grading policy.", pendingCount };
  const scales = new Set(rows.map((row) => row.grade.scaleMax));
  const rules = new Set(rows.map((row) => row.grade.repeatRule));
  if (scales.size !== 1 || (cumulative && rules.size !== 1)) return { value: null, reason: "Published policies use different scales or repeat rules; the registry must reconcile them.", pendingCount };
  let selected = rows;
  if (cumulative && rows[0].grade.repeatRule === "LATEST_ATTEMPT") {
    const latest = new Map();
    for (const row of [...rows].sort((a, b) => a.sessionDate.localeCompare(b.sessionDate) || a.semester - b.semester || a.id.localeCompare(b.id))) {
      const key = row.code.toUpperCase();
      const previous = latest.get(key);
      if (previous && previous.sessionDate === row.sessionDate && previous.semester === row.semester) return { value: null, reason: "Repeated courses in the same term need registry review.", pendingCount };
      latest.set(key, row);
    }
    selected = [...latest.values()];
  }
  const units = selected.reduce((sum, row) => sum + row.creditUnits, 0);
  if (!units) return { value: null, reason: "No credit units are available.", pendingCount };
  return { value: Math.round(selected.reduce((sum, row) => sum + cent(row.grade.points) * row.creditUnits, 0) / units) / 100, scaleMax: [...scales][0], units, pendingCount, reason: null };
}

// All records originate from the student's current confirmed programme/session/level
// mappings and exact approved registrations; old or mismatching items cannot leak in.
export async function programmeResults(database, studentId, programmeId) {
  const enrolments = await database.studentEnrolment.findMany({
    where: { studentId, programmeId, status: "CONFIRMED", student: { user: { role: "STUDENT", isActive: true }, application: { status: "ADMITTED" } } },
    include: { session: true, level: true, courseRegistrations: { where: { status: "APPROVED" }, include: { items: { include: { course: true, results: { where: { batch: { status: "PUBLISHED" } }, include: resultEntryInclude } } } } } },
    orderBy: { session: { startsAt: "asc" } }
  });
  const rows = [], terms = [];
  for (const enrolment of enrolments) {
    for (const registration of enrolment.courseRegistrations) {
      let pending = 0, termRows = [];
      for (const item of registration.items) {
        if (!Object.entries(enrolmentScope(enrolment)).every(([key, value]) => item.course[key] === value) || item.course.semester !== registration.semester) { pending++; continue; }
        const result = item.results.find((entry) => entry.batch.courseId === item.courseId);
        if (!result) { pending++; continue; }
        const { componentScores, ...effective } = effectiveEntry(result);
        const row = { id: result.id, enrolmentId: enrolment.id, programmeId, session: enrolment.session.name, sessionDate: enrolment.session.startsAt.toISOString(), level: enrolment.level.name, semester: registration.semester, code: item.code, title: item.title, creditUnits: item.creditUnits, ...effective };
        rows.push(row); termRows.push(row);
      }
      terms.push({ enrolmentId: enrolment.id, session: enrolment.session.name, sessionDate: enrolment.session.startsAt.toISOString(), level: enrolment.level.name, semester: registration.semester, gpa: averageGrades(termRows, pending), pendingCount: pending });
    }
  }
  rows.sort((a,b)=>a.sessionDate.localeCompare(b.sessionDate)||a.semester-b.semester||a.code.localeCompare(b.code)||a.id.localeCompare(b.id));
  terms.sort((a,b)=> a.sessionDate.localeCompare(b.sessionDate)||a.semester-b.semester||a.enrolmentId.localeCompare(b.enrolmentId));
  return { rows, terms, cgpa: averageGrades(rows, terms.reduce((sum, term) => sum + term.pendingCount, 0), true) };
}

export const courseRosterWhere = (course) => ({ courseId: course.id, registration: { status: "APPROVED", semester: course.semester, enrolment: { ...enrolmentScope(course), status: "CONFIRMED", student: { user: { isActive: true, role: "STUDENT" }, application: { status: "ADMITTED" } } } } });

export const resultSnapshotHash = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
