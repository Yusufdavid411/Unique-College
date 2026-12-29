ALTER TABLE "academic_sessions" ADD COLUMN "semesterCount" INTEGER NOT NULL DEFAULT 2 CHECK ("semesterCount" BETWEEN 1 AND 2);
