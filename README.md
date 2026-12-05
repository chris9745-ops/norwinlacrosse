# Norwin Girls Lacrosse Boosters website

Schedule, roster, team meal sign-ups, dates to circle, sponsors and team info. Organizers run all of it themselves from **`/admin.html`**.

- **Setting it up:** SETUP-GUIDE.md
- **Changing anything on the site:** WHAT-TO-EDIT.md
- **Ownership, passcode, and when you need a developer:** HANDOFF.md

## How it's built

Plain HTML, CSS and JavaScript (no framework, no build step), deployed from GitHub to Netlify.

| Piece | What it does |
|---|---|
| `index.html`, `schedule.html`, `roster.html`, `meals.html`, `sponsors.html`, `info.html` | Empty page shells. All visible content comes from the database. |
| `admin.html` + `assets/admin.js` | The organizer admin panel |
| `assets/app.js` | Draws the public pages from saved content |
| `assets/core.mjs` | Shared rules used by the pages, admin, server and tests: content schema and sanitizing, URL checks, spreadsheet import, calendar builder |
| `assets/team-config.mjs` | **All team-specific settings** and the starting content (used once, to seed the database) |
| `netlify/functions/content.mjs` | `/api/content`: load/save content, new season, backup/restore |
| `netlify/functions/signups.mjs` | `/api/signups`: meal sign-ups, keyed by season |
| `netlify/functions/images.mjs` | `/api/images`: uploaded photos, logos and flyers |
| `netlify/functions/calendar.mjs` | `/api/calendar.ics`: live calendar feed |
| `tests/` | `npm test` (33 tests) and a local preview server |

### Data

Netlify Blobs stores:

- `lax-content`: `content` (public), `private` (organizer-only), `archive-YYYY`
- `lax-signups`: `season-YYYY`
- `lax-images`: one entry per image

The database is seeded from `DEFAULTS` the first time `/api/content` is read. After that, the database is the only source of truth.

### Security and privacy

- One organizer passcode (`ADMIN_KEY` env var), sent in a header and checked in constant time. It is never logged or returned.
- Every save goes through a strict schema. Unknown fields are dropped, `<`/`>` are stripped, links must be `http(s)`, images must be uploaded ids or site assets, and player names are reduced to first name + last initial before storage.
- The roster stores only number, name, grad year, position and captain. Sign-ups store only family name and what they're bringing.
- Fields that look like phone, allergy, medical or parent data are discarded wherever they appear.
- Pages render saved text with `textContent` only (no `innerHTML`). A strict Content-Security-Policy is set in `netlify.toml`.
- Uploaded images are checked by their actual bytes (JPEG/PNG/WebP only, no SVG) and served with `nosniff` and a sandbox CSP.
