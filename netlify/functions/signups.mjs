/* ============================================================================
   /api/signups : team meal sign-ups for the current season

   Only a family name and what they're bringing are stored. No phone numbers,
   emails or allergy information are accepted.

   GET                                   { signups }
   POST { action: "claim", gameId, family, bringing }          anyone
   POST { action: "edit",  gameId, family, bringing }          organizer
   POST { action: "release", gameId }                          organizer
   ========================================================================== */
import { store, reply, isAdmin, readJSON, loadContent, seasonKey, readBody, sleep } from "./lib/common.mjs";
import { sanitizeSignup } from "../../assets/core.mjs";

export default async (req) => {
  try {
    const content = await loadContent();
    const st = store("signups");
    const key = seasonKey(content);

    if (req.method === "GET") {
      return reply({ ok: true, season: content.season, signups: (await readJSON(st, key)) || {} });
    }
    if (req.method !== "POST") return reply({ ok: false, error: "Method not allowed." }, 405);

    let body;
    try { body = await readBody(req, 5000); } catch { return reply({ ok: false, error: "Couldn't read that request." }, 400); }
    const action = String(body.action || "");
    const gameId = String(body.gameId || "");
    const game = (content.games || []).find((g) => g.id === gameId);
    if (!game) return reply({ ok: false, error: "That game isn't on the schedule any more. Refresh the page." }, 404);

    const all = (await readJSON(st, key)) || {};
    const admin = isAdmin(req);

    if (action === "claim") {
      if (game.sample) return reply({ ok: false, error: "That's a sample game used to preview the site. It can't be signed up for." }, 400);
      if (game.noMeal || game.status !== "scheduled") return reply({ ok: false, error: "That game doesn't need a meal." }, 400);
      const rec = sanitizeSignup(body);
      if (!rec.family) return reply({ ok: false, error: "Please enter your family name." }, 400);
      if (all[gameId] && all[gameId].family) {
        return reply({ ok: false, taken: true, signups: all,
          error: "Someone signed up for this game a moment ago (" + all[gameId].family + "). Please pick another game." }, 409);
      }
      all[gameId] = rec;
    } else if (action === "edit" || action === "release") {
      if (!admin) { await sleep(600); return reply({ ok: false, error: "Organizer passcode required." }, 401); }
      if (action === "release") delete all[gameId];
      else {
        const rec = sanitizeSignup(body);
        if (rec.family) all[gameId] = rec; else delete all[gameId];
      }
    } else {
      return reply({ ok: false, error: "Unknown action." }, 400);
    }

    await st.setJSON(key, all);
    return reply({ ok: true, signups: all });
  } catch (err) {
    console.error("signups function error:", err && err.message);
    return reply({ ok: false, error: "Sign-ups aren't responding. Please try again in a minute." }, 503);
  }
};

export const config = { path: "/api/signups" };
