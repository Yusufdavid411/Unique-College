# School-fee billing module

This is a candidate for the existing Unique College platform, not a live collection launch. The existing admissions payments (application, screening, acceptance, receipts and Flutterwave endpoint) are unchanged. No school fee amounts, calls to the school's payment provider, official financial approval, developer test user in production, or automatic academic restrictions are provided.

## Workflow and separation of responsibilities

1. The finance office creates a **draft** fee schedule containing explicitly entered positive NGN fee lines for one active programme, academic session, level, and billing period (whole session or semester 1/2). The programme determines the department. No default schedule is seeded. The server validates decimal amounts and calculates exact total.
2. A person with finance approval permission records the institution's real approval reference and approves the schedule. An active annual schedule cannot overlap a semester schedule in the same programme/year/level; semester 1 and 2 may each have a separate price. Approved schedules cannot be edited. Retiring a draft/approved schedule stops future issuance; create a new draft to quote new amounts. Existing invoices remain unchanged.
3. Authorized finance staff issue invoices manually to one matching, active, admitted student with confirmed programme/session/level enrolment and a student number. There is one invoice per enrolment and billing period; annual and semester invoices cannot overlap. Idempotent re-issuance of the same schedule returns the existing invoice. Each invoice snapshots the title, amount, lines, school identity details and billing period. Issuing is **not charging** the student. No automatic debt or clearance rule is created.
4. The authenticated student sees only their own invoices, original quoted prices, downloadable invoice PDFs, and verified payment receipts. Invoice PDFs explicitly state they are not proof of payment. Demo receipts state no real money was collected. A demo payment never reduces the real balance.
5. Only when the dedicated school-fee collection settings are explicitly enabled and consistent can the student initiate Flutterwave checkout. The backend reserves one payment per invoice and gateway mode, using a UCHK-TUITION- reference distinct from admission payment references. It verifies from the provider using the stored reference, exact amount, currency, and server configured mode. A signed webhook or the student's authenticated verification call updates the ledger idempotently; redirect parameters never prove payment. A finance verifier can recheck a recorded reference but cannot manually override provider status. No fee is paid before a successful verified live-mode transaction. Transaction IDs already used in the admissions ledger are rejected in tuition; exact verified references and ID uniqueness prevent replay.
6. A checkout interrupted before its URL is stored is held awaiting reconciliation rather than blindly creating a second hosted checkout. Any provider timeout, unmatched amount, cancellation, chargeback, or refund should be reviewed by the finance office. This first release deliberately excludes cash/bank-receipt manual settlement, installment/discount/scholarship adjustments, invoice void/refund workflows and fee-gated registration/result/attendance. Add those only with approved institution rules and provider reconciliation decisions.

### Role permissions

- school_fees.read: access finance workspace and invoices/receipts.
- school_fees.manage: draft schedules and issue matching student invoices (also needs read).
- school_fees.approve: explicit approval and retirement of schedules (also needs read).
- school_fees.verify: ask the server to check a tuition payment at its provider (also needs read; never manually changes payment status).

Legacy active administrators have these permissions. Staff do not gain finance access from HOD, lecturer, academic, or adviser assignments. A deliberate custom role assignment with finance permission is required; revocation is checked on every API request. Students do not gain finance-office permissions and can access only their own records. Nothing changes parent access.

## Configuration and release prerequisites

Additive migration 202612240024_school_fee_billing creates three separate tables with relational ownership, unique and status constraints, and historical quote preservation. No existing payment table fields are changed. Apply to an approved deployment database only as part of the authorized production release plan. Run Prisma generate and schema validation, backend and frontend checks first.

The backend settings below are independent of admission credentials, and the example/default is disabled:

- SCHOOL_FEE_PAYMENT_PROVIDER=disabled; set to flutterwave only following approval.
- SCHOOL_FEE_FLUTTERWAVE_MODE=test or live (must match the key).
- SCHOOL_FEE_FLUTTERWAVE_SECRET_KEY and SCHOOL_FEE_FLUTTERWAVE_WEBHOOK_HASH are backend-only.
- SCHOOL_FEE_FLUTTERWAVE_RETURN_URL=https://portal.uniquecollegekwali.com/fees. Loopback /student/fees is permitted for test mode only.
- V3 configured webhook: https://api.uniquecollegekwali.com/api/school-fees/webhook and its separately authorized signing hash. Confirm the merchant can deliver a separate tuition webhook route/credentials without altering existing admission webhooks. Do not replace the admissions endpoint or reuse credentials by default.

Obtain explicit institution approval for each scope and fee amount, operational finance permissions, gateway mode and credentials, refund/discount policy, and production rollout. Test real provider configuration on an approved test merchant first. No live mode or real provider traffic was executed in this developer candidate.

## Local verification

Prisma schema validate/generate and all migrations deployed to a new disposable local PostgreSQL test database only. All 25 targeted tuition, existing admissions payment and permission tests passed. These tests cover exact decimal normalization, config validation, HOD/foreign account rejection, finance approval permission, approved scope matching, annual/semester collision, immutable quote/idempotent issue, private invoice/receipt PDF generation, disabled online checkout, mocked hosted checkout and webhook/verification (replay, wrong amount/currency, admission transaction-ID collision, mode isolation, provider-only verification and real vs demo balance), and immediate staff-role revocation.

Vite production **local build** and isolated Chromium emulation with fictional data at 1440, 390 and 320 CSS pixels verified the student invoice and payment-history page and admin/staff fee form selection without horizontal overflow. No physical phone, real merchant transaction or production deployment was tested.
