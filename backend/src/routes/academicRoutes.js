import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requirePermission, requireAnyPermission } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { auditedMutation } from "../services/audit.js";
import { ok } from "../utils/apiResponse.js";
import { allocateInternalCode, departmentNameKey, normalizedAcademicName, publishedDepartmentNames, reviewPublishedDepartments } from "../services/academicNames.js";

const router = Router();
const code = z.string().trim().min(1).max(30).transform((value) => value.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9/_-]+$/));
const optionalCode = z.preprocess(value => typeof value === "string" && !value.trim() ? null : value, z.union([code,z.null()]).optional());
const name = z.string().trim().min(2).max(200);
const types = {
  departments: { model: "academicDepartment", schema: z.object({ code: optionalCode, name }).strict() },
  programmes: { model: "academicProgramme", schema: z.object({ code: optionalCode, name, departmentId: z.string().uuid() }).strict() },
  sessions: { model: "academicSession", schema: z.object({ name, startsAt: z.coerce.date(), endsAt: z.coerce.date() }).strict().refine((value) => value.endsAt > value.startsAt, { path: ["endsAt"], message: "Session end date must follow its start date" }) },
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
    const data=z.object({isActive:z.boolean()}).strict().parse(req.body);
    ok(res,await auditedMutation(prisma,{actorId:req.user.id,action:`academic.${type}.${data.isActive?"enabled":"disabled"}`,targetType:"academic_record",targetId:id},database=>database[types[type].model].update({where:{id},data})),"Availability updated. Existing records are retained.");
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
export default router;
