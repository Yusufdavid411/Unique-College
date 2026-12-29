CREATE TABLE "timetable_feedback" (
  "id" TEXT PRIMARY KEY, "staffId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "sessionId" TEXT NOT NULL REFERENCES "academic_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "meetingId" TEXT REFERENCES "timetable_meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "message" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3), "resolvedBy" TEXT,
  CONSTRAINT "timetable_feedback_resolution" CHECK (("resolvedAt" IS NULL) = ("resolvedBy" IS NULL))
);
CREATE INDEX "timetable_feedback_staffId_createdAt_idx" ON "timetable_feedback"("staffId","createdAt");
CREATE INDEX "timetable_feedback_resolvedAt_createdAt_idx" ON "timetable_feedback"("resolvedAt","createdAt");
