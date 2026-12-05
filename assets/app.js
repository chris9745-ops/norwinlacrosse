/* ============================================================================
   PUBLIC PAGES
   Every word, title, label and list on the public pages comes from the saved
   content in the database (/api/content). Nothing is typed into the HTML.
   All saved text is inserted with textContent, never as HTML.
   ========================================================================== */
import { TEAM, DEFAULTS } from "./team-config.mjs";
import {
  sanitizeContent, safeUrl, imageSrc, directionsUrl, videoEmbed, linkify, isTBD,
  isISODate, formatDateLong, formatDateShort, monthLabel, todayISO, fill, toCSV,
} from "./core.mjs";

const PAGE = document.body.dataset.page || "home";
const TODAY = todayISO(TEAM.timeZone);
let C = null;          // content
let SIGNUPS = {};
let PREVIEW = false;   // true when the database couldn't be reached

/* ---------------- tiny DOM helper (text only, never innerHTML) ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "href") { const u = /^(mailto:|webcal:|\/|[a-z]+\.html)/.test(v) ? v : safeUrl(v); if (u) el.setAttribute("href", u); }
    else if (k === "src") el.setAttribute("src", v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
/* Plain text with paragraphs and clickable http(s) links. */
function prose(text, cls) {
  const box = h("div", { class: "prose" + (cls ? " " + cls : "") });
  for (const para of String(text || "").split(/\n\s*\n/)) {
    if (!para.trim()) continue;
    const p = h("p");
    para.split("\n").forEach((line, i) => {
      if (i) p.append(h("br"));
      for (const part of linkify(line)) p.append(part.href ? h("a", { href: part.href, target: "_blank", rel: "noopener" }, part.text) : part.text);
    });
    box.append(p);
  }
  return box;
}
const T = (k) => (C.text && C.text[k]) || "";

/* ---------------- branding ---------------- */
function applyColors() {
  const r = document.documentElement.style;
  r.setProperty("--navy", TEAM.colors.navy);
  r.setProperty("--navy-2", TEAM.colors.navy2);
  r.setProperty("--gold", TEAM.colors.gold);
}
export function badge() {
  if (C.site.logo) return h("img", { class: "mark", src: imageSrc(C.site.logo), alt: "" });
  return h("img", { class: "mark", src: "/assets/placeholder-badge.svg", alt: "" });
}

function header() {
  const top = document.getElementById("topbar");
  top.replaceChildren();
  const nav = h("nav", { "aria-label": "Main" });
  for (const p of C.pages) {
    if (!p.show) continue;
    nav.append(h("a", { href: p.id === "home" ? "index.html" : p.id + ".html", class: p.id === PAGE ? "on" : null,
      "aria-current": p.id === PAGE ? "page" : null }, p.label));
  }
  top.append(h("div", { class: "wrap" },
    h("a", { class: "markwrap", href: "index.html", "aria-label": C.site.teamName + " home" }, badge()),
    h("a", { class: "brand", href: "index.html" },
      h("b", {}, C.site.brandTop), h("b", { class: "two" }, C.site.brandBottom),
      h("small", {}, C.season.label)),
    nav));
}

function footer() {
  const f = document.getElementById("footer");
  f.className = "site";
  f.replaceChildren();
  const quick = h("ul", { class: "flinks" });
  quick.style.listStyle = "none"; quick.style.padding = "0"; quick.style.margin = "0";
  for (const l of C.links.slice(0, 8)) if (l.url) quick.append(h("li", {}, h("a", { href: l.url, target: "_blank", rel: "noopener" }, l.label)));
  quick.append(h("li", {}, h("a", { href: webcalUrl() }, "Subscribe to the calendar")));
  const about = h("div", {}, h("h4", {}, C.site.orgName),
    C.site.email ? h("p", {}, h("a", { href: "mailto:" + C.site.email }, C.site.email)) : null,
    C.site.mailingAddress ? prose(C.site.mailingAddress) : null,
    C.site.taxId ? h("p", { class: "small" }, "Tax ID " + C.site.taxId) : null);
  f.append(h("div", { class: "wrap" },
    h("div", { class: "cols" }, about, h("div", {}, h("h4", {}, "Quick links"), quick)),
    h("div", { class: "fine" }, C.site.footerNote, " ", h("a", { href: "admin.html" }, "Organizer login"))));
}

