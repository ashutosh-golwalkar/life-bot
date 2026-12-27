# Life Bot roadmap

What's live, what's next, and what's parked for later. Update this file whenever a feature ships or a new idea comes up.

## Live
| Version | What shipped |
|---|---|
| 1.0 | **Spare** as a standalone app: fixed monthly costs, income and spare money, expenses by category, category spend and savings history, local storage, backup/restore, installable web app |
| 2.0 | **Life Bot shell**: side menu, home screen with app cards, settings, one backup for all apps, IndexedDB storage, app plug-in structure. Spare moved in as the first app, with automatic import from the old Spare app |
| 2.1 | Spare: optional **monthly due date** on fixed expenses, "Next due" banner, items ordered by due date, next payment shown on the Home card |
| 2.2 | **Sharing**: Google sign-in, teams with invite links, apps shared per team (scope list), Spare items marked Only me / Shared, Spare **Team** view. Firebase (free plan) |
| 2.3 | **Money in** (paybacks, refunds, cashback…) that adds back to what's left; **default sharing** choice for new items in Settings |
| 2.4 | Income is added as **Money in → Salary** (no income box on the Month screen); earlier income figures converted to Salary entries |
| 2.5 | Month screen shows each team member's **left to spend**; each person opts in to share only that one number |
| 2.13 | **Quest**: gamified daily tasks and a progressive exercise plan (XP, levels, streaks) |
| 2.11 | **Content**: post planner with month calendar, stages, formats, pipeline and insights |
| 2.10 | Pokédex Misc: Trainer and Energy cards (scan by number, search by name, set checklists, manual add) |
| 2.8 | Pokédex collection saved online in your Google account and synced across phones |
| 2.7 | Settings: delete each app’s data separately; a delete password is asked for before any delete |
| 2.6 | **Pokédex**: all 1,025 Pokémon with details, scan Pokémon cards with the camera (on-phone text reading + TCGdex card database), cards listed under each Pokémon, My cards view |

## Up next (web app)
- [ ] **Pick the next apps** to add after Spare. Candidates:
  - Bills & EMI reminders: due dates, mark as paid, linked to Spare's fixed costs
  - Habits: daily check-ins and streaks
  - To-dos
  - Notes / journal
  - Savings goals: targets that track progress from Spare's monthly savings
- [ ] **Bot quick-entry box**: one input on the Home screen where typing something like "lunch 250" or "remind me EMI on 5th" goes into the right app. It works offline with simple text rules, and an AI assistant could be added later.
- [ ] **Pokédex ideas**: card prices (TCGdex has market prices), regional forms (Alolan, Galarian…) as separate Pokédex entries, Japanese cards, wishlist of cards to find, share collection with a team
- [ ] **Mark a fixed expense as paid** for the month, so "Due today" turns into "Paid" and the next due date moves to next month.

## Android app (APK): parked until we build it
The web app can't do these, so they wait for the native Android version.

- [ ] **Build the APK** by wrapping the same code with Capacitor. Move storage to on-device native storage, and keep the backup format so data can be restored from the web app.
- [ ] **Due-date reminders**: a notification **1 day before** each fixed expense's due date, using local notifications. Each fixed expense already stores its due day (`due`, 1–31).
  - The web app could only approximate this, because Chrome wakes installed web apps on its own schedule, so timing would be loose.
  - iPhone web apps can only get notifications pushed from a server.
- [ ] **SMS transaction drafts**: read bank, card and UPI SMS, turn each debit into a **draft expense**, and let the user **Approve** or **Reject** each one (editing amount, date or category first). Nothing is added without approval.
  - The parser is ready in `future/sms-parser.js`. It finds amount, merchant, date, account and bank, skips credits, OTPs and bill reminders, and guesses the category from the merchant.
  - Still to build: the Review queue screen with a badge count, approve/reject for each draft and all at once, undo, and duplicate protection (skip SMS already seen; warn when a draft matches an existing expense).
  - Flag drafts that match a **fixed expense** (for example, an EMI auto-debit) so they aren't counted twice.
  - Needs the Android SMS permission. Google Play only allows SMS access for approved use cases, so publishing there needs Google's review; installing the APK directly avoids that.
  - Not possible on iPhone: iOS doesn't let any app read SMS.
  - A lighter option: Android "Share → Life Bot" from a single SMS, plus pasting several SMS at once, using the same parser and Review queue.
- [ ] **Publish on Google Play** (one-time developer fee of US$25).

## Known limits today
- Data lives on one phone only. Moving it means backup and restore; there's no sync.
- Uninstalling an app from `ashutosh-golwalkar.github.io` may offer to clear site data. Say no, because that erases Life Bot data too.
- iPhone: install via Safari → Share → Add to Home Screen; there's no install banner.
