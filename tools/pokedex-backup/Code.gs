/**
 * Life Bot · Pokédex daily backup to Google Drive (Google Apps Script).
 *
 * Every day between 2 and 3 am India time this reads your Pokédex cards from Firebase
 * (users/{uid}/pokedex/*) and saves them as a JSON file in Google Drive:
 *   My Drive / Life Bot backups / Pokédex / pokedex-2026-12-26.json   (one per day, last 60 kept)
 *   My Drive / Life Bot backups / Pokédex / pokedex-latest.json       (the newest, never replaced by an empty one)
 * Restore a file in Life Bot with Settings → Restore (it adds cards back and removes nothing).
 *
 * Setup: paste this file and appsscript.json into a new project at script.google.com,
 * choose the setup function and press Run once, then allow access. See README.md.
 */
const PROJECT_ID = 'life-bot-c0c13';   // Firebase project
const FOLDERS = ['Life Bot backups', 'Pokédex'];
const KEEP_DAYS = 60;
const TZ = 'Asia/Kolkata';

/** Run once: makes the daily timer and takes the first backup. */
function setup() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'backup') ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('backup').timeBased().everyDays(1).atHour(2).nearMinute(45).inTimezone(TZ).create();
  backup();
}

/** The daily job. You can also run it by hand at any time. */
function backup() {
  const now = new Date(), day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const byUser = readCards_();
  const folder = folder_();
  if (!byUser.size) { console.log('No Pokédex cards found in Firebase. Nothing saved.'); return; }
  const multi = byUser.size > 1;
  for (const [uid, cards] of byUser) {
    cards.sort((a, b) => (a.added || 0) - (b.added || 0));
    const copies = cards.reduce((n, c) => n + (c.qty || 0), 0);
    const tag = multi ? '-' + uid.slice(0, 6) : '';
    const body = JSON.stringify({ app: 'life-bot-pokedex', v: 1, exported: now.toISOString(), day, count: cards.length, copies, cards }, null, 1);
    putFile_(folder, `pokedex${tag}-${day}.json`, body);
    const latest = `pokedex${tag}-latest.json`, prev = readFile_(folder, latest);
    if (cards.length || !(prev && prev.count)) putFile_(folder, latest, body);
    else console.warn(`0 cards today but ${prev.count} before, so ${latest} was kept as it was.`);
    writeInfo_(uid, { at: now.getTime(), day, count: cards.length, copies, file: `Google Drive / ${FOLDERS.join(' / ')} / pokedex${tag}-${day}.json` });
    console.log(`Saved ${cards.length} cards (${copies} copies) to pokedex${tag}-${day}.json`);
  }
  // Tidy: dated files older than KEEP_DAYS go to the Drive bin.
  const cutoff = Utilities.formatDate(new Date(now.getTime() - KEEP_DAYS * 864e5), TZ, 'yyyy-MM-dd');
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next(), m = f.getName().match(/^pokedex(?:-[a-z0-9]{6})?-(\d{4}-\d{2}-\d{2})\.json$/i);
    if (m && m[1] < cutoff) f.setTrashed(true);
  }
}

// ---------- Firebase (Firestore REST API, using your own Google login) ----------
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
function call_(url, method, payload) {
  const res = UrlFetchApp.fetch(url, {
    method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: payload ? JSON.stringify(payload) : undefined,
  });
  const code = res.getResponseCode(), text = res.getContentText();
  if (code >= 300) throw new Error(`Firebase answered ${code}: ${text.slice(0, 300)}`);
  return JSON.parse(text || '{}');
}
/** Every card in every users/{uid}/pokedex collection → Map(uid → [card]). */
function readCards_() {
  const out = new Map();
  const rows = call_(DOCS + ':runQuery', 'post', { structuredQuery: { from: [{ collectionId: 'pokedex', allDescendants: true }] } });
  for (const r of rows) {
    if (!r.document) continue;
    const parts = r.document.name.split('/documents/')[1].split('/'); // users/{uid}/pokedex/{id}
    if (parts.length !== 4 || parts[0] !== 'users' || parts[2] !== 'pokedex') continue;
    const card = fromFields_(r.document.fields || {}); card.id = parts[3];
    if (!out.has(parts[1])) out.set(parts[1], []);
    out.get(parts[1]).push(card);
  }
  return out;
}
/** Lets the app show "Daily backup: today 2:45 am" (users/{uid}/backupInfo/pokedex). */
function writeInfo_(uid, info) {
  try { call_(`${DOCS}/users/${uid}/backupInfo/pokedex`, 'patch', { fields: toFields_(info) }); }
  catch (e) { console.warn('Could not record the backup time in the app: ' + e.message); }
}
// Firestore's typed values ↔ plain JSON
function fromValue_(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue_);
  if ('mapValue' in v) return fromFields_(v.mapValue.fields || {});
  return null;
}
function fromFields_(f) { const o = {}; for (const k in f) o[k] = fromValue_(f[k]); return o; }
function toValue_(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue_) } };
  if (typeof x === 'object') return { mapValue: { fields: toFields_(x) } };
  return { stringValue: String(x) };
}
function toFields_(o) { const f = {}; for (const k in o) f[k] = toValue_(o[k]); return f; }

// ---------- Google Drive ----------
function folder_() {
  let f = DriveApp.getRootFolder();
  for (const name of FOLDERS) { const it = f.getFoldersByName(name); f = it.hasNext() ? it.next() : f.createFolder(name); }
  return f;
}
function putFile_(folder, name, body) {
  // Uploaded as a blob (up to 50 MB; plain text is limited to 10 MB). An older copy with the same name goes to the bin.
  const it = folder.getFilesByName(name), old = [];
  while (it.hasNext()) old.push(it.next());
  folder.createFile(Utilities.newBlob(body, 'application/json', name));
  for (const f of old) f.setTrashed(true);
}
function readFile_(folder, name) {
  const it = folder.getFilesByName(name);
  try { return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString()) : null; } catch (e) { return null; }
}
