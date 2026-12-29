import { admissionSessionFields } from "../services/applicationAdmissionSession.js";
import { prisma } from "../config/prisma.js";
import { created, ok } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { fileMetadata } from "../services/uploadService.js";
import { hasPermission } from "../services/permissions.js";
import { auditedMutation } from "../services/audit.js";
import { Prisma } from "@prisma/client";
import { applicationStatusMessage, canReviewTransition, hasVerifiedAdmissionDocuments, reviewStatusesFor } from "../services/admissionWorkflow.js";
import { formAccessFor } from "../services/formAccess.js";
import { readyForReview } from "../services/applicationReview.js";
import { attemptStatusEmail, statusEmailConfigured } from "../services/statusEmail.js";
import { acceptancePolicy, admissionProgressFor, admissionFailure } from "../services/acceptance.js";
import { studentProfileData, assignEntryAcademicDetails } from "../services/studentRecords.js";
import { studentCredentials } from "../services/studentIdentity.js";
import { screened, documentsPolicy, validateLetterPolicy, renderAdmissionMessage, screeningPolicy, screeningProgress } from "../services/admissionDocuments.js";
import { feeVerified } from "../services/paymentEligibility.js";
import { notificationAudience } from "../services/applicationBulkNotifications.js";
import { releaseAdmissionLetterInTransaction } from "../services/admissionLetters.js";
import { applicationProgress } from "../services/applicationProgress.js";

const applicationDetails = {
  applicant: { select: { id: true, name: true, email: true, role: true, isActive: true, portalUsername: true, officialEmail: true } },
  documents: { where: { supersededAt: null }, orderBy: { createdAt: "desc" } },
  payments: { orderBy: { createdAt: "desc" } },
  statusHistory: { orderBy: { createdAt: "desc" } }, schoolForms: true, admissionLetters: { orderBy: { version: "desc" }, take: 1 }
};



export const createApplication = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: "Passport photograph is required" });
  }

  const metadata = fileMetadata(req.file, "applications");
  const application = await prisma.application.create({
    data: {
      ...req.body,
      previousQualification: req.body.previousQualification || "Not provided",
      dateOfBirth: new Date(req.body.dateOfBirth),
      passportPath: metadata.path,
      passportFileType: metadata.fileType,
      passportFileSize: metadata.fileSize
    }
  });

  created(res, application, "Application submitted successfully");
});

export const listApplications = asyncHandler(async (req, res) => {
  const status = req.query.status;
  const applications = await prisma.application.findMany({
    where: { isTest: false, admissionSource: "APPLICATION", ...(status ? { status } : {}) },
    select: {
      id: true, isTest: true, applicationNumber: true, fullName: true, email: true, status: true, admissionSessionId: true,
      admissionSource: true, offerIssuedAt: true, admittedAt: true, screeningResultAt: true,
      statusHistory:{where:{OR:[{kind:{in:["SCREENING_SCHEDULE","SCREENING_RESULT"]}},{toStatus:{in:["ACCEPTED","ADMITTED","REJECTED","INTERVIEW_SCHEDULED"]}}]},take:1,select:{kind:true,toStatus:true}},
      applicant: { select: { isActive: true, role: true } }, offerResponse: true,
      acceptanceFeeAmount: true, clearanceStatus: true, requiresAcceptanceForm: true, declarationAccepted: true,
      schoolForms: { select: { kind: true, status: true } }, admissionLetters: { take: 1, select: { id: true } },
      documents: { where: { supersededAt: null }, select: { type: true, reviewStatus: true } },
      submittedAt: true, createdAt: true, updatedAt: true, courseOfInterest: true, formFeeAmount: true, screeningStatus: true, screeningAt: true, screeningVenue: true, screeningFeeAmount: true, entranceExamScore: true,
      payments: { select: { status: true, amount: true, type: true, currency: true, isTest: true, provider: true } }
    },
    orderBy: { createdAt: "desc" }
  });

  const screeningFee = (await screeningPolicy(prisma)).amount;
  ok(res, applications.map(({ documents, schoolForms, admissionLetters, statusHistory, declarationAccepted, requiresAcceptanceForm, clearanceStatus, acceptanceFeeAmount, ...application }) => {
    const reviewReady = readyForReview(application);
    const activeApplicant = application.applicant?.isActive && application.applicant.role === "APPLICANT";
    const finalAdmissionReady = Boolean(activeApplicant && reviewReady && application.status === "ACCEPTED" && declarationAccepted && hasVerifiedAdmissionDocuments(documents || []) &&
      !admissionFailure({ ...application, schoolForms, admissionLetters, requiresAcceptanceForm, clearanceStatus, acceptanceFeeAmount }) && !admissionPaymentBlockerFor(application));
    const progress = applicationProgress({ ...application, documents, schoolForms, admissionLetters, declarationAccepted, requiresAcceptanceForm, clearanceStatus, acceptanceFeeAmount }, screeningFee);
    return { ...application, ...admissionSessionFields({...application,admissionLetters,statusHistory}), ...progress, courseOfInterest: reviewReady ? application.courseOfInterest : null, reviewReady, notificationAudience: activeApplicant ? notificationAudience(application) : null, finalAdmissionReady };
  }));
});

