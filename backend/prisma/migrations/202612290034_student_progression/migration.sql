-- No inferred progression rules or student promotions. Administrators explicitly configure
-- each programme level transition and the appointed HOD confirms every decision.
CREATE TABLE "academic_progression_rules" (
  "id" TEXT NOT NULL,
  "programmeId" TEXT NOT NULL,
  "fromLevelId" TEXT NOT NULL,
  "toLevelId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "updatedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "academic_progression_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "academic_progression_rules_distinct_levels" CHECK ("fromLevelId" <> "toLevelId")
);
CREATE UNIQUE INDEX "academic_progression_rules_programmeId_fromLevelId_key" ON "academic_progression_rules"("programmeId", "fromLevelId");
ALTER TABLE "academic_progression_rules" ADD CONSTRAINT "academic_progression_rules_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "academic_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "academic_progression_rules" ADD CONSTRAINT "academic_progression_rules_fromLevelId_fkey" FOREIGN KEY ("fromLevelId") REFERENCES "academic_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "academic_progression_rules" ADD CONSTRAINT "academic_progression_rules_toLevelId_fkey" FOREIGN KEY ("toLevelId") REFERENCES "academic_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "student_progression_decisions" (
  "id" TEXT NOT NULL,
  "sourceEnrolmentId" TEXT NOT NULL,
  "targetEnrolmentId" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "decidedBy" TEXT NOT NULL,
  "deciderName" TEXT NOT NULL,
  "ruleVersion" TEXT,
  "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_progression_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "student_progression_decisions_distinct_enrolments" CHECK ("sourceEnrolmentId" <> "targetEnrolmentId"),
  CONSTRAINT "student_progression_decisions_valid_outcome" CHECK (("outcome" = 'PROMOTE' AND "ruleVersion" IS NOT NULL) OR ("outcome" = 'REPEAT' AND "ruleVersion" IS NULL)),
  CONSTRAINT "student_progression_decisions_reason_check" CHECK (length(trim("reason")) > 0)
);
CREATE UNIQUE INDEX "student_progression_decisions_sourceEnrolmentId_key" ON "student_progression_decisions"("sourceEnrolmentId");
CREATE UNIQUE INDEX "student_progression_decisions_targetEnrolmentId_key" ON "student_progression_decisions"("targetEnrolmentId");
CREATE INDEX "student_progression_decisions_decidedAt_idx" ON "student_progression_decisions"("decidedAt");
CREATE INDEX "student_progression_decisions_appointmentId_idx" ON "student_progression_decisions"("appointmentId");
ALTER TABLE "student_progression_decisions" ADD CONSTRAINT "student_progression_decisions_sourceEnrolmentId_fkey" FOREIGN KEY ("sourceEnrolmentId") REFERENCES "student_enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_progression_decisions" ADD CONSTRAINT "student_progression_decisions_targetEnrolmentId_fkey" FOREIGN KEY ("targetEnrolmentId") REFERENCES "student_enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "student_progression_decisions" ADD CONSTRAINT "student_progression_decisions_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "academic_appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
