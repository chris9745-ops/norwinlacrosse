/* ============================================================================
   /api/content : the site's content (one source of truth: the database)

   GET                         public content (seeds the database once)
   POST  (organizer passcode in the x-admin-key header)
     { action: "verify" }
     { action: "load" }                          content + private + archives
     { action: "save", content, private?, baseSavedAt }
     { action: "newSeason", label, year, clearDates, clearAnnouncements,
                            removeGraduated, baseSavedAt }
     { action: "archive", year }                 one archived season
     { action: "backup" }                        everything, for download
     { action: "restore", backup }               put a backup back
   ========================================================================== */
import {
  TEAM, DEFAULTS, KEYS, store, reply, isAdmin, adminConfigured, sleep,
  readJSON, loadContent, loadPrivate, seasonKey, readBody,
} from "./lib/common.mjs";
import { sanitizeContent, sanitizePrivate, sanitizeSignup } from "../../assets/core.mjs";

const MAX_BODY = 1_500_000;
const MAX_CONTENT = 600_000;

// Private settings live under a separate key, so content is safe to publish as-is.
const publicView = (c) => c;

async function listArchives() {
  const st = store("content");
  const { blobs } = await st.list({ prefix: KEYS.archivePrefix });
  return blobs.map((b) => b.key.slice(KEYS.archivePrefix.length)).sort().reverse();
}

function cleanSignups(raw, content) {
  const ids = new Set((content.games || []).map((g) => g.id));
  const out = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) {
    if (ids.has(k) && v && v.family) out[k] = sanitizeSignup(v);
  }
  return out;
}

