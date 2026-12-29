// Online save: keeps each app's data in your Google account as well as on the phone, so a cleared phone,
// a new phone or a reinstall gets everything back as soon as you're signed in.
//
// An app opts in with `backup: ['data']` (the store keys to save). Each key is saved at
// users/{uid}/{appId}/{key} as { j: JSON text, upd, i, n }; big values are split over {key}~1, {key}~2…
// (Firestore allows 1 MB per document). The Pokédex has its own per-card sync and doesn't use this.
//
// Which copy wins:
// - This phone remembers which online version its data came from (`base`) and which keys changed since (`dirty`).
//   That memory lives in the same storage as the data, so if the phone's storage is cleared it goes too.
// - Phone never synced (no base) and there's a copy online → the online copy wins. This is the "my data vanished"
//   case: an empty or fresh app never overwrites what's saved. The phone's version is kept under "<key>.beforeSync".
// - Online changed and the phone didn't → take the online copy. Phone changed and online didn't → upload.
//   Both changed (two phones) → the newer one wins.
// - Nothing online yet → upload what's on the phone.
// Only answers from the server are trusted, never the phone's offline cache.
import * as cloud from './cloud.js';
import { scoped } from './store.js';

const CH = 250000;                           // characters per document
const meta = scoped('sync');
let apps = [], onRemote = () => {}, uid = null;
const unsub = new Map(), ready = new Set(), none = new Set(), busy = new Set(), paused = new Set(), timers = {};
export const info = {};                      // appId → { state: 'off'|'wait'|'saving'|'saved'|'error', at }
const subs = new Set();
export const onStatus = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => subs.forEach(f => { try { f(); } catch (e) {} });
const status = (id, state) => { info[id] = { state, at: state === 'saved' ? Date.now() : info[id]?.at }; emit(); };

const M = id => { const m = meta.get(id) || {}; m.base ||= {}; m.dirty ||= {}; m.sig ||= {}; m.n ||= {}; return m; };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + '.' + s.length; };
const json = v => JSON.stringify(v ?? null);

export function setup(list, reload) {
  apps = list.filter(a => a.backup?.length);
  onRemote = reload;
  for (const a of apps) info[a.id] = { state: 'off' };
  cloud.onChange(attach);
  attach();
}
export const covers = a => !!a.backup?.length;
export const signedIn = () => !!cloud.state.user;

// The store an app gets: writes to its saved keys are noted and uploaded shortly after.
export function wrap(a, store) {
  if (!a.backup?.length) return store;
  return { ...store, set(k, v) { store.set(k, v); if (a.backup.includes(k)) touch(a, k); }, del(k) { store.del(k); if (a.backup.includes(k)) touch(a, k); } };
}
function touch(a, k) {
  const m = M(a.id), sig = hash(json(scoped(a.id).get(k)));
  if (!m.dirty[k] && m.sig[k] === sig) return;            // saved again but unchanged
  m.dirty[k] = Math.max(Date.now(), (m.base[k] || 0) + 1);
  meta.set(a.id, m);
  clearTimeout(timers[a.id]); timers[a.id] = setTimeout(() => push(a), 1500);
}
// After restoring a backup file: treat what's on the phone now as the newest version and upload it.
export function restored() {
  for (const a of apps) {
    const m = M(a.id); m.dirty = {}; m.sig = {}; meta.set(a.id, m);
    for (const k of a.backup) { m.base[k] ??= -1; meta.set(a.id, m); touch(a, k); } // -1: newer than anything online
  }
}
// After deleting an app's data (online copy deleted first): forget the sync history.
export function forget(id) { meta.del(id); paused.delete(id); const a = apps.find(x => x.id === id); if (a) watchApp(a); }
// Deletes the online copy of an app's saved keys. Syncing for that app pauses until forget() (or a failure).
export async function deleteOnline(a) {
  const c = cloud.mine(a.id), m = M(a.id);
  paused.add(a.id); clearTimeout(timers[a.id]);
  try { for (const k of a.backup) { const n = Math.max(m.n[k] || 1, 1); for (let i = 0; i < n + 2; i++) await c.del(i ? k + '~' + i : k); } }
  catch (e) { paused.delete(a.id); watchApp(a); throw e; }
}

