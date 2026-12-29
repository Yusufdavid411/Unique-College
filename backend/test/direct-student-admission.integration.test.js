import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("exceptional direct admission is admin-only, auditable, duplicate-safe and produces no applicant/payment evidence", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 180000 }, async () => {
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const db = new URL(process.env.DATABASE_URL);
  assert.match(db.pathname,/test/i); assert.ok(["127.0.0.1","localhost"].includes(db.hostname));
  const tag = crypto.randomUUID(), users = [], applications = [], profiles = [], enrolments = [], departments = [], programmes = [], sessions = [], levels = [], roles = [];
  const server = app.listen(0,"127.0.0.1"); await new Promise(resolve=>server.once("listening",resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const token = user => jwt.sign({sub:user.id,version:user.sessionVersion},env.jwtSecret);
  const call = (route, auth, method="GET", body) => fetch(base+route,{
    method, headers: {...(auth?{Authorization:"Bearer "+auth}:{}),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})
  });
  const success = async response => { const data=await response.json();assert.equal(response.status,200,JSON.stringify(data));return data.data; };
  async function user(role,name){const item=await prisma.user.create({data:{name:tag+name,role,email:`${tag}-${name}@example.invalid`,passwordHash:"fixture-not-a-login"}});users.push(item.id);return item;}
  async function programme(name,active=true){const dept=await prisma.academicDepartment.create({data:{name:tag+name,code:tag+name,isActive:active}});departments.push(dept.id);const item=await prisma.academicProgramme.create({data:{name:tag+name,code:tag+name,departmentId:dept.id}});programmes.push(item.id);return item;}
  async function session(name,active=true){const item=await prisma.academicSession.create({data:{name:tag+name,startsAt:new Date("2026-01-01"),endsAt:new Date("2026-12-31"),isActive:active}});sessions.push(item.id);return item;}
  async function level(name,active=true){const item=await prisma.academicLevel.create({data:{name:tag+name,code:tag+name,isActive:active}});levels.push(item.id);return item;}
  try {
    const admin=await user("ADMIN","administrator"), staff=await user("STAFF","staff"), applicant=await user("APPLICANT","existing");
    const staffRole=await prisma.accessRole.create({data:{name:tag,permissions:["students.read","students.manage","applications.admit","applications.read"]}});roles.push(staffRole.id);
    await prisma.userRoleAssignment.create({data:{userId:staff.id,roleId:staffRole.id}});
    const existing=await prisma.application.create({data:{applicantId:applicant.id,email:applicant.email,fullName:applicant.name,phoneNumber:"08012345678",status:"DRAFT"}});applications.push(existing.id);
    const active=await programme("active"), other=await programme("other"), inactive=await programme("inactive",false);
    const thisSession=await session("activeSession"), inactiveSession=await session("inactiveSession",false);
    const thisLevel=await level("activeLevel"), inactiveLevel=await level("inactiveLevel",false);
    await prisma.academicProgramme.update({where:{id:other.id},data:{isActive:false}});
    const adminToken=token(admin), staffToken=token(staff);
    const input={fullName:"Fixture Direct Student "+tag,email:tag+"new@example.invalid",phoneNumber:"+234 801 111 2222",
      departmentId:active.departmentId,programmeId:active.id,sessionId:thisSession.id,levelId:thisLevel.id,reason:"College exception approved by authorized registry",confirmed:true};
    assert.equal((await call("/students/direct-admission",null,"POST",input)).status,401);
    assert.equal((await call("/students/direct-admission",staffToken,"POST",input)).status,403);
    assert.equal((await call("/students/direct-admission",token(applicant),"POST",input)).status,403);
    for(const invalid of [
      {confirmed:false},{reason:""},{email:"not-email"},{phoneNumber:"+++++++"},{departmentId:other.departmentId},
      {departmentId:other.departmentId,programmeId:other.id},{departmentId:inactive.departmentId,programmeId:inactive.id},{sessionId:inactiveSession.id},{levelId:inactiveLevel.id}
    ]) assert.equal((await call("/students/direct-admission",adminToken,"POST",{...input,...invalid})).status,422);
    assert.equal((await call("/students/direct-admission",adminToken,"POST",{...input,email:applicant.email.toUpperCase()})).status,409);
    assert.equal((await call("/students/direct-admission",adminToken,"POST",{...input,fullName:applicant.name,phoneNumber:"+234-801-234-5678"})).status,409);
    const before=await success(await call("/dashboard/stats?sessionId="+thisSession.id,adminToken));
    const {programmeId:ignoredProgramme,...departmentOnly}=input;
    const simultaneous=await Promise.all([call("/students/direct-admission",adminToken,"POST",departmentOnly),call("/students/direct-admission",adminToken,"POST",input)]);
    assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,409]);
    const response=simultaneous.find(r=>r.status===200); assert.match(response.headers.get("cache-control"),/no-store/);
    const created=await success(response);
    applications.push(created.id); profiles.push(created.studentId);
    const application=await prisma.application.findUnique({where:{id:created.id},include:{payments:true,statusHistory:true,admissionLetters:true,schoolForms:true,applicant:true,studentProfile:{include:{enrolments:true}}}});
    users.push(application.applicant.id);enrolments.push(application.studentProfile.enrolments[0].id);
    assert.equal(application.status,"ADMITTED");assert.equal(application.admissionSource,"DIRECT");
    assert.equal(application.directAdmissionReason,input.reason);assert.equal(application.directAdmittedBy,admin.id);
    assert.equal(application.applicationNumber,null);assert.equal(application.submittedAt,null);
    assert.equal(application.offerResponse,"PENDING");assert.equal(application.declarationAccepted,false);
    assert.equal(application.requiresAcceptanceForm,false);assert.equal(application.screeningStatus,"NOT_SCHEDULED");
    for(const field of ["formFeeAmount","screeningFeeAmount","acceptanceFeeAmount"])assert.equal(application[field],null);
    for(const field of ["payments","statusHistory","admissionLetters","schoolForms"])assert.equal(application[field].length,0);
    assert.match(created.studentNumber,/^UCHK\/\d{4}\/[A-Z0-9]{7}$/);
    assert.match(created.portalUsername,/^UC\d{4}[A-Z0-9]{7}$/);
    assert.equal(application.applicant.isActive,true);assert.equal(application.applicant.role,"STUDENT");
    assert.equal(application.applicant.mustChangePassword,false);
    assert.ok(created.initialPassword.length>20);assert.equal(await bcrypt.compare(created.initialPassword,application.applicant.passwordHash),true);
    assert.notEqual(application.applicant.passwordHash,created.initialPassword);
    const assignment=application.studentProfile.enrolments[0];
    assert.equal(assignment.status,"CONFIRMED");assert.equal(assignment.assignedBy,admin.id);assert.ok(assignment.confirmedAt);
    assert.equal(assignment.programmeId,active.id);assert.equal(assignment.sessionId,thisSession.id);assert.equal(assignment.levelId,thisLevel.id);
    assert.equal(await prisma.auditLog.count({where:{action:"student.direct_admission",actorId:admin.id,targetId:created.id}}),1);
    assert.equal(await prisma.auditLog.count({where:{action:"student.direct_admission_enrolment_confirmed",actorId:admin.id,targetId:assignment.id}}),1);
    const after=await success(await call("/dashboard/stats?sessionId="+thisSession.id,adminToken));
    assert.equal(after.applications,before.applications);assert.equal(after.admittedStudents,before.admittedStudents+1);
    const normal=await success(await call("/applications",adminToken));
    assert.ok(normal.some(item=>item.id===existing.id));assert.equal(normal.some(item=>item.id===created.id),false);
    assert.equal((await call("/applications/"+created.id,adminToken)).status,404);
    const listed=await success(await call(`/students?sessionId=${thisSession.id}&departmentId=${active.departmentId}&levelId=${thisLevel.id}`,adminToken));
    assert.equal(listed.students[0].admissionSource,"DIRECT");assert.equal(Object.hasOwn(listed.students[0],"initialPassword"),false);
    const detail=await success(await call("/students/"+created.id,adminToken));
    assert.equal(detail.application.directAdmissionReason,input.reason);
    assert.equal(Object.hasOwn(detail.user,"passwordHash"),false);
    const staffDetail=await success(await call("/students/"+created.id,staffToken));
    assert.equal(Object.hasOwn(staffDetail.application,"directAdmissionReason"),false);
    const studentLogin=await success(await call("/auth/student/login",null,"POST",{identifier:created.portalUsername,password:created.initialPassword}));
    assert.equal(studentLogin.user.id,application.applicant.id);
    const self=await success(await call("/student/me",studentLogin.token));
    assert.equal(self.application.admissionSource,"DIRECT");assert.equal(Object.hasOwn(self.application,"directAdmissionReason"),false);
    assert.equal(self.enrolments[0].id,assignment.id);
    assert.equal((await call("/auth/applicant/login",null,"POST",{identifier:created.email,password:created.initialPassword})).status,403);
    assert.equal((await call("/applicant/dashboard",studentLogin.token)).status,403);
    assert.equal((await call("/payments/flutterwave/checkout",studentLogin.token,"POST",{type:"APPLICATION_FEE"})).status,403);
    assert.equal((await call("/records/applications/"+created.id+"/form",studentLogin.token)).status,409);
    assert.equal((await call("/school-forms/ACCEPTANCE",studentLogin.token)).status,403);
    assert.equal((await call("/school-forms/STUDENT_RECORD",studentLogin.token)).status,200);
    assert.equal((await call("/school-forms/GUARANTOR",studentLogin.token)).status,200);
    const newPassword="FixtureChanged123!";
    await success(await call("/auth/password",studentLogin.token,"POST",{currentPassword:created.initialPassword,password:newPassword}));
    assert.equal((await call("/student/me",studentLogin.token)).status,401);
    await success(await call("/auth/student/login",null,"POST",{identifier:created.email,password:newPassword}));
    assert.equal((await call("/students/direct-admission",adminToken,"POST",{...input,email:tag+"other@example.invalid"})).status,409);
    assert.equal(await prisma.payment.count({where:{applicationId:created.id}}),0);
    assert.equal(await prisma.applicationStatusHistory.count({where:{applicationId:created.id}}),0);
    const emptyDept=await prisma.academicDepartment.create({data:{name:tag+"newDepartment",code:tag+"newDepartment"}});departments.push(emptyDept.id);
    const departmentOnlyAdmission=await success(await call("/students/direct-admission",adminToken,"POST",{...departmentOnly,departmentId:emptyDept.id,fullName:tag+"New department student",email:tag+"newdepartment@example.invalid",phoneNumber:"08098765432"}));
    const newRow=await prisma.studentProfile.findUnique({where:{id:departmentOnlyAdmission.studentId},include:{enrolments:true}});
    users.push(newRow.userId);profiles.push(newRow.id);applications.push(newRow.applicationId);enrolments.push(newRow.enrolments[0].id);programmes.push(newRow.enrolments[0].programmeId);
    const linked=await prisma.academicProgramme.findUnique({where:{id:newRow.enrolments[0].programmeId}});
    assert.equal(linked.departmentId,emptyDept.id);assert.equal(linked.name,emptyDept.name);assert.equal(linked.codeGenerated,true);
    assert.equal(await prisma.academicProgramme.count({where:{departmentId:emptyDept.id}}),1);
  } finally {
    server.close();
    await prisma.userRoleAssignment.deleteMany({where:{userId:{in:users}}});
    await prisma.accessRole.deleteMany({where:{id:{in:roles}}});
    await prisma.auditLog.deleteMany({where:{actorId:{in:users}}});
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