/* ---------------- calendar links ---------------- */
function webcalUrl() { return "webcal://" + location.host + "/api/calendar.ics"; }
function httpsCalUrl() { return location.origin + "/api/calendar.ics"; }

/* ---------------- pieces ---------------- */
function pageHead(page) {
  return h("div", { class: "pagehead" },
    page.eyebrow ? h("p", { class: "eyebrow dark" }, fill(page.eyebrow, C)) : null,
    h("h1", {}, fill(page.title, C)),
    page.lede ? h("p", { class: "lede" }, fill(page.lede, C)) : null);
}
function banner() {
  if (!C.banner.show || !C.banner.text) return null;
  const n = h("div", { class: "notice", role: "note" });
  if (C.banner.label) n.append(h("b", {}, C.banner.label + ": "));
  const body = prose(C.banner.text);
  // keep a one-paragraph banner on one line with its label
  if (body.children.length === 1) n.append(...body.firstChild.childNodes); else n.append(body);
  return n;
}
const empty = (text) => h("div", { class: "empty" }, text);
const sec = (s, ...kids) => h("section", { class: "sec", id: "sec-" + s.id }, s.title ? h("h2", {}, s.title) : null, ...kids);

const realGames = () => C.games.slice().sort((a, b) => (a.date + timeKey(a.time)).localeCompare(b.date + timeKey(b.time)));
function timeKey(t) {
  const m = String(t || "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return "99";
  return String((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0)).padStart(2, "0") + m[2];
}
const upcoming = (g) => g.date >= TODAY;
const needsMeal = (g) => !g.noMeal && g.status === "scheduled";

function gameRow(g, opts) {
  const o = opts || {};
  const cancelled = g.status === "cancelled", postponed = g.status === "postponed";
  const badges = h("div", { class: "badges" },
    h("span", { class: "badge " + (g.home ? "home" : "away") }, g.home ? "Home" : "Away"),
    g.level ? h("span", { class: "badge level" }, g.level) : null,
    cancelled ? h("span", { class: "badge cancel" }, "Cancelled") : null,
    postponed ? h("span", { class: "badge post" }, "Postponed") : null,
    g.rescheduledFrom && g.rescheduledFrom !== g.date ? h("span", { class: "badge resched" }, "Moved from " + formatDateShort(g.rescheduledFrom)) : null,
    g.sample ? h("span", { class: "badge sample" }, "Sample") : null);
  const timeTxt = !g.time || isTBD(g.time) ? "Time TBD" : g.time;
  const dir = directionsUrl(g.address);
  const siteTxt = g.site && !isTBD(g.site) ? g.site : "Location TBD";
  const what = h("div", { class: "what" },
    h("h3", {}, (g.home ? "vs " : "at ") + (g.opponent || "TBD")),
    h("div", { class: "site" }, siteTxt,
      dir ? h("a", { class: "dirlink", href: dir, target: "_blank", rel: "noopener", "aria-label": "Directions to " + siteTxt }, "Directions") : null),
    badges,
    g.note ? h("div", { class: "note" }, g.note) : null,
    g.mealNote && o.showMealNote ? h("div", { class: "busnote" }, g.mealNote) : null);
  const row = h("article", { class: "game" + (g.home ? " homegame" : "") + (g.date < TODAY ? " past" : "") + (cancelled ? " cancelled" : "") },
    h("div", { class: "when" }, h("b", {}, formatDateLong(g.date)), timeTxt), what);
  if (o.meal) row.append(o.meal(g)); else row.append(h("div"));
  return row;
}

function mealCell(g) {
  const box = h("div", { class: "meal" });
  if (!needsMeal(g)) { box.append(h("span", { class: "mealtag none" }, "No team meal")); return box; }
  const s = SIGNUPS[g.id];
  if (s && s.family) {
    box.append(h("span", { class: "mealtag filled" }, "Covered"), h("span", { class: "fam" }, s.family),
      s.bringing ? h("span", { class: "bringing" }, s.bringing) : null);
  } else box.append(h("span", { class: "mealtag open" }, "Meal needed"));
  return box;
}

/* ---------------- icons (simple line icons drawn in code) ---------------- */
const ICONS = {
  schedule: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5",
  roster: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M16 5.5a3 3 0 0 1 0 5.5 M18 14c2 .8 3 3 3 6",
  meals: "M7 3v8 M5 3v4a2 2 0 0 0 4 0V3 M7 11v10 M17 3c-2 0-3 2.5-3 6v3h3v9",
  sponsors: "M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v6 M12 7.5v.5",
  cal: "M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5 M9 15l2 2 4-4",
};
function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "ico");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", ICONS[name] || ICONS.info);
  svg.append(path);
  return svg;
}

