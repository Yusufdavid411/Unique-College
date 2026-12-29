import test from "node:test";
import assert from "node:assert/strict";
import { adminHelp, filterAdminHelp } from "../../frontend/src/data/adminHelp.js";
import { portalPath } from "../../frontend/src/api/portalLinks.js";
import fs from "node:fs";

const guides = (groups) => groups.flatMap((group) => group.guides);

test("admin how-to guides search natural phrasing, common aliases, categories and empty results", () => {
  assert.equal(filterAdminHelp("").length, adminHelp.length);
  assert.ok(guides(filterAdminHelp("How do I appoint an HOD?")).some((item) => item.id === "academic-appointments"));
  assert.ok(guides(filterAdminHelp("h.o.d")).some((item) => item.id === "academic-appointments"));
  assert.ok(guides(filterAdminHelp("student PROMOTION")).some((item) => item.id === "promotion-repeat"));
  assert.ok(guides(filterAdminHelp("direct admission")).some((item) => item.id === "direct-admission"));
  assert.ok(guides(filterAdminHelp("wrong album")).some((item) => item.id === "gallery"));
  assert.ok(guides(filterAdminHelp("download pdf")).some((item) => item.id === "timetable-changes"));
  assert.equal(guides(filterAdminHelp("a query which is not a real dashboard workflow")).length, 0);
});

test("help guides have unique identities, concise steps, and valid admin routes on both portal hosts", () => {
  const entries = guides(adminHelp);
  assert.equal(new Set(entries.map((item) => item.id)).size, entries.length);
  const app = fs.readFileSync(new URL("../../frontend/src/App.jsx", import.meta.url), "utf8");
  const settings = fs.readFileSync(new URL("../../frontend/src/pages/admin/AdminSettings.jsx", import.meta.url), "utf8");
  for (const item of entries) {
    assert.ok(item.steps.length > 0 && item.steps.length <= 4, item.id);
    assert.ok(item.links.length > 0, item.id);
    for (const link of item.links) {
      const url = new URL(link.path, "https://uniquecollegekwali.com");
      assert.ok(url.pathname.startsWith("/admin/"), link.path);
      const child = url.pathname.slice(7);
      assert.ok(app.includes('path="' + child + '"'), link.path);
      assert.ok(!["fees","hostels","attendance","reporting"].includes(child), link.path);
      const tab = url.searchParams.get("tab");
      if (tab) assert.ok(["academic","school","security"].includes(tab), link.path);
      assert.equal(portalPath(link.path, "admin.uniquecollegekwali.com"), link.path.slice(6));
      assert.equal(portalPath(link.path, "localhost"), link.path);
    }
  }
});

test("Staff is a standalone admin navigation item immediately before Students; legacy settings route redirects",()=>{
  const nav=fs.readFileSync(new URL("../../frontend/src/components/AdminLayout.jsx",import.meta.url),"utf8");
  const settings=fs.readFileSync(new URL("../../frontend/src/pages/admin/AdminSettings.jsx",import.meta.url),"utf8");
  assert.match(nav,/\["Staff", "\/admin\/staff", Users\],\s*\["Students"/);
  assert.doesNotMatch(settings,/\["staff","Staff & access"/);
  assert.match(settings,/requested==="staff".*portalPath\("\/admin\/staff"\)/);
});

test("One School & admissions section includes academic configuration and opening applications, keeping the old academic link compatible",()=>{
  const settings=fs.readFileSync(new URL("../../frontend/src/pages/admin/AdminSettings.jsx",import.meta.url),"utf8");
  assert.doesNotMatch(settings,/\["academic","Academic setup"/);
  assert.match(settings,/AdminAcademic embedded.*admissionsSection=\{<SchoolSettings/);
  assert.match(settings,/requested==="academic"\|\|requested==="school"/);
  assert.match(settings,/summary>Account security<\/summary>/);
  assert.doesNotMatch(settings,/settings-hub-card/);
});
