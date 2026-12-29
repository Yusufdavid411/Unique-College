import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("approved weighting, private GPA, formal corrections, transcripts and manual completion across scoped roles", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 600000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname,/test/i);
  assert.equal(process.env.DATABASE_URL,process.env.INTEGRATION_DATABASE_URL);
  const marker=crypto.randomUUID(), users=[], courses=[];
  let department, otherDepartment, programme, session, level, application, profile, enrolment, policy;
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const call=(path,user,method="GET",data)=>fetch(base+path,{method,headers:{Authorization:"Bearer "+jwt.sign({sub:user.id,version:user.sessionVersion},env.jwtSecret),"Content-Type":"application/json"},...(data?{body:JSON.stringify(data)}:{})});
  const success=async(res,status=200)=>{const data=await res.json();assert.equal(res.status,status,JSON.stringify(data));return data.data;};
  async function user(role,name){const person=await prisma.user.create({data:{role,name,email:marker+"-"+name+"@example.invalid",passwordHash:"not-used"}});users.push(person);return person;}
  try {
    const admin=await user("ADMIN","admin"), hod=await user("STAFF","hod"), officer=await user("STAFF","officer"), general=await user("STAFF","general"), outsider=await user("STAFF","outside-hod"), student=await user("STUDENT","student"), stranger=await user("STUDENT","other");
    department=await prisma.academicDepartment.create({data:{code:marker,name:marker}});
    otherDepartment=await prisma.academicDepartment.create({data:{code:marker+"2",name:marker+"2"}});
    programme=await prisma.academicProgramme.create({data:{code:marker,name:marker,departmentId:department.id}});
    session=await prisma.academicSession.create({data:{name:marker,startsAt:new Date("2025-01-01"),endsAt:new Date("2026-12-31")}});
    level=await prisma.academicLevel.create({data:{code:marker,name:marker}});
    for(const [staff,responsibility,departmentId] of [[hod,"HOD",department.id],[officer,"DEPARTMENT_EXAM_OFFICER",department.id],[general,"GENERAL_EXAM_OFFICER",null],[outsider,"HOD",otherDepartment.id]]) await success(await call("/academic-work/appointments",admin,"POST",{staffId:staff.id,responsibility,departmentId}));
    application=await prisma.application.create({data:{applicantId:student.id,fullName:student.name,email:student.email,phoneNumber:"08000000000",status:"ADMITTED",studentNumber:marker}});
    profile=await prisma.studentProfile.create({data:{userId:student.id,applicationId:application.id}});
    enrolment=await prisma.studentEnrolment.create({data:{studentId:profile.id,programmeId:programme.id,sessionId:session.id,levelId:level.id,status:"CONFIRMED",assignedBy:admin.id}});
    const params={programmeId:programme.id,sessionId:session.id,levelId:level.id,departmentId:department.id,semester:1,category:"CORE"};
    for(const [code,creditUnits] of [["COURSE1",3],["COURSE2",1]]){
      const course=await success(await call("/academic-work/courses",hod,"POST",{...params,code,title:code,creditUnits}));
      courses.push(course);
      await success(await call("/academic-work/courses/"+course.id,hod,"PATCH",{published:true}));
    }
    await success(await call("/academic-flow/windows",hod,"PUT",{programmeId:programme.id,sessionId:session.id,levelId:level.id,semester:1,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+86400000).toISOString(),minUnits:4,maxUnits:6}));
    let registration=await success(await call("/academic-flow/student/registration",student,"POST",{enrolmentId:enrolment.id,semester:1,courseIds:courses.map(item=>item.id),version:null}));
    registration=await success(await call("/academic-flow/registrations/"+registration.id,hod,"PATCH",{status:"APPROVED",note:"",version:registration.updatedAt}));
    const fields={programmeId:programme.id,sessionId:session.id,name:"Fixture scale only",scaleMax:5,components:[{name:"Assessment",weight:40},{name:"Exam",weight:60}],bands:[{label:"Fail",minimum:0,points:0},{label:"Mid",minimum:60,points:3},{label:"High",minimum:80,points:5}],repeatRule:"ALL_ATTEMPTS",version:null};
    assert.equal((await call("/academic-records/policies",hod,"PUT",fields)).status,403);
    assert.equal((await call("/academic-records/policies",admin,"PUT",{...fields,components:[{name:"Test",weight:50}]})).status,422);
    const {programmeId:ignored,...departmentPolicy}=fields;
    policy=await success(await call("/academic-records/policies",admin,"PUT",{...departmentPolicy,departmentId:department.id}));
    assert.equal((await success(await call("/academic-records/student/summary?enrolmentId="+enrolment.id,student))).policy,null);
    assert.equal((await call("/academic-records/policies/"+policy.id+"/approve",admin,"POST",{version:policy.updatedAt,institutionalConfirmation:false})).status,422);
    policy=await success(await call("/academic-records/policies/"+policy.id+"/approve",admin,"POST",{version:policy.updatedAt,institutionalConfirmation:true}));
    assert.equal((await call("/academic-records/policies",admin,"PUT",{...fields,version:policy.updatedAt})).status,409);
    const entries=[];
    for(let i=0;i<courses.length;i++){
      const course=courses[i], route="/academic-flow/courses/"+course.id+"/results";
      assert.equal((await call(route,outsider)).status,404);
      const roster=await success(await call(route,hod)), registrationItemId=roster.students[0].id;
      assert.equal((await call(route,hod,"PUT",{version:null,scores:[{registrationItemId,score:100}]})).status,422);
      assert.equal((await call(route,hod,"PUT",{version:null,scores:[{registrationItemId,componentScores:[{name:"Assessment",score:100}]}]})).status,422);
      const componentScores=i===0?[{name:"Assessment",score:80},{name:"Exam",score:60}]:[{name:"Assessment",score:90},{name:"Exam",score:90}];
      let batch=await success(await call(route,hod,"PUT",{version:null,scores:[{registrationItemId,componentScores}]}));
      // await response before JSON parsing
      batch=await success(await call("/academic-flow/results/"+batch.id+"/transition",hod,"POST",{action:"SUBMIT",version:batch.updatedAt,note:""}));
      batch=await success(await call("/academic-flow/results/"+batch.id+"/transition",officer,"POST",{action:"FORWARD",version:batch.updatedAt,note:""}));
      assert.equal((await success(await call("/academic-flow/student/results?enrolmentId="+enrolment.id,student))).length,i);
      batch=await success(await call("/academic-flow/results/"+batch.id+"/transition",general,"POST",{action:"PUBLISH",version:batch.updatedAt,note:"",institutionalApprovalConfirmed:true}));
      entries.push((await prisma.courseResultEntry.findFirst({where:{batchId:batch.id}})).id);
      const summary=await success(await call("/academic-records/student/summary?enrolmentId="+enrolment.id,student));
      if(i===0) assert.equal(summary.cgpa.value,null);
      else { assert.equal(summary.terms[0].gpa.value,3.5);assert.equal(summary.cgpa.value,3.5); }
    }
    assert.equal((await call("/academic-records/student/summary?enrolmentId="+enrolment.id,stranger)).status,403);
    const correctionPath="/academic-records/results/"+entries[0]+"/corrections", corrected={expectedScore:68,expectedCorrectionId:null,reason:"Fixture formal amendment",componentScores:[{name:"Assessment",score:90},{name:"Exam",score:90}]};
    assert.equal((await call(correctionPath,outsider,"POST",corrected)).status,404);
    let correction=await success(await call(correctionPath,hod,"POST",corrected));
    assert.equal((await call(correctionPath,hod,"POST",corrected)).status,409);
    assert.equal((await call("/academic-records/corrections/"+correction.id+"/transition",general,"POST",{action:"APPLY",note:"",version:correction.updatedAt})).status,403);
    correction=await success(await call("/academic-records/corrections/"+correction.id+"/transition",officer,"POST",{action:"FORWARD",note:"",version:correction.updatedAt}));
    assert.equal((await success(await call("/academic-records/student/summary?enrolmentId="+enrolment.id,student))).cgpa.value,3.5);
    correction=await success(await call("/academic-records/corrections/"+correction.id+"/transition",general,"POST",{action:"APPLY",note:"",version:correction.updatedAt}));
    assert.equal(correction.status,"APPLIED");
    assert.equal(Number((await prisma.courseResultEntry.findUnique({where:{id:entries[0]}})).score),68);
    const adjusted=await success(await call("/academic-flow/student/results?enrolmentId="+enrolment.id,student));
    assert.equal(adjusted.find(item=>item.id===entries[0]).score,90);
    assert.equal(adjusted.find(item=>item.id===entries[0]).corrected,true);
    assert.equal((await success(await call("/academic-records/student/summary?enrolmentId="+enrolment.id,student))).cgpa.value,5);
    assert.equal((await call("/academic-records/courses/"+courses[0].id+"/corrections",outsider)).status,404);
    const list=await success(await call("/academic-records/courses/"+courses[0].id+"/corrections",hod));
    assert.equal(list.corrections.length,1);
    const request=await success(await call("/academic-records/student/transcripts",student,"POST",{enrolmentId:enrolment.id,purpose:"Fixture personal records"}));
    assert.equal((await call("/academic-records/student/transcripts",student,"POST",{enrolmentId:enrolment.id,purpose:"Fixture duplicate request"})).status,409);
    assert.equal((await call("/academic-records/transcripts/"+request.id+"/pdf",student)).status,404);
    assert.equal((await call("/academic-records/transcripts",hod)).status,403);
    const preview=await success(await call("/academic-records/transcripts/"+request.id+"/preview",admin));
    assert.equal(preview.cgpa.value,5);
    assert.equal((await call("/academic-records/transcripts/"+request.id+"/review",admin,"POST",{action:"ISSUE",note:"Fixture reviewed",version:request.updatedAt,reviewed:true,reviewHash:"0".repeat(64)})).status,409);
    const issued=await success(await call("/academic-records/transcripts/"+request.id+"/review",admin,"POST",{action:"ISSUE",note:"Fixture approved",version:request.updatedAt,reviewed:true,reviewHash:preview.reviewHash}));
    assert.equal(issued.status,"ISSUED");
    assert.equal(issued.snapshot.rows.length,2);
    const pdf=await call("/academic-records/transcripts/"+request.id+"/pdf",student);
    assert.equal(pdf.status,200);assert.match(pdf.headers.get("content-type"),/application\/pdf/);
    assert.equal((await call("/academic-records/transcripts/"+request.id+"/pdf",stranger)).status,404);
    assert.equal((await call("/academic-records/completion?programmeId="+programme.id,outsider)).status,404);
    const completionInput={programmeId:programme.id,studentId:profile.id,qualification:"Fixture qualification",completionDate:"2025-12-01",reviewBasis:"Fixture institutional review",version:null};
    assert.equal((await call("/academic-records/completion",outsider,"PUT",completionInput)).status,404);
    let completion=await success(await call("/academic-records/completion",hod,"PUT",completionInput));
    assert.equal((await success(await call("/academic-records/student/records?enrolmentId="+enrolment.id,student))).completion,null);
    assert.equal((await call("/academic-records/completion/"+completion.id+"/review",hod,"POST",{action:"APPROVE",note:"Fixture manual decision",version:completion.updatedAt,institutionReviewed:true})).status,403);
    completion=await success(await call("/academic-records/completion/"+completion.id+"/review",admin,"POST",{action:"APPROVE",note:"Fixture manual decision",version:completion.updatedAt,institutionReviewed:true}));
    assert.equal(completion.status,"APPROVED");
    assert.equal((await success(await call("/academic-records/student/records?enrolmentId="+enrolment.id,student))).completion.qualification,"Fixture qualification");
    assert.equal((await call("/academic-records/student/records?enrolmentId="+enrolment.id,stranger)).status,403);
  } finally {
    if(profile){await prisma.academicCompletionRecord.deleteMany({where:{studentId:profile.id}});await prisma.academicTranscriptRequest.deleteMany({where:{studentId:profile.id}});}
    for(const course of courses){
      const batch=await prisma.courseResultBatch.findUnique({where:{courseId:course.id}});
      if(batch){await prisma.academicResultCorrection.deleteMany({where:{entry:{batchId:batch.id}}});await prisma.courseResultEntry.deleteMany({where:{batchId:batch.id}});await prisma.courseResultBatch.delete({where:{id:batch.id}});}
      await prisma.courseRegistrationItem.deleteMany({where:{courseId:course.id}});
      await prisma.academicCourse.delete({where:{id:course.id}});
    }
    if(policy) await prisma.academicGradingPolicy.delete({where:{id:policy.id}});
    if(enrolment){await prisma.courseRegistration.deleteMany({where:{enrolmentId:enrolment.id}});await prisma.studentEnrolment.delete({where:{id:enrolment.id}});}
    if(profile)await prisma.studentProfile.delete({where:{id:profile.id}});
    if(application)await prisma.application.delete({where:{id:application.id}});
    if(programme)await prisma.courseRegistrationWindow.deleteMany({where:{programmeId:programme.id}});
    await prisma.academicAppointment.deleteMany({where:{staffId:{in:users.map(item=>item.id)}}});
    if(programme)await prisma.academicProgramme.delete({where:{id:programme.id}});
    if(department)await prisma.academicDepartment.delete({where:{id:department.id}});
    if(otherDepartment)await prisma.academicDepartment.delete({where:{id:otherDepartment.id}});
    if(session)await prisma.academicSession.delete({where:{id:session.id}});
    if(level)await prisma.academicLevel.delete({where:{id:level.id}});
    await prisma.auditLog.deleteMany({where:{actorId:{in:users.map(item=>item.id)}}});
    await prisma.user.deleteMany({where:{id:{in:users.map(item=>item.id)}}});
    await new Promise(resolve=>server.close(resolve));await prisma.$disconnect();
  }
});
