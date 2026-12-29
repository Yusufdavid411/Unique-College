# Start here

Read this file before changing the project. Reviewed **6 December 2026 (Africa/Lagos)**
against tracked code and Git, not just the previous chat. Application baseline:
`c509b1875c0625c616a68bbbcc1619877f3aca5e`. The documentation commit containing this
file follows that baseline; use `git log -1` for its ID.

## 1. What we are building

One progressively developed Unique College of Health Science and Technology
platform: public website, applicant admissions, administration, staff and student
portals, with a new parent/guardian portal now planned. These are not disconnected applications. Keep React, Node/Express,
Prisma, PostgreSQL, JWT authentication and configurable permissions; do not rewrite
it in Laravel/MySQL or replace working modules unnecessarily.

### Implemented in tracked code

- Public website, CEO welcome, leadership categories and image viewing, programmes,
  contact form, news/events/gallery; admin-managed published content and settings.
- Admin accounts/staff creation, configurable roles/permissions, audit history,
  admissions availability, fee quotes, notification templates, analytics and search.
- Applicant registration/login, resumable form and document journey, replacement
  uploads, declarations, review/corrections, previews and separate official PDFs.
- Flutterwave hosted checkout, server verification, exact quoted NGN amount/currency,
  webhook authentication, idempotency and duplicate-payment protection. Demo checkout
  uses the same real-account workflow; payment mode remains recorded honestly.
- Full admissions path: account -> application fee -> saved application -> documents
  -> submit -> admin review/verification -> accepted for screening -> screening fee
  -> admin schedule -> screening result -> provisional offer -> applicant accepts
  -> acceptance fee -> applicant submits acceptance form -> admin clearance -> final
  admission, letter and student activation. Rejection/corrections remain explicit.
- Final admission prepares a missing letter transactionally, without a separate
  release panel. Submitted acceptance forms are automatically downloadable; never
  fabricate the applicant's acceptance declaration. Same email/password works in
  applicant and student portals after admission; no forced student password change.
- Resend password reset/status messages, portal notifications, read counts, reminders
  and retry handling. An email accepted by the provider is not proof of inbox delivery.
- Student profile/contact/next-of-kin, academic assignments/confirmation, biodata and
  guarantor forms, announcements, records/receipts, adviser assignments and security.
- Admin-appointed HOD and examination officers. HOD publishes department/programme/
  session/level/semester courses and credit units; registration windows/unit limits;
  students submit courses, HOD approves or returns them, approved course PDF.
- Academic scores: HOD -> departmental exam officer -> general exam officer ->
  publication to the student's own account. Published batches are locked.
- Course-based CBT: scheduled windows, server deadlines, resumable/autosaved answers,
  one attempt, server-side scoring, answers hidden from students, controlled release.

### Planned, not completed merely because discussed

School-fee invoicing/billing beyond admissions charges, attendance, assessment/grade
scales and GPA/CGPA, teaching timetables/course teaching assignments, formal result
amendments, transcripts, graduation, comprehensive institutional reporting and hostel
management. Google Drive OAuth/archive jobs/index/restoration remain **design only**.
School/student email inbox provisioning is not implemented; Resend is transactional
sending, not a mailbox service. See [academic workflow](docs/ACADEMIC_WORKFLOW.md)
and [archive design](docs/ARCHIVE_DESIGN.md).

## 2. Where we stopped and verification

`main` is the only local/remote branch found. GitHub's advertised default is `main`;
there is no `master`. On this review, local HEAD and remote `main` both matched
`c509b18`; ahead/behind were zero, and no tracked application changes were pending.

Relevant history (newest first):

| Commit | Meaning |
| --- | --- |
| `c509b18` | Progress milestones, repaired queues, stage-specific batch actions, admin mobile drawer, five-minute payment history transition |
| `71df665` | Private/non-cacheable API responses and portal-scoped authentication checks to prevent cross-origin cached login responses |
| `0436f7f` | Bounded recovery for lazy page download failures; shared document row styling |
| `e50358b` | Unified admission-document release, removed manual release UI and per-document dividers |
| `6e1af3b` | Removed demo deployment/database restrictions; optional fee appendix no longer blocks letters |
| `c4176c0` | Course registration, layered result approval and CBT |
| `d27dad4` | Academic appointments, course catalogue and student onboarding |

Latest behavior is implemented in `applicationProgress.js`, `applicationQueues.js`
and `ApplicationStageAction.jsx`: submitted is an aggregate of submitted records;
other tabs are current stages, not notification audiences. Verified payments update
labels but do not automatically approve admission. Read-only views refresh on focus
and every 15 seconds while visible; this is **polling**, not instantaneous push.
Successful payment cards remain for five minutes, then appear in history. The
acceptance-form link stays above history. Verified uploaded files are included in
the shared Downloads component. Reminder errors use toast feedback.

### Evidence and limitations

- Prior local log for the `c509b18` work records **18 focused tests passed**, including
  progress/queues, payment display, reminder grouping, admission handover and API
  security. This is not a claim that the entire suite was green.
- Prior local database integration log records **1 academic lifecycle test passed**:
  registration, HOD approval/PDF, officer review/publication, CBT autosave/score
  release and cross-user isolation, against an isolated PostgreSQL database.
  Gateway responses in automated tests are fixtures, not actual merchant charges.
- Prior chat/tool evidence and local QA scripts record headless Windows Chrome
  checks with simulated 390/1440-pixel viewports for the latest flow, plus earlier
  320-pixel document/recovery checks. These are browser emulations, **not physical
  phone testing**. The scripts/screenshots are ignored local artifacts, not CI assets.
- Earlier read-only live browser checks observed accurate submitted filters, progress
  fields and mobile drawer, without mutating live accounts. Earlier Vercel checks
  showed both projects Ready for this baseline. **These were November checkpoints;
  deployment state, DNS, database migrations, email inbox delivery, merchant mode
  and storage configuration have not been reverified in December.**
- The December full-suite run reproduced four failures in source-text expectations:
  document replacement UI, payment UI copy, status email copy, and student transfer
  UI. Examine the assertions and actual behavior before changing either; do not
  suppress tests. Some older assertions expect behavior the owner later replaced.
- December review build/full-test results are recorded in the verification note
  below. No migrations, seed, manual deployment, production writes or service
  credential changes were performed for this documentation task.

## 3. Architecture and repository map

Everything needed to build both applications is in **this repository**. No second
frontend/backend repository dependency was found. Live data/files, DNS, secrets,
mail accounts and provider configuration are external, not supplied by cloning Git.

| Location | Responsibility |
| --- | --- |
| `frontend/src/App.jsx`, `frontend/src/api/portalLinks.js` | Routes, canonical subdomain mapping and lazy portal pages |
| `frontend/src/context/` | Authentication and applicant/student records; silent progress refresh |
| `frontend/src/components/PortalShell.jsx`, `AdminLayout.jsx` | Shared responsive drawer/navigation |
| `frontend/src/pages/admin/AdminApplications.jsx` | Review panel, stage filters, progress, batch actions |
| `frontend/src/components/ApplicationDownloads.jsx`, `PrivateFilePreview.jsx` | Shared document lists; authenticated preview then optional download |
| `frontend/src/components/FlutterwavePayment.jsx`, `frontend/src/api/paymentDisplay.js` | Checkout/verification return and five-minute success cards |
| `frontend/src/components/AcademicWorkspace.jsx`, `AcademicOperations.jsx` | Department appointments, courses, registrations, scores and CBT authoring |
| `frontend/src/pages/student/StudentAcademicServices.jsx` | Course registration, results and CBT attempts |
| `frontend/src/api/moduleRecovery.js`, `AppErrorBoundary.jsx` | One bounded refresh for failed page files, readable fallback; no transaction retries |
| `backend/src/app.js`, `server.js`, `routes/index.js` | Express app/server, CORS/private cache headers, middleware and REST route mounts |
| `backend/src/controllers/`, `services/`, `middleware/` | Workflow transactions, policy, permission checks, validation, audit and errors |
| `backend/src/services/paymentEligibility.js`, `flutterwave.js` | Shared verified-fee eligibility and payment gateway lifecycle |
| `backend/src/services/admissionLetters.js`, `schoolForms.js`, `schoolDocumentsPdf.js`, `applicationPdf.js` | Letter/form eligibility, snapshots and original-template PDF rendering |
| `backend/src/services/storage.js`, `fileAccess.js` | Portable local/S3/private Blob adapter; authenticated private-file access |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | Authoritative PostgreSQL schema and committed incremental migrations |
| `backend/assets/` | Tracked school PDF templates, font and font licence; no need for original local attachment paths |
| `frontend/public/school-assets/` | Tracked public branding, leadership/campus images |
| `backend/test/`, `.github/workflows/validate.yml` | Node tests, optional DB integrations; CI PostgreSQL service, migration and build steps |
| `backend/scripts/` | Prisma direct-connection wrapper, DB check, backup and notification retry tools |

Runtime uses Prisma's `DATABASE_URL`; migration/backup wrapper prefers `DIRECT_URL`,
then `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING`, then `DATABASE_URL`.
Latest migration directory is `202611040020_academic_registration_results_cbt`.
Do not infer it is applied to a target database just from its presence in Git.
Compatibility user roles ADMIN/STAFF/APPLICANT/STUDENT coexist with configurable
AccessRole/UserRoleAssignment permissions and scoped AcademicAppointment records.
See [RBAC](docs/RBAC.md), [storage](docs/STORAGE.md), [operations](docs/OPERATIONS.md).

### Hosting dependencies

Two Vercel projects use this repo: `uniquecollegekwali` (root frontend config,
`frontend/dist` output) and `unique-college-api` (backend config/Express app).
Git pushes historically triggered automatic production builds; even a docs push may
trigger them. Do not add a duplicate manual deployment. Verify dashboard Git linkage,
root directory and deployed SHA before assuming settings from historical CLI notes.
`backend/vercel.json` generates Prisma Client, **not migrations**, and declares the
daily notification retry cron. Root `vercel.json` handles SPA rewrites, canonical
redirects and cache revalidation. `render.yaml` is a legacy alternative, not proof
that the current API runs on Render. PostgreSQL is hosted on Neon per prior setup;
confirm the authorized project/database before accessing it.

Canonical addresses (code configuration, not a December availability guarantee):

- Public: <https://www.uniquecollegekwali.com/>
- Administration: <https://admin.uniquecollegekwali.com/>
- Applicants: <https://apply.uniquecollegekwali.com/>
- Staff: <https://staff.uniquecollegekwali.com/>
- Students: <https://portal.uniquecollegekwali.com/>
- API: <https://api.uniquecollegekwali.com/api/health>
- Flutterwave webhook: <https://api.uniquecollegekwali.com/api/payments/flutterwave/webhook>

Namecheap manages DNS. All portal frontends share the API/database, with separate
browser token scopes. Local routes retain `/admin`, `/applicant`, `/staff`, `/student`
prefixes; production portal hosts strip their own prefix. An API subdomain still
uses the implemented `/api` REST prefix. Old `.edu.ng` and sandbox instructions in
older docs are historical, not the current canonical addresses.

