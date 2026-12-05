/* ============================================================================
   CORE LOGIC  (shared by the browser pages, the admin panel, the Netlify
   Functions and the test harness, so every rule lives in exactly one place)
   ----------------------------------------------------------------------------
   - content schema + sanitizing (what can be saved, and nothing else)
   - safe URL / image / embed handling
   - spreadsheet (CSV / pasted rows) import for schedule and roster
   - date and time parsing
   - the iCalendar feed builder
   - "getting started" checklist and saved-vs-defaults comparison
   ========================================================================== */

/* ------------------------------------------------------------------------ */
/* URLs                                                                      */
/* ------------------------------------------------------------------------ */

/** Returns the URL if it is a real http(s) link, otherwise "". Blocks
 *  javascript:, data:, vbscript:, protocol-relative and anything odd. */
export function safeUrl(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return "";
  if (/[\u0000-\u001f\u007f\s<>"'`\\]/.test(s)) return "";
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname || !u.hostname.includes(".")) return "";
    if (u.username || u.password) return "";
    return u.href;
  } catch { return ""; }
}

/** Email: simple and strict. */
export function safeEmail(raw) {
  const s = String(raw == null ? "" : raw).trim();
  return /^[^\s@<>"'()\\,;:]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) && s.length <= 120 ? s : "";
}

/** Image references: an uploaded image ("img:abc123") or a file shipped with
 *  the site ("/assets/..."). Anything else is dropped. */
export function safeImage(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (/^img:[a-z0-9]{8,40}$/.test(s)) return s;
  if (/^\/assets\/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp|svg)$/i.test(s) && !s.includes("..")) return s;
  return "";
}

/** Turns an image reference into a src for <img>. */
export function imageSrc(ref) {
  const s = safeImage(ref);
  if (!s) return "";
  if (s.startsWith("img:")) return "/api/images?id=" + s.slice(4);
  return s;
}

/** Google Maps directions link for an address (or "" when unknown). */
export function directionsUrl(address) {
  const a = String(address || "").trim();
  if (!a || isTBD(a)) return "";
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(a);
}

/** Video links -> embeddable player URL. Only YouTube, Vimeo and Google
 *  Drive are embedded; any other https link is shown as a "Watch" button. */
export function videoEmbed(raw) {
  const url = safeUrl(raw);
  if (!url) return { ok: false };
  const u = new URL(url);
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let m;
  if (host === "youtu.be" && (m = u.pathname.match(/^\/([\w-]{6,20})/)))
    return { ok: true, url, embed: "https://www.youtube-nocookie.com/embed/" + m[1], kind: "youtube" };
  if (host === "youtube.com") {
    const v = u.searchParams.get("v");
    if (v && /^[\w-]{6,20}$/.test(v)) return { ok: true, url, embed: "https://www.youtube-nocookie.com/embed/" + v, kind: "youtube" };
    if ((m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,20})/)))
      return { ok: true, url, embed: "https://www.youtube-nocookie.com/embed/" + m[1], kind: "youtube" };
  }
  if (host === "vimeo.com" && (m = u.pathname.match(/^\/(\d{5,12})/)))
    return { ok: true, url, embed: "https://player.vimeo.com/video/" + m[1], kind: "vimeo" };
  if (host === "player.vimeo.com" && (m = u.pathname.match(/^\/video\/(\d{5,12})/)))
    return { ok: true, url, embed: "https://player.vimeo.com/video/" + m[1], kind: "vimeo" };
  if (host === "drive.google.com") {
    m = u.pathname.match(/\/file\/d\/([\w-]{10,80})/);
    const id = m ? m[1] : u.searchParams.get("id");
    if (id && /^[\w-]{10,80}$/.test(id))
      return { ok: true, url, embed: "https://drive.google.com/file/d/" + id + "/preview", kind: "drive" };
  }
  return { ok: true, url, embed: "", kind: "link" };
}

/** Splits text into plain pieces and http(s) links, for safe rendering with
 *  textContent (no HTML is ever built from saved text). */
