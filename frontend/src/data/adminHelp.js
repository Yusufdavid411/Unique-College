// Help is intentionally static and read-only. Keep these paths and words aligned
// with the actual administrator workspace when workflows change.
const settings = "/admin/settings";
const academic = settings + "?tab=academic";
const staff = (view) => settings + "?tab=staff&view=" + view;
const school = settings + "?tab=school";
const students = "/admin/students";
const applications = "/admin/applications";
const timetable = "/admin/timetable";

export const adminHelp = [
  {
    category: "Academic setup",
    guides: [
      {
        id: "academic-period",
        title: "Set the current academic year and semester",
        summary: "Choose the current session once so workspaces use the right academic period.",
        keywords: "session school calendar academic year term dates starts ends current semester first second term timetable",
        steps: [
          "Open Settings → Academic setup. Under Academic year (session), add the school's approved start and end dates and number of semesters if the year is missing. Save the record.",
          "Open Current academic period. Choose the active session and the current semester. Enter the school's approved teaching dates if available.",
          "Select Save current academic period. Earlier student records stay available; choosing a current year does not move students to another level."
        ],
        links: [{ label: "Open Academic setup", path: academic }]
      },
      {
        id: "department-levels",
        title: "Add departments, courses of study and study levels",
        summary: "Create the academic options needed for student enrolments and subjects.",
        keywords: "add create configure department departments programme course study option level 100 200 code registry",
        steps: [
          "In Settings → Academic setup, open Departments & courses offered. Enter the official department name; the code is optional.",
          "If a department says Study option not set up yet, choose Use for student enrolment. Add any separate study option under Advanced: additional study programmes only if the school needs it.",
          "Open Study levels and add the school's official level names. Codes are optional. Disable unused options rather than changing historical records."
        ],
        links: [{ label: "Open Academic setup", path: academic }]
      },
      {
        id: "subjects",
        title: "Add and publish a department subject",
        summary: "Make an approved subject available to the correct programme, year, level and semester.",
        keywords: "add subject course academic subject code credit units core elective publish draft department lecture",
        steps: [
          "In Settings → Academic setup, expand Subjects taught in each department. Select the department, academic session and study level.",
          "Choose Add subject. Enter the official programme, semester, subject code, title, credit units and core/elective category, then Save draft subject.",
          "Review the saved draft and select Publish. Only the published subject is available to its academic cohort. Website Courses are managed separately."
        ],
        links: [{ label: "Open Academic setup", path: academic }]
      },
      {
        id: "next-level-rule",
        title: "Configure the next level for promotion",
        summary: "Define where a student's level progresses before the HOD confirms decisions.",
        keywords: "promotion progression promote repeat next level pass fail rules programme HOD academic year",
        steps: [
          "Open Settings → Academic setup, expand Study levels, then Set next level for promotion.",
          "Select the programme, current level and the school's approved next level. Save the rule and confirm.",
          "The rule does not promote any student automatically. The appointed HOD reviews each student's record and confirms promotion or repetition for the next session."
        ],
        links: [{ label: "Open Academic setup", path: academic }]
      }
    ]
  },
  {
    category: "Staff and access",
    guides: [
      {
        id: "staff-login",
        title: "Create a staff account or correct its details",
        summary: "Give an individual staff member a secure login and an ordinary department membership.",
        keywords: "add new user staff account create login password email temporary password edit name deactivate activate",
        steps: [
          "Open Settings → Staff & access → Staff accounts. Enter the person's name, email and active department and choose Create staff account.",
          "Share the one-time displayed login details only with that person, securely. Staff sign in through the Staff Portal and can change the password in their Settings.",
          "For the same existing person, find the account and use Edit details. Do not reuse their login for a new office holder. Ordinary membership does not grant HOD or examination authority."
        ],
        links: [{ label: "Open Staff accounts", path: staff("accounts") }]
      },
      {
        id: "department-membership",
        title: "Manage ordinary department membership and duties",
        summary: "Link an existing team member or update their department position without granting system authority.",
        keywords: "ordinary membership staff department team affiliate affiliation duty custom title coordinator lecturer assign position notice",
        steps: [
          "In Settings → Staff & access → Staff accounts, scroll to Department staff & notices and choose the department.",
          "In Department team, choose the staff member and their position, then Assign staff. Use Edit position or End membership when the real assignment changes.",
          "Use Department duties for descriptive tasks such as a level coordinator. These labels do not grant formal academic or student-record permissions."
        ],
        links: [{ label: "Open Staff accounts", path: staff("accounts") + "#department-staff-accounts" }]
      },
      {
        id: "academic-appointments",
        title: "Appoint or replace a Head of Department or exam officer",
        summary: "Grant the formal academic role, or transfer it while preserving student and staff history.",
        keywords: "HOD head of department exam examination officer general departmental appoint replace transfer replace HOD end appointment academic responsibility",
        steps: [
          "Open Settings → Staff & access → Academic appointments. Choose an existing active staff member, the responsibility and the department where required.",
          "Select Assign responsibility. A department appointment gives access only to that department's authorised workflow.",
          "For a change of office holder, select a different active staff account on the existing appointment and choose Transfer, or End appointment to remove its access. Do not overwrite the former person's login. Publish the successor's approved public profile separately in Leadership."
        ],
        links: [{ label: "Open Academic appointments", path: staff("appointments") }, { label: "Open Leadership", path: "/admin/leadership" }]
      },
      {
        id: "permission-roles",
        title: "Grant specific staff permissions",
        summary: "Create a permission role and assign only the actions a person needs.",
        keywords: "access permission role security staff permissions administrator admissions registry announcements grant remove revoke",
        steps: [
          "Open Settings → Staff & access → Permission roles. Create or edit a role with a clear name and select its approved allowed actions.",
          "Use the staff role assignment section to link the role to the appropriate active staff member. Check the permissions before saving.",
          "Remove access when a person no longer needs it. Formal HOD and exam-officer roles are assigned in Academic appointments, not by inventing a duty label."
        ],
        links: [{ label: "Open Permission roles", path: staff("roles") }]
      }
    ]
  },
  {
    category: "Admissions and students",
    guides: [
      {
        id: "admissions-availability",
        title: "Open or close admissions and set approved fees",
        summary: "Configure application availability, deadlines and acceptance fees.",
        keywords: "admissions registration open closed price application form fee payment acceptance deadline reminder settings",
        steps: [
          "Open Settings → School & admissions, then Applications and reminders. Select Open or Closed, enter the approved form price, public message and official submission deadline.",
          "Save admissions settings. Closing registration does not delete existing applicants. Existing registrations retain their quoted price.",
          "Review the Acceptance fee section and save the approved amount for newly issued offers. Verify all school dates and fees before making changes."
        ],
        links: [{ label: "Open admissions settings", path: school + "#admissions-availability" }]
      },
      {
        id: "find-applications",
        title: "Find and review applications",
        summary: "Filter by registration year or academic session and take the next approved action.",
        keywords: "find search filter applicant application queue year session submitted corrections document review payment status admission",
        steps: [
          "Open Applications. Choose Academic session, All applications or Not assigned to a session. Each applicant belongs to their explicitly recorded admission session. For older unassigned applications, open the application and confirm the correct admission session. Add earlier or future sessions in Settings → Academic setup.",
          "Choose the appropriate queue such as Submitted applications, Corrections required, In screening or Admission offered. Open the applicant's status to inspect their submission.",
          "Review documents and verified payments, then use the displayed Next action. Request corrections or reject only after real review; do not mark a payment verified without the approved evidence."
        ],
        links: [{ label: "Open Applications", path: applications }]
      },
      {
        id: "screening",
        title: "Schedule entrance screening and invitations",
        summary: "Invite eligible applicants and publish only properly reviewed screening results.",
        keywords: "entrance exam screening invitation schedule reschedule applicant exam date venue result score email",
        steps: [
          "Open Screening & exams. Select Awaiting invitation, review eligible applicants, and select those to invite. Use Already invited for a reschedule.",
          "Set the approved screening date, time and venue. Review the invitation message and selected recipients before selecting Schedule & send invitations.",
          "Record and review each applicant's screening result in the relevant screening workflow before publishing. Return to Applications for the next admission action."
        ],
        links: [{ label: "Open Screening & exams", path: "/admin/screening" }, { label: "Open Applications", path: applications }]
      },
      {
        id: "admission-offer",
        title: "Issue an admission offer and activate a student",
        summary: "Follow the reviewed admission, acceptance and clearance stages without skipping required checks.",
        keywords: "admit admission offer acceptance fee acceptance form clearance final student number activate student record letter",
        steps: [
          "Open Applications and choose the Screening complete or Admission offered queue. Open the correct applicant and follow the Next action after reviewing the official result.",
          "Review the offer, acceptance fee and clearance details. Confirm the applicant has met the required offer response and payment checks before completing clearance.",
          "After final admission, open Students and find the admitted record. Assign their official academic programme, year and level separately; admission does not invent an academic assignment."
        ],
        links: [{ label: "Open Applications", path: applications }, { label: "Open Students", path: students }]
      },
      {
        id: "find-students",
        title: "Find students by session, department or level",
        summary: "Browse the correct cohort or find students not yet assigned to an academic session.",
        keywords: "find filter search students student list school year session department level unassigned profile enrolment register",
        steps: [
          "Open Students and select the Academic session first. To find admitted students awaiting academic assignment, select Not yet assigned to a session.",
          "For an assigned cohort, optionally choose Department and Level. Search by name, student number, email or programme.",
          "Open the student's name to see their individual academic assignments and appropriate records. Change the session filter to review another year."
        ],
        links: [{ label: "Open Students", path: students }]
      },
      {
        id: "direct-admission",
        title: "Add an exceptionally approved student directly",
        summary: "Create a student account and confirmed academic record for a college-approved exception.",
        keywords: "direct admission direct register add student manually exceptional bypass applicant form new student password approved",
        steps: [
          "Open Students and expand Add student. Use this only for an exceptional admission already verified and approved by the college, not to bypass the normal applicant process.",
          "Enter full name, email, contact phone, and active Department, Programme, Academic session and Level. Add the real institutional approval reference or reason, verify the person, then deliberately confirm. Existing applicant accounts are blocked; use their normal application workflow instead.",
          "Select Confirm direct admission. Securely share the one-time displayed initial password with the student. A confirmed enrolment is created; no application form, payment receipt, or notification email is fabricated."
        ],
        links: [{ label: "Open Students", path: students }]
      },
      {
        id: "academic-assignment",
        title: "Assign an admitted student to a programme, session and level",
        summary: "Create the student's correct academic assignment without overwriting confirmed records.",
        keywords: "enrol enrollment enrolment student academic assignment assign programme department level session unassigned academic record course",
        steps: [
          "Open Students, select Not yet assigned to a session if needed, then open the correct admitted student.",
          "Under Assign academic details, choose Department, the official Programme, Session and Level, then select Save assignment. If the department has exactly one approved programme, it is selected automatically.",
          "The student reviews and confirms the initial assignment from their own Academic record. Confirmed historical records cannot be overwritten. Use the HOD progression process for the next session."
        ],
        links: [{ label: "Open Students", path: students }, { label: "Manage academic options", path: academic }]
      },
      {
        id: "academic-results",
        title: "Review and publish academic subject results",
        summary: "Use the separate formal result-review responsibilities rather than bypassing approval.",
        keywords: "academic results marks grades score GPA examination results HOD registration department exam officer general exam officer publish correction",
        steps: [
          "The administrator confirms the relevant academic subjects and formal HOD, department exam officer and general exam officer appointments.",
          "The appointed HOD opens Results & exams in the Staff Portal, chooses the correct academic records and reviews submitted course registrations. Under Course results, save the approved scores and Send to department exam officer.",
          "The appointed department exam officer reviews and forwards the batch to the general exam officer, who completes publication. Return inaccurate work for correction; do not bypass the review sequence. Students see their own published results."
        ],
        links: [{ label: "Open Academic appointments", path: staff("appointments") }, { label: "Open Academic setup", path: academic }]
      },
      {
        id: "promotion-repeat",
        title: "Promote or repeat students and review progression history",
        summary: "The HOD makes the individual decision; administrators review the recorded outcome.",
        keywords: "HOD progression promote promotion repeat fail pass next level next session new year student history",
        steps: [
          "Ensure the next academic session and each approved next-level rule exist in Settings → Academic setup → Study levels.",
          "The current HOD signs in to the Staff Portal, opens Department students and Student progression, then chooses the department, prior session and student. They review the academic record, choose Promote or Repeat, enter the decision reason and explicitly confirm.",
          "Admin opens Students, selects the destination session and optional department or level, then expands Promotion and repeat history. The new confirmed enrolment appears for the student; previous records and published results remain unchanged."
        ],
        links: [{ label: "Open Students", path: students }, { label: "Configure progression rules", path: academic }]
      },
      {
        id: "graduation-clearance",
        title: "Review programme completion and graduation clearance",
        summary: "Record a student's approved completion separately from promotion.",
        keywords: "graduate graduation completion clearance qualification cleared alumni graduation clearance list certificate student final level",
        steps: [
          "Open Students and select the relevant academic session, department and level. Expand Graduation & clearance.",
          "Choose Clear student or Review proposal. Verify the school's official completion approvals, qualification, completion date and review basis; return any incomplete proposal for correction.",
          "Confirm clearance only when authorised. Expand Cleared / graduated students for completed records; historical clearances without a recorded session are listed separately. Clearance does not change grades or disable the student's account."
        ],
        links: [{ label: "Open Students", path: students }]
      }
    ]
  },
  {
    category: "Timetable and communication",
    guides: [
      {
        id: "lecturer-assignment",
        title: "Link a lecturer to a subject",
        summary: "Connect the correct active staff member to a published subject before scheduling classes.",
        keywords: "lecturer teacher subject missing timetable course assignment assign teaching link",
        steps: [
          "Confirm the school has published the subject for the required session, programme, level and semester in Academic setup.",
          "Open Teaching timetable and expand Link a lecturer to a subject. Choose the subject and the active lecturer who will teach it.",
          "Select Link lecturer. If the subject list is empty, check the academic period, published subject and active staff account before creating duplicate records."
        ],
        links: [{ label: "Open Teaching timetable", path: timetable }, { label: "Open Academic setup", path: academic }]
      },
      {
        id: "weekly-timetable",
        title: "Draft and publish the weekly timetable",
        summary: "Schedule recurring weekly classes and publish them only after checking the school's timetable.",
        keywords: "weekly timetable time table schedule lecture class Monday Tuesday repeat dates venue room publish draft PDF",
        steps: [
          "Open Teaching timetable. In Draft the weekly timetable, choose the academic session and semester, then explicitly select Department and Level before choosing a published subject and linked lecturer.",
          "Choose the weekday, start and end time, venue and approved repeat period. Select Add draft class; repeat for the other classes. Review or edit unpublished drafts.",
          "Choose Publish timetable and review the confirmation. Conflicting classes are refused. Published meetings appear for eligible students and assigned staff; unpublished drafts stay private."
        ],
        links: [{ label: "Open Teaching timetable", path: timetable }]
      },
      {
        id: "timetable-changes",
        title: "Review timetable feedback, reschedule a class or download PDF",
        summary: "Handle staff suggestions and approved changes without deleting earlier meeting history.",
        keywords: "complaint feedback suggestion resolve reschedule cancel replace future class timetable print download PDF",
        steps: [
          "Open Teaching timetable and review Timetable feedback. Staff suggestions are private until the administrator reviews them; resolving feedback does not itself change any scheduled class.",
          "Use the published weekly rule's future-class replacement action for recurring changes, or Manage individual dated classes and exceptions to reschedule or cancel a specific meeting. Confirm the reason and dates where asked.",
          "Choose the appropriate date range in Weekly timetable and use Download timetable PDF. Refresh to see new changes if needed."
        ],
        links: [{ label: "Open Teaching timetable", path: timetable }]
      },
      {
        id: "announcements",
        title: "Send an announcement to the correct audience",
        summary: "Publish a notice to students, staff, a department, role or a selected individual.",
        keywords: "announcement notice message notification staff student all department individual role audience publish draft send",
        steps: [
          "Open Announcements and choose the intended audience. For a specific person, department or role, search for and select the exact recipient.",
          "Enter the approved title and message, review the recipients and choose whether to publish now or leave a draft.",
          "Select Save announcement. Drafts stay private. Review Saved announcements to check the publication status and audience."
        ],
        links: [{ label: "Open Announcements", path: "/admin/announcements" }]
      }
    ]
  },
  {
    category: "Website content",
    guides: [
      {
        id: "website-programmes",
        title: "Edit publicly displayed courses and admission requirements",
        summary: "Update website course information and the application-form study options.",
        keywords: "website public programme course duration overview entry requirements requirements publish website admission form",
        steps: [
          "Open Settings → Academic setup → Departments & courses offered and expand the public website course/programme section.",
          "Select an existing programme to edit, or add an approved programme. Enter its title, duration, overview and official admission requirements.",
          "Review Publish on website and application form, then Save programme. Website publication does not automatically create a student's enrolment, subjects or teaching assignments."
        ],
        links: [{ label: "Open Academic setup", path: academic }]
      },
      {
        id: "leadership-public",
        title: "Edit the public Leadership directory or CEO welcome",
        summary: "Manage approved portraits, public titles, biographies and welcome text.",
        keywords: "leadership management executive CEO welcome governing board HOD public profile photo portrait name biography writeup",
        steps: [
          "Open Leadership. Select the leadership category and edit the correct person, or Add new profile.",
          "Enter approved display name, role, biography, highlights and portrait. Executive profiles can also provide the Home and About welcome message.",
          "Select Publish approved public profile and Save profile, or Unpublish an outdated profile. For a HOD, link the verified active appointment without reusing another person's biography or login."
        ],
        links: [{ label: "Open Leadership", path: "/admin/leadership" }]
      },
      {
        id: "news",
        title: "Publish or update a news story",
        summary: "Manage the school's public news and images in their own workspace.",
        keywords: "news story article update upload cover image photo publish unpublish website CMS",
        steps: [
          "Open News and enter the approved story title, summary, content and publication details.",
          "Choose an appropriate image if required and review the publication setting before saving. Keep content as a draft when it is not ready.",
          "Use the saved news list to edit or unpublish a story, and check the public News page after publication."
        ],
        links: [{ label: "Open News", path: "/admin/news" }]
      },
      {
        id: "events",
        title: "Publish or update a school event",
        summary: "Keep the public events calendar accurate.",
        keywords: "events calendar event date time venue publish school website update",
        steps: [
          "Open Events and create or edit the approved event.",
          "Enter its official title, description, date and venue or other requested details. Review the information and publication setting.",
          "Save the event, then check the public Events page. Update or unpublish entries that are no longer correct."
        ],
        links: [{ label: "Open Events", path: "/admin/events" }]
      },
      {
        id: "gallery",
        title: "Upload a photo to the correct gallery album",
        summary: "Keep gallery pictures organised by album or category.",
        keywords: "gallery photo image pictures upload album category event photos lab publish wrong album",
        steps: [
          "Open Gallery and choose Upload image. Enter a clear title, category or album and description.",
          "Select the correct picture file, then review its publication setting before saving.",
          "Check the public Gallery and the intended album. For an incorrect album or caption, use Edit on the relevant saved photo instead of uploading a duplicate."
        ],
        links: [{ label: "Open Gallery", path: "/admin/gallery" }]
      },
      {
        id: "website-school-info",
        title: "Update school contact information and public text",
        summary: "Edit approved institutional details without changing student or staff records.",
        keywords: "website school name phone address contact profile school information mission vision text footer",
        steps: [
          "Open Settings → School & admissions. Find the school information section that contains the detail to change.",
          "Review the new official contact, institutional or website text before saving that section.",
          "Open the public website to confirm it reflects the approved information. Leadership portraits and biographies are managed in Leadership."
        ],
        links: [{ label: "Open School & admissions", path: school }]
      }
    ]
  },
  {
    category: "Account and troubleshooting",
    guides: [
      {
        id: "recover-account",
        title: "Help a staff member or applicant recover their account",
        summary: "Use the approved recovery flow rather than sharing or overwriting passwords.",
        keywords: "forgot password reset account recovery login sign in staff applicant email temporary password credentials",
        steps: [
          "For a staff member, open Settings → Staff & access → Staff accounts and use the password recovery section. For an applicant, open their application and expand Account recovery.",
          "Confirm the correct account and use the configured recovery option. The individual should follow the recovery instructions privately.",
          "For your own password, open Settings → Account security and use Change password. Never ask another person to disclose their password."
        ],
        links: [{ label: "Open Staff accounts", path: staff("accounts") }, { label: "Open Applications", path: applications }, { label: "Open Account security", path: settings + "?tab=security" }]
      },
      {
        id: "audit",
        title: "Review the school's audit history",
        summary: "Check recorded administrative actions when investigating a change.",
        keywords: "audit log activity history account permissions action records changes troubleshooting",
        steps: [
          "Open Settings → Account security, then select Audit history.",
          "Review recent recorded actions and the associated actor and target details available to you. Use the filters where provided.",
          "If the record is unclear, verify the underlying workflow before making a corrective change. Audit history is not a way to restore deleted data."
        ],
        links: [{ label: "Open Audit history", path: "/admin/audit" }]
      },
      {
        id: "missing-options",
        title: "What to check when a student, subject or action is missing",
        summary: "Check the selected period, active records, publication status and staff role first.",
        keywords: "missing not showing disappeared can't see unavailable blank empty dropdown wrong session loading no results failed role retry",
        steps: [
          "Check the selected academic year, semester, department and level. Review whether the student is admitted, assigned to the chosen session and has confirmed their academic record where required.",
          "Confirm the programme and subject are active, and that a subject or timetable is published when required. Staff need the correct active appointment or permission.",
          "Refresh the relevant workspace or use its Retry button if loading failed. If the problem persists, record the exact page, selected filters and error; do not create duplicate accounts or academic records to work around it."
        ],
        links: [{ label: "Open Academic setup", path: academic }, { label: "Open Students", path: students }, { label: "Open Academic appointments", path: staff("appointments") }]
      }
    ]
  }
];

const commonWords = new Set(["a", "an", "and", "at", "can", "could", "do", "does", "for", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "please", "the", "this", "to", "what", "when", "where", "with", "you"]);
function words(value = "") {
  return value.toString().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\bh\s*\.\s*o\s*\.\s*d\b/g, "hod")
    .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
}

export function filterAdminHelp(query = "", groups = adminHelp) {
  const allWords = words(query);
  const terms = [...new Set(allWords.filter((word) => !commonWords.has(word)))];
  if (!allWords.length || !terms.length) return groups;
  return groups.map(({ category, guides }) => ({
    category,
    guides: guides.filter((guide) => {
      const searchable = words([category, guide.title, guide.summary, guide.keywords, ...guide.steps, ...guide.links.map((link) => link.label)].join(" ")).join(" ");
      return terms.every((term) => searchable.includes(term));
    })
  })).filter((group) => group.guides.length);
}
