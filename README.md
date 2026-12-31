# Life Bot

One installable app for running your life. Each tool is a small app inside Life Bot, opened from the side menu. Everything works offline, and your data stays on your phone.

**Live app:** https://ashutosh-golwalkar.github.io/life-bot/ · **Roadmap:** [ROADMAP.md](ROADMAP.md)

## Apps
| App | What it does |
|---|---|
| **Pokédex** | All 1,025 Pokémon with basic details (types, height, weight, abilities, stats, evolutions). Scan a Pokémon card with the camera to add it: the name and number are read on the phone and matched in the free [TCGdex](https://tcgdex.dev) card database. Each Pokémon's page lists the cards you own of it, and **My cards** shows the whole collection |
| **Quest** | Daily tasks and exercise as a game. Add your own daily tasks (choose the days and how hard each is) and earn XP for ticking them off, with a bonus for a perfect day. Tasks left undone at midnight cost XP: easy 2×, medium 1.5×, hard 1× their XP (XP never drops below 0). Today also has one-off to-dos (+5 XP; unfinished ones roll over, never charged), a water glass (+10 XP at the goal), a 5-mood check-in with a one-line journal (+5 XP), per-task streaks with last-7-days dots, and All / To do / Done filters. These extras never change the day total, streak or penalty. A Health tab tracks sleep (drag a dial, goal 8 h), steps (manual, +10 XP at the goal), water, a weekly sleep/water chart, and quick workouts (activity + minutes, weekly goal); the first quick workout of a day counts as that day's Quest workout (same XP, no stage change). Exercise follows four tracks (home strength, walk/run, yoga and stretching, gym) from beginner upwards; rate each session and the track moves up a stage after about three that felt right. Levels with titles, a daily streak, and a 5-week heatmap |
| **Content** | Plan and track Instagram and YouTube posts on a month calendar. Each post has a format (Reel, Carousel, Video, Short…), moves through stages (Idea → Scripted → Shot → Edited → Scheduled → Posted) and gets its views, likes, comments and saves after posting. **Pipeline** shows every post by stage; **Insights** shows totals, best post, average views by format and posts per week |
| **Spare** | Fixed monthly costs (EMIs, loans, rent) with optional due dates, income as Salary entries, money in (paybacks, refunds), spare money, expenses by category, savings history, and a Team view of shared expenses |

## Install on Android
Open the live link in Chrome, then tap **Install app** on the home screen banner (or Chrome ⋮ → **Add to Home screen → Install**).

## Hosting
GitHub Pages, deployed by GitHub Actions (`.github/workflows/deploy.yml`) on every push to `main`.
Settings → Pages → Source: **GitHub Actions**. Needs the **FIREBASE_API_KEY** secret.

## Project layout
```
index.html          shell markup
core/app.js         routing, side menu, home, settings, backup/restore
core/store.js       storage (IndexedDB → localStorage → memory), namespaced per app
core/ui.js          shared helpers: dates, money, toast, bottom sheets
core/cloud.js       sign-in, teams, invites and shared items (Firebase)
core/pond.js        the animated koi pond (Home + Quest Today in the Pond look); pondInto() keeps it alive across re-renders
core/pond.css       the Pond look (default): dark, frosted glass; Classic = the original look (Settings → Look)
core/sound.js       optional Web Audio effects (tick, bloom, drop, coin, chime, level); apps call ctx.sound(name)
core/sync.js        online save: apps with `backup: ['data']` are also kept in the signed-in Google account (users/{uid}/{app}/{key})
core/firebase-config.js  Firebase web config (null = sharing off)
firestore.rules     security rules to paste into Firebase
vendor/             pinned Firebase build
core/styles.css     theme and shared components
apps/registry.js    list of apps + the app module contract
apps/spare/         Spare: index.js (logic + views), spare.css
apps/quest/         Quest: index.js (game, views), program.js (exercise stages), quest.css
apps/content/       Content: index.js (calendar, pipeline, insights), content.css
apps/pokedex/       Pokédex: index.js (views), scan.js (camera, OCR, TCGdex), dex.json (1,025 Pokémon from PokéAPI), pokedex.css
sw.js               offline cache
manifest.json       install info
icons/              app icons
```

## Adding a new app
1. Create `apps/<id>/index.js` exporting `{ id, name, desc, icon, tabs, init, render, summary }` (see the contract at the top of `apps/registry.js`).
2. Import it in `apps/registry.js`.
3. Add its files to `SHELL` in `sw.js` and bump `VERSION`.

The app gets its own storage (`ctx.store.get/set`), and shows up in the side menu, on the home screen and in the full backup automatically.

## Sharing (teams)
- Sign in with Google in **Settings → Sharing**, then create a team or join one with an invite link.
- Each expense, money-in entry and fixed expense can be **Only me** (stays on the phone) or **Shared with <team>**. The pre-selected choice is set in **Settings → Sharing → Default for new items**.
- Spare's **Team** tab shows the team's shared spending: totals, who spent, categories, shared fixed costs.
- Online save (core/sync.js): when signed in, each app's `backup` keys are saved to Firestore a moment after every change. A phone that has never synced (e.g. its storage was cleared) always takes the online copy, so an empty app can't overwrite saved data; its old local copy is kept under `<key>.beforeSync`. Big values are split across documents. The Pokédex keeps its own per-card sync.
- The team owner chooses which apps are shared (`team.scope`). New apps set `shareable: true` and use `ctx.cloud`.

### One-time Firebase setup (free Spark plan)
1. Create a Firebase project, enable **Authentication → Google**, and add `ashutosh-golwalkar.github.io` under **Authentication → Settings → Authorized domains**.
2. Create a **Firestore** database (production mode).
3. Register a **Web app**. Put its non-secret values in `core/firebase-config.js`, and its `apiKey` in the repository secret **FIREBASE_API_KEY** (Settings → Secrets and variables → Actions). The key is never committed: `.github/workflows/deploy.yml` writes it in at deploy time.
4. Paste `firestore.rules` into **Firestore → Rules** and **Publish**.

Firebase loads only for people who sign in (`vendor/firebase-13.3.0.js`, bundled from the npm package).

## Releasing an update
Commit to `main` (the deploy workflow publishes it) and bump `VERSION` in `sw.js`. The installed app picks up the update the next time it opens online.

## Pokédex: saved online
When you're signed in with Google (Settings → Sharing), your Pokédex cards are saved to your account in Firestore
at `users/{you}/pokedex/{card}`, private to you, and kept in sync on every phone you sign in on. Signed out, they stay on the phone only.
This needs the rule `match /users/{userId}/{appId}/{itemId}` from `firestore.rules`, so after updating, paste the file into
Firebase console → Firestore Database → Rules → Publish. Deleting Pokédex data in Settings also deletes the online copy.
A daily backup to Google Drive is set up with the Apps Script in `tools/pokedex-backup` (see its README).

## Pokédex: how scanning works
- **Scan** opens the back camera. Line the card up in the frame and tap the button (or upload a photo).
- The card's name and number are read on the phone with [Tesseract.js](https://tesseract.projectnaptha.com/) (about 5 MB, downloaded the first time and then kept for offline use). The name is matched to a Pokémon, ignoring the small "Evolves from …" text.
- The matching cards come from TCGdex (English cards, needs internet). The card with the same number and set size is marked **Best match**; tap your card, pick the finish (normal, holo, reverse holo) and how many copies.
- Not in the list, or offline? **Add it anyway** saves the card with your photo.
- **Find by name** skips the camera. Pokédex data comes from [PokéAPI](https://pokeapi.co); to rebuild `dex.json` when new Pokémon arrive, run `python3 tools/build-pokedex.py <pokeapi>/data/v2/csv apps/pokedex/dex.json`.

## Your data
- **Delete data** (Settings): delete one app’s data or everything. Every delete asks for a delete password, set on the phone and stored only as a salted hash outside the app data, so backups and erases don’t include it. It can’t be recovered; clearing the site’s data in the browser removes everything.

- Saved in the browser's IndexedDB for `ashutosh-golwalkar.github.io`, never uploaded.
- **Settings → Download backup** saves one file with every app's data. **Restore** brings it back on any phone, and old Spare backups work too.
- On first launch, data from the standalone Spare app on the same phone is brought over automatically.
- Uninstalling an app installed from this domain may offer to **clear site data**. Say no, because that would erase Life Bot's data too.

### Year
Goals for the year (cards with + / −, optional target and unit, optionally linked to a Quest daily task so each tick adds 1), word of the year (shown on Home), Year in dots (365 dots coloured by Quest mood or by tasks done; tap a dot for that day), Monthly reset (the month's numbers from Quest, Spare and Content plus three prompts), and a vision board (photos shrunk to ~900 px and words; press and hold to drag). Photos are stored under their own key (`vision`) so goal changes don't re-upload them. From 15 December the next year is shown by default.

Calendar (in Year): a month grid with your own plans (time, note, colour, repeat weekly/monthly/yearly) plus read-only items from other apps via `calItems(ym)`: Content posts (tap opens the post), Spare fixed-cost due dates, Quest dated to-dos and workouts (done, or planned from today on). Dots show plans, posts, dues and to-dos; workouts appear only in the day list.

Spare extras: a savings jar (money in = an expense in category `jar`, so it lowers left to spend; taking out = money in `jarout`; balance = ins − outs; optional goal and name), monthly budgets per category (`S.budgets`, same every month; bars on Month and Insights), and no-spend days (days up to today with no expenses, jar deposits don't count).

Profile: your name and choices (setup done, sounds on) live in a small `profile` store that syncs like an app's data (a pseudo-app passed only to sync). A first-run year setup (Home banner, or Settings → You) asks for name, word of the year, 3 goals (added to Year) and habits (added to Quest as easy daily tasks), then the look; every step can be skipped and nothing is added twice. Settings → Look also has accent colours (per device, `data-accent`) and Sounds (off by default). Perfect days rain confetti.
