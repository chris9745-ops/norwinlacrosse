/* ============================================================================
   ADMIN PANEL  (/admin.html)
   Organizers run the whole site from here. Changes are kept as a draft in
   this browser until "Save changes" is pressed; then they go to the database
   and the public site updates immediately.
   ========================================================================== */
import { TEAM, DEFAULTS, PRIVATE_DEFAULTS } from "./team-config.mjs";
import {
  sanitizeContent, sanitizePrivate, safeUrl, imageSrc, videoEmbed, isISODate, isTBD, newId,
  formatDateLong, todayISO, checklist, sortGames, EDIT_SECTIONS, sectionMatchesDefaults, clearSample, hasSample,
  sampleData, importSchedule, importRoster, SCHEDULE_TEMPLATE, ROSTER_TEMPLATE, toCSV, normalizeTime,
} from "./core.mjs";

const ROOT = document.getElementById("admin-root");
const KEY_STORE = "lax-admin-key";
const DRAFT_STORE = "lax-admin-draft-v1";
const clone = (x) => JSON.parse(JSON.stringify(x));
const stable = (x) => JSON.stringify(x);
const DEF = sanitizeContent(DEFAULTS, DEFAULTS, TEAM);

let KEY = "";
let SAVED = null, C = null;          // last saved content / working copy
let SAVED_P = null, P = null;        // private settings
let ARCHIVES = [];
let SIGNUPS = {};
let PANE = "start";
let saving = false;

/* ---------------- DOM helper (text only) ---------------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "href") { const u = /^(mailto:|webcal:|\/|[a-z]+\.html|#)/.test(v) ? v : safeUrl(v); if (u) el.setAttribute("href", u); }
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const store = {
  get(k, s) { try { return (s || localStorage).getItem(k); } catch { return null; } },
  set(k, v, s) { try { (s || localStorage).setItem(k, v); } catch { /* storage unavailable */ } },
  del(k, s) { try { (s || localStorage).removeItem(k); } catch { /* ignore */ } },
};
function toast(msg, bad) {
  const t = h("div", { class: "toast" + (bad ? " bad" : ""), role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), bad ? 6000 : 3000);
}
function download(name, text, type) {
  const a = h("a", {}); a.href = URL.createObjectURL(new Blob([text], { type: type || "application/json" }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function modal(title, body, buttons) {
  return new Promise((resolve) => {
    const d = h("dialog", { class: "modal" });
    const foot = h("div", { class: "mf" });
    for (const b of buttons) foot.append(h("button", { type: "button", class: "btn " + (b.cls || ""), onclick: () => { d.close(); d.remove(); resolve(b.value); } }, b.label));
    d.append(h("div", { class: "mh" }, title), h("div", { class: "mb" }, body), foot);
    d.addEventListener("cancel", () => { d.remove(); resolve(null); });
    document.body.append(d); d.showModal();
  });
}
const confirmBox = (title, text, ok, danger) => modal(title, typeof text === "string" ? h("p", {}, text) : text,
  [{ label: "Cancel", cls: "ghost", value: false }, { label: ok || "OK", cls: danger ? "danger" : "", value: true }]);

/* ---------------- API ---------------- */
async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch { j = { ok: false, error: "The server sent an unexpected reply (" + r.status + ")." }; }
  j.status = r.status;
  return j;
}

/* ---------------- dirty state + drafts ---------------- */
const isDirty = () => SAVED && (stable(C) !== stable(SAVED) || stable(P) !== stable(SAVED_P));
let draftTimer = null;
function changed() {
  updateStatus();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (isDirty()) store.set(DRAFT_STORE, JSON.stringify({ at: new Date().toISOString(), baseSavedAt: SAVED._savedAt, content: C }));
    else store.del(DRAFT_STORE);
  }, 400);
}
window.addEventListener("beforeunload", (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } });

