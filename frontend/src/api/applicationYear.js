const yearFormat = new Intl.DateTimeFormat("en-NG",{year:"numeric",timeZone:"Africa/Lagos"});
export function applicationYear(record){
  if(!record?.createdAt || !Number.isFinite(+new Date(record.createdAt)))return "";
  return yearFormat.format(new Date(record.createdAt));
}
export function applicationYears(records){
  return [...new Set(records.map(applicationYear).filter(Boolean))].sort((a,b)=>Number(b)-Number(a));
}
export const matchesApplicationYear=(record,year)=>!year||applicationYear(record)===String(year);

export function matchesApplicationPeriod(record,choice,sessions) {
  if(!choice)return true;
  if(choice.startsWith("year:"))return matchesApplicationYear(record,choice.slice(5));
  if(!choice.startsWith("session:"))return false;
  const id=choice.slice(8);
  if(id==="unassigned")return !record.admissionSessionId;
  return Boolean(sessions.some(item=>item.id===id)&&record.admissionSessionId===id);
}
