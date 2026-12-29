import { normalizedAcademicName, departmentNameKey, allocateInternalCode } from "./academicNames.js";
import { readPublicProgrammeCatalogue } from "./publicProgrammeCatalogue.js";
export const enrolmentInclude = { programme: { include: { department: true } }, session: true, level: true };
export const studentInclude = {
  user: { select: { id: true, name: true, email: true, portalUsername: true, officialEmail: true, isActive: true, mustChangePassword: true, role: true } },
  application: { select: { id: true, applicantId: true, isTest: true, status: true, admissionSource: true, admissionSession: {select:{id:true,name:true}}, fullName: true, dateOfBirth: true, gender: true, nationality: true, studentNumber: true, applicationNumber: true, courseOfInterest: true, admittedAt: true,
    offerResponse: true, acceptanceFeeAmount: true, schoolForms: true, admissionLetters: { orderBy: { version: "desc" }, take: 1 },
    documents: { where: { supersededAt: null }, select: { id: true, type: true, label: true, path: true, reviewStatus: true } },
    payments: { where: { status: "VERIFIED" }, select: { id: true, type: true, amount: true, currency: true, reference: true, status: true, isTest: true, paidAt: true } } } },
  enrolments: { include: enrolmentInclude, orderBy: [{ session: { startsAt: "desc" } }, { id: "desc" }] }
};

export async function studentRecord(database, where, { includeDirectReason = false } = {}) {
  const include = includeDirectReason ? { ...studentInclude, application: { select: { ...studentInclude.application.select, directAdmissionReason: true } } } : studentInclude;
  const record = await database.studentProfile.findUnique({ where, include });
  if (!record || record.user.role !== "STUDENT" || record.application.status !== "ADMITTED" || record.application.applicantId !== record.user.id) throw Object.assign(new Error("The student record is not available. Contact the admissions office."), { statusCode: 404 });
  return record;
}

export function studentProfileData(application) {
  return { userId: application.applicantId, applicationId: application.id, phoneNumber: application.phoneNumber, address: application.permanentAddress || application.address,
    guardianName: application.guardianName, guardianRelationship: application.guardianRelationship, guardianPhone: application.guardianPhone, guardianAddress: application.guardianAddress };
}

// A matching configured programme and 100 Level are required; never guess an ambiguous academic record.
export async function assignEntryAcademicDetails(database, application, profile, actorId) {
  if (!application.admissionSessionId || !application.courseOfInterest) return null;
  const session=await database.academicSession.findUnique({where:{id:application.admissionSessionId},select:{id:true,isActive:true}});
  if(!session?.isActive)return null;
  const [levels,programmes]=await Promise.all([database.academicLevel.findMany({where:{isActive:true},select:{id:true,name:true}}),database.academicProgramme.findMany({where:{isActive:true,department:{isActive:true}},select:{id:true,name:true}})]);
  const entry=levels.filter(row=>normalizedAcademicName(row.name)==="100 level");
  const matches=programmes.filter(row=>normalizedAcademicName(row.name)===normalizedAcademicName(application.courseOfInterest));
  if(entry.length!==1||matches.length!==1)return null;
  return database.studentEnrolment.upsert({where:{studentId_sessionId:{studentId:profile.id,sessionId:session.id}},update:{},create:{studentId:profile.id,sessionId:session.id,programmeId:matches[0].id,levelId:entry[0].id,assignedBy:actorId}});
}

// Department is the sole normal selection. Preserve pre-existing internal programme rows and never guess between genuinely distinct historical programmes.
export async function resolveDepartmentProgramme(database, departmentId, programmeId, actorId) {
  if(programmeId){const programme=await database.academicProgramme.findUnique({where:{id:programmeId},include:{department:true}});return programme?.isActive&&programme.department?.isActive&&(!departmentId||programme.departmentId===departmentId)?programme:null;}
  const department=await database.academicDepartment.findFirst({where:{id:departmentId,isActive:true}});
  if(!department)return null;
  const records=await database.academicProgramme.findMany({where:{departmentId},include:{department:true}});
  const active=records.filter(item=>item.isActive);
  if(active.length===1)return active[0];
  if(active.length>1)throw Object.assign(new Error("This department contains multiple existing study records. Ask the administrator to reconcile them before assigning a new student."),{statusCode:409});
  if(records.length)throw Object.assign(new Error("This department's existing study record is inactive. Ask the administrator to review it."),{statusCode:409});
  const published=await readPublicProgrammeCatalogue(database);
  const matches=published.items.filter(row=>row.isPublished&&departmentNameKey(row.title)===departmentNameKey(department.name));
  const name=matches.length===1?matches[0].title:department.name;
  const programme=await database.academicProgramme.create({data:{departmentId,name,code:await allocateInternalCode(database.academicProgramme,"programmes"),codeGenerated:true},include:{department:true}});
  await database.auditLog.create({data:{actorId,action:"academic.department_study_link.created",targetType:"academic_record",targetId:programme.id}});
  return programme;
}