function updateStatus() {
  const st = document.getElementById("save-status");
  if (!st) return;
  const dirty = isDirty();
  st.className = "status" + (dirty ? " dirty" : "");
  st.textContent = dirty ? "● Unsaved changes" : "All changes saved · " + new Date(SAVED._savedAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  document.getElementById("btn-save").disabled = !dirty || saving;
  document.getElementById("btn-discard").disabled = !dirty || saving;
  document.querySelectorAll("[data-srcpill]").forEach((el) => setPill(el, el.dataset.srcpill));
  document.querySelectorAll(".sidenav button").forEach((b) => {
    const sk = b.dataset.sec;
    const dot = b.querySelector(".dot");
    const secDirty = sk && EDIT_SECTIONS[sk] && EDIT_SECTIONS[sk].keys.some((k) => stable(C[k]) !== stable(SAVED[k]));
    if (dot) dot.hidden = !secDirty;
  });
}
function setPill(el, sk) {
  const s = EDIT_SECTIONS[sk];
  const dirty = s.keys.some((k) => stable(C[k]) !== stable(SAVED[k]));
  if (dirty) { el.className = "srcpill dirty"; el.textContent = "Unsaved edits"; return; }
  const def = sectionMatchesDefaults(C, DEF, sk);
  el.className = "srcpill " + (def ? "def" : "cust");
  el.textContent = def ? "Saved · same as starting defaults" : "Saved · customized";
}

/* ---------------- save ---------------- */
function stampGames() {
  // A game whose details changed gets a new timestamp and sequence number so
  // subscribed calendars pick up the change.
  const before = new Map((SAVED.games || []).map((g) => [g.id, g]));
  const now = new Date().toISOString();
  for (const g of C.games) {
    const old = before.get(g.id);
    if (!old) { g.updatedAt = now; continue; }
    const a = Object.assign({}, g, { updatedAt: "", seq: 0 }), b = Object.assign({}, old, { updatedAt: "", seq: 0 });
    if (stable(a) !== stable(b)) {
      if (old.date !== g.date && !g.rescheduledFrom && isISODate(old.date)) g.rescheduledFrom = old.date;
      if (g.rescheduledFrom === g.date) g.rescheduledFrom = "";
      g.updatedAt = now; g.seq = (old.seq || 0) + 1;
    }
  }
}
async function save(force) {
  if (saving) return;
  if (!force) {
    const noDate = C.games.filter((g) => !isISODate(g.date));
    const noName = C.roster.players.filter((p) => !String(p.name || "").trim());
    if (noDate.length || noName.length) {
      const ok = await confirmBox("Some items are incomplete", (noDate.length ? noDate.length + " game(s) have no date. " : "") + (noName.length ? noName.length + " player(s) have no name. " : "") + "Those will be dropped when you save. Save anyway?", "Save anyway", true);
      if (!ok) return;
    }
  }
  saving = true; updateStatus();
  stampGames();
  const j = await api("/api/content", { action: "save", content: C, private: P, baseSavedAt: SAVED._savedAt, force: !!force }).catch(() => ({ ok: false, error: "Couldn't reach the site. Check your connection. Your edits are still here." }));
  saving = false;
  if (j.ok) {
    SAVED = clone(j.content); C = clone(j.content);
    SAVED_P = clone(j.private); P = clone(j.private);
    store.del(DRAFT_STORE);
    toast("Saved. The public site is updated.");
    renderPane();
  } else if (j.conflict) {
    const choice = await modal("Someone else saved first", h("p", {}, j.error),
      [{ label: "Download my edits", cls: "ghost", value: "dl" }, { label: "Reload newest (lose my edits)", cls: "ghost", value: "reload" }, { label: "Save mine anyway", cls: "danger", value: "force" }]);
    if (choice === "dl") download("my-unsaved-edits.json", JSON.stringify({ kind: "booster-site-backup", version: 1, content: C, private: P }, null, 2));
    if (choice === "reload") { store.del(DRAFT_STORE); await loadAll(); }
    if (choice === "force") return save(true);
  } else {
    toast(j.error || "Couldn't save.", true);
    if (j.status === 401) signOut();
  }
  updateStatus();
}
async function discard() {
  if (!(await confirmBox("Discard unsaved changes?", "This throws away every change since the last save.", "Discard", true))) return;
  C = clone(SAVED); P = clone(SAVED_P); store.del(DRAFT_STORE); renderPane(); updateStatus();
}

/* ---------------- sign in ---------------- */
function gate(msg) {
  ROOT.replaceChildren();
  const input = h("input", { class: "fld", type: "password", autocomplete: "current-password", id: "pass", required: true });
  const err = h("div", { class: "err", role: "alert" }, msg || "");
  const form = h("form", { class: "card", style: "max-width:460px;margin:60px auto" },
    h("h1", {}, "Organizer sign-in"),
    h("p", { class: "muted" }, "Enter the organizer passcode to manage the site."),
    h("label", { class: "fl", for: "pass" }, h("span", {}, "Passcode")), input, err,
    h("div", { class: "btnrow" }, h("button", { class: "btn", type: "submit" }, "Sign in"), h("a", { class: "btn ghost", href: "index.html" }, "Back to site")));
  form.addEventListener("submit", async (e) => {
    e.preventDefault(); err.textContent = "Checking…";
    KEY = input.value;
    const j = await api("/api/content", { action: "verify" }).catch(() => ({ ok: false, error: "Couldn't reach the site." }));
    if (!j.ok) { err.textContent = j.error || "That didn't work."; KEY = ""; return; }
    store.set(KEY_STORE, KEY, sessionStorage);
    await loadAll();
  });
  ROOT.append(h("div", { class: "wrap" }, form));
  input.focus();
}
function signOut() { KEY = ""; store.del(KEY_STORE, sessionStorage); gate("Signed out."); }

async function loadAll() {
  const j = await api("/api/content", { action: "load" }).catch(() => ({ ok: false, error: "Couldn't reach the site." }));
  if (!j.ok) { if (j.status === 401) return gate("Please sign in again."); return gate(j.error || "Couldn't load."); }
  SAVED = sanitizeContent(j.content, DEFAULTS, TEAM); SAVED._savedAt = j.content._savedAt; SAVED._seededAt = j.content._seededAt;
  C = clone(SAVED);
  SAVED_P = sanitizePrivate(Object.assign({}, PRIVATE_DEFAULTS, j.private)); P = clone(SAVED_P);
  ARCHIVES = j.archives || [];
  await loadSignups();
  shell();
  await offerDraft();
}
async function loadSignups() {
  try { const r = await fetch("/api/signups", { cache: "no-store" }); const j = await r.json(); SIGNUPS = j.signups || {}; } catch { SIGNUPS = {}; }
}
async function offerDraft() {
  let d; try { d = JSON.parse(store.get(DRAFT_STORE) || "null"); } catch { d = null; }
  if (!d || !d.content || stable(d.content) === stable(SAVED)) { store.del(DRAFT_STORE); return; }
  const when = new Date(d.at).toLocaleString();
  const newer = d.baseSavedAt !== SAVED._savedAt;
  const body = h("div", {}, h("p", {}, "This browser has unsaved changes from " + when + "."),
    newer ? h("p", { class: "warnbox" }, "The site has been saved since then (maybe by another organizer). Restoring would replace those newer changes when you save. Download the draft if you're not sure.") : null);
  const choice = await modal("Restore unsaved changes?", body,
    [{ label: "Throw away draft", cls: "ghost", value: "drop" }, { label: "Download draft", cls: "ghost", value: "dl" }, { label: "Restore draft", value: "restore" }]);
  if (choice === "restore") { C = sanitizeContent(d.content, DEFAULTS, TEAM); C._savedAt = SAVED._savedAt; C._seededAt = SAVED._seededAt; renderPane(); updateStatus(); toast("Draft restored. Press Save changes to publish it."); }
  else if (choice === "dl") { download("unsaved-draft.json", JSON.stringify({ kind: "booster-site-backup", version: 1, content: d.content }, null, 2)); }
  else if (choice === "drop") store.del(DRAFT_STORE);
}

/* ---------------- layout ---------------- */
const PANES = [
  ["start", "Getting started", null],
  ["site", "Site details & banner", "site"],
  ["pages", "Pages, sections & wording", "pages"],
  ["schedule", "Schedule", "schedule"],
  ["roster", "Roster", "roster"],
  ["meals", "Team meals", "meals"],
  ["dates", "Dates to circle", "dates"],
  ["news", "Announcements & videos", "news"],
  ["info", "Contacts, info & links", "info"],
  ["sponsors", "Sponsors", "sponsors"],
  ["images", "Images", null],
  ["season", "Season, backup & private", null],
];
function shell() {
  ROOT.replaceChildren();
  const bar = h("div", { class: "adminbar" }, h("div", { class: "wrap" },
    h("b", {}, "Site admin"), h("span", { id: "save-status", class: "status" }), h("span", { class: "spacer" }),
    h("button", { id: "btn-discard", class: "btn ghost sm", type: "button", onclick: discard }, "Discard"),
    h("button", { id: "btn-save", class: "btn gold sm", type: "button", onclick: () => save() }, "Save changes"),
    h("a", { class: "btn ghost sm", href: "index.html", target: "_blank" }, "View site"),
    h("button", { class: "btn ghost sm", type: "button", onclick: async () => {
      if (isDirty() && !(await confirmBox("Sign out with unsaved changes?", "Your changes stay saved as a draft in this browser, but they aren't on the site yet.", "Sign out", true))) return;
      signOut();
    } }, "Sign out")));
  const nav = h("nav", { class: "sidenav", "aria-label": "Admin sections" });
  for (const [id, label, sec] of PANES) {
    nav.append(h("button", { type: "button", "data-pane": id, "data-sec": sec || "", "aria-current": String(id === PANE),
      onclick: () => { PANE = id; nav.querySelectorAll("button").forEach((b) => b.setAttribute("aria-current", String(b.dataset.pane === id))); renderPane(); window.scrollTo(0, 0); } },
      label, sec ? h("span", { class: "dot", hidden: true, title: "Unsaved edits" }) : null));
  }
  ROOT.append(bar, h("div", { class: "wrap admin-layout" }, nav, h("div", { id: "pane" })));
  // Ctrl/Cmd+S saves
  if (!shell.bound) shell.bound = true; else { renderPane(); updateStatus(); return; }
  document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (isDirty()) save(); } });
  renderPane(); updateStatus();
}
function go(id) { const b = document.querySelector('.sidenav button[data-pane="' + id + '"]'); if (b) b.click(); }

function paneHead(title, sk, intro) {
  const head = h("div", { class: "panehead" }, h("h2", {}, title));
  if (sk) {
    const pill = h("span", { "data-srcpill": sk });
    setPill(pill, sk);
    head.append(pill, h("span", { class: "spacer" }), h("button", { class: "iconbtn", type: "button", onclick: async () => {
      if (!(await confirmBox("Reset to starting defaults?", "“" + EDIT_SECTIONS[sk].label + "” will go back to the content the site started with. Nothing changes on the public site until you press Save changes, and you can still Discard.", "Reset section", true))) return;
      for (const k of EDIT_SECTIONS[sk].keys) C[k] = clone(DEF[k]);
      changed(); renderPane(); toast("Section reset. Press Save changes to publish.");
    } }, "Reset to defaults"));
  }
  return [head, intro ? h("p", { class: "lede" }, intro) : null];
}

/* ---------------- field builders ---------------- */
function field(obj, k, label, type, opts) {
  const o = opts || {};
  const id = "f-" + newId("x");
  let input;
  const onChange = (v) => { obj[k] = v; if (o.onChange) o.onChange(v); changed(); };
  if (type === "textarea") input = h("textarea", { class: "fld", id, rows: o.rows || 3, maxlength: o.max || 2000, oninput: (e) => onChange(e.target.value) }, obj[k] || "");
  else if (type === "check") {
    input = h("input", { type: "checkbox", id, checked: !!obj[k], onchange: (e) => onChange(e.target.checked) });
    return h("label", { class: "fc" + (o.wide ? " wide" : ""), for: id }, input, label);
  } else if (type === "select") {
    input = h("select", { class: "fld", id, onchange: (e) => onChange(o.parse ? o.parse(e.target.value) : e.target.value) },
      o.options.map(([v, l]) => h("option", { value: String(v), selected: String(obj[k]) === String(v) }, l)));
  } else if (type === "image") return imageField(obj, k, label, o);
  else {
    const t = type === "date" ? "date" : type === "number" ? "number" : type === "email" ? "email" : type === "url" ? "url" : "text";
    input = h("input", { class: "fld", id, type: t, value: obj[k] == null ? "" : String(obj[k]), maxlength: o.max || 200, placeholder: o.placeholder || "",
      oninput: (e) => onChange(type === "number" ? (e.target.value ? Number(e.target.value) : 0) : e.target.value) });
    if (type === "url") {
      const hint = h("div", { class: "fhint" });
      const check = () => { const v = input.value.trim(); hint.textContent = v && !safeUrl(v) ? "⚠ Links must start with https:// (or http://). This one won't be saved." : (o.hint || ""); hint.style.color = v && !safeUrl(v) ? "#B4342A" : ""; };
      input.addEventListener("input", check); check();
      return h("div", { class: o.wide ? "wide" : "" }, h("label", { class: "fl", for: id }, h("span", {}, label)), input, hint);
    }
  }
  return h("div", { class: o.wide ? "wide" : "" }, h("label", { class: "fl", for: id }, h("span", {}, label)), input, o.hint ? h("div", { class: "fhint" }, o.hint) : null);
}

