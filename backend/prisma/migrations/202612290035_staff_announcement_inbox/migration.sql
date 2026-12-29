-- Existing published and draft announcements remain student-only. No legacy
-- content is newly released to staff.
ALTER TABLE "student_announcements"
  ADD COLUMN "audience" TEXT NOT NULL DEFAULT 'STUDENTS',
  ADD COLUMN "targetId" TEXT,
  ADD COLUMN "targetLabel" TEXT,
  ADD CONSTRAINT "announcement_audience_check" CHECK ("audience" IN (
    'STUDENTS','STAFF','BOTH','DEPARTMENT_STAFF','DEPARTMENT_STUDENTS','DEPARTMENT_BOTH',
    'HODS','DEPARTMENT_EXAM_OFFICERS','GENERAL_EXAM_OFFICERS','CUSTOM_ROLE',
    'INDIVIDUAL_STAFF','INDIVIDUAL_STUDENT'
  )),
  ADD CONSTRAINT "announcement_target_check" CHECK (
    ("audience" IN ('DEPARTMENT_STAFF','DEPARTMENT_STUDENTS','DEPARTMENT_BOTH','CUSTOM_ROLE','INDIVIDUAL_STAFF','INDIVIDUAL_STUDENT')
      AND "targetId" IS NOT NULL AND "targetLabel" IS NOT NULL)
    OR
    ("audience" IN ('STUDENTS','STAFF','BOTH','HODS','DEPARTMENT_EXAM_OFFICERS','GENERAL_EXAM_OFFICERS')
      AND "targetId" IS NULL AND "targetLabel" IS NULL)
  );
CREATE INDEX "announcement_audience_publication_idx" ON "student_announcements" ("audience","isPublished","publishedAt");

CREATE TABLE "announcement_recipients" (
  "announcementId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "recipientRole" TEXT NOT NULL CHECK ("recipientRole" IN ('STAFF','STUDENT')),
  CONSTRAINT "announcement_recipients_pkey" PRIMARY KEY ("announcementId","userId"),
  CONSTRAINT "announcement_recipients_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "student_announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "announcement_recipients_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "announcement_recipient_user_role_idx" ON "announcement_recipients" ("userId","recipientRole");

CREATE TABLE "staff_announcement_reads" (
  "userId" TEXT NOT NULL,
  "announcementId" TEXT NOT NULL,
  "readVersion" TIMESTAMP(3) NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_announcement_reads_pkey" PRIMARY KEY ("userId","announcementId"),
  CONSTRAINT "staff_announcement_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "staff_announcement_reads_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "student_announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "staff_announcement_read_notice_idx" ON "staff_announcement_reads" ("announcementId");

CREATE TABLE "staff_department_notice_reads" (
  "userId" TEXT NOT NULL,
  "noticeId" TEXT NOT NULL,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_department_notice_reads_pkey" PRIMARY KEY ("userId","noticeId"),
  CONSTRAINT "staff_department_notice_reads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "staff_department_notice_reads_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "department_staff_notices"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "staff_department_notice_read_notice_idx" ON "staff_department_notice_reads" ("noticeId");
