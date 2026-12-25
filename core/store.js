// Key-value storage for all apps. IndexedDB first, localStorage if that fails, memory as a last resort.
// Everything is loaded into memory at start, so reads are instant and synchronous.
import { clone } from './ui.js';

const DB = 'lifebot', OS = 'kv', LS = 'lifebot:';
const cache = new Map();
let db = null, mode = 'memory';

function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function idbAll() {
  return new Promise((res, rej) => {
    const out = [], r = db.transaction(OS).objectStore(OS).openCursor();
    r.onsuccess = () => { const c = r.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
    r.onerror = () => rej(r.error);
  });
}
function idbDo(fn) {
  return new Promise((res, rej) => {
    const tx = db.transaction(OS, 'readwrite'); fn(tx.objectStore(OS));
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
  });
}

export async function openStore() {
  try {
    // The database can fail to open for a moment at start-up (phone busy or low on space): try a few times
    // before falling back, because the fallback storage is empty and would hide everything saved so far.
    for (let i = 0; ; i++) {
      try { db = await idbOpen(); break; }
      catch (e) { if (i >= 3) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
    }
    for (const [k, v] of await idbAll()) cache.set(k, v);
    mode = 'idb';
  } catch (e) {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(LS)) cache.set(k.slice(LS.length), JSON.parse(localStorage.getItem(k)));
      }
      mode = 'local';
    } catch (e2) { mode = 'memory'; }
  }
  try { await navigator.storage?.persist?.(); } catch (e) {}
}

function persist(key, val) {
  if (mode === 'idb') return idbDo(s => (val === undefined ? s.delete(key) : s.put(val, key))).catch(() => { mode = 'local'; persist(key, val); });
  if (mode === 'local') { try { val === undefined ? localStorage.removeItem(LS + key) : localStorage.setItem(LS + key, JSON.stringify(val)); } catch (e) { mode = 'memory'; } }
}

// A namespaced store for one app: keys become "<appId>:<key>".
export function scoped(ns) {
  return {
    get: key => clone(cache.get(ns + ':' + key)),
    set: (key, val) => { val = clone(val); cache.set(ns + ':' + key, val); persist(ns + ':' + key, val); },
    del: key => { cache.delete(ns + ':' + key); persist(ns + ':' + key, undefined); },
  };
}

export const dumpAll = () => Object.fromEntries([...cache].map(([k, v]) => [k, clone(v)]));
export async function replaceAll(obj) {
  for (const k of [...cache.keys()]) { cache.delete(k); await persist(k, undefined); }
  for (const [k, v] of Object.entries(obj || {})) { cache.set(k, v); await persist(k, v); }
}
// Deletes one app's data (every "<appId>:" key), leaving the other apps alone.
export async function removeApp(ns) {
  for (const k of [...cache.keys()]) if (k.startsWith(ns + ':')) { cache.delete(k); await persist(k, undefined); }
}
export const storeMode = () => mode;
export async function isPersisted() { try { return !!(await navigator.storage?.persisted?.()); } catch (e) { return false; } }
