import { randomBytes } from "node:crypto";

// 29 December 2026: David confirmed the seven existing public Courses are the
// department defaults. The first three use the school's published HOD names;
// remaining names retain the catalogue's disciplines without qualification labels.
// The AI programme is advertised "Effective Next Year" and remains inactive
// until the school approves activation. No staff or programme links are inferred.
export const publishedDepartmentDefaults = [
  { name:"Community Health Science", isActive:true, preferredCode:"CHEW", aliases:["Community Health", "Community Health Sciences", "Community Health Extension Worker", "Community Health Extension Workers", "Community Health Extension Workers (CHEW) ND", "Community Health Extension Workers (CHEW)", "CHEW", "CHS"] },
  { name:"Pharmacy Department", isActive:true, aliases:["Pharmacy", "Pharmacy Technician", "Pharmacy Technician ND", "Pharmacy Technology", "Pharmacy Tech", "Pharm"] },
  { name:"Medical Laboratory Science", isActive:true, preferredCode:"MLT", aliases:["Medical Laboratory Sciences", "Medical Laboratory Technology", "Medical Laboratory Technician", "Medical Laboratory Technician (MLT)", "Medical Laboratory Technician (MLT) ND", "Medical Laboratory Technician ND", "Medical Lab Science", "Medical Lab Technology", "MLT", "MLS"] },
  { name:"Health Information Management", isActive:true, preferredCode:"HIM", aliases:["Health Information Management (HIM)", "Health Information Management (HIM) ND", "Health Information Management ND", "HIM"] },
  { name:"Public Health Science", isActive:true, aliases:["Public Health", "Public Health Sciences", "Public Health Science ND"] },
  { name:"Health Promotion Science", isActive:true, aliases:["Health Promotion", "Health Promotion Sciences", "Health Promotion Science ND"] },
  { name:"Artificial Intelligence in Healthcare System Management", isActive:false, aliases:["Artificial Intelligence in Healthcare Systems Management", "AI in Healthcare System Management", "AI in Healthcare Systems Management", "Artificial Intelligence in Healthcare", "AI Healthcare"] }
];
export const publishedDepartmentNames = publishedDepartmentDefaults.map(row => row.name);

export const normalizedAcademicName = value => value.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("en");
export const rawDepartmentNameKey = name => normalizedAcademicName(name).replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/^(?:department|dept) of\s+/u,"").replace(/\s+(?:department|dept)$/u,"").trim();
export const departmentNameKey = name => {
  const key=rawDepartmentNameKey(name);
  const match=publishedDepartmentDefaults.find(row=>[row.name,...row.aliases].some(value=>rawDepartmentNameKey(value)===key));
  return match?rawDepartmentNameKey(match.name):key;
};
const identifierPrefixes = { departments:"DEP", programmes:"PRG", levels:"LVL" };

export async function allocateInternalCode(model, type, bytes = randomBytes) {
  const prefix = identifierPrefixes[type];
  if (!prefix) throw new Error("No automatic code for this academic record type.");
  for (let attempt=0; attempt<5; attempt++) {
    const code = prefix + "-" + bytes(12).toString("hex").toUpperCase();
    if (!await model.findUnique({ where: { code }, select: { id:true } })) return code;
  }
  throw Object.assign(new Error("Could not allocate an internal identifier. Please retry."), { statusCode:409 });
}
const tokenize = name => rawDepartmentNameKey(name).split(" ").filter(Boolean);
function possiblySimilar(a,b) {
  const left=tokenize(a), right=tokenize(b);
  if (!left.length || !right.length) return false;
  const acronym = tokens => tokens.map(word=>word[0]).join("");
  return left.every(token=>right.includes(token)) || right.every(token=>left.includes(token)) ||
    (left.length>1 && right.length===1 && acronym(left)===right[0]) ||
    (right.length>1 && left.length===1 && acronym(right)===left[0]);
}

export function reviewPublishedDepartments(records) {
  return publishedDepartmentDefaults.map(({name,isActive,aliases,preferredCode}) => {
    const exact = records.filter(row => departmentNameKey(row.name)===departmentNameKey(name));
    const possible = exact.length ? [] : records.filter(row => [name,...aliases].some(alias=>possiblySimilar(alias,row.name)));
    return { name, planned:!isActive, preferredCode:preferredCode||null, status:exact.length ? "existing" : possible.length ? "review" : "missing", matches:(exact.length ? exact : possible).map(({id,name,isActive})=>({id,name,isActive})) };
  });
}
