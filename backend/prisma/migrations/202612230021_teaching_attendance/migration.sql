CREATE TABLE "teaching_assignments" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL REFERENCES "academic_courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "staffId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "assignedBy" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "teaching_assignments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "teaching_assignments_courseId_staffId_key" ON "teaching_assignments"("courseId", "staffId");
CREATE INDEX "teaching_assignments_staffId_isActive_idx" ON "teaching_assignments"("staffId", "isActive");
CREATE TABLE "attendance_sessions" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL REFERENCES "academic_courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "heldAt" TIMESTAMP(3) NOT NULL,
  "topic" TEXT NOT NULL,
  "recordedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "attendance_sessions_courseId_heldAt_key" ON "attendance_sessions"("courseId", "heldAt");
CREATE TABLE "attendance_marks" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL REFERENCES "attendance_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "registrationItemId" TEXT NOT NULL REFERENCES "course_registration_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" TEXT NOT NULL,
  CONSTRAINT "attendance_marks_status_check" CHECK ("status" IN ('PRESENT','ABSENT','LATE','EXCUSED')),
  CONSTRAINT "attendance_marks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "attendance_marks_sessionId_registrationItemId_key" ON "attendance_marks"("sessionId", "registrationItemId");
CREATE INDEX "attendance_marks_registrationItemId_idx" ON "attendance_marks"("registrationItemId");