/* Generic list editor: add, edit, reorder, delete. */
function listEditor(arr, cfg) {
  const box = h("div");
  const draw = () => {
    box.replaceChildren();
    if (!arr.length) box.append(h("div", { class: "empty" }, cfg.empty || "Nothing here yet."));
    arr.forEach((item, i) => {
      const ttl = h("span", { class: "ttl" }, cfg.title(item) || "(untitled)");
      const refresh = () => { ttl.textContent = cfg.title(item) || "(untitled)"; if (cfg.itemClass) card.className = "item " + cfg.itemClass(item); };
      const grid = h("div", { class: "fgrid" });
      for (const f of cfg.fields(item)) grid.append(f.node ? f.node : field(item, f.k, f.label, f.type, Object.assign({}, f, { onChange: (v) => { if (f.onChange) f.onChange(v, item); refresh(); } })));
      const card = h("div", { class: "item " + (cfg.itemClass ? cfg.itemClass(item) : "") },
        h("div", { class: "itemhead" }, ttl,
          cfg.extra ? cfg.extra(item, draw) : null,
          h("button", { class: "iconbtn", type: "button", disabled: i === 0, title: "Move up", "aria-label": "Move up", onclick: () => { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); changed(); draw(); } }, "↑"),
          h("button", { class: "iconbtn", type: "button", disabled: i === arr.length - 1, title: "Move down", "aria-label": "Move down", onclick: () => { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); changed(); draw(); } }, "↓"),
          h("button", { class: "iconbtn danger", type: "button", onclick: async () => {
            const extra = cfg.deleteWarning ? cfg.deleteWarning(item) : "";
            if (!(await confirmBox("Delete this?", "Delete “" + (cfg.title(item) || "this item") + "”? " + extra + "You can still Discard before saving.", "Delete", true))) return;
            arr.splice(arr.indexOf(item), 1); changed(); draw();
          } }, "Delete")),
        grid);
      box.append(card);
    });
    if (cfg.add) box.append(h("div", { class: "btnrow" }, h("button", { class: "btn sm", type: "button", onclick: () => { const it = cfg.add(); if (cfg.addTop) arr.unshift(it); else arr.push(it); changed(); draw(); } }, cfg.addLabel || "Add")));
  };
  draw();
  box.redraw = draw;
  return box;
}

/* ---------------- images ---------------- */
async function shrink(file, kind) {
  const maxDim = kind === "logo" ? 600 : kind === "flyer" ? 1400 : 1800;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("not an image")); i.src = url; });
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), ht = Math.max(1, Math.round(img.naturalHeight * scale));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = ht;
    const ctx = cv.getContext("2d");
    if (kind !== "logo") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, ht); }
    ctx.drawImage(img, 0, 0, w, ht);
    if (kind === "logo") return cv.toDataURL("image/png");
    let q = 0.82, out = cv.toDataURL("image/jpeg", q);
    while (out.length > 2_600_000 && q > 0.4) { q -= 0.12; out = cv.toDataURL("image/jpeg", q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
async function uploadFile(file, kind) {
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) { toast("Choose a JPEG, PNG or WebP image.", true); return ""; }
  toast("Shrinking and uploading…");
  let dataUrl;
  try { dataUrl = await shrink(file, kind); } catch { toast("That image couldn't be read. Try a JPEG or PNG (iPhone HEIC photos: share as JPEG first).", true); return ""; }
  const j = await api("/api/images", { action: "upload", dataUrl, name: file.name }).catch(() => ({ ok: false, error: "Upload failed. Check your connection." }));
  if (!j.ok) { toast(j.error || "Upload failed.", true); return ""; }
  toast("Uploaded.");
  return j.ref;
}
function imageField(obj, k, label, o) {
  const wrap = h("div", { class: o.wide ? "wide" : "" }, h("span", { class: "fl" }, h("span", {}, label)));
  const row = h("div", { class: "imgpick" });
  const draw = () => {
    row.replaceChildren();
    const src = imageSrc(obj[k]);
    row.append(src ? h("img", { src, alt: "" }) : h("div", { class: "none" }, "None"));
    const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const ref = await uploadFile(f, o.kind || "photo");
      if (ref) { obj[k] = ref; if (o.onChange) o.onChange(ref); changed(); draw(); }
    } });
    row.append(file, h("button", { class: "iconbtn", type: "button", onclick: () => file.click() }, src ? "Replace…" : "Upload…"),
      h("button", { class: "iconbtn", type: "button", onclick: async () => {
        const ref = await pickFromLibrary(); if (ref) { obj[k] = ref; if (o.onChange) o.onChange(ref); changed(); draw(); }
      } }, "From library"),
      src ? h("button", { class: "iconbtn danger", type: "button", onclick: () => { obj[k] = ""; if (o.onChange) o.onChange(""); changed(); draw(); } }, "Remove") : null);
  };
  draw();
  wrap.append(row, o.hint ? h("div", { class: "fhint" }, o.hint) : null);
  return wrap;
}
async function listImages() {
  const j = await api("/api/images", { action: "list" }).catch(() => ({ ok: false }));
  return j.ok ? j.images : [];
}
async function pickFromLibrary() {
  const imgs = await listImages();
  if (!imgs.length) { toast("The image library is empty. Use Upload instead."); return ""; }
  return new Promise((resolve) => {
    const grid = h("div", { class: "imglib" });
    const d = h("dialog", { class: "modal" }, h("div", { class: "mh" }, "Choose an image"), h("div", { class: "mb" }, grid),
      h("div", { class: "mf" }, h("button", { class: "btn ghost", type: "button", onclick: () => { d.close(); d.remove(); resolve(""); } }, "Cancel")));
    for (const im of imgs) grid.append(h("figure", { tabindex: "0", style: "cursor:pointer", onclick: () => { d.close(); d.remove(); resolve("img:" + im.id); } },
      h("img", { src: "/api/images?id=" + im.id, alt: "", loading: "lazy" }), h("figcaption", {}, im.name || im.id)));
    document.body.append(d); d.showModal();
  });
}

