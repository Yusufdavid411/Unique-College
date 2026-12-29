import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ok } from "../utils/apiResponse.js";
import { auditedMutation } from "../services/audit.js";
import { fail, uuid, checkVersion } from "../services/academicFlow.js";
import { activeMemberDepartmentIds } from "../services/departmentStaff.js";
import { canManageTeaching } from "../services/teachingAttendance.js";
import { timetableCourseInclude, activeCourseWhere, venueDetails, meetingInterval, readInterval, conflictWhere, assignmentAvailable, studentTimetableCourseIds, managedTimetableDepartments, weeklyOccurrences, recurringConflict } from "../services/timetable.js";

import {checkWeeklyPeriod} from "../services/currentAcademicSession.js";
import { timetablePdf, masterTimetablePdf } from "../services/timetablePdf.js";

const router = Router();
router.use(requireAuth, (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
const txOptions = { isolationLevel: "Serializable", maxWait: 10000, timeout: 25000 };
const roles = requireRole("ADMIN", "STAFF", "STUDENT"), managerRoles = requireRole("ADMIN", "STAFF");
const dateTime = z.string().datetime({ offset: true });
const interval = z.object({ from: dateTime, to: dateTime, departmentId: uuid.optional(), levelId: uuid.optional(), courseId: uuid.optional(), sessionId: uuid.optional() }).strict();
const meetingData = z.object({ assignmentId: uuid, startsAt: dateTime, endsAt: dateTime, venue: z.string().min(1).max(120) }).strict();
const updateData = meetingData.extend({ version: dateTime }).strict();
const cancellation = z.object({ reason: z.string().trim().min(3).max(250), version: dateTime }).strict();
const assignmentInclude = { staff: { select: { id: true, name: true, role: true, isActive: true } }, course: { include: timetableCourseInclude } };
const meetingInclude = { assignment: { include: assignmentInclude } };

function publicCourse(course) {
  return { id: course.id, code: course.code, title: course.title, programme: course.programme.name, session: course.session.name, sessionId: course.sessionId, sessionStartsAt: course.session.startsAt, sessionEndsAt: course.session.endsAt, semesterCount: course.session.semesterCount, level: course.level.name, levelId: course.levelId, semester: course.semester, department: course.department.name, departmentId: course.departmentId };
}
function meetingView(meeting, canManage) {
  const a = meeting.assignment;
  return {
    id: meeting.id, weekly: Boolean(meeting.weeklyEntryId), startsAt: meeting.startsAt, endsAt: meeting.endsAt, venue: meeting.venue, course: publicCourse(a.course),
    lecturer: a.staff.name, status: meeting.cancelledAt ? "CANCELLED" : assignmentAvailable(a) ? "SCHEDULED" : "UNAVAILABLE",
    ...(canManage ? { assignmentId: meeting.assignmentId, version: meeting.updatedAt, canManage: true, cancellationReason: meeting.cancelReason } : {})
  };
}
async function writableAssignment(db, user, id) {
  const row = await db.teachingAssignment.findUnique({ where: { id }, include: assignmentInclude });
  if (!row || !await canManageTeaching(db, user, row.course)) throw fail("Teaching assignment not found or outside your department.", 404);
  if (!assignmentAvailable(row)) throw fail("Choose an active teaching assignment for a published, active course.", 422);
  return row;
}
async function writeMeetingData(db, user, input, current) {
  const assignment = await writableAssignment(db, user, input.assignmentId);
  if (current && current.assignment.courseId !== assignment.courseId) throw fail("Choose another lecturer for the same course, or create a new meeting.", 422);
  const { startsAt, endsAt } = meetingInterval(assignment.course, input.startsAt, input.endsAt);
  const { venue, venueKey } = venueDetails(input.venue);
  // Serializable transaction ensures a concurrent conflicting insert is rejected too.
  if (await db.timetableMeeting.findFirst({ where: conflictWhere(assignment, startsAt, endsAt, venueKey, current?.id), select: { id: true } }))
    throw fail("This time overlaps another class for the course, programme cohort, lecturer or venue. Choose another time or venue.");
  return { assignmentId: assignment.id, startsAt, endsAt, venue, venueKey, updatedBy: user.id };
}
async function editableMeeting(db, user, id, version) {
  const row = await db.timetableMeeting.findUnique({ where: { id }, include: meetingInclude });
  if (!row || !await canManageTeaching(db, user, row.assignment.course)) throw fail("Meeting not found or outside your department.", 404);
  if (row.weeklyEntryId && user.role !== "ADMIN") throw fail("Only the administrator can change a published weekly class.", 403);
  checkVersion(row, version);
  if (row.cancelledAt || row.startsAt <= new Date()) throw fail("Past or cancelled meetings cannot be changed.");
  return row;
}

async function readWorkspace(req) {
  const { from, to, departmentId, levelId, courseId, sessionId } = interval.parse(req.query);
  const range = readInterval(from, to);
  const user = req.user, admin = user.role === "ADMIN";
  const departments = await managedTimetableDepartments(prisma, user);
  const manager = admin || departments.length > 0;
  const memberDepartments = await activeMemberDepartmentIds(prisma, user);
  const readableDepartments = [...new Set([...departments, ...memberDepartments])];
  const scope = admin ? {} : user.role === "STUDENT"
    ? { assignment: { courseId: { in: await studentTimetableCourseIds(prisma, user.id) } } }
    : { OR: [{ weeklyEntryId: { not: null } }, { assignment: { course: { departmentId: { in: readableDepartments } } } }, { assignment: { staffId: user.id, isActive: true } }] };
  const records = await prisma.timetableMeeting.findMany({
    where: { ...range, ...scope, AND: [{ assignment: { course: { ...(departmentId ? {departmentId}:{}), ...(levelId?{levelId}:{}), ...(courseId?{id:courseId}:{}), ...(sessionId?{sessionId}:{}) } } }] }, include: meetingInclude, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 1501
  });
  const options = !manager ? [] : await prisma.teachingAssignment.findMany({
    where: { isActive: true, staff: { role: "STAFF", isActive: true }, course: { ...activeCourseWhere, ...(admin ? {} : { departmentId: { in: departments } }) } },
    include: assignmentInclude, orderBy: [{ course: { code: "asc" } }, { staff: { name: "asc" } }], take: 2001
  });
  return {
    meetings: records.slice(0, 1500).map((r) => meetingView(r, admin || (!r.weeklyEntryId && departments.includes(r.assignment.course.departmentId)))),
    assignments: options.slice(0, 2000).map((a) => ({ id: a.id, lecturer: a.staff.name, course: publicCourse(a.course) })),
    canManage: manager, truncated: records.length > 1500, assignmentsTruncated: options.length > 2000,
    drafts: admin ? (await prisma.weeklyTimetableEntry.findMany({ where: { publishedAt: null }, include: { assignment: { include: assignmentInclude } }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }], take: 100 })).map(draftView) : []
  };
}
router.get("/workspace", roles, asyncHandler(async (req, res) => ok(res, await readWorkspace(req))));
router.get("/pdf", roles, asyncHandler(async (req, res) => {
  const workspace = await readWorkspace(req);
  if (workspace.truncated) throw fail("Choose a shorter date range to export the whole timetable.", 422);
  res.type("application/pdf").attachment("weekly-timetable.pdf").send(Buffer.from(await timetablePdf(workspace.meetings, req.query.from, req.query.to)));
}));

