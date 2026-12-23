-- Additive hostel inventory and explicitly audited allocations. No records seeded.
CREATE UNIQUE INDEX "student_enrolments_id_studentId_key" ON "student_enrolments"("id", "studentId");
CREATE TABLE "hostels" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "location" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hostels_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "hostel_rooms" (
  "id" TEXT NOT NULL,
  "hostelId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "capacity" INTEGER NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hostel_rooms_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hostel_rooms_capacity_check" CHECK ("capacity" > 0 AND "capacity" <= 1000)
);
CREATE TABLE "hostel_allocations" (
  "id" TEXT NOT NULL,
  "roomId" TEXT NOT NULL,
  "enrolmentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "assignedBy" TEXT NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedBy" TEXT,
  "endedAt" TIMESTAMP(3),
  "hostelName" TEXT NOT NULL,
  "roomCode" TEXT NOT NULL,
  CONSTRAINT "hostel_allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "hostel_allocations_end_check" CHECK (("endedAt" IS NULL) = ("endedBy" IS NULL)),
  CONSTRAINT "hostel_allocations_end_time_check" CHECK ("endedAt" IS NULL OR "endedAt" >= "assignedAt")
);
CREATE UNIQUE INDEX "hostels_code_key" ON "hostels"("code");
CREATE UNIQUE INDEX "hostel_rooms_hostelId_code_key" ON "hostel_rooms"("hostelId", "code");
CREATE INDEX "hostel_rooms_hostelId_isActive_idx" ON "hostel_rooms"("hostelId", "isActive");
CREATE INDEX "hostel_allocations_roomId_endedAt_idx" ON "hostel_allocations"("roomId", "endedAt");
CREATE INDEX "hostel_allocations_studentId_endedAt_idx" ON "hostel_allocations"("studentId", "endedAt");
CREATE INDEX "hostel_allocations_enrolmentId_idx" ON "hostel_allocations"("enrolmentId");
CREATE UNIQUE INDEX "hostel_allocations_one_active_student" ON "hostel_allocations"("studentId") WHERE "endedAt" IS NULL;
ALTER TABLE "hostel_rooms" ADD CONSTRAINT "hostel_rooms_hostelId_fkey" FOREIGN KEY ("hostelId") REFERENCES "hostels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "hostel_allocations" ADD CONSTRAINT "hostel_allocations_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "hostel_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "hostel_allocations" ADD CONSTRAINT "hostel_allocations_enrolmentId_studentId_fkey" FOREIGN KEY ("enrolmentId", "studentId") REFERENCES "student_enrolments"("id", "studentId") ON DELETE RESTRICT ON UPDATE CASCADE;