/** Upcoming games and dated team events, merged and in order. */
function comingUp(limit) {
  const items = [];
  for (const g of realGames()) {
    if (!upcoming(g) || g.status === "cancelled") continue;
    items.push({ date: g.date, title: (g.home ? "vs " : "at ") + (g.opponent || "TBD"), kind: "Game" + (g.sample ? " (sample)" : ""),
      meta: [!g.time || isTBD(g.time) ? "Time TBD" : g.time, g.site && !isTBD(g.site) ? g.site : ""].filter(Boolean).join(" \u00b7 "), href: "schedule.html" });
  }
  for (const d of C.dates) {
    if (!isISODate(d.date)) continue;
    const end = d.endDate && d.endDate > d.date ? d.endDate : d.date;
    if (end < TODAY) continue;
    items.push({ date: d.date < TODAY ? TODAY : d.date, title: d.title, kind: "",
      meta: [d.time, d.place].filter(Boolean).join(" \u00b7 "), href: "#sec-dates", range: d.endDate && d.endDate > d.date ? d : null });
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  return items.slice(0, limit);
}
function dateChip(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const f = (o) => dt.toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, o));
  return h("span", { class: "chip", "aria-hidden": "true" }, h("small", {}, f({ weekday: "short" })), h("b", {}, String(d)), h("small", {}, f({ month: "short" })));
}

/* The welcoming top band on the home page. Wording comes from the Home
   page's settings (Pages, sections & wording) and "Other wording". */