function admissionPaymentBlockerFor(application) {
  if (!formAccessFor(application).unlocked) return "The application fee must be verified before issuing an offer or confirming admission.";
  if (application.screeningStatus === "PASSED" && !feeVerified(application, "SCREENING_FEE", application.screeningFeeAmount)) return "The screening fee must be verified before issuing an offer or confirming admission.";
  return null;
}

async function reviewResponse(application) {
  const reviewReady = readyForReview(application);
  const paymentConfirmed = formAccessFor(application).unlocked;
  if (!reviewReady) return {
    ...admissionSessionFields(application), updatedAt: application.updatedAt,
    id: application.id, isTest: application.isTest, fullName: application.fullName, applicationNumber: application.applicationNumber, applicant: application.applicant,
    status: application.status, submittedAt: application.submittedAt, paymentConfirmed, reviewReady,
    reviewNote: application.reviewNote, statusHistory: application.statusHistory, emailConfigured: statusEmailConfigured(),
    payments: application.payments.filter((payment) => payment.status === "VERIFIED"), allowedStatuses: []
  };
  const admissionPaymentBlocker = admissionPaymentBlockerFor(application);
  const screeningFee = application.screeningFeeAmount == null && application.screeningStatus === "APPROVED" ? (await screeningPolicy(prisma)).amount : undefined;
  const screeningPaid = screeningProgress(application, screeningFee).paid;
  const admissionDocumentsReady = Boolean(application.applicant && application.declarationAccepted && hasVerifiedAdmissionDocuments(application.documents || []));
  const acceptancePaymentRecorded = application.status === "ACCEPTED" && application.payments.some((payment) => payment.type === "ACCEPTANCE_FEE" && ["PENDING", "VERIFIED"].includes(payment.status));
  let letterSetupBlocker = null;
  if (application.status === "ACCEPTED" && !application.admissionLetters?.length) {
    try { validateLetterPolicy(await documentsPolicy(prisma)); }
    catch (error) { if (error.statusCode !== 422) throw error; letterSetupBlocker = error.message; }
  }
  const allowedStatuses = reviewStatusesFor(application.status).filter((status) => {
    if (status === application.status) return true;
    if (acceptancePaymentRecorded && ["RETURNED", "REJECTED"].includes(status)) return false;
    if (status === "SCREENING_APPROVED") return (application.screeningStatus || "NOT_SCHEDULED") === "NOT_SCHEDULED";
    if (status === "ACCEPTED") return screened(application) && !admissionPaymentBlocker;
    if (status === "ADMITTED") return !admissionFailure(application) && !admissionPaymentBlocker && !letterSetupBlocker;
    return true;
  });
  return { ...application, ...admissionSessionFields(application), ...applicationProgress(application, screeningFee), admission: admissionProgressFor(application), reviewReady, paymentConfirmed, screeningPaid, admissionPaymentBlocker, letterSetupBlocker, admissionDocumentsReady, acceptancePaymentRecorded, allowedStatuses, emailConfigured: statusEmailConfigured() };
}

