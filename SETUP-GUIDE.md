# Setup guide

This guide puts the Norwin Girls Lacrosse Boosters website online. It's written for someone who has never done this before. Plan on about 30 minutes. Everything here is free.

You'll set up three things:

1. **GitHub** holds the website's files.
2. **Netlify** runs the website. It also stores everything organizers type into the admin panel (its built-in database is called Netlify Blobs).
3. **The organizer passcode** (`ADMIN_KEY`) lets organizers sign in at `/admin.html`.

> **Important:** The site must be deployed **from GitHub**, not by dragging the folder onto Netlify. Drag-and-drop skips the "functions" that power the database, sign-ups, images and calendar.

---

## Step 1: Create a GitHub account and repository

1. Go to <https://github.com> and sign up. Use the booster email (`NorwinGirlsLAXBoosters@gmail.com`) so the account belongs to the boosters, not to one person.
2. Click the **+** in the top-right corner, then **New repository**.
3. Name it `norwin-girls-lacrosse`. Choose **Private** (recommended) or Public. Either works with Netlify.
4. Leave everything else as it is and click **Create repository**.

## Step 2: Upload the site files

1. Unzip `norwin-lacrosse-site.zip` on your computer. You'll get a folder called `norwin-lacrosse-site`.
2. On the new repository's page, click **uploading an existing file**. If you don't see it, use **Add file → Upload files**.
3. Open the `norwin-lacrosse-site` folder. Select **everything inside it** (all files and folders) and drag it into the browser window.
   - Upload the *contents* of the folder, not the folder itself. `index.html` and `netlify.toml` must be at the top level of the repository.
   - The `assets`, `netlify` and `tests` folders must come along. Drag-and-drop in Chrome or Edge keeps folders intact.
4. Click **Commit changes**.

Check: on the repository's front page you should see `index.html`, `netlify.toml`, `package.json` and the `assets`, `netlify` and `tests` folders.

## Step 3: Connect Netlify to GitHub

1. Go to <https://app.netlify.com> and choose **Sign up with GitHub**, using the same GitHub account.
2. Click **Add new site → Import an existing project → GitHub**.
3. Approve Netlify's access. When asked which repositories, you can choose **Only select repositories** and pick `norwin-girls-lacrosse`.
4. Pick the repository. Netlify reads the settings from `netlify.toml`, so leave the build settings as they are:
   - Build command: `npm install`
   - Publish directory: `.`
5. Click **Deploy**. After a minute or two you'll get an address like `https://something-random-123.netlify.app`.
6. Optional: **Site configuration → Change site name** gives you a nicer free address, such as `norwin-girls-lacrosse.netlify.app`.

From now on, every change to the GitHub repository redeploys the site automatically. Organizers never need this step. Their changes in the admin panel go straight to the database.

## Step 4: Set the organizer passcode (ADMIN_KEY)

1. In Netlify, open the site, then **Site configuration → Environment variables → Add a variable**.
2. Key: `ADMIN_KEY`
3. Value: a long passcode, at least 12 characters, for example three random words plus a number (`maple-lantern-river-48`). Don't reuse a password from anywhere else.
4. Save it, then go to **Deploys → Trigger deploy → Deploy site** so the site picks it up.
5. Share the passcode with organizers in person or by text message. Don't post it in GroupMe, email it to a big list, or paste it into an AI chat.

## Step 5: First visit (this seeds the database)

1. Open the site's address. The first visit copies the starting content (dates to circle, board members, the Dine to Donate flyer and so on) into the database. **From then on, only the database matters.**
2. Go to `https://YOUR-SITE/admin.html`, enter the passcode, and work through the **Getting started** checklist.

If the home page shows a pink "Preview mode" box, the database isn't reachable. Make sure you deployed from GitHub (Step 3), not by drag-and-drop.

## Step 6: Custom domain (when you buy one)

1. Buy the domain, for example `norwingirlslax.org`. You can buy it straight from Netlify (**Domain management → Add a domain → Register**), which is the easiest option because Netlify then handles everything. You can also use Namecheap, Google/Squarespace Domains, GoDaddy, or another registrar.
2. In Netlify: **Domain management → Add a domain** and type the domain.
3. If you bought it somewhere else, Netlify shows you DNS settings. The simplest option is **Use Netlify DNS**: Netlify gives you 4 "name servers", and you paste them into your registrar's "custom nameservers" setting.
4. Wait up to a day for DNS to update. Netlify then adds the free HTTPS certificate on its own.
5. Nothing in the code needs to change. The calendar feed and links use whatever address the site is visited on.

Once the domain works, families who subscribed using the netlify.app address keep working. New subscribers will get the new address.

---

## Checklist after setup

- [ ] Home page loads with no "Preview mode" box
- [ ] `/admin.html` accepts the passcode
- [ ] Save something small in the admin panel (the banner, say) and see it on the home page
- [ ] `/api/calendar.ics` opens or downloads a calendar file
- [ ] On an iPhone, Schedule → **Subscribe** offers "Subscribe to calendar" (not a one-time import)

## For developers: local preview and tests

```
npm install
npm test                                               # 33 automated tests
ADMIN_KEY=some-test-passcode node tests/dev-server.mjs # http://localhost:8888
```

The preview server runs the real functions against an in-memory database, which resets each time the server restarts.
