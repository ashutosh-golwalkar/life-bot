// In-browser stand-in for Firebase, used only on localhost with ?mock (for testing without a backend).
const KEY = 'lifebot.mockdb';
let db = {}; try { db = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
const docSubs = new Map(), colSubs = new Map();
let user = null; try { user = JSON.parse(localStorage.getItem(KEY + '.user') || 'null'); } catch (e) {}
const userSubs = new Set();
const clone = v => JSON.parse(JSON.stringify(v ?? null));
const tick = () => new Promise(r => setTimeout(r, 30));

function apply(cur, data) {
  const out = clone(cur) || {};
  for (const [k, v] of Object.entries(data)) {
    const path = k.split('.'); let o = out;
    for (const p of path.slice(0, -1)) o = o[p] ||= {};
    const last = path.at(-1);
    if (v?.__op === 'union') o[last] = [...new Set([...(o[last] || []), ...v.v])];
    else if (v?.__op === 'remove') o[last] = (o[last] || []).filter(x => !v.v.includes(x));
    else if (v?.__op === 'del') delete o[last];
    else if (v?.__op === 'now') o[last] = Date.now();
    else o[last] = clone(v);
  }
  return out;
}
function notify(p) {
  for (const cb of docSubs.get(p) || []) cb(clone(db[p]));
  const col = p.split('/').slice(0, -1).join('/');
  for (const cb of colSubs.get(col) || []) cb(listCol(col));
}
const listCol = col => Object.keys(db).filter(k => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/')).map(k => ({ _id: k.split('/').pop(), ...clone(db[k]) }));
function write(op, p, d, merge) {
  if (op === 'del') delete db[p];
  else if (op === 'update') { if (!db[p]) throw Object.assign(new Error('not found'), { code: 'not-found' }); db[p] = apply(db[p], d); }
  else db[p] = merge ? apply(db[p], d) : apply({}, d);
}

const B = {
  async signIn() { await tick(); user = { uid: 'me', name: 'Ashutosh', email: 'you@example.com', photo: '' }; localStorage.setItem(KEY + '.user', JSON.stringify(user)); userSubs.forEach(f => f(user)); },
  async signOut() { user = null; localStorage.removeItem(KEY + '.user'); userSubs.forEach(f => f(null)); },
  onUser(cb) { userSubs.add(cb); setTimeout(() => cb(user), 20); return () => userSubs.delete(cb); },
  async get(p) { await tick(); return clone(db[p]) || null; },
  async set(p, d, merge) { await tick(); write('set', p, d, merge); save(); notify(p); },
  async update(p, d) { await tick(); write('update', p, d); save(); notify(p); },
  async del(p) { await tick(); write('del', p); save(); notify(p); },
  async batch(ops) { await tick(); for (const [o, p, d] of ops) write(o, p, d); save(); ops.forEach(([, p]) => notify(p)); },
  watchDoc(p, cb, err) {
    if (window.__mockFailTeam && /^teams\/[^/]+$/.test(p)) { window.__mockFailTeam = false; setTimeout(() => err?.(Object.assign(new Error('denied'), { code: 'permission-denied' })), 5); return () => {}; } if (!docSubs.has(p)) docSubs.set(p, new Set()); docSubs.get(p).add(cb); setTimeout(() => cb(clone(db[p])), 10); return () => docSubs.get(p).delete(cb); },
  async findTeams(uid) { await tick(); return Object.keys(db).filter(k => /^teams\/[^/]+$/.test(k) && (db[k].members || []).includes(uid)).map(k => ({ id: k.split('/')[1], ...clone(db[k]) })); },
  async listCol(p) { await tick(); return listCol(p); },
  watchColMeta(p, cb) { return B.watchCol(p, list => cb(list, { fromCache: false })); },
  watchCol(p, cb) { if (!colSubs.has(p)) colSubs.set(p, new Set()); colSubs.get(p).add(cb); setTimeout(() => cb(listCol(p)), 10); return () => colSubs.get(p).delete(cb); },
};

// Test helpers: pretend another person joined and shared things.
window.__mock = {
  db: () => clone(db),
  addMember(uid, name) {
    const t = Object.keys(db).find(k => /^teams\/[^/]+$/.test(k)); if (!t) return;
    db[t] = apply(db[t], { members: { __op: 'union', v: [uid] }, ['memberInfo.' + uid]: { name, email: uid + '@example.com' } }); save(); notify(t);
  },
  addItem(uid, name, app, kind, id, data) {
    const t = Object.keys(db).find(k => /^teams\/[^/]+$/.test(k)); if (!t) return;
    const p = t + '/items/' + app + '_' + kind + '_' + id; db[p] = { app, kind, id, data, by: uid, byName: name, updated: Date.now() }; save(); notify(p);
  },
  set(p, d) { db[p] = d; save(); notify(p); },
  del(p) { delete db[p]; save(); notify(p); },
  failNextTeamListen() { window.__mockFailTeam = true; },
  reset() { db = {}; save(); localStorage.removeItem(KEY + '.user'); },
};
export default B;
