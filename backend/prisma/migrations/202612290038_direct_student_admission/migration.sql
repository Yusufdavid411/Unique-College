-- Existing applications retain the normal process and no direct-admission metadata.
ALTER TABLE "applications"
  ADD COLUMN "admissionSource" TEXT NOT NULL DEFAULT 'APPLICATION',
  ADD COLUMN "directAdmissionReason" TEXT,
  ADD COLUMN "directAdmittedBy" TEXT;
ALTER TABLE "applications" ADD CONSTRAINT "application_admission_source_valid" CHECK (
  ("admissionSource" = 'APPLICATION' AND "directAdmissionReason" IS NULL AND "directAdmittedBy" IS NULL) OR
  ("admissionSource" = 'DIRECT' AND "directAdmissionReason" IS NOT NULL AND LENGTH(BTRIM("directAdmissionReason")) >= 5
    AND "directAdmittedBy" IS NOT NULL AND "status" = 'ADMITTED' AND "admittedAt" IS NOT NULL
    AND "applicantId" IS NOT NULL AND "applicationNumber" IS NULL AND "submittedAt" IS NULL
    AND "formFeeAmount" IS NULL AND "screeningFeeAmount" IS NULL AND "acceptanceFeeAmount" IS NULL
    AND "declarationAccepted" = FALSE AND "requiresAcceptanceForm" = FALSE)
);
