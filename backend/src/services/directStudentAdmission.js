import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { auditedMutation } from "./audit.js";
import { studentCredentials } from "./studentIdentity.js";
import { studentProfileData } from "./studentRecords.js";
import { fail, uuid } from "./academicFlow.js";

function phoneIdentity(value) {
  const digits = value.replace(/[^0-9]/g, "");
  return /^0[0-9]{10}$/.test(digits) ? "234" + digits.slice(1) : digits;
}
export const directAdmissionSchema = z.object({
  fullName: z.string().trim().min(2).max(150).transform(value => value.replace(/\s+/g, " ")),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()),
  phoneNumber: z.string().trim().min(7).max(30).regex(/^[+\d\s()-]+$/)
    .refine(value => /^\d{7,15}$/.test(phoneIdentity(value)), "Enter a valid contact phone number."),
  departmentId: uuid, programmeId: uuid, sessionId: uuid, levelId: uuid,
  reason: z.string().trim().min(5).max(1000), confirmed: z.literal(true)
}).strict();

export async function createDirectStudentAdmission(database, actorId, input) {
  // Use the same random initial-password construction and hashing as staff creation.
  // Do not send an email or record a password in an audit/event row.
  const initialPassword = "Uc!" + crypto.randomBytes(16).toString("base64url") + "7";
  const passwordHash = await bcrypt.hash(initialPassword, 12);
  const created = await auditedMutation(database, {
    actorId, action: "student.direct_admission", targetType: "application"
  }, async transaction => {
    const actor = await transaction.user.findFirst({ where: { id: actorId, role: "ADMIN", isActive: true }, select: { id: true } });
    if (!actor) throw fail("An active administrator must confirm direct admission.", 403);
    const [programme, session, level] = await Promise.all([
      transaction.academicProgramme.findFirst({ where: { id: input.programmeId, departmentId: input.departmentId, isActive: true, department: { isActive: true } }, include: { department: true } }),
      transaction.academicSession.findFirst({ where: { id: input.sessionId, isActive: true } }),
      transaction.academicLevel.findFirst({ where: { id: input.levelId, isActive: true } })
    ]);
    if (!programme || !session || !level) throw fail("Choose an active programme in that department, academic session and level.", 422);
    const email = { equals: input.email, mode: "insensitive" };
    if (await transaction.user.findFirst({ where: { OR: [{ email }, { officialEmail: email }, { portalUsername: email }] }, select: { id: true } })
      || await transaction.application.findFirst({ where: { email }, select: { id: true } })) {
      throw fail("This email is already associated with a school account or application. Review the existing record instead.");
    }
    const matchingNames = await transaction.application.findMany({ where: { fullName: { equals: input.fullName, mode: "insensitive" } }, select: { phoneNumber: true } });
    if (matchingNames.some(row => phoneIdentity(row.phoneNumber) === phoneIdentity(input.phoneNumber))) {
      throw fail("A student or applicant with this name and contact phone already exists. Verify the person's existing record.");
    }
    const applicationId = crypto.randomUUID();
    const credentials = studentCredentials({ id: applicationId });
    if (credentials.officialEmail.toLowerCase() === input.email || await transaction.user.findFirst({
      where: { OR: [{ email: credentials.officialEmail }, { officialEmail: credentials.officialEmail }, { portalUsername: credentials.portalUsername }] }, select: { id: true }
    })) throw fail("The generated student identifier overlaps an existing login. Please retry once.");
    const user = await transaction.user.create({ data: {
      name: input.fullName, email: input.email, passwordHash, role: "STUDENT",
      portalUsername: credentials.portalUsername, officialEmail: credentials.officialEmail, mustChangePassword: false
    }, select: { id: true, name: true, email: true, portalUsername: true } });
    const admittedAt = new Date();
    // The Application row is the required parent of StudentProfile. Explicit
    // provenance distinguishes it from a submitted/paid application; all fee,
    // declaration, screening, acceptance and submission evidence remains absent.
    const application = await transaction.application.create({ data: {
      id: applicationId, applicantId: user.id, fullName: input.fullName, email: input.email, phoneNumber: input.phoneNumber,
      courseOfInterest: programme.name, studentNumber: credentials.studentNumber, nationality: null,
      status: "ADMITTED", admittedAt, requiresAcceptanceForm: false, admissionSource: "DIRECT", admissionSessionId: session.id,
      directAdmissionReason: input.reason, directAdmittedBy: actorId
    } });
    const profile = await transaction.studentProfile.create({ data: studentProfileData(application) });
    const enrolment = await transaction.studentEnrolment.create({ data: {
      studentId: profile.id, programmeId: programme.id, sessionId: session.id, levelId: level.id,
      status: "CONFIRMED", assignedBy: actorId, confirmedAt: admittedAt
    }, select: { id: true } });
    await transaction.auditLog.create({ data: {
      actorId, action: "student.direct_admission_enrolment_confirmed", targetType: "enrolment", targetId: enrolment.id
    } });
    return {
      id: application.id, studentId: profile.id, studentNumber: application.studentNumber,
      name: user.name, email: user.email, portalUsername: user.portalUsername,
      sessionId: session.id, departmentId: programme.departmentId, programmeId: programme.id, levelId: level.id
    };
  }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 });
  return { ...created, initialPassword };
}

// Direct students have the normal student login and academic access. They must
// not enter the purchase/receipt/offer workflow for a nonexistent application.
export async function assertApplicationJourney(database, user) {
  if (user.role !== "STUDENT") return;
  const application = await database.application.findUnique({ where: { applicantId: user.id }, select: { admissionSource: true } });
  if (application?.admissionSource === "DIRECT") throw fail("Your student record was created directly by the registry. Sign in through the Student Portal; the applicant form and payment process does not apply.", 403);
}
export const requireApplicationJourney = asyncHandler(async (req, res, next) => {
  await assertApplicationJourney(prisma, req.user);
  next();
});
