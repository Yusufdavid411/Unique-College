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
  const session=sessions.find(item=>item.id===choice.slice(8));
  if(!session||!record.createdAt)return false;
  const created=+new Date(record.createdAt);
  const from=+new Date(session.startsAt.slice(0,10)+"T00:00:00+01:00");
  const through=+new Date(session.endsAt.slice(0,10)+"T00:00:00+01:00")+86400000;
  return created>=from&&created<through;
}