export function linkify(text) {
  const out = [];
  const s = String(text || "");
  const re = /https?:\/\/[^\s<>"']+/gi;
  let last = 0, m;
  while ((m = re.exec(s))) {
    let raw = m[0].replace(/[.,;:!?)]+$/, "");
    const url = safeUrl(raw);
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (url) out.push({ text: raw, href: url }); else out.push({ text: raw });
    last = m.index + raw.length;
    re.lastIndex = last;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/* ------------------------------------------------------------------------ */
/* Dates and times                                                           */
/* ------------------------------------------------------------------------ */

export function isTBD(v) {
  return /^\s*(tbd|tba|to be determined|to be announced|\?)\s*$/i.test(String(v || ""));
}

export function isISODate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Accepts 2027-03-14, 3/14/2027, 3/14/27, 3/14, "Mar 14", "March 14, 2027",
 *  "Sat 3/14". Returns YYYY-MM-DD or "". */
export function parseDate(raw, defaultYear) {
  let s = String(raw == null ? "" : raw).trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/, "");
  const pad = (n) => String(n).padStart(2, "0");
  const finish = (y, m, d) => {
    if (y < 100) y += 2000;
    const iso = y + "-" + pad(m) + "-" + pad(d);
    return isISODate(iso) ? iso : "";
  };
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return finish(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/)))
    return finish(m[3] ? +m[3] : +defaultYear, +m[1], +m[2]);
  if ((m = s.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/))) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3));
    if (mi >= 0) return finish(m[3] ? +m[3] : +defaultYear, mi + 1, +m[2]);
  }
  // Excel serial day numbers (e.g. 46460) when a sheet is copied oddly
  if ((m = s.match(/^(\d{5})$/))) {
    const dt = new Date(Date.UTC(1899, 11, 30) + (+m[1]) * 86400000);
    return finish(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return "";
}

/** "4pm", "4:00 pm", "16:00", "4:00PM" -> "4:00 PM". "" or TBD -> "TBD".
 *  Unrecognised text is returned unchanged (trimmed) so nothing is lost. */
export function normalizeTime(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || isTBD(s)) return "TBD";
  let m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m?\.?$/i);
  if (m) {
    const h = +m[1], mi = m[2] || "00";
    if (h >= 1 && h <= 12 && +mi < 60) return h + ":" + mi + " " + m[3].toUpperCase() + "M";
  }
  m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    let h = +m[1]; const mi = m[2];
    if (h <= 23 && +mi < 60) {
      const ap = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return h + ":" + mi + " " + ap;
    }
  }
  return s.slice(0, 40);
}

/** Parses "4:00 PM" or "3:00 - 4:30 PM" or "9:30 AM – 3:30 PM" or "12:00 PM".
 *  Returns { start: "HHMM00", end: "HHMM00"|null } in 24h, or null. */
export function parseTimeRange(raw) {
  const s = String(raw || "").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const one = "(\\d{1,2})(?::(\\d{2}))?\\s*([ap]\\.?m?\\.?)?";
  const re = new RegExp("^" + one + "(?:\\s*(?:-|to)\\s*" + one + ")?$", "i");
  const m = s.match(re);
  if (!m) return null;
  const ap1 = m[3] ? m[3][0].toLowerCase() : null;
  const ap2 = m[6] ? m[6][0].toLowerCase() : null;
  const conv = (h, mi, ap) => {
    h = +h; mi = mi ? +mi : 0;
    if (h > 23 || mi > 59) return null;
    if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === "p" ? 12 : 0); }
    return String(h).padStart(2, "0") + String(mi).padStart(2, "0") + "00";
  };
  const startAp = ap1 || ap2;
  if (!startAp && !(m[2] && +m[1] >= 13)) {
    // "16:00" is fine; a bare "4" with no am/pm is too ambiguous
    if (!m[2]) return null;
  }
  const start = conv(m[1], m[2], startAp);
  if (!start) return null;
  let end = null;
  if (m[4]) {
    end = conv(m[4], m[5], ap2 || ap1);
    if (end && end <= start && !ap2) end = null;
  }
  return { start, end };
}