const weeklyInput = z.object({ assignmentId: uuid, departmentId: uuid.optional(), levelId: uuid.optional(), weekday: z.number().int().min(1).max(7), startTime: z.string(), endTime: z.string(), firstDate: z.string(), lastDate: z.string(), venue: z.string().min(1).max(120) }).strict();
const adminOnly = requireRole("ADMIN");
const masterFilter = z.object({ sessionId:uuid.optional(), departmentId:uuid.optional(),levelId:uuid.optional(),courseId:uuid.optional(),semester:z.coerce.number().int().min(1).max(2).optional() }).strict();
async function readMaster(req, includeOptions=false) {
  const filters=masterFilter.parse(req.query), now=new Date();
  const where={publishedAt:{not:null},assignment:{course:{...(filters.sessionId?{sessionId:filters.sessionId}:{}),...(filters.departmentId?{departmentId:filters.departmentId}:{}),...(filters.levelId?{levelId:filters.levelId}:{}),...(filters.courseId?{id:filters.courseId}:{}),...(filters.semester?{semester:filters.semester}:{})}}};
  const rules=await prisma.weeklyTimetableEntry.findMany({where,include:{assignment:{include:assignmentInclude},meetings:{where:{startsAt:{gte:now}},select:{id:true,startsAt:true,endsAt:true,cancelledAt:true,cancelReason:true,venueKey:true,assignmentId:true},orderBy:{startsAt:"asc"}}},orderBy:[{weekday:"asc"},{startTime:"asc"},{id:"asc"}],take:1501});
  const items=rules.slice(0,1500).map(row=>{
    const open=row.meetings.filter(m=>!m.cancelledAt);
    const exceptions=row.meetings.filter(m=>m.cancelledAt || m.venueKey!==row.venueKey || m.assignmentId!==row.assignmentId || ((new Date(+m.startsAt+3600000).getUTCDay()||7)!==row.weekday) || new Date(+m.startsAt+3600000).toISOString().slice(11,16)!==row.startTime || new Date(+m.endsAt+3600000).toISOString().slice(11,16)!==row.endTime).length;
    return {...draftView(row),publishedAt:row.publishedAt,nextMeetingId:open[0]?.id||null,nextMeetingAt:open[0]?.startsAt||null,exceptions,remaining:open.length,status:row.meetings.length && !open.length && row.meetings.some(m=>m.cancelReason==="Weekly schedule replaced.")?"REPLACED":!assignmentAvailable(row.assignment)?"UNAVAILABLE":open.length?"PUBLISHED":"ENDED"};
  });
  const result={rules:items,truncated:rules.length>1500};
  if(includeOptions) {
    // Staff already have access to the published school-wide schedule. These
    // names and IDs are academic catalogue metadata, not student/staff records.
    const label={id:true,name:true,isActive:true};
    const [sessions,departments,levels]=await Promise.all([
      prisma.academicSession.findMany({select:{...label,semesterCount:true},orderBy:{startsAt:"desc"},take:1000}),
      prisma.academicDepartment.findMany({select:label,orderBy:{name:"asc"},take:1000}),
      prisma.academicLevel.findMany({select:label,orderBy:{name:"asc"},take:1000})
    ]);
    result.options={sessions,departments,levels};
  }
  return result;
}
router.get("/weekly/master",managerRoles,asyncHandler(async(req,res)=>ok(res,await readMaster(req,true))));
router.get("/weekly/master.pdf",managerRoles,asyncHandler(async(req,res)=>{
  const master=await readMaster(req);
  if(master.truncated) throw fail("Select one session or department to export the complete weekly timetable.",422);
  res.type("application/pdf").attachment("school-weekly-timetable.pdf").send(Buffer.from(await masterTimetablePdf(master.rules)));
}));
const feedbackInclude={staff:{select:{name:true}},session:{select:{id:true,name:true}},meeting:{include:meetingInclude}};
const feedbackView = f=>({id:f.id,staff:f.staff.name,session:f.session.name,createdAt:f.createdAt,resolvedAt:f.resolvedAt,message:f.message,
  meeting:f.meeting?meetingView(f.meeting,false):null});