export const getApplication = asyncHandler(async (req, res) => {
  const application = await prisma.application.findUnique({ where: { id: req.params.id }, include: applicationDetails });
  if (!application || application.admissionSource === "DIRECT") {
    return res.status(404).json({ success: false, message: "Application not found. Directly admitted student records are managed under Students." });
  }
  ok(res, await reviewResponse(application));
});

export const updateApplicationStatus = asyncHandler(async (req, res) => {
  if (["ACCEPTED", "ADMITTED"].includes(req.body.status) && !hasPermission(req.user, "applications.admit")) {
    return res.status(403).json({ success: false, message: "Admission approval permission required" });
  }
  const current = await prisma.application.findUnique({
    where: { id: req.params.id },
    include: { applicant: true, documents: { where: { supersededAt: null } }, payments: true, schoolForms: true, admissionLetters: { take: 1 } }
  });
  if (!current) return res.status(404).json({ success: false, message: "Application not found" });
  if (!readyForReview(current)) return res.status(409).json({ success: false, message: "Only a paid, submitted application can be reviewed. Wait for the applicant to submit their form." });
  if (!canReviewTransition(current.status, req.body.status)) return res.status(409).json({ success: false, message: "This decision is not available from the current application status" });
  const approveScreening = req.body.status === "SCREENING_APPROVED";
  if (approveScreening && (!current.applicant?.isActive || (current.screeningStatus || "NOT_SCHEDULED") !== "NOT_SCHEDULED")) return res.status(409).json({ success: false, message: "Only active applicants awaiting a screening decision can be accepted for screening." });
  if (req.body.status === "ACCEPTED" && current.status !== "ACCEPTED" && !screened(current)) return res.status(409).json({ message: "Publish a successful screening result before issuing an admission offer." });
  if (req.body.status === "ADMITTED" && current.status !== "ADMITTED" && admissionFailure(current)) return res.status(409).json({ success: false, message: admissionFailure(current) });
  if (current.status === "ACCEPTED" && !["ACCEPTED", "ADMITTED"].includes(req.body.status) && current.payments.some((payment) => payment.type === "ACCEPTANCE_FEE" && ["PENDING", "VERIFIED"].includes(payment.status))) return res.status(409).json({ success: false, message: "An acceptance payment is recorded. Resolve it with admissions before withdrawing this offer." });
  const statusMessage = applicationStatusMessage(req.body.status, req.body.reviewNote);
  if (req.body.status === "REJECTED" && !statusMessage) return res.status(422).json({ success: false, message: "Enter the exact issue before rejecting this application." });
  if (["ACCEPTED", "ADMITTED"].includes(req.body.status) && current.status !== req.body.status) {
    const paymentBlocker = admissionPaymentBlockerFor(current);
    if (paymentBlocker) return res.status(409).json({ success: false, message: paymentBlocker });
  }
  if (["ACCEPTED", "ADMITTED"].includes(req.body.status) && current.status !== req.body.status && (!current.applicant || !current.declarationAccepted || !hasVerifiedAdmissionDocuments(current.documents))) {
    return res.status(422).json({ success: false, message: "Admission requires an applicant account, verified form payment, declaration, and verified supporting documents" });
  }

  let credentials = null;
  const data = {
    status: approveScreening ? "REVIEWED" : req.body.status,
    ...(approveScreening ? { screeningStatus: "APPROVED" } : ["RETURNED", "REJECTED"].includes(req.body.status) && ["APPROVED", "SCHEDULED"].includes(current.screeningStatus) ? { screeningStatus: "NOT_SCHEDULED", screeningAt: null, screeningVenue: null, screeningInstructions: null } : {}),
    reviewNote: statusMessage,
    ...(req.body.interviewDate !== undefined ? { interviewDate: req.body.interviewDate ? new Date(req.body.interviewDate) : null } : {}),
    entranceExamScore: req.body.entranceExamScore,
    interviewScore: req.body.interviewScore,
    ...(req.body.dateResumed !== undefined ? { dateResumed: req.body.dateResumed ? new Date(req.body.dateResumed) : null } : {})
  };

  if (req.body.status === "ADMITTED" && current.applicant && current.status !== "ADMITTED") {
    credentials = studentCredentials(current);
    data.studentNumber = credentials.studentNumber;
    data.admittedAt = new Date();
  }

  const application = await auditedMutation(prisma, { actorId: req.user.id, action: "application.status:" + req.body.status, targetType: "application", targetId: current.id }, async (transaction) => {
    const latest = await transaction.application.findUnique({ where: { id: current.id }, include: { applicant: true, documents: { where: { supersededAt: null } }, payments: true, schoolForms: true, admissionLetters: { take: 1 } } });
    if (!latest || latest.status !== current.status || !readyForReview(latest)) throw Object.assign(new Error("This application changed. Refresh before saving."), { statusCode: 409 });
    if (approveScreening && (!latest.applicant?.isActive || (latest.screeningStatus || "NOT_SCHEDULED") !== "NOT_SCHEDULED")) throw Object.assign(new Error("Screening eligibility changed. Refresh before saving."), { statusCode: 409 });
    if (["ACCEPTED", "ADMITTED"].includes(req.body.status) && latest.status !== req.body.status) {
      const paymentBlocker = admissionPaymentBlockerFor(latest);
      if (paymentBlocker) throw Object.assign(new Error(paymentBlocker), { statusCode: 409 });
    }
    if (latest.status === "ACCEPTED" && !["ACCEPTED", "ADMITTED"].includes(req.body.status) && latest.payments.some((payment) => payment.type === "ACCEPTANCE_FEE" && ["PENDING", "VERIFIED"].includes(payment.status))) throw Object.assign(new Error("Resolve the recorded acceptance payment before withdrawing this offer."), { statusCode: 409 });
    if (req.body.status === "ADMITTED" && current.status !== "ADMITTED") {
      const issue = admissionFailure(latest);
      if (issue || !hasVerifiedAdmissionDocuments(latest.documents) || !latest.declarationAccepted) throw Object.assign(new Error(issue || "Verify all required admission documents before admitting."), { statusCode: 409 });
    }
    if (req.body.status === "ACCEPTED" && (current.status !== "ACCEPTED" || current.acceptanceFeeAmount == null)) {
      if (!screened(latest)) throw Object.assign(new Error("A successful screening result is required before an offer."), { statusCode: 409 });
      data.acceptanceFeeAmount = current.acceptanceFeeAmount ?? (await acceptancePolicy(transaction)).amount;
      data.offerIssuedAt = new Date();
      data.offerResponse = "PENDING";
      data.offerRespondedAt = null;
      data.clearanceStatus = "PENDING";
      data.clearanceNote = null;
      data.clearedBy = null;
      data.clearedAt = null;
    }
    let letterEventId = null;
    if (req.body.status === "ADMITTED") {
      const issued = await releaseAdmissionLetterInTransaction(transaction, current.id, req.user, undefined, { notify: current.status === "ADMITTED" });
      letterEventId = issued.eventId;
    }
    if (credentials) {
      const profile=await transaction.studentProfile.upsert({ where: { userId: current.applicant.id }, update: {}, create: studentProfileData(latest) });
      await assignEntryAcademicDetails(transaction,latest,profile,req.user.id);
      await transaction.user.update({
        where: { id: current.applicant.id },
        data: {
          role: "STUDENT",
          portalUsername: credentials.portalUsername,
          officialEmail: credentials.officialEmail,
          mustChangePassword: false
        }
      });
    }
    const changed = await transaction.application.updateMany({
      where: { id: req.params.id, status: current.status, updatedAt: current.updatedAt },
      data
    });
    if (!changed.count) throw Object.assign(new Error("This application changed during review. Reload it before saving."), { statusCode: 409 });
    const policy = req.body.status === "ACCEPTED" && current.status !== "ACCEPTED" ? await documentsPolicy(transaction) : null;
    const history = await transaction.applicationStatusHistory.create({
      data: {
        applicationId: current.id,
        fromStatus: current.status,
        toStatus: data.status,
        note: statusMessage,
        changedBy: req.user.name,
        ...(policy ? { notificationSubject: "Admission offer ready", notificationText: renderAdmissionMessage(policy.offerMessage, { programme: current.courseOfInterest }) } : {}),
        ...(approveScreening ? { kind: "SCREENING_APPROVAL", notificationSubject: "Application accepted for screening", notificationText: statusMessage } : {}),
        ...(req.body.status === "ADMITTED" && current.status !== "ADMITTED" ? { notificationSubject: "Admission confirmed — your documents are ready", notificationText: "Congratulations! Your admission is confirmed. Your admission letter and submitted acceptance form are available in your applicant Print centre and student Documents & receipts. Sign in at https://portal.uniquecollegekwali.com/ using your existing email and password. Your applicant portal remains accessible." } : {}),
        ...(approveScreening || current.status !== data.status ? { emailStatus: "PENDING", emailRecipient: current.applicant?.email || current.email } : {})
      }
    });
    return { updated: await transaction.application.findUnique({ where: { id: req.params.id }, include: applicationDetails }), historyId: approveScreening || current.status !== data.status ? history?.id : null, letterEventId };
  }, { isolationLevel: "Serializable", timeout: 25000 });

  const email = await attemptStatusEmail(application.historyId);
  if (application.letterEventId) await attemptStatusEmail(application.letterEventId);
  const refreshed = await prisma.application.findUnique({ where: { id: current.id }, include: applicationDetails });
  ok(res, { application: await reviewResponse(refreshed), credentials, email }, credentials ? "Applicant admitted and student credentials created" : "Application status updated");
});

