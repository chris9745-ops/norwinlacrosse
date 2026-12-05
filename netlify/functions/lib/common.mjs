/* Shared helpers for the Netlify Functions. */
import { getStore } from "@netlify/blobs";
import { TEAM, DEFAULTS, PRIVATE_DEFAULTS } from "../../../assets/team-config.mjs";
import { sanitizeContent, sanitizePrivate } from "../../../assets/core.mjs";

export { TEAM, DEFAULTS, PRIVATE_DEFAULTS };

export const KEYS = {
  content: "content",       // the live site content (public)
  private: "private",       // organizer-only settings (never public)
  archivePrefix: "archive-" // archive-2027 etc.
};

/* The store factory can be swapped by the test harness. */
let storeFactory = (name) => getStore({ name, consistency: "strong" });
export function _setStoreFactory(fn) { storeFactory = fn; }
export function store(kind) { return storeFactory(TEAM.stores[kind]); }

export function reply(body, status = 200, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff",
    }, extra || {}),
  });
}

/* Constant-time passcode check against the ADMIN_KEY environment variable.
   The passcode itself is never logged or returned. */
export function isAdmin(req, bodyKey) {
  const secret = (typeof process !== "undefined" && process.env && process.env.ADMIN_KEY) || "";
  if (!secret) return false;
  const given = String((req && req.headers && req.headers.get("x-admin-key")) || bodyKey || "");
  // Compare fixed-length digests' worth of characters so length isn't leaked early.
  const n = Math.max(secret.length, given.length);
  let diff = secret.length ^ given.length;
  for (let i = 0; i < n; i++) diff |= (secret.charCodeAt(i) || 0) ^ (given.charCodeAt(i) || 0);
  return diff === 0;
}
export function adminConfigured() {
  return !!(typeof process !== "undefined" && process.env && process.env.ADMIN_KEY);
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* get() returns null when a key doesn't exist and THROWS when storage is
   unavailable. We keep those two cases apart so a storage hiccup can never
   look like "empty" and trigger a re-seed over real data. */
export async function readJSON(st, key) {
  const v = await st.get(key, { type: "json" });
  return v == null ? null : v;
}

/* Loads the live content. The very first time (no content saved yet) it
   seeds the database from DEFAULTS. After that only the database matters. */
export async function loadContent() {
  const st = store("content");
  let c = await readJSON(st, KEYS.content);
  if (!c) {
    c = sanitizeContent(DEFAULTS, DEFAULTS, TEAM);
    const at = new Date().toISOString();
    c._seededAt = at;
    c._savedAt = at;
    await st.setJSON(KEYS.content, c);
  }
  return c;
}

export async function loadPrivate() {
  const v = await readJSON(store("content"), KEYS.private);
  return sanitizePrivate(Object.assign({}, PRIVATE_DEFAULTS, v || {}));
}

export function seasonKey(content) {
  return "season-" + ((content && content.season && content.season.year) || "current");
}

export async function readBody(req, maxBytes) {
  const text = await req.text();
  if (text.length > maxBytes) { const e = new Error("too large"); e.status = 413; throw e; }
  try { return JSON.parse(text || "{}"); } catch { const e = new Error("bad json"); e.status = 400; throw e; }
}
