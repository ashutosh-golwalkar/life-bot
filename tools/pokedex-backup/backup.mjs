// Daily Pokédex backup: reads every saved Pokédex card from Firestore (users/{uid}/pokedex/*)
// and writes them as JSON files: pokedex/<uid>/<YYYY-MM-DD>.json and pokedex/<uid>/latest.json.
// The files can be restored in Life Bot (Settings → Restore). Runs in GitHub Actions; see README.md.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { mkdirSync, writeFileSync, readdirSync, rmSync, existsSync, readFileSync } from 'node:fs';

const KEEP_DAYS = 60; // dated files kept in the folder; older ones stay in git history
const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.error('Missing FIREBASE_SERVICE_ACCOUNT secret'); process.exit(1); }
initializeApp({ credential: cert(JSON.parse(raw)) });
const db = getFirestore();

const now = new Date();
const day = new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10); // India date
const snap = await db.collectionGroup('pokedex').get();
const users = new Map();
for (const d of snap.docs) {
  const owner = d.ref.parent.parent; // users/{uid}
  if (!owner || owner.parent.id !== 'users') continue;
  if (!users.has(owner.id)) users.set(owner.id, []);
  users.get(owner.id).push({ ...d.data(), id: d.id });
}
if (!users.size) console.log('No Pokédex cards found in Firestore.');

for (const [uid, cards] of users) {
  cards.sort((a, b) => (a.added || 0) - (b.added || 0));
  const copies = cards.reduce((n, c) => n + (c.qty || 0), 0);
  const dir = `pokedex/${uid}`;
  mkdirSync(dir, { recursive: true });
  // Safety: never let an empty export replace a good latest.json (a sync problem shouldn't overwrite the backup).
  const prev = existsSync(`${dir}/latest.json`) ? JSON.parse(readFileSync(`${dir}/latest.json`, 'utf8')) : null;
  const body = JSON.stringify({ app: 'life-bot-pokedex', v: 1, exported: now.toISOString(), day, uid, count: cards.length, copies, cards }, null, 1);
  writeFileSync(`${dir}/${day}.json`, body);
  if (cards.length || !prev?.count) writeFileSync(`${dir}/latest.json`, body);
  else console.warn(`${uid}: 0 cards today but ${prev.count} before. Kept the previous latest.json.`);
  // Keep the folder tidy: dated files older than KEEP_DAYS are removed (still in git history).
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const f of readdirSync(dir)) if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < cutoff) rmSync(`${dir}/${f}`);
  // Tell the app when the last backup ran (shown under "My cards").
  await db.doc(`users/${uid}/backupInfo/pokedex`).set({ at: now.getTime(), day, count: cards.length, copies, file: `${dir}/${day}.json` });
  console.log(`${uid}: ${cards.length} cards (${copies} copies) → ${dir}/${day}.json`);
}