/* ---------------- spreadsheet import dialog ---------------- */
function importDialog(kind) {
  const isSched = kind === "schedule";
  const ta = h("textarea", { class: "fld", rows: 7, placeholder: isSched ? "Paste rows copied from Excel or Google Sheets, including the header row…" : "Paste rows including the header row (#, Name, Grad Year…)" });
  const file = h("input", { type: "file", accept: ".csv,.txt,text/csv,text/plain" });
  const out = h("div");
  let result = null;
  const run = () => {
    const opts = { seasonYear: C.season.year, defaultNeeded: C.meals.defaultNeeded, nameFormat: TEAM.rosterNameFormat, positions: TEAM.positions };
    result = isSched ? importSchedule(ta.value, opts) : importRoster(ta.value, opts);
    out.replaceChildren();
    const rows = isSched ? result.games : result.players;
    if (result.sensitiveIgnored.length) out.append(h("div", { class: "warnbox" }, "These columns were ignored and will NOT be saved: " + result.sensitiveIgnored.join(", ") + ". Phone numbers, allergies, emails and parent details never go on this site."));
    const other = result.ignored.filter((x) => !result.sensitiveIgnored.includes(x));
    if (other.length) out.append(h("div", { class: "infobox" }, "Other columns ignored: " + other.join(", ")));
    if (result.errors.length) out.append(h("div", { class: "warnbox" }, h("b", {}, "Rows skipped or fixed:"), h("ul", {}, result.errors.slice(0, 15).map((e) => h("li", {}, e)))));
    if (rows.length) {
      out.append(h("p", {}, h("b", {}, rows.length + (isSched ? " games" : " players") + " ready to add."), isSched ? "" : " Names will be saved as first name and last initial."));
      const tbl = h("table", { class: "preview-table" });
      if (isSched) {
        tbl.append(h("tr", {}, ["Date", "Time", "Opponent", "H/A", "Location", "Address", "Notes"].map((x) => h("th", {}, x))));
        rows.slice(0, 40).forEach((g) => tbl.append(h("tr", {}, [formatDateLong(g.date), g.time, g.opponent, g.home ? "Home" : "Away", g.site, g.address, g.note].map((x) => h("td", {}, x || "")))));
      } else {
        tbl.append(h("tr", {}, ["#", "Name", "Grad year", "Position", "Captain"].map((x) => h("th", {}, x))));
        rows.slice(0, 60).forEach((p) => tbl.append(h("tr", {}, [p.number, p.name, p.gradYear || "", p.position, p.captain ? "Yes" : ""].map((x) => h("td", {}, String(x || ""))))));
      }
      out.append(tbl);
    }
  };
  ta.addEventListener("input", run);
  file.addEventListener("change", async () => { const f = file.files[0]; if (f) { ta.value = await f.text(); run(); } });
  const body = h("div", {},
    h("p", {}, isSched ? "Required columns: Date and Opponent. Time, Location and Address can be blank or TBD and filled in later." : "Only #, Name (or First + Last), Grad Year, and optionally Position and Captain are read. Every other column is ignored."),
    h("div", { class: "btnrow" }, h("button", { class: "btn ghost sm", type: "button", onclick: () => download(isSched ? "schedule-template.csv" : "roster-template.csv", isSched ? SCHEDULE_TEMPLATE : ROSTER_TEMPLATE, "text/csv") }, "Download template"),
      h("label", { class: "btn ghost sm" }, "Choose CSV file…", file)),
    ta, out);
  file.hidden = true;
  return modal(isSched ? "Import games" : "Import players", body, [
    { label: "Cancel", cls: "ghost", value: null },
    { label: "Replace all", cls: "danger", value: "replace" },
    { label: "Add to list", value: "add" },
  ]).then(async (mode) => {
    if (!mode || !result) return false;
    const rows = isSched ? result.games : result.players;
    if (!rows.length) { toast("Nothing to import.", true); return false; }
    const arr = isSched ? C.games : C.roster.players;
    if (mode === "replace") {
      const hasMeals = isSched && C.games.some((g) => SIGNUPS[g.id]);
      if (!(await confirmBox("Replace the whole list?", "All " + arr.length + " current " + (isSched ? "games" : "players") + " will be removed and replaced with " + rows.length + "." + (hasMeals ? " Existing meal sign-ups will no longer match a game." : ""), "Replace", true))) return false;
      arr.splice(0, arr.length);
    }
    arr.push(...rows);
    if (isSched) sortGames(C.games);
    changed(); toast(rows.length + " added. Press Save changes to publish.");
    return true;
  });
}

/* ======================================================================
   PANES
   ====================================================================== */
const PANE_RENDER = {};

PANE_RENDER.start = () => {
  const items = checklist(C);
  const done = items.filter((i) => i.done).length;
  const list = h("ul", { class: "checklist" }, items.map((i) => h("li", { class: i.done ? "done" : "" },
    h("span", { class: "tick", "aria-hidden": "true" }, i.done ? "✓" : ""), h("span", { class: "lbl" }, i.label),
    h("button", { class: "iconbtn", type: "button", onclick: () => go(i.tab) }, i.done ? "Edit" : "Start"))));
  const srcRows = Object.entries(EDIT_SECTIONS).map(([k, s]) => { const pill = h("span", { "data-srcpill": k }); setPill(pill, k); return h("tr", {}, h("td", {}, s.label), h("td", {}, pill)); });
  return [
    ...paneHead("Getting started", null, "Work down this list. Each item ticks itself off once that part of the site has content."),
    hasSample(C) ? h("div", { class: "warnbox" }, "Sample games or players are loaded to preview the design. They're labelled Sample on the site and never go in the calendar feed. ",
      h("button", { class: "btn sm danger", type: "button", onclick: clearSampleAction }, "Clear all sample data")) : null,
    h("div", { class: "card" }, h("h3", {}, done + " of " + items.length + " done"), list),
    h("div", { class: "card" }, h("h3", {}, "How saving works"),
      h("p", {}, "Edits stay in this browser (with a draft copy, in case the tab closes) until you press ", h("b", {}, "Save changes"),
        ". Saving publishes to the live site immediately. The database is the only source of truth. The starting content was copied in once, the first time the site ran."),
      h("p", { class: "small muted" }, "Site first set up: " + (SAVED._seededAt ? new Date(SAVED._seededAt).toLocaleString() : "unknown") + " · Last saved: " + new Date(SAVED._savedAt).toLocaleString()),
      h("table", { class: "tbl" }, h("tbody", {}, srcRows)),
      h("p", { class: "small muted" }, "“Same as starting defaults” means nobody has changed that part yet. Each section has a “Reset to defaults” button.")),
    h("div", { class: "card" }, h("h3", {}, "Useful links"),
      h("p", {}, h("a", { href: "index.html", target: "_blank" }, "Public site"), " · ", h("a", { href: "/api/calendar.ics", target: "_blank" }, "Calendar feed")),
      h("p", { class: "small muted" }, "Help: see WHAT-TO-EDIT.md in the project files, or ask your site developer for code changes only.")),
  ];
};

PANE_RENDER.site = () => [
  ...paneHead("Site details & banner", "site"),
  h("div", { class: "card" }, h("h3", {}, "Home-page banner"),
    h("div", { class: "fgrid" }, field(C.banner, "show", "Show the banner", "check", { wide: true }), field(C.banner, "label", "Label (bold start)", "text", { placeholder: "Heads up", max: 40 }),
      field(C.banner, "text", "Banner text", "textarea", { wide: true, rows: 3, max: 600, hint: "Leave empty to hide. Links starting with https:// become clickable." }))),
  h("div", { class: "card" }, h("h3", {}, "Names & season"),
    h("div", { class: "fgrid" },
      field(C.site, "brandTop", "Header line 1", "text", { max: 40 }), field(C.site, "brandBottom", "Header line 2 (gold)", "text", { max: 40 }),
      field(C.season, "label", "Season label", "text", { max: 40, hint: "Shown in the header and page titles. To start next year, use Season, backup & private." }),
      field(C.site, "orgName", "Booster organization name", "text", { max: 80 }), field(C.site, "teamName", "Team name", "text", { max: 80 }),
      field(C.site, "email", "Booster email (public)", "email", { max: 120 }),
      field(C.site, "footerNote", "Footer note", "text", { wide: true, max: 300 }),
      field(C.site, "taxId", "Tax ID / EIN (optional)", "text", { max: 30 }), field(C.site, "mailingAddress", "Mailing address (optional)", "textarea", { rows: 3, max: 200 }))),
  h("div", { class: "card" }, h("h3", {}, "Logo & team photo"),
    h("div", { class: "fgrid" },
      field(C.site, "logo", "Team logo", "image", { kind: "logo", hint: "Use the team's own logo. Don't use the district Knight shield: it's trademarked. Until one is uploaded, a placeholder badge shows." }),
      field(C.site, "teamPhoto", "Team photo (home page)", "image", { kind: "photo", hint: "Shrunk to a web-friendly size automatically." }),
      field(C.site, "teamPhotoCaption", "Photo caption", "text", { max: 120 }), field(C.site, "teamPhotoAlt", "Photo description (for screen readers)", "text", { max: 200 }))),
];

