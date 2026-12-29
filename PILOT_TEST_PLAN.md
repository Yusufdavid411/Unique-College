# Unique College — supervised portal pilot

**Goal:** Verify the real end-to-end experience with 15–20 willing students and the school's authorised admin/staff before relying on the portal operationally. Date and location to be confirmed by school availability. Suggested duration: 90 minutes. Do not use actual student information in a disposable test; use agreed fictional profiles and test-mode payment only. No real fee, SMS, admission, grade or live student record should be generated without separate school authorization. Do not repurpose the production database as a test fixture.

## Preparation (before students arrive)

- Use an isolated staging/preview API, web portal and database, with separate test credentials and disabled external email/payment delivery or approved gateway sandbox. Verify no live keys, webhook or real school data in the test setup.
- Configure a fictional session with the actual number of semesters, two departments, 100 and 200 Level, approved example subjects and lecturers; use known test cases rather than modifying real college records.
- Prepare 15–20 individually numbered test accounts or fictitious application identities, with temporary private credentials. At least one administrator, one HOD per test department, one lecturer and examination officers should be available. Assign students into two or three groups; include Android and iPhone if available, and at least one desktop.
- Prepare a small test document/image for uploads (not identity documents of real pupils). Record device, browser and test case ID; no passwords or unnecessary personal information in the log.
- Confirm the acceptance criteria and time with the school. Have a moderator lead the session and another person capture problems, screenshots and reproducible steps.

## Pilot agenda (suggested 90 minutes)

| Time | Participants | Check |
| --- | --- | --- |
| 0–10 min | Everyone | Brief participants, distribute fictitious identities, verify network, open staging URLs and ensure payment is in sandbox. |
| 10–30 min | 15–20 test students together | Create application account, sign in/out, enter details, select programme, upload sample document, save/reopen, submit application after sandbox fee verification. Include one failed/cancelled test payment, one interrupted network and one duplicate registration. |
| 30–45 min | Admin + students | Review Applications by academic intake, handle screening invitations and outcomes, accept eligible fictional applications and test acceptance payment/confirmation. Verify records do not disappear or cross academic session boundaries. |
| 45–60 min | Admin + already-admitted test group | Add 3–5 fictional physically admitted students via Students → Add student directly, choose department/programme/year/level; verify no false fee or applicant documents and no duplicate account. Test student username/password and password reset in isolation. |
| 60–75 min | Staff, HOD, students | Verify each role sees only its authorized academic records; admin publishes two levels' classes at the same time in different venues with distinct lecturers, staff open whole timetable and download PDF, students see own registered classes; staff sends feedback and HOD/administrator sends scoped announcement. Test a genuine timetable conflict. |
| 75–90 min | Admin, testers | Check student profile, enrolment, course registration/result journey where applicable, approved promotion/repeat and graduation with synthetic records only; use the Help Centre; gather feedback and agree issue priorities. |

## Results to record

| Case ID | Device/browser | User role | Workflow | Expected | Actual | Pass/fail | Severity | Evidence/reproduction | Retest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UCP-001 | | | Sign in / registration | | | | | | |
| UCP-002 | | | Submission/payment sandbox | | | | | | |
| UCP-003 | | | Screening / admission | | | | | | |
| UCP-004 | | | Direct admission | | | | | | |
| UCP-005 | | | Department / session / level filters | | | | | | |
| UCP-006 | | | Timetable / PDF | | | | | | |
| UCP-007 | | | Staff/HOD permissions and notices | | | | | | |
| UCP-008 | | | Promotion / graduation | | | | | | |
| UCP-009 | | | Recovery / network interruption | | | | | | |
| UCP-010 | | | Mobile usability / Help Centre | | | | | | |

**Pass criteria:** No unauthorized cross-role data access, incorrect or duplicate student identities, real charges, lost submissions, invalid admission/academic assignment, overlapping real class conflicts or critical authentication errors. Record minor usability feedback separately. Fix all blocking issues and retest before school approval. This pilot is complementary to automated tests, not a replacement. Do not claim real acceptance testing complete until participants actually perform the flows and the school signs off.

**Pending:** School confirms date, facilitators and willing testers; staging environment and test-mode payment must be prepared and verified before pilot invitations. No participants have been contacted or scheduled.