export function formatDateLong(iso) {
  if (!isISODate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
export function formatDateShort(iso) {
  if (!isISODate(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
export function monthLabel(iso) {
  if (!isISODate(iso)) return "";
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Today's date as YYYY-MM-DD in the team's time zone. */
export function todayISO(tz, now) {
  const d = now || new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const g = (t) => parts.find((p) => p.type === t).value;
    return g("year") + "-" + g("month") + "-" + g("day");
  } catch { return d.toISOString().slice(0, 10); }
}

/* ------------------------------------------------------------------------ */
/* Names and grad years                                                      */
/* ------------------------------------------------------------------------ */

/** "Emma Smith" -> "Emma S." (firstInitial) ; "Mary Kate O'Neil" -> "Mary Kate O." */
export function formatPlayerName(raw, format) {
  let s = String(raw == null ? "" : raw).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!s) return "";
  if (format !== "firstInitial") return s;
  // "Smith, Emma" -> "Emma Smith"
  const comma = s.match(/^([^,]+),\s*(.+)$/);
  if (comma) s = comma[2] + " " + comma[1];
  const parts = s.split(" ");
  if (parts.length === 1) return parts[0];
  const last = parts.pop();
  const initial = (last.match(/[A-Za-z\u00C0-\u024F]/) || [""])[0].toUpperCase();
  return parts.join(" ") + (initial ? " " + initial + "." : "");
}

/** 2027, "27", "'27", "Class of 2027", or Fr/So/Jr/Sr relative to the
 *  season year (spring season 2027: Sr = 2027). Returns a number or 0. */
export function parseGradYear(raw, seasonYear) {
  const s = String(raw == null ? "" : raw).trim().toLowerCase();
  if (!s) return 0;
  let m = s.match(/(20\d{2})/);
  if (m) { const y = +m[1]; return y >= 2015 && y <= 2045 ? y : 0; }
  m = s.match(/^'?(\d{2})$/);
  if (m) return 2000 + +m[1];
  const y = +seasonYear || new Date().getFullYear();
  if (/^(sr|senior|12)/.test(s)) return y;
  if (/^(jr|junior|11)/.test(s)) return y + 1;
  if (/^(so|soph|sophomore|10)/.test(s)) return y + 2;
  if (/^(fr|fresh|freshman|9)/.test(s)) return y + 3;
  if (/^(8|8th)/.test(s)) return y + 4;
  return 0;
}

export function parsePosition(raw, positions) {
  const s = String(raw == null ? "" : raw).trim().toLowerCase();
  if (!s) return "";
  const list = positions || ["Attack", "Midfield", "Defense", "Goalie"];
  const alias = { a: "Attack", att: "Attack", attack: "Attack", m: "Midfield", mid: "Midfield", midfield: "Midfield",
    midfielder: "Midfield", d: "Defense", def: "Defense", defense: "Defense", defence: "Defense", g: "Goalie",
    gk: "Goalie", goal: "Goalie", goalie: "Goalie", goalkeeper: "Goalie" };
  const hit = alias[s] || list.find((p) => p.toLowerCase() === s);
  return hit && list.includes(hit) ? hit : "";
}

/** Minutes after midnight for sorting ("TBD" sorts last within a day). */
export function timeSortKey(t) {
  const r = parseTimeRange(t);
  return r ? r.start : "999999";
}
/** Sorts games in place by date, then start time. Stable. */
export function sortGames(games) {
  return games.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || timeSortKey(a.time).localeCompare(timeSortKey(b.time)));
}

/* ------------------------------------------------------------------------ */
/* IDs                                                                       */
/* ------------------------------------------------------------------------ */

export function newId(prefix) {
  let r = "";
  const cs = "abcdefghijklmnopqrstuvwxyz0123456789";
  const c = (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.getRandomValues) ? globalThis.crypto : null;
  if (c) { const a = new Uint8Array(10); c.getRandomValues(a); for (const b of a) r += cs[b % 36]; }
  else for (let i = 0; i < 10; i++) r += cs[Math.floor(Math.random() * 36)];
  return (prefix || "x") + "-" + r;
}

/* ------------------------------------------------------------------------ */
/* Schema + sanitizing                                                       */
/* ------------------------------------------------------------------------ */

// Words that must never appear as data fields. Anything with these keys is
// dropped wherever it shows up, as a second line of defence behind the
// schema (which already only keeps known fields).
export const SENSITIVE_KEY = /allerg|medic|phone|cell|mobile|parent|guardian|mother|father|birth|dob|address_home|home_?address|ssn|insurance|health|emergency/i;

const S = {
  str: (max = 200) => ({ t: "str", max }),
  text: (max = 4000) => ({ t: "text", max }),
  bool: (d = false) => ({ t: "bool", d }),
  int: (min, max, d = 0) => ({ t: "int", min, max, d }),
  date: () => ({ t: "date" }),
  url: () => ({ t: "url" }),
  email: () => ({ t: "email" }),
  img: () => ({ t: "img" }),
  id: () => ({ t: "id" }),
  oneOf: (v, d) => ({ t: "enum", v, d }),
  obj: (f) => ({ t: "obj", f }),
  arr: (of, max = 300) => ({ t: "arr", of, max }),
};

const PAGE_IDS = ["home", "schedule", "roster", "meals", "sponsors", "info"];
export const SECTION_IDS = {
  home: ["quick", "photo", "stats", "next", "dates", "announcements", "videos"],
  schedule: ["games", "events", "calendar"],
  roster: ["players"],
  meals: ["how", "signup"],
  sponsors: ["sponsorText", "tiers", "sponsorList"],
  info: ["blocks", "contacts", "links"],
};

const sectionSchema = S.arr(S.obj({ id: S.id(), title: S.str(80), show: S.bool(true) }), 20);

export const GAME_SCHEMA = S.obj({
  id: S.id(), date: S.date(), time: S.str(40), opponent: S.str(80),
  home: S.bool(false), level: S.str(30), site: S.str(120), address: S.str(200),
  note: S.text(500), mealNote: S.text(300), noMeal: S.bool(false),
  status: S.oneOf(["scheduled", "cancelled", "postponed"], "scheduled"),
  rescheduledFrom: S.date(), updatedAt: S.str(30), seq: S.int(0, 100000, 0),
  sample: S.bool(false),
});

export const PLAYER_SCHEMA = S.obj({
  id: S.id(), number: S.str(4), name: S.str(60), gradYear: S.int(0, 2045, 0),
  position: S.str(20), captain: S.bool(false), sample: S.bool(false),
});

export const CONTENT_SCHEMA = S.obj({
  _schema: S.int(1, 99, 1),
  season: S.obj({ label: S.str(40), year: S.int(2020, 2100, 2027) }),
  site: S.obj({
    brandTop: S.str(40), brandBottom: S.str(40), orgName: S.str(80), teamName: S.str(80),
    email: S.email(), logo: S.img(), teamPhoto: S.img(), teamPhotoAlt: S.str(200),
    teamPhotoCaption: S.str(120), footerNote: S.str(300), taxId: S.str(30), mailingAddress: S.text(200),
  }),
  banner: S.obj({ show: S.bool(true), label: S.str(40), text: S.text(600) }),
  pages: S.arr(S.obj({ id: S.id(), label: S.str(30), show: S.bool(true), eyebrow: S.str(80), title: S.str(80), lede: S.text(500) }), 12),
  sections: S.obj(Object.fromEntries(PAGE_IDS.map((p) => [p, sectionSchema]))),
  text: { t: "map", of: S.text(800), max: 60 },
  schedule: S.obj({ showNotFinal: S.bool(true) }),
  meals: S.obj({ defaultNeeded: S.oneOf(["away", "all", "none"], "away") }),
  games: S.arr(GAME_SCHEMA, 120),
  roster: S.obj({ showPosition: S.bool(false), players: S.arr(PLAYER_SCHEMA, 120) }),
  dates: S.arr(S.obj({ id: S.id(), date: S.date(), endDate: S.date(), dateText: S.str(60), time: S.str(40),
    title: S.str(100), place: S.str(150), detail: S.text(800), image: S.img(), link: S.url(), inFeed: S.bool(true) }), 80),
  announcements: S.arr(S.obj({ id: S.id(), date: S.date(), title: S.str(120), body: S.text(2000),
    image: S.img(), link: S.url(), linkLabel: S.str(40) }), 60),
  videos: S.arr(S.obj({ id: S.id(), title: S.str(120), url: S.url() }), 40),
  contacts: S.arr(S.obj({ id: S.id(), name: S.str(80), role: S.str(80), email: S.email() }), 40),
  infoBlocks: S.arr(S.obj({ id: S.id(), title: S.str(100), body: S.text(2000) }), 30),
  links: S.arr(S.obj({ id: S.id(), label: S.str(80), url: S.url(), desc: S.str(140) }), 40),
  sponsors: S.obj({
    text: S.text(2000), formUrl: S.url(), deadline: S.date(),
    tiers: S.arr(S.obj({ id: S.id(), name: S.str(60), amount: S.str(30), perks: S.text(400) }), 12),
    list: S.arr(S.obj({ id: S.id(), name: S.str(80), tier: S.str(60), url: S.url(), logo: S.img() }), 150),
  }),
});

export const PRIVATE_SCHEMA = S.obj({ teamInfoSheetUrl: S.url(), groupMeNote: S.text(500) });

function cleanStr(v, max, multiline) {
  let s = String(v == null ? "" : v);
  // strip control chars (keep newlines/tabs in multiline text), angle brackets
  s = s.replace(multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, multiline ? "" : " ");
  s = s.replace(/[<>]/g, "");
  if (multiline) s = s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
  else s = s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}

export function sanitize(spec, v) {
  switch (spec.t) {
    case "str": return cleanStr(v, spec.max, false);
    case "text": return cleanStr(v, spec.max, true);
    case "bool": return typeof v === "boolean" ? v : (v == null ? !!spec.d : v === "true" || v === 1 || v === "1");
    case "int": { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= spec.min && n <= spec.max ? n : spec.d; }
    case "date": { const s = String(v || "").trim(); return isISODate(s) ? s : ""; }
    case "url": return safeUrl(v);
    case "email": return safeEmail(v);
    case "img": return safeImage(v);
    case "id": { const s = String(v || "").trim(); return /^[A-Za-z0-9_-]{1,40}$/.test(s) ? s : newId("i"); }
    case "enum": return spec.v.includes(v) ? v : spec.d;
    case "arr": return Array.isArray(v) ? v.slice(0, spec.max).map((x) => sanitize(spec.of, x)) : [];
    case "map": {
      const out = {};
      if (v && typeof v === "object") for (const k of Object.keys(v).slice(0, spec.max)) {
        if (/^[A-Za-z0-9_]{1,40}$/.test(k) && !SENSITIVE_KEY.test(k)) out[k] = sanitize(spec.of, v[k]);
      }
      return out;
    }
    case "obj": {
      const src = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      const out = {};
      for (const k of Object.keys(spec.f)) out[k] = sanitize(spec.f[k], src[k]);
      return out;
    }
  }
  return null;
}

/** Full content clean-up. Unknown fields are dropped, every string is
 *  cleaned, every link must be http(s), player names are reduced to the
 *  approved format, and the fixed pages/sections are always present. */
export function sanitizeContent(raw, defaults, team) {
  const c = sanitize(CONTENT_SCHEMA, raw || {});
  const fmt = (team && team.rosterNameFormat) || "firstInitial";
  const positions = (team && team.positions) || ["Attack", "Midfield", "Defense", "Goalie"];
  c.roster.players = c.roster.players
    .map((p) => Object.assign(p, {
      name: formatPlayerName(p.name, fmt),
      number: String(p.number).replace(/[^0-9]/g, "").slice(0, 3),
      position: parsePosition(p.position, positions),
    }))
    .filter((p) => p.name);
  c.games = c.games.filter((g) => isISODate(g.date));
  c.games.forEach((g) => { g.time = normalizeTime(g.time); });
  sortGames(c.games);
  // pages: keep known ids, unique, add any missing from defaults (hidden)
  const seen = new Set();
  c.pages = c.pages.filter((p) => PAGE_IDS.includes(p.id) && !seen.has(p.id) && seen.add(p.id));
  for (const dp of (defaults && defaults.pages) || []) {
    if (!seen.has(dp.id)) c.pages.push(Object.assign({}, dp, { show: false }));
  }
  const home = c.pages.find((p) => p.id === "home");
  if (home) home.show = true;
  for (const pid of PAGE_IDS) {
    const allowed = SECTION_IDS[pid];
    const s2 = new Set();
    c.sections[pid] = (c.sections[pid] || []).filter((s) => allowed.includes(s.id) && !s2.has(s.id) && s2.add(s.id));
    const ds = (defaults && defaults.sections && defaults.sections[pid]) || [];
    // A section added in a code update is placed where the defaults put it
    // (after the section that comes before it), not tacked on the end.
    ds.forEach((sec, i) => {
      if (s2.has(sec.id)) return;
      const prev = ds.slice(0, i).reverse().find((x) => s2.has(x.id));
      const at = prev ? c.sections[pid].findIndex((x) => x.id === prev.id) + 1 : 0;
      c.sections[pid].splice(at, 0, Object.assign({}, sec));
      s2.add(sec.id);
    });
  }
  // wording: fill gaps from defaults so a missing key never shows blank
  if (defaults && defaults.text) for (const k of Object.keys(defaults.text)) if (!(k in c.text)) c.text[k] = defaults.text[k];
  // stable unique ids in every list
  const fixIds = (arr) => { const ids = new Set(); for (const x of arr) { if (ids.has(x.id)) x.id = newId("i"); ids.add(x.id); } };
  [c.games, c.roster.players, c.dates, c.announcements, c.videos, c.contacts, c.infoBlocks, c.links,
   c.sponsors.tiers, c.sponsors.list].forEach(fixIds);
  return c;
}

export function sanitizePrivate(raw) {
  const p = sanitize(PRIVATE_SCHEMA, raw || {});
  // Must be a Google Sheet/Drive link. Other links are refused.
  if (p.teamInfoSheetUrl && !/^https:\/\/(docs|drive)\.google\.com\//.test(p.teamInfoSheetUrl)) p.teamInfoSheetUrl = "";
  return p;
}

/** Sign-up records: family name and what they're bringing. No contact
 *  details are accepted. */
export function sanitizeSignup(raw) {
  const r = raw || {};
  return {
    family: cleanStr(r.family, 60, false),
    bringing: cleanStr(r.bringing, 140, false),
    at: isFinite(Date.parse(r.at)) ? new Date(r.at).toISOString() : new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------------ */
/* Spreadsheet import                                                        */
/* ------------------------------------------------------------------------ */

/** Parses CSV or tab-separated text (what you get when you copy cells from
 *  Excel or Google Sheets). Handles quoted fields. Returns rows of strings. */
export function parseDelimited(text) {
  const src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = src.split("\n").find((l) => l.trim()) || "";
  const delim = firstLine.includes("\t") ? "\t" : (firstLine.split(";").length > firstLine.split(",").length ? ";" : ",");
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"' && field === "") q = true;
    else if (ch === delim) { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

const norm = (h) => String(h || "").toLowerCase().replace(/[^a-z0-9#]/g, "");

const SCHEDULE_COLS = {
  date: ["date", "day", "gamedate"],
  time: ["time", "start", "starttime", "gametime"],
  opponent: ["opponent", "vs", "team", "against", "opponents"],
  homeAway: ["homeaway", "ha", "home", "away", "homeoraway", "location type", "venue"],
  level: ["level", "team level", "squad", "varsityjv"],
  site: ["location", "site", "field", "place", "where", "facility"],
  address: ["address", "streetaddress", "directions", "fulladdress"],
  note: ["notes", "note", "bus", "bustime", "arrival", "comments", "details", "departure"],
};
const ROSTER_COLS = {
  number: ["#", "no", "number", "num", "jersey", "jerseynumber", "jersey#"],
  name: ["name", "player", "playername", "fullname"],
  first: ["first", "firstname", "fname", "given"],
  last: ["last", "lastname", "lname", "surname", "family name"],
  gradYear: ["gradyear", "graduationyear", "class", "classof", "year", "grad", "grade", "yr"],
  position: ["position", "pos"],
  captain: ["captain", "capt", "c", "cpt"],
};

function mapHeaders(header, cols) {
  const map = {}, ignored = [];
  header.forEach((h, i) => {
    const n = norm(h);
    let hit = null;
    for (const [k, names] of Object.entries(cols)) {
      if (names.map(norm).includes(n)) { hit = k; break; }
    }
    if (hit && !(hit in map)) map[hit] = i;
    else if (h) ignored.push(h);
  });
  return { map, ignored };
}

function looksLikeHeader(row, cols) {
  return row.some((c) => Object.values(cols).some((names) => names.map(norm).includes(norm(c))));
}

/** Schedule import. Required: date and opponent. Time / location / address
 *  may be blank or TBD. Returns { games, errors, ignored, sensitiveIgnored }. */
export function importSchedule(text, opts) {
  const o = opts || {};
  const rows = parseDelimited(text);
  const res = { games: [], errors: [], ignored: [], sensitiveIgnored: [] };
  if (!rows.length) { res.errors.push("Nothing to import. Paste rows or choose a CSV file."); return res; }
  let header = rows[0], body = rows.slice(1);
  if (!looksLikeHeader(header, SCHEDULE_COLS)) {
    header = ["Date", "Time", "Opponent", "Home/Away", "Location", "Address", "Notes"];
    body = rows;
  }
  const { map, ignored } = mapHeaders(header, SCHEDULE_COLS);
  res.ignored = ignored;
  res.sensitiveIgnored = ignored.filter((h) => SENSITIVE_KEY.test(h) || /email|contact/i.test(h));
  if (!("date" in map) || !("opponent" in map)) {
    res.errors.push("Couldn't find a Date column and an Opponent column. Use the template's column names.");
    return res;
  }
  const year = o.seasonYear || new Date().getFullYear();
  body.forEach((r, i) => {
    const get = (k) => (k in map ? r[map[k]] || "" : "");
    const rowNo = i + 2;
    const date = parseDate(get("date"), year);
    const opponent = cleanStr(get("opponent"), 80, false).replace(/^(vs\.?|at|@)\s+/i, "");
    if (!date) { res.errors.push("Row " + rowNo + ": date \u201c" + get("date") + "\u201d isn't a date (use 3/14/2027)."); return; }
    if (!opponent) { res.errors.push("Row " + rowNo + ": opponent is missing."); return; }
    const ha = get("homeAway").toLowerCase().trim();
    const rawOpp = get("opponent").toLowerCase();
    let home = /^(h|home|vs\.?)$/.test(ha) || (!ha && /^vs/.test(rawOpp));
    if (/^(a|away|at|@)$/.test(ha) || /^(at|@)\s/.test(rawOpp)) home = false;
    const site = cleanStr(get("site"), 120, false);
    const address = cleanStr(get("address"), 200, false);
    const needed = o.defaultNeeded || "away";
    res.games.push({
      id: newId("g"), date, time: normalizeTime(get("time")), opponent, home,
      level: cleanStr(get("level"), 30, false), site: site || "TBD", address,
      note: cleanStr(get("note"), 500, true), mealNote: "",
      noMeal: needed === "none" ? true : needed === "away" ? home : false,
      status: "scheduled", rescheduledFrom: "", updatedAt: new Date().toISOString(), seq: 0, sample: false,
    });
  });
  return res;
}

/** Roster import. Only number, name and grad year (plus optional position
 *  and captain) are read. Every other column is ignored and never saved. */
export function importRoster(text, opts) {
  const o = opts || {};
  const rows = parseDelimited(text);
  const res = { players: [], errors: [], ignored: [], sensitiveIgnored: [] };
  if (!rows.length) { res.errors.push("Nothing to import. Paste rows or choose a CSV file."); return res; }
  let header = rows[0], body = rows.slice(1);
  if (!looksLikeHeader(header, ROSTER_COLS)) { header = ["#", "Name", "Grad Year", "Position"]; body = rows; }
  const { map, ignored } = mapHeaders(header, ROSTER_COLS);
  res.ignored = ignored;
  res.sensitiveIgnored = ignored.filter((h) => SENSITIVE_KEY.test(h) || /email|contact|allergy/i.test(h));
  if (!("name" in map) && !("first" in map)) {
    res.errors.push("Couldn't find a Name column (or First and Last columns). Use the template's column names.");
    return res;
  }
  body.forEach((r, i) => {
    const get = (k) => (k in map ? r[map[k]] || "" : "");
    const rowNo = i + 2;
    const rawName = "name" in map ? get("name") : (get("first") + " " + get("last"));
    const name = formatPlayerName(rawName, o.nameFormat || "firstInitial");
    if (!name) { res.errors.push("Row " + rowNo + ": name is missing."); return; }
    const gy = parseGradYear(get("gradYear"), o.seasonYear);
    if (get("gradYear") && !gy) res.errors.push("Row " + rowNo + ": grad year \u201c" + get("gradYear") + "\u201d not understood; left blank.");
    res.players.push({
      id: newId("p"), number: get("number").replace(/[^0-9]/g, "").slice(0, 3), name, gradYear: gy,
      position: parsePosition(get("position"), o.positions), captain: /^(y|yes|x|true|c|captain|1)$/i.test(get("captain")),
      sample: false,
    });
  });
  return res;
}

export const SCHEDULE_TEMPLATE =
  "Date,Time,Opponent,Home/Away,Level,Location,Address,Notes\n" +
  "3/16/2027,4:00 PM,Penn-Trafford,Away,Varsity,Penn-Trafford HS,\"3101 McCormick Rd, Harrison City, PA 15636\",Bus leaves 2:45 PM\n" +
  "3/18/2027,TBD,Hempfield,Home,Varsity,Knights Stadium,TBD,\n";
export const ROSTER_TEMPLATE =
  "#,Name,Grad Year,Position,Captain\n" +
  "7,Emma Smith,2027,Midfield,yes\n" +
  "12,Ava Jones,2029,Attack,\n";

export function toCSV(rows) {
  const q = (v) => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------------ */
/* Calendar feed (iCalendar / .ics)                                          */
/* ------------------------------------------------------------------------ */

function icsStamp(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + "T" +
    p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + "Z";
}
function icsEsc(s) {
  return String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
/** Fold at 75 octets (UTF-8 safe), per RFC 5545. */
function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = ""; let curLen = 0; let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curLen + n > limit) { out.push(cur); cur = ""; curLen = 0; limit = 74; }
    cur += ch; curLen += n;
  }
  if (cur) out.push(cur);
  return out.join("\r\n ");
}
function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
function addHours(hhmmss, h) {
  const H = Math.min(23, +hhmmss.slice(0, 2) + h);
  return String(H).padStart(2, "0") + hhmmss.slice(2);
}

/** Builds the full calendar. Works with zero games. Sample items are never
 *  included. `siteUrl` is the site's own address (taken from the request). */
export function buildICS(content, signups, team, siteUrl, now) {
  const c = content || {};
  const tz = (team && team.timeZone) || "America/New_York";
  const prefix = (team && team.calendarPrefix) || "";
  const calName = (team && team.calendarName) || (c.site && c.site.teamName) || "Team";
  const host = (() => { try { return new URL(siteUrl).host; } catch { return "team-site"; } })();
  const base = String(siteUrl || "").replace(/\/+$/, "");
  const stampNow = icsStamp(now || new Date());
  const savedAt = c._savedAt && isFinite(Date.parse(c._savedAt)) ? new Date(c._savedAt) : null;
  const L = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//" + calName + "//Booster Site//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:" + icsEsc(calName), "X-WR-TIMEZONE:" + tz,
    "X-WR-CALDESC:" + icsEsc("Games and team dates from " + host),
    "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];
  if (savedAt) L.push("LAST-MODIFIED:" + icsStamp(savedAt));
  if (tz === "America/New_York") L.push(
    "BEGIN:VTIMEZONE", "TZID:America/New_York",
    "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0400", "TZNAME:EDT",
    "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
    "BEGIN:STANDARD", "TZOFFSETFROM:-0400", "TZOFFSETTO:-0500", "TZNAME:EST",
    "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
    "END:VTIMEZONE");

  const hours = (team && team.gameLengthHours) || 2;
  const ev = (o) => {
    L.push("BEGIN:VEVENT");
    L.push("UID:" + o.uid + "@" + host);
    L.push("DTSTAMP:" + stampNow);
    L.push("LAST-MODIFIED:" + icsStamp(o.modified || savedAt || now || new Date()));
    L.push("SEQUENCE:" + (o.seq || 0));
    const tr = o.timeRange;
    const day = o.date.replace(/-/g, "");
    if (tr) {
      L.push("DTSTART;TZID=" + tz + ":" + day + "T" + tr.start);
      L.push("DTEND;TZID=" + tz + ":" + day + "T" + (tr.end || addHours(tr.start, o.defaultHours || 1)));
    } else {
      L.push("DTSTART;VALUE=DATE:" + day);
      L.push("DTEND;VALUE=DATE:" + addDays(o.endDate && o.endDate > o.date ? o.endDate : o.date, 1).replace(/-/g, ""));
    }
    L.push(icsFold("SUMMARY:" + icsEsc(o.summary)));
    if (o.location) L.push(icsFold("LOCATION:" + icsEsc(o.location)));
    L.push(icsFold("DESCRIPTION:" + icsEsc(o.description)));
    if (base) L.push(icsFold("URL:" + base + (o.path || "/")));
    L.push("STATUS:" + (o.cancelled ? "CANCELLED" : "CONFIRMED"));
    L.push("TRANSP:" + (tr ? "OPAQUE" : "TRANSPARENT"));
    L.push("END:VEVENT");
  };

  const games = Array.isArray(c.games) ? c.games : [];
  for (const g of games) {
    if (g.sample || !isISODate(g.date)) continue;
    const cancelled = g.status === "cancelled";
    const postponed = g.status === "postponed";
    const meal = signups && signups[g.id];
    const desc = [];
    if (cancelled) desc.push("CANCELLED");
    if (postponed) desc.push("POSTPONED: new date to be announced");
    if (g.rescheduledFrom && g.rescheduledFrom !== g.date) desc.push("Rescheduled from " + formatDateLong(g.rescheduledFrom));
    if (g.level) desc.push("Level: " + g.level);
    if (!parseTimeRange(g.time)) desc.push("Time: " + (g.time && !isTBD(g.time) ? g.time : "TBD"));
    if (g.site && !isTBD(g.site)) desc.push("Site: " + g.site);
    if (g.note) desc.push(g.note);
    if (g.mealNote) desc.push("Meal note: " + g.mealNote);
    if (!g.noMeal && !cancelled) {
      if (meal && meal.family) desc.push("Team meal: " + meal.family + (meal.bringing ? " (" + meal.bringing + ")" : ""));
      else desc.push("Team meal: still open. Sign up at " + (base ? base + "/meals.html" : "the team site"));
    }
    if (base) desc.push(base + "/schedule.html");
    const tr = parseTimeRange(g.time);
    const loc = [g.address, g.site].find((x) => x && !isTBD(x)) || "";
    const vsAt = (g.home ? "vs " : "at ") + (g.opponent || "TBD");
    ev({
      uid: "game-" + g.id, date: g.date, timeRange: tr ? { start: tr.start, end: null } : null, defaultHours: hours,
      summary: (cancelled ? "CANCELLED: " : postponed ? "POSTPONED: " : "") + (prefix ? prefix + " " : "") + (g.level && !/^varsity$/i.test(g.level) ? g.level + " " : "") + vsAt,
      location: loc, description: desc.join("\n"), cancelled,
      modified: g.updatedAt && isFinite(Date.parse(g.updatedAt)) ? new Date(g.updatedAt) : null,
      seq: g.seq || 0, path: "/schedule.html",
    });
  }

  const dates = Array.isArray(c.dates) ? c.dates : [];
  for (const d of dates) {
    if (d.sample || !d.inFeed || !isISODate(d.date)) continue;
    const desc = [];
    if (d.time && !parseTimeRange(d.time)) desc.push(d.time);
    if (d.detail) desc.push(d.detail);
    if (d.link) desc.push(d.link);
    if (base) desc.push(base + "/");
    ev({
      uid: "date-" + d.id, date: d.date, endDate: d.endDate, timeRange: parseTimeRange(d.time), defaultHours: 1,
      summary: d.title || "Team event", location: d.place || "", description: desc.join("\n"), path: "/",
    });
  }

  L.push("END:VCALENDAR");
  return L.map((l) => (l.includes("\r\n ") ? l : icsFold(l))).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------------ */
/* Admin helpers                                                             */
/* ------------------------------------------------------------------------ */

/** The admin home screen's "getting started" checklist. */
export function checklist(c) {
  const real = (arr) => (arr || []).filter((x) => !x.sample);
  return [
    { id: "schedule", label: "Add the game schedule", done: real(c.games).length > 0, tab: "schedule" },
    { id: "roster", label: "Add the roster", done: real(c.roster && c.roster.players).length > 0, tab: "roster" },
    { id: "contacts", label: "Add booster contacts", done: (c.contacts || []).length > 0, tab: "info" },
    { id: "sponsors", label: "Add sponsors", done: ((c.sponsors && c.sponsors.list) || []).length > 0, tab: "sponsors" },
    { id: "photo", label: "Upload a team photo", done: !!(c.site && c.site.teamPhoto), tab: "site" },
    { id: "banner", label: "Set the home-page banner", done: !!(c.banner && c.banner.show && c.banner.text), tab: "site" },
  ];
}

/** Admin "sections" that can be compared with, and reset to, defaults.
 *  Each maps to one or more top-level keys of the content. */
export const EDIT_SECTIONS = {
  site: { label: "Site details & banner", keys: ["site", "banner", "season"] },
  pages: { label: "Pages, sections & wording", keys: ["pages", "sections", "text"] },
  schedule: { label: "Schedule", keys: ["games", "schedule"] },
  roster: { label: "Roster", keys: ["roster"] },
  meals: { label: "Team meals settings", keys: ["meals"] },
  dates: { label: "Dates to circle", keys: ["dates"] },
  news: { label: "Announcements & videos", keys: ["announcements", "videos"] },
  info: { label: "Contacts, info & links", keys: ["contacts", "infoBlocks", "links"] },
  sponsors: { label: "Sponsors", keys: ["sponsors"] },
};

function stable(v) {
  return JSON.stringify(v, (k, x) => (k === "updatedAt" ? undefined : x));
}
export function sectionMatchesDefaults(content, defaults, sectionKey) {
  const s = EDIT_SECTIONS[sectionKey];
  if (!s) return false;
  return s.keys.every((k) => stable(content[k]) === stable(defaults[k]));
}

/** Removes every item marked as sample. */
export function clearSample(content) {
  const c = JSON.parse(JSON.stringify(content));
  c.games = (c.games || []).filter((g) => !g.sample);
  if (c.roster) c.roster.players = (c.roster.players || []).filter((p) => !p.sample);
  return c;
}
export function hasSample(content) {
  return (content.games || []).some((g) => g.sample) || ((content.roster && content.roster.players) || []).some((p) => p.sample);
}

/** Sample games and players to preview the design. Clearly marked. */
export function sampleData(seasonYear) {
  const y = seasonYear || 2027;
  const opp = ["Penn-Trafford", "Hempfield", "Latrobe", "Franklin Regional", "Greensburg Salem", "Kiski Area"];
  const games = opp.map((o, i) => ({
    id: newId("g"), date: y + "-03-" + String(16 + i * 2).padStart(2, "0"), time: i === 2 ? "TBD" : (i % 2 ? "6:00 PM" : "4:00 PM"),
    opponent: o + " (sample)", home: i % 2 === 1, level: "Varsity", site: i % 2 ? "Knights Stadium" : "TBD",
    address: i % 2 ? "251 McMahon Dr, North Huntingdon, PA 15642" : "TBD", note: i === 0 ? "Sample: bus leaves 2:45 PM" : "",
    mealNote: "", noMeal: i % 2 === 1, status: i === 4 ? "cancelled" : "scheduled", rescheduledFrom: "",
    updatedAt: new Date().toISOString(), seq: 0, sample: true,
  }));
  const names = ["Sample Player A.", "Sample Player B.", "Sample Player C.", "Sample Player D."];
  const players = names.map((n, i) => ({ id: newId("p"), number: String(3 + i * 5), name: n, gradYear: y + i,
    position: ["Attack", "Midfield", "Defense", "Goalie"][i], captain: i === 0, sample: true }));
  return { games, players };
}

/** Replaces "{season}" in page wording with the season label. */
export function fill(text, content) {
  return String(text || "").replace(/\{season\}/g, (content.season && content.season.label) || "");
}