const TEXT_LABELS = {
  heroCardTitle: "Home welcome box: \u201cComing up\u201d heading", heroCardEmpty: "Home welcome box: when nothing is coming up",
  heroButton: "Home welcome box: calendar button", quickSchedule: "Home shortcut: Schedule", quickRoster: "Home shortcut: Roster",
  quickMeals: "Home shortcut: Team meals", quickSponsors: "Home shortcut: Sponsors", quickInfo: "Home shortcut: Team info",
  eventsEmpty: "Schedule: practices & events when empty",
  statGames: "Home stat tile: games", statMeals: "Home stat tile: meals needed", statHome: "Home stat tile: home games",
  nextEmpty: "Home “Next up” when there are no games", datesEmpty: "Dates to circle: when empty", announcementsEmpty: "Announcements: when empty",
  scheduleEmpty: "Schedule: when empty", scheduleNotFinal: "Schedule: “not final” banner", rosterEmpty: "Roster: when empty", rosterNote: "Roster: note under table",
  mealsEmpty: "Team meals: when no games need a meal", mealsHow: "Team meals: how it works", sponsorsEmpty: "Sponsors: when the list is empty", pageHidden: "Shown on a hidden page",
};
const SECTION_NAMES = { quick: "Shortcut tiles", events: "Practices & team events (from Dates to circle)", photo: "Team photo", stats: "Stat tiles", next: "Next games", dates: "Dates to circle", announcements: "Announcements", videos: "Videos",
  games: "Game list", calendar: "Calendar subscribe box", players: "Player list", how: "How it works", signup: "Sign-up list",
  sponsorText: "Fundraising text & form", tiers: "Sponsorship levels", sponsorList: "Sponsor logos", blocks: "Info cards", contacts: "Contacts", links: "Quick links" };

PANE_RENDER.pages = () => {
  const out = [...paneHead("Pages, sections & wording", "pages", "Rename, reorder or hide whole pages (the menu follows this order) and the sections on each page. Hidden pages drop out of the menu and show a short notice if someone visits the address directly. They are not private: never put sensitive information on a hidden page.")];
  const box = h("div");
  const draw = () => {
    box.replaceChildren();
    C.pages.forEach((p, i) => {
      const secs = h("div");
      (C.sections[p.id] || []).forEach((s, j, arr) => {
        secs.append(h("div", { class: "secrow" },
          h("label", { class: "fc" }, h("input", { type: "checkbox", checked: s.show, onchange: (e) => { s.show = e.target.checked; changed(); } }), "Show"),
          h("span", { class: "small muted", style: "min-width:140px" }, SECTION_NAMES[s.id] || s.id),
          h("input", { class: "fld", value: s.title, maxlength: 80, "aria-label": "Section title", placeholder: "(no heading)", oninput: (e) => { s.title = e.target.value; changed(); } }),
          h("button", { class: "iconbtn", type: "button", disabled: j === 0, "aria-label": "Move up", onclick: () => { arr.splice(j - 1, 0, arr.splice(j, 1)[0]); changed(); draw(); } }, "↑"),
          h("button", { class: "iconbtn", type: "button", disabled: j === arr.length - 1, "aria-label": "Move down", onclick: () => { arr.splice(j + 1, 0, arr.splice(j, 1)[0]); changed(); draw(); } }, "↓")));
      });
      box.append(h("div", { class: "item" + (p.show ? "" : " off") },
        h("div", { class: "itemhead" }, h("span", { class: "ttl" }, p.label + (p.show ? "" : " (hidden)")),
          p.id === "home" ? h("span", { class: "small muted" }, "Always shown") : h("label", { class: "fc" }, h("input", { type: "checkbox", checked: p.show, onchange: (e) => { p.show = e.target.checked; changed(); draw(); } }), "Published"),
          h("button", { class: "iconbtn", type: "button", disabled: i === 0, "aria-label": "Move up", onclick: () => { C.pages.splice(i - 1, 0, C.pages.splice(i, 1)[0]); changed(); draw(); } }, "↑"),
          h("button", { class: "iconbtn", type: "button", disabled: i === C.pages.length - 1, "aria-label": "Move down", onclick: () => { C.pages.splice(i + 1, 0, C.pages.splice(i, 1)[0]); changed(); draw(); } }, "↓")),
        h("div", { class: "fgrid" }, field(p, "label", "Menu label", "text", { max: 30 }), field(p, "eyebrow", "Small line above title", "text", { max: 80, hint: "{season} is replaced with the season label." }),
          field(p, "title", "Page title", "text", { max: 80 }), field(p, "lede", "Intro text", "textarea", { wide: true, rows: 2, max: 500 })),
        h("p", { class: "small muted" }, "Sections on this page (top to bottom):"), secs));
    });
  };
  draw();
  out.push(box, h("div", { class: "card" }, h("h3", {}, "Other wording"), h("div", { class: "fgrid" },
    Object.keys(TEXT_LABELS).map((k) => field(C.text, k, TEXT_LABELS[k], k === "mealsHow" ? "textarea" : "text", { wide: k === "mealsHow", rows: 5, max: 800 })))));
  return out;
};

function gameFields(g) {
  return [
    { k: "date", label: "Date", type: "date" },
    { k: "time", label: "Time", type: "text", placeholder: "4:00 PM or TBD", max: 40, onChange: () => {} },
    { k: "opponent", label: "Opponent", type: "text", max: 80 },
    { k: "home", label: "Home or away", type: "select", options: [["false", "Away"], ["true", "Home"]], parse: (v) => v === "true" },
    { k: "level", label: "Level (optional)", type: "text", placeholder: "Varsity / JV", max: 30 },
    { k: "status", label: "Status", type: "select", options: [["scheduled", "Scheduled"], ["cancelled", "Cancelled"], ["postponed", "Postponed (date TBD)"]] },
    { k: "site", label: "Location name", type: "text", placeholder: "TBD", max: 120 },
    { k: "address", label: "Address (for Directions)", type: "text", placeholder: "Street, town, PA or TBD", max: 200, wide: true },
    { k: "note", label: "Schedule note (bus / arrival time)", type: "textarea", rows: 2, max: 500, wide: true, hint: "Shown on the schedule and in the calendar feed." },
    { k: "noMeal", label: "No team meal for this game", type: "check" },
    { k: "mealNote", label: "Meal / organizer note", type: "textarea", rows: 2, max: 300, wide: true, hint: "Shown on the meals page and in the calendar feed. No allergy or medical info." },
  ];
}
function gameTitle(g) {
  return (isISODate(g.date) ? formatDateLong(g.date) : "No date") + " · " + (g.home ? "vs " : "at ") + (g.opponent || "?") +
    (g.status !== "scheduled" ? " · " + g.status.toUpperCase() : "") + (g.sample ? " · SAMPLE" : "");
}

PANE_RENDER.schedule = () => {
  sortGames(C.games);
  const list = listEditor(C.games, {
    title: gameTitle, fields: gameFields, empty: "No games yet. Add them one at a time or import the whole schedule from a spreadsheet.",
    itemClass: (g) => (g.sample ? "sample" : "") + (g.status === "cancelled" ? " cancelled" : ""),
    add: () => ({ id: newId("g"), date: "", time: "TBD", opponent: "", home: false, level: "", site: "TBD", address: "", note: "", mealNote: "",
      noMeal: C.meals.defaultNeeded === "none", status: "scheduled", rescheduledFrom: "", updatedAt: "", seq: 0, sample: false }),
    addLabel: "Add a game",
    deleteWarning: (g) => (SIGNUPS[g.id] ? "A family (" + SIGNUPS[g.id].family + ") signed up for a meal at this game. " : "") + "Tip: to keep it on calendars as cancelled, set Status to Cancelled instead. ",
  });
  return [
    ...paneHead("Schedule", "schedule", "Add games one at a time or import the full schedule. Time, location and address can be TBD until they're known. To cancel or postpone a game, change its Status. Families' calendars update automatically. To reschedule, just change the date. The site shows “Moved from” and the calendar updates."),
    h("div", { class: "card" }, h("div", { class: "fgrid" },
      field(C.schedule, "showNotFinal", "Show the “schedule isn't final” banner", "check", { wide: true }),
      field(C.text, "scheduleNotFinal", "Banner wording", "text", { wide: true, max: 300 }),
      field(C.meals, "defaultNeeded", "New games need a team meal…", "select", { options: [["away", "Away games only"], ["all", "All games"], ["none", "No games"]] }))),
    h("div", { class: "btnrow" },
      h("button", { class: "btn", type: "button", onclick: async () => { if (await importDialog("schedule")) renderPane(); } }, "Import from spreadsheet"),
      h("button", { class: "btn ghost", type: "button", onclick: () => download("schedule-template.csv", SCHEDULE_TEMPLATE, "text/csv") }, "Download template"),
      h("button", { class: "btn ghost", type: "button", onclick: () => download("schedule.csv", toCSV([["Date", "Time", "Opponent", "Home/Away", "Level", "Location", "Address", "Notes", "Status"]].concat(C.games.map((g) => [g.date, g.time, g.opponent, g.home ? "Home" : "Away", g.level, g.site, g.address, g.note, g.status]))), "text/csv") }, "Export CSV"),
      h("button", { class: "btn ghost", type: "button", onclick: () => { sortGames(C.games); changed(); list.redraw(); } }, "Sort by date")),
    list,
  ];
};

