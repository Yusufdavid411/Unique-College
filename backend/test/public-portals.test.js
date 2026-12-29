import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { publicPortals } from "../../frontend/src/api/portalLinks.js";
test("public portal links are ordered staff, student, parents, with no admin or unimplemented parent link", () => {
  const items = publicPortals("www.uniquecollegekwali.com");
  assert.deepEqual(items.map(({ id }) => id), ["staff", "student", "parents"]);
  assert.deepEqual(items.map(({href})=>href), ["https://staff.uniquecollegekwali.com/", "https://portal.uniquecollegekwali.com/", null]);
  assert.deepEqual(publicPortals("localhost").map(({href})=>href), ["/staff", "/student", null]);
});
test("public dropdown and homepage share the canonical portal list and mark parents unavailable", async () => {
  const layout = await readFile(new URL("../../frontend/src/components/PublicLayout.jsx", import.meta.url), "utf8");
  const home = await readFile(new URL("../../frontend/src/pages/public/Home.jsx", import.meta.url), "utf8");
  for (const page of [layout, home]) {
    assert.match(page, /publicPortals\(\)\.map/);
    assert.match(page, /Coming soon/);
    assert.match(page, /target="_blank" rel="noopener noreferrer"/);
  }
  assert.match(layout, /aria-controls="public-portals-menu"/);
  assert.match(layout, /aria-disabled="true"/);
  assert.match(home, /College Portals/);
  assert.ok(home.indexOf("<LeadershipWelcome />") < home.indexOf("Available Programmes"));
  assert.ok(home.indexOf("Available Programmes") < home.indexOf("College Portals"));
});

test("public footer groups college and portal links and reuses safe portal destinations", async () => {
  const layout = await readFile(new URL("../../frontend/src/components/PublicLayout.jsx", import.meta.url), "utf8");
  const footer = layout.slice(layout.indexOf('<footer className="site-footer">'), layout.indexOf("</footer>"));
  assert.match(footer, /aria-label="College links"/);
  assert.match(footer, /aria-label="College portals"/);
  assert.match(footer, /publicPortals\(\)\.map/);
  assert.match(footer, /target="_blank" rel="noopener noreferrer"/);
  assert.match(footer, /aria-disabled="true".*Coming soon/);
  assert.match(footer, /to="\/privacy"/);
  assert.match(footer, /<ApplyLink label="Applicant Portal">/);
  assert.doesNotMatch(footer, /admin\.uniquecollegekwali\.com/);
});
