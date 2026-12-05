# Handoff: ownership, passcode and when you need a developer

This site is meant to be owned by the **Norwin Girls Lacrosse Boosters**, not by any one parent. Use a shared booster account (for example `NorwinGirlsLAXBoosters@gmail.com`) for GitHub, Netlify and the domain wherever you can. Then handing off is mostly about who knows that account's password.

## The only things that need a developer

Organizers can change all content, wording, pages, sections, images, the schedule, the roster, meals, sponsors and seasons from `/admin.html`. You only need someone technical for:

1. **A new kind of page or section** (for example, a photo gallery or a store) or changing how an existing one looks or works.
2. **A new integration** (online payments, a school athletics feed, email notifications).
3. **The domain and DNS** (buying, moving or renewing the domain, or fixing DNS).
4. **Rotating the admin passcode** (`ADMIN_KEY` in Netlify). It's a five-minute job, described below, that needs Netlify access.
5. **Transferring the GitHub / Netlify accounts** if they aren't on a shared booster login.
6. **Branding in code**: brand colors and the roster name format (first name + last initial) are set in `assets/team-config.mjs` on purpose, because the name format is a privacy decision for minors.
7. **Reusing the site for another team** (see the end of this file).

Everything else is "admin panel". See WHAT-TO-EDIT.md.

## Rotating the organizer passcode

Do this when board members change, at the start of each season, or if the passcode may have leaked.

1. Sign in to <https://app.netlify.com> and open the site.
2. **Site configuration → Environment variables → ADMIN_KEY → Edit**. Enter a new long passcode (12+ characters) and save.
3. **Deploys → Trigger deploy → Deploy site.** The new passcode works once the deploy finishes (about a minute), and the old one stops working.
4. Tell current organizers the new passcode in person or by private text. Anyone signed in on the old passcode is asked to sign in again the next time they save.

Never paste the passcode into a chat, an email to a large list, GroupMe, or an AI assistant.

## Transferring ownership

### GitHub (the code)

- **Simplest:** if the repository is on a shared booster GitHub account, just hand over that account's login (and its two-factor recovery codes).
- **Transfer to someone else's account:** Repository → **Settings → General → Danger Zone → Transfer ownership**. Enter the new owner's GitHub username. They accept the email invite.
- After a transfer, in Netlify go to **Site configuration → Build & deploy → Repository → Manage repository** and relink it if Netlify says it lost access.

### Netlify (the hosting and the database)

- **Simplest:** use a Netlify team owned by the booster account.
- **Add a new owner:** Netlify → **Team settings → Members → Invite**. Make the new officer an **Owner**. Once they accept, the old owner can remove themselves.
- **Move the site to another team:** Site → **Site configuration → General → Transfer site**.
- The database (all organizer content, sign-ups and images) belongs to the site and moves with it. Download a full backup from the admin panel before any transfer, just in case.

### The domain

- **If bought through Netlify:** it moves with the Netlify team. Check that the renewal payment method belongs to the boosters (**Team settings → Billing**).
- **If bought elsewhere (Namecheap, GoDaddy, etc.):** either hand over that registrar account, or use the registrar's "push"/"change account" feature to move it to the new officer's account. Make sure auto-renew is on and the renewal email goes to a booster address. **A lapsed domain is the most common way volunteer sites break.**

## Season-to-season checklist for the booster officer

- [ ] Download a full backup (admin → Season, backup & private)
- [ ] Start new season (it archives last year automatically)
- [ ] Rotate the passcode and share it with this year's organizers
- [ ] Check the domain renewal date
- [ ] Make sure the team info Google Sheet is still **Restricted** and its share list is current

## Reusing this site for another team

Team-specific settings live in **`assets/team-config.mjs`**: store names, colors, name format, calendar name, and the starting content (`DEFAULTS`). To make a site for another team: copy the repository, edit that file, replace `assets/placeholder-badge.svg` and `assets/favicon.svg`, and deploy it as a **new** Netlify site with its own `ADMIN_KEY`. Nothing else in the code names the team.
