CREATE TABLE "school_fee_schedules" (
  "id" TEXT NOT NULL PRIMARY KEY, "programmeId" TEXT NOT NULL, "sessionId" TEXT NOT NULL, "levelId" TEXT NOT NULL,
  "semester" INTEGER NOT NULL CHECK ("semester" IN (0,1,2)), "title" TEXT NOT NULL, "currency" TEXT NOT NULL DEFAULT 'NGN' CHECK ("currency"='NGN'),
  "lines" JSONB NOT NULL, "amount" DECIMAL(12,2) NOT NULL CHECK ("amount">0),
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','APPROVED','RETIRED')),
  "createdBy" TEXT NOT NULL, "approvedBy" TEXT, "approvalReference" TEXT, "approvedAt" TIMESTAMP(3), "retiredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  FOREIGN KEY ("programmeId") REFERENCES "academic_programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("sessionId") REFERENCES "academic_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("levelId") REFERENCES "academic_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "school_fee_schedule_scope_idx" ON "school_fee_schedules"("programmeId","sessionId","levelId","semester","status");
CREATE UNIQUE INDEX "school_fee_one_approved_scope" ON "school_fee_schedules"("programmeId","sessionId","levelId","semester") WHERE "status"='APPROVED';
CREATE TABLE "school_fee_invoices" (
  "id" TEXT NOT NULL PRIMARY KEY, "reference" TEXT NOT NULL UNIQUE, "enrolmentId" TEXT NOT NULL, "scheduleId" TEXT NOT NULL,
  "semester" INTEGER NOT NULL CHECK ("semester" IN (0,1,2)), "title" TEXT NOT NULL, "currency" TEXT NOT NULL CHECK ("currency"='NGN'),
  "lines" JSONB NOT NULL, "amount" DECIMAL(12,2) NOT NULL CHECK ("amount">0),
  "studentName" TEXT NOT NULL, "studentNumber" TEXT NOT NULL, "programmeName" TEXT NOT NULL, "departmentName" TEXT NOT NULL,
  "sessionName" TEXT NOT NULL, "levelName" TEXT NOT NULL, "issuedBy" TEXT NOT NULL, "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("enrolmentId") REFERENCES "student_enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("scheduleId") REFERENCES "school_fee_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "school_fee_invoices_enrolmentId_semester_key" ON "school_fee_invoices"("enrolmentId","semester");
CREATE INDEX "school_fee_invoices_scheduleId_idx" ON "school_fee_invoices"("scheduleId");
CREATE TABLE "school_fee_payments" (
  "id" TEXT NOT NULL PRIMARY KEY, "invoiceId" TEXT NOT NULL, "reference" TEXT NOT NULL UNIQUE,
  "amount" DECIMAL(12,2) NOT NULL CHECK ("amount">0), "currency" TEXT NOT NULL CHECK ("currency"='NGN'),
  "mode" TEXT NOT NULL CHECK ("mode" IN ('test','live')), "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING','VERIFIED')),
  "checkoutUrl" TEXT, "checkoutStartedAt" TIMESTAMP(3), "providerTransactionId" TEXT UNIQUE, "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("invoiceId") REFERENCES "school_fee_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "school_fee_payments_invoiceId_mode_key" ON "school_fee_payments"("invoiceId","mode");