router.get("/feedback",managerRoles,asyncHandler(async(req,res)=>{
  const admin=req.user.role==="ADMIN";
  const records=await prisma.timetableFeedback.findMany({where:admin?{}:{staffId:req.user.id},include:feedbackInclude,orderBy:[{resolvedAt:{sort:"asc",nulls:"first"}},{createdAt:"desc"}],take:201});
  const published = await prisma.weeklyTimetableEntry.findMany({where:{publishedAt:{not:null}},select:{assignment:{select:{course:{select:{session:{select:{id:true,name:true}}}}}}},take:10001});
  const sessions=[...new Map(published.map(row=>{const s=row.assignment.course.session;return [s.id,s];})).values()];
  ok(res,{feedback:records.slice(0,200).map(feedbackView),sessions,truncated:records.length>200});
}));
router.post("/feedback",requireRole("STAFF"),asyncHandler(async(req,res)=>{
  const input=z.object({sessionId:uuid,meetingId:uuid.optional(),message:z.string().trim().min(5).max(1000)}).strict().parse(req.body);
  const created=await auditedMutation(prisma,{actorId:req.user.id,action:"timetable.feedback_submitted",targetType:"timetable_feedback"},async db=>{
    if(!await db.weeklyTimetableEntry.findFirst({where:{publishedAt:{not:null},assignment:{course:{sessionId:input.sessionId}}},select:{id:true}})) throw fail("Choose a session with a published timetable.",422);
    if(input.meetingId && !await db.timetableMeeting.findFirst({where:{id:input.meetingId,weeklyEntryId:{not:null},assignment:{course:{sessionId:input.sessionId}}},select:{id:true}})) throw fail("Choose a published slot in this session.",422);
    return db.timetableFeedback.create({data:{...input,staffId:req.user.id},include:feedbackInclude});
  },txOptions);
  ok(res,feedbackView(created),"Suggestion sent privately to the administrator.");
}));
router.post("/feedback/:id/resolve",adminOnly,asyncHandler(async(req,res)=>{
  const id=uuid.parse(req.params.id);
  const updated=await auditedMutation(prisma,{actorId:req.user.id,action:"timetable.feedback_resolved",targetType:"timetable_feedback",targetId:id},async db=>{
    const f=await db.timetableFeedback.findUnique({where:{id}});
    if(!f || f.resolvedAt) throw fail("Feedback not found or already resolved.",404);
    return db.timetableFeedback.update({where:{id},data:{resolvedAt:new Date(),resolvedBy:req.user.id},include:feedbackInclude});
  },txOptions);
  ok(res,feedbackView(updated),"Feedback marked resolved.");
}));
function draftView(row) {
  return { id: row.id, assignmentId: row.assignmentId, weekday: row.weekday, startTime: row.startTime, endTime: row.endTime, firstDate: row.firstDate, lastDate: row.lastDate, venue: row.venue,
    course: publicCourse(row.assignment.course), lecturer: row.assignment.staff.name, version: row.updatedAt };
}
function verifyWeeklyScope(assignment, input) {
  if ((input.departmentId && assignment.course.departmentId !== input.departmentId) ||
      (input.levelId && assignment.course.levelId !== input.levelId))
    throw fail("The course and lecturer assignment does not belong to the selected department and level.", 422);
  const {departmentId,levelId,...rule}=input;
  return rule;
}
async function draftData(db, user, input) {
  const assignment = await writableAssignment(db, user, input.assignmentId);
  await checkWeeklyPeriod(db,assignment.course,input);
  const rule=verifyWeeklyScope(assignment,input);
  weeklyOccurrences(assignment.course, rule);
  return { ...rule, ...venueDetails(rule.venue) };
}
async function editableDraft(db, id, version) {
  const row = await db.weeklyTimetableEntry.findUnique({ where: { id } });
  if (!row || row.publishedAt) throw fail("Draft not found or already published.", 404);
  checkVersion(row, version);
  return row;
}
router.post("/weekly/drafts", adminOnly, asyncHandler(async (req, res) => {
  const input = weeklyInput.parse(req.body);
  const row = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.weekly_drafted", targetType: "weekly_timetable_entry" }, async (db) => {
    if (await db.weeklyTimetableEntry.count({ where: { publishedAt: null } }) >= 100) throw fail("Publish or remove existing drafts before adding more.", 422);
    return db.weeklyTimetableEntry.create({ data: { ...await draftData(db, req.user, input), createdBy: req.user.id }, include: { assignment: { include: assignmentInclude } } });
  }, txOptions);
  ok(res, draftView(row), "Weekly class saved as draft.");
}));
// Replacing a published rule creates a new published rule and cancels only future
// un-cancelled dated instances. Transaction rollback leaves the old rule intact on conflict.
router.post("/weekly/master/:id/replace",adminOnly,asyncHandler(async(req,res)=>{
  const id=uuid.parse(req.params.id), {version,...input}=weeklyInput.extend({version:dateTime}).parse(req.body);
  const result=await prisma.$transaction(async db=>{
    const old=await db.weeklyTimetableEntry.findUnique({where:{id},include:{assignment:{include:assignmentInclude}}});
    if(!old||!old.publishedAt)throw fail("Published rule not found.",404);
    checkVersion(old,version);
    const now=new Date();
    const originalFuture=await db.timetableMeeting.findMany({where:{weeklyEntryId:id,startsAt:{gt:now},cancelledAt:null},select:{id:true,startsAt:true,endsAt:true},orderBy:{startsAt:"asc"}});
    if(!originalFuture.length)throw fail("No future classes remain to replace.",422);
    const replacement=await writableAssignment(db,req.user,input.assignmentId);
    if(replacement.courseId!==old.assignment.courseId)throw fail("Choose another assignment for the same course, or draft a separate course.",422);
    // Explicit replacement period cannot quietly extend an existing teaching period.
    if(input.lastDate!==old.lastDate)throw fail("Keep the original teaching period end for replacement; draft an additional period separately.",422);
    await checkWeeklyPeriod(db,replacement.course,input);
    const rule=verifyWeeklyScope(replacement,input);
    const generated=weeklyOccurrences(replacement.course,rule,now);
    const venue=venueDetails(input.venue);
    await db.timetableMeeting.updateMany({where:{id:{in:originalFuture.map(m=>m.id)}},data:{cancelledAt:now,cancelledBy:req.user.id,cancelReason:"Weekly schedule replaced.",updatedBy:req.user.id}});
    const earliest=generated[0].startsAt,latest=generated.at(-1).endsAt;
    const existing=await db.timetableMeeting.findMany({where:{cancelledAt:null,startsAt:{lt:latest},endsAt:{gt:earliest}},include:meetingInclude,take:20001});
    if(existing.length>20000)throw fail("Too many existing classes in the replacement period.",422);
    const occurrences=generated.map(interval=>({...interval,assignment:replacement,...venue}));
    if(occurrences.some(o=>existing.some(e=>recurringConflict(o,e))))throw fail("Replacement would overlap an existing class. Nothing was changed.");
    const row=await db.weeklyTimetableEntry.create({data:{...rule,...venue,createdBy:req.user.id,publishedAt:now,publishedBy:req.user.id}});
    await db.timetableMeeting.createMany({data:generated.map(interval=>({...interval,...venue,assignmentId:replacement.id,weeklyEntryId:row.id,createdBy:req.user.id,updatedBy:req.user.id}))});
    // Version invalidation makes duplicate/stale replacements fail even if future rows remain.
    await db.weeklyTimetableEntry.update({where:{id},data:{updatedAt:now}});
    await db.auditLog.createMany({data:[{actorId:req.user.id,action:"timetable.weekly_replaced",targetType:"weekly_timetable_entry",targetId:id},{actorId:req.user.id,action:"timetable.weekly_published",targetType:"weekly_timetable_entry",targetId:row.id},...originalFuture.map(m=>({actorId:req.user.id,action:"timetable.cancelled_weekly_replaced",targetType:"timetable_meeting",targetId:m.id}))]});
    return {id:row.id,meetings:generated.length,cancelled:originalFuture.length};
  },txOptions);
  ok(res,result,"Future weekly classes replaced. Past classes retained.");
}));
router.put("/weekly/drafts/:id", adminOnly, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), { version, ...input } = weeklyInput.extend({ version: dateTime }).parse(req.body);
  const row = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.weekly_draft_edited", targetType: "weekly_timetable_entry", targetId: id }, async (db) => {
    await editableDraft(db, id, version);
    return db.weeklyTimetableEntry.update({ where: { id }, data: await draftData(db, req.user, input), include: { assignment: { include: assignmentInclude } } });
  }, txOptions);
  ok(res, draftView(row));
}));
router.delete("/weekly/drafts/:id", adminOnly, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), { version } = z.object({ version: dateTime }).strict().parse(req.body);
  await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.weekly_draft_removed", targetType: "weekly_timetable_entry", targetId: id }, async (db) => {
    await editableDraft(db, id, version);
    return db.weeklyTimetableEntry.delete({ where: { id } });
  }, txOptions);
  ok(res, {});
}));
router.post("/weekly/publish", adminOnly, asyncHandler(async (req, res) => {
  const selected = z.object({ entries: z.array(z.object({ id: uuid, version: dateTime }).strict()).min(1).max(100) }).strict().parse(req.body).entries;
  if (new Set(selected.map(e => e.id)).size !== selected.length) throw fail("Choose each draft only once.", 422);
  const result = await prisma.$transaction(async db => {
    const drafts = await db.weeklyTimetableEntry.findMany({ where: { id: { in: selected.map(e => e.id) }, publishedAt: null }, include: { assignment: { include: assignmentInclude } } });
    if (drafts.length !== selected.length) throw fail("The drafts changed; refresh before publishing.");
    let occurrences = [];
    for (const row of drafts) {
      checkVersion(row, selected.find(e => e.id === row.id).version);
      if (!assignmentAvailable(row.assignment)) throw fail("A draft teaching assignment is no longer active.", 422);
      await checkWeeklyPeriod(db,row.assignment.course,row);
      occurrences.push(...weeklyOccurrences(row.assignment.course, row).map(interval => ({ ...interval, assignment: row.assignment, assignmentId: row.assignmentId, venue: row.venue, venueKey: row.venueKey, weeklyEntryId: row.id, createdBy: req.user.id, updatedBy: req.user.id })));
    }
    const earliest = new Date(Math.min(...occurrences.map(r => +r.startsAt))), latest = new Date(Math.max(...occurrences.map(r => +r.endsAt)));
    // Serializable predicate read also conflicts with any racing dated-meeting write.
    const existing = await db.timetableMeeting.findMany({ where: { cancelledAt: null, startsAt: { lt: latest }, endsAt: { gt: earliest } }, include: meetingInclude, take: 20001 });
    if (existing.length > 20000) throw fail("Too many existing meetings in the selected range. Publish a shorter range.", 422);
    occurrences.sort((a,b) => +a.startsAt - +b.startsAt);
    for (let i = 0; i < occurrences.length; i++) {
      const occurrence = occurrences[i];
      if (existing.some(other => recurringConflict(occurrence, other))) throw fail("A weekly class clashes with an existing class: " + occurrence.assignment.course.code + " on " + occurrence.startsAt.toISOString().slice(0,10));
      for (let j = i+1; j < occurrences.length && occurrences[j].startsAt < occurrence.endsAt; j++) {
        if (recurringConflict(occurrence, occurrences[j])) throw fail("Two draft classes clash: " + occurrence.assignment.course.code + " and " + occurrences[j].assignment.course.code);
      }
    }
    for (let i = 0; i < occurrences.length; i += 500) await db.timetableMeeting.createMany({ data: occurrences.slice(i,i+500).map(({ assignment, ...row }) => row) });
    await db.weeklyTimetableEntry.updateMany({ where: { id: { in: drafts.map(d => d.id) } }, data: { publishedAt: new Date(), publishedBy: req.user.id } });
    await db.auditLog.createMany({ data: drafts.map(d => ({ actorId: req.user.id, action: "timetable.weekly_published", targetType: "weekly_timetable_entry", targetId: d.id })) });
    return { drafts: drafts.length, meetings: occurrences.length };
  }, txOptions);
  ok(res, result, "Weekly timetable published.");
}));