PANE_RENDER.roster = () => [
  ...paneHead("Roster", "roster", ""),
  h("div", { class: "warnbox" }, h("b", {}, "Only number, name and graduation year are saved"), " (plus optional position and captain). Names are saved as ",
    TEAM.rosterNameFormat === "firstInitial" ? "first name and last initial (“Emma S.”). Full last names are never stored." : "entered.",
    " Never enter phone numbers, allergies, medical or parent information here. Spreadsheet columns like that are ignored automatically and never saved. Keep those in the organizer-only Google Sheet (Season, backup & private)."),
  h("div", { class: "card" }, h("div", { class: "fgrid" }, field(C.roster, "showPosition", "Show the Position column on the public roster", "check", { wide: true }),
    field(C.text, "rosterEmpty", "Message when the roster is empty", "text", { wide: true, max: 300 }))),
  h("div", { class: "btnrow" },
    h("button", { class: "btn", type: "button", onclick: async () => { if (await importDialog("roster")) renderPane(); } }, "Import from spreadsheet"),
    h("button", { class: "btn ghost", type: "button", onclick: () => download("roster-template.csv", ROSTER_TEMPLATE, "text/csv") }, "Download template"),
    h("button", { class: "btn ghost", type: "button", onclick: () => { C.roster.players.sort((a, b) => (+a.number || 999) - (+b.number || 999)); renderPane(); } }, "Sort by number")),
  listEditor(C.roster.players, {
    title: (p) => (p.number ? "#" + p.number + " " : "") + (p.name || "New player") + (p.captain ? " · Captain" : "") + (p.sample ? " · SAMPLE" : ""),
    itemClass: (p) => (p.sample ? "sample" : ""),
    fields: () => [
      { k: "number", label: "Number", type: "text", max: 3 },
      { k: "name", label: "Name", type: "text", max: 60, hint: TEAM.rosterNameFormat === "firstInitial" ? "Saved as first name + last initial." : "" },
      { k: "gradYear", label: "Graduation year", type: "number", placeholder: String(C.season.year + 1) },
      { k: "position", label: "Position (optional)", type: "select", options: [["", "—"]].concat(TEAM.positions.map((x) => [x, x])) },
      { k: "captain", label: "Captain", type: "check" },
    ],
    empty: "No players yet.", addLabel: "Add a player",
    add: () => ({ id: newId("p"), number: "", name: "", gradYear: C.season.year + 1, position: "", captain: false, sample: false }),
  }),
];

PANE_RENDER.meals = () => {
  const games = C.games.slice().sort((a, b) => a.date.localeCompare(b.date));
  const today = todayISO(TEAM.timeZone);
  const box = h("div");
  if (!games.length) box.append(h("div", { class: "empty" }, "Add games on the Schedule page first."));
  for (const g of games) {
    const s = SIGNUPS[g.id];
    const status = g.noMeal ? "No meal" : g.status !== "scheduled" ? g.status : s ? "Covered: " + s.family + (s.bringing ? " (" + s.bringing + ")" : "") : "Open";
    box.append(h("div", { class: "item" + (g.noMeal || g.status !== "scheduled" ? " off" : "") + (g.date < today ? " off" : "") },
      h("div", { class: "itemhead" }, h("span", { class: "ttl" }, gameTitle(g)), h("span", { class: "small" }, status),
        s ? h("button", { class: "iconbtn", type: "button", onclick: () => editSignup(g) }, "Edit") : (!g.noMeal && g.status === "scheduled" && !g.sample ? h("button", { class: "iconbtn", type: "button", onclick: () => editSignup(g) }, "Add family") : null),
        s ? h("button", { class: "iconbtn danger", type: "button", onclick: async () => {
          if (!(await confirmBox("Remove this sign-up?", "Remove " + s.family + " from " + gameTitle(g) + "? This happens immediately.", "Remove", true))) return;
          const j = await api("/api/signups", { action: "release", gameId: g.id });
          if (j.ok) { SIGNUPS = j.signups; renderPane(); toast("Sign-up removed."); } else toast(j.error, true);
        } }, "Remove") : null),
      h("div", { class: "fgrid" }, field(g, "noMeal", "No team meal for this game", "check"),
        field(g, "mealNote", "Meal / organizer note", "textarea", { wide: true, rows: 2, max: 300, hint: "Shown on the meals page and in the calendar. No allergy or medical info." }))));
  }
  return [
    ...paneHead("Team meals", "meals", "Families sign up on the public Team Meals page. Adding, editing or removing a family here happens right away. The “No team meal” boxes and notes are saved with Save changes."),
    h("div", { class: "card" }, h("div", { class: "fgrid" },
      field(C.meals, "defaultNeeded", "New games need a team meal…", "select", { options: [["away", "Away games only"], ["all", "All games"], ["none", "No games"]] }),
      field(C.text, "mealsHow", "How it works (public)", "textarea", { wide: true, rows: 4, max: 800 }),
      field(C.text, "mealsEmpty", "Message when no games need a meal", "text", { wide: true, max: 300 }))),
    h("p", { class: "small muted" }, "To hide team meals entirely, turn off the Team Meals page in Pages, sections & wording."),
    box,
  ];
};
async function editSignup(g) {
  const s = SIGNUPS[g.id] || { family: "", bringing: "" };
  const fam = h("input", { class: "fld", value: s.family, maxlength: 60 });
  const bring = h("input", { class: "fld", value: s.bringing, maxlength: 140 });
  const ok = await modal("Meal sign-up", h("div", {}, h("p", {}, gameTitle(g)), h("label", { class: "fl" }, h("span", {}, "Family name"), fam), h("label", { class: "fl" }, h("span", {}, "Bringing"), bring),
    h("p", { class: "small muted" }, "Family name and what they're bringing only. No phone numbers or allergy details.")),
    [{ label: "Cancel", cls: "ghost", value: false }, { label: "Save now", value: true }]);
  if (!ok) return;
  if (!SAVED.games.some((y) => y.id === g.id)) { toast("Save the schedule first, then add the sign-up.", true); return; }
  const j = await api("/api/signups", { action: "edit", gameId: g.id, family: fam.value, bringing: bring.value });
  if (j.ok) { SIGNUPS = j.signups; renderPane(); toast("Sign-up saved."); } else toast(j.error, true);
}