function hero(page) {
  const photo = C.site.teamPhoto ? imageSrc(C.site.teamPhoto) : "";
  const card = h("aside", { class: "hero-card", "aria-label": T("heroCardTitle") }, h("h2", {}, T("heroCardTitle")));
  const items = comingUp(4);
  if (!items.length) card.append(h("p", { class: "hero-empty" }, T("heroCardEmpty")));
  const ul = h("ul");
  for (const it of items) {
    ul.append(h("li", {}, h("a", { href: it.href }, dateChip(it.date),
      h("span", { class: "what" }, h("b", {}, it.title), it.kind ? h("em", {}, it.kind) : null, it.meta ? h("span", {}, it.meta) : null))));
  }
  if (items.length) card.append(ul);
  const btns = h("div", { class: "btnrow" });
  if (pageShown("schedule")) btns.append(h("a", { class: "btn gold", href: "schedule.html" }, pageLabel("schedule")));
  btns.append(h("a", { class: "btn onnavy", href: webcalUrl() }, T("heroButton")));
  const band = h("section", { class: "hero" + (photo ? " withphoto" : ""), id: "hero" },
    h("div", { class: "wrap hero-inner" },
      h("div", { class: "hero-copy" },
        C.site.logo ? h("img", { class: "hero-logo", src: imageSrc(C.site.logo), alt: C.site.teamName + " logo" }) : null,
        page.eyebrow ? h("p", { class: "eyebrow" }, fill(page.eyebrow, C)) : null,
        h("h1", {}, fill(page.title, C)),
        page.lede ? h("p", { class: "lede" }, fill(page.lede, C)) : null,
        btns),
      card));
  if (photo) band.style.setProperty("--hero-photo", 'url("' + photo.replace(/["\\]/g, "") + '")');
  return band;
}

/* ---------------- section renderers ---------------- */
const QUICK_TEXT = { schedule: "quickSchedule", roster: "quickRoster", meals: "quickMeals", sponsors: "quickSponsors", info: "quickInfo" };
const R = {};

R.quick = (s) => {
  const tiles = C.pages.filter((p) => p.show && p.id !== "home").map((p) =>
    h("a", { class: "qtile", href: p.id + ".html" }, icon(p.id), h("span", {}, h("b", {}, p.label), T(QUICK_TEXT[p.id]) ? h("small", {}, T(QUICK_TEXT[p.id])) : null)));
  if (!tiles.length) return null;
  return h("section", { class: "sec quick", id: "sec-quick" }, s.title ? h("h2", {}, s.title) : null, h("div", { class: "qgrid" }, tiles));
};

R.events = (s) => {
  const items = C.dates.filter((d) => isISODate(d.date) && (d.endDate && d.endDate > d.date ? d.endDate : d.date) >= TODAY)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!items.length) return sec(s, empty(T("eventsEmpty")));
  const ul = h("ul", { class: "evlist" });
  for (const d of items) {
    const range = isISODate(d.endDate) && d.endDate > d.date ? "Through " + formatDateLong(d.endDate) : "";
    ul.append(h("li", {}, dateChip(d.date), h("span", { class: "what" }, h("b", {}, d.title),
      h("span", {}, [d.time, d.place, range].filter(Boolean).join(" \u00b7 ")),
      d.detail ? h("span", { class: "det" }, d.detail) : null)));
  }
  return sec(s, ul);
};

R.photo = (s) => {
  // On the home page the photo already fills the welcome band.
  if (PAGE === "home") return null;
  if (!C.site.teamPhoto) return null;
  return h("figure", { class: "teamphoto", id: "sec-photo" },
    h("img", { src: imageSrc(C.site.teamPhoto), alt: C.site.teamPhotoAlt || C.site.teamPhotoCaption || C.site.teamName + " team photo" }),
    C.site.teamPhotoCaption ? h("figcaption", {}, C.site.teamPhotoCaption) : null);
};

R.stats = (s) => {
  const games = realGames().filter((g) => g.status !== "cancelled");
  if (!games.length) return null;
  const open = games.filter((g) => upcoming(g) && needsMeal(g) && !(SIGNUPS[g.id] && SIGNUPS[g.id].family)).length;
  const tiles = [[games.length, T("statGames")], [games.filter((g) => g.home).length, T("statHome")]];
  if (pageShown("meals")) tiles.splice(1, 0, [open, T("statMeals")]);
  return sec(s, h("div", { class: "grid three" }, tiles.map(([n, l]) => h("div", { class: "stat" }, h("b", {}, String(n)), h("span", {}, l)))));
};

R.next = (s) => {
  const list = realGames().filter((g) => upcoming(g) && g.status !== "cancelled").slice(0, 3);
  const body = list.length ? list.map((g) => gameRow(g, { meal: pageShown("meals") ? mealCell : null })) : [empty(T("nextEmpty"))];
  const row = h("div", { class: "btnrow" });
  if (pageShown("schedule")) row.append(h("a", { class: "btn", href: "schedule.html" }, pageLabel("schedule")));
  if (pageShown("meals") && list.length) row.append(h("a", { class: "btn gold", href: "meals.html" }, pageLabel("meals")));
  return sec(s, ...body, row.children.length ? row : null);
};

R.dates = (s) => {
  const items = C.dates.filter((d) => !isISODate(d.date) || (d.endDate && d.endDate > d.date ? d.endDate : d.date) >= TODAY);
  if (!items.length) return sec(s, empty(T("datesEmpty")));
  const ul = h("ul", { class: "dates" });
  for (const d of items) {
    let when = d.dateText;
    if (!when && isISODate(d.date)) when = formatDateLong(d.date) + (isISODate(d.endDate) && d.endDate > d.date ? " – " + formatDateLong(d.endDate) : "");
    const img = imageSrc(d.image);
    ul.append(h("li", { class: "date" },
      h("div", { class: "dwhen" }, h("b", {}, when || "Date TBD"), d.time || null),
      h("div", {},
        h("h3", {}, d.title),
        d.place ? h("div", { class: "dplace" }, d.place) : null,
        d.detail ? h("div", { class: "ddetail" }, prose(d.detail)) : null,
        d.link ? h("p", {}, h("a", { href: d.link, target: "_blank", rel: "noopener" }, "More info")) : null,
        img ? h("div", { class: "flyer" }, h("a", { href: img, target: "_blank", rel: "noopener" }, h("img", { src: img, alt: "Flyer: " + d.title, loading: "lazy" }))) : null)));
  }
  return sec(s, ul);
};

R.announcements = (s) => {
  const list = C.announcements.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!list.length) return sec(s, empty(T("announcementsEmpty")));
  return sec(s, h("div", { class: "grid two" }, list.map((a) => {
    const img = imageSrc(a.image);
    return h("div", { class: "card accent anncard" },
      a.date ? h("p", { class: "eyebrow dark" }, formatDateLong(a.date)) : null,
      h("h3", {}, a.title), prose(a.body),
      a.link ? h("p", {}, h("a", { href: a.link, target: "_blank", rel: "noopener" }, a.linkLabel || "More info")) : null,
      img ? h("a", { href: img, target: "_blank", rel: "noopener" }, h("img", { src: img, alt: a.title, loading: "lazy" })) : null);
  })));
};