function attach() {
  const u = cloud.state.user?.uid || null;
  if (u === uid) return;
  uid = u;
  for (const f of unsub.values()) f(); unsub.clear(); ready.clear(); none.clear();
  for (const a of apps) { if (!u) status(a.id, 'off'); else watchApp(a); }
}
function watchApp(a) {
  unsub.get(a.id)?.(); unsub.delete(a.id); ready.delete(a.id);
  for (const k of [...none]) if (k.startsWith(a.id + ':')) none.delete(k);
  if (!cloud.state.user) return;
  status(a.id, 'wait');
  unsub.set(a.id, cloud.mine(a.id).watch((list, m) => { if (!m?.fromCache && !paused.has(a.id)) snap(a, list); }, e => { console.warn('sync', a.id, e); status(a.id, 'error'); }));
}

function assemble(list, k) {
  const docs = list.filter(d => d._id === k || d._id.startsWith(k + '~'));
  const head = docs.find(d => d._id === k);
  if (!head) return null;
  const parts = [];
  for (let i = 0; i < (head.n || 1); i++) {
    const d = docs.find(x => x._id === (i ? k + '~' + i : k));
    if (!d || d.upd !== head.upd) return 'partial';           // still arriving
    parts.push(d.j || '');
  }
  return { upd: head.upd, j: parts.join(''), n: head.n || 1 };
}

async function snap(a, list) {
  const store = scoped(a.id); let changed = false, restoredNow = false;
  for (const k of a.backup) {
    const r = assemble(list, k), m = M(a.id);
    if (r === 'partial') continue;
    if (!r) {                                                   // nothing online: upload what's here
      none.add(a.id + ':' + k); delete m.base[k];
      if (store.get(k) != null && !m.dirty[k]) m.dirty[k] = Date.now();
      meta.set(a.id, m); continue;
    }
    none.delete(a.id + ':' + k); m.n[k] = r.n;
    if (r.upd === m.base[k]) { meta.set(a.id, m); continue; }                     // in step
    if (r.upd === m.dirty[k]) { m.base[k] = r.upd; m.sig[k] = hash(r.j); delete m.dirty[k]; meta.set(a.id, m); continue; } // our own upload
    if (m.base[k] !== undefined && m.dirty[k] && m.dirty[k] > r.upd) { meta.set(a.id, m); continue; } // ours is newer: upload below
    // take the online copy
    let v; try { v = JSON.parse(r.j); } catch (e) { console.warn('sync', a.id, k, 'bad copy'); continue; }
    const cur = store.get(k);
    if (m.base[k] === undefined) {                             // first sync on this phone: data comes back from the account
      if (cur != null && hash(json(cur)) !== hash(r.j)) store.set(k + '.beforeSync', cur);
      if (v != null) restoredNow = true;
    }
    if (v === null) store.del(k); else store.set(k, v);
    m.base[k] = r.upd; m.sig[k] = hash(r.j); delete m.dirty[k]; meta.set(a.id, m);
    changed = true;
  }
  ready.add(a.id);
  if (changed) await onRemote(a, restoredNow);
  await push(a);
}

async function push(a) {
  if (!cloud.state.user || !ready.has(a.id) || paused.has(a.id)) return;
  if (busy.has(a.id)) { clearTimeout(timers[a.id]); timers[a.id] = setTimeout(() => push(a), 1500); return; }
  const m0 = M(a.id), keys = a.backup.filter(k => m0.dirty[k] && (m0.base[k] !== undefined || none.has(a.id + ':' + k)));
  if (!keys.length) { if (!a.backup.some(k => M(a.id).dirty[k])) status(a.id, 'saved'); return; }
  busy.add(a.id); status(a.id, 'saving');
  const c = cloud.mine(a.id), store = scoped(a.id);
  try {
    for (const k of keys) {
      const upd = M(a.id).dirty[k]; if (!upd) continue;
      const j = json(store.get(k)), n = Math.max(1, Math.ceil(j.length / CH)), old = M(a.id).n[k] || 1;
      for (let i = n - 1; i >= 0; i--) await c.put(i ? k + '~' + i : k, { j: j.slice(i * CH, (i + 1) * CH), i, n, upd, at: Date.now() });
      for (let i = n; i < old; i++) await c.del(k + '~' + i);
      const m = M(a.id); m.base[k] = upd; m.sig[k] = hash(j); m.n[k] = n; none.delete(a.id + ':' + k);
      if (m.dirty[k] === upd) delete m.dirty[k];
      meta.set(a.id, m);
    }
    busy.delete(a.id);
    if (a.backup.some(k => M(a.id).dirty[k])) push(a); else status(a.id, 'saved');
  } catch (e) {
    busy.delete(a.id); console.warn('sync push', a.id, e); status(a.id, 'error');
    clearTimeout(timers[a.id]); timers[a.id] = setTimeout(() => push(a), 30000);
  }
}
addEventListener('online', () => { for (const a of apps) push(a); });