PANE_RENDER.dates = () => [
  ...paneHead("Dates to circle", "dates", "The home page list, in the order shown here. Items with a date drop off automatically once they've passed. Use “Date text” for things like “Late January”. Ticked items with a date also go in the calendar feed."),
  h("div", { class: "btnrow" }, h("button", { class: "btn ghost", type: "button", onclick: () => { C.dates.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")); changed(); renderPane(); } }, "Sort by date")),
  listEditor(C.dates, {
    title: (d) => (d.dateText || (isISODate(d.date) ? formatDateLong(d.date) : "No date")) + " · " + (d.title || "New date"),
    fields: () => [
      { k: "title", label: "Title", type: "text", max: 100 },
      { k: "date", label: "Date", type: "date" },
      { k: "endDate", label: "End date (multi-day, optional)", type: "date" },
      { k: "dateText", label: "Date text (instead of a date)", type: "text", placeholder: "Late January", max: 60 },
      { k: "time", label: "Time", type: "text", placeholder: "6:00 – 8:00 PM", max: 40 },
      { k: "place", label: "Place", type: "text", max: 150 },
      { k: "detail", label: "Details", type: "textarea", rows: 2, max: 800, wide: true },
      { k: "link", label: "More-info link (optional)", type: "url", wide: true },
      { k: "image", label: "Flyer image (optional)", type: "image", kind: "flyer", wide: true },
      { k: "inFeed", label: "Include in calendar feed", type: "check" },
    ],
    add: () => ({ id: newId("dt"), date: "", endDate: "", dateText: "", time: "", title: "", place: "", detail: "", image: "", link: "", inFeed: true }),
    addLabel: "Add a date", empty: "No dates yet.",
  }),
];

PANE_RENDER.news = () => [
  ...paneHead("Announcements & videos", "news", "Announcements show on the home page, newest date first."),
  h("h3", {}, "Announcements"),
  listEditor(C.announcements, {
    title: (a) => (a.date ? formatDateLong(a.date) + " · " : "") + (a.title || "New announcement"),
    fields: () => [
      { k: "title", label: "Title", type: "text", max: 120 }, { k: "date", label: "Date", type: "date" },
      { k: "body", label: "Text", type: "textarea", rows: 4, max: 2000, wide: true },
      { k: "link", label: "Link (optional)", type: "url" }, { k: "linkLabel", label: "Link text", type: "text", placeholder: "More info", max: 40 },
      { k: "image", label: "Image or flyer (optional)", type: "image", kind: "flyer", wide: true },
    ],
    add: () => ({ id: newId("an"), date: todayISO(TEAM.timeZone), title: "", body: "", image: "", link: "", linkLabel: "" }), addTop: true,
    addLabel: "Add an announcement", empty: "No announcements.",
  }),
  h("h3", { style: "margin-top:26px" }, "Season videos"),
  h("div", { class: "infobox" }, "Paste a YouTube, Vimeo or Google Drive link. ", h("b", {}, "For Google Drive: set sharing to “Anyone with the link → Viewer”"),
    " (never Editor or Commenter). Only https links are accepted. The section hides itself when there are no videos."),
  listEditor(C.videos, {
    title: (v) => v.title || "New video",
    fields: (v) => {
      const st = h("div", { class: "fhint" });
      const upd = () => { const e = videoEmbed(v.url); st.textContent = !v.url ? "" : !e.ok ? "⚠ Not a valid https link. It won't be saved." : e.kind === "link" ? "Will show as a Watch button (not embeddable)." : "Will play on the page (" + e.kind + ")."; };
      upd();
      return [{ k: "title", label: "Title", type: "text", max: 120 }, { k: "url", label: "Video link", type: "url", onChange: upd }, { node: st }];
    },
    add: () => ({ id: newId("v"), title: "", url: "" }), addLabel: "Add a video", empty: "No videos.",
  }),
];

PANE_RENDER.info = () => [
  ...paneHead("Contacts, info & links", "info"),
  h("h3", {}, "Contacts"),
  h("div", { class: "warnbox" }, "Only list people who agreed to be public contacts, and only an email they're happy to share. Phone numbers aren't supported on purpose. Never list players' or other parents' contact details."),
  listEditor(C.contacts, {
    title: (c) => c.name + (c.role ? " · " + c.role : ""),
    fields: () => [{ k: "name", label: "Name", type: "text", max: 80 }, { k: "role", label: "Role", type: "text", max: 80 }, { k: "email", label: "Email (optional)", type: "email", max: 120 }],
    add: () => ({ id: newId("ct"), name: "", role: "", email: "" }), addLabel: "Add a contact", empty: "No contacts.",
  }),
  h("h3", { style: "margin-top:26px" }, "Info cards"),
  listEditor(C.infoBlocks, {
    title: (b) => b.title || "New card",
    fields: () => [{ k: "title", label: "Heading", type: "text", max: 100 }, { k: "body", label: "Text", type: "textarea", rows: 4, max: 2000, wide: true }],
    add: () => ({ id: newId("ib"), title: "", body: "" }), addLabel: "Add an info card", empty: "No info cards.",
  }),
  h("h3", { style: "margin-top:26px" }, "Quick links"),
  h("p", { class: "small muted" }, "Shown on Team Info and in the footer. Don't post private group invite links (like GroupMe) publicly. Keep those in the organizer-only notes."),
  listEditor(C.links, {
    title: (l) => l.label || "New link",
    fields: () => [{ k: "label", label: "Label", type: "text", max: 80 }, { k: "url", label: "Link", type: "url" }, { k: "desc", label: "Short description", type: "text", max: 140 }],
    add: () => ({ id: newId("ln"), label: "", url: "", desc: "" }), addLabel: "Add a link", empty: "No links.",
  }),
];

PANE_RENDER.sponsors = () => [
  ...paneHead("Sponsors", "sponsors"),
  h("div", { class: "card" }, h("div", { class: "fgrid" },
    field(C.sponsors, "text", "Fundraising / sponsorship text", "textarea", { wide: true, rows: 4, max: 2000 }),
    field(C.sponsors, "formUrl", "Sponsorship form link", "url", { hint: "If it's a Google Doc or Form, share it as View only." }),
    field(C.sponsors, "deadline", "Deadline (optional)", "date"))),
  h("h3", {}, "Sponsorship levels"),
  listEditor(C.sponsors.tiers, {
    title: (t) => (t.name || "New level") + (t.amount ? " · " + t.amount : ""),
    fields: () => [{ k: "name", label: "Level name", type: "text", max: 60 }, { k: "amount", label: "Amount", type: "text", placeholder: "$250", max: 30 }, { k: "perks", label: "What they get", type: "textarea", rows: 2, max: 400, wide: true }],
    add: () => ({ id: newId("t"), name: "", amount: "", perks: "" }), addLabel: "Add a level", empty: "No levels yet.",
  }),
  h("h3", { style: "margin-top:26px" }, "Sponsors"),
  listEditor(C.sponsors.list, {
    title: (s) => (s.name || "New sponsor") + (s.tier ? " · " + s.tier : ""),
    fields: () => [{ k: "name", label: "Name", type: "text", max: 80 }, { k: "tier", label: "Level (optional)", type: "text", max: 60 },
      { k: "url", label: "Website (optional)", type: "url" }, { k: "logo", label: "Logo", type: "image", kind: "logo", wide: true }],
    add: () => ({ id: newId("s"), name: "", tier: "", url: "", logo: "" }), addLabel: "Add a sponsor", empty: "No sponsors yet.",
  }),
];

PANE_RENDER.images = () => {
  const grid = h("div", { class: "imglib" }, h("p", { class: "muted" }, "Loading…"));
  const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: true, hidden: true, onchange: async (e) => {
    for (const f of e.target.files) await uploadFile(f, "photo");
    fill();
  } });
  const used = (id) => stable(C).includes("img:" + id) || stable(SAVED).includes("img:" + id);
  async function fill() {
    const imgs = await listImages();
    grid.replaceChildren();
    if (!imgs.length) grid.append(h("div", { class: "empty" }, "No uploaded images yet."));
    for (const im of imgs) {
      const inUse = used(im.id);
      grid.append(h("figure", {}, h("img", { src: "/api/images?id=" + im.id, alt: "", loading: "lazy" }),
        h("figcaption", {}, h("div", {}, im.name || im.id), h("div", { class: "muted" }, Math.round((im.size || 0) / 1024) + " KB" + (inUse ? " · in use" : "")),
          h("button", { class: "iconbtn danger", type: "button", onclick: async () => {
            if (!(await confirmBox("Delete image?", inUse ? "This image is used on the site. Deleting it will leave a gap where it appears. Delete anyway?" : "Delete this image permanently?", "Delete", true))) return;
            const j = await api("/api/images", { action: "delete", id: im.id });
            if (j.ok) { toast("Deleted."); fill(); } else toast(j.error, true);
          } }, "Delete"))));
    }
  }
  fill();
  return [...paneHead("Images", null, "Every uploaded photo, logo and flyer. Images are shrunk in your browser before upload, so phone photos are fine. To use one, pick “From library” next to any image field."),
    h("div", { class: "btnrow" }, h("button", { class: "btn", type: "button", onclick: () => file.click() }, "Upload images…"), file), grid];
};

async function clearSampleAction() {
  if (!(await confirmBox("Clear all sample data?", "Removes every game and player marked Sample, then saves.", "Clear & save", true))) return;
  C = Object.assign(clearSample(C), { _savedAt: SAVED._savedAt, _seededAt: SAVED._seededAt });
  changed(); await save();
}

PANE_RENDER.season = () => {
  const out = [...paneHead("Season, backup & private", null)];
  // backup
  out.push(h("div", { class: "card" }, h("h3", {}, "Backup"),
    h("p", {}, "Downloads everything (content, organizer settings, this season's meal sign-ups, past seasons) as one file. Images stay in the image library. The backup lists them but doesn't include the image files."),
    h("div", { class: "btnrow" }, h("button", { class: "btn", type: "button", onclick: downloadBackup }, "Download full backup"),
      h("label", { class: "btn ghost" }, "Restore from a backup…", h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: (e) => restore(e.target.files[0]) })))));
  // new season
  out.push(h("div", { class: "card" }, h("h3", {}, "Start a new season"),
    h("p", {}, "Current season: ", h("b", {}, C.season.label), " (" + C.season.year + "). Starting a new season downloads a backup, archives this season's schedule and meal sign-ups, and clears them for next year. Graduating players can be removed automatically."),
    h("button", { class: "btn gold", type: "button", onclick: newSeason }, "Start new season…"),
    ARCHIVES.length ? h("div", {}, h("p", { class: "small muted" }, "Archived seasons:"), h("div", { class: "btnrow" }, ARCHIVES.map((y) => h("button", { class: "btn ghost sm", type: "button", onclick: async () => {
      const j = await api("/api/content", { action: "archive", year: y });
      if (j.ok) download("season-" + y + "-archive.json", JSON.stringify(j.archive, null, 2)); else toast(j.error, true);
    } }, "Download " + y)))) : null));
  // sample data
  out.push(h("div", { class: "card" }, h("h3", {}, "Sample data"),
    h("p", {}, "Load a few clearly labelled sample games and players to see how the pages look. Sample items show a Sample badge, can't be signed up for, and never appear in the calendar feed."),
    h("div", { class: "btnrow" },
      h("button", { class: "btn ghost", type: "button", onclick: () => { const s = sampleData(C.season.year); C.games.push(...s.games); C.roster.players.push(...s.players); changed(); toast("Sample data added. Save to see it on the site."); renderPane(); } }, "Load sample data"),
      h("button", { class: "btn danger", type: "button", disabled: !hasSample(C), onclick: clearSampleAction }, "Clear all sample data"))));
  // private
  const sheet = field(P, "teamInfoSheetUrl", "Team info Google Sheet (organizers only)", "url", { wide: true, hint: "Must be a docs.google.com or drive.google.com link." });
  out.push(h("div", { class: "card sensitive" }, h("h3", {}, "Organizer-only information"),
    h("div", { class: "warnbox" }, h("b", {}, "Allergies, medical notes, parent contacts and player phone numbers never go on this website"),
      ", not even on a hidden page. Hidden pages are not secure. Keep them in a Google Sheet shared as ",
      h("b", {}, "Restricted"), " to named coaches and board members (Share → General access → Restricted). Never use “Anyone with the link” for that sheet. This field only stores the link. It's visible here in the admin panel and never on the public site."),
    h("div", { class: "fgrid" }, sheet, field(P, "groupMeNote", "Private notes (for example, the GroupMe invite link)", "textarea", { wide: true, rows: 3, max: 500 })),
    P.teamInfoSheetUrl ? h("p", {}, h("a", { href: P.teamInfoSheetUrl, target: "_blank", rel: "noopener" }, "Open the team info sheet")) : null));
  out.push(h("div", { class: "card" }, h("h3", {}, "Passcode"),
    h("p", {}, "Everyone who manages the site shares one organizer passcode. To change it (for example, when board members change), ask your site developer. It's set in Netlify, not here. See HANDOFF.md.")));
  return out;
};

