import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { publicProgrammeCatalogueKey } from "../src/services/publicProgrammeCatalogue.js";

const fixturesEnabled = Boolean(process.env.INTEGRATION_DATABASE_URL);

test("admin content publishes only to the intended public section, album and programme catalogue", { skip: !fixturesEnabled, timeout: 120000 }, async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL);
  assert.equal(databaseUrl.hostname, "127.0.0.1");
  assert.match(databaseUrl.pathname, /test/i);
  assert.equal(process.env.STORAGE_PROVIDER, "local");
  assert.match(process.env.UPLOAD_ROOT || "", /test/i);
  assert.equal(process.env.DATABASE_URL, process.env.INTEGRATION_DATABASE_URL);
  const marker = "Fixture " + crypto.randomUUID();
  const users = [];
  const galleryIds = [];
  const newsIds = [];
  const eventIds = [];
  const settingBefore = await prisma.siteSetting.findUnique({ where: { key: publicProgrammeCatalogueKey } });
  assert.equal(settingBefore, null, "Run against an isolated disposable database.");
  const png1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lmh8AAAAASUVORK5CYII=", "base64");
  const png2 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=", "base64");
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const host = `http://127.0.0.1:${server.address().port}`;
  const signed = (user) => jwt.sign({ sub: user.id, version: user.sessionVersion }, env.jwtSecret);
  async function user(role, suffix) {
    const record = await prisma.user.create({ data: { role, name: marker + suffix, email: crypto.randomUUID() + "@fixture.invalid", passwordHash: await bcrypt.hash("FixturePassword2027", 4) } });
    users.push(record.id);
    return record;
  }
  function call(path, { method = "GET", token, body } = {}) {
    const multipart = body instanceof FormData;
    return fetch(host + "/api" + path, { method, headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body && !multipart ? { "Content-Type": "application/json" } : {})
    }, ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}) });
  }
  async function data(response) {
    assert.ok(response.ok, `${response.status} ${response.url}: ${response.ok ? "" : await response.text()}`);
    return (await response.json()).data;
  }
  function upload(fields, bytes) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, String(value));
    if (bytes) body.append("image", new Blob([bytes], { type: "image/png" }), "fixture.png");
    return body;
  }
  try {
    const adminToken = signed(await user("ADMIN", "-admin"));
    const unrelatedToken = signed(await user("STAFF", "-staff"));
    assert.equal((await call("/gallery", { token: unrelatedToken })).status, 403);
    assert.equal((await call("/news", { token: unrelatedToken })).status, 403);
    assert.equal((await call("/events", { token: unrelatedToken })).status, 403);
    assert.equal((await call("/settings/public-programmes", { token: unrelatedToken })).status, 403);

    const galleryFields = { title: marker + " gallery", category: "Health Fair", description: "Fixture gallery description", isPublished: true };
    const missingCategory = await call("/gallery", { method: "POST", token: adminToken, body: upload({ ...galleryFields, category: "" }, png1) });
    assert.equal(missingCategory.status, 422);
    const gallery = await data(await call("/gallery", { method: "POST", token: adminToken, body: upload(galleryFields, png1) }));
    galleryIds.push(gallery.id);
    const draftGallery = await data(await call("/gallery", { method: "POST", token: adminToken, body: upload({ ...galleryFields, title: marker + " draft gallery", isPublished: false }, png2) }));
    galleryIds.push(draftGallery.id);
    const newsFields = { title: marker + " news", excerpt: "A fixture-only news excerpt.", content: "A fixture-only news story to test publishing isolation.", isPublished: true };
    const news = await data(await call("/news", { method: "POST", token: adminToken, body: upload(newsFields, png2) }));
    newsIds.push(news.id);
    const draftNews = await data(await call("/news", { method: "POST", token: adminToken, body: upload({ ...newsFields, title: marker + " draft news", isPublished: false }, png1) }));
    newsIds.push(draftNews.id);
    const eventFields = { title: marker + " event", description: "A fixture-only event notice", location: "Fixture hall", startsAt: "2027-01-05T10:00:00.000Z", endsAt: "2027-01-05T11:00:00.000Z", isPublished: true };
    const event = await data(await call("/events", { method: "POST", token: adminToken, body: eventFields }));
    eventIds.push(event.id);
    const draftEvent = await data(await call("/events", { method: "POST", token: adminToken, body: { ...eventFields, title: marker + " draft event", isPublished: false } }));
    eventIds.push(draftEvent.id);

    const publicGallery = await data(await call("/gallery/public"));
    assert.deepEqual(publicGallery.filter((record) => record.title.startsWith(marker)).map(({ id, category, imagePath }) => ({ id, category, imagePath })), [{ id: gallery.id, category: "Health Fair", imagePath: gallery.imagePath }]);
    assert.match(gallery.imagePath, /^\/uploads\/gallery\//);
    assert.match(news.imagePath, /^\/uploads\/documents\//);
    assert.notEqual(gallery.imagePath, news.imagePath);
    assert.deepEqual(Buffer.from(await (await fetch(host + gallery.imagePath)).arrayBuffer()), png1);
    assert.deepEqual(Buffer.from(await (await fetch(host + news.imagePath)).arrayBuffer()), png2);
    assert.equal((await fetch(host + draftGallery.imagePath)).status, 404);
    assert.equal((await fetch(host + draftNews.imagePath)).status, 404);
    const preview = await call("/files?path=" + encodeURIComponent(draftGallery.imagePath), { token: adminToken });
    assert.equal(preview.status, 200);
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png2);

    const publicNews = await data(await call("/news/public"));
    const publicEvents = await data(await call("/events/public"));
    assert.deepEqual(publicNews.filter((record) => record.title.startsWith(marker)).map((record) => record.id), [news.id]);
    assert.deepEqual(publicEvents.filter((record) => record.title.startsWith(marker)).map((record) => record.id), [event.id]);
    assert.equal((await call("/news/public/" + draftNews.slug)).status, 404);

    const updatedGallery = await data(await call("/gallery/" + gallery.id, { method: "PUT", token: adminToken, body: upload({ ...galleryFields, category: "Laboratory Day" }, png2) }));
    assert.equal(updatedGallery.category, "Laboratory Day");
    assert.notEqual(updatedGallery.imagePath, gallery.imagePath);
    assert.equal((await fetch(host + gallery.imagePath)).status, 404);
    assert.deepEqual(Buffer.from(await (await fetch(host + updatedGallery.imagePath)).arrayBuffer()), png2);
    assert.equal((await data(await call("/gallery/public"))).find((record) => record.id === gallery.id).category, "Laboratory Day");
    await data(await call("/gallery/" + gallery.id, { method: "PUT", token: adminToken, body: upload({ ...galleryFields, category: "Laboratory Day", isPublished: false }) }));
    assert.equal((await fetch(host + updatedGallery.imagePath)).status, 404);
    assert.equal((await data(await call("/gallery/public"))).some((record) => record.id === gallery.id), false);

    const programmePath = "/settings/public-programmes";
    const baseline = await data(await call(programmePath + "/public"));
    assert.equal(baseline.length, 7);
    assert.ok(baseline.every((record) => record.duration && record.summary && record.requirements));
    assert.ok(baseline.every((record) => !("isPublished" in record)));
    const programme = { title: marker + " programme", summary: "Fixture programme overview", duration: "2 semesters", requirements: "Fixture admission requirements only", isPublished: false };
    const originalAcademicCount = await prisma.academicProgramme.count();
    const added = await data(await call(programmePath, { method: "POST", token: adminToken, body: { ...programme, revision: 0 } }));
    assert.equal(added.items.length, 8);
    assert.equal((await data(await call(programmePath + "/public"))).some((record) => record.id === added.savedId), false);
    assert.equal((await call(programmePath + "/" + added.savedId, { method: "PUT", token: adminToken, body: { ...programme, isPublished: true, revision: 0 } })).status, 409);
    const published = await data(await call(programmePath + "/" + added.savedId, { method: "PUT", token: adminToken, body: { ...programme, isPublished: true, revision: added.revision } }));
    const fresh = await data(await call(programmePath + "/public"));
    assert.deepEqual(fresh.slice(0, 7), baseline);
    assert.equal(fresh.find((record) => record.id === added.savedId).title, programme.title);
    assert.equal(await prisma.academicProgramme.count(), originalAcademicCount);
    assert.equal((await call("/settings", { method: "POST", token: adminToken, body: { key: publicProgrammeCatalogueKey, value: "invalid" } })).status, 422);
    await data(await call(programmePath + "/" + added.savedId, { method: "PUT", token: adminToken, body: { ...programme, revision: published.revision } }));
    assert.deepEqual(await data(await call(programmePath + "/public")), baseline);
  } finally {
    await prisma.gallery.deleteMany({ where: { id: { in: galleryIds } } });
    await prisma.news.deleteMany({ where: { id: { in: newsIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.siteSetting.deleteMany({ where: { key: publicProgrammeCatalogueKey } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
});
