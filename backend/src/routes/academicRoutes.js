import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireAnyPermission, requireRole } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { auditedMutation } from "../services/audit.js";
import { ok } from "../utils/apiResponse.js";
import { allocateInternalCode, departmentNameKey, normalizedAcademicName, publishedDepartmentNames, reviewPublishedDepartments } from "../services/academicNames.js";

import { currentAcademicSessionKey, currentAcademicSemesterKey, readCurrentAcademicSession, readCurrentAcademicPeriod, readSemesterPeriod,semesterPeriodKey } from "../services/currentAcademicSession.js";

const router = Router();
const code = z.string().trim().min(1).max(30).transform((value) => value.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9/_-]+$/));
const optionalCode = z.preprocess(value => typeof value === "string" && !value.trim() ? null : value, z.union([code,z.null()]).optional());
const name = z.string().trim().min(2).max(200);
const types = {
  departments: { model: "academicDepartment", schema: z.object({ code: optionalCode, name }).strict() },
  programmes: { model: "academicProgramme", schema: z.object({ code: optionalCode, name, departmentId: z.string().uuid() }).strict() },
  sessions: { model: "academicSession", schema: z.object({ name:name.optional(), startsAt: z.coerce.date(), endsAt: z.coerce.date(), semesterCount:z.coerce.number().int().min(1).max(2).default(2) }).strict().refine((value) => value.endsAt > value.startsAt, { path: ["endsAt"], message: "Session end date must follow its start date" }).transform(value=>{const first=value.startsAt.getUTCFullYear(),last=value.endsAt.getUTCFullYear();return {...value,name:value.name||(first===last?String(first):`${first}/${last}`)};}) },
  levels: { model: "academicLevel", schema: z.object({ code: optionalCode, name }).strict() }
};
const serial = { isolationLevel: "Serializable", timeout: 15000 };
const staleRecord = () => Object.assign(new Error("The academic record changed. Refresh before editing again."), { statusCode:409 });
const registrationConflict = () => Object.assign(new Error("A record with this name already exists. Existing records are retained."), { statusCode:409 });
// Retry only database serialization/collision errors. Validation and authorization
// failures are never retried, and legacy supplied codes retain normal uniqueness.
async function withRecordRetry(operation, generated) {
  for (let attempt=0; ; attempt++) {
    try { return await operation(); }
    catch(error) {
      if (attempt>=3 || !(error.code==="P2034" || (generated && error.code==="P2002"))) throw error;
    }
  }
}
router.use(requireAuth, (req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.get("/semester-period",requireRole("ADMIN","STAFF"),asyncHandler(async(req,res)=>{
  const {sessionId,semester}=z.object({sessionId:z.string().uuid(),semester:z.coerce.number().int().min(1).max(2)}).strict().parse(req.query);
  ok(res,{teachingPeriod:await readSemesterPeriod(prisma,sessionId,semester)});
}));
router.get("/current-session", requireRole("ADMIN","STAFF"), asyncHandler(async (req,res) => {
  ok(res,await readCurrentAcademicPeriod(prisma));
}));
router.put("/current-session", requireRole("ADMIN"), requirePermission("academic.manage"), asyncHandler(async (req,res) => {
  const {sessionId,semester,teachingPeriod} = z.object({sessionId:z.string().uuid(),semester:z.union([z.literal(1),z.literal(2),z.null()]).optional(),teachingPeriod:z.object({startsOn:z.string().date(),endsOn:z.string().date()}).strict().optional()}).strict().refine(value=>!value.teachingPeriod||Boolean(value.semester),"Select a semester before configuring teaching dates.").parse(req.body);
  const invalidPeriod=message=>Object.assign(new Error(message),{statusCode:422});
  const session = await auditedMutation(prisma,{actorId:req.user.id,action:"academic.current_session_changed",targetType:"academic_session",targetId:sessionId},async database=>{
    const selected=await database.academicSession.findFirst({where:{id:sessionId,isActive:true},select:{id:true,name:true,startsAt:true,endsAt:true,isActive:true,semesterCount:true}});
    if(!selected) throw Object.assign(new Error("Choose an active academic session."),{statusCode:422});
    if(semester && semester>selected.semesterCount)throw invalidPeriod("That semester is not available in the selected session.");
    if(teachingPeriod){
      const {startsOn,endsOn}=teachingPeriod;
      if(startsOn>endsOn||startsOn<selected.startsAt.toISOString().slice(0,10)||endsOn>selected.endsAt.toISOString().slice(0,10))throw invalidPeriod("Teaching dates must be within the session.");
      const other=await readSemesterPeriod(database,sessionId,semester===1?2:1);
      if(other&&(semester===1?endsOn>=other.startsOn:startsOn<=other.endsOn))throw invalidPeriod("First and second semester teaching dates must not overlap.");
      const from=new Date(startsOn+"T00:00:00+01:00"), through=new Date(new Date(endsOn+"T00:00:00+01:00").getTime()+86400000);
      if(await database.timetableMeeting.count({where:{cancelledAt:null,weeklyEntryId:{not:null},startsAt:{gt:new Date()},assignment:{course:{sessionId,semester}},OR:[{startsAt:{lt:from}},{endsAt:{gt:through}}]}}))throw Object.assign(new Error("Published future classes fall outside these dates. Revise the timetable before shortening its teaching period."),{statusCode:409});
      const key=semesterPeriodKey(sessionId,semester),value=JSON.stringify({startsOn,endsOn});
      await database.siteSetting.upsert({where:{key},create:{key,value,group:"academic"},update:{value,group:"academic"}});
    }
    await database.siteSetting.upsert({where:{key:currentAcademicSessionKey},update:{value:sessionId,group:"academic"},create:{key:currentAcademicSessionKey,value:sessionId,group:"academic"}});
    if(semester!==undefined)await database.siteSetting.upsert({where:{key:currentAcademicSemesterKey},update:{value:JSON.stringify({sessionId,semester}),group:"academic"},create:{key:currentAcademicSemesterKey,value:JSON.stringify({sessionId,semester}),group:"academic"}});
    return selected;
  },serial);
  ok(res,await readCurrentAcademicPeriod(prisma),"Current academic period saved. Existing academic records are unchanged.");
}));
router.get("/options", requireAnyPermission("students.read", "academic.manage"), asyncHandler(async (req, res) => {
  const [departments, programmes, sessions, levels] = await prisma.$transaction([
    prisma.academicDepartment.findMany({ orderBy: { name: "asc" }, take: 1000 }),
    prisma.academicProgramme.findMany({ include: { department: true }, orderBy: { name: "asc" }, take: 1000 }),
    prisma.academicSession.findMany({ orderBy: { startsAt: "desc" }, take: 1000 }),
    prisma.academicLevel.findMany({ orderBy: { name: "asc" }, take: 1000 })
  ]);
  ok(res, { departments, programmes, sessions, levels });
}));
router.get("/departments/published-candidates", requirePermission("academic.manage"), asyncHandler(async (req,res) => {
  const records=await prisma.academicDepartment.findMany({select:{ id:true,name:true,isActive:true }});
  ok(res, reviewPublishedDepartments(records));
}));
router.post("/departments/initialize-published", requirePermission("academic.manage"), asyncHandler(async (req,res) => {
  const { names }=z.object({ names:z.array(z.enum(publishedDepartmentNames)).min(1).max(publishedDepartmentNames.length).refine(values=>new Set(values).size===values.length,"Choose each department once.") }).strict().parse(req.body);
  const result=await withRecordRetry(()=>prisma.$transaction(async database=>{
    const records=await database.academicDepartment.findMany({select:{ id:true,name:true,isActive:true }});
    const reviewed=reviewPublishedDepartments(records).filter(row=>names.includes(row.name));
    const created=[],skipped=[];
    for(const row of reviewed){
      if(row.status!=="missing"){skipped.push(row);continue;}
      const preferred = row.preferredCode && !await database.academicDepartment.findFirst({where:{code:{equals:row.preferredCode,mode:"insensitive"}},select:{id:true}}) ? row.preferredCode : null;
      const code=preferred || await allocateInternalCode(database.academicDepartment,"departments");
      const record=await database.academicDepartment.create({data:{name:row.name,code,codeGenerated:!preferred,isActive:!row.planned},select:{id:true,name:true,isActive:true}});
      await database.auditLog.create({data:{actorId:req.user.id,action:"academic.departments.created",targetType:"academic_record",targetId:record.id}});
      created.push(record);
    }
    return {created,skipped};
  },serial),true);
  ok(res,result,"Published department names reviewed; only missing, unambiguous records were added.");
}));
router.post("/:type", requirePermission("academic.manage"), asyncHandler(async (req, res) => {
  const type = z.enum(["departments", "programmes", "sessions", "levels"]).parse(req.params.type);
  const specification = types[type];
  const data = specification.schema.parse(req.body);
  const generated=type!=="sessions" && !data.code;
  const result = await withRecordRetry(()=>auditedMutation(prisma, { actorId: req.user.id, action: `academic.${type}.created`, targetType: "academic_record" }, async (database) => {
    if (type === "programmes") {
      const department = await database.academicDepartment.findUnique({ where: { id: data.departmentId } });
      if (!department?.isActive) throw Object.assign(new Error("Select an active department."), { statusCode: 422 });
    }
    const model=database[specification.model];
    if(type!=="sessions"){
      const records=await model.findMany({where:type==="programmes"?{departmentId:data.departmentId}:{},select:{name:true}});
      const key=type==="departments"?departmentNameKey:normalizedAcademicName;
      if(records.some(row=>key(row.name)===key(data.name)))throw registrationConflict();
    }
    if(type!=="sessions" && !generated && await model.findFirst({where:{code:{equals:data.code,mode:"insensitive"}},select:{id:true}}))throw Object.assign(new Error("This code is already used. Choose another or leave it blank."),{statusCode:409});
    const recordData=generated?{...data,code:await allocateInternalCode(model,type),codeGenerated:true}:data;
    return model.create({ data:recordData });
  }, serial),generated);
  ok(res, result, "Academic record created.");
}));
router.patch("/:type/:id", requirePermission("academic.manage"), asyncHandler(async (req, res) => {
  const type = z.enum(["departments", "programmes", "sessions", "levels"]).parse(req.params.type);
  const id = z.string().uuid().parse(req.params.id);
  if(type==="sessions"){
    const expectedSchema=z.object({name,startsAt:z.coerce.date(),endsAt:z.coerce.date(),semesterCount:z.number().int().min(1).max(2)}).strict();
    const input=z.object({isActive:z.boolean().optional(),semesterCount:z.coerce.number().int().min(1).max(2).optional(),name:name.optional(),startsAt:z.coerce.date().optional(),endsAt:z.coerce.date().optional(),expected:expectedSchema.optional()}).strict()
      .refine(v=>v.isActive!==undefined||v.semesterCount!==undefined||v.name!==undefined||v.startsAt!==undefined||v.endsAt!==undefined,"Choose an update.")
      .refine(v=>!([v.name,v.startsAt,v.endsAt].some(x=>x!==undefined))||Boolean(v.expected),"Refresh and review the session before editing.").parse(req.body);
    const {expected,...data}=input;
    ok(res,await auditedMutation(prisma,{actorId:req.user.id,action:`academic.sessions.${expected?"edited":data.semesterCount!==undefined?"semester_count_updated":data.isActive?"enabled":"disabled"}`,targetType:"academic_record",targetId:id},async database=>{
      const existing=await database.academicSession.findUnique({where:{id}});
      if(!existing)throw Object.assign(new Error("Academic session not found."),{statusCode:404});
      if(expected&&(expected.name!==existing.name||+expected.startsAt!==+existing.startsAt||+expected.endsAt!==+existing.endsAt||expected.semesterCount!==existing.semesterCount))throw staleRecord();
      if(data.isActive===false && (await readCurrentAcademicSession(database))?.id===id)throw Object.assign(new Error("Choose another current academic session before disabling this one."),{statusCode:409});
      if(data.name&&data.name!==existing.name&&await database.academicSession.findFirst({where:{id:{not:id},name:{equals:data.name,mode:"insensitive"}},select:{id:true}}))throw registrationConflict();
      const starts=data.startsAt||existing.startsAt,ends=data.endsAt||existing.endsAt;
      if(+ends<=+starts)throw Object.assign(new Error("Session end date must follow its start date."),{statusCode:422});
      if((data.startsAt&&+data.startsAt!==+existing.startsAt)||(data.endsAt&&+data.endsAt!==+existing.endsAt)){
        const startDay=starts.toISOString().slice(0,10),endDay=ends.toISOString().slice(0,10);
        for(const semester of [1,2]){
          const period=await readSemesterPeriod(database,id,semester);
          if(period&&(period.startsOn<startDay||period.endsOn>endDay))throw Object.assign(new Error("These dates exclude an existing semester teaching period. Adjust that period first."),{statusCode:409});
        }
        const startTime=new Date(startDay+"T00:00:00+01:00"),endExclusive=new Date(+new Date(endDay+"T00:00:00+01:00")+86400000);
        const [weekly,dated]=await Promise.all([
          database.weeklyTimetableEntry.findFirst({where:{assignment:{course:{sessionId:id}},OR:[{firstDate:{lt:startDay}},{lastDate:{gt:endDay}}]},select:{id:true}}),
          database.timetableMeeting.findFirst({where:{assignment:{course:{sessionId:id}},OR:[{startsAt:{lt:startTime}},{endsAt:{gt:endExclusive}}]},select:{id:true}})
        ]);
        if(weekly||dated)throw Object.assign(new Error("These dates would exclude existing timetable records. Preserve the original academic history."),{statusCode:409});
      }
      if(data.semesterCount===1){
        const current=await readCurrentAcademicPeriod(database);
        const counts=await Promise.all([database.academicCourse.count({where:{sessionId:id,semester:2}}),database.courseRegistrationWindow.count({where:{sessionId:id,semester:2}}),database.schoolFeeSchedule.count({where:{sessionId:id,semester:2}})]);
        if(counts.some(Boolean)||(current.session?.id===id&&current.semester===2)||await readSemesterPeriod(database,id,2))throw Object.assign(new Error("Second semester already has configuration or records. Keep both semesters to preserve the academic history."),{statusCode:409});
      }
      return database.academicSession.update({where:{id},data});
    },serial),"Academic session updated. Existing records are retained.");
    return;
  }
  const input=z.object({isActive:z.boolean().optional(),name:name.optional(),code:optionalCode,revision:z.number().int().nonnegative().optional()}).strict()
    .refine(value=>value.isActive!==undefined || value.name!==undefined || value.code!==undefined,"Choose an update.")
    .refine(value=>value.name===undefined && value.code===undefined || value.revision!==undefined,"Refresh the record before editing its name or code.").parse(req.body);
  const edits=input.name!==undefined || input.code!==undefined;
  const result=await withRecordRetry(()=>auditedMutation(prisma,{
    actorId:req.user.id,action:edits?`academic.${type}.edited`:`academic.${type}.${input.isActive?"enabled":"disabled"}`,targetType:"academic_record",targetId:id
  },async database=>{
    const model=database[types[type].model];
    const current=await model.findUnique({where:{id}});
    if(!current)throw Object.assign(new Error("Academic record not found."),{statusCode:404});
    if(input.revision!==undefined && input.revision!==current.revision)throw staleRecord();
    const data={revision:{increment:1}};
    if(input.isActive!==undefined)data.isActive=input.isActive;
    if(input.name!==undefined && input.name!==current.name){
      const records=await model.findMany({where:{id:{not:id},...(type==="programmes"?{departmentId:current.departmentId}:{})},select:{name:true}});
      const key=type==="departments"?departmentNameKey:normalizedAcademicName;
      if(records.some(row=>key(row.name)===key(input.name)))throw registrationConflict();
      data.name=input.name;
    }
    if(input.code!==undefined){
      if(input.code===null){
        if(!current.codeGenerated){data.code=await allocateInternalCode(model,type);data.codeGenerated=true;}
      }else{
        if(await model.findFirst({where:{id:{not:id},code:{equals:input.code,mode:"insensitive"}},select:{id:true}}))throw Object.assign(new Error("This code is already used. Choose another or leave it blank."),{statusCode:409});
        data.code=input.code;data.codeGenerated=false;
      }
    }
    return model.update({where:{id},data});
  },serial),input.code===null);
  ok(res,result,"Academic record updated. Existing links and assignments are retained.");
}));
// Historical records are never cascaded. Even ended appointments, notices and
// duties protect a department. Foreign keys also enforce this under concurrent writes.
router.delete("/departments/:id", requireRole("ADMIN"), requirePermission("academic.manage"), asyncHandler(async (req,res) => {
  const id = z.string().uuid().parse(req.params.id);
  const { revision } = z.object({ revision: z.number().int().nonnegative() }).strict().parse(req.body);
  const deleted = await auditedMutation(prisma, { actorId:req.user.id, action:"academic.departments.deleted", targetType:"academic_record", targetId:id }, async database => {
    const current = await database.academicDepartment.findUnique({ where:{id}, include:{_count:{select:{programmes:true,appointments:true,staffMemberships:true,staffDuties:true,staffNotices:true,courses:true}}} });
    if (!current) throw Object.assign(new Error("Department not found."),{statusCode:404});
    if (current.revision !== revision) throw staleRecord();
    if (Object.values(current._count).some(Boolean)) throw Object.assign(new Error("This department has linked academic or staff records. Disable it instead to preserve its history."), {statusCode:409});
    return database.academicDepartment.delete({where:{id},select:{id:true}});
  },serial);
  ok(res,deleted,"Unused department deleted. Website course descriptions and other school records are unchanged.");
}));
export default router;
