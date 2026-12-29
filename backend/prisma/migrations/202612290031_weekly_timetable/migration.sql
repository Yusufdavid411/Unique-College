CREATE TABLE "weekly_timetable_entries" (
  "id" TEXT PRIMARY KEY, "assignmentId" TEXT NOT NULL REFERENCES "teaching_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "weekday" INTEGER NOT NULL CHECK ("weekday" BETWEEN 1 AND 7), "startTime" TEXT NOT NULL, "endTime" TEXT NOT NULL,
  "firstDate" TEXT NOT NULL, "lastDate" TEXT NOT NULL, "venue" TEXT NOT NULL, "venueKey" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL, "publishedAt" TIMESTAMP(3), "publishedBy" TEXT,
  CONSTRAINT "weekly_timetable_publication" CHECK (("publishedAt" IS NULL) = ("publishedBy" IS NULL))
);
CREATE INDEX "weekly_timetable_entries_publishedAt_idx" ON "weekly_timetable_entries"("publishedAt");
ALTER TABLE "timetable_meetings" ADD COLUMN "weeklyEntryId" TEXT REFERENCES "weekly_timetable_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "timetable_meetings_weeklyEntryId_idx" ON "timetable_meetings"("weeklyEntryId");