export const retryApplicationNotification = asyncHandler(async (req, res) => {
  if (!statusEmailConfigured()) return res.status(503).json({ message: "Configure a verified email sender before sending notifications." });
  const history = await prisma.applicationStatusHistory.findFirst({ where: { applicationId: req.params.id, emailStatus: { in: ["PENDING", "FAILED", "SENDING"] }, emailRecipient: { not: null } }, orderBy: { createdAt: "desc" } });
  if (!history) return ok(res, { status: "UNCHANGED" }, "No pending email notification.");
  const email = await attemptStatusEmail(history.id);
  ok(res, email, email.status === "SENT" ? "Notification accepted by the email provider." : "Email is still pending. Wait a minute before retrying; check sender configuration if this continues.");
});

export const reviewApplicationDocument = asyncHandler(async (req, res) => {
  const application = await prisma.application.findUnique({ where: { id: req.params.id }, include: { payments: true } });
  if (!application || !readyForReview(application)) return res.status(409).json({ success: false, message: "Documents can be reviewed only after payment and application submission." });
  if (application.status === "ADMITTED") return res.status(409).json({ success: false, message: "Admission is final. Student document changes require the student records workflow." });
  const document = await prisma.applicationDocument.findFirst({
    where: { id: req.params.documentId, applicationId: req.params.id, supersededAt: null }
  });
  if (!document) return res.status(404).json({ success: false, message: "Document not found" });
  const updated = await auditedMutation(prisma, { actorId: req.user.id, action: "document.review:" + req.body.reviewStatus, targetType: "document", targetId: document.id }, async (transaction) => {
    const latest = await transaction.application.findUnique({ where: { id: application.id }, include: { payments: true } });
    if (!latest || latest.status === "ADMITTED" || !readyForReview(latest)) throw Object.assign(new Error("The admission record changed. Refresh before reviewing documents."), { statusCode: 409 });
    if (latest.clearanceStatus === "CLEARED" && req.body.reviewStatus !== "VERIFIED") await transaction.application.update({ where: { id: latest.id }, data: { clearanceStatus: "PENDING", clearedBy: null, clearedAt: null } });
    return transaction.applicationDocument.update({ where: { id: document.id, supersededAt: null }, data: { reviewStatus: req.body.reviewStatus, reviewNote: req.body.reviewNote || null } });
  }, { isolationLevel: "Serializable", timeout: 15000 });
  ok(res, updated, "Document review updated");
});

