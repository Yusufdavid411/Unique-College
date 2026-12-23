import test from "node:test";
import assert from "node:assert/strict";
import { checkRoomAllocation, checkRoomUpdate, eligibleHostelEnrolment, roomInventory } from "../src/services/hostelManagement.js";
import { buildCohortRows, reportFilters, reportingScope } from "../src/services/institutionalReports.js";

test("hostel eligibility is confirmed active admission, room capacity and closure are enforced", () => {
  assert.equal(eligibleHostelEnrolment.status, "CONFIRMED");
  assert.equal(eligibleHostelEnrolment.student.application.status, "ADMITTED");
  assert.equal(eligibleHostelEnrolment.student.application.isTest, false);
  const room = { isActive: true, capacity: 2, hostel: { isActive: true } };
  assert.doesNotThrow(() => checkRoomAllocation(room, 1));
  assert.throws(() => checkRoomAllocation(room, 2), /no available/);
  assert.throws(() => checkRoomAllocation({ ...room, hostel: { isActive: false } }, 0), /active hostel/);
  assert.throws(() => checkRoomUpdate(room, { capacity: 1 }, 2), /below/);
  assert.throws(() => checkRoomUpdate(room, { isActive: false }, 1), /End all/);
  assert.doesNotThrow(() => checkRoomUpdate(room, { capacity: 2, isActive: true }, 2));
  assert.deepEqual(roomInventory({ id: "r", capacity: 4, _count: { allocations: 3 } }), { id: "r", capacity: 4, occupied: 3, available: 1 });
});

test("report access does not rely on broad permissions and requires live appointment scope", async () => {
  const calls = [];
  const db = { academicAppointment: { findMany: async (query) => { calls.push(query); return [{ departmentId: "A" }, { departmentId: "A" }]; } } };
  assert.deepEqual(await reportingScope(db, { role: "ADMIN", isActive: true }), { admin: true, departmentIds: null });
  await assert.rejects(() => reportingScope(db, { role: "STUDENT", isActive: true, permissions: ["analytics.read"] }), { statusCode: 403 });
  assert.deepEqual(await reportingScope(db, { role: "STAFF", isActive: true, id: "staff" }), { admin: false, departmentIds: ["A"] });
  assert.equal(calls[0].where.responsibility, "HOD"); assert.equal(calls[0].where.isActive, true);
  await assert.rejects(() => reportingScope({ academicAppointment: { findMany: async () => [] } }, { role: "STAFF", isActive: true }), { statusCode: 403 });
});
test("report filter cannot expand HOD scope or mismatch programme and department", () => {
  const scope = { admin: false, departmentIds: ["A"] };
  const options = { departments: [{ id: "A", name: "A" }], programmes: [{ id: "PA", name: "Programme A", departmentId: "A" }], sessions: [{ id: "S" }], levels: [{ id: "L", name: "Level" }] };
  const filtered = reportFilters(scope, options, { sessionId: "S" });
  assert.deepEqual(filtered.enrolmentWhere.programmeId, { in: ["PA"] });
  assert.deepEqual(filtered.courseWhere.departmentId, { in: ["A"] });
  assert.equal(filtered.enrolmentWhere.student.application.isTest, false);
  assert.throws(() => reportFilters(scope, options, { sessionId: "S", departmentId: "B" }), { statusCode: 403 });
  assert.throws(() => reportFilters(scope, options, { sessionId: "S", programmeId: "PB" }), { statusCode: 403 });
  assert.throws(() => reportFilters(scope, options, { sessionId: "X" }), { statusCode: 422 });
  const rows = buildCohortRows([{ programmeId: "PA", levelId: "L", status: "CONFIRMED", _count: { _all: 2 } }, { programmeId: "PA", levelId: "L", status: "ASSIGNED", _count: { _all: 1 } }], options);
  assert.deepEqual(rows.map(({ enrolments, confirmed, unconfirmed }) => ({ enrolments, confirmed, unconfirmed })), [{ enrolments: 3, confirmed: 2, unconfirmed: 1 }]);
});
