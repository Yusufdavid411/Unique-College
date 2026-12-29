import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";
import { publishedDepartmentDefaults } from "../src/services/academicNames.js";

test("all seven defaults are additive and name/code edits retain UUIDs and student links", {skip:!process.env.INTEGRATION_DATABASE_URL,timeout:120000},async()=>{
 assert.match(new URL(process.env.DATABASE_URL).pathname,/test/i);assert.equal(process.env.DATABASE_URL,process.env.INTEGRATION_DATABASE_URL);
 const tag=crypto.randomUUID(), deptIds=[],programmeIds=[],levelIds=[],sessions=[],users=[];
 let application,profile,enrolment,course;
 const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 const base="http://127.0.0.1:"+server.address().port+"/api";
 const makeUser=async(role)=>{const u=await prisma.user.create({data:{role,name:role,email:tag+role+"@example.invalid",passwordHash:"unused"}});users.push(u.id);return u;};
 const call=(path,u,method="GET",data)=>fetch(base+path,{method,headers:{"Authorization":"Bearer "+jwt.sign({sub:u.id,version:u.sessionVersion},env.jwtSecret),"Content-Type":"application/json"},...(data?{body:JSON.stringify(data)}:{})});
 const ok=async response=>{const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body.data;};
 try{
   const admin=await makeUser("ADMIN"), student=await makeUser("STUDENT"), staff=await makeUser("STAFF");
   const opts=()=>call("/academic/options",admin);
   const reviewed=await ok(await call("/academic/departments/published-candidates",admin));
   assert.equal(reviewed.length,7);assert.ok(reviewed.every(row=>row.status==="existing"));
   const defaults=(await ok(await opts())).departments.filter(row=>publishedDepartmentDefaults.some(d=>d.name===row.name));assert.equal(defaults.length,7);
   for(const d of publishedDepartmentDefaults){const actual=defaults.find(row=>row.name===d.name);assert.equal(actual.isActive,d.isActive);assert.equal(actual.codeGenerated,!d.preferredCode);if(d.preferredCode)assert.equal(actual.code,d.preferredCode);}
   assert.equal((await call("/academic/departments/published-candidates",student)).status,403);
   const repeated=await ok(await call("/academic/departments/initialize-published",admin,"POST",{names:publishedDepartmentDefaults.map(d=>d.name)}));
   assert.equal(repeated.created.length,0);assert.equal(repeated.skipped.length,7);
   assert.equal((await call("/academic/departments/initialize-published",admin,"POST",{names:["Unverified new department"]})).status,422);

   const d=await ok(await call("/academic/departments",admin,"POST",{name:tag+" Dept",code:""}));deptIds.push(d.id);assert.equal(d.codeGenerated,true);assert.match(d.code,/^DEP-[A-F0-9]{24}$/);
   const manualCode="D-"+tag.slice(0,12);
   const d2=await ok(await call("/academic/departments",admin,"POST",{name:tag+" Other",code:manualCode}));deptIds.push(d2.id);assert.equal(d2.code,manualCode.toUpperCase());assert.equal(d2.codeGenerated,false);
   assert.equal((await call("/academic/departments",admin,"POST",{name:tag+" Collision",code:manualCode.toLowerCase()})).status,409);
   assert.equal((await call("/academic/departments",admin,"POST",{name:tag.toUpperCase()+" dept"})).status,409);
   const race=await Promise.all([call("/academic/departments",admin,"POST",{name:tag+" Concurrent"}),call("/academic/departments",admin,"POST",{name:tag+" Concurrent"})]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
   const raced=await ok(race.find(r=>r.status===200));deptIds.push(raced.id);
   assert.equal((await call("/academic/departments/"+raced.id,student,"DELETE",{revision:raced.revision})).status,403);
   assert.equal((await call("/academic/departments/"+raced.id,admin,"DELETE",{revision:raced.revision+1})).status,409);
   assert.equal((await ok(await call("/academic/departments/"+raced.id,admin,"DELETE",{revision:raced.revision}))).id,raced.id);
   assert.equal(await prisma.academicDepartment.count({where:{id:raced.id}}),0);
   assert.equal(await prisma.auditLog.count({where:{targetId:raced.id,action:"academic.departments.deleted"}}),1);

   const prog=await ok(await call("/academic/programmes",admin,"POST",{name:tag+" Programme",departmentId:d.id}));programmeIds.push(prog.id);assert.equal(prog.codeGenerated,true);
   const level=await ok(await call("/academic/levels",admin,"POST",{name:tag+" Level"}));levelIds.push(level.id);
   const session=await ok(await call("/academic/sessions",admin,"POST",{name:tag,startsAt:"2027-01-01",endsAt:"2027-12-31"}));sessions.push(session.id);
   assert.equal(session.semesterCount,2);
   const oneTerm=await ok(await call("/academic/sessions",admin,"POST",{name:tag+" Single term",startsAt:"2028-01-01",endsAt:"2028-12-31",semesterCount:1}));sessions.push(oneTerm.id);
   assert.equal(oneTerm.semesterCount,1);
   const generatedCrossYear=await ok(await call("/academic/sessions",admin,"POST",{startsAt:"2095-09-01",endsAt:"2096-04-01"}));sessions.push(generatedCrossYear.id);assert.equal(generatedCrossYear.name,"2095/2096");
   const generatedSingleYear=await ok(await call("/academic/sessions",admin,"POST",{startsAt:"2097-01-01",endsAt:"2097-11-01"}));sessions.push(generatedSingleYear.id);assert.equal(generatedSingleYear.name,"2097");
   assert.equal((await call("/academic/current-session",admin,"PUT",{sessionId:oneTerm.id,semester:2})).status,422);
   assert.equal((await ok(await call("/academic/current-session",admin))).session,null);
   assert.equal((await call("/academic/current-session",student)).status,403);
   assert.equal((await call("/academic/current-session",staff,"PUT",{sessionId:session.id})).status,403);
   assert.equal((await call("/academic/current-session",admin,"PUT",{sessionId:crypto.randomUUID()})).status,422);
   assert.equal((await ok(await call("/academic/current-session",admin,"PUT",{sessionId:session.id}))).session.id,session.id);
   assert.equal((await ok(await call("/academic/current-session",staff))).session.id,session.id);
   const period=await ok(await call("/academic/current-session",admin,"PUT",{sessionId:session.id,semester:2,teachingPeriod:{startsOn:"2027-07-01",endsOn:"2027-11-30"}}));
   assert.equal(period.semester,2);assert.deepEqual(period.teachingPeriod,{startsOn:"2027-07-01",endsOn:"2027-11-30"});
   assert.equal((await call("/academic/current-session",admin,"PUT",{sessionId:session.id,semester:1,teachingPeriod:{startsOn:"2027-02-01",endsOn:"2027-08-01"}})).status,422);
   assert.deepEqual((await ok(await call("/academic/semester-period?sessionId="+session.id+"&semester=2",staff))).teachingPeriod,period.teachingPeriod);
   assert.equal((await ok(await call("/academic/current-session",staff))).semester,2);
   assert.equal((await call("/academic/current-session",admin,"PUT",{sessionId:session.id,semester:3})).status,422);
   assert.equal((await call("/academic/sessions/"+session.id,admin,"PATCH",{semesterCount:1})).status,409);
   assert.equal((await call("/academic/sessions/"+session.id,admin,"PATCH",{isActive:false})).status,409);
   const expected={name:session.name,startsAt:session.startsAt,endsAt:session.endsAt,semesterCount:2};
   assert.equal((await call("/academic/sessions/"+session.id,student,"PATCH",{name:tag+" Renamed",expected})).status,403);
   assert.equal((await call("/academic/sessions/"+session.id,admin,"PATCH",{name:oneTerm.name,expected})).status,409);
   assert.equal((await call("/academic/sessions/"+session.id,admin,"PATCH",{endsAt:"2027-10-01",expected})).status,409);
   const renamed=await ok(await call("/academic/sessions/"+session.id,admin,"PATCH",{name:tag+" 2027/2028",expected}));
   assert.equal(renamed.id,session.id);assert.equal(renamed.name,tag+" 2027/2028");
   assert.equal((await call("/academic/sessions/"+session.id,admin,"PATCH",{name:tag+" Stale",expected})).status,409);
   assert.equal((await ok(await call("/academic/current-session",admin))).session.name,renamed.name);
   assert.equal(await prisma.auditLog.count({where:{targetId:session.id,action:"academic.sessions.edited"}}),1);

   assert.equal((await call("/settings",admin,"POST",{key:"current_academic_session_id",value:"not-an-id"})).status,422);
   course=await ok(await call("/academic-work/courses",admin,"POST",{departmentId:d.id,programmeId:prog.id,sessionId:session.id,levelId:level.id,semester:1,code:"FIX101",title:"Fixture approved code",creditUnits:2,category:"CORE"}));
   application=await prisma.application.create({data:{applicantId:student.id,fullName:student.name,email:student.email,phoneNumber:"08000000000",status:"ADMITTED",studentNumber:tag}});
   profile=await prisma.studentProfile.create({data:{userId:student.id,applicationId:application.id}});
   enrolment=await prisma.studentEnrolment.create({data:{studentId:profile.id,programmeId:prog.id,sessionId:session.id,levelId:level.id,status:"CONFIRMED",assignedBy:admin.id}});

   const patch=(type,id,data)=>call("/academic/"+type+"/"+id,admin,"PATCH",data);
   assert.equal((await patch("departments",d.id,{name:"No revision"})).status,422);
   assert.equal((await patch("departments",d.id,{name:d2.name,revision:d.revision})).status,409);
   assert.equal((await patch("departments",d.id,{code:manualCode,revision:d.revision})).status,409);
   const edited=await ok(await patch("departments",d.id,{name:tag+" Renamed Dept",code:"DEPT-"+tag.slice(0,10),revision:d.revision}));
   assert.equal(edited.id,d.id);assert.equal(edited.codeGenerated,false);assert.equal(edited.revision,d.revision+1);
   assert.equal((await patch("departments",d.id,{name:tag+" stale",revision:d.revision})).status,409);
   const cleared=await ok(await patch("departments",d.id,{code:null,revision:edited.revision}));assert.equal(cleared.id,d.id);assert.equal(cleared.codeGenerated,true);assert.notEqual(cleared.code,edited.code);
   const p2=await ok(await patch("programmes",prog.id,{name:tag+" New programme",code:"PR-"+tag.slice(0,8),revision:prog.revision}));assert.equal(p2.id,prog.id);assert.equal(p2.departmentId,d.id);
   const l2=await ok(await patch("levels",level.id,{name:tag+" New level",revision:level.revision}));assert.equal(l2.id,level.id);
   assert.equal((await prisma.studentEnrolment.findUnique({where:{id:enrolment.id}})).programmeId,prog.id);
   assert.equal((await prisma.studentEnrolment.findUnique({where:{id:enrolment.id}})).levelId,level.id);
   const sameCourse=await prisma.academicCourse.findUnique({where:{id:course.id}});assert.equal(sameCourse.departmentId,d.id);assert.equal(sameCourse.code,"FIX101");
   assert.equal((await call("/academic/departments/"+d.id,admin,"DELETE",{revision:cleared.revision})).status,409);
   assert.equal((await prisma.academicDepartment.findUnique({where:{id:d.id}})).id,d.id);
   assert.equal((await prisma.studentEnrolment.findUnique({where:{id:enrolment.id}})).programmeId,prog.id);
   const disabled=await ok(await patch("departments",d.id,{isActive:false}));assert.equal(disabled.isActive,false);
   assert.equal((await call("/academic/programmes",admin,"POST",{name:tag+" blocked",departmentId:d.id})).status,422);
   assert.ok(await prisma.auditLog.count({where:{actorId:admin.id,targetId:d.id,action:"academic.departments.edited"}})>=2);

   // Rehearse idempotent SQL with a disabled legacy variant and a preferred code
   // collision inside a rolled-back test-only transaction, preserving original seeds.
   const sql=await readFile(new URL("../prisma/migrations/202612290030_default_public_departments/migration.sql",import.meta.url),"utf8");
   const doSql=sql.slice(sql.indexOf("DO $$"));
   const sentinel=new Error("rollback synthetic default variant rehearsal");
   await assert.rejects(prisma.$transaction(async db=>{
     const medical=defaults.find(row=>row.name==="Medical Laboratory Science");
     const him=defaults.find(row=>row.name==="Health Information Management");
     await db.academicDepartment.update({where:{id:medical.id},data:{name:"Department of Medical Laboratory Technology",isActive:false}});
     await db.academicDepartment.delete({where:{id:him.id}});
     await db.academicDepartment.create({data:{name:tag+" Existing code owner",code:"HIM"}});
     await db.$executeRawUnsafe(doSql);
     const legacy=await db.academicDepartment.findUnique({where:{id:medical.id}});
     assert.equal(legacy.name,"Department of Medical Laboratory Technology");assert.equal(legacy.code,medical.code);assert.equal(legacy.isActive,false);
     assert.equal(await db.academicDepartment.count({where:{name:"Medical Laboratory Science"}}),0);
     const newHim=await db.academicDepartment.findFirst({where:{name:"Health Information Management"}});assert.ok(newHim);assert.equal(newHim.codeGenerated,true);assert.notEqual(newHim.code,"HIM");
     const count=await db.academicDepartment.count();await db.$executeRawUnsafe(doSql);assert.equal(await db.academicDepartment.count(),count);
     throw sentinel;
   },{timeout:15000}),error=>error===sentinel);
 }finally{
   await prisma.siteSetting.deleteMany({where:{OR:[{key:{in:["current_academic_session_id","current_academic_semester"]}},{key:{startsWith:"academic_semester_teaching_period:"}}]}});
   if(course)await prisma.academicCourse.delete({where:{id:course.id}});
   if(enrolment)await prisma.studentEnrolment.delete({where:{id:enrolment.id}});
   if(profile)await prisma.studentProfile.delete({where:{id:profile.id}});
   if(application)await prisma.application.delete({where:{id:application.id}});
   await prisma.academicProgramme.deleteMany({where:{id:{in:programmeIds}}});
   await prisma.academicLevel.deleteMany({where:{id:{in:levelIds}}});
   await prisma.academicSession.deleteMany({where:{id:{in:sessions}}});
   await prisma.academicDepartment.deleteMany({where:{id:{in:deptIds}}});
   await prisma.auditLog.deleteMany({where:{actorId:{in:users}}});
   await prisma.user.deleteMany({where:{id:{in:users}}});await new Promise(r=>server.close(r));await prisma.$disconnect();
 }
});
