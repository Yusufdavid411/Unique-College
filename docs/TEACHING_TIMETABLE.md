# Teaching timetable (development candidate)

The timetable uses the existing academic programme, confirmed student enrolment,
approved semester registration, published course and teaching-assignment records.
No student or lecturer records are inferred or seeded by the module.

## Scheduling

1. An administrator or the appointed active HOD creates or publishes the actual
   course in Academic setup and assigns an active staff lecturer in Teaching &
   attendance.
2. In **Teaching timetable** (admin) or **Timetable** (staff/HOD), choose the
   teaching assignment, start and end date/time, and venue. All displayed and
   entered times are Nigeria time (Africa/Lagos). Saving makes the dated class
   visible to the assigned staff and students with approved registration in that
   exact programme, department, academic session, level and semester.
3. An administrator or HOD for that course may reschedule a future class or
   cancel it with an internal reason; stale edits are refused. Cancellation
   releases the time/venue but retains the meeting and audit record. Ending a
   teaching assignment automatically cancels its future scheduled meetings,
   atomically, without changing existing attendance or resurrecting meetings on
   reassignment. If a course/assignment/account is temporarily unavailable,
   its uncancelled reserved slots are shown to authorised managers as requiring
   review and continue to block collisions until resolved. Past and cancelled
   records cannot be silently edited.

Schedule validation rejects times outside the academic session's Nigeria calendar
days, past starts, non-increasing end times, and overlapping meetings for the
same course, programme/session/level/semester cohort, lecturer or venue. Adjacent
non-overlapping meetings are allowed. Venue names are normalised by Unicode,
whitespace and case; registrars should consistently name a physical room. This
first version records individual dated classes rather than inventing a weekly
recurrence policy, school hours, calendar, or room capacity. It does not auto-
create attendance sessions, automatically assign lecturers, or alter results.

The overlap check and write use serializable transactions and return conflict
errors instead of exposing another department's class or scheduling data.
A manager can review classes in their own department, not others. Lecturers
without a matching HOD appointment are read-only and see just their active
assignments' meetings. Students see their own approved, confirmed academic
scope; the API verifies every registration's exact course cohort rather than
accepting client-supplied student or enrolment identifiers. No result, grade,
fee, private document, account email or other student identity is exposed here.

## Verification and release

Migration `202612240022_teaching_timetable` adds an independent meeting table with
foreign key, indexes and interval/cancellation constraints. Apply it only once
the teaching assignments/attendance migration and this candidate have been
approved for release. No production migration, deployment, account or timetable
changes occurred. The candidate passed Prisma validate/generate and Vite build,
with the existing bundle-size warning. A new disposable isolated PostgreSQL test
database accepted every migration. The focused serial suite passed all seven
cases (five timetable service tests, timetable API integration and the original
teaching/attendance integration), including multiple resource conflicts,
concurrent overlap rejection, cancellation/reassignment, denied unrelated HOD
and staff mutations, and exact student scope including a mismatched test fixture.
A separate browser mock-fixture test opened student, staff/HOD and admin
timetable entries at 1440, 390 and 320 CSS-pixel widths; verified visible
scheduled details, student read-only controls, manager submission and
Nigeria-time conversion, and no horizontal overflow. These are local and
browser-emulated checks, not signed-in production or physical-device checks.
