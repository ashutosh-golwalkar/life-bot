# Pokédex daily backup

A GitHub Actions job that runs every day at **2:43 am India time**, reads your Pokédex cards from
Firestore (`users/{uid}/pokedex/*`) and saves them as JSON files in a **private** GitHub repository:

```
pokedex/<uid>/2026-12-26.json   one file per day (the last 60 days stay in the folder; older ones remain in git history)
pokedex/<uid>/latest.json       the newest backup (never replaced by an empty one)
```

It also writes `users/{uid}/backupInfo/pokedex`, so the app shows "Daily backup: today 2:43 am" under My cards.
Restore any file in Life Bot with **Settings → Restore**: it adds back every card in the file and removes nothing.

## Setup (once)
1. Create a **private** repository, e.g. `life-bot-backups`.
2. Create a key for a restricted service account:
   Google Cloud console → your Firebase project → IAM & Admin → Service accounts → **Create service account**
   (name: `pokedex-backup`, role: **Cloud Datastore User**) → open it → Keys → Add key → **JSON**.
3. In the private repo: Settings → Secrets and variables → Actions → **New repository secret**,
   name `FIREBASE_SERVICE_ACCOUNT`, value: the whole JSON key file. Then delete the key file from your device.
4. Copy `backup.mjs` and `.github/workflows/pokedex-backup.yml` into the private repo.
5. Actions tab → *Pokédex daily backup* → **Run workflow** to make the first backup now.

Never put the key or the backup files in the public `life-bot` repository.
