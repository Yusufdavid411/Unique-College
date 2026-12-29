import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { allocateInternalCode, reviewPublishedDepartments, departmentNameKey } from "../src/services/academicNames.js";

test("opaque allocator skips a collided code", async()=>{
 const values=[Buffer.alloc(12,1),Buffer.alloc(12,2)];
 const tried=[];
 const result=await allocateInternalCode({findUnique:async({where})=>{tried.push(where.code);return tried.length===1?{id:"existing"}:null;}},"departments",()=>values.shift());
 assert.equal(tried.length,2);assert.notEqual(result,tried[0]);assert.match(result,/^DEP-[0-9A-F]{24}$/);
});
test("published review recognizes existing variants and ambiguous nearby names without guessing links",()=>{
 const existing={id:"one",name:"Department of Medical Laboratory Technology",isActive:false};
 const similar={id:"two",name:"Public Health Services",isActive:true};
 const rows=reviewPublishedDepartments([existing,similar]);
 assert.equal(rows.length,7);
 const medical=rows.find(r=>r.name==="Medical Laboratory Science");
 assert.equal(medical.status,"existing");assert.deepEqual(medical.matches,[existing]);
 assert.equal(departmentNameKey("Medical Laboratory Technician (MLT) ND"),departmentNameKey("Medical Laboratory Science"));
 assert.equal(rows.find(r=>r.name==="Public Health Science").status,"review");
 assert.equal(rows.find(r=>r.planned).name,"Artificial Intelligence in Healthcare System Management");
});
test("academic setup offers optional name-first codes while retaining official course codes", async()=>{
 const admin=await readFile(new URL("../../frontend/src/pages/admin/AdminAcademic.jsx",import.meta.url),"utf8");
 const course=await readFile(new URL("../../frontend/src/components/AcademicWorkspace.jsx",import.meta.url),"utf8");
 assert.match(admin,/<label>Name<input name="name" required[\s\S]+<label>Code \(optional\)<input name="code"/);
 assert.doesNotMatch(admin,/name="code" required/);
 assert.match(admin,/Leave blank if not used/);
 assert.match(admin,/!item.codeGenerated/);
 assert.match(course,/Official course code<input name="code" required/);
});