## 4. Continue on another computer

### Access and prerequisites

Obtain repository/team invitations from the owner through GitHub, Vercel, Neon,
Namecheap, Flutterwave and Resend. Get private Blob/S3 access through the authorized
storage account. Transfer secrets using the owner's password manager or authorized
provider secret settings, never chat, source code, screenshots or this handoff.
Use your own GitHub/CLI login, not another person's cached session. School inbox
hosting is separate from Resend. Do not assume the credentials formerly shared in
chat remain valid; arrange rotation/review through the owner.

Install Git, Node.js/npm (CI uses Node 24), and PostgreSQL 16-compatible server/client
tools for a local development/test database. No Docker configuration is committed;
Docker may host PostgreSQL independently. Three lockfiles are committed. Local
review runtime was Node 25.2.1/npm 11.6.2, not an enforced production requirement.

From an ordinary terminal, clone and install:

```powershell
git clone https://github.com/Yusufdavid411/Unique-College.git
cd Unique-College
git switch main
npm ci
npm ci --prefix backend
npm ci --prefix frontend
Copy-Item backend/.env.example backend/.env
```

Edit the ignored `backend/.env` for your **local development** PostgreSQL database
and a unique development secret. Set up a separate disposable test database whose
name contains `test`. The copied example does not contain Flutterwave/Blob settings;
add required names listed below through secure configuration. Do not copy a
production database URL into development/test commands.

Create ignored `frontend/.env.local` with `VITE_API_URL` pointing to the local API
origin, **without** the REST prefix. No frontend env example is tracked. Backend
reads its env relative to backend working directory, which npm prefix scripts use.

On a new, approved local development database only:

```powershell
npm run prisma:generate
npm run prisma:deploy --prefix backend
npm run seed
npm run dev
```

Frontend runs at <http://localhost:5173>, API at <http://localhost:5000>.
Local sign-ins: `/admin/login`, `/applicant/login`, `/staff/login`, `/student/login`.
Seed needs an explicitly chosen admin password and preserves an existing password
unless deliberately reset. `npm run prisma:migrate` invokes interactive development
migration creation; do not use it just to bootstrap a clone or against production.

Build/run independently:

```powershell
npm run build
npm run start
npm run dev --prefix frontend
npm run dev --prefix backend
```

### Environment-variable inventory (names only)

- Core: `NODE_ENV`, `PORT`, `CLIENT_URL`, `PUBLIC_BASE_URL`, `DATABASE_URL`,
  `DIRECT_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING`, `JWT_SECRET`,
  `JWT_EXPIRES_IN`.
- Initial admin/intentional reset: `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
  `ADMIN_RESET_PASSWORD`.
- Frontend build: `VITE_API_URL`. Never expose provider keys under a frontend prefix.
- Files: `STORAGE_PROVIDER`, `UPLOAD_ROOT`, `BLOB_READ_WRITE_TOKEN`, `S3_BUCKET`,
  `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
  `S3_FORCE_PATH_STYLE`.
- Payments: `PAYMENT_PROVIDER`, `FLUTTERWAVE_MODE`, `FLUTTERWAVE_SECRET_KEY`,
  `FLUTTERWAVE_WEBHOOK_HASH`, `FLUTTERWAVE_RETURN_URL`.
