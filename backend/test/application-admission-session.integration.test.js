import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("admission intake persists, classifies missing historical metadata only, scopes reminders by exact session and locks historical reassignment", {skip:!process.env.INTEGRATION_DATABASE_URL,timeout:120000}, async()=>{
  assert.equal(process.env.DATABASE_URL,process.env.INTEGRATION_DATABASE_URL);
  const db=new URL(process.env.DATABASE_URL);
  assert.match(db.pathname,/test/i);assert.ok(["localhost","127.0.0.1"].includes(db.hostname));
  const tag=crypto.randomUUID(), applicationIds=[],userIds=[],sessionIds=[];
  const server=app.listen(0,"127.0.0.1");await new Promise(resolve=>server.once("listening",resolve));
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const auth=user=>jwt.sign({sub:user.id,version:user.sessionVersion},env.jwtSecret);
  const call=(path,token,method="GET",body)=>fetch(base+path,{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const success=async(response,status=200)=>{const parsed=await response.json();assert.equal(response.status,status,JSON.stringify(parsed));return parsed.data;};
  const setting=async(key,value)=>prisma.siteSetting.upsert({where:{key},create:{key,value,group:"academic"},update:{value}});
  const oldSettings=await prisma.siteSetting.findMany({where:{key:{in:["current_academic_session_id","admissions_policy"]}}});
  async function user(role,suffix){const row=await prisma.user.create({data:{role,email:`${tag}-${suffix}@example.invalid`,passwordHash:"fixture",name:"Intake Fixture "+suffix}});userIds.push(row.id);return row;}
  async function session(suffix,active){const row=await prisma.academicSession.create({data:{name:tag+" "+suffix,startsAt:new Date("2020-09-01"),endsAt:new Date("2021-08-31"),isActive:active}});sessionIds.push(row.id);return row;}
  async function applicant(suffix,data={}){const u=await user("APPLICANT",suffix);const row=await prisma.application.create({data:{applicantId:u.id,email:u.email,fullName:u.name,phoneNumber:"08000000000",status:"DRAFT",formFeeAmount:0,...data}});applicationIds.push(row.id);return {u,row};}
  async function register(suffix){const email=tag+"-"+suffix+"@example.invalid";await success(await call("/applicant/register",null,"POST",{fullName:"Synthetic Intake "+suffix,email,phoneNumber:"08000000000",password:"Fixture1234"}),201);const u=await prisma.user.findUnique({where:{email}});userIds.push(u.id);const row=await prisma.application.findUnique({where:{applicantId:u.id}});applicationIds.push(row.id);return row;}
  const patch=(row,sessionId,token,extra={})=>call("/applications/"+row.id+"/admission-session",token,"PATCH",{sessionId,updatedAt:row.updatedAt instanceof Date?row.updatedAt.toISOString():row.updatedAt,confirmed:true,...extra});
  try{
    const admin=await user("ADMIN","admin"), staff=await user("STAFF","staff"), adminToken=auth(admin);
    const historic=await session("historical",false), current=await session("current",true);
    await setting("admissions_policy",JSON.stringify({open:true,applicationFee:0,closingDate:"2099-12-31"}));
    await setting("current_academic_session_id",current.id);
    const fresh=await register("current");assert.equal(fresh.admissionSessionId,current.id);
    const currentStats=await success(await call("/dashboard/stats",adminToken));assert.equal(currentStats.session.id,current.id);assert.equal(currentStats.applications,1);
    const historicStats=await success(await call("/dashboard/stats?sessionId="+historic.id,adminToken));assert.equal(historicStats.session.id,historic.id);assert.equal(historicStats.applications,0);
    await setting("current_academic_session_id",historic.id);
    const noCurrent=await register("unassigned");assert.equal(noCurrent.admissionSessionId,null);
    await setting("current_academic_session_id",current.id);
    const legacy=await applicant("legacy",{status:"ACCEPTED",offerIssuedAt:new Date("2020-10-01"),screeningStatus:"PASSED",submittedAt:new Date("2020-09-10")});
    const payment=await prisma.payment.create({data:{applicationId:legacy.row.id,reference:tag+"-fee",type:"APPLICATION_FEE",amount:1234,status:"VERIFIED"}});
    assert.equal((await patch(legacy.row,historic.id,null)).status,401);
    assert.equal((await patch(legacy.row,historic.id,auth(staff))).status,403);
    assert.equal((await patch(legacy.row,historic.id,auth(legacy.u))).status,403);
    assert.equal((await patch(legacy.row,historic.id,adminToken,{confirmed:false})).status,422);
    assert.equal((await patch(legacy.row,crypto.randomUUID(),adminToken)).status,422);
    const before=await success(await call("/applications/"+legacy.row.id,adminToken));assert.equal(before.admissionSessionId,null);assert.equal(before.canAssignAdmissionSession,true);assert.equal(before.updatedAt,legacy.row.updatedAt.toISOString());
    const assigned=await success(await patch(legacy.row,historic.id,adminToken));assert.equal(assigned.admissionSessionId,historic.id);assert.equal(assigned.canAssignAdmissionSession,false);
    assert.equal((await patch(legacy.row,current.id,adminToken)).status,409);
    assert.equal((await patch({...legacy.row,...assigned},current.id,adminToken)).status,409);
    const after=await prisma.application.findUnique({where:{id:legacy.row.id}});
    assert.equal(after.status,legacy.row.status);assert.equal(after.offerIssuedAt.toISOString(),legacy.row.offerIssuedAt.toISOString());assert.equal(after.screeningStatus,"PASSED");
    assert.deepEqual(await prisma.payment.findUnique({where:{id:payment.id}}),payment);
    assert.equal(await prisma.auditLog.count({where:{actorId:admin.id,targetId:legacy.row.id,action:`application.admission_session:unassigned:${historic.id}`}}),1);
    const legacyAdmitted=await applicant("admitted",{status:"ADMITTED",admittedAt:new Date("2020-12-01")});
    await prisma.user.update({where:{id:legacyAdmitted.u.id},data:{role:"STUDENT",isActive:false}});
    const beforeAssign=await success(await call("/students?sessionId=unassigned",adminToken));assert.ok(beforeAssign.students.some(row=>row.id===legacyAdmitted.row.id));
    assert.equal((await success(await patch(legacyAdmitted.row,historic.id,adminToken))).canAssignAdmissionSession,false);
    const intakeStudents=await success(await call("/students?sessionId="+historic.id,adminToken));assert.ok(intakeStudents.students.some(row=>row.id===legacyAdmitted.row.id));
    const afterAssign=await success(await call("/students?sessionId=unassigned",adminToken));assert.ok(!afterAssign.students.some(row=>row.id===legacyAdmitted.row.id));
    const different=await success(await call("/students?sessionId="+current.id,adminToken));assert.ok(!different.students.some(row=>row.id===legacyAdmitted.row.id));
    const testRecord=await applicant("preview",{isTest:true});assert.equal((await patch(testRecord.row,current.id,adminToken)).status,404);
    const direct=await applicant("direct",{admissionSource:"DIRECT",status:"ADMITTED",admittedAt:new Date(),directAdmissionReason:"Synthetic registry admission",directAdmittedBy:admin.id,formFeeAmount:null,requiresAcceptanceForm:false});assert.equal((await patch(direct.row,current.id,adminToken)).status,404);
    const reassigned=await success(await patch(fresh,historic.id,adminToken));assert.equal(reassigned.admissionSessionId,historic.id);assert.equal(reassigned.canAssignAdmissionSession,true);
    await prisma.applicationStatusHistory.create({data:{applicationId:fresh.id,kind:"SCREENING_RESULT",toStatus:"REVIEWED",note:"Fixture historical screening",changedBy:"Fixture admin"}});
    assert.equal((await patch({...fresh,...reassigned},current.id,adminToken)).status,409);
    const list=await success(await call("/applications",adminToken));assert.equal(list.find(row=>row.id===fresh.id).canAssignAdmissionSession,false);assert.equal(list.find(row=>row.id===noCurrent.id).admissionSessionId,null);assert.equal(list.some(row=>row.id===direct.row.id),false);
    const historicPreview=await success(await call("/applications/bulk-notifications?audience=waiting&sessionId="+historic.id,adminToken));
    assert.ok(historicPreview.recipients.some(row=>row.id===fresh.id)); assert.ok(!historicPreview.recipients.some(row=>row.id===noCurrent.id));
    const unassigned=await success(await call("/applications/bulk-notifications?audience=waiting&sessionId=unassigned",adminToken));
    assert.ok(unassigned.recipients.some(row=>row.id===noCurrent.id));assert.ok(!unassigned.recipients.some(row=>row.id===fresh.id));
    const otherLegacy=await applicant("secondLegacy",{status:"REJECTED"});
    const batch={sessionId:historic.id,confirmed:true,applications:[noCurrent,otherLegacy.row].map(({id,updatedAt})=>({id,updatedAt:updatedAt.toISOString()}))};
    const batchCall=(input,token=adminToken)=>call("/applications/admission-session/bulk",token,"PATCH",input);
    assert.equal((await batchCall(batch,auth(staff))).status,403);
    assert.equal((await batchCall({...batch,confirmed:false})).status,422);
    assert.equal((await batchCall({...batch,applications:[batch.applications[0],batch.applications[0]]})).status,422);
    assert.equal((await batchCall({...batch,applications:[batch.applications[0],{id:fresh.id,updatedAt:reassigned.updatedAt}]})).status,409);
    assert.equal((await batchCall({...batch,applications:[batch.applications[0],{...batch.applications[1],updatedAt:"2019-01-01T00:00:00.000Z"}]})).status,409);
    assert.equal((await prisma.application.findUnique({where:{id:noCurrent.id}})).admissionSessionId,null);
    const result=await success(await batchCall(batch));assert.equal(result.assigned,2);
    assert.equal((await prisma.application.findUnique({where:{id:otherLegacy.row.id}})).status,"REJECTED");
    assert.equal((await batchCall(batch)).status,409);
    assert.equal(await prisma.auditLog.count({where:{actorId:admin.id,targetId:{in:batch.applications.map(row=>row.id)},action:`application.admission_session:unassigned:${historic.id}`}}),2);
  }finally{
    await prisma.auditLog.deleteMany({where:{actorId:{in:userIds}}});await prisma.application.deleteMany({where:{id:{in:applicationIds}}});await prisma.user.deleteMany({where:{id:{in:userIds}}});
    await prisma.siteSetting.deleteMany({where:{key:{in:["current_academic_session_id","admissions_policy"]}}});for(const previous of oldSettings)await prisma.siteSetting.create({data:previous});
    await prisma.academicSession.deleteMany({where:{id:{in:sessionIds}}});server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await prisma.$disconnect();
  }
});
