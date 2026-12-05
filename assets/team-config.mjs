/* ============================================================================
   TEAM CONFIGURATION
   ----------------------------------------------------------------------------
   Everything that makes this site "Norwin Girls Lacrosse" lives in this file.
   To reuse the site for another team, a developer copies the project, edits
   TEAM below, replaces DEFAULTS, swaps the placeholder badge, and deploys
   to a new Netlify site. Nothing else in the code names the team.

   IMPORTANT: DEFAULTS are used exactly once, to seed an empty database the
   first time the site runs. After that the database is the only source of
   truth. Changing DEFAULTS later does NOT change the live site; it only
   changes what "Reset this section to defaults" in the admin panel restores.
   Organizers edit the live site from /admin.html, never this file.
   ========================================================================== */

export const TEAM = {
  // Netlify Blobs store names. Keep them unique per site.
  stores: {
    content: "lax-content",   // site content, private settings, archives
    signups: "lax-signups",   // meal sign-ups, one key per season
    images: "lax-images",     // uploaded photos, logos, flyers
  },

  // How player names are stored and shown. "firstInitial" turns
  // "Emma Smith" into "Emma S." BEFORE it is saved, so full last names never
  // reach the database or the public page. Use "full" to keep full names.
  // Changing this is a developer decision (it's a privacy choice for minors).
  rosterNameFormat: "firstInitial",

  // Positions allowed on the roster (the position column is optional).
  positions: ["Attack", "Midfield", "Defense", "Goalie"],

  // Brand colours (Norwin navy and gold). Used for CSS and the badge.
  colors: { navy: "#002855", navy2: "#0A3A70", gold: "#EAAA00" },

  // Used in the calendar feed and page titles.
  calendarName: "Norwin Girls Lacrosse",
  calendarPrefix: "LAX",      // event titles look like "LAX vs Penn-Trafford"
  timeZone: "America/New_York",
  gameLengthHours: 2,

  // Default date-to-year guess for spreadsheet rows written as "3/14".
  // Spring sport: a season labelled 2027 plays in 2027.
  springSport: true,
};

/* A short id for list items. Seed items use fixed ids so "reset to
   defaults" is stable. */
const d = (id, o) => Object.assign({ id }, o);

