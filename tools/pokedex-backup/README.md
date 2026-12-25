# Pokédex daily backup to Google Drive

A small Google Apps Script that runs in your own Google account every day between **2 and 3 am India time**.
It reads your Pokédex cards from Firebase (`users/{uid}/pokedex/*`) and saves them in Google Drive:

```
My Drive / Life Bot backups / Pokédex / pokedex-2026-12-26.json   one per day, the last 60 are kept
My Drive / Life Bot backups / Pokédex / pokedex-latest.json       the newest (an empty export never replaces it)
```

It also writes `users/{uid}/backupInfo/pokedex`, so the app shows "Daily backup: today 2:45 am" under My cards.
Restore any file in Life Bot with **Settings → Restore**: it adds back every card in the file and removes nothing.
If a run ever fails, Google emails you.

## Setup (once, about 5 minutes; easiest on a computer)
Use the Google account that owns the Firebase project `life-bot-c0c13`.
1. Go to script.google.com → **New project**, and name it `Life Bot backup`.
2. Replace everything in `Code.gs` with the contents of [Code.gs](Code.gs).
3. Project settings (gear) → tick **Show "appsscript.json" manifest file in editor**. Open `appsscript.json`
   and replace its contents with [appsscript.json](appsscript.json). Save.
4. Back in `Code.gs`, choose the function **setup** in the toolbar and press **Run**.
   Allow access when asked. Because this is your own script, Google says it isn't verified:
   choose **Advanced → Go to Life Bot backup** and **Allow**.
5. Open Google Drive: the first backup is in `Life Bot backups / Pokédex`. From now on it runs every night.

To take a backup at any time, run **backup**. To stop, delete the trigger under Triggers (clock icon).
