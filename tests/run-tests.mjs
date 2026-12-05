/* Test harness: node tests/run-tests.mjs  (needs `npm install` first)
   Covers the shared logic, the calendar feed, every Netlify Function, the
   admin save/load round trip, and the sensitive-data rules. */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createMemoryBlobs } from "./mock-blobs.mjs";
import { _setStoreFactory } from "../netlify/functions/lib/common.mjs";
import contentFn from "../netlify/functions/content.mjs";
import signupsFn from "../netlify/functions/signups.mjs";
import imagesFn from "../netlify/functions/images.mjs";
import calendarFn from "../netlify/functions/calendar.mjs";
import { TEAM, DEFAULTS } from "../assets/team-config.mjs";
import * as core from "../assets/core.mjs";

let pass = 0, fail = 0;
const results = [];
async function test(name, fn) {
  try { await fn(); pass++; results.push("  ✓ " + name); }
  catch (e) { fail++; results.push("  ✗ " + name + "\n      " + (e && e.message)); }
}

const PASS = crypto.randomBytes(18).toString("base64url"); // random, never printed
process.env.ADMIN_KEY = PASS;
const mem = createMemoryBlobs();
_setStoreFactory(mem.factory);
const BASE = "https://test-site.netlify.app";
const call = async (fn, path, { method = "GET", body, key } = {}) => {
  const headers = { "content-type": "application/json" };
  if (key) headers["x-admin-key"] = key;
  const r = await fn(new Request(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined }));
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text, headers: r.headers };
};

