-- Descriptive department duties do not create memberships or formal academic authority.
CREATE TABLE "department_staff_duties" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "departmentId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "titleKey" TEXT NOT NULL,
  "assignedBy" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "endedBy" TEXT,
  CONSTRAINT "department_staff_duties_end_check" CHECK (("endedAt" IS NULL) = ("endedBy" IS NULL)),
  CONSTRAINT "department_staff_duties_end_time_check" CHECK ("endedAt" IS NULL OR "endedAt" >= "assignedAt"),
  CONSTRAINT "department_staff_duties_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "academic_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "department_staff_duties_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "department_staff_duties_one_active_title" ON "department_staff_duties"("departmentId", "staffId", "titleKey") WHERE "endedAt" IS NULL;
CREATE INDEX "department_staff_duties_departmentId_endedAt_idx" ON "department_staff_duties"("departmentId", "endedAt");
CREATE INDEX "department_staff_duties_staffId_endedAt_idx" ON "department_staff_duties"("staffId", "endedAt");