- Email/retries: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CRON_SECRET`.
- Analytics/operations/tests: `ANALYTICS_ENABLED`, `ANALYTICS_HASH_SECRET`,
  `PG_DUMP_PATH`, `NEON_PROJECT_ID`, `INTEGRATION_DATABASE_URL`.
- Platform/runtime supplied: `VERCEL`, `VERCEL_ENV`, `TEMP`, `TMPDIR`.

### Validation commands and isolation

Fast focused checks without database fixture setup:

```powershell
node --test backend/test/application-progress.test.js backend/test/payment-display.test.js backend/test/application-bulk-notifications.test.js backend/test/module-recovery.test.js backend/test/admission-document-ui.test.js
npm run build --prefix frontend
```

Full suite: use a dedicated terminal and configure both database variables to the
**same disposable test database**, never a production database. Some integrations
use the global Prisma connection and others use the integration URL explicitly.
The suite mutates records/settings and must not run alongside other shared-DB tests.
Use local storage and disable external email/payment services in that terminal.
For reproducibility, run from backend after placing test configuration in its
ignored env file or securely exporting these variables:

```powershell
Set-Location backend
$env:DATABASE_URL = Read-Host "Disposable test database URL"
$env:DIRECT_URL = $env:DATABASE_URL
$env:INTEGRATION_DATABASE_URL = $env:DATABASE_URL
$env:JWT_SECRET = [guid]::NewGuid().ToString() + [guid]::NewGuid().ToString()
$env:RESEND_API_KEY = ''
$env:RESEND_FROM_EMAIL = ''
node --input-type=module -e 'if (!/test/i.test(new URL(process.env.DATABASE_URL).pathname)) throw new Error("Disposable test database required")'
npm run prisma:generate
npm run prisma:deploy
node --test --test-concurrency=1 test/*.test.js
```

Set `NODE_ENV` to the test environment, `STORAGE_PROVIDER` to local storage and
`PAYMENT_PROVIDER` to the disabled/manual fallback in your isolated test configuration.
Set the additional non-secret test configuration using the variable names above;
do not inherit remote file storage or live provider credentials. Migrations in this
example are **instructions for a future isolated setup**, not run by this handoff.
`npm test --prefix backend` is the package's default suite command; database tests
skip without the integration variable and default parallelism is not suitable for
shared settings fixtures. CI currently uses the package default; inspect it before
relying on a green or failing result. There is no committed frontend browser-test
runner; recreate Playwright setup if UI automation is needed.

Backup command from backend is `npm run backup -- <new-backup-directory>`; it needs
PostgreSQL client tools and pauses to application writes. It supports **local upload
volumes only** and verifies a checksum manifest. Blob/S3 exports must be obtained
separately and paired with database backups. No verified restoration drill was
established by this documentation review. Never commit exports or uploaded records.

## 5. Decisions worth keeping

- One shared portable backend/PostgreSQL and storage adapter; migrations must retain
  records. A Linux VPS move should copy DB/files/config, not require a rewrite.
- Keep financial history truthful: demo gateway verification advances the normal
  admissions workflow while configured, but is not real money. Live activation
  requires matching approved live credentials/mode and provider webhook setup.
  Old demo payments do not automatically become live payments. Retired separate
  sandbox API/portal projects are not dependencies. Legacy restricted-demo flags
  no longer gate the workflow; do not reintroduce them.
- Preserve exact quoted fee per application/offer/invitation. The owner's intended
  charges are application NGN 5,000, screening NGN 2,000, acceptance NGN 5,000.
  Screening/acceptance have code defaults; application price requires a saved
  admissions policy (missing policy defaults closed with no application quote).
  All are editable by admin; older records may retain different quotes. Never silently
  rewrite old payments. Manual receipt upload is no longer the active payment path.
- Documents use original tracked school PDF templates with field overlays, not
  redesigned downloads. Admission letter needs valid configured session/dates/
  duration; optional unapproved fee appendix is omitted, not a release blocker.
  Example dates/durations are not institution-approved policy merely by being saved.
- Keep applicant access after admission; no duplicate student identity/password.
  Student/staff voluntary password change differs from mandatory admin security.
- Custom confirmation dialogs and toasts, no browser alert/confirm/prompt. One clear
  next action, progressive disclosure, preview before download, mobile side drawers.
- Batch approval rechecks each record and never auto-verifies unreviewed documents.
  API authorization/ownership is authoritative; hiding UI is not security.
- PostgreSQL remains live authority; Google Drive must never be a live database.
  Archive by copy + integrity verification, retain originals until independently safe.

Older [deployment](docs/VERCEL_NEON_DEPLOYMENT.md), [Stage 1 worklist](docs/STAGE_1_WORKLIST.md)
and [student handover](docs/STUDENT_HANDOVER.md) include historical CLI/Render,
handoff-password or unfinished-portal statements. Follow this handoff plus current
code when those differ; preserve history rather than rebuilding abandoned flows.

## 6. What is not on GitHub

At audit start: no local-only branches, no unpushed commits, no tracked uncommitted
work; only untracked `.agents/` skill/reference files and `skills-lock.json`.
These are development aids, not imported application dependencies; they are left
untouched and will not be included in this documentation commit.

Ignored local categories include secret env files, provider CLI links/authentication,
private admin notes, uploaded media, backups, attachment originals, temporary QA
scripts/screenshots/logs, installed dependencies and built bundles. They do not
travel with a clone. Reinstall dependencies/rebuild bundles; recreate test scripts
or promote sanitized tests deliberately later. Get secrets and DB/files from the
authorized provider accounts/secure backups, not Git or old chat text. Essential
PDF templates and public assets **are tracked**; original attachment locations are
not required to run them. Private local export contents were not opened for this
handoff. Do not copy machine-specific paths or account/customer records into docs.

## 7. Next three steps, in order

1. **Establish a clean, reproducible validation baseline.** Use Node 24, `npm ci`
   in all three package locations, regenerate Prisma, and run focused checks/build.
   Prepare an isolated PostgreSQL test database for serial integrations. Reconcile
   stale source-text assertions (document UI/payment copy/status email/student
   transfer) with approved current behavior, and investigate any real failures.
   Verify no skips are being mistaken for passes and that records/settings clean up.
2. **Verify the deployed admissions release before a live intake.** Authorized
   operator checks frontend/API deployed SHA against GitHub, migration ledger,
   canonical domains/CORS, private storage and provider modes. Exercise account ->
   verified fees -> review -> screening -> offer -> acceptance form/clearance ->
   automatic letter/student access, notification read state and receipts on physical
   mobile and desktop. Check the current letter deadlines/durations and approvals;
   do not invent official dates or mark external configuration ready without proof.
   Confirm actual Resend delivery, webhook retries, and a restoration drill. Record
   outcomes here without personal data. No extra sandbox portal is necessary.
3. **Agree the next academic tranche with the school.** Verify HOD/officer scopes,
   registration window/unit rules and CBT on isolated fixtures first. Obtain approved
   assessment weighting/grade scales, result correction procedure, teaching
   assignments and school-fee policy before attendance/GPA/billing/timetable work.
   Implement the smallest agreed module with migration, permission and ownership
   tests, mobile QA, updated docs and explicit deployment verification. Do not claim
   the remaining institutional system is finished.

### December verification note

Executed on 6 December 2026 in the existing Windows checkout, using Node 25.2.1,
npm 11.6.2 and already-installed dependencies (not a fresh `npm ci`):

- `npm run build --prefix frontend`: passed; Vite reported a bundle-size warning.
- `npm test --prefix backend`: **141 tests, 129 passed, 4 failed, 8 skipped**.
  Failures are in `document-replacement.test.js`, `payment-ui-copy.test.js`,
  `status-email.test.js` and `student-portal.test.js`, in the source/copy expectations
  described above. Database integrations were skipped, not newly verified.
- Git remote/default-branch and zero-ahead/behind checks passed before edits.
  Validated 28 Markdown link targets across the three documentation files (local
  targets exist; external URLs checked for syntax, not service availability).
  Reviewed the staged diff: only PROJECT_HANDOFF.md, README.md and AGENTS.md.

No new physical-device/browser/provider acceptance test, fresh installation,
database integration, migration ledger check, backup restoration, merchant charge
or inbox-delivery test was performed in this documentation task. Local logs are
ignored and do not travel with the repository. Reproduce checks on the next machine.

## 8. New requirement — parent and guardian portal (23 December 2026)

David confirmed the school wants a dedicated parent/guardian portal so parents
can sign in to the school's website and check their children's academic results.
This is a requested feature, **on hold pending the school's confirmation of the parent access/login model; do not start implementing it yet**. The public site, applicant,
admin, staff and student portals remain unchanged.

### Proposed first release (login and access policy not yet approved)

- Add a parent/guardian entry to the existing website; a proposed dedicated
  `parents.uniquecollegekwali.com` subdomain can follow the existing portal
  routing pattern after the domain/DNS decision. Reuse the existing React,
  Express, Prisma and PostgreSQL application, rather than a separate database.
- If the school confirms parent sign-in, give parents independent secure accounts, scoped sessions and password
  recovery. Never use or share the student's password.
- Link a parent/guardian to one or more students through a verified school-admin
  approval process. The school must approve the relationship and applicable
  student consent/authorization, especially for adult students. A name,
  matriculation number or next-of-kin email alone must not create access.
- A parent may switch among their authorized linked students. Their first
  release is read-only academic results: show only the student's own already
  published results, by academic session/semester. Do not expose draft scores,
  examination answer keys, other students' marks, private application documents
  or unrelated personal/financial records. Parents cannot approve or edit results.
- Enforce every relationship and publication check server-side. Record relationship
  creation, approval and revocation in audit history. Revocation or account
  suspension must immediately deny further access; avoid cross-portal token/cache
  leakage. Reuse the existing result publication chain rather than creating a
  parallel result authority.
- Test no access without an approved link, cross-parent isolation, multiple
  linked students, withheld/draft results, revoked links, login scope and mobile
  display, using isolated fixtures. No live invitations or account changes until
  the school has approved the access policy and production rollout.

Attendance, fee balances, notices, messaging or parent payment functionality
may be discussed as later extensions; they are not assumed approved by this
request to view results. Prioritize verified existing admissions and academic
baseline and obtain school decisions on grading, fees, teaching assignments and
parent authorization. Build the remaining work incrementally.

### Research references (23 December 2026; no implementation)

- [Caleb University parent guide](https://admissions.calebuniversity.edu.ng/downloads/7/fetch):
  students enter a parent email, parents confirm it and sign in; one account can
  cover multiple wards. Their additional fee, attendance and course-registration
  views are examples, not requirements for Unique College. Prefer this verified
  email invitation pattern if the school approves a login.
- [University of Ibadan](https://ui.edu.ng/news/university-ibadan-parents-portal):
  parent access to academic progress from admission to graduation.
- [Godfrey Okoye University](https://gouni.edu.ng/gouni-parent-result-portal-access/):
  parent result access using student registration number and a separate result
  password, session and semester selection. Do not replicate shared default
  credentials or expose student identity before authorization.
- [YABATECH](https://portal.yabatech.edu.ng/portal/home/): separate parent/guardian
  access to results and academic profile.

David explicitly requested that parent portal development wait until the school
confirms whether/how parents will sign in. Continue the existing platform's other
unfinished modules instead; do not add new parent routes, schema or accounts yet.

### December 23 read-only review

Reviewed the Mac checkout and current handoff, documentation and routes; local
HEAD was 8bd1d04 and clean before this documentation revision. All five existing
canonical public/portal host roots and /api/health returned HTTP 200. That
confirms HTTP reachability only, not deployment SHA, private workflows, database
migrations, payment or mail delivery. No accounts, records, database, production
settings or deployed application code were changed during the review.

Local Mac preparation: restored locked root, frontend and backend dependencies using Node 24.11.1 and npm 11.6.2 (npm ci, install scripts disabled); Vite frontend build succeeded with the existing large-bundle warning. No deployment, migration, seed, external-provider or live account actions were taken.

Prisma Client generated successfully. The full backend test run used serial execution, synthetic local-only DB URL, no integration database or external payment/email credentials. Results: 141 total, 129 passed, 4 failed, 8 skipped; same four assertions as the December 6 review (document replacement, payment UI copy, status email and student transfer UI). No database integration or live acceptance test is claimed. Next: reconcile those assertions against current verified behavior and establish a disposable PostgreSQL fixture database.

## Public portal navigation (23 December 2026)
David approved adding **Portals** to the existing public navigation using the same Leadership dropdown design. Order: Staff Portal, Student Portal, Parents Portal (Coming soon, disabled pending the school's parent login approval). Staff/student links resolve directly to their existing canonical hosts and open in a new tab. No public admin shortcut. Homepage College Portals cards reuse the existing blue/white card design; no redesign. Mobile header remains a responsive menu, with the breakpoint adapted to fit the additional item. Local Vite build passed; nine portal/domain source tests passed. Offline Chromium responsive checks at 1440, 1120, 1024, 390 and 320 pixels confirmed no page overflow, menu order, correct destinations, closing dropdown behavior and two working homepage links. No parent accounts or routes created; no production database migration required.

### Responsive public footer (29 December 2026)

Reorganized the existing navy public footer into college identity, Explore, Portals and contact sections with the website-privacy link in a separate footer bar. All public portal destinations reuse the navbar helper; Staff and Student use their canonical hosts, the Applicant Portal uses the existing application helper, and Parents remains Coming soon with no active link. No public admin shortcut or parent account, route, or DNS change. Existing administrator-controlled school identity/contact details remain the source. Three public portal source tests passed and Vite production build succeeded (existing bundle-size warning). Isolated headless Chromium checks of the local build at 1440, 1040, 820, 390 and 320 CSS pixels verified footer columns, canonical destinations, the disabled parent link, privacy navigation and no horizontal overflow. All mock API requests were intercepted; no production network request, live-account change, physical-device verification or deployment was performed.



## 9. Teaching and attendance candidate (23 December 2026)
David authorized continuing the remaining institutional modules incrementally, preserving the existing design and mobile responsiveness. Parent portal implementation remains explicitly on hold. Added a first teaching/attendance tranche on the separate feature branch, not production. Admin and appointed departmental HOD can assign active staff to active published courses, end assignments with audit history, and view departmental registers. An assigned lecturer can access only their current courses. The roster requires approved course registration and confirmed admitted active students; every student must receive an explicit Present, Absent, Late or Excused mark. Class time is validated within the session and cannot be future-dated; recording is atomic, duplicate class times are rejected, and marks are retained after assignment revocation. Students see only their own recorded attendance. No institutional minimum attendance percentage, grading penalty, timetabling, report release policy or fee eligibility is invented. Formal attendance correction and reporting/export workflows are later design decisions.

Additive migration: `202612230021_teaching_attendance` creates teaching assignments, sessions and marks with uniqueness and foreign keys. Applied only to a new disposable local PostgreSQL 16.16 fixture database. Prisma validate/generate and Vite build passed. Five new unit tests passed; both the new teaching attendance API integration and the original registration/results/CBT integration passed with fictional users against the disposable database. Four stale assertions from the December baseline were reconciled to existing app behavior (current preview control, truthful demo receipt, current correction email instructions and actual cookie-backed student transfer in AuthContext), not removed. Full serial integration suite: 149 tests, 147 passed, 2 failed, zero skipped. Remaining older integration failures: admissions fixture attempts scheduling before the now-required screening acceptance/payment, and staff fixture expects forced student password changes despite the updated approved optional-password policy. Investigate/reconcile those fixture paths before a production academic release; do not change production admissions behavior merely to make a test pass.

Responsive browser emulation used mock student/staff accounts and API payloads, not live records. Existing dashboard, Attendance navigation, student attendance and staff course selection/mark selector passed at 1440, 390 and 320 CSS pixels without horizontal overflow; narrow staff mark rows stack vertically. Public Portals menu/mobile cards also tested. No live account or database changes, no production migration. Keep the public navigation release separate from this migration-dependent feature.

Next modules (school rules configurable, never guessed): teaching timetable and conflict handling; grade bands/assessment components and GPA/CGPA after approved rules; school-fee invoicing and payment verification; formal corrections, transcripts, graduation, institutional reporting, hostel management and approved archive integration. Continue by small tested modules. Parent portal remains pending user confirmation.


## 10. Full roadmap continuation and departmental scope (24 December 2026)
David requested the approved remaining modules A-to-Z: timetable, grade scale/assessment/GPA/CGPA, result correction and approvals, school fees, transcripts, graduation, reporting and hostel management. Keep GPA and CGPA in the existing Student Results page, not a new menu or redesigned interface. Use school-approved policies; no inferred grade bands, fees or academic eligibility. The parent portal remains on hold pending access/login confirmation. David also explicitly deferred Google Drive archival implementation until he provides the designated school account; student/school inbox provisioning remains provisional pending school approval. No real external accounts, credentials, uploads, charges or production migrations are authorized by the development request.

Department links: student academic services derive from the authenticated student's assigned programme, department, session and level, and approved course registrations where relevant. HOD sees only their own current appointed department's academic identifiers, enrolments, course registrations, published marks and attendance summaries. New Department Students page uses a private server-side list/detail query and scoped search/pagination; no guardian details, passwords, contact records, admission documents or payment records are exposed. Assignment revocation immediately removes access. Admin and other roles retain existing separately scoped controls.

Public navigation release: David explicitly authorized the menu/homepage update; main commit 41735c4 pushed, served bundle updated and visible Portals dropdown and Home cards verified on the live site. No academic migration or parent login released. On the development branch, HOD directory integration passed in isolated PG; desktop, 390 and 320px fictional-browser checks passed. Reconciled the stale screening integration to approval -> verified screening fee -> schedule -> result, and the staff foundation fixture to the already-approved optional student password behavior. No application rule changed. Full serial disposable database suite now 149/149 passed, zero skipped; Vite build passed. The other institutional modules are currently being developed as independently tested feature changes, not live.

## Archive and school email approval gate (24 December 2026)

David clarified that Google Drive integration cannot be built now; he will
provide a designated school email/account later. Both the existing archive
design and future activation checklist are in
[docs/ARCHIVE_DESIGN.md](docs/ARCHIVE_DESIGN.md). No archive implementation,
OAuth credentials, schema, folders, uploads or production actions were added.
The student/school email inbox is provisional, only if the school approves:
[docs/SCHOOL_MAILBOX_PROVISIONING_PLAN.md](docs/SCHOOL_MAILBOX_PROVISIONING_PLAN.md)
records the provider/licensing/domain decision, scope, audit, account lifecycle
and verification requirements. Do not provision or claim mailboxes exist.
Existing transactional notifications are distinct from mailbox hosting. Parent
portal implementation remains explicitly on hold. This planning revision made
only documentation changes; no database, provider, code, build or deployment
actions were required.

Staff workspace capability response now derives active HOD/exam appointments, teaching assignments and adviser permission from live database reads. Isolated integration tests confirmed capability appearance and immediate revocation; the responsive navigation will consume these capabilities alongside the integrated module permissions.
### Teaching timetable candidate (December 24)
Implemented the [teaching timetable](docs/TEACHING_TIMETABLE.md) for dated,
Nigeria-time classes. Admin and appointed HOD schedule/reschedule/cancel their
permitted published courses with active lecturer assignments, checking
course/cohort/lecturer/normalised venue collisions and serializable race
protection. Other staff read their assigned courses only; own admitted student's
approved registrations must match the confirmed department/programme/session/
level/semester. Assignment revocation atomically cancels future meetings so
restored assignments cannot resurrect stale classes. No invented timetable,
recurrence, results, admissions or parent changes. Migration
202612240022_teaching_timetable adds an independent table and must be approved
before production rollout. Isolated PostgreSQL migration, Prisma validation and
generation passed; 7/7 focused tests passed (five timetable service tests plus
the new timetable integration and prior attendance integration); Vite build
passed with existing chunk-size warning. Offline Chrome mock-fixture entry
checks at 1440/390/320 pixels passed for the student, staff/HOD and admin
timetable, manager scheduling form, read-only student, and Nigeria-time
conversion. These were synthetic local tests, not live or physical-device
verification. Remaining modules include institutional grading, results,
school fees, reporting, hostel, archive and approved-only external services.
## 10. School-fee billing candidate (24 December 2026)
Implemented a separate tuition schedule, invoice and verified payment ledger, with programme/department, session, level and billing-period scope. Finance drafts fees, an authorized approver records the school's official approval reference, and finance issues immutable invoices manually to matching confirmed admitted students. No overlapping annual/semester quote and no duplicate invoice; retiring a schedule does not alter old invoices. Student portal school-fee invoices and verified PDF receipts are own-account private. HOD, lecturers and advisers have no implicit finance access; explicit school-fee read/manage/approve/verify roles are required for staff. No admission payment behavior was modified. Separate school-fee Flutterwave settings default to disabled; successful provider verification checks exact reference, ownership, amount, currency, mode, transaction replay and admission ledger collision. Demo amounts never reduce the real invoice balance. No actual fee amounts, collection activation, real payment, academic gating, refunds/discount/installment/cash-policy assumptions or production migration. Full setup and limitations: [docs/SCHOOL_FEES.md](docs/SCHOOL_FEES.md).

Additive migration 202612240024_school_fee_billing and Prisma validate/generate passed against a dedicated disposable local PostgreSQL fixture database (never production). Twenty-five focused tuition, existing admissions payment and permissions tests passed (unit, mock provider and real isolated HTTP integration including ownership, invoice/receipt privacy and scope). Local Vite build passed with the existing bundle warning. Isolated mocked Chromium checks at 1440, 390 and 320 CSS pixels passed school-fee student, admin and finance-staff routes without horizontal overflow. No production/physical-device or real merchant verification; existing admissions configuration and parent portal remain untouched.
### Grading and academic records — local release candidate

- Implemented administrator-configured and explicitly approved programme/session grading policy (grade bands, assessment weighting, point scale and repeat handling). No unapproved institutional policy defaults are shipped. Approved policies are immutable; existing published legacy scores are not retroactively assigned grades.
- Existing Results page retains session/level selection; shows course grades and points, semester GPA and programme CGPA, policy scale and assessment weights. Credit-weighted calculations use integer hundredths; pending/ungraded/incompatible results are unavailable, not zero. Student access is based on confirmed own enrolments.
- Existing HOD → department academic officer → general academic officer result chain also reviews corrections to published results, with reason and optimistic version checks. Original publication is immutable. Scope enforced server-side.
- Private transcript requests, registry preview with snapshot hash and explicit issue, immutable downloadable PDF restricted to student/administrator. Missing result count disclosed; no external email, public document or invented school signature.
- Manual student completion/graduation record: HOD can nominate only within the appointed department; administrator explicitly verifies institutional requirements before approval/release, with no automatic degree eligibility/classification. Student sees only own approved record.
- Additive migration: `202612240023_grading_records`. Tested exclusively with local synthetic fixtures; no live data, release, school policy or external provider changes. School must approve actual grading and academic completion policy before operational use. See `docs/ACADEMIC_WORKFLOW.md` for boundaries.
## Hostel management and institutional academic reporting candidate (24 December 2026)

Added administrative hostel inventory, configurable room capacity, explicit student allocation and end-allocation workflows. Allocation requires an admitted, active, non-test student with a confirmed enrolment in an active department, programme, level and academic session. Allocation is atomic, one active allocation per student; room capacity and closure are enforced server-side, and allocation history retains the original room/hostel labels and actor audit. Students can see only their own current and ended allocations. No roommates, unrelated student records, hostel fees or unapproved hostel eligibility policies are exposed or invented. Hostel inventory/allocation management is administrator-only. Existing portal design retained with mobile-friendly layout.

Academic reporting is available to active administrators (institution-wide) and staff currently appointed as a departmental HOD (own active department scope). Session, department, programme and level filters apply to real confirmed enrolments, registration and published-results aggregates; the report also identifies admitted active students awaiting confirmed enrolment. Student register detail is limited to academic identity, confirmed enrolment and registration status. No private contact, marks, fee, attendance, document or other unrelated data are exposed. Cross-department filters are rejected and HOD revocation takes effect on the next request. HOD navigation appears only when the server confirms access. Reporting is read-only; no synthetic dashboard metrics are presented as live data.

Additive migration: `202612240025_hostel_reporting` (hostels, rooms and allocation history; composite enrolment ownership FK, room capacity and end-audit constraints, partial uniqueness for active allocation). Applied only to a separately named disposable PostgreSQL fixture database. Prisma validate/generate and migration deployment passed; three new unit tests and one comprehensive real local-DB API integration test passed, including concurrent capacity contention, ownership, revocation and department privacy. Vite production build passed. Mock-API Chromium UI tests at 1440, 390 and 320 CSS pixels verified student hostel display, admin allocation and inventory, HOD report filtering/navigation and no horizontal overflow; unrelated staff navigation/denial was also checked. No production migration, seed, deployment, provider or account changes. Parent portal and student email inbox remain approval-gated; financial and attendance reports remain separate from these academic reports.

## 11. Integrated institutional roadmap candidate (24 December 2026)

All currently authorized roadmap modules have been implemented and integrated
into the existing shared React/Express/Prisma/PostgreSQL application on
`feature/teaching-attendance`, preserving the public website, admissions flow,
student and staff identity, exact department/programme/session/level ownership,
existing blue-and-white mobile-first design, and protected portal boundaries.
The main branch remains the separately approved public navigation release.

Implemented candidate:
- Lecturer/course assignments, attendance and scoped HOD student directory;
  HOD academic records now show the effective approved corrected grade and
  verified attendance, not obsolete result data or unrelated private records.
- Teaching timetable: dated classes and administrative cancellation/rescheduling,
  course, cohort, lecturer and venue conflict validation; student and lecturer
  views derived from approved enrolment/assignments.
- School-approved configurable grading policies, assessment weighting, grade
  letters, credit-weighted semester GPA and programme CGPA within the existing
  Student Results section. No fictitious grade bands; missing/pending/incompatible
  results do not become zero. Formal published-result amendments follow
  HOD → department exam officer → general exam officer and retain originals.
- Student transcript requests, registry-reviewed private immutable PDF output,
  and manual programme completion/graduation review. No guessed graduation
  eligibility or degree classification.
- School-fee draft/approval and quoted invoice snapshots, dedicated finance
  permissions and private invoice/receipt PDFs. Separate disabled-by-default
  verified payment ledger and replay protections; no amount or provider settings
  inferred. Demo never clears real balances. Real collections, discounts,
  refunds/installments and fee-gated services need school policy.
- Institutional academic reports with department filters and real enrolment,
  course-registration and published result counts. HOD scope is academic only.
  Admin manages hostel inventory, capacity and allotments with transactional
  conflict protection; student sees their own assignment history, no roommate
  records or guessed hostel fees.
- Role-aware staff dashboard and menu uses fresh `/staff/me` capabilities for
  current appointments and lecturer/adviser assignments, separately granted
  finance/admissions/registry/announcement permissions. Exam officers use the
  existing approval workspace. Staff admissions/screening/registry routes reuse
  existing API guards without sending staff into the admin portal. Revoking links
  or roles removes server access; never rely on hidden UI for authorization.

Google Drive integration, mailboxes and Parents Portal remain **on hold** as
explicitly instructed. Archive requires the designated school account and
access/retention approval. Mailbox provisioning requires school approval, vendor,
domain and licensing decisions. Parent login and linking await school decision.
No these-provider accounts, credentials, external uploads or mailboxes created.

Validation of the fully merged feature code:
- Final Prisma schema validate/generate succeeded; complete 25-migration chain
  deployed to a new disposable localhost PostgreSQL 16.16 test database, never
  production. All 167 backend tests passed serially with zero skips/failures and
  external payment/email disabled; tests include real synthetic DB HTTP
  permissions, transactions, duplicate/collision, corrected result and existing
  admissions/academic lifecycle checks. Payment provider responses were mocked.
- Vite production build succeeded with existing bundle-size warning.
- Individual and integrated offline browser emulation at 1440, 390 and 320px:
  student dashboard and full menu, grade/GPA/CGPA and transcript views, attendance,
  HOD directory, timetable, fee screens, hostel/report views, and five staff
  role types (HOD, lecturer, examination officer, finance, admissions/registry).
  Navigation scope, no horizontal page overflow and mobile drawer/control behavior
  checked. This is not physical-device or live-account acceptance testing.

Before academic release (separate from already-live public navigation):
1. Confirm school policy for grading bands/scale, assessment weights and repeat
   rules, official fee schedules and payment-provider mode, completion and
   transcript rules, timetable rooms, hostel capacity/allocation and finance
   responsibilities. Configure only approved values; no automatic student
   assignment, fee, attendance penalty or graduation.
2. Obtain explicit approval for additive production database migrations
   202612230021 and 202612240022–025. Verify production migration ledger,
   authorized Neon connection, backups/restoration and compatibility first;
   deploy migrations before backend and frontend. Do not point fixture tests,
   seeds, previews or development accounts at the production database.
3. Verify deployed API and frontend SHA and actual workflows under controlled
   authorized staff/student accounts; check mobile device, private downloads,
   permissions, email delivery and live merchant configuration independently.
   Keep parent login, archive and mailbox requirements held.

## 11. Admin-managed public leadership and academic handover (29 December 2026)

- Added Administration → Leadership for Executive Leadership, Governing Board, Management Staff and HOD profiles. Admin may add, edit, reorder, replace JPG/PNG/WEBP portraits, edit full biographies/highlights and publish or unpublish. The designated executive's welcome label/title/paragraphs/points feed both Home and About from the same live public profile. Public category pages use the existing card/gallery design and approved data; reload, focus and periodic refresh read the source again, with no stale hard-coded fallback on API failure.
- Additive migration `202612290026_leadership_directory` preserves the 12 already-public profiles and current executive welcome verbatim as editable baseline records. It does not infer real staff logins or academic appointments from public names. Existing HOD entries are specifically labelled unlinked in admin: reconcile each with its actual current department appointment and confirm identity, or unpublish the old entry and prepare a new one. New HOD profiles require an appointment; an approved linked profile is only public while that appointment, staff account and department are active. Public response omits staff IDs, private account information and credential data.
- Academic setup now supports atomic Transfer of HOD, departmental exam officer or general exam officer responsibility to another active staff account. It ends the previous appointment and records both audit events; department/student/course records and prior actor identities stay intact. For a HOD, the linked former public profile is unpublished and a blank private draft is created for the successor. An administrator must approve the successor's personal photo/writeup before publishing; do not copy the former HOD's personal details. Transfer does not reset or share a staff password, deactivate unrelated roles, or infer new access from a public biography. Existing manual end/assign also removes linked-profile public access immediately.
- Leadership portraits use a dedicated storage folder with the same validated file upload path as existing school content. Only photos belonging to currently public approved profiles may be downloaded without login. Draft/archived photos are authenticated admin-only; replaced photos cease to be publicly available. Seeded legacy photos are already public static website assets and therefore cannot be retroactively made private.
- Verification: Prisma 6 schema validation/generation passed. Entire migration chain deployed to a new disposable local PostgreSQL 16.16 database, never production. Focused real HTTP fixture test `leadership-directory.integration.test.js` passed: preserved seed/welcome, admin-only changes, draft photo privacy, publication/update/replacement/unpublication, no private fields, HOD binding/atomic transfer, same enrolment for successor and prior HOD access denied, no old staff identity overwrite, old/ended photo returns 404. Vite production build passed (existing size warning). Headless Chrome verified the real local admin entry point creating, editing and unpublishing a synthetic profile, public directory reflecting changes, Home/About reading current welcome, and no horizontal overflow at 1440, 390 and 320 CSS px. Not a live or physical-device test.
- Before release, apply the additive migration using the approved production migration process, deploy compatible API/frontend, then use authorized admin accounts to reconcile the existing unlinked HOD public profiles with actual appointments. No production data, login, real names or authorization changed in this development work.

## 12. Public content publishing and editable programme catalogue (29 December 2026)

- Admin gallery requires an explicit album/category, suggests existing categories, and reports publication status. Public Gallery groups photos by album and supports filtering; the pre-existing official campus images remain available when new photos are uploaded. News and Gallery show their actual published image; an unavailable image shows an honest placeholder rather than unrelated campus/admissions artwork. News, events and gallery remain separate guarded APIs; public listings exclude drafts. Events and news save notices identify the publication destination.
- Admin Academic setup now includes **Public programme catalogue (website Courses)**. It preserves all seven existing programme descriptions/durations/requirements (the earlier static website records), uses an audited versioned SiteSetting with a dedicated content-permission API, and allows administrators to add, edit, publish or unpublish programmes. Generic settings mutation cannot bypass that API. Course listings, homepage programme cards/counts and applicant selectors load the published catalogue. Existing admission selections are retained; new applications choose a published programme explicitly. This is public information, not a change to internal academic programme registration, fee schedules, enrolments or admission validation. No new academic policy or course details were invented.
- A dedicated new HTTP integration ran against a fresh disposable local PostgreSQL 16.16 database with all 25 existing migrations, loopback API, local synthetic file uploads and test identities. Four focused tests passed (multipart content publication/album changes/actual image download bytes, draft and access restrictions, news/events separation, programme revision/publish/unpublish, file access/signature tests). Vite production build passed (existing bundle-size warning). Headless Chromium tests exercised actual admin login, upload/category selection and filtering, forced image failure without image substitution, news/event publish destinations, public programme add/display, and the public Gallery/Courses/News/Events at 390px and 320px without horizontal overflow. No production account, upload, database mutation, deployment or physical-device test was performed.

### Department staff and notices continuation (29 December 2026)

Implemented explicit admin-managed department staff membership under Staff
accounts, with separately editable job positions and audited end/replacement
transactions. Staff retain their own login identity. Academic setup controls
HOD appointments; Roles controls actual permissions. Current active HODs see
their own department team and can post private notices with shared timetable
date ranges; staff membership and existing course/appointment scopes determine
read access. Explicit membership grants department timetable reading only.
Existing teaching/attendance and student/department-level boundaries remain.
HOD teaching assignment choices are now restricted to their own department
team, with administrator authority retained for independent cross-department
teaching assignments. No notices are published externally. See
[staff portal workflow](docs/STAFF_PORTAL.md).

Additive migration `202612290028_staff_departments` adds membership history and
department-scoped notices; real data is not seeded. Prisma validate/generate and
all 26 migrations applied to a new disposable localhost PostgreSQL database.
Five focused backend integration/navigation tests passed covering individual staff
login, role edit on same token, department position edit, scope enforcement,
HOD replacement, private notice history, timetable read/management separation,
and existing attendance/timetable and staff responsibilities. Final Vite build passed with the existing bundle-size warning. Real local API
Chromium smoke passed for individual admin and staff login, admin assignment
and role-position edit, HOD notice with timetable range link, read-only member
notice/timetable, and no document horizontal overflow at 320/390/1440 CSS
pixels. Tests used synthetic records, not the live website or physical devices. No production DB, accounts,
notifications, deployment, actual student data, or external email were changed.

David also asked to remove the individual Student adviser assignment section
from the admin dashboard. Removed that component and its staff-account entry,
and omitted retired assignment-specific permissions from new role creation
while preserving visible existing permissions so administrators can revoke
them deliberately. Department membership and normal role editing remain.
Historical adviser records and their prior scoped authorization are not deleted.
Focused UI regression test and final Vite build passed after this removal.

## 29 December 2026 — integrated website and department review

The responsive footer, leadership management and atomic academic appointment replacement, correctly routed public publishing and editable public programme catalogue, department staff membership/role edits and private HOD announcements/timetable links, and removal of the obsolete adviser assignment controls are combined on the existing teaching-attendance development branch. Existing individual accounts, student/enrolment history, published content, and academic/finance permissions are preserved. The new additive migrations are 202612290026_leadership_directory and 202612290028_staff_departments. No production migration, live account changes, actual file uploads, notifications or payment collection occurred.

Integrated Prisma validation/generation succeeded; full numbered migration chain including both new migrations applied only to a new disposable localhost PostgreSQL 16.16 database. The initial full serial suite had 170/171 passes because the fixture guard required explicitly setting SCHOOL_FEE_PAYMENT_PROVIDER=disabled; fixed the test environment, not application behavior. The final integrated serial backend suite passed 172/172 with zero skips or failures (including role edit, membership scope, HOD replacement, publishing/photo privacy, timetable notice, and adviser UI removal). Final Vite production build passed with existing chunk-size warning; individual real local browser flows were tested at 320/390/1440, with footer additionally at 820/1040. These are local fixtures/browser emulation, not live or physical-device acceptance.

Release remains approval-gated: reconcile legacy public HOD profiles with actual school appointments rather than guessing staff identities; assign actual department staff membership and school-approved policies, review backup/migration and rollback plan, deploy compatible backend before frontend, and verify authorized live accounts only after approval. The Parents Portal login/domain, archive and school mailboxes remain held.

### Department HOD-managed duties and exam officer appointments

Added distinct editable custom department duties under Staff Portal → Department
notices. A current HOD can assign, rename or end duties for existing authorized
active department staff, never add unrelated accounts, elevate themselves or
grant access from typed labels. Assignment/edit/cancel records are audited and
old identities retained; staff see only their own active duty labels in currently
authorized departments on the dashboard/department page. Base department
membership and school-wide permissions remain under admin control.

The current HOD may formally appoint, transfer or revoke a departmental exam
officer in their own active department using the existing academic appointment
endpoints. Candidate must be separately affiliated by active membership or
published-course teaching assignment; self, unrelated staff and overlapping
general-exam-officer authority are denied. HOD and general examiner appointments
remain admin-only. Current appointments continue to enforce the existing
HOD-submits → departmental officer forwards → general officer publishes
workflow and correction approval chain. Ending an appointment revokes its
authority immediately for existing sessions; separate teaching and membership
rights are preserved. A new HOD inherits departmental duties and notices,
not the previous HOD's identity or credentials.

Additive migration `202612290029_department_staff_duties`: Prisma schema
validation and generation succeeded; complete 28-numbered-migration chain
applied to a dedicated disposable localhost PostgreSQL fixture database.
Nine focused backend integration/navigation tests passed (including actual
result review, reassignment/revocation/reappointment before publication,
self/cross-department denial, custom-duty edit/cancel, HOD succession,
existing teaching/timetable, grading, and leadership tests). Final Vite build
passed with existing bundle-size warning. Real local HTTP + Chromium smoke
verified HOD duty assignment, edit, cancel, formal exam-officer appointment
and revoke, ordinary member's read-only duty and refreshed dashboard role
access, at 320/390/1440 CSS px with no document overflow. No production
migration, accounts, real notices, permissions, student data or deployment
were modified.

### Staff account details and directory clarity (29 December 2026)

David confirmed the separate Academic setup → Academic responsibilities flow and the existing department creation field are correct. Staff creation still accepts only name and email, with the original one-time temporary-password workflow. The Staff accounts directory now shows current formal HOD/exam appointments, existing department membership/position, lecturer assignment counts and custom permission-role names separately; it can search by those department/role labels and refresh current assignments. The links lead to the existing Academic setup, Roles and department staff workspaces. No changes to academic department creation, role/appointment grants, HOD replacement, or existing activation behavior were made.

Administrators may correct the name and login email of the **same** existing STAFF account directly from its Edit details card. The new PUT /users/:id is administrator-only, validates a unique email and optimistic account timestamp, audits the correction, keeps the original account ID, password, role, all memberships/appointments and history, and revokes existing sessions and password-recovery links. Users with only users.manage cannot edit a privileged staff member's login identity; changes to administrator accounts and arbitrary role/permission changes through this endpoint are rejected. For a change of office holder, create a separate login and use the existing formal appointment transfer; public biographies/photos remain managed under Leadership.

Final dedicated PostgreSQL 16.16 loopback fixture with the existing migration chain: five focused backend tests passed, including the new identity/security integration and the existing staff creation/authentication/permissions flow. Real local Chromium admin login verified current role/department/position badges, unchanged two-field creation form, identity-only edit confirmation, unchanged academic appointments, and no horizontal document overflow at 320/390/1440 CSS pixels. Vite production build passed (existing chunk-size warning). No new migration, seeded real departments, real accounts, external emails, production database mutation or deployment.

### Optional academic registry codes and default departments

David confirmed the website's seven public Courses correspond to the school
department defaults. The live public Courses page was reviewed by the parent
task, matching both the tracked source catalogue and original public HOD
titles. Additive migration `202612290030_default_public_departments` creates
only missing, unambiguous departments:

- Community Health Science (published CHEW abbreviation)
- Pharmacy Department (optional code blank)
- Medical Laboratory Science (published MLT abbreviation)
- Health Information Management (published HIM abbreviation)
- Public Health Science (optional code blank)
- Health Promotion Science (optional code blank)
- Artificial Intelligence in Healthcare System Management (optional code blank,
  inactive because the public site says Effective Next Year)

The migration checks normalized known name variants and possible overlaps before
inserting. It preserves existing names, codes, IDs and enabled/disabled state,
including related department/programme/student records. Known public abbreviations
are used only if available; conflicting codes cause a hidden opaque identifier
instead, not an overwrite. No staff, appointments, programmes, sessions, levels
or actual courses are inferred or seeded. Admin may review existing published
departments and explicitly add any unambiguous missing names after setup.

Academic Setup now puts the name first and optional Code field after it (leave
blank if not used). The server retains all manual codes, and allocates validated
unique opaque identifiers for blank ones; these are hidden from the admin list.
Legacy explicit code creation remains supported. Editable department, programme
and level name/code fields use audited, version-checked updates and reject
duplicate names/codes; clearing a code allocates an opaque internal identifier
without rewriting immutable UUIDs, enrolments or course links. Existing
enable/disable endpoints remain compatible. Official academic course codes
remain required for course registration and documents. Empty department-course
selectors explain that active programmes, official academic sessions and levels
must first be configured by the school; no fabricated academic records.

Verification: Prisma validate/generate passed and the full numbered migration
chain including 030 applied to a new disposable localhost PostgreSQL database.
All nine focused backend/unit tests passed, including seven default names and
known/blank codes, inactive planned department, idempotent migration replay with
a disabled legacy Medical Laboratory Technology variant and preferred HIM code
collision, automatic code collision retry, concurrent duplicate-name creation,
stale-edit rejection, optional code clearing, exact UUID/course/student-enrolment
preservation, active department rules, and previous staff/student/result
workflows. Final Vite build passed with existing bundle-size warning. Real local
admin Chromium checked default names and code visibility, create/edit/clear with
optional Code, active department programme dropdown and empty-state guidance at
320/390/1440 CSS pixels without document overflow. No production migration,
real student, department, login or external deployment was changed.

## 29 December 2026 — final academic review changes

David confirmed that creating a personal staff login and assigning standing academic responsibilities are separate workflows. The staff directory now shows actual current departments/responsibilities/permission roles and allows an administrator to correct staff name/email without changing account identity or password; email corrections revoke old sessions/recovery links. HODs can assign/edit/end custom own-department duties and formally appoint/replace/revoke a departmental exam officer, while HOD/general exam officer appointments remain administrator-only. Custom labels grant no permission. Existing result approval chain and history remain intact.

Academic Setup supports optional department/programme/level codes, generated internal values hidden when no manual code is supplied, editable name/code with stable record IDs and audited revision checks. Seven defaults were confirmed on the live college Courses page (six current, planned AI Healthcare System Management not active); public HOD names and official CHEW/MLT/HIM identifiers retained where appropriate, existing names/status/codes and student/course links preserved. Duplicate aliases are not inserted; future planned AI stays inactive unless the school activates it. Sessions, study levels and actual subjects require school-approved data.

Final combined Prisma schema validation/generation, full migration deployment on fresh disposable localhost PostgreSQL 16.16 UTF-8, and Vite production build succeeded. Migration 030 requires UTF-8 normalization; an initial SQL_ASCII test fixture failed, then the UTF-8 test succeeded. A prop-order-only source test was corrected to recognize the existing embedded department workspace with a key prop. Final serial whole-suite result 178 passed, 0 failed, 0 skipped. No production migrations, real staff account edits, credentials, uploads, payment, mail, DNS or publication performed. Release requires explicit approved live migration plan, including checking server encoding, official department aliases and existing data preservation, followed by compatible backend/frontend deploy and authorized acceptance testing.

## Production credential location and migration (29 December 2026)

David requested keeping the production Neon connection securely on his Mac. The connection is saved in the Mac login Keychain, item name **Unique College - Neon production database**, account label unique-college-db. The handoff intentionally contains no connection string, password, token or other credential. Retrieve via Keychain Access or authorized local credential tooling when needed. The existing Vercel production environment remains the application runtime source; no key changes have been made. Rotate the database role credential in a coordinated approved operation after the credential was shared in chat, updating the runtime environment and Keychain together. Never print or commit it.

David approved migration and deployment. A Neon manual snapshot of the existing main branch succeeded before the change (2026-12-29 13:52 UTC; no scheduled snapshots; six-hour restore history). Production UTF-8 preflight confirmed 22 previously completed migrations and no incomplete ones. Initial foundation checksum matched exactly after CRLF normalization; all other migration checksums matched. Applied only the nine tested pending migrations via Prisma migrate deploy; verified 31 completed, zero incomplete. Existing department preserved; six current course departments and the inactive AI department present. No seed, real account edits, file operations, mail, payments or DNS changes. API and frontend production promotions pending Vercel identity verification.

### Production release completed — 29 December 2026

Vercel identity verification was completed by David. The approved source commit `de49401ee7f8aa480e7ff287c7979673dff3c6dc` from `feature/teaching-attendance` was promoted to Production in both projects, backend first. API deployment `F6xx3m2H56KUD6z2dzAiJmWZ6MzZ` and frontend deployment `9AvV9y3kWfkeJqXgQgqgxmYyYwSL` both showed Ready with the production environment and custom domains. API health and database health returned success; leadership and public programme endpoints returned success (seven published programme entries). Live browser confirmed the course cards, leadership profile, revised footer and admin/staff/student login screens. Public and portal root HTTP checks returned 200. No actual account login, live record creation, payment or email tests performed. Existing production deployments at `41735c4` remain available for application rollback (API `7YMXLJgbpXiHsva7XzUtbGqoHxKK`, web `GMeSHFWrnE93gkPZDnSsatK7Arad`). Do not reverse database migrations without a reviewed recovery plan. GitHub main remains at the earlier source; future production branch integration must preserve this release to prevent regression. School must configure actual academic programmes, sessions, levels, subjects and policies; Parents Portal, Google Drive archive and student mailbox provisioning remain pending.

## 29 December 2026 — staff onboarding linked to department

David reported a newly created staff account had no operational responsibilities. New staff creation now requires selection of an active department; the administrator-only creation endpoint writes the account, ordinary Staff member department membership and both audit records in one transaction. Missing, unknown or inactive departments fail without creating orphan logins. No automatic HOD, exam officer, lecturer, financial or student-record authority is granted. The staff portal shows department affiliation and the current active HOD name, shared timetable, department notices, and any specifically assigned duties; it distinguishes ordinary membership from special appointments. Existing accounts retain their identities; administrators can link them through Staff accounts → Manage department staff, without guessing department or recreating accounts. Formal HOD/general exam officer appointments remain admin-only and departmental examination duties remain scoped.

Reference research: Bayero University's academic handbook describes the HOD's academic and administrative leadership and departmental examination coordination (https://buk.edu.ng/fen/sites/default/files/A%26E_UG_Handbook_2025.pdf#page=66). Ahmadu Bello University's department policy describes course/level coordinating, examination, timetable and laboratory duties (https://physicalsciences.abu.edu.ng/department/dcs/public/policy-and-practice.php), and its examination office explains lecturers' course assessment and staged examination review (https://physicalsciences.abu.edu.ng/department/dcs/public/exams-office.php). These are useful patterns, not Unique College's confirmed job descriptions. Keep optional duty labels flexible; grant sensitive system permissions only through typed, authorized appointments. The school determines its actual offices and academic regulations.

Verification: All 31 migrations applied to isolated UTF-8 localhost PostgreSQL; 178/178 full Node test suite passed with local fixture uploads and fee collection disabled. Earlier test environment guard failures (test database naming, missing disposable upload path and disabled fee provider flag) were corrected and final suite passed. Vite production build passed with existing large chunk warning. A real local headless Chromium admin created a fictional staff account using department selection, the new member logged in with issued temporary password, and the department, current HOD, ordinary notices and timetable were visible while department student management was absent. Admin form checked at 320/390/1440px. No production data touched. Follow-up requires deployment of compatible API and frontend; no schema migration required.

## 29 December 2026 — consolidated admin workflow review

David requested a much simpler operating model rather than separate administration menus for every data structure. This release consolidates the previously tested department-based staff onboarding with the following changes. The latest production remains the previously approved release at de49401 until the new database migrations and application releases are separately approved and verified.

- **Settings:** One hub for academic setup, staff/access, school/admissions, and security. Choose the active academic session and semester centrally; supported session configuration is one or two semesters, with optional actual teaching dates inside the session. Main academic pages inherit the current period, with their own historical-session filters without changing the global period. Existing years, registration records and policies remain intact. School staff supply actual calendar dates, level progression and other approved academic values. Departments are the college's published courses of study; name first, optional code and editable name. The existing public course description can be managed in the department setup without a duplicate main menu. Admins can create a study programme from an existing department name without retyping it. Unused test departments can be deleted with an explicit confirmation; linked records prevent deletion, in which case disabling is available. Mathematics was not deleted in production.
- **Students:** One admin list with session, department, level and text filters, individual records, collapsed promotion/repeat history and collapsed graduation/clearance. Duplicate Department Students, Academic Records, Academic Reports and registration-specific admin navigation removed. HOD Students is scoped to their own department. Applications and Screening share a registered-during academic session or calendar-year filter, defaulting to the active session; old records are not silently assigned an invented intake. Reminder selection is scoped to the chosen filter. Graduation clearance requires an admin's explicit verified approval for confirmed enrolled students; exact completion session/department/level are stored, previous pending proposals can be reviewed, duplicate approvals rejected. Cleared students are shown in a separate expandable list filtered by the selected year. Ambiguous legacy records are not reclassified by guesswork; approved status becomes visible to the student without deactivating their login.
- **Promotion:** Admin defines the next level in each programme, not by assuming names/numbers. HOD explicitly reviews their own confirmed students and chooses promote or repeat into the next academic session, with a reason and confirmation. New enrolments preserve the original session and academic history; conflicting, duplicate, unauthorized or stale changes are rejected. Student dashboard displays their latest confirmed session/level and completion status. Admin can filter promotion/repeat history. Promotion is between academic sessions, not semesters.
- **Timetable:** One admin-editable weekly grid per academic session/semester, reusable across the selected teaching dates. Course, lecturer, weekday, start/end, room and duration can be reviewed before publication, with conflict checks and atomic replacement of future lessons. Past lessons are not overwritten. Every staff member including HOD can see the entire published school timetable and download PDF; students keep their scoped timetable. Staff can submit private feedback/correction requests, reviewed by admin before any changes to the official schedule. Course/lecturer linking is available in the timetable, not a separate attendance workflow.
- **Announcements:** One staff inbox for general and department notices, with persistent unread markers. Admin can target all staff/students, department, formal academic office, custom permission role or individual people. HOD can message their department only. Targeted receipts are captured when published and do not leak to future role holders. Old student-only notices stay student-only. No real notifications/messages were sent during testing.
- **Removed clutter by David's request:** school-fee billing, attendance, hostel management, academic reporting, separate academic records and grading/assessment policy setup are no longer presented as active admin workflows. No historical ledger, attendance, hostel, academic, payment or student data is deleted. Existing admissions/acceptance payments and authorized examinations/result approval remain intact. Existing approved grades are preserved; no invented assessment policy is applied. Staff accounts retain their own login and department membership, with higher responsibilities separately assigned in Settings.
- **Public homepage:** CEO welcome follows the hero immediately. College Portals / Online Services now follows Available Programmes, retaining the public portal links and existing website design. Parents Portal actual login/domain, Google Drive archives and student mailboxes remain pending school approval/access.

School pattern references: semester-based academic calendars (University of Lagos, https://unilag.edu.ng/approved-academic-calendar-for-1st-and-2nd-semesters-2026-2027-academic-session/); Bayero University academic FAQs (https://www.buk.edu.ng/index.php/faqs-by-category); semester-specific timetable examples from Bowen University (https://bowen.edu.ng/2025/10/04/first-semester-timetable-for-the-2025-2026-academic-session/) and Godfrey Okoye University (https://gouni.edu.ng/lecture-time-table/). These are design references, not Unique College academic policies.

All verification uses fictional data on disposable localhost databases and local browser testing. Never run fixture tests against production. Six additive migrations after the prior 31: 031 weekly timetable, 032 feedback, 034 student progression, 035 staff announcement inbox, 036 semester count, 037 graduation clearance. Live deployment requires checking production recovery history, applying only pending migrations to the correct database, deploying the compatible backend before the frontend, and verifying live health and portal routes. No admission/payment/DNS/account changes are part of this release. The secure database location already documented above is unchanged.

Final integrated verification: Prisma validate/generate passed, all 37 migration files applied successfully to fresh UTF-8 localhost PostgreSQL, all 182 serial Node tests passed (0 failed, 0 skipped), and Vite production build succeeded (existing bundle-size warning). Focused real browser tests verified Settings, department creation/removal safeguards, active period defaults, mobile 320/390 and desktop 1440px layouts, weekly timetable/PDF, HOD promotion and repeat, targeted staff inbox and unread receipts, and lazy expandable graduation clearance across current and historic sessions. Inline lecturer assignment returned a successful API response and refreshed the schedule; the initial automated check waiting for an ephemeral success notice timed out after the picker refreshed, rather than indicating a mutation failure. The final homepage order has a source regression test. No real students were promoted, cleared or notified in this verification, and no production deployment occurred for these follow-up changes.

### Consolidated production release completed — 29 December 2026

David explicitly approved pushing and deploying the tested revision 76fe274933d209d42106c0494b370da32bb0befe. GitHub verified the exact feature branch. Neon main had an active six-hour recovery window and the earlier manual snapshot; the pre-migration recovery point was 2026-12-29 15:24:20 UTC. Production history checks verified 31 completed existing migrations, all checksum matches (including normalized line endings) and UTF-8. The six additive pending migrations 031, 032, 034, 035, 036, 037 applied successfully. After a transient connection retry, production recheck verified 37 completed and zero incomplete. Vercel user identity verification completed. Backend production deployment 3GHRMJiLyBKJEkh3VgVMCnVauEhg and frontend production deployment EF3yNUnfvzmRRjy9WfPwXKU8Z39M both showed Ready at exact revision 76fe274. Live API health, database health, public website, admin, staff, student and application portals returned HTTP 200. Live homepage confirmed the CEO welcome precedes Available Programmes and College Portals follows Available Programmes. No real records, fees, accounts or settings were changed. Main branch remains unchanged.

### Student sign-in simplification (follow-up, development)

David asked to remove the extra introductory slogan, explanatory paragraph and Return to school website link. The student sign-in page now contains one centered card with school logo, Student Portal heading, existing email/student username and password fields, sign-in and forgot-password controls. Authentication/session behavior and staff/applicant login pages remain unchanged. All four targeted tests passed, Vite production build succeeded and real local Chrome verified no unwanted copy or horizontal overflow at 320, 390 and 1440px. No production deployment of this follow-up yet.

### Direct admission, clearer timetable and admin guidance (follow-up)

David requested an administrator-only exceptional admission workflow for people who need to be admitted directly, without fabricating payment or applicant workflow history. Students → Add student directly collects the person's name, email, phone, active department, programme, session and level, a reason and the administrator's explicit confirmation. The transaction creates a student identity, normal school student number, distinct DIRECT admission provenance, profile and confirmed enrolment, audit entries and a secure initial password shown once. No fee, submitted form, application number, approval fiction, receipt, acceptance letter or mail is generated. Direct students use the student portal; inapplicable applicant documents and payment journeys are blocked. This flow is only for a new identity: existing accounts/applicants must be reviewed via their existing records, and a separate explicit exception workflow would be required to convert previously started applications without losing their actual evidence. Duplicate emails, name/normalized phone duplicates and wrong/inactive academic scope are rejected; only an active admin may confirm. The existing student login/password change policy remains unchanged. Migration 038 is additive, retaining normal existing applications as APPLICATION; no real admissions have been made.

Weekly timetable editor now requires distinct Department and Level selections before the course/lecturer dropdown, preserving the campus-wide published table. Simultaneous classes for different levels are allowed when lecturers and venues differ; same cohort, lecturer or normalized venue conflicts are prevented atomically. Existing drafts/replacement retain scope. Published timetable and PDF have optional department/level filters. Staff now see only the weekly published timetable, PDF and private feedback, not the advanced dated filters, week buttons or duplicate dated scheduling view. Admin retains dated exception controls; student schedule remains scoped. No timetable schema migration needed.

Admin Help / How to is a single searchable navigation entry with grouped, expandable instructions and links to actual active admin pages/settings tabs. It covers academic period, departments, staff, application and student workflows, direct admission, promotion/clearance, timetable and feedback, announcements, website leadership/publication, and existing examination approval chain. No chatbot, additional configuration or external knowledge service; guidance remains in source and should be kept current when workflows change.

Focused real local PostgreSQL and HTTP direct admission checks verified access restrictions, explicit confirmed scope and one-time credentials, duplicate rejection including concurrent requests, no fabricated fees/history/documents, and normal student sign-in/password change. Browser checks passed for actual Admin Students creation and fresh student login at 320/390/1440px. Focused timetable tests confirmed parallel levels and same-cohort/lecturer/venue clash rollback, wrong-scope rejection and level-filtered PDF; real browser verified admin selectors, draft edit, publication and staff seeing both levels. Staff date-control removal has a specific source regression test. All experiments used fictional disposable data. No new follow-up production changes or real admissions are performed until explicitly approved deployment.

Integrated verification: all 38 migration files applied successfully to fresh disposable UTF-8 PostgreSQL. Combined full serial test run passed 187/187 with zero skipped/failures; prior run's only failure was a deliberately exact expected student registry field projection, updated to include the new explicit admissionSource field (direct-admission security tests also passed). Vite production build passed with existing bundle-size warnings. Help guide source tests validate search synonyms, concise steps, unique guide identities and valid route/tab links. Follow-up source is local, not production.

### Follow-up production release completed (29 December 2026)

David explicitly approved the new release. GitHub verified feature branch e3535e09a198906530e75ef43059bd7ea4897027 (with the simpler student login commit 13e9ad0). Before migration, Neon recovery window (six hours) and existing snapshot previously verified; new pre-migration recovery timestamp 2026-12-29 15:45:24 UTC. Correct UTF8 Neon production database had 37 historical completed migrations with matching normalized checksums; applied only 038 direct student admission. The CLI reported success, then transient local connection errors prevented its read-back. A read-only Neon SQL Editor query independently confirmed 38 completed, zero incomplete, latest 038. Production backend FYwDkf3Q5ki2MrZ3fNFSRKFckEfQ and frontend 688q4EabuUC1JGJqE6yzfoKc73Y9 both Ready from e3535e0. API and database health, public, admin, staff, student and applicant domains each returned HTTP 200. Live student login directly checked: only logo, Student Portal title, email/student username, password, sign in and forgot password. Help Centre actual local Chrome QA also passed search, no-results, keyboard expansion, Settings deep link and mobile drawer at 1440/390/320. No real students admitted or records/payments changed. Main remains unchanged.

David clarified direct admission is for students who completed admission physically at school; this explicitly confirmed new-identity workflow covers them. He also requested consistency of department/year/level choices across the dashboard. Read-only audit confirmed one shared academic registry and correctly scoped HOD/ordinary staff permissions; some active screens only copied the current period on first load or derived options from existing assignments. Follow-up review will make inherited current-period selections refresh and retain explicit historical selection, show configured options wherever applicable, and explain when an active department needs an approved programme or lecturer assignment. Public website/course catalogue publishing remains a separate conscious action; never auto-publish unknown departments or rewrite historical application choices. No production settings changed.

### Academic catalogue consistency and supervised test pilot (follow-up)

David noted departments, levels and sessions should refresh wherever they are applicable. Active student registry, direct admission, student record assignment, HOD student list, academic workspace, applications/screening and timetable have improved catalogue revalidation on focus/current-period changes. Inherited dates follow the centralized active period, whereas explicitly chosen historical years remain selected. Direct admission and individual assignment show departments from the registry, automatically select the sole approved active programme when applicable, and explain the existing Use for student enrolment action if none exists. Inactive/historical and role-scoped access are respected. No invented programmes, grades or actual dates. Timetable master offers configured catalog filters even with no published classes yet, server-side filtering and semester count, admin can link a lecturer without existing assignments, and staff dated controls stay removed. Single-semester sessions do not offer a second semester in the active timetable, course registration and results workflows.

Fresh UTF-8 isolated PostgreSQL applied all 38 migrations; full serial suite 187 passed, 0 failures/0 skipped, frontend build passed. Mocked local UI verified after focus the new department and active academic year appear, explicit prior-year selection is retained, and missing programme blocks direct admission with guidance. Real isolated API/DB timetable browser verified inherited year/semester changes, manually pinned historical period preservation, configured empty departments/levels/years, successful lecturer linking with zero preexisting assignments and mobile/desktop layout. Six focused timetable API tests passed. No new migration needed, no follow-up deployment yet.

David wants a real supervised acceptance test with approximately 15–20 willing students and school staff. See PILOT_TEST_PLAN.md. School availability/date still unknown; separate staging environment, test gateway and fictional test identities must be prepared and verified. No participant outreach, actual payments, live test records or invitations made.

### Results expectations and future Parents Portal (school follow-up)

David reviewed management's feedback and confirmed that departments must compile results and pass them through the existing formal approval chain: authorized lecturer/department preparation, HOD, departmental exam officer, general exam officer, then publication. Students must see their own **published** results, organized across their confirmed enrolments, academic sessions, levels and semesters, including scores, grades and approved GPA/CGPA where official grading policy is configured. Approved corrections must replace the displayed result without erasing prior audit history. The admin should be able to open any individual student in Students and see their published academic history, not a separate cluttered dashboard section. HOD can see only their department and assigned powers; ordinary staff cannot gain unrestricted student data. School must supply the actual grading policy; never invent scores, GPA, assessment weights or a graduation threshold.

For the future Parents Portal, authorized parents/guardians should see the published semester results and progression history of only their verified ward(s). Confirm with the school how parent accounts are created, student-to-parent linkage and verification/consent, what exact information is visible, and how access is revoked. Do not expose unpublished results, exam draft assessments, other students' information or staff private data. No parent-portal access, DNS or authentication is built yet; keep the existing Coming soon link until requirements and secure access are agreed separately. Include compilation, staged approval, student and admin result history, approved corrections and rejection of unauthorized access in the January supervised pilot (fictional data only). Management indicated school resumes 11 January 2027; actual test date and participants remain to be confirmed with David and school.

### First admission intake and student directory cleanup (29 December 2026)

David confirmed the first configured intake is 2026/2027 (slash format), not a calendar-year group, and existing normal applicants and currently unassigned admitted students belong to it. Keep the existing session ID, dates, semester count and all payments/history; after approved production release rename only and assign legacy intake metadata. Read-only production review confirmed eight normal applications, three already admitted students with Community Health Extension Workers (CHEW) ND as programme interest, zero structured enrolments for those three, one session, no configured levels or enrolment programmes. Existing department aliases map CHEW ND to Community Health Science. The seven active departments include Mathematics (David's test); do not create a programme for that test department or delete records. Set up 100 Level and published programme options under their matching existing departments; future configured levels remain admin-managed. Existing student academic assignments must use the actual programme and level, never made-up scores or payment evidence.

Migration 039 adds nullable, indexed, persistent application admissionSessionId. First admission classification is explicitly audited and atomic; intake after admission is not rewritten with student progression. Applications and Screening use one configured session filter and exact stored IDs, no duplicate calendar registration-year option; unassigned records remain discoverable when present. Admin can edit the existing academic session name, dates and semester count while protecting dependent records. Students directory includes intake-only students without inventing their academic assignment; full department/level filters use structured enrolments and current period. The prominent Add student button creates an admitted account, selecting current or historical session, department, programme and level, defaults to 100 Level if configured, does not fabricate payment or application data. Normal admissions create an entry-level assignment only on an exact unique active programme and configured 100 Level; otherwise preserve intake and show pending assignment. Published result history in individual Admin Students records uses the existing result publication/approved correction service and is admin-only; future parent portal remains separate.

All 39 migrations applied to disposable UTF-8 PostgreSQL and 191 tests passed; frontend production build passed. Production has not yet received migration 039 or this release, and the legacy intake and 100 Level setup are pending production execution.

### Registry navigation and first-intake deployment status

Migration 039 successfully applied to the verified existing Neon production database on 29 December 2026; independent read-back confirmed 39 migrations completed, zero incomplete, and eight normal applications still unassigned, including three admitted students. The bd03df8 revision was pushed and both Vercel previews were Ready (backend FYKozmNyjXqakbULL2Rg8q825Fov and frontend 5kU7tEG7SA9WhjqzFTSW2Rp4QCuy). Production promotion requires explicit action-time approval and was not performed. Do not promote this superseded revision when the following follow-up is ready.

David clarified that for this college Department and course/programme of study are one user-facing selection. Student direct admission and individual academic assignment now select only Department, Session and Level, resolving the existing sole active internal programme or creating one with the exact unambiguous published catalogue title (otherwise the department name) within the authorized transaction. Ambiguous existing programmes or inactive records block automatic selection rather than silently reassign history. Subject drafting also uses the selected department as the study scope. The separate programme setup panel is removed; public website course catalogue remains the public content editor. No academic data is deleted. New admissions default to configured 100 Level, and real existing enrolments are preserved. The Students page has a prominent Add student action separated by spacing from a labelled Filter existing students card. Staff is its own administrator navigation item immediately before Students; Accounts, Academic appointments and Permission roles remain together there, with old settings links redirected and unchanged authorization. Help guide paths updated accordingly.

David also requested that Academic setup and School & admissions be merged. Settings now has one School & admissions card, with current period and academic session create/edit followed by application availability, fee and deadline; departments, levels, subjects and school information are in the same page, expandable to avoid clutter. Opening applications is unavailable from the UI until a configured active session is selected; new accounts inherit the session. Old academic deep links remain compatible. The staff/department revision d8ac7f2 was pushed and superseded by this unified Settings change. The browser test caught a progression options shape mismatch, corrected by resolving department names through the returned department registry; actual combined screen verified at 1440, 390 and 320px. No live promotion or intake assignment yet.

### Academic session cards and results policy (29 December 2026)

David clarified that Settings itself must be a single page of expandable cards, not a separate School & admissions hub. Admission session, current period, application opening/deadline/fee, acceptance fee, screening and admission documents are together; identity, contact, website, academic options and account security are expandable on the same page. Staff remains its own navigation item. Session create no longer asks for a name; both browser preview and backend derive the slash-formatted year from the start/end dates, using a single year for dates inside one calendar year. Editing dates derives the name while preserving the ID. Creating a session selects it in the current-period editor; saving the selected period and opening admissions remain explicit admin actions, so the school never inadvertently opens admission with unapproved fee or date.

Results research: [Hussaini Adamu Federal Polytechnic exam officers](https://portal.hafedpoly.edu.ng/students_handbook.php?section=s4), [results computation and grading](https://portal.hafedpoly.edu.ng/students_handbook.php?section=s6), [result processing platform at Kwara State Polytechnic](https://results.kwarastatepolytechnic.edu.ng/), and [Havilah College of Health Sciences grading](https://havilahcollege.edu.ng/grading-system/). These illustrate departmental compilation/moderation, institutional academic approval, credit-weighted semester GPA and cumulative GPA. Do not assume Unique College's authorized grade bands, points, CA/exam weights, repeat rule, pass mark or exact final approving body from another school's policy. Obtain the actual approved Unique College policy per department/session. The existing HOD score preparation → departmental examination officer review → general examination officer review and publication remains. General examination officer must now explicitly confirm the authorized school academic approval before publishing, captured in the batch audit history; no system-generated approval decision. Corrections use the existing reviewed workflow. The compact Results, grading & CGPA policy card is available inside Settings, with department-only selection and exact approved values required. Student My results defaults to their latest confirmed assignment; changing academic year selects that enrolment, shows published course scores/grade points/credit units, semester GPA and cumulative GPA only when the data and approved policy are complete and compatible. GPA = sum(grade point × credit units) ÷ sum(credit units); CGPA accumulates according to the approved repeat rule. Admin's individual Student Results section shows the same private published history. Parent portal remains deferred until school approves identity/ward linkage and authorization. No real results, scores, grade classifications or student decisions are created by development/testing.

### Session-specific Overview

David also expects the dashboard Overview to reflect the selected academic session, not lifetime totals. The Overview API now defaults to the server's configured current session and supports an explicitly requested session ID; Applications, Pending review and Accepted count normal non-test applications by exact admissionSessionId, and Admitted students includes intake/enrolment records for the selected year (direct admissions counted as students, not applicants). No selected session means no misleading aggregate academic counts. Unassigned normal applications are flagged separately. News, gallery, unread messages and visitor analytics remain school-wide. The displayed academic overview labels the year and links to the unified Settings. Integrated tests for distinct current/historic intakes and direct admission passed; frontend build passed. Latest production promotion was explicitly approved in voice but browser review required fresh action-time confirmation, so no live promotion or legacy classification has occurred yet. No applicant state or payment has been changed.

### Production release and first intake classification — 29 December 2026

David gave written approval in ChatGPT and completed Vercel identity verification. Production backend deployment `2omDiA7QGSxbQRqHnVwsDkWThbmQ` and frontend deployment `Chb8bFnWfFBXw2cqYCph7RkhbMkK` both showed Ready at the exact GitHub revision `b78afd3bd55c2c33e2bcd73051ff6f4fddf178d4`. Production migration 039 (`202612290039_application_admission_session`) had already applied successfully: 39 completed, zero incomplete. No additional schema migration was required for these promotions.

Verified through live authenticated administration: the existing session was renamed by saving its original dates (2026-10-01 to 2027-04-01), preserving its original ID and two semesters; the display name is now `2026/2027`. The session was set as the current academic year, with current semester left unspecified rather than guessed. The admin added `100 Level` as the entry-level option. All eight existing unassigned applications were assigned to the current session after explicit approval, including all three admitted students and the five other application records; no payment, status, account, screening or enrolment history was altered. Applications shows 8 in 2026/2027 and 0 unassigned. The live dashboard shows 8 applications and 3 admitted students with its visible academic year. Students shows all 3, and the Add student form defaults to 2026/2027 and 100 Level, with Department only rather than a duplicate Programme picker. Screening uses the same session selector. The three older students' individual department and level remain unassigned for the college to confirm; do not assume their actual level from the entry-level default. The public site, Staff navigation and unified Settings are live. No new student account was created during production QA.

Remaining: actual approved college grading policy and semester selection; confirmation of the three existing students' academic assignments; a supervised pilot with the college; and future Parents Portal requirements. No parent access is enabled.

### Real payment provider discussion — 29 December 2026

David prefers Monnify (Moniepoint's online payment gateway) for bank-transfer acceptance. A transaction-scoped virtual account can accept transfers from Nigerian banking apps including OPay and Moniepoint; server verification and authenticated webhooks should reconcile the exact amount/reference/currency before unlocking admission steps. Do not attempt to verify arbitrary transfers to an unrelated bank account merely by storing its account number. The college must open and verify its own merchant account and link its authorized settlement account; avoid requesting raw BVN/NIN or director identity documents through ordinary chat. Management checklist was provided to David in ChatGPT. The preferred fee policy is to disclose the provider processing charge and allow the customer to bear it if the college approves; verify the actual merchant contract and fee calculation rather than hardcoding pricing. Official references: https://developers.monnify.com/docs/collections/one-time-payments/checkout-api ; https://developers.monnify.com/docs/live ; https://www.monnify.com/pricing ; https://support.monnify.com/topics/getting-started-211/verification-documents-your-kyc-checklist-500 . Monnify integration and activation have NOT been implemented; do not enable real payment processing or switch the existing provider without approved credentials and successful sandbox and controlled live verification. Existing admission, screening and acceptance fee records must be preserved.
