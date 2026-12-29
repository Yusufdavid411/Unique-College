import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("admin-only explicit graduation clearance is session scoped, preserves proposals, historic records and student access", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 180000 }, async () => {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  assert.match(url.pathname, /test/i);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname), "Use local disposable fixtures");
  const tag = crypto.randomUUID(), users = [], profiles = [], applications = [], enrolments = [];
  const departments = [], programmes = [], sessions = [], levels = [];
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, user, method = "GET", data) => fetch(base + path, {
    method, headers: { ...(user ? { Authorization: "Bearer " + jwt.sign({ sub:user.id, version:user.sessionVersion }, env.jwtSecret) } : {}), "Content-Type": "application/json" },
    ...(data ? { body: JSON.stringify(data) } : {})
  });
  const success = async response => { const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body.data; };
  async function person(role, name) {
    const user = await prisma.user.create({ data: { role, name: tag + name, email:`${tag}-${name}@example.invalid`, passwordHash:"unused-fixture" } });
    users.push(user.id); return user;
  }
  async function dept(name) {
    const department = await prisma.academicDepartment.create({ data:{code:tag+name, name:tag+name} });
    departments.push(department.id);
    const programme = await prisma.academicProgramme.create({ data:{code:tag+name,name:tag+name,departmentId:department.id} });
    programmes.push(programme.id); return programme;
  }
  async function session(name, start, end) {
    const item = await prisma.academicSession.create({ data:{name:tag+name,startsAt:new Date(start),endsAt:new Date(end)} }); sessions.push(item.id); return item;
  }
  async function level(name) {
    const item = await prisma.academicLevel.create({data:{code:tag+name,name:tag+name}}); levels.push(item.id); return item;
  }
  async function student(name, programme, academicSession, academicLevel, admin, status="CONFIRMED") {
    const user = await person("STUDENT",name);
    const application = await prisma.application.create({data:{applicantId:user.id,fullName:user.name,email:user.email,phoneNumber:"08000000000",status:"ADMITTED",studentNumber:tag+name}});
    applications.push(application.id);
    const profile = await prisma.studentProfile.create({data:{userId:user.id,applicationId:application.id}}); profiles.push(profile.id);
    const enrolment = await prisma.studentEnrolment.create({data:{studentId:profile.id,programmeId:programme.id,sessionId:academicSession.id,levelId:academicLevel.id,status,assignedBy:admin.id,confirmedAt:status==="CONFIRMED"?new Date():null}});
    enrolments.push(enrolment.id); return {user,profile,enrolment,programme,academicSession,academicLevel};
  }
  async function historical(item,status,completionDate,actor) {
    return prisma.academicCompletionRecord.create({data:{studentId:item.profile.id,programmeId:item.programme.id,status,qualification:"Fixture qualification",completionDate:new Date(completionDate),reviewBasis:"Original institutional review",createdBy:actor.id,...(status==="APPROVED"?{reviewedBy:actor.id,reviewedAt:new Date(),reviewNote:"Historical approval"}:{})}});
  }
  const bodyFor = item => ({
    enrolmentId: item.enrolment.id, studentId: item.profile.id, programmeId: item.programme.id, sessionId: item.academicSession.id,
    departmentId: item.programme.departmentId, levelId: item.academicLevel.id, enrolmentVersion:item.enrolment.updatedAt.toISOString(),
    recordVersion:null, qualification:"Fixture award", completionDate:"2025-11-15", reviewBasis:"School approval reference",reviewNote:"Reviewed by administration",confirmed:true
  });
  try {
    const admin=await person("ADMIN","admin"), hod=await person("STAFF","hod");
    const programme=await dept("programme"), otherProgramme=await dept("otherProgramme");
    const firstSession=await session("year1","2025-01-01","2025-12-31"), secondSession=await session("year2","2026-01-01","2026-12-31");
    const firstLevel=await level("level1"), secondLevel=await level("level2");
    const direct=await student("direct",programme,firstSession,firstLevel,admin);
    const pending=await student("pending",programme,firstSession,firstLevel,admin);
    const returned=await student("returned",programme,firstSession,firstLevel,admin);
    const dated=await student("dated",programme,firstSession,firstLevel,admin);
    const undated=await student("undated",programme,firstSession,firstLevel,admin);
    const unrelated=await student("unrelated",otherProgramme,firstSession,firstLevel,admin);
    const differentLevel=await student("differentLevel",programme,firstSession,secondLevel,admin);
    const unconfirmed=await student("unconfirmed",programme,firstSession,firstLevel,admin,"ASSIGNED");
    const differentSession=await student("differentSession",programme,secondSession,firstLevel,admin);
    const proposal=await historical(pending,"PENDING","2025-11-16",hod);
    const returnedRecord=await historical(returned,"RETURNED","2025-11-17",hod);
    const oldDated=await historical(dated,"APPROVED","2025-11-18",admin);
    const oldUnlinked=await historical(undated,"APPROVED","2024-11-18",admin);
    const filter = `/graduation-clearance?sessionId=${firstSession.id}&departmentId=${programme.departmentId}&levelId=${firstLevel.id}`;
    assert.equal((await call(filter,null)).status,401);
    assert.equal((await call(filter,hod)).status,403);
    assert.equal((await call(filter,direct.user)).status,403);
    assert.equal((await call("/graduation-clearance",hod,"POST",bodyFor(direct))).status,403);
    const candidates=await success(await call(filter,admin));
    assert.deepEqual(new Set(candidates.rows.map(row=>row.id)), new Set([direct.enrolment.id,pending.enrolment.id,returned.enrolment.id]));
    assert.equal(candidates.total,3);
    assert.equal(Object.hasOwn(candidates.rows[0].student,"email"),false);
    assert.equal((await success(await call(filter+"&search="+encodeURIComponent("direct"),admin))).total,1);
    assert.deepEqual((await success(await call(filter+"&view=cleared",admin))).rows.map(row=>row.id),[oldDated.id]);
    assert.equal((await success(await call(filter+"&view=cleared",admin))).rows[0].legacyDateMatch,true);
    assert.deepEqual((await success(await call(filter+"&view=legacy",admin))).rows.map(row=>row.id),[oldUnlinked.id]);
    const payload=bodyFor(direct);
    for(const bad of [
      { confirmed:false }, { studentId:unrelated.profile.id }, { sessionId:secondSession.id }, { departmentId:otherProgramme.departmentId },
      { levelId:secondLevel.id }, { programmeId:otherProgramme.id }, { enrolmentId:unconfirmed.enrolment.id }, { completionDate:"2099-01-01" }, { completionDate:"2024-01-01" }
    ]) assert.equal((await call("/graduation-clearance",admin,"POST",{...payload,...bad})).status,422);
    assert.equal((await call("/graduation-clearance",admin,"POST",{...payload,enrolmentVersion:"2020-01-01T00:00:00.000Z"})).status,409);
    const result=await success(await call("/graduation-clearance",admin,"POST",payload));
    assert.equal(result.status,"APPROVED"); assert.equal(result.completionSessionId,firstSession.id);
    const saved=await prisma.academicCompletionRecord.findUnique({where:{id:result.id}});
    assert.equal(saved.completionLevelId,firstLevel.id);
    assert.equal(saved.completionDepartmentId,programme.departmentId);
    assert.equal(saved.createdBy,admin.id); assert.equal(saved.reviewedBy,admin.id);
    assert.equal((await call("/graduation-clearance",admin,"POST",payload)).status,409);
    assert.equal((await call("/graduation-clearance",admin,"POST",{...payload,recordVersion:saved.updatedAt.toISOString()})).status,409);
    const pendingPayload={...bodyFor(pending),qualification:proposal.qualification,completionDate:proposal.completionDate.toISOString().slice(0,10),reviewBasis:proposal.reviewBasis,recordVersion:proposal.updatedAt.toISOString()};
    assert.equal((await call("/graduation-clearance",admin,"POST",{...pendingPayload,qualification:"Changed proposal"})).status,422);
    assert.equal((await call("/graduation-clearance",admin,"POST",{...pendingPayload,recordVersion:"2020-01-01T00:00:00.000Z"})).status,409);
    const pendingResult=await success(await call("/graduation-clearance",admin,"POST",pendingPayload));
    assert.equal(pendingResult.id,proposal.id);
    const reviewed=await prisma.academicCompletionRecord.findUnique({where:{id:proposal.id}});
    assert.equal(reviewed.createdBy,hod.id);assert.equal(reviewed.qualification,proposal.qualification);assert.equal(reviewed.reviewBasis,proposal.reviewBasis);
    assert.equal((await call("/graduation-clearance",admin,"POST",{...bodyFor(returned),recordVersion:returnedRecord.updatedAt.toISOString()})).status,409);
    const cleared=await success(await call(filter+"&view=cleared",admin));
    assert.deepEqual(new Set(cleared.rows.map(row=>row.id)),new Set([result.id,proposal.id,oldDated.id]));
    assert.equal((await success(await call(filter+"&view=candidates",admin))).total,1);
    assert.equal((await success(await call(filter.replace(firstSession.id,secondSession.id)+"&view=cleared",admin))).total,0);
    assert.equal((await success(await call(filter.replace(firstLevel.id,secondLevel.id)+"&view=cleared",admin))).total,0);
    assert.equal((await success(await call(filter.replace(programme.departmentId,otherProgramme.departmentId)+"&view=cleared",admin))).total,0);
    assert.equal((await prisma.academicCompletionRecord.findUnique({where:{id:oldDated.id}})).completionSessionId,null);
    assert.equal((await prisma.academicCompletionRecord.findUnique({where:{id:oldUnlinked.id}})).completionSessionId,null);
    assert.equal((await prisma.user.findUnique({where:{id:direct.user.id}})).isActive,true);
    assert.equal((await prisma.studentEnrolment.findUnique({where:{id:direct.enrolment.id}})).status,"CONFIRMED");
    const studentRecords=await success(await call("/academic-records/student/records?enrolmentId="+direct.enrolment.id,direct.user));
    assert.equal(studentRecords.completion.qualification,"Fixture award");
    assert.equal((await call("/academic-records/student/records?enrolmentId="+direct.enrolment.id,differentSession.user)).status,403);
    assert.equal(await prisma.auditLog.count({where:{actorId:admin.id,action:"completion.cleared",targetId:result.id}}),1);
  } finally {
    server.close();
    await prisma.auditLog.deleteMany({where:{actorId:{in:users}}});
    await prisma.academicCompletionRecord.deleteMany({where:{studentId:{in:profiles}}});
    await prisma.studentEnrolment.deleteMany({where:{id:{in:enrolments}}});
    await prisma.studentProfile.deleteMany({where:{id:{in:profiles}}});
    await prisma.application.deleteMany({where:{id:{in:applications}}});
    await prisma.academicProgramme.deleteMany({where:{id:{in:programmes}}});
    await prisma.academicDepartment.deleteMany({where:{id:{in:departments}}});
    await prisma.academicLevel.deleteMany({where:{id:{in:levels}}});
    await prisma.academicSession.deleteMany({where:{id:{in:sessions}}});
    await prisma.user.deleteMany({where:{id:{in:users}}});
    await prisma.$disconnect();
  }
});