R.videos = (s) => {
  const list = C.videos.filter((v) => v.url);
  if (!list.length) return null;
  return sec(s, h("div", { class: "videos" }, list.map((v) => {
    const e = videoEmbed(v.url);
    if (!e.ok) return null;
    return h("figure", { class: "vid" }, h("h3", {}, v.title || "Video"),
      e.embed ? h("div", { class: "vidframe" }, h("iframe", { src: e.embed, title: v.title || "Video", loading: "lazy",
        allow: "encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" }))
        : h("a", { class: "btn", href: e.url, target: "_blank", rel: "noopener" }, "Watch"));
  })));
};

R.games = (s) => {
  const all = realGames();
  const wrap = sec(s);
  if (C.schedule.showNotFinal && T("scheduleNotFinal")) wrap.append(h("div", { class: "notice warn" }, T("scheduleNotFinal")));
  if (!all.length) { wrap.append(empty(T("scheduleEmpty"))); return wrap; }
  let filter = "all";
  const list = h("div");
  const draw = () => {
    list.replaceChildren();
    let month = "";
    const rows = all.filter((g) => filter === "all" || (filter === "home" ? g.home : filter === "away" ? !g.home : upcoming(g)));
    if (!rows.length) list.append(empty("No games match that filter."));
    for (const g of rows) {
      const m = monthLabel(g.date);
      if (m !== month) { month = m; list.append(h("div", { class: "monthrule" }, h("b", {}, m), h("i"))); }
      list.append(gameRow(g, { meal: pageShown("meals") ? mealCell : null }));
    }
  };
  const seg = h("div", { class: "seg", role: "group", "aria-label": "Filter games" });
  for (const [k, l] of [["all", "All"], ["upcoming", "Upcoming"], ["home", "Home"], ["away", "Away"]]) {
    seg.append(h("button", { type: "button", "aria-pressed": String(k === filter), onclick: (e) => {
      filter = k; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); draw();
    } }, l));
  }
  wrap.append(h("div", { class: "toolbar noprint" }, seg, h("span", { class: "spacer" }),
    h("button", { class: "btn ghost sm", type: "button", onclick: () => window.print() }, "Print")), list);
  draw();
  return wrap;
};

