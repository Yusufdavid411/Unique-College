import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { PDFDocument } from "pdf-lib";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";
import { schoolFeeGateway } from "../src/services/schoolFeeGateway.js";

test("approved tuition quotes are scoped, immutable and paid only by owned verified transactions", {skip:!process.env.INTEGRATION_DATABASE_URL,timeout:120000}, async()=>{
  assert.match(new URL(process.env.DATABASE_URL).pathname,/test/i);
  assert.equal(process.env.DATABASE_URL,process.env.INTEGRATION_DATABASE_URL);
  assert.equal(process.env.SCHOOL_FEE_PAYMENT_PROVIDER,"disabled");
  const tag=crypto.randomUUID(), users=[], apps=[], profiles=[], enrolments=[], schedules=[];
  let dept, programme, secondProgramme, session, level, role;
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port+"/api/school-fees";
  const call=(path,user,method="GET",data)=>fetch(base+path,{method,headers:{...(user?{Authorization:"Bearer "+jwt.sign({sub:user.id,version:user.sessionVersion},env.jwtSecret)}:{}),"Content-Type":"application/json"},...(data?{body:JSON.stringify(data)}:{})});
  const expect=async(response,status=200)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body.data;};
  async function makeUser(name,role){const user=await prisma.user.create({data:{role,name,email:tag+"-"+name+"@example.invalid",passwordHash:"fixture-unused"}});users.push(user);return user;}
  async function enrol(user,p){
    const a=await prisma.application.create({data:{applicantId:user.id,fullName:user.name,email:user.email,phoneNumber:"08000000000",status:"ADMITTED",studentNumber:tag+user.name,isTest:false}});apps.push(a.id);
    const profile=await prisma.studentProfile.create({data:{userId:user.id,applicationId:a.id}});profiles.push(profile.id);
    const enrolment=await prisma.studentEnrolment.create({data:{studentId:profile.id,programmeId:p.id,sessionId:session.id,levelId:level.id,status:"CONFIRMED",assignedBy:"fixture"}});enrolments.push(enrolment.id);return enrolment;
  }
  try {
    const admin=await makeUser("admin","ADMIN"), hod=await makeUser("hod","STAFF"), cashier=await makeUser("cashier","STAFF"), student=await makeUser("student","STUDENT"), other=await makeUser("other","STUDENT");
    dept=await prisma.academicDepartment.create({data:{code:tag,name:"Fixture department"}});
    programme=await prisma.academicProgramme.create({data:{code:tag+"-a",name:"Fixture programme",departmentId:dept.id}});
    secondProgramme=await prisma.academicProgramme.create({data:{code:tag+"-b",name:"Different programme",departmentId:dept.id}});
    session=await prisma.academicSession.create({data:{name:tag,startsAt:new Date(Date.now()-86400000),endsAt:new Date(Date.now()+86400000)}});
    level=await prisma.academicLevel.create({data:{code:tag,name:"Fixture level"}});
    await prisma.academicAppointment.create({data:{staffId:hod.id,departmentId:dept.id,responsibility:"HOD",assignedBy:admin.id}});
    role=await prisma.accessRole.create({data:{name:"Fixture finance "+tag,permissions:["school_fees.read","school_fees.manage"]}});
    await prisma.userRoleAssignment.create({data:{userId:cashier.id,roleId:role.id}});
    const owned=await enrol(student,programme), mismatch=await enrol(other,secondProgramme);
    const fee={programmeId:programme.id,sessionId:session.id,levelId:level.id,semester:0,title:"Fixture tuition quote",lines:[{label:"Tuition fixture",amount:"100.10"},{label:"Lab fixture",amount:"0.20"}]};
    assert.equal((await call("/admin/workspace",hod)).status,403);
    assert.equal((await call("/admin/workspace",student)).status,403);
    assert.equal((await call("/admin/verify",cashier,"POST",{reference:"forbidden"})).status,403);
    assert.equal((await call("/admin/workspace",null)).status,401);
    const make=async(input)=>{const s=await expect(await call("/admin/schedules",cashier,"POST",input),201);schedules.push(s.id);return s;};
    let schedule=await make(fee);
    assert.equal(schedule.amount,"100.3");
    assert.equal((await call("/admin/invoices",cashier,"POST",{scheduleId:schedule.id,enrolmentId:owned.id})).status,422);
    assert.equal((await call("/admin/schedules/"+schedule.id+"/approve",cashier,"POST",{approvalReference:"Fixture approval"})).status,403);
    schedule=await expect(await call("/admin/schedules/"+schedule.id+"/approve",admin,"POST",{approvalReference:"Fixture approval"}));
    let semester=await make({...fee,semester:1});
    assert.equal((await call("/admin/schedules/"+semester.id+"/approve",admin,"POST",{approvalReference:"Fixture approval"})).status,409);
    const eligible=await expect(await call("/admin/schedules/"+schedule.id+"/enrolments",cashier));
    assert.deepEqual(eligible.map(item=>item.id),[owned.id]);
    assert.equal((await call("/admin/invoices",cashier,"POST",{scheduleId:schedule.id,enrolmentId:mismatch.id})).status,422);
    const invoice=await expect(await call("/admin/invoices",cashier,"POST",{scheduleId:schedule.id,enrolmentId:owned.id}));
    assert.equal(invoice.amount,"100.3"); assert.equal(invoice.programmeName,programme.name); assert.equal(invoice.departmentName,dept.name);
    assert.equal((await expect(await call("/admin/invoices",cashier,"POST",{scheduleId:schedule.id,enrolmentId:owned.id}))).id,invoice.id);
    assert.equal((await expect(await call("/student/invoices",student))).items.length,1);
    assert.equal((await expect(await call("/student/invoices",other))).items.length,0);
    assert.equal((await call("/student/invoices/"+invoice.id+"/pdf",other)).status,404);
    assert.equal((await call("/student/invoices/"+invoice.id+"/checkout",student,"POST",{})).status,503);
    const pdf=await call("/student/invoices/"+invoice.id+"/pdf",student);
    assert.equal(pdf.status,200);assert.equal((await PDFDocument.load(await pdf.arrayBuffer())).getPageCount(),1);
    await expect(await call("/admin/schedules/"+schedule.id+"/retire",admin,"POST",{}));
    await expect(await call("/admin/schedules/"+semester.id+"/approve",admin,"POST",{approvalReference:"Fixture semester approval"}));
    assert.equal((await call("/admin/invoices",cashier,"POST",{scheduleId:semester.id,enrolmentId:owned.id})).status,409);
    assert.equal((await expect(await call("/student/invoices",student))).items[0].amount,"100.3");
    assert.equal((await call("/webhook",null,"POST",{})).status,401);
    const testConfig={enabled:true,mode:"test",secretKey:"FLWSECK_TEST-fixture-only",webhookHash:"fixture",returnUrl:"https://portal.uniquecollegekwali.com/fees"};
    let calls=0, transaction;
    const fetcher=async (url,opts)=>{
      if(url.endsWith("/payments")){
        calls++;const input=JSON.parse(opts.body);assert.equal(input.amount,"100.3");assert.equal(input.currency,"NGN");
        transaction={id:"89123",tx_ref:input.tx_ref,amount:"100.30",currency:"NGN",status:"successful"};
        return {ok:true,json:async()=>({status:"success",data:{link:"https://checkout.flutterwave.com/fixture"}})};
      }
      assert.match(url,/^https:\/\/api\.flutterwave\.com\/v3\/transactions\//);
      return {ok:true,json:async()=>({status:"success",data:transaction})};
    };
    const fake=schoolFeeGateway(prisma,fetcher,testConfig);
    await assert.rejects(fake.start(other.id,invoice.id),e=>e.statusCode===404);
    const checkout=await fake.start(student.id,invoice.id);
    assert.equal((await fake.start(student.id,invoice.id)).reference,checkout.reference);
    assert.equal(calls,1);
    await assert.rejects(fake.verify(checkout.reference,other.id),e=>e.statusCode===404);
    transaction.amount="0.01";await assert.rejects(fake.verify(checkout.reference,student.id));
    transaction.amount="100.30"; transaction.currency="USD";await assert.rejects(fake.verify(checkout.reference,student.id));
    transaction.currency="NGN";
    assert.equal((await fake.verify(checkout.reference,student.id)).mode,"test");
    assert.equal((await fake.webhook({event:"charge.completed",data:{id:transaction.id}})).status,"VERIFIED");
    const demo=(await expect(await call("/student/invoices",student))).items[0];
    assert.equal(demo.paymentState,"DEMO_VERIFIED");assert.equal(demo.balance,"100.3");
    const receipt=await call("/student/invoices/"+invoice.id+"/receipts/"+demo.payments[0].id,student);
    assert.equal(receipt.status,200);assert.equal((await PDFDocument.load(await receipt.arrayBuffer())).getPageCount(),1);
    assert.equal((await call("/student/invoices/"+invoice.id+"/receipts/"+demo.payments[0].id,other)).status,404);
    const fakeLive=schoolFeeGateway(prisma,fetcher,{...testConfig,mode:"live",secretKey:"FLWSECK-fixture"});
    // Provider transaction already used by the demo ledger must not be accepted live.
    const live=await fakeLive.start(student.id,invoice.id);
    await assert.rejects(fakeLive.verify(live.reference,student.id),e=>e.code==="P2002");
    const admissionsPayment=await prisma.payment.create({data:{applicationId:apps[0],type:"APPLICATION_FEE",provider:"FLUTTERWAVE",reference:"ADM-FIXTURE-"+tag,amount:"100.30",status:"VERIFIED",providerTransactionId:"987654"}});
    transaction.id="987654";await assert.rejects(fakeLive.verify(live.reference,student.id),e=>e.statusCode===409);
    transaction.id="456789";assert.equal((await fakeLive.verify(live.reference,student.id)).status,"VERIFIED");
    const paid=(await expect(await call("/student/invoices",student))).items[0];assert.equal(paid.paymentState,"PAID");assert.equal(paid.balance,"0.00");
    assert.equal((await prisma.payment.findUnique({where:{id:admissionsPayment.id}})).reference,"ADM-FIXTURE-"+tag);
    await assert.rejects(fakeLive.start(student.id,invoice.id),e=>e.statusCode===409);
    assert.equal(await prisma.auditLog.count({where:{targetType:"school_fee_payment",action:"school_fee.payment.verified",targetId:{in:paid.payments.map(p=>p.id)}}}),2);
    await prisma.userRoleAssignment.deleteMany({where:{userId:cashier.id}});
    assert.equal((await call("/admin/workspace",cashier)).status,403);
  } finally {
    await prisma.schoolFeePayment.deleteMany({where:{invoice:{enrolmentId:{in:enrolments}}}});
    await prisma.schoolFeeInvoice.deleteMany({where:{enrolmentId:{in:enrolments}}});
    await prisma.schoolFeeSchedule.deleteMany({where:{id:{in:schedules}}});
    await prisma.studentEnrolment.deleteMany({where:{id:{in:enrolments}}});
    await prisma.studentProfile.deleteMany({where:{id:{in:profiles}}});
    await prisma.payment.deleteMany({where:{applicationId:{in:apps}}});
    await prisma.application.deleteMany({where:{id:{in:apps}}});
    await prisma.academicAppointment.deleteMany({where:{staffId:{in:users.map(u=>u.id)}}});
    await prisma.userRoleAssignment.deleteMany({where:{userId:{in:users.map(u=>u.id)}}});
    if(role) await prisma.accessRole.delete({where:{id:role.id}});
    if(programme)await prisma.academicProgramme.delete({where:{id:programme.id}});
    if(secondProgramme)await prisma.academicProgramme.delete({where:{id:secondProgramme.id}});
    if(dept)await prisma.academicDepartment.delete({where:{id:dept.id}});
    if(session)await prisma.academicSession.delete({where:{id:session.id}});
    if(level)await prisma.academicLevel.delete({where:{id:level.id}});
    await prisma.auditLog.deleteMany({where:{actorId:{in:users.map(u=>u.id)}}});
    await prisma.user.deleteMany({where:{id:{in:users.map(u=>u.id)}}});
    await new Promise(resolve=>server.close(resolve));await prisma.$disconnect();
  }
});