export const reviewApplicationPayment = asyncHandler(async (req, res) => {
  const payment = await prisma.payment.findFirst({
    where: { id: req.params.paymentId, applicationId: req.params.id }
  });
  if (!payment) return res.status(404).json({ success: false, message: "Payment not found" });
  if (payment.provider === "FLUTTERWAVE") return res.status(409).json({ success: false, message: "Flutterwave payment status is verified automatically and cannot be overridden here." });
  if (payment.status === "CANCELLED") return res.status(409).json({ success: false, message: "This receipt was withdrawn by the applicant" });
  if (payment.type === "APPLICATION_FEE" && req.body.status === "VERIFIED") {
    const application = await prisma.application.findUnique({ where: { id: req.params.id } });
    if (application.formFeeAmount !== null && !new Prisma.Decimal(payment.amount).equals(application.formFeeAmount)) return res.status(422).json({ success: false, message: "The recorded amount must match the applicant's quoted form fee before verification" });
  }
  const updated = await auditedMutation(prisma, { actorId: req.user.id, action: "payment.review:" + req.body.status, targetType: "payment", targetId: payment.id }, async (transaction) => {
    if (req.body.status === "PENDING" && payment.status !== "PENDING") {
      const pending = await transaction.payment.findFirst({ where: { applicationId: payment.applicationId, status: "PENDING", id: { not: payment.id } }, select: { id: true } });
      if (pending) throw Object.assign(new Error("Another receipt is already awaiting review"), { statusCode: 409 });
    }
    const changed = await transaction.payment.updateMany({ where: { id: payment.id, status: payment.status, updatedAt: payment.updatedAt }, data: {
      status: req.body.status,
      reviewNote: req.body.reviewNote || null,
      verifiedAt: req.body.status === "VERIFIED" ? new Date() : null
    } });
    if (!changed.count) throw Object.assign(new Error("The receipt changed. Reload it before reviewing."), { statusCode: 409 });
    return transaction.payment.findUnique({ where: { id: payment.id } });
  }, { isolationLevel: "Serializable", timeout: 15000 });
  ok(res, updated, "Payment review updated");
});