R.calendar = (s) => sec(s, h("div", { class: "card calbox" },
  h("p", {}, "Subscribe once and new games, time changes and cancellations show up in your calendar automatically."),
  h("div", { class: "btnrow" },
    h("a", { class: "btn gold", href: webcalUrl() }, "Subscribe (iPhone, iPad, Mac)"),
    h("a", { class: "btn ghost", href: "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(webcalUrl()), target: "_blank", rel: "noopener" }, "Add to Google Calendar")),
  h("p", { class: "small muted" }, "Google Calendar, Outlook or another app: choose “Add calendar from URL” (or “Subscribe from web”) and paste this link:"),
  h("code", {}, httpsCalUrl()),
  h("button", { class: "btn ghost sm", type: "button", onclick: async (e) => {
    try { await navigator.clipboard.writeText(httpsCalUrl()); e.target.textContent = "Copied"; } catch { e.target.textContent = "Select and copy the link above"; }
  } }, "Copy link")));

R.players = (s) => {
  const players = C.roster.players.slice().sort((a, b) => (+a.number || 999) - (+b.number || 999) || a.name.localeCompare(b.name));
  if (!players.length) return sec(s, empty(T("rosterEmpty")));
  const pos = C.roster.showPosition;
  const t = h("table", { class: "tbl roster" },
    h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Name"), h("th", {}, "Class of"), pos ? h("th", {}, "Position") : null)),
    h("tbody", {}, players.map((p) => h("tr", {},
      h("td", { class: "num" }, p.number || "–"),
      h("td", {}, p.name, p.captain ? h("span", { class: "capbadge", title: "Captain" }, "Captain") : null, p.sample ? h("span", { class: "badge sample" }, " Sample") : null),
      h("td", {}, p.gradYear ? String(p.gradYear) : ""),
      pos ? h("td", {}, p.position || "") : null))));
  const csv = () => {
    const rows = [["#", "Name", "Class of"].concat(pos ? ["Position"] : []).concat(["Captain"])];
    for (const p of players) rows.push([p.number, p.name, p.gradYear || ""].concat(pos ? [p.position] : []).concat([p.captain ? "Yes" : ""]));
    download("roster.csv", toCSV(rows), "text/csv");
  };
  return sec(s, h("div", { class: "card" }, t, T("rosterNote") ? h("p", { class: "small muted" }, T("rosterNote")) : null),
    h("div", { class: "btnrow noprint" }, h("button", { class: "btn ghost sm", type: "button", onclick: () => window.print() }, "Print"),
      h("button", { class: "btn ghost sm", type: "button", onclick: csv }, "Download CSV")));
};

R.how = (s) => T("mealsHow") ? sec(s, h("div", { class: "card" }, prose(T("mealsHow")))) : null;

R.signup = (s) => {
  const list = realGames().filter((g) => upcoming(g) && needsMeal(g));
  if (!list.length) return sec(s, empty(T("mealsEmpty")));
  const box = sec(s);
  const draw = () => {
    box.querySelectorAll(".game").forEach((n) => n.remove());
    for (const g of list) box.append(gameRow(g, { showMealNote: true, meal: claimCell }));
  };
  function claimCell(g) {
    const cell = mealCell(g);
    if (SIGNUPS[g.id] && SIGNUPS[g.id].family) return cell;
    if (g.sample) { cell.append(h("span", { class: "bringing" }, "Sample game")); return cell; }
    const btn = h("button", { class: "btn gold sm", type: "button" }, "Sign up");
    btn.addEventListener("click", () => {
      btn.remove();
      const fam = h("input", { maxlength: "60", autocomplete: "family-name", required: true });
      const bring = h("input", { maxlength: "140", placeholder: "e.g. pasta, salad, drinks" });
      const err = h("div", { class: "err", role: "alert" });
      const save = h("button", { class: "btn sm", type: "submit" }, "Save");
      const form = h("form", { class: "claimform" },
        h("label", {}, "Family name", fam), h("label", {}, "Bringing", bring), err, save);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        save.disabled = true; err.textContent = "";
        try {
          const r = await fetch("/api/signups", { method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "claim", gameId: g.id, family: fam.value, bringing: bring.value }) });
          const j = await r.json();
          if (j.signups) SIGNUPS = j.signups;
          if (!j.ok) { err.textContent = j.error || "Couldn't save. Please try again."; save.disabled = false; if (j.taken) draw(); return; }
          draw();
        } catch { err.textContent = "Couldn't reach the site. Check your connection and try again."; save.disabled = false; }
      });
      cell.append(form); fam.focus();
    });
    cell.append(btn);
    return cell;
  }
  draw();
  return box;
};

R.sponsorText = (s) => {
  const sp = C.sponsors;
  if (!sp.text && !sp.formUrl) return null;
  return sec(s, h("div", { class: "card" }, sp.text ? prose(sp.text) : null,
    sp.deadline ? h("p", {}, h("b", {}, "Deadline: "), formatDateLong(sp.deadline)) : null,
    sp.formUrl ? h("p", {}, h("a", { class: "btn gold", href: sp.formUrl, target: "_blank", rel: "noopener" }, "Sponsorship form")) : null));
};
R.tiers = (s) => C.sponsors.tiers.length ? sec(s, h("div", { class: "grid three" }, C.sponsors.tiers.map((t) =>
  h("div", { class: "card tier" }, h("h3", {}, t.name), t.amount ? h("b", { class: "amt" }, t.amount) : null, prose(t.perks))))) : null;