router.post("/meetings", managerRoles, asyncHandler(async (req, res) => {
  const input = meetingData.parse(req.body);
  const created = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.created", targetType: "timetable_meeting" }, async (db) => {
    const data = await writeMeetingData(db, req.user, input);
    return db.timetableMeeting.create({ data: { ...data, createdBy: req.user.id }, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(created, true), "Class scheduled.");
}));

router.put("/meetings/:id", managerRoles, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), input = updateData.parse(req.body);
  const changed = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.rescheduled", targetType: "timetable_meeting", targetId: id }, async (db) => {
    const current = await editableMeeting(db, req.user, id, input.version);
    const data = await writeMeetingData(db, req.user, input, current);
    return db.timetableMeeting.update({ where: { id }, data, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(changed, true), "Class rescheduled.");
}));

router.post("/meetings/:id/cancel", managerRoles, asyncHandler(async (req, res) => {
  const id = uuid.parse(req.params.id), { reason, version } = cancellation.parse(req.body);
  const changed = await auditedMutation(prisma, { actorId: req.user.id, action: "timetable.cancelled", targetType: "timetable_meeting", targetId: id }, async (db) => {
    await editableMeeting(db, req.user, id, version);
    return db.timetableMeeting.update({ where: { id }, data: { cancelledAt: new Date(), cancelledBy: req.user.id, cancelReason: reason, updatedBy: req.user.id }, include: meetingInclude });
  }, txOptions);
  ok(res, meetingView(changed, true), "Class cancelled.");
}));

export default router;