export const DEFAULTS = {
  _schema: 1,

  season: { label: "2027 Season", year: 2027 },

  site: {
    brandTop: "Norwin Knights",
    brandBottom: "Girls Lacrosse",
    orgName: "Norwin Girls Lacrosse Boosters",
    teamName: "Norwin Girls Lacrosse",
    email: "NorwinGirlsLAXBoosters@gmail.com",
    logo: "",                 // uploaded team logo; empty = placeholder badge
    teamPhoto: "",
    teamPhotoAlt: "",
    teamPhotoCaption: "",
    footerNote: "Run by volunteers from the Norwin Girls Lacrosse Boosters.",
    taxId: "",
    mailingAddress: "",
  },

  banner: {
    show: true,
    label: "Heads up",
    text: "",
  },

  // Pages, in nav order. "home" can't be hidden.
  pages: [
    d("home", { label: "Home", show: true,
      eyebrow: "Norwin High School · {season}",
      title: "Go Knights.",
      lede: "Everything for Norwin Girls Lacrosse families in one place: dates to circle, the game schedule, team meal sign-ups, and booster news." }),
    d("schedule", { label: "Schedule", show: true,
      eyebrow: "{season}", title: "Schedule",
      lede: "Every game with times, locations and directions. Subscribe once and your phone's calendar stays up to date." }),
    d("roster", { label: "Roster", show: true,
      eyebrow: "{season}", title: "Roster", lede: "" }),
    d("meals", { label: "Team Meals", show: true,
      eyebrow: "{season}", title: "Team meals",
      lede: "Families take turns providing a team meal. Pick an open game, enter your family name and what you plan to bring." }),
    d("sponsors", { label: "Sponsors", show: true,
      eyebrow: "Support the team", title: "Sponsors & fundraising",
      lede: "Booster fundraising covers what the school budget doesn't. Thank you to every family and business that helps." }),
    d("info", { label: "Team Info", show: true,
      eyebrow: "{season}", title: "Team info",
      lede: "How we communicate, who to contact, and useful links." }),
  ],

  // Sections on each page, in display order. Organizers can retitle,
  // reorder and hide them. The section types are fixed in code.
  sections: {
    home: [
      d("quick", { title: "", show: true }),
      d("photo", { title: "Team photo", show: true }),
      d("stats", { title: "At a glance", show: true }),
      d("next", { title: "Next up", show: true }),
      d("dates", { title: "Dates to circle", show: true }),
      d("announcements", { title: "From the boosters", show: true }),
      d("videos", { title: "Season videos", show: true }),
    ],
    schedule: [
      d("games", { title: "Games", show: true }),
      d("events", { title: "Practices & team events", show: true }),
      d("calendar", { title: "Add the schedule to your calendar", show: true }),
    ],
    roster: [ d("players", { title: "Players", show: true }) ],
    meals: [
      d("how", { title: "How it works", show: true }),
      d("signup", { title: "Open games", show: true }),
    ],
    sponsors: [
      d("sponsorText", { title: "Fundraising & budget", show: true }),
      d("tiers", { title: "Sponsorship levels", show: true }),
      d("sponsorList", { title: "Thank you to our sponsors", show: true }),
    ],
    info: [
      d("blocks", { title: "Good to know", show: true }),
      d("contacts", { title: "Booster board", show: true }),
      d("links", { title: "Quick links", show: true }),
    ],
  },

  // Small pieces of wording that appear in fixed places.
  text: {
    heroCardTitle: "Coming up",
    heroCardEmpty: "Dates will be posted here soon.",
    heroButton: "Subscribe to the calendar",
    quickSchedule: "Games, times and directions",
    quickRoster: "Meet the team",
    quickMeals: "Sign up to bring a team meal",
    quickSponsors: "Support the team",
    quickInfo: "Contacts and how we communicate",
    eventsEmpty: "No practices or team events are posted right now.",
    statGames: "Games this season",
    statMeals: "Meals still needed",
    statHome: "Home games",
    nextEmpty: "The game schedule will be posted here once it's set.",
    datesEmpty: "No upcoming dates right now. Check back soon.",
    announcementsEmpty: "No announcements yet.",
    scheduleEmpty: "Schedule coming soon. Games will appear here as soon as the coaches confirm them.",
    scheduleNotFinal: "This schedule isn't final yet. Dates, times and locations may still change.",
    rosterEmpty: "The roster will be posted before the season.",
    rosterNote: "Class of = graduation year.",
    mealsEmpty: "There are no games that need a meal right now. Check back once the schedule is posted.",
    mealsHow: "Choose an open game below and tap Sign up. Enter your family name and what you plan to bring. To change or cancel a sign-up, email the boosters.\n\nPlease don't post allergy or medical information here. The coaches have what they need.",
    sponsorsEmpty: "Sponsor recognition will be posted here.",
    pageHidden: "This page isn't available right now.",
  },

  schedule: {
    showNotFinal: true,
  },

  meals: {
    // Which new games need a meal by default: "away", "all" or "none".
    defaultNeeded: "away",
  },

  games: [],

  roster: {
    showPosition: false,
    players: [],
  },

  dates: [
    d("dt-lift1", { date: "2026-12-08", endDate: "", dateText: "", time: "3:00 – 4:30 PM",
      title: "Winter lifting", place: "Norwin High School", detail: "", image: "", link: "", inFeed: true }),
    d("dt-prac1", { date: "2026-12-10", endDate: "", dateText: "", time: "6:00 – 8:00 PM",
      title: "Winter practice", place: "Hahntown", detail: "", image: "", link: "", inFeed: true }),
    d("dt-lift2", { date: "2026-12-15", endDate: "", dateText: "", time: "3:00 – 4:30 PM",
      title: "Winter lifting", place: "Norwin High School", detail: "", image: "", link: "", inFeed: true }),
    d("dt-prac2", { date: "2026-12-17", endDate: "", dateText: "", time: "6:00 – 8:00 PM",
      title: "Winter practice", place: "Hahntown",
      detail: "Coach will give the girls the January and February schedule once it's finalized.",
      image: "", link: "", inFeed: true }),
    d("dt-tuneup", { date: "2027-01-04", endDate: "2027-02-22", dateText: "", time: "",
      title: "Tune-Up League", place: "Dunlap Family Athletic and Recreation Center at Saint Vincent",
      detail: "One team participating. Team details and schedule will be shared once confirmed.",
      image: "", link: "", inFeed: false }),
    d("dt-frenzy", { date: "2027-01-23", endDate: "", dateText: "", time: "9:30 AM – 3:30 PM",
      title: "Frozen Frenzy", place: "",
      detail: "Two teams participating. More details to come.", image: "", link: "", inFeed: true }),
    d("dt-meeting", { date: "", endDate: "", dateText: "Late January", time: "",
      title: "Parent/Booster meeting", place: "",
      detail: "Exact date to be announced. Fundraising plans will be discussed.", image: "", link: "", inFeed: false }),
    d("dt-dine", { date: "2027-02-11", endDate: "", dateText: "", time: "4:00 – 9:00 PM",
      title: "Dine to Donate at Wye Brewery", place: "Wye Brewery",
      detail: "A percentage of sales supports the team. 50/50 raffle and raffle baskets. The boosters are collecting donations for raffle baskets.",
      image: "/assets/seed/wye-dine-to-donate.jpg", link: "", inFeed: true }),
    d("dt-midnight", { date: "2027-02-13", endDate: "", dateText: "", time: "",
      title: "Midnight Madness", place: "", detail: "Varsity only. More details to come.",
      image: "", link: "", inFeed: true }),
    d("dt-picture", { date: "2027-03-12", endDate: "", dateText: "", time: "After school",
      title: "Picture Day", place: "Norwin High School gym", detail: "", image: "", link: "", inFeed: true }),
    d("dt-banquet", { date: "2027-05-16", endDate: "", dateText: "", time: "12:00 PM",
      title: "Team Banquet", place: "Core Event Center", detail: "", image: "", link: "", inFeed: true }),
  ],

  announcements: [
    d("an-welcome", { date: "2026-12-05", title: "Welcome to the new team website",
      body: "This site will be updated throughout the season with important dates, events and announcements. Parent communication is primarily through GroupMe. Ask a coach or booster board member to add you to the Norwin Girls Lacrosse GroupMe.",
      image: "", link: "", linkLabel: "" }),
  ],

  videos: [],

  contacts: [
    d("ct-demarines", { name: "Kim & Matt DeMarines", role: "Booster board", email: "" }),
    d("ct-morrow", { name: "John & Karen Morrow", role: "Booster board", email: "" }),
    d("ct-laskowski", { name: "Kevin & Bethany Laskowski", role: "Booster board", email: "" }),
    d("ct-george", { name: "Jared & Kelly George", role: "Booster board", email: "" }),
  ],

  infoBlocks: [
    d("ib-comm", { title: "Team communication",
      body: "The team website is updated throughout the season with important dates, events and announcements.\n\nParent communication is primarily through GroupMe. Ask a coach or booster board member to add you to the Norwin Girls Lacrosse GroupMe." }),
    d("ib-email", { title: "Questions?",
      body: "Email the boosters at NorwinGirlsLAXBoosters@gmail.com." }),
  ],

  links: [
    d("ln-fb", { label: "Norwin Girls Lacrosse on Facebook",
      url: "https://www.facebook.com/groups/423474046148493/", desc: "Booster Facebook group" }),
  ],

  sponsors: {
    text: "More information to come! In addition to the Dine to Donate at Wye Brewery, the boosters will be seeking donations and exploring more fundraising opportunities. Plans will be discussed at the parent booster meeting in January.",
    formUrl: "",
    deadline: "",
    tiers: [],
    list: [],
  },
};

/* Organizer-only settings. Stored separately and NEVER sent to the public
   site. Only the admin panel (with the passcode) can read them. */
export const PRIVATE_DEFAULTS = {
  teamInfoSheetUrl: "",
  groupMeNote: "",
};
