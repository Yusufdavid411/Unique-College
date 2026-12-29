import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

test("department staff memberships scope private messages, HOD handovers and shared timetables", { skip: !process.env.INTEGRATION_DATABASE_URL, timeout: 120000 }, async () => {
  assert.match(new URL(process.env.DATABASE_URL).pathname,/test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = crypto.randomUUID();
  const users=[], departments=[], programmes=[], courses=[];
  let session,level, roleId;
  const server = app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  const base = "http://127.0.0.1:"+server.address().port+"/api";
  const token = u=>jwt.sign({sub:u.id, version:u.sessionVersion||0},env.jwtSecret);
  const call=(path,u,method="GET",data,explicitToken)=>fetch(base+path,{method,headers:{...(u || explicitToken?{Authorization:"Bearer "+(explicitToken||token(u))}:{}),"Content-Type":"application/json"},...(data?{body:JSON.stringify(data)}:{})});
  const success=async response=>{const body=await response.json();assert.equal(response.status,200,JSON.stringify(body));return body.data;};
  const user=async(role,name)=>{const u=await prisma.user.create({data:{role,name,email:marker+name+"@example.invalid",passwordHash:"unused"}});users.push(u.id);return u;};
  const department=async name=>{const d=await prisma.academicDepartment.create({data:{code:marker+name,name}});departments.push(d.id);return d;};
  const team=(d,u)=>call("/department-staff?departmentId="+d.id,u);
  const appointment=(d,u,admin)=>call("/academic-work/appointments",admin,"POST",{departmentId:d.id,staffId:u.id,responsibility:"HOD"});
  const membership=(d,u,actor)=>call("/department-staff/memberships",actor,"POST",{departmentId:d.id,staffId:u.id,position:"Lecturer"});
  try {
    const admin=await user("ADMIN","admin"), hodA=await user("STAFF","Head A"), hodB=await user("STAFF","Head B"), replacement=await user("STAFF","Successor"), outsider=await user("STAFF","Unassigned"), student=await user("STUDENT","Student");
    const deptA=await department("Dept A"), deptB=await department("Dept B");
    const invalid={name:"Invalid fixture",email:marker+"invalid@example.invalid"};
    assert.equal((await call("/users",admin,"POST",invalid)).status,422);
    assert.equal((await call("/users",admin,"POST",{...invalid,departmentId:crypto.randomUUID()})).status,422);
    await prisma.academicDepartment.update({where:{id:deptB.id},data:{isActive:false}});
    assert.equal((await call("/users",admin,"POST",{...invalid,departmentId:deptB.id})).status,422);
    await prisma.academicDepartment.update({where:{id:deptB.id},data:{isActive:true}});
    assert.equal(await prisma.user.count({where:{email:invalid.email}}),0);
    assert.equal((await call("/users",hodA,"POST",{...invalid,departmentId:deptA.id})).status,403);
    const created=await success(await call("/users",admin,"POST",{name:"Dept member fixture",email:marker+"newstaff@example.invalid",departmentId:deptA.id}));
    const member=created.user; users.push(member.id);
    const login=await success(await call("/auth/staff/login",null,"POST",{email:member.email,password:created.temporaryPassword}));
    const initial=await success(await call("/staff/me",null,"GET",undefined,login.token));
    assert.equal(initial.capabilities.departmentStaff,true);
    assert.equal(initial.capabilities.departmentStudents,false);
    assert.deepEqual(initial.departments.map(d=>d.id),[deptA.id]);
    assert.equal(initial.departments[0].headName,null);
    assert.equal(created.user.departmentMemberships[0].department.id,deptA.id);
    assert.equal(created.user.academicAppointments.length,0);
    const firstAppointment=await success(await appointment(deptA,hodA,admin));
    await success(await appointment(deptB,hodB,admin));
    assert.equal((await membership(deptA,member,hodA)).status,403);
    assert.equal((await membership(deptA,student,admin)).status,422);
    let m=created.user.departmentMemberships[0];
    assert.equal((await membership(deptA,member,admin)).status,409);
    const own=await success(await call("/staff/me",null,"GET",undefined,login.token));
    assert.equal(own.capabilities.departmentStaff,true);assert.equal(own.capabilities.departmentTimetable,true);
    assert.equal(own.capabilities.departmentStudents,false);
    assert.equal(own.departments.find(d=>d.id===deptA.id).headName,hodA.name);
    // Role edits are immediately reflected using the same signed-in token.
    const role=await success(await call("/roles",admin,"POST",{name:marker+" advising",permissions:["advisees.read"]}));roleId=role.id;
    await success(await call("/roles/"+role.id+"/users/"+member.id,admin,"PUT",{}));
    assert.equal((await success(await call("/staff/me",null,"GET",undefined,login.token))).capabilities.advising,true);
    await success(await call("/roles/"+role.id,admin,"PUT",{name:marker+" amended",permissions:[]}));
    assert.equal((await success(await call("/staff/me",null,"GET",undefined,login.token))).capabilities.advising,false);
    const old=m.id;
    assert.equal((await call("/department-staff/memberships/"+old,hodA,"PUT",{position:"New position"})).status,403);
    m=await success(await call("/department-staff/memberships/"+old,admin,"PUT",{position:"Senior lecturer"}));
    assert.notEqual(m.id,old);
    assert.equal((await prisma.departmentStaffMembership.findUnique({where:{id:old}})).endedBy,admin.id);
    assert.equal((await success(await team(deptA,hodA))).team.find(s=>s.id===member.id).membershipPosition,"Senior lecturer");
    const updated=await success(await call("/staff/me",null,"GET",undefined,login.token));assert.equal(updated.capabilities.departmentStaff,true);assert.equal(updated.departments.find(d=>d.id===deptA.id).position,"Senior lecturer");
    const staffList=await success(await team(deptA,hodA));
    assert.deepEqual(staffList.team.map(s=>s.id).sort(),[member.id,hodA.id].sort());
    assert.equal(staffList.team.some(s=>"email" in s || "passwordHash" in s),false);
    assert.equal((await success(await team(deptA,member))).team.length,0);
    assert.equal((await team(deptB,member)).status,403);
    assert.equal((await team(deptA,hodB)).status,403);
    assert.equal((await team(deptA,student)).status,403);
    assert.equal((await team(deptA,null)).status,401);

    const post=(d,u,extra={})=>call("/department-staff/notices",u,"POST",{departmentId:d.id,title:"Semester timetable",body:"Synthetic department-only notice",...extra});
    assert.equal((await post(deptA,member)).status,403);
    assert.equal((await post(deptA,hodB)).status,403);
    assert.equal((await post(deptA,hodA,{timetableFrom:"2026-02-31",timetableThrough:"2026-03-01"})).status,422);
    const from=new Date(Date.now()+86400000).toISOString().slice(0,10), through=new Date(Date.now()+5*86400000).toISOString().slice(0,10);
    const notice=await success(await post(deptA,hodA,{timetableFrom:from,timetableThrough:through}));
    await success(await post(deptB,hodB));
    const visible=await success(await call("/department-staff?departmentId="+deptA.id,null,"GET",undefined,login.token));
    assert.equal(visible.notices.length,1);assert.equal(visible.notices[0].id,notice.id);assert.equal(visible.notices[0].senderName,hodA.name);
    assert.equal(visible.notices[0].senderId,undefined);

    session=await prisma.academicSession.create({data:{name:marker,startsAt:new Date(Date.now()-86400000),endsAt:new Date(Date.now()+20*86400000)}});
    level=await prisma.academicLevel.create({data:{code:marker,name:"Level 1"}});
    for (const [d,h] of [[deptA,hodA],[deptB,hodB]]) {
      const p=await prisma.academicProgramme.create({data:{code:marker+d.name,name:d.name,departmentId:d.id}});programmes.push(p.id);
      const c=await prisma.academicCourse.create({data:{departmentId:d.id,programmeId:p.id,sessionId:session.id,levelId:level.id,semester:1,code:d===deptA?"AA101":"BB101",title:d.name,creditUnits:2,category:"CORE",published:true,createdBy:admin.id}});courses.push(c.id);
      if(d===deptA) {
        assert.equal((await call("/teaching/courses/"+c.id+"/assignments",h,"POST",{staffId:outsider.id})).status,403);
        const choices=(await success(await call("/teaching/workspace",h))).staff;
        assert.equal(choices.some(s=>s.id===hodB.id || s.id===outsider.id),false);
        assert.ok(choices.some(s=>s.id===member.id && s.departmentIds.includes(deptA.id)));
      }
      const a=await success(await call("/teaching/courses/"+c.id+"/assignments",admin,"POST",{staffId:h.id}));
      const start=Date.now()+2*86400000;
      await success(await call("/timetable/meetings",h,"POST",{assignmentId:a.id,startsAt:new Date(start).toISOString(),endsAt:new Date(start+3600000).toISOString(),venue:"Room "+d.name}));
    }
    const interval="?from="+encodeURIComponent(new Date(Date.now()+86400000).toISOString())+"&to="+encodeURIComponent(new Date(Date.now()+6*86400000).toISOString());
    const schedule=await success(await call("/timetable/workspace"+interval,member));assert.equal(schedule.canManage,false);assert.equal(schedule.meetings.length,1);assert.equal(schedule.meetings[0].course.code,"AA101");
    assert.equal((await success(await call("/timetable/workspace"+interval+"&departmentId="+deptB.id,member))).meetings.length,0);
    assert.equal((await call("/department-students?departmentId="+deptA.id,member)).status,403);

    // End the previous appointment and the explicitly separate course assignment.
    await success(await call("/academic-work/appointments/"+firstAppointment.id,admin,"DELETE"));
    assert.equal((await post(deptA,hodA)).status,403);
    assert.equal((await success(await team(deptA,hodA))).department.canManage,false); // remains assigned to own course
    await success(await appointment(deptA,replacement,admin));
    const inherited=await success(await team(deptA,replacement));assert.equal(inherited.department.canManage,true);assert.equal(inherited.notices[0].id,notice.id);
    assert.equal(inherited.notices[0].senderName,hodA.name);
    await success(await call("/department-staff/memberships/"+m.id,admin,"DELETE"));
    assert.equal((await team(deptA,member)).status,403);
    assert.equal((await success(await call("/staff/me",member))).capabilities.departmentStaff,false);
    assert.equal((await success(await call("/timetable/workspace"+interval,member))).meetings.length,0);
    assert.equal((await prisma.departmentStaffMembership.findUnique({where:{id:m.id}})).endedBy,admin.id);
  } finally {
    await prisma.departmentStaffNotice.deleteMany({where:{departmentId:{in:departments}}});
    await prisma.departmentStaffMembership.deleteMany({where:{departmentId:{in:departments}}});
    await prisma.timetableMeeting.deleteMany({where:{assignment:{courseId:{in:courses}}}});
    await prisma.teachingAssignment.deleteMany({where:{courseId:{in:courses}}});
    await prisma.academicCourse.deleteMany({where:{id:{in:courses}}});
    await prisma.academicAppointment.deleteMany({where:{departmentId:{in:departments}}});
    await prisma.academicProgramme.deleteMany({where:{id:{in:programmes}}});
    await prisma.academicDepartment.deleteMany({where:{id:{in:departments}}});
    if(session)await prisma.academicSession.delete({where:{id:session.id}});
    if(level)await prisma.academicLevel.delete({where:{id:level.id}});
    if(roleId) { await prisma.userRoleAssignment.deleteMany({where:{roleId}}); await prisma.accessRole.delete({where:{id:roleId}}); }
    await prisma.auditLog.deleteMany({where:{actorId:{in:users}}});
    await prisma.user.deleteMany({where:{id:{in:users}}});
    await new Promise(resolve=>server.close(resolve)); await prisma.$disconnect();
  }
});
