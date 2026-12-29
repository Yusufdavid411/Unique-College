import test from "node:test";
import assert from "node:assert/strict";
import { applicationYear,applicationYears,matchesApplicationYear,matchesApplicationPeriod } from "../../frontend/src/api/applicationYear.js";
import { applicationYearRange } from "../src/services/applicationBulkNotifications.js";
test("application year uses Nigeria registration date consistently across views and bulk reminders",()=>{
 const before={createdAt:"2026-12-31T22:59:59Z"}, after={createdAt:"2026-12-31T23:00:00Z"};
 assert.equal(applicationYear(before),"2026");assert.equal(applicationYear(after),"2027");
 assert.deepEqual(applicationYears([before,after,before]),["2027","2026"]);
 assert.equal(matchesApplicationYear(before,"2027"),false);assert.equal(matchesApplicationYear(after,"2027"),true);
 assert.deepEqual(applicationYearRange(2027),{createdAt:{gte:new Date("2026-12-31T23:00:00Z"),lt:new Date("2027-12-31T23:00:00Z")}});
 assert.deepEqual(applicationYearRange(undefined),{});
 const sessions=[{id:"fixture",startsAt:"2026-09-01T00:00:00Z",endsAt:"2027-08-31T00:00:00Z"}];
 assert.equal(matchesApplicationPeriod(after,"session:fixture",sessions),true);
 assert.equal(matchesApplicationPeriod({createdAt:"2027-08-31T23:00:00Z"},"session:fixture",sessions),false);
});
