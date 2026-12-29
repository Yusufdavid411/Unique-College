import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("staff accounts retain department management without adviser assignment controls", async () => {
  const source = await readFile(new URL("../../frontend/src/pages/admin/AdminUsers.jsx", import.meta.url), "utf8");
  assert.match(source, /<DepartmentStaffWorkspace\b[^>]*\bembedded\b/);
  assert.doesNotMatch(source, /StaffAssignments|Student adviser assignments|staff\.assignments\.manage/);
  const roles = await readFile(new URL("../../frontend/src/pages/admin/AdminRoles.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(roles, /Use advisees\.read for assigned students only|Student adviser assignments/);
  assert.match(roles, /retiredAssignmentPermissions\.has\(permission\) \|\| draft\.permissions\.includes\(permission\)/); // retired permissions remain visible only when already held by edited role
});
