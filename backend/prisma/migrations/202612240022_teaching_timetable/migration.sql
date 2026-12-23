CREATE TABLE "timetable_meetings" (
  "id" TEXT NOT NULL,
  "assignmentId" TEXT NOT NULL REFERENCES "teaching_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "venue" TEXT NOT NULL,
  "venueKey" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "updatedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "cancelledAt" TIMESTAMP(3),
  "cancelledBy" TEXT,
  "cancelReason" TEXT,
  CONSTRAINT "timetable_meetings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "timetable_meeting_valid_interval" CHECK ("startsAt" < "endsAt"),
  CONSTRAINT "timetable_meeting_cancel_record" CHECK (
    ("cancelledAt" IS NULL AND "cancelledBy" IS NULL AND "cancelReason" IS NULL)
    OR ("cancelledAt" IS NOT NULL AND "cancelledBy" IS NOT NULL AND "cancelReason" IS NOT NULL)
  )
);
CREATE INDEX "timetable_meetings_assignmentId_startsAt_idx" ON "timetable_meetings"("assignmentId", "startsAt");
CREATE INDEX "timetable_meetings_startsAt_endsAt_idx" ON "timetable_meetings"("startsAt", "endsAt");
CREATE INDEX "timetable_meetings_venueKey_startsAt_idx" ON "timetable_meetings"("venueKey", "startsAt");
