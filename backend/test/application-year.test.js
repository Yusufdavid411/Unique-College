import test from "node:test";
import assert from "node:assert/strict";
import { applicationYear,applicationYears,matchesApplicationYear,matchesApplicationPeriod } from "../../frontend/src/api/applicationYear.js";
import { applicationYearRange } from "../src/services/applicationBulkNotifications.js";
test("legacy registration year uses Nigeria dates; academic session uses exact recorded intake",()=>{
 const before={createdAt:"2026-12-31T22:59:59Z"}, after={createdAt:"2026-12-31T23:00:00Z"};
 assert.equal(applicationYear(before),"2026");assert.equal(applicationYear(after),"2027");
 assert.deepEqual(applicationYears([before,after,before]),["2027","2026"]);
 assert.equal(matchesApplicationYear(before,"2027"),false);assert.equal(matchesApplicationYear(after,"2027"),true);
 assert.deepEqual(applicationYearRange(2027),{createdAt:{gte:new Date("2026-12-31T23:00:00Z"),lt:new Date("2027-12-31T23:00:00Z")}});
 assert.deepEqual(applicationYearRange(undefined),{});
 const sessions=[{id:"fixture",startsAt:"2026-09-01T00:00:00Z",endsAt:"2027-08-31T00:00:00Z"}];
 assert.equal(matchesApplicationPeriod(after,"session:fixture",sessions),false);
 assert.equal(matchesApplicationPeriod({...after,admissionSessionId:"fixture"},"session:fixture",sessions),true);
 assert.equal(matchesApplicationPeriod(after,"session:unassigned",sessions),true);
 assert.equal(matchesApplicationPeriod({...after,admissionSessionId:"fixture"},"session:unassigned",sessions),false);
 assert.equal(matchesApplicationPeriod({createdAt:"2025-01-01T00:00:00Z",admissionSessionId:"fixture"},"session:fixture",sessions),true);
 assert.equal(matchesApplicationPeriod({createdAt:"2027-08-31T23:00:00Z"},"session:fixture",sessions),false);
});

test("application and screening filter offers one academic-session chooser without overlapping calendar-year options", async () => {
 const {readFile}=await import("node:fs/promises");
 const source=await readFile(new URL("../../frontend/src/components/ApplicationPeriodFilter.jsx",import.meta.url),"utf8");
 assert.match(source,/Application academic session/);
 assert.match(source,/All applications/);
 assert.match(source,/Not assigned to a session/);
 assert.match(source,/Manage academic sessions/);
 assert.doesNotMatch(source,/optgroup label="Registration year"|All registration dates|Application year or session/);
});
