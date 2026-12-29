import { Router } from "express";
import {
  deleteApplicantDocument,
  getApplicantDashboard,
  recordApplicantPayment,
  registerApplicant,
  submitApplicantApplication,
  updateApplicantApplication,
  uploadApplicantDocument,
  requireNoPendingReceipt,
  requireCompletedApplicationForm,
  withdrawApplicantPayment
} from "../controllers/applicantController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireApplicationJourney } from "../services/directStudentAdmission.js";
import { requireAdmissionsOpen } from "../services/admissionsPolicy.js";
import { requireFormAccess } from "../services/formAccess.js";
import { respondToOffer } from "../controllers/handoverController.js";
import { documentUpload } from "../middleware/upload.js";
import { validate } from "../middleware/validate.js";
import {
  applicantApplicationSchema,
  applicantDocumentSchema,
  applicantPaymentSchema,
  applicantRegisterSchema
} from "../validators/schemas.js";

const router = Router();
const upload = documentUpload("documents");

router.post("/register", requireAdmissionsOpen, validate(applicantRegisterSchema), registerApplicant);
router.use(requireAuth, requireRole("APPLICANT", "STUDENT"), requireApplicationJourney);
router.get("/dashboard", getApplicantDashboard);
router.post("/offer-response", respondToOffer);
router.patch("/application", requireFormAccess, validate(applicantApplicationSchema), updateApplicantApplication);
router.post("/application/submit", requireFormAccess, submitApplicantApplication);
router.post("/documents", requireFormAccess, requireCompletedApplicationForm, upload.single("file"), validate(applicantDocumentSchema), uploadApplicantDocument);
router.delete("/documents/:documentId", deleteApplicantDocument);
router.post("/payments", requireNoPendingReceipt, upload.single("proof"), validate(applicantPaymentSchema), recordApplicantPayment);
router.delete("/payments/:paymentId", withdrawApplicantPayment);

export default router;
