-- Department staff assignments are distinct from academic officer appointments,
-- login identities, personal course assignments and student access.
CREATE TABLE "department_staff_memberships" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "departmentId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "position" TEXT NOT NULL,
  "assignedBy" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "endedBy" TEXT,
  CONSTRAINT "department_staff_memberships_end_check" CHECK (("endedAt" IS NULL) = ("endedBy" IS NULL)),
  CONSTRAINT "department_staff_memberships_end_time_check" CHECK ("endedAt" IS NULL OR "endedAt" >= "assignedAt"),
  CONSTRAINT "department_staff_memberships_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "academic_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "department_staff_memberships_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "department_staff_memberships_one_active" ON "department_staff_memberships"("departmentId", "staffId") WHERE "endedAt" IS NULL;
CREATE INDEX "department_staff_memberships_departmentId_endedAt_idx" ON "department_staff_memberships"("departmentId", "endedAt");
CREATE INDEX "department_staff_memberships_staffId_endedAt_idx" ON "department_staff_memberships"("staffId", "endedAt");
CREATE TABLE "department_staff_notices" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "departmentId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "senderName" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "timetableFrom" TEXT,
  "timetableThrough" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "department_staff_notices_timetable_check" CHECK (("timetableFrom" IS NULL) = ("timetableThrough" IS NULL)),
  CONSTRAINT "department_staff_notices_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "academic_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "department_staff_notices_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "department_staff_notices_departmentId_createdAt_idx" ON "department_staff_notices"("departmentId", "createdAt");