async function downloadBackup() {
  const j = await api("/api/content", { action: "backup" }).catch(() => ({ ok: false, error: "Couldn't reach the site." }));
  if (!j.ok) { toast(j.error, true); return false; }
  download("site-backup-" + todayISO(TEAM.timeZone) + ".json", JSON.stringify(j.backup, null, 2));
  return true;
}
async function restore(file) {
  if (!file) return;
  let b; try { b = JSON.parse(await file.text()); } catch { toast("That file isn't a backup.", true); return; }
  if (!b || b.kind !== "booster-site-backup" || !b.content) { toast("That file isn't a site backup.", true); return; }
  const c = b.content;
  const body = h("div", {}, h("p", {}, "This replaces the live site with the backup" + (b.createdAt ? " from " + new Date(b.createdAt).toLocaleString() : "") + ":"),
    h("ul", {}, h("li", {}, ((c.games || []).length) + " games"), h("li", {}, (((c.roster || {}).players || []).length) + " players"),
      h("li", {}, ((c.dates || []).length) + " dates"), h("li", {}, Object.keys(b.signups || {}).length + " meal sign-ups")),
    h("p", { class: "warnbox" }, "Download a backup of the current site first if you might want it back."));
  if (!(await modal("Restore this backup?", body, [{ label: "Cancel", cls: "ghost", value: false }, { label: "Restore", cls: "danger", value: true }]))) return;
  const j = await api("/api/content", { action: "restore", backup: b });
  if (!j.ok) { toast(j.error, true); return; }
  store.del(DRAFT_STORE);
  toast("Backup restored.");
  await loadAll();
}
async function newSeason() {
  if (isDirty()) { toast("Save or discard your changes first.", true); return; }
  const year = h("input", { class: "fld", type: "number", value: String(C.season.year + 1) });
  const label = h("input", { class: "fld", value: (C.season.year + 1) + " Season", maxlength: 40 });
  year.addEventListener("input", () => { label.value = year.value + " Season"; });
  const grad = h("input", { type: "checkbox", checked: true });
  const dates = h("input", { type: "checkbox", checked: true });
  const ann = h("input", { type: "checkbox", checked: false });
  const gradCount = C.roster.players.filter((p) => p.gradYear && p.gradYear <= C.season.year).length;
  const body = h("div", {},
    h("label", { class: "fl" }, h("span", {}, "New season year"), year), h("label", { class: "fl" }, h("span", {}, "Season label"), label),
    h("div", { class: "checks" }, h("label", { class: "fc" }, grad, "Remove graduating players (" + gradCount + ", class of " + C.season.year + " or earlier)"),
      h("label", { class: "fc" }, dates, "Clear Dates to circle"), h("label", { class: "fc" }, ann, "Clear announcements")),
    h("p", { class: "infobox" }, "The schedule and meal sign-ups (" + C.games.length + " games) are archived and cleared. A full backup downloads first. Contacts, sponsors, links, pages and wording stay."));
  if (!(await modal("Start a new season?", body, [{ label: "Cancel", cls: "ghost", value: false }, { label: "Archive & start new season", cls: "danger", value: true }]))) return;
  if (!(await downloadBackup())) return;
  const j = await api("/api/content", { action: "newSeason", year: Number(year.value), label: label.value, removeGraduated: grad.checked, clearDates: dates.checked, clearAnnouncements: ann.checked, baseSavedAt: SAVED._savedAt });
  if (!j.ok) { toast(j.error, true); return; }
  toast("New season started.");
  await loadAll();
}

function renderPane() {
  const pane = document.getElementById("pane");
  if (!pane) return;
  pane.replaceChildren(...(PANE_RENDER[PANE]() || []).filter(Boolean));
  updateStatus();
}

/* ---------------- start ---------------- */
(async function init() {
  document.documentElement.style.setProperty("--navy", TEAM.colors.navy);
  document.documentElement.style.setProperty("--gold", TEAM.colors.gold);
  KEY = store.get(KEY_STORE, sessionStorage) || "";
  if (!KEY) return gate();
  const j = await api("/api/content", { action: "verify" }).catch(() => ({ ok: false }));
  if (!j.ok) return gate(j.status === 401 ? "" : (j.error || ""));
  await loadAll();
})();

// exported for the test harness
export const _test = { stampGames: () => stampGames(), set: (s, c) => { SAVED = s; C = c; }, get: () => C };
void normalizeTime; void isTBD;