/* ===================== URLs & sanitizing ===================== */
await test("safeUrl allows only http(s)", () => {
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,<b>",
    "vbscript:x", "//evil.com", "http://localhost", "https://user:pw@x.com", "https://x.com/\"onmouseover=1", "ftp://x.com", "/relative", ""])
    assert.equal(core.safeUrl(bad), "", "should reject " + JSON.stringify(bad));
  assert.equal(core.safeUrl("https://www.facebook.com/groups/1/"), "https://www.facebook.com/groups/1/");
  assert.equal(core.safeUrl("http://example.org/a?b=1"), "http://example.org/a?b=1");
});
await test("safeImage allows only uploaded ids and site assets", () => {
  assert.equal(core.safeImage("img:abcd1234ef"), "img:abcd1234ef");
  assert.equal(core.safeImage("/assets/seed/wye-dine-to-donate.jpg"), "/assets/seed/wye-dine-to-donate.jpg");
  for (const bad of ["javascript:alert(1)", "/assets/../netlify.toml", "https://evil.com/x.jpg", "img:../x", "/assets/x.html"]) assert.equal(core.safeImage(bad), "");
});
await test("video embeds: YouTube/Vimeo/Drive only, https only", () => {
  assert.equal(core.videoEmbed("https://youtu.be/dQw4w9WgXcQ").embed, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(core.videoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ").kind, "youtube");
  assert.equal(core.videoEmbed("https://vimeo.com/123456789").embed, "https://player.vimeo.com/video/123456789");
  assert.equal(core.videoEmbed("https://drive.google.com/file/d/1GL0e0iT4iRNR6xORZcqVd6tE80uPAwLU/view?usp=sharing").embed,
    "https://drive.google.com/file/d/1GL0e0iT4iRNR6xORZcqVd6tE80uPAwLU/preview");
  assert.equal(core.videoEmbed("javascript:alert(1)").ok, false);
  assert.equal(core.videoEmbed("https://example.com/v.mp4").kind, "link");
});
await test("linkify never produces javascript: links", () => {
  const parts = core.linkify("see javascript:alert(1) and https://ok.com/x. done");
  assert.ok(parts.every((p) => !p.href || p.href.startsWith("https://")));
  assert.equal(parts.find((p) => p.href).href, "https://ok.com/x");
});
await test("sanitizeContent strips markup, bad links, unknown and sensitive fields", () => {
  const dirty = JSON.parse(JSON.stringify(DEFAULTS));
  dirty.banner.text = "<script>alert(1)</script>Hello";
  dirty.links.push({ id: "x1", label: "Bad", url: "javascript:alert(1)", desc: "" });
  dirty.videos.push({ id: "v1", title: "<img src=x onerror=alert(1)>", url: "javascript:alert(1)" });
  dirty.dates[0].image = "javascript:alert(1)";
  dirty.site.logo = "https://evil.com/x.svg";
  dirty.roster.players.push({ id: "p1", number: "7a", name: "Emma Smith", gradYear: 2027, phone: "412-555-1212", allergies: "peanuts", parentEmail: "a@b.com" });
  dirty.games.push({ id: "g1", date: "2027-03-16", opponent: "Hempfield", allergies: "x", parentPhone: "1" });
  dirty.evil = { a: 1 };
  dirty.text.parentPhone = "412";
  const c = core.sanitizeContent(dirty, DEFAULTS, TEAM);
  assert.ok(!c.banner.text.includes("<") && !c.banner.text.includes(">"));
  assert.equal(c.links.find((l) => l.id === "x1").url, "");
  assert.equal(c.videos[0].url, "");
  assert.ok(!c.videos[0].title.includes("<"));
  assert.equal(c.dates[0].image, "");
  assert.equal(c.site.logo, "");
  assert.deepEqual(Object.keys(c.roster.players[0]).sort(), ["captain", "gradYear", "id", "name", "number", "position", "sample"]);
  assert.equal(c.roster.players[0].name, "Emma S.");
  assert.equal(c.roster.players[0].number, "7");
  assert.ok(!("allergies" in c.games[0]) && !("parentPhone" in c.games[0]));
  assert.ok(!("evil" in c));
  assert.ok(!("parentPhone" in c.text));
  assert.ok(!JSON.stringify(c).match(/412-555|peanuts|a@b\.com/));
});
await test("sections added in a code update slot into place in older saved content", () => {
  const old = JSON.parse(JSON.stringify(DEFAULTS));
  old.sections.schedule = [{ id: "games", title: "Games", show: true }, { id: "calendar", title: "Cal", show: true }];
  old.sections.home = old.sections.home.filter((x) => x.id !== "quick");
  const c = core.sanitizeContent(old, DEFAULTS, TEAM);
  assert.deepEqual(c.sections.schedule.map((x) => x.id), ["games", "events", "calendar"]);
  assert.equal(c.sections.home[0].id, "quick");
  assert.equal(c.text.heroCardTitle, "Coming up", "new wording keys filled in");
});
await test("player names reduce to first name + last initial", () => {
  assert.equal(core.formatPlayerName("Mary Kate O'Neil", "firstInitial"), "Mary Kate O.");
  assert.equal(core.formatPlayerName("Smith, Emma", "firstInitial"), "Emma S.");
  assert.equal(core.formatPlayerName("Emma S.", "firstInitial"), "Emma S.");
  assert.equal(core.formatPlayerName("Ava", "firstInitial"), "Ava");
});
await test("pages/sections are always complete; home can't be hidden", () => {
  const d = JSON.parse(JSON.stringify(DEFAULTS));
  d.pages = d.pages.filter((p) => p.id !== "roster"); d.pages[0].show = false;
  d.sections.home = [{ id: "dates", title: "Mark your calendar", show: true }, { id: "bogus", title: "x", show: true }];
  const c = core.sanitizeContent(d, DEFAULTS, TEAM);
  assert.equal(c.pages.find((p) => p.id === "home").show, true);
  assert.equal(c.pages.find((p) => p.id === "roster").show, false);
  assert.equal(c.sections.home.find((x) => x.id === "dates").title, "Mark your calendar");
  assert.ok(!c.sections.home.some((s) => s.id === "bogus"));
  assert.equal(c.sections.home.length, core.SECTION_IDS.home.length);
});

/* ===================== import ===================== */
await test("roster import keeps only approved columns and reports sensitive ones", () => {
  const csv = "#,First Name,Last Name,Grad Year,Position,Captain,Phone,Allergies,Parent Email\n" +
    "7,Emma,Smith,2027,Mid,yes,412-555-1212,peanuts,mom@x.com\n12,Ava,Jones,So,A,,724-555-0000,,dad@y.com\n,,,,\n";
  const r = core.importRoster(csv, { seasonYear: 2027, nameFormat: "firstInitial", positions: TEAM.positions });
  assert.equal(r.players.length, 2);
  assert.deepEqual(r.players.map((p) => p.name), ["Emma S.", "Ava J."]);
  assert.equal(r.players[1].gradYear, 2029);
  assert.equal(r.players[0].position, "Midfield");
  assert.equal(r.players[0].captain, true);
  assert.deepEqual(r.sensitiveIgnored, ["Phone", "Allergies", "Parent Email"]);
  assert.ok(!JSON.stringify(r.players).match(/412|peanut|mom@|Smith|Jones/));
});
await test("schedule import from pasted spreadsheet rows (tabs, TBD, @)", () => {
  const tsv = "Date\tTime\tOpponent\tHome/Away\tLocation\tAddress\tNotes\n" +
    "3/16\t4pm\tPenn-Trafford\tAway\tPenn-Trafford HS\t3101 McCormick Rd, Harrison City, PA\tBus 2:45\n" +
    "Mar 18\tTBD\tvs Hempfield\t\t\t\t\n" +
    "3/20/27\t16:30\t@ Latrobe\t\tTBD\tTBD\t\n" +
    "not a date\t\tKiski\tHome\t\t\t\n";
  const r = core.importSchedule(tsv, { seasonYear: 2027, defaultNeeded: "away" });
  assert.equal(r.games.length, 3);
  assert.equal(r.errors.length, 1);
  const [a, b, c] = r.games;
  assert.deepEqual([a.date, a.time, a.home, a.noMeal], ["2027-03-16", "4:00 PM", false, false]);
  assert.deepEqual([b.date, b.time, b.opponent, b.home, b.site, b.noMeal], ["2027-03-18", "TBD", "Hempfield", true, "TBD", true]);
  assert.deepEqual([c.date, c.time, c.opponent, c.home, c.address], ["2027-03-20", "4:30 PM", "Latrobe", false, "TBD"]);
});
await test("CSV templates round-trip through the importers", () => {
  assert.equal(core.importSchedule(core.SCHEDULE_TEMPLATE, { seasonYear: 2027 }).games.length, 2);
  assert.equal(core.importRoster(core.ROSTER_TEMPLATE, { seasonYear: 2027 }).players.length, 2);
});
await test("CSV export neutralizes spreadsheet formulas", () => {
  assert.ok(core.toCSV([["=HYPERLINK(\"x\")", "ok"]]).startsWith("\"'=HYPERLINK"));
});
await test("time ranges parse for the calendar", () => {
  assert.deepEqual(core.parseTimeRange("3:00 – 4:30 PM"), { start: "150000", end: "163000" });
  assert.deepEqual(core.parseTimeRange("9:30 AM – 3:30 PM"), { start: "093000", end: "153000" });
  assert.deepEqual(core.parseTimeRange("12:00 PM"), { start: "120000", end: null });
  assert.equal(core.parseTimeRange("After school"), null);
  assert.equal(core.parseTimeRange("TBD"), null);
});

/* ===================== calendar ===================== */
function unfold(ics) { return ics.replace(/\r\n /g, ""); }
await test("calendar works with zero games and no dates", () => {
  const c = core.sanitizeContent(Object.assign({}, DEFAULTS, { dates: [], games: [] }), DEFAULTS, TEAM);
  c._savedAt = "2026-12-05T18:00:00.000Z";
  const ics = core.buildICS(c, {}, TEAM, BASE);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!ics.includes("BEGIN:VEVENT"));
  for (const k of ["X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "LAST-MODIFIED:20261205T180000Z", "X-WR-CALNAME:"]) assert.ok(ics.includes(k), k);
});
await test("calendar: location, notes, meal notes, cancellations, no samples", () => {
  const c = core.sanitizeContent(Object.assign({}, DEFAULTS, { dates: [], games: [
    { id: "g-a", date: "2027-03-16", time: "4:00 PM", opponent: "Penn-Trafford", home: false, site: "PT Stadium", address: "3101 McCormick Rd, Harrison City, PA", note: "Bus leaves 2:45 PM, arrive by 3:30", mealNote: "Pizza after the game", status: "scheduled", seq: 2, updatedAt: "2027-03-01T12:00:00Z" },
    { id: "g-b", date: "2027-03-18", time: "TBD", opponent: "Hempfield", home: true, site: "Knights Stadium", address: "TBD", note: "", noMeal: true, status: "cancelled" },
    { id: "g-c", date: "2027-03-20", time: "6:00 PM", opponent: "Sample U", home: true, sample: true },
  ] }), DEFAULTS, TEAM);
  const ics = unfold(core.buildICS(c, { "g-a": { family: "Laskowski", bringing: "pasta" } }, TEAM, BASE));
  const events = ics.split("BEGIN:VEVENT").slice(1);
  assert.equal(events.length, 2, "sample game excluded");
  const a = events[0], b = events[1];
  assert.ok(a.includes("LOCATION:3101 McCormick Rd\\, Harrison City\\, PA"));
  assert.ok(a.includes("Bus leaves 2:45 PM\\, arrive by 3:30"));
  assert.ok(a.includes("Meal note: Pizza after the game"));
  assert.ok(a.includes("Team meal: Laskowski (pasta)"));
  assert.ok(a.includes("DTSTART;TZID=America/New_York:20270316T160000"));
  assert.ok(a.includes("SEQUENCE:2") && a.includes("LAST-MODIFIED:20270301T120000Z"));
  assert.ok(b.includes("LOCATION:Knights Stadium"), "falls back to site when address is TBD");
  assert.ok(b.includes("STATUS:CANCELLED") && b.includes("SUMMARY:CANCELLED: "));
  assert.ok(b.includes("DTSTART;VALUE=DATE:20270318"), "TBD time = all-day");
});
await test("calendar lines are folded to 75 octets with CRLF", () => {
  const c = core.sanitizeContent(Object.assign({}, DEFAULTS, { games: [{ id: "g-l", date: "2027-04-01", time: "4:00 PM", opponent: "A very long opponent name — with dashes — and more", note: "x".repeat(300) + " ééé" }] }), DEFAULTS, TEAM);
  const ics = core.buildICS(c, {}, TEAM, BASE);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, "too long: " + line.slice(0, 40));
  assert.ok(!/[^\r]\n/.test(ics), "bare LF found");
});
await test("seeded 'Dates to circle' go in the feed (ticked ones only)", () => {
  const c = core.sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
  const ics = unfold(core.buildICS(c, {}, TEAM, BASE));
  assert.ok(ics.includes("SUMMARY:Dine to Donate at Wye Brewery"));
  assert.ok(ics.includes("DTSTART;TZID=America/New_York:20270211T160000") && ics.includes("DTEND;TZID=America/New_York:20270211T210000"));
  assert.ok(!ics.includes("Tune-Up League"), "unticked item excluded");
  assert.ok(!ics.includes("Parent/Booster meeting"), "no-date item excluded");
});

/* ===================== functions ===================== */
await test("GET /api/content seeds once from defaults, then only the database matters", async () => {
  const r1 = await call(contentFn, "/api/content");
  assert.equal(r1.status, 200);
  assert.ok(r1.json.content._seededAt);
  assert.equal(r1.json.content.dates.length, DEFAULTS.dates.length);
  const r2 = await call(contentFn, "/api/content");
  assert.equal(r2.json.content._seededAt, r1.json.content._seededAt, "not re-seeded");
});
await test("a storage outage never triggers a re-seed over real data", async () => {
  mem.setFailing(true);
  const r = await call(contentFn, "/api/content");
  mem.setFailing(false);
  assert.equal(r.status, 503);
  const after = await call(contentFn, "/api/content");
  assert.equal(after.status, 200);
});
await test("admin actions need the passcode", async () => {
  assert.equal((await call(contentFn, "/api/content", { method: "POST", body: { action: "load" } })).status, 401);
  assert.equal((await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS + "x" })).status, 401);
  assert.equal((await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS.slice(0, -1) })).status, 401);
  assert.equal((await call(contentFn, "/api/content", { method: "POST", body: { action: "verify" }, key: PASS })).status, 200);
  assert.equal((await call(imagesFn, "/api/images", { method: "POST", body: { action: "list" } })).status, 401);
  assert.equal((await call(signupsFn, "/api/signups", { method: "POST", body: { action: "release", gameId: "x" } })).status, 404);
});
await test("passcode never appears in any response", async () => {
  const r = await call(contentFn, "/api/content", { method: "POST", body: { action: "backup" }, key: PASS });
  assert.ok(!r.text.includes(PASS));
});
let saved;
await test("admin save/load round trip (incl. private settings kept private)", async () => {
  const load = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  const c = load.json.content;
  c.banner.text = "Parent meeting Jan 28 at 7 PM";
  c.pages.find((p) => p.id === "sponsors").show = false;
  c.sections.home.reverse();
  c.dates.push({ id: "dt-new", date: "2027-01-28", title: "Parent meeting", time: "7:00 PM", inFeed: true });
  c.games = [
    { id: "g-1", date: "2027-03-16", time: "4pm", opponent: "Penn-Trafford", home: false, site: "PT HS", address: "3101 McCormick Rd, Harrison City, PA", note: "Bus 2:45" },
    { id: "g-2", date: "2027-03-18", time: "TBD", opponent: "Hempfield", home: true, noMeal: true },
  ];
  c.roster.players = [{ id: "p-1", number: "7", name: "Emma Smith", gradYear: 2027, captain: true }];
  const priv = { teamInfoSheetUrl: "https://docs.google.com/spreadsheets/d/abc/edit", groupMeNote: "join link here" };
  const s = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: c, private: priv, baseSavedAt: c._savedAt }, key: PASS });
  assert.equal(s.status, 200, s.text);
  saved = s.json.content;
  const pub = await call(contentFn, "/api/content");
  assert.equal(pub.json.content.banner.text, "Parent meeting Jan 28 at 7 PM");
  assert.equal(pub.json.content.pages.find((p) => p.id === "sponsors").show, false);
  assert.equal(pub.json.content.sections.home[0].id, "videos");
  assert.equal(pub.json.content.games[0].time, "4:00 PM");
  assert.equal(pub.json.content.roster.players[0].name, "Emma S.");
  assert.ok(!pub.text.includes("docs.google.com/spreadsheets") && !pub.text.includes("join link"), "private settings never public");
  const again = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  assert.equal(again.json.private.teamInfoSheetUrl, priv.teamInfoSheetUrl);
  assert.equal(again.json.content._seededAt, c._seededAt);
});
await test("private sheet link must be a Google link", async () => {
  const r = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: saved, private: { teamInfoSheetUrl: "https://evil.com/x" }, baseSavedAt: saved._savedAt }, key: PASS });
  assert.equal(r.json.private.teamInfoSheetUrl, "");
  saved = r.json.content;
});
await test("stale saves are refused (no silent overwrite)", async () => {
  const stale = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: saved, baseSavedAt: "2000-01-01T00:00:00.000Z" }, key: PASS });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.conflict, true);
});
await test("meal sign-ups: claim, double-claim, no-meal, no contact info stored", async () => {
  const ok = await call(signupsFn, "/api/signups", { method: "POST", body: { action: "claim", gameId: "g-1", family: "Laskowski <b>", bringing: "pasta", contact: "412-555-1212", phone: "x", allergies: "nuts" } });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(Object.keys(ok.json.signups["g-1"]).sort(), ["at", "bringing", "family"]);
  assert.equal(ok.json.signups["g-1"].family, "Laskowski b");
  assert.equal((await call(signupsFn, "/api/signups", { method: "POST", body: { action: "claim", gameId: "g-1", family: "Other" } })).status, 409);
  assert.equal((await call(signupsFn, "/api/signups", { method: "POST", body: { action: "claim", gameId: "g-2", family: "Other" } })).status, 400);
  assert.equal((await call(signupsFn, "/api/signups", { method: "POST", body: { action: "claim", gameId: "nope", family: "Other" } })).status, 404);
  const pub = await call(signupsFn, "/api/signups");
  assert.ok(!pub.text.includes("412-555") && !pub.text.includes("nuts"));
});
await test("calendar function: live updates, webcal-ready, meal shown", async () => {
  const r = await call(calendarFn, "/api/calendar.ics");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/calendar/);
  const ics = unfold(r.text);
  assert.ok(ics.includes("Team meal: Laskowski b (pasta)"));
  assert.ok(ics.includes("SUMMARY:Parent meeting"));
  assert.ok(ics.includes("URL:" + BASE + "/schedule.html"));
});
await test("cancelling a game updates the feed", async () => {
  const load = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  const c = load.json.content;
  c.games.find((g) => g.id === "g-2").status = "cancelled";
  const s = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: c, baseSavedAt: c._savedAt }, key: PASS });
  assert.equal(s.status, 200);
  const ics = unfold((await call(calendarFn, "/api/calendar.ics")).text);
  const ev = ics.split("BEGIN:VEVENT").find((e) => e.includes("UID:game-g-2@"));
  assert.ok(ev.includes("STATUS:CANCELLED"));
});
await test("images: upload PNG, serve it, reject SVG/HTML, delete", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const up = await call(imagesFn, "/api/images", { method: "POST", key: PASS, body: { action: "upload", name: "x.png", dataUrl: "data:image/png;base64," + png.toString("base64") } });
  assert.equal(up.status, 200, up.text);
  assert.match(up.json.ref, /^img:[a-z0-9]{8,}$/);
  const got = await call(imagesFn, "/api/images?id=" + up.json.id);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/png");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString("base64");
  assert.equal((await call(imagesFn, "/api/images", { method: "POST", key: PASS, body: { action: "upload", dataUrl: "data:image/svg+xml;base64," + svg } })).status, 400);
  assert.equal((await call(imagesFn, "/api/images", { method: "POST", key: PASS, body: { action: "upload", dataUrl: "data:image/png;base64," + svg } })).status, 400, "content sniffed, not trusted from the label");
  assert.equal((await call(imagesFn, "/api/images?id=../../etc")).status, 404);
  const list = await call(imagesFn, "/api/images", { method: "POST", key: PASS, body: { action: "list" } });
  assert.equal(list.json.images.length, 1);
  assert.equal((await call(imagesFn, "/api/images", { method: "POST", key: PASS, body: { action: "delete", id: up.json.id } })).status, 200);
  assert.equal((await call(imagesFn, "/api/images?id=" + up.json.id)).status, 404);
});
let backup;
await test("backup and restore round trip", async () => {
  const b = await call(contentFn, "/api/content", { method: "POST", body: { action: "backup" }, key: PASS });
  backup = b.json.backup;
  assert.equal(backup.kind, "booster-site-backup");
  assert.ok(backup.signups["g-1"]);
  const load = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  const c = load.json.content; c.banner.text = "changed after backup";
  await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: c, baseSavedAt: c._savedAt }, key: PASS });
  const r = await call(contentFn, "/api/content", { method: "POST", body: { action: "restore", backup }, key: PASS });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.content.banner.text, "Parent meeting Jan 28 at 7 PM");
  assert.ok((await call(signupsFn, "/api/signups")).json.signups["g-1"]);
  const bad = await call(contentFn, "/api/content", { method: "POST", body: { action: "restore", backup: { kind: "nope" } }, key: PASS });
  assert.equal(bad.status, 400);
});
await test("start new season archives schedule + sign-ups and clears them", async () => {
  const load = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  const c = load.json.content;
  c.roster.players.push({ id: "p-2", number: "12", name: "Ava Jones", gradYear: 2029 });
  const s = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: c, baseSavedAt: c._savedAt }, key: PASS });
  const ns = await call(contentFn, "/api/content", { method: "POST", key: PASS, body: { action: "newSeason", year: 2028, label: "2028 Season", removeGraduated: true, clearDates: true, clearAnnouncements: false, baseSavedAt: s.json.content._savedAt } });
  assert.equal(ns.status, 200, ns.text);
  assert.equal(ns.json.content.season.year, 2028);
  assert.equal(ns.json.content.games.length, 0);
  assert.equal(ns.json.content.dates.length, 0);
  assert.deepEqual(ns.json.content.roster.players.map((p) => p.name), ["Ava J."], "class of 2027 removed");
  assert.equal(ns.json.content.schedule.showNotFinal, true);
  assert.deepEqual(ns.json.archives, ["2027"]);
  const arch = await call(contentFn, "/api/content", { method: "POST", key: PASS, body: { action: "archive", year: "2027" } });
  assert.equal(arch.json.archive.games.length, 2);
  assert.ok(arch.json.archive.signups["g-1"]);
  assert.deepEqual((await call(signupsFn, "/api/signups")).json.signups, {});
  const ics = (await call(calendarFn, "/api/calendar.ics")).text;
  assert.ok(!ics.includes("BEGIN:VEVENT"), "empty new season: valid feed with no events");
  assert.ok(ics.includes("END:VCALENDAR"));
});
await test("sample data: never in feed, one-click clear", async () => {
  const load = await call(contentFn, "/api/content", { method: "POST", body: { action: "load" }, key: PASS });
  const c = load.json.content;
  const s = core.sampleData(2028); c.games.push(...s.games); c.roster.players.push(...s.players);
  const sv = await call(contentFn, "/api/content", { method: "POST", body: { action: "save", content: c, baseSavedAt: c._savedAt }, key: PASS });
  assert.ok(core.hasSample(sv.json.content));
  assert.ok(!(await call(calendarFn, "/api/calendar.ics")).text.includes("BEGIN:VEVENT"));
  const sid = sv.json.content.games[0].id;
  assert.equal((await call(signupsFn, "/api/signups", { method: "POST", body: { action: "claim", gameId: sid, family: "X" } })).status, 400);
  const cleared = core.clearSample(sv.json.content);
  assert.ok(!core.hasSample(cleared));
  assert.equal(cleared.roster.players.length, 1);
});
await test("checklist ticks itself off", () => {
  const c = core.sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
  const before = Object.fromEntries(core.checklist(c).map((i) => [i.id, i.done]));
  assert.deepEqual(before, { schedule: false, roster: false, contacts: true, sponsors: false, photo: false, banner: false });
  c.games.push({ id: "g", date: "2027-03-01", sample: false }); c.site.teamPhoto = "img:abcdefgh12"; c.banner.text = "Hi";
  const after = Object.fromEntries(core.checklist(c).map((i) => [i.id, i.done]));
  assert.equal(after.schedule && after.photo && after.banner, true);
  c.games = [{ id: "g", date: "2027-03-01", sample: true }];
  assert.equal(core.checklist(c)[0].done, false, "sample games don't count");
});
await test("saved-vs-defaults indicator", () => {
  const c = core.sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
  const def = core.sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
  assert.equal(core.sectionMatchesDefaults(c, def, "dates"), true);
  c.dates.pop();
  assert.equal(core.sectionMatchesDefaults(c, def, "dates"), false);
});
await test("no hardcoded content in the public HTML files", async () => {
  const fs = await import("node:fs/promises");
  for (const f of ["index", "schedule", "roster", "meals", "sponsors", "info"]) {
    const html = await fs.readFile(new URL("../" + f + ".html", import.meta.url), "utf8");
    const body = html.split(/<body[^>]*>/)[1].replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.equal(body, "Skip to content Loading… This site needs JavaScript turned on.", f + ".html has visible hardcoded text: " + body);
  }
});

console.log(results.join("\n"));
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
