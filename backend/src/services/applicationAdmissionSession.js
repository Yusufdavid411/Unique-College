import { z } from "zod";
import { Prisma } from "@prisma/client";

export const admissionSessionAssignmentSchema = z.object({
  sessionId: z.string().uuid(),
  updatedAt: z.string().datetime(),
  confirmed: z.literal(true)
}).strict();

function lockReason(application) {
  if (application.isTest || application.admissionSource !== "APPLICATION") return "Only normal applicant records can be classified here.";
  // One-time classification of missing legacy metadata does not rewrite the
  // underlying decision, payment evidence, enrolment or applicant account.
  if (!application.admissionSessionId) return null;
  if (!["DRAFT", "PENDING", "SUBMITTED", "RETURNED", "REVIEWED"].includes(application.status)
    || application.payments?.length || application.offerIssuedAt || application.admittedAt
    || application.screeningAt || application.screeningResultAt
    || (application.screeningStatus && application.screeningStatus !== "NOT_SCHEDULED")
    || application.admissionLetters?.length
    || application.statusHistory?.some(event => ["SCREENING_SCHEDULE","SCREENING_RESULT"].includes(event.kind) || ["ACCEPTED","ADMITTED","REJECTED","INTERVIEW_SCHEDULED"].includes(event.toStatus))) return "This assigned intake is locked because payment, screening or admission history exists.";
  return null;
}

export function admissionSessionFields(application) {
  const reason = lockReason(application);
  return { admissionSessionId: application.admissionSessionId ?? null, canAssignAdmissionSession: !reason, admissionSessionLockReason: reason };
}

const fail = (message,statusCode=409) => Object.assign(new Error(message),{statusCode});

export async function assignAdmissionSession(database,id,input,actor) {
  if (actor.role !== "ADMIN") throw fail("Administrator access required.",403);
  return database.$transaction(async tx => {
    // This also serialises against the existing bulk notification recipient locks.
    await tx.$queryRaw`SELECT id FROM applications WHERE id = ${id} FOR UPDATE`;
    const application = await tx.application.findUnique({where:{id},include:{
      payments:{select:{id:true}},admissionLetters:{take:1,select:{id:true}},
      statusHistory:{where:{OR:[{kind:{in:["SCREENING_SCHEDULE","SCREENING_RESULT"]}},{toStatus:{in:["ACCEPTED","ADMITTED","REJECTED","INTERVIEW_SCHEDULED"]}}]},take:1,select:{id:true,kind:true,toStatus:true}}
    }});
    if (!application || application.admissionSource !== "APPLICATION" || application.isTest) throw fail("Application not found.",404);
    if (application.updatedAt.toISOString() !== new Date(input.updatedAt).toISOString()) throw fail("Application changed. Refresh and review the intake before saving.");
    const target = await tx.academicSession.findUnique({where:{id:input.sessionId},select:{id:true}});
    if (!target) throw fail("Choose a configured academic session.",422);
    if (application.admissionSessionId === input.sessionId) return {...admissionSessionFields(application),updatedAt:application.updatedAt};
    const reason=lockReason(application);
    if (reason || (application.admissionSessionId && application.statusHistory.length)) throw fail(reason || "This assigned intake has historical screening or admission decisions and cannot be changed.");
    const changed=await tx.application.update({where:{id},data:{admissionSessionId:target.id},select:{updatedAt:true}});
    await tx.auditLog.create({data:{actorId:actor.id,action:`application.admission_session:${application.admissionSessionId || "unassigned"}:${target.id}`,targetType:"application",targetId:id}});
    return {...admissionSessionFields({...application,admissionSessionId:target.id}),updatedAt:changed.updatedAt};
  },{isolationLevel:"Serializable"});
}

export const bulkAdmissionSessionSchema = z.object({
  sessionId:z.string().uuid(), confirmed:z.literal(true),
  applications:z.array(z.object({id:z.string().uuid(),updatedAt:z.string().datetime()}).strict()).min(1).max(100)
}).strict().refine(input=>new Set(input.applications.map(row=>row.id)).size===input.applications.length,"Choose each application only once.");

export async function assignBulkAdmissionSession(database,input,actor) {
  if(actor.role!=="ADMIN")throw fail("Administrator access required.",403);
  return database.$transaction(async tx=>{
    const ids=input.applications.map(row=>row.id);
    await tx.$queryRaw`SELECT id FROM applications WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const target=await tx.academicSession.findUnique({where:{id:input.sessionId},select:{id:true}});
    if(!target)throw fail("Choose a configured academic session.",422);
    const records=await tx.application.findMany({where:{id:{in:ids}},select:{id:true,updatedAt:true,admissionSessionId:true,isTest:true,admissionSource:true}});
    const versions=new Map(input.applications.map(row=>[row.id,new Date(row.updatedAt).toISOString()]));
    if(records.length!==ids.length || records.some(row=>row.isTest || row.admissionSource!=="APPLICATION" || row.admissionSessionId || row.updatedAt.toISOString()!==versions.get(row.id)))throw fail("Selected records changed or are not unassigned normal applications. Refresh and confirm the selection again.");
    const changed=await tx.application.updateMany({where:{id:{in:ids},admissionSessionId:null},data:{admissionSessionId:target.id}});
    if(changed.count!==ids.length)throw fail("Selected records changed. No classifications were saved.");
    await tx.auditLog.createMany({data:ids.map(id=>({actorId:actor.id,action:`application.admission_session:unassigned:${target.id}`,targetType:"application",targetId:id}))});
    return {assigned:changed.count,admissionSessionId:target.id};
  },{isolationLevel:"Serializable"});
}
