export const currentAcademicSessionKey = "current_academic_session_id";
export async function readCurrentAcademicSession(database) {
  const row = await database.siteSetting.findUnique({ where: { key: currentAcademicSessionKey }, select: { value:true } });
  if (!row?.value) return null;
  return database.academicSession.findFirst({ where:{id:row.value,isActive:true}, select:{id:true,name:true,startsAt:true,endsAt:true,isActive:true,semesterCount:true} });
}

export const currentAcademicSemesterKey="current_academic_semester";
export const semesterPeriodPrefix="academic_semester_teaching_period:";
export const semesterPeriodKey=(sessionId,semester)=>semesterPeriodPrefix+sessionId+":"+semester;
export async function readSemesterPeriod(database,sessionId,semester){
 const row=await database.siteSetting.findUnique({where:{key:semesterPeriodKey(sessionId,semester)},select:{value:true}});
 try{const value=JSON.parse(row?.value||"null");return value?.startsOn&&value?.endsOn?value:null;}catch{return null;}
}
export async function checkWeeklyPeriod(database,course,rule){
 const period=await readSemesterPeriod(database,course.sessionId,course.semester);
 if(period&&(rule.firstDate<period.startsOn||rule.lastDate>period.endsOn))throw Object.assign(new Error("Choose a teaching period within the configured semester dates in Settings."),{statusCode:422});
}
export async function readCurrentAcademicPeriod(database){
  const [session,row]=await Promise.all([readCurrentAcademicSession(database),database.siteSetting.findUnique({where:{key:currentAcademicSemesterKey},select:{value:true}})]);
  let semester=null;
  try{const value=JSON.parse(row?.value||"null");if(session && value?.sessionId===session.id && [1,2].includes(value.semester))semester=value.semester;}catch{}
  return {session,semester,teachingPeriod:session&&semester?await readSemesterPeriod(database,session.id,semester):null};
}
