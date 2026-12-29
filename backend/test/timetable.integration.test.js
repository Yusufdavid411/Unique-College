import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("timetable maps each actor to its own academic scope; collisions, stale writes and revocation are atomic", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = crypto.randomUUID();
  const users = [], departments = [], programmes = [], courseIds = [], apps = [], profiles = [], enrolments = [];
  let session, level, upperLevel;
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const call = (path, user, method = "GET", data) => fetch(base + path, { method, headers: { ...(user ? { Authorization: "Bearer " + jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret) } : {}), "Content-Type": "application/json" }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const success = async (response) => { const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data.data; };
  async function makeUser(role, name) {
    const user = await prisma.user.create({ data: { role, name, email: marker + "-" + name + "@example.invalid", passwordHash: "not-used" } });
    users.push(user.id); return user;
  }
  async function makeDepartment(name) {
    const d = await prisma.academicDepartment.create({ data: { code: marker + name, name } }); departments.push(d.id); return d;
  }
  async function makeProgramme(department, name) {
    const p = await prisma.academicProgramme.create({ data: { code: marker + name, name, departmentId: department.id } }); programmes.push(p.id); return p;
  }
  async function makeCourse(programme, code, admin, courseLevel=level) {
    const c = await prisma.academicCourse.create({ data: { departmentId: programme.departmentId, programmeId: programme.id, sessionId: session.id, levelId: courseLevel.id, semester: 1, code, title: code, creditUnits: 2, category: "CORE", published: true, createdBy: admin.id } }); courseIds.push(c.id); return c;
  }
  async function makeRegistration(user, programme, course, status, admin) {
    const application = await prisma.application.create({ data: { applicantId: user.id, fullName: user.name, email: user.email, phoneNumber: "08000000000", status: "ADMITTED", studentNumber: marker + user.name } }); apps.push(application.id);
    const profile = await prisma.studentProfile.create({ data: { userId: user.id, applicationId: application.id } }); profiles.push(profile.id);
    const enrolment = await prisma.studentEnrolment.create({ data: { studentId: profile.id, programmeId: programme.id, sessionId: session.id, levelId: level.id, status: "CONFIRMED", assignedBy: admin.id } }); enrolments.push(enrolment.id);
    await prisma.courseRegistration.create({ data: { semester: 1, enrolmentId: enrolment.id, status, items: { create: { courseId: course.id, code: course.code, title: course.title, creditUnits: course.creditUnits } } } });
  }
  try {
    const admin = await makeUser("ADMIN", "admin");
    const hodA = await makeUser("STAFF", "hodA"), hodB = await makeUser("STAFF", "hodB");
    const lectA = await makeUser("STAFF", "lectA"), lectB = await makeUser("STAFF", "lectB");
    const student = await makeUser("STUDENT", "student"), pending = await makeUser("STUDENT", "pending"), wrong = await makeUser("STUDENT", "wrong");
    const outsider = await makeUser("STAFF", "outsider");
    const deptA = await makeDepartment("Dept A"), deptB = await makeDepartment("Dept B");
    const progA = await makeProgramme(deptA, "Programme A"), progB = await makeProgramme(deptB, "Programme B");
    session = await prisma.academicSession.create({ data: { name: marker, startsAt: new Date(Date.now() - 86400000), endsAt: new Date(Date.now() + 30*86400000) } });
    level = await prisma.academicLevel.create({ data: { code: marker, name: "Level 1" } });
    await prisma.academicAppointment.createMany({ data: [{ staffId: hodA.id, departmentId: deptA.id, responsibility: "HOD", assignedBy: admin.id }, { staffId: hodB.id, departmentId: deptB.id, responsibility: "HOD", assignedBy: admin.id }] });
    const cA = await makeCourse(progA, "AA101", admin), cA2 = await makeCourse(progA, "AA102", admin);
    const cB = await makeCourse(progB, "BB101", admin), cB2 = await makeCourse(progB, "BB102", admin);
    const assign = (course, staff) => prisma.teachingAssignment.create({ data: { courseId: course.id, staffId: staff.id, assignedBy: admin.id } });
    const aA = await assign(cA, lectA), aAlt = await assign(cA, lectB), aA2 = await assign(cA2, lectB);
    const aB = await assign(cB, lectA), aB2 = await assign(cB2, lectB);
    await makeRegistration(student, progA, cA, "APPROVED", admin);
    await makeRegistration(pending, progA, cA, "SUBMITTED", admin);
    // Intentionally inconsistent approved fixture: B enrolment cannot see programme A classes.
    await makeRegistration(wrong, progB, cA, "APPROVED", admin);
    const initial = Date.now() + 24*3600000;
    const at = (hour) => new Date(initial + hour * 3600000).toISOString();
    const workspace = "/timetable/workspace?from=" + encodeURIComponent(at(0)) + "&to=" + encodeURIComponent(at(8));
    const create = "/timetable/meetings";
    const payload = (assignment, start=1, end=2, venue="Room 12") => ({ assignmentId: assignment.id, startsAt: at(start), endsAt: at(end), venue });
    assert.equal((await call(workspace, null)).status, 401);
    assert.equal((await call(create, student, "POST", payload(aA))).status, 403);
    assert.equal((await call(create, outsider, "POST", payload(aA))).status, 404);
    assert.equal((await call(create, lectA, "POST", payload(aA))).status, 404);
    assert.equal((await call(create, hodB, "POST", payload(aA))).status, 404);
    let a = await success(await call(create, hodA, "POST", payload(aA)));
    assert.equal(a.status, "SCHEDULED");
    assert.equal((await call(create, admin, "POST", payload(aAlt, 1.25, 1.75, "Other room"))).status, 409); // same course
    assert.equal((await call(create, hodA, "POST", payload(aA2, 1.25, 1.75, "Other room"))).status, 409); // same cohort
    assert.equal((await call(create, hodB, "POST", payload(aB, 1.25, 1.75, "Other room"))).status, 409); // same lecturer
    assert.equal((await call(create, hodB, "POST", payload(aB2, 1.25, 1.75, " ROOM   １２ "))).status, 409); // same venue
    const b = await success(await call(create, hodB, "POST", payload(aB2, 1.25, 1.75, "Other room"))); // unrelated cohort
    const adjacent = await success(await call(create, hodA, "POST", payload(aA2, 2, 3, "Room 12"))); // endpoint-adjacent allowed
    assert.equal((await success(await call(workspace, hodA))).meetings.length, 2);
    assert.deepEqual((await success(await call(workspace, hodB))).meetings.map((m) => m.id), [b.id]);
    const mine = await success(await call(workspace, lectA));
    assert.deepEqual(mine.meetings.map((m) => m.id), [a.id]); assert.equal(mine.canManage, false); assert.equal(mine.assignments.length, 0);
    assert.deepEqual((await success(await call(workspace, outsider))).meetings, []);
    const own = await success(await call(workspace, student));
    assert.deepEqual(own.meetings.map((m) => m.id), [a.id]);
    assert.equal(own.meetings[0].assignmentId, undefined); assert.equal(own.meetings[0].cancellationReason, undefined);
    assert.deepEqual((await success(await call(workspace, pending))).meetings, []);
    assert.deepEqual((await success(await call(workspace, wrong))).meetings, []);
    assert.equal((await call(create+"/"+a.id, lectA, "PUT", { ...payload(aA, 3, 4), version:a.version })).status, 404);
    const stale = a.version;
    a = await success(await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA, 3, 4), version:a.version }));
    assert.equal((await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA, 4, 5), version:stale })).status, 409);
    assert.equal((await call(create+"/"+a.id, hodA, "PUT", { ...payload(aA2, 4, 5), version:a.version })).status, 422);
    const cancelled = await success(await call(create+"/"+adjacent.id+"/cancel", hodA, "POST", { reason:"Fixture rescheduling", version:adjacent.version }));
    assert.equal(cancelled.status, "CANCELLED");
    await success(await call(create, hodA, "POST", payload(aA2, 2, 3, "Room 12"))); // cancelled room released
    const concurrent = await Promise.all([call(create, admin, "POST", payload(aB, 5, 6, "Shared room")), call(create, admin, "POST", payload(aA2, 5, 6, "Shared room"))]);
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [200,409]);
    // Weekly draft publication is admin-only, atomic, and visible to all active staff.
    const weeklyPath="/timetable/weekly/drafts";
    const civil=new Date(Date.now()+4*86400000).toISOString().slice(0,10), lastCivil=new Date(Date.now()+18*86400000).toISOString().slice(0,10);
    const weekday=new Date(civil+"T00:00:00Z").getUTCDay()||7;
    const rule={assignmentId:aA.id,weekday,startTime:"09:00",endTime:"10:00",firstDate:civil,lastDate:lastCivil,venue:"Weekly fixture room"};
    assert.equal((await call(weeklyPath,hodA,"POST",rule)).status,403);
    let weekly=await success(await call(weeklyPath,admin,"POST",rule));
    let conflict=await success(await call(weeklyPath,admin,"POST",{...rule,assignmentId:aA2.id,venue:"Another venue"}));
    const weeklyQuery="?from="+encodeURIComponent(civil+"T00:00:00+01:00")+"&to="+encodeURIComponent(new Date(Date.now()+19*86400000).toISOString());
    const beforeWeekly=await success(await call("/timetable/workspace"+weeklyQuery,outsider));
    assert.equal(beforeWeekly.meetings.length,0);assert.equal(beforeWeekly.drafts.length,0);
    const masterPath="/timetable/weekly/master";
    const emptyMaster=await success(await call(masterPath,outsider));
    assert.equal(emptyMaster.rules.length,0);
    // Full setting-backed catalog is available before the first publication.
    assert.ok(emptyMaster.options.sessions.some(s=>s.id===session.id&&s.semesterCount===2));
    assert.ok(emptyMaster.options.departments.some(d=>d.id===deptA.id));
    assert.ok(emptyMaster.options.levels.some(l=>l.id===level.id));
    assert.equal((await call(masterPath,student)).status,403);
    assert.equal((await success(await call("/timetable/workspace"+weeklyQuery,admin))).drafts.length,2);
    const refs=rows=>({entries:rows.map(r=>({id:r.id,version:r.version}))});
    assert.equal((await call("/timetable/weekly/publish",hodA,"POST",refs([weekly]))).status,403);
    assert.equal((await call("/timetable/weekly/publish",admin,"POST",refs([weekly,conflict]))).status,409);
    assert.equal(await prisma.timetableMeeting.count({where:{weeklyEntryId:weekly.id}}),0);
    await success(await call(weeklyPath+"/"+conflict.id,admin,"DELETE",{version:conflict.version}));
    weekly=await success(await call(weeklyPath+"/"+weekly.id,admin,"PUT",{...rule,venue:"Updated weekly venue",version:weekly.version}));
    assert.equal((await success(await call("/timetable/weekly/publish",admin,"POST",refs([weekly])))).meetings,3);
    assert.equal((await call("/timetable/weekly/publish",admin,"POST",refs([weekly]))).status,409);
    const master=await success(await call(masterPath,outsider));
    assert.equal(master.rules.length,1);assert.equal(master.rules[0].firstDate,civil);assert.equal(master.rules[0].remaining,3);
    assert.equal((await success(await call(masterPath+"?departmentId="+deptB.id,outsider))).rules.length,0);
    const masterPdf=await call(masterPath+".pdf",outsider); assert.equal(masterPdf.status,200); assert.equal(Buffer.from(await masterPdf.arrayBuffer()).subarray(0,5).toString(),"%PDF-");
    assert.equal((await call(masterPath+".pdf",student)).status,403);
    const fullWeekly=await success(await call("/timetable/workspace"+weeklyQuery,outsider));
    assert.equal(fullWeekly.meetings.length,3);assert.ok(fullWeekly.meetings.every(m=>m.weekly && m.venue==="Updated weekly venue" && !m.canManage));
    const hodWeekly=await success(await call("/timetable/workspace"+weeklyQuery,hodA));
    assert.equal(hodWeekly.meetings.length,3); assert.ok(hodWeekly.meetings.every(m=>!m.canManage));
    const adminWeekly=await success(await call("/timetable/workspace"+weeklyQuery,admin));
    assert.equal((await call("/timetable/meetings/"+adminWeekly.meetings[0].id+"/cancel",hodA,"POST",{reason:"No HOD official edits",version:adminWeekly.meetings[0].version})).status,403);
    assert.equal((await success(await call("/timetable/workspace"+weeklyQuery,student))).meetings.length,3);
    assert.equal((await success(await call("/timetable/workspace"+weeklyQuery,pending))).meetings.length,0);
    assert.equal((await success(await call("/timetable/workspace"+weeklyQuery,wrong))).meetings.length,0);
    const feedbackPath="/timetable/feedback";
    const feedback=await success(await call(feedbackPath,outsider,"POST",{sessionId:session.id,meetingId:fullWeekly.meetings[0].id,message:"Fixture timetable suggestion"}));
    assert.equal((await call(feedbackPath,student,"POST",{sessionId:session.id,message:"Not staff"})).status,403);
    assert.equal((await success(await call(feedbackPath,outsider))).feedback.length,1);
    assert.equal((await success(await call(feedbackPath,lectA))).feedback.length,0);
    assert.equal((await success(await call(feedbackPath,admin))).feedback.length,1);
    assert.equal((await call(feedbackPath+"/"+feedback.id+"/resolve",hodA,"POST",{})).status,403);
    assert.ok((await success(await call(feedbackPath+"/"+feedback.id+"/resolve",admin,"POST",{}))).resolvedAt);
    assert.ok((await success(await call(feedbackPath,outsider))).feedback[0].resolvedAt);
    assert.equal((await success(await call("/timetable/workspace"+weeklyQuery,outsider))).meetings.length,3);
    const pdf=await call("/timetable/pdf"+weeklyQuery,outsider);assert.equal(pdf.status,200);
    assert.match(pdf.headers.get("content-type"),/application\/pdf/);assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),"%PDF-");
    assert.equal((await call("/timetable/pdf"+weeklyQuery,null)).status,401);
    // A replacement preserves past instances and rolls back cancellation when conflicting.
    const originalMeetings=await prisma.timetableMeeting.findMany({where:{weeklyEntryId:weekly.id},orderBy:{startsAt:"asc"}});
    await prisma.timetableMeeting.update({where:{id:originalMeetings[0].id},data:{startsAt:new Date(Date.now()-7200000),endsAt:new Date(Date.now()-3600000)}});
    const replacementPath=masterPath+"/"+weekly.id+"/replace", masterRule=(await success(await call(masterPath,admin))).rules[0];
    const laterDate=new Date(Date.now()+11*86400000).toISOString().slice(0,10);
    const overlap=await success(await call(create,admin,"POST",{assignmentId:aA2.id,startsAt:laterDate+"T11:00:00+01:00",endsAt:laterDate+"T12:00:00+01:00",venue:"Fixture elsewhere"}));
    const replacement={...rule,firstDate:laterDate,startTime:"11:00",endTime:"12:00",version:masterRule.version};
    assert.equal((await call(replacementPath,hodA,"POST",replacement)).status,403);
    assert.equal((await call(replacementPath,admin,"POST",replacement)).status,409);
    assert.equal(await prisma.timetableMeeting.count({where:{weeklyEntryId:weekly.id,cancelledAt:null}}),3);
    const changed=await success(await call(replacementPath,admin,"POST",{...replacement,startTime:"12:00",endTime:"13:00"}));
    assert.equal(changed.cancelled,2);assert.equal(changed.meetings,2);
    assert.equal((await prisma.timetableMeeting.findUnique({where:{id:originalMeetings[0].id}})).cancelledAt,null);
    assert.equal(await prisma.timetableMeeting.count({where:{weeklyEntryId:weekly.id,cancelledAt:{not:null}}}),2);
    assert.equal((await call(replacementPath,admin,"POST",replacement)).status,409);
    const revised=(await success(await call(masterPath,outsider))).rules;
    assert.equal(revised.find(r=>r.id===weekly.id).status,"REPLACED");assert.equal(revised.find(r=>r.id===changed.id).startTime,"12:00");
    await success(await call("/teaching/courses/"+cA.id+"/assignments/"+aA.id, hodA, "DELETE"));
    const after = await success(await call(workspace, student));
    assert.equal(after.meetings.find((m) => m.id===a.id).status, "CANCELLED");
    assert.equal((await success(await call(workspace, lectA))).meetings.some((m) => m.id === a.id), false);
    assert.ok(await prisma.auditLog.count({ where:{ targetId:a.id, action:"timetable.cancelled_assignment_ended" } }));
    await prisma.departmentStaffMembership.create({ data: { departmentId: deptA.id, staffId: lectA.id, position: "Lecturer", assignedBy: admin.id } });
    await success(await call("/teaching/courses/"+cA.id+"/assignments", hodA, "POST", { staffId:lectA.id }));
    assert.equal((await success(await call(workspace, student))).meetings.find((m) => m.id===a.id).status, "CANCELLED");
    // Same department and programme can teach parallel 100/200-level cohorts at
    // the same weekday/time when the lecturers and classrooms are different.
    upperLevel=await prisma.academicLevel.create({data:{code:marker+"-200",name:"200 Level"}});
    const upperCourse=await makeCourse(progA,"AA201",admin,upperLevel);
    const upper=await assign(upperCourse,lectB), upperSameLecturer=await assign(upperCourse,lectA);
    const parallelDate=new Date(Date.now()+25*86400000).toISOString().slice(0,10);
    const parallelRule={assignmentId:aA.id,departmentId:deptA.id,levelId:level.id,weekday:new Date(parallelDate+"T00:00:00Z").getUTCDay()||7,startTime:"08:00",endTime:"09:00",firstDate:parallelDate,lastDate:parallelDate,venue:"Room 100"};
    assert.equal((await call(weeklyPath,admin,"POST",{...parallelRule,departmentId:deptB.id})).status,422);
    assert.equal((await call(weeklyPath,admin,"POST",{...parallelRule,levelId:upperLevel.id})).status,422);
    const lowerDraft=await success(await call(weeklyPath,admin,"POST",parallelRule));
    assert.equal(lowerDraft.course.departmentId,deptA.id);assert.equal(lowerDraft.course.levelId,level.id);
    for(const invalid of [
      {...parallelRule,assignmentId:aA2.id,venue:"Room 201"}, // same cohort, distinct lecturer and venue
      {...parallelRule,assignmentId:upperSameLecturer.id,levelId:upperLevel.id,venue:"Room 201"}, // different cohort, same lecturer
      {...parallelRule,assignmentId:upper.id,levelId:upperLevel.id,venue:" Room １００ "} // different cohort and lecturer, same venue
    ]) {
      const candidate=await success(await call(weeklyPath,admin,"POST",invalid));
      assert.equal((await call("/timetable/weekly/publish",admin,"POST",refs([lowerDraft,candidate]))).status,409);
      assert.equal(await prisma.timetableMeeting.count({where:{weeklyEntryId:lowerDraft.id}}),0);
      await success(await call(weeklyPath+"/"+candidate.id,admin,"DELETE",{version:candidate.version}));
    }
    const upperDraft=await success(await call(weeklyPath,admin,"POST",{...parallelRule,assignmentId:upper.id,levelId:upperLevel.id,venue:"Room 201"}));
    assert.equal((await success(await call("/timetable/weekly/publish",admin,"POST",refs([lowerDraft,upperDraft])))).meetings,2);
    const publishedPair=await prisma.timetableMeeting.findMany({where:{weeklyEntryId:{in:[lowerDraft.id,upperDraft.id]}}});
    assert.equal(publishedPair.length,2);assert.equal(+publishedPair[0].startsAt,+publishedPair[1].startsAt);assert.equal(+publishedPair[0].endsAt,+publishedPair[1].endsAt);
    const upperMaster=await success(await call(masterPath+"?levelId="+upperLevel.id+"&departmentId="+deptA.id,outsider));
    assert.deepEqual(upperMaster.rules.map(r=>r.id),[upperDraft.id]);
    assert.ok(upperMaster.options.levels.some(l=>l.id===level.id)); // still available to switch filters
    const emptyScope=await success(await call(masterPath+"?levelId="+upperLevel.id+"&departmentId="+deptB.id,outsider));
    assert.equal(emptyScope.rules.length,0);assert.ok(emptyScope.options.departments.some(d=>d.id===deptB.id));
    const upperPdf=await call(masterPath+".pdf?levelId="+upperLevel.id+"&departmentId="+deptA.id,outsider);assert.equal(upperPdf.status,200);
    const upperScope="?from="+encodeURIComponent(parallelDate+"T00:00:00+01:00")+"&to="+encodeURIComponent(parallelDate+"T23:59:00+01:00")+"&levelId="+upperLevel.id;
    assert.equal((await success(await call("/timetable/workspace"+upperScope,outsider))).meetings.length,1);
    assert.equal((await success(await call("/timetable/workspace"+upperScope,student))).meetings.length,0);

  } finally {
    await prisma.timetableFeedback.deleteMany({where:{staffId:{in:users}}});
    await prisma.timetableMeeting.deleteMany({ where: { assignment:{ courseId:{ in:courseIds } } } });
    await prisma.weeklyTimetableEntry.deleteMany({ where: { assignment: { courseId: { in: courseIds } } } });
    await prisma.teachingAssignment.deleteMany({ where:{ courseId:{ in:courseIds } } });
    await prisma.courseRegistrationItem.deleteMany({ where: { courseId:{ in:courseIds } } });
    await prisma.academicCourse.deleteMany({ where:{ id:{ in:courseIds } } });
    await prisma.courseRegistration.deleteMany({ where:{ enrolmentId:{ in:enrolments } } });
    await prisma.studentEnrolment.deleteMany({ where:{ id:{ in:enrolments } } });
    await prisma.studentProfile.deleteMany({ where:{ id:{ in:profiles } } });
    await prisma.application.deleteMany({ where:{ id:{ in:apps } } });
    await prisma.departmentStaffMembership.deleteMany({ where: { departmentId: { in: departments } } });
    await prisma.academicAppointment.deleteMany({ where:{ departmentId:{ in:departments } } });
    await prisma.academicProgramme.deleteMany({ where:{ id:{ in:programmes } } });
    await prisma.academicDepartment.deleteMany({ where:{ id:{ in:departments } } });
    if(session) await prisma.academicSession.delete({ where:{ id:session.id } });
    if(upperLevel) await prisma.academicLevel.delete({where:{id:upperLevel.id}});
    if(level) await prisma.academicLevel.delete({ where:{ id:level.id } });
    await prisma.auditLog.deleteMany({ where:{ actorId:{ in:users } } });
    await prisma.user.deleteMany({ where:{ id:{ in:users } } });
    await new Promise((resolve)=>server.close(resolve)); await prisma.$disconnect();
  }
});
