# What to edit, and where

**Everything is changed in the admin panel:** go to `https://YOUR-SITE/admin.html` and enter the organizer passcode. Nobody needs GitHub or any files for normal season updates.

How saving works:

- Your edits stay in your browser until you press **Save changes** (top right). A gold **● Unsaved changes** tag shows when something hasn't been saved yet.
- Saving publishes right away. Refresh the public page to see it.
- If your tab closes before you save, you'll be offered your **unsaved draft** next time you sign in on that browser.
- **Discard** throws away everything since the last save.
- If two organizers edit at the same time, the second one to save gets a warning instead of silently overwriting the first.

| I want to… | Do this in the admin panel |
|---|---|
| **Change the banner at the top of the home page** | Site details & banner → Home-page banner. Untick "Show" or empty the text to hide it. |
| **Add, change, remove or reorder "Dates to circle"** | Dates to circle. Use ↑ ↓ to reorder, **Delete** to remove, and **Add a date** to add one. Past dates disappear from the home page on their own. Use "Date text" for things like "Late January". |
| **Put a flyer on an event** | Dates to circle → the event → Flyer image → Upload. Phone photos are fine. They're shrunk automatically. |
| **Add a game** | Schedule → Add a game. Time, location and address can be "TBD" for now. |
| **Load the whole schedule at once** | Schedule → Import from spreadsheet. Paste rows copied from Excel or Google Sheets (with the header row), or choose a CSV file. Check the preview, then **Add to list** (or **Replace all**). There's a **Download template** button. |
| **Cancel a game** | Schedule → the game → Status → **Cancelled**. It stays on the site crossed out, and families' calendars show it as cancelled. Don't delete it. |
| **Reschedule a game** | Change its date. The site shows "Moved from (old date)" and calendars update. Meal sign-ups stay with the game. |
| **Postponed, new date unknown** | Status → **Postponed (date TBD)**. |
| **Add the bus / arrival time** | Schedule → the game → Schedule note. It appears on the schedule and in the calendar. |
| **Turn off "This schedule isn't final"** | Schedule → untick the banner box (you can also change its wording). |
| **Add players** | Roster → Add a player, or Import from spreadsheet. Only number, name and graduation year are kept (plus optional position and captain). Names are saved as first name + last initial. |
| **Show positions on the roster** | Roster → tick "Show the Position column". |
| **Mark a captain** | Roster → the player → Captain. |
| **Turn team meals on or off** | Pages, sections & wording → Team Meals → untick **Published**. |
| **Say a game doesn't need a meal** | Team meals (or Schedule) → the game → "No team meal for this game". |
| **Add a note to a meal (e.g. "after the game, at the bus")** | Team meals → the game → Meal / organizer note. It also shows in the calendar. |
| **Fix or remove someone's meal sign-up** | Team meals → Edit or Remove. This happens immediately. No need to press Save. |
| **Choose which new games need meals by default** | Team meals → "New games need a team meal…" (away only / all / none). |
| **Post an announcement** | Announcements & videos → Add an announcement. The newest date shows first. |
| **Add a video** | Announcements & videos → Season videos → paste a YouTube, Vimeo or Google Drive link. **For Google Drive, set sharing to "Anyone with the link → Viewer".** Never Editor. |
| **Change board members / contacts** | Contacts, info & links → Contacts. Email is optional. Phone numbers aren't supported on purpose. |
| **Change the "Team communication" or other info cards** | Contacts, info & links → Info cards. |
| **Add a link (Facebook, spirit wear, etc.)** | Contacts, info & links → Quick links. These show on Team Info and in the footer. |
| **Add sponsors and their logos** | Sponsors → Add a sponsor → upload the logo. |
| **Add sponsorship levels or the sponsor form** | Sponsors. |
| **Upload the team photo** | Site details & banner → Logo & team photo. |
| **Upload the team logo** | Site details & banner → Team logo. (Don't use the district's Knight shield. It's trademarked. A placeholder badge shows until a logo is uploaded.) |
| **Change the season label, team names, booster email, footer** | Site details & banner. |
| **Rename a menu item, reorder the menu, or hide a page** | Pages, sections & wording. Untick **Published** to hide a page. Hidden pages aren't secret, so never put private information on one. |
| **Rename, reorder or hide a section** (e.g. hide Videos or rename "Dates to circle") | Pages, sections & wording → the page → its sections. |
| **Change empty-page messages, stat-tile labels and other small wording** | Pages, sections & wording → Other wording. |
| **Put something back the way it started** | Any section → **Reset to defaults** (top right), then Save. Each section shows whether it's "same as starting defaults" or "customized". |
| **See or delete uploaded images** | Images. |
| **Preview the design with fake games and players** | Season, backup & private → Load sample data. Sample items say **Sample**, can't be signed up for, and never go in the calendar. **Clear all sample data** removes them in one click. |
| **Download a backup** | Season, backup & private → Download full backup. Do this every few weeks during the season. |
| **Restore a backup** | Season, backup & private → Restore from a backup. |
| **Start next season** | Season, backup & private → Start new season. It downloads a backup, archives the schedule and meal sign-ups, clears them, and can remove graduating players. |
| **Link the team info sheet (allergies, emergency contacts)** | Season, backup & private → Organizer-only information. This stores **only a link** to a Google Sheet shared as **Restricted** to named people. The link never appears on the public site. |
| **Keep the GroupMe invite link handy without posting it** | Season, backup & private → Private notes. |
| **Change the organizer passcode** | Ask your site developer (see HANDOFF.md). |

## Never put these on the site

These are minors. The site is built so these can't be saved, but please don't try:

- Food allergies or medical information
- Parent names with phone numbers or emails, home addresses
- Player phone numbers, emails, birthdays
- Private group invite links (GroupMe) on public pages

Keep those in a Google Sheet shared as **Restricted** (Share → General access → Restricted) to specific coaches and board members only. Never use "Anyone with the link" for it.

## When sharing Google Drive files

Videos, flyers or forms linked from the site should be shared as **Viewer** only. Never use "Anyone with the link can edit".
