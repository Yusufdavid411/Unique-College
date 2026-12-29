-- Existing records intentionally remain unclassified until confirmed by an administrator.
ALTER TABLE "applications" ADD COLUMN "admissionSessionId" TEXT;
CREATE INDEX "applications_admissionSessionId_idx" ON "applications"("admissionSessionId");
ALTER TABLE "applications" ADD CONSTRAINT "applications_admissionSessionId_fkey" FOREIGN KEY ("admissionSessionId") REFERENCES "academic_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