export default async (req) => {
  try {
    if (req.method === "GET") {
      const c = await loadContent();
      return reply({ ok: true, content: publicView(c) });
    }
    if (req.method !== "POST") return reply({ ok: false, error: "Method not allowed." }, 405);

    let body;
    try { body = await readBody(req, MAX_BODY); }
    catch (e) { return reply({ ok: false, error: e.status === 413 ? "That's too large to save." : "Couldn't read that request." }, e.status || 400); }

    if (!adminConfigured()) {
      return reply({ ok: false, error: "No organizer passcode is set on this site yet. In Netlify, go to Site configuration → Environment variables, add ADMIN_KEY, then redeploy." }, 501);
    }
    if (!isAdmin(req)) { await sleep(600); return reply({ ok: false, error: "That passcode didn't match." }, 401); }

    const st = store("content");
    const action = String(body.action || "");

    if (action === "verify") return reply({ ok: true });

    if (action === "load") {
      const content = await loadContent();
      return reply({ ok: true, content, private: await loadPrivate(), archives: await listArchives() });
    }

    if (action === "save") {
      const current = await loadContent();
      if (body.baseSavedAt && current._savedAt && body.baseSavedAt !== current._savedAt && !body.force) {
        return reply({ ok: false, conflict: true, savedAt: current._savedAt,
          error: "Someone else saved changes after you opened this page. Your edits are still here. Download a backup or copy them, then reload to see the newest version." }, 409);
      }
      const content = sanitizeContent(body.content, DEFAULTS, TEAM);
      if (JSON.stringify(content).length > MAX_CONTENT) return reply({ ok: false, error: "That's too large to save." }, 413);
      content._seededAt = current._seededAt || "";
      content._savedAt = new Date().toISOString();
      await st.setJSON(KEYS.content, content);
      if (body.private && typeof body.private === "object") await st.setJSON(KEYS.private, sanitizePrivate(body.private));
      return reply({ ok: true, content, private: await loadPrivate() });
    }

    if (action === "newSeason") {
      const current = await loadContent();
      if (body.baseSavedAt && body.baseSavedAt !== current._savedAt) {
        return reply({ ok: false, conflict: true, error: "Save or discard your unsaved changes first, then try again." }, 409);
      }
      const year = Math.round(Number(body.year));
      if (!(year >= 2020 && year <= 2100)) return reply({ ok: false, error: "Enter the new season's year, for example 2028." }, 400);
      if (year === current.season.year) return reply({ ok: false, error: "That's the current season. Pick next year." }, 400);
      const sst = store("signups");
      const oldKey = seasonKey(current);
      const oldSignups = (await readJSON(sst, oldKey)) || {};
      const archive = {
        archivedAt: new Date().toISOString(), season: current.season,
        games: current.games, signups: oldSignups, roster: current.roster,
        dates: current.dates, announcements: current.announcements,
      };
      await st.setJSON(KEYS.archivePrefix + current.season.year, archive);
      const next = JSON.parse(JSON.stringify(current));
      next.season = { label: String(body.label || year + " Season").slice(0, 40), year };
      next.games = [];
      if (body.clearDates) next.dates = [];
      if (body.clearAnnouncements) next.announcements = [];
      if (body.removeGraduated) next.roster.players = next.roster.players.filter((p) => !p.gradYear || p.gradYear > current.season.year);
      next.schedule.showNotFinal = true;
      const clean = sanitizeContent(next, DEFAULTS, TEAM);
      clean._seededAt = current._seededAt || "";
      clean._savedAt = new Date().toISOString();
      await st.setJSON(KEYS.content, clean);
      await sst.setJSON(seasonKey(clean), {});
      return reply({ ok: true, content: clean, archives: await listArchives() });
    }

    if (action === "archive") {
      const y = String(body.year || "").replace(/[^0-9]/g, "");
      const a = await readJSON(st, KEYS.archivePrefix + y);
      return a ? reply({ ok: true, archive: a }) : reply({ ok: false, error: "No archive for that season." }, 404);
    }

    if (action === "backup") {
      const content = await loadContent();
      const archives = {};
      for (const y of await listArchives()) archives[y] = await readJSON(st, KEYS.archivePrefix + y);
      const ist = store("images");
      const { blobs } = await ist.list();
      return reply({
        ok: true,
        backup: {
          kind: "booster-site-backup", version: 1, createdAt: new Date().toISOString(),
          content, private: await loadPrivate(),
          signups: (await readJSON(store("signups"), seasonKey(content))) || {},
          archives, images: blobs.map((b) => b.key),
        },
      });
    }

    if (action === "restore") {
      const b = body.backup;
      if (!b || b.kind !== "booster-site-backup" || !b.content) return reply({ ok: false, error: "That file isn't a site backup." }, 400);
      const current = await loadContent();
      const content = sanitizeContent(b.content, DEFAULTS, TEAM);
      content._seededAt = current._seededAt || "";
      content._savedAt = new Date().toISOString();
      await st.setJSON(KEYS.content, content);
      if (b.private) await st.setJSON(KEYS.private, sanitizePrivate(b.private));
      await store("signups").setJSON(seasonKey(content), cleanSignups(b.signups, content));
      if (b.archives && typeof b.archives === "object") {
        for (const [y, a] of Object.entries(b.archives)) {
          if (/^\d{4}$/.test(y) && a && typeof a === "object") {
            const safe = sanitizeContent(Object.assign({}, DEFAULTS, { games: a.games, roster: a.roster, dates: a.dates, announcements: a.announcements }), DEFAULTS, TEAM);
            await st.setJSON(KEYS.archivePrefix + y, {
              archivedAt: String(a.archivedAt || "").slice(0, 30), season: { label: String((a.season && a.season.label) || y).slice(0, 40), year: +y },
              games: safe.games, roster: safe.roster, dates: safe.dates, announcements: safe.announcements,
              signups: cleanSignups(a.signups, safe),
            });
          }
        }
      }
      return reply({ ok: true, content, private: await loadPrivate(), archives: await listArchives() });
    }

    return reply({ ok: false, error: "Unknown action." }, 400);
  } catch (err) {
    // Never echo request bodies (they contain the passcode header context).
    console.error("content function error:", err && err.message);
    return reply({ ok: false, error: "The site's storage isn't responding. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/content" };
