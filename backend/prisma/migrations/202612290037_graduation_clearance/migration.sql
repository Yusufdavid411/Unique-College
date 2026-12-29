-- Existing records remain nullable and are never backfilled by inference.
ALTER TABLE "academic_completion_records"
  ADD COLUMN "completionSessionId" TEXT,
  ADD COLUMN "completionLevelId" TEXT,
  ADD COLUMN "completionDepartmentId" TEXT;
ALTER TABLE "academic_completion_records"
  ADD CONSTRAINT "academic_completion_records_completionSessionId_fkey" FOREIGN KEY ("completionSessionId") REFERENCES "academic_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "academic_completion_records_completionLevelId_fkey" FOREIGN KEY ("completionLevelId") REFERENCES "academic_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "academic_completion_records_completionDepartmentId_fkey" FOREIGN KEY ("completionDepartmentId") REFERENCES "academic_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "academic_completion_clearance_scope_complete" CHECK (
    ("completionSessionId" IS NULL AND "completionLevelId" IS NULL AND "completionDepartmentId" IS NULL) OR
    ("completionSessionId" IS NOT NULL AND "completionLevelId" IS NOT NULL AND "completionDepartmentId" IS NOT NULL AND "status" = 'APPROVED')
  );
CREATE INDEX "academic_completion_records_completion_scope_idx" ON "academic_completion_records"("completionSessionId","completionDepartmentId","completionLevelId");
