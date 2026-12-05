/* ============================================================================
   /api/calendar.ics : the live calendar feed

   Parents subscribe once (webcal:// on iPhone/Mac, "add by URL" in Google
   Calendar or Outlook) and their calendar follows every change: new games,
   time changes, cancellations, meal sign-ups and notes. Works with zero games.
   Sample data is never included.
   ========================================================================== */
import { TEAM, store, readJSON, loadContent, seasonKey } from "./lib/common.mjs";
import { buildICS } from "../../assets/core.mjs";

export default async (req) => {
  let content = { games: [], dates: [] }, signups = {};
  try {
    content = await loadContent();
    signups = (await readJSON(store("signups"), seasonKey(content))) || {};
  } catch (err) {
    console.error("calendar function error:", err && err.message);
  }
  const origin = new URL(req.url).origin;
  const ics = buildICS(content, signups, TEAM, origin);
  return new Response(req.method === "HEAD" ? null : ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="team-calendar.ics"',
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
};

export const config = { path: "/api/calendar.ics" };