R.sponsorList = (s) => {
  const list = C.sponsors.list;
  if (!list.length) return sec(s, empty(T("sponsorsEmpty")));
  return sec(s, h("div", { class: "sponsors" }, list.map((sp) => {
    const kids = [sp.logo ? h("img", { src: imageSrc(sp.logo), alt: sp.name, loading: "lazy" }) : null, h("b", {}, sp.name), sp.tier ? h("small", {}, sp.tier) : null];
    return sp.url ? h("a", { class: "sponsor", href: sp.url, target: "_blank", rel: "noopener" }, ...kids) : h("div", { class: "sponsor" }, ...kids);
  })));
};

R.blocks = (s) => C.infoBlocks.length ? sec(s, h("div", { class: "grid two" }, C.infoBlocks.map((b) =>
  h("div", { class: "card accent" }, h("h3", {}, b.title), prose(b.body))))) : null;
R.contacts = (s) => {
  if (!C.contacts.length && !C.site.email) return null;
  const t = h("table", { class: "tbl" }, h("tbody", {}, C.contacts.map((c) => h("tr", {},
    h("td", {}, h("b", {}, c.name)), h("td", {}, c.role), h("td", {}, c.email ? h("a", { href: "mailto:" + c.email }, c.email) : "")))));
  return sec(s, h("div", { class: "card" }, C.contacts.length ? t : null,
    C.site.email ? h("p", {}, "Email the boosters: ", h("a", { href: "mailto:" + C.site.email }, C.site.email)) : null));
};
R.links = (s) => {
  const list = C.links.filter((l) => l.url);
  if (!list.length) return null;
  return sec(s, h("div", { class: "grid two" }, list.map((l) => h("a", { class: "card socbtn", href: l.url, target: "_blank", rel: "noopener" },
    h("span", {}, h("b", {}, l.label), l.desc ? h("span", { class: "small muted" }, " · " + l.desc) : null)))));
};

/* ---------------- helpers ---------------- */
function pageShown(id) { const p = C.pages.find((x) => x.id === id); return !!(p && p.show); }
function pageLabel(id) { const p = C.pages.find((x) => x.id === id); return p ? p.label : id; }
function download(name, text, type) {
  const a = h("a", {}); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove();
}

/* ---------------- render ---------------- */
function render() {
  applyColors();
  const page = C.pages.find((p) => p.id === PAGE) || C.pages[0];
  document.title = (page.id === "home" ? "" : page.label + " · ") + C.site.orgName;
  header();
  footer();
  const main = document.getElementById("main");
  main.replaceChildren();
  if (PREVIEW) main.append(h("div", { class: "notice preview" }, "Preview mode: the site's database couldn't be reached, so you're seeing the built-in starting content. This is normal when opening the files directly on a computer."));
  if (!page.show) { main.append(pageHead(page), empty(T("pageHidden"))); return; }
  const oldHero = document.getElementById("hero"); if (oldHero) oldHero.remove();
  if (page.id === "home") {
    main.before(hero(page));
    const b = banner(); if (b) main.append(b);
  } else main.append(pageHead(page));
  for (const s of C.sections[page.id] || []) {
    if (!s.show || !R[s.id]) continue;
    const node = R[s.id](s);
    if (node) main.append(node);
  }
}

async function load() {
  try {
    const [cr, sr] = await Promise.all([
      fetch("/api/content", { cache: "no-store" }),
      fetch("/api/signups", { cache: "no-store" }).catch(() => null),
    ]);
    const cj = await cr.json();
    if (!cj.ok || !cj.content) throw new Error("no content");
    C = sanitizeContent(cj.content, DEFAULTS, TEAM);
    if (sr && sr.ok) { const sj = await sr.json(); SIGNUPS = (sj && sj.signups) || {}; }
  } catch {
    PREVIEW = true;
    C = sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
  }
  render();
}

load();
