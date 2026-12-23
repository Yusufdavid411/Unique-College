CREATE TABLE "academic_grading_policies" (
 "id" TEXT PRIMARY KEY, "programmeId" TEXT NOT NULL, "sessionId" TEXT NOT NULL,
 "name" TEXT NOT NULL, "scaleMax" DECIMAL(5,2) NOT NULL, "components" JSONB NOT NULL,
 "bands" JSONB NOT NULL, "repeatRule" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT',
 "createdBy" TEXT NOT NULL, "approvedBy" TEXT, "approvedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "academic_grading_policies_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "academic_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "academic_grading_policies_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "academic_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "academic_grading_policies_programmeId_sessionId_key" ON "academic_grading_policies"("programmeId", "sessionId");
ALTER TABLE "course_result_batches" ADD COLUMN "gradingPolicyId" TEXT;
ALTER TABLE "course_result_batches" ADD CONSTRAINT "course_result_batches_gradingPolicyId_fkey" FOREIGN KEY ("gradingPolicyId") REFERENCES "academic_grading_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "course_result_entries" ADD COLUMN "componentScores" JSONB;
CREATE TABLE "academic_result_corrections" (
 "id" TEXT PRIMARY KEY, "entryId" TEXT NOT NULL, "oldScore" DECIMAL(5,2) NOT NULL, "newScore" DECIMAL(5,2) NOT NULL,
 "componentScores" JSONB, "reason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DEPARTMENT_REVIEW',
 "history" JSONB NOT NULL DEFAULT '[]', "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, "appliedAt" TIMESTAMP(3),
 CONSTRAINT "academic_result_corrections_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "course_result_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "academic_result_corrections_entryId_status_idx" ON "academic_result_corrections"("entryId", "status");
CREATE TABLE "academic_transcript_requests" (
 "id" TEXT PRIMARY KEY, "studentId" TEXT NOT NULL, "programmeId" TEXT NOT NULL, "purpose" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'REQUESTED', "reviewNote" TEXT, "reviewedBy" TEXT, "issuedAt" TIMESTAMP(3), "snapshot" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "academic_transcript_requests_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "academic_transcript_requests_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "academic_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "academic_transcript_requests_studentId_createdAt_idx" ON "academic_transcript_requests"("studentId", "createdAt");
CREATE INDEX "academic_transcript_requests_status_createdAt_idx" ON "academic_transcript_requests"("status", "createdAt");
CREATE TABLE "academic_completion_records" (
 "id" TEXT PRIMARY KEY, "studentId" TEXT NOT NULL, "programmeId" TEXT NOT NULL, "qualification" TEXT NOT NULL,
 "completionDate" TIMESTAMP(3) NOT NULL, "reviewBasis" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
 "createdBy" TEXT NOT NULL, "reviewedBy" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "academic_completion_records_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "student_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "academic_completion_records_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "academic_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "academic_completion_records_studentId_programmeId_key" ON "academic_completion_records"("studentId", "programmeId");
CREATE INDEX "academic_completion_records_status_updatedAt_idx" ON "academic_completion_records"("status", "updatedAt");