export const deleteApplicantAccount = asyncHandler(async (req, res) => {
  await auditedMutation(prisma, { actorId: req.user.id, action: "applicant.account_deleted", targetType: "application", targetId: req.params.id }, async (transaction) => {
    const application = await transaction.application.findUnique({
      where: { id: req.params.id },
      select: { status: true, applicant: { select: { id: true, email: true, role: true, studentProfile: { select: { id: true } } } } }
    });
    if (!application?.applicant) throw Object.assign(new Error("No applicant account is linked to this application."), { statusCode: 404 });
    const applicant = application.applicant;
    if (application.status === "ADMITTED" || applicant.role !== "APPLICANT" || applicant.studentProfile) {
      throw Object.assign(new Error("Admitted student and non-applicant accounts cannot be deleted here."), { statusCode: 409 });
    }
    if (req.body.confirmation.toLowerCase() !== applicant.email.toLowerCase()) {
      throw Object.assign(new Error("Enter the exact account email to confirm deletion."), { statusCode: 422 });
    }
    const deleted = await transaction.user.deleteMany({ where: { id: applicant.id, role: "APPLICANT", email: applicant.email } });
    if (!deleted.count) throw Object.assign(new Error("The account changed. Refresh before trying again."), { statusCode: 409 });
    return deleted;
  }, { isolationLevel: "Serializable", timeout: 15000 });
  ok(res, null, "Applicant account deleted. The email can be used to register again. The application and payment records were retained.");
});

export const deleteApplication = asyncHandler(async (req, res) => {
  await auditedMutation(prisma, { actorId: req.user.id, action: "application.deleted", targetType: "application", targetId: req.params.id }, async (transaction) => {
    const application = await transaction.application.findUnique({ where: { id: req.params.id }, include: { payments: true } });
    if (application?.status === "ADMITTED" || application?.payments.some((payment) => payment.type === "ACCEPTANCE_FEE" && ["PENDING", "VERIFIED"].includes(payment.status))) throw Object.assign(new Error("Student records and acceptance payments must be retained. Use the archival workflow instead of deleting them."), { statusCode: 409 });
    return transaction.application.delete({ where: { id: req.params.id } });
  }, { isolationLevel: "Serializable", timeout: 15000 });
  ok(res, null, "Application deleted");
});
