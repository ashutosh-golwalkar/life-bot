# Life Bot

One installable app for running your life. Each tool is a small app inside Life Bot, opened from the side menu. Everything works offline, and your data stays on your phone.

**Live app:** https://ashutosh-golwalkar.github.io/life-bot/ · **Roadmap:** [ROADMAP.md](ROADMAP.md)

## Apps
| App | What it does |
|---|---|
| **Spare** | Fixed monthly costs (EMIs, loans, rent) with optional due dates, income, spare money, expenses by category, savings history |

## Install on Android
Open the live link in Chrome, then tap **Install app** on the home screen banner (or Chrome ⋮ → **Add to Home screen → Install**).

## Hosting
GitHub Pages: Settings → Pages → Source **Deploy from a branch** → **main**, **/ (root)** → Save.

## Project layout
```
index.html          shell markup
core/app.js         routing, side menu, home, settings, backup/restore
core/store.js       storage (IndexedDB → localStorage → memory), namespaced per app
core/ui.js          shared helpers: dates, money, toast, bottom sheets
core/styles.css     theme and shared components
apps/registry.js    list of apps + the app module contract
apps/spare/         Spare: index.js (logic + views), spare.css
sw.js               offline cache
manifest.json       install info
icons/              app icons
```

## Adding a new app
1. Create `apps/<id>/index.js` exporting `{ id, name, desc, icon, tabs, init, render, summary }` (see the contract at the top of `apps/registry.js`).
2. Import it in `apps/registry.js`.
3. Add its files to `SHELL` in `sw.js` and bump `VERSION`.

The app gets its own storage (`ctx.store.get/set`), and shows up in the side menu, on the home screen and in the full backup automatically.

## Releasing an update
Commit to `main` and bump `VERSION` in `sw.js`. The installed app picks up the update the next time it opens online.

## Your data
- Saved in the browser's IndexedDB for `ashutosh-golwalkar.github.io`, never uploaded.
- **Settings → Download backup** saves one file with every app's data. **Restore** brings it back on any phone, and old Spare backups work too.
- On first launch, data from the standalone Spare app on the same phone is brought over automatically.
- Uninstalling an app installed from this domain may offer to **clear site data**. Say no, because that would erase Life Bot's data too.
