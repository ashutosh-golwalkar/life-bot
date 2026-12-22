// Sharing: Google sign-in, one team per person, and team-shared items that any app can use.
//
// Firestore layout
//   users/{uid}                         { teamId }
//   users/{uid}/{appId}/{id}            your own saved data for an app (e.g. Pokédex cards), private to you
//   invites/{code}                      { teamId, name }
//   teams/{teamId}                      { name, owner, members:[uid], memberInfo:{uid:{name,email}}, scope:[appId], inviteCode, joinCode? }
//   teams/{teamId}/items/{app_kind_id}  { app, kind, id, data, by, byName, updated }
//
// Firebase is only downloaded when someone signs in (or was signed in before).
import config from './firebase-config.js';

const FLAG = 'lifebot.cloud';            // remembers that this phone signed in before
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const useMock = isLocal && (new URLSearchParams(location.search).has('mock') || localStorage.getItem('lifebot.mock') === '1');

export const state = { configured: !!config || useMock, loading: false, user: null, team: null, items: [], myTeams: [], error: '', online: navigator.onLine };
const subs = new Set();
const emit = () => subs.forEach(f => { try { f(state); } catch (e) { console.error(e); } });
export const onChange = f => { subs.add(f); return () => subs.delete(f); };
addEventListener('online', () => { state.online = true; emit(); });
addEventListener('offline', () => { state.online = false; emit(); });

let B = null, starting = null, unTeam = null, unItems = null, unUser = null, unUser2 = null;
const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const fail = (e, msg) => { console.error(e); state.error = msg || friendly(e); emit(); throw e; };
function friendly(e) {
  const c = e?.code || '';
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return '';
  if (c.includes('unauthorized-domain')) return 'This web address isn’t allowed to sign in yet. Add it under Firebase → Authentication → Settings → Authorized domains.';
  if (c.includes('permission-denied')) return 'Not allowed. The invite may be old, or the security rules aren’t set up yet.';
  if (c.includes('unavailable') || !navigator.onLine) return 'You’re offline. Try again when you’re connected.';
  return e?.message || 'Something went wrong.';
}

// ---------- backends ----------
async function firebaseBackend() {
  const fb = await import('../vendor/firebase-13.3.0.js');
  const app = fb.initializeApp(config);
  const auth = fb.getAuth(app);
  await fb.setPersistence(auth, fb.browserLocalPersistence).catch(() => {});
  let db;
  try { db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentSingleTabManager() }) }); }
  catch (e) { db = fb.initializeFirestore(app, {}); }
  const ref = p => fb.doc(db, p);
  const conv = data => { const o = {}; for (const [k, v] of Object.entries(data)) o[k] = v?.__op === 'union' ? fb.arrayUnion(...v.v) : v?.__op === 'remove' ? fb.arrayRemove(...v.v) : v?.__op === 'del' ? fb.deleteField() : v?.__op === 'now' ? fb.serverTimestamp() : v; return o; };
  fb.getRedirectResult(auth).catch(() => {});
  return {
    async signIn() {
      const p = new fb.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      try { await fb.signInWithPopup(auth, p); }
      catch (e) { if (/popup-blocked|operation-not-supported/.test(e.code || '')) await fb.signInWithRedirect(auth, p); else throw e; }
    },
    signOut: () => fb.signOut(auth),
    onUser: cb => fb.onAuthStateChanged(auth, u => cb(u && { uid: u.uid, name: u.displayName || u.email, email: u.email || '', photo: u.photoURL || '' })),
    get: async p => { const s = await fb.getDoc(ref(p)); return s.exists() ? s.data() : null; },
    set: (p, d, merge) => fb.setDoc(ref(p), conv(d), merge ? { merge: true } : {}),
    update: (p, d) => fb.updateDoc(ref(p), conv(d)),
    del: p => fb.deleteDoc(ref(p)),
    batch: async ops => { const b = fb.writeBatch(db); for (const [op, p, d] of ops) op === 'del' ? b.delete(ref(p)) : op === 'update' ? b.update(ref(p), conv(d)) : b.set(ref(p), conv(d)); await b.commit(); },
    // Only report what the server has confirmed: skip local pending writes and cache-only "missing" results,
    // so a just-created team isn't treated as gone before the server has saved it.
    watchDoc: (p, cb, err) => fb.onSnapshot(ref(p), { includeMetadataChanges: true }, s => {
      if (s.metadata.hasPendingWrites || (!s.exists() && s.metadata.fromCache)) return;
      cb(s.exists() ? s.data() : null);
    }, err),
    findTeams: async uid => (await fb.getDocs(fb.query(fb.collection(db, 'teams'), fb.where('members', 'array-contains', uid)))).docs.map(d => ({ id: d.id, ...d.data() })),
    listCol: async p => (await fb.getDocs(fb.collection(db, p))).docs.map(d => ({ _id: d.id, ...d.data() })),
    watchCol: (p, cb, err) => fb.onSnapshot(fb.collection(db, p), s => cb(s.docs.map(d => ({ _id: d.id, ...d.data() }))), err),
    // Same, but says whether the list came from the server or only from the phone's cache.
    watchColMeta: (p, cb, err) => fb.onSnapshot(fb.collection(db, p), { includeMetadataChanges: true }, s => cb(s.docs.map(d => ({ _id: d.id, ...d.data() })), { fromCache: s.metadata.fromCache }), err),
  };
}
const op = { union: (...v) => ({ __op: 'union', v }), remove: (...v) => ({ __op: 'remove', v }), del: () => ({ __op: 'del' }), now: () => ({ __op: 'now' }) };

// ---------- lifecycle ----------
export function start() {
  if (!state.configured) return Promise.resolve();
  if (starting) return starting;
  state.loading = true; emit();
  starting = (async () => {
    B = useMock ? (await import('./cloud-mock.js')).default : await firebaseBackend();
    unUser = B.onUser(async u => {
      state.user = u; state.loading = false;
      if (u) { try { localStorage.setItem(FLAG, '1'); } catch (e) {} watchMyTeam(); }
      else { stopTeam(); state.team = null; state.items = []; }
      emit();
    });
  })().catch(e => { state.loading = false; starting = null; fail(e, 'Couldn’t load sharing. Check your connection and try again.'); });
  return starting;
}
export const wasSignedIn = () => { try { return localStorage.getItem(FLAG) === '1'; } catch (e) { return false; } };

function stopTeam() { unTeam?.(); unItems?.(); unTeam = unItems = null; clearTimeout(retryT); }
let watchedTeam = null, retryT = null, tries = 0;

// Watch users/{uid}.teamId, then that team and its items. A refused or failed listen is retried;
// the link to a team is only dropped when the server confirms the team is gone or you're not a member.
function watchMyTeam() {
  unUser2?.();
  unUser2 = B.watchDoc('users/' + state.user.uid, u => {
    const id = u?.teamId || null;
    if (id === watchedTeam && (unTeam || !id)) return;
    stopTeam(); watchedTeam = id; state.team = null; state.items = []; tries = 0;
    if (!id) { emit(); refreshMyTeams(true); return; }
    attachTeam(id);
  }, e => console.warn('user', e));
}
function attachTeam(id) {
  const retry = () => { stopTeam(); if (watchedTeam !== id || tries > 6) return; tries++; retryT = setTimeout(() => attachTeam(id), Math.min(1000 * 2 ** tries, 30000)); };
  unTeam = B.watchDoc('teams/' + id, t => {
    if (watchedTeam !== id) return;
    if (!t || !t.members?.includes(state.user.uid)) { // confirmed by the server: team deleted or you were removed
      stopTeam(); watchedTeam = null; state.team = null; state.items = [];
      B.set('users/' + state.user.uid, { teamId: null }, true).catch(() => {}); emit(); return;
    }
    tries = 0; state.team = { id, ...t }; emit();
  }, e => { console.warn('team', e); retry(); });
  unItems = B.watchCol('teams/' + id + '/items', list => { state.items = list; emit(); }, e => { console.warn('items', e); retry(); });
}

// Teams you belong to (normally one). Used to recover the link and to stop duplicate names.
export async function refreshMyTeams(autoPick) {
  if (!state.user || !B?.findTeams) return state.myTeams;
  try { state.myTeams = (await B.findTeams(state.user.uid)).sort((a, b) => ts(b.created) - ts(a.created)); } catch (e) { console.warn('teams', e); return state.myTeams; }
  if (autoPick && !state.team && !watchedTeam && state.myTeams.length === 1) await switchTeam(state.myTeams[0].id);
  emit(); return state.myTeams;
}
export const ts = v => (v?.toMillis ? v.toMillis() : typeof v === 'number' ? v : v?.seconds ? v.seconds * 1000 : 0);
export async function switchTeam(id) {
  if (!state.myTeams.some(t => t.id === id)) return;
  state.error = '';
  try { await B.set('users/' + state.user.uid, { teamId: id }, true); } catch (e) { fail(e); }
}

// ---------- your own data ----------
// Private to the signed-in person, saved under their account: users/{uid}/{app}/{id}. Any app can use it.
export function mine(app) {
  const col = () => 'users/' + state.user.uid + '/' + app;
  return {
    ready: () => !!(state.user && B),
    uid: () => state.user?.uid || null,
    watch: (cb, err) => (state.user && B ? B.watchColMeta(col(), cb, err) : () => {}),
    put: (id, data) => B.set(col() + '/' + id, data),
    del: id => B.del(col() + '/' + id),
    async delAll() {
      const list = await B.listCol(col());
      for (let i = 0; i < list.length; i += 400) await B.batch(list.slice(i, i + 400).map(d => ['del', col() + '/' + d._id]));
      return list.length;
    },
  };
}

// ---------- account ----------
export async function signIn() { state.error = ''; await start(); try { await B.signIn(); } catch (e) { fail(e); } }
export async function signOut() {
  stopTeam(); unUser2?.(); unUser2 = null; watchedTeam = null;
  try { localStorage.removeItem(FLAG); } catch (e) {}
  await B?.signOut(); state.user = null; state.team = null; state.items = []; emit();
}

// ---------- team ----------
const me = () => ({ name: state.user.name || state.user.email, email: state.user.email || '' });
const isOwner = () => state.team?.owner === state.user?.uid;
export { isOwner };
export const inviteLink = () => state.team ? location.origin + location.pathname + '?join=' + state.team.inviteCode : '';

export async function createTeam(name, scope) {
  state.error = '';
  name = name.trim().slice(0, 40) || 'Home';
  const id = rnd(16), code = rnd(10), uid = state.user.uid;
  await refreshMyTeams();
  if (state.team) return fail(new Error('has-team'), 'You’re already in ' + state.team.name + '. Leave it before creating another team.');
  const same = state.myTeams.find(t => t.name.trim().toLowerCase() === name.toLowerCase());
  if (same) return fail(new Error('dup'), 'You already have a team called “' + same.name + '”. Open it below instead, or pick another name.');
  try {
    // Save the team first, then point your account at it, so the team exists on the server before it's watched.
    await B.batch([
      ['set', 'teams/' + id, { name, owner: uid, members: [uid], memberInfo: { [uid]: me() }, scope, inviteCode: code, created: op.now() }],
      ['set', 'invites/' + code, { teamId: id, name }],
    ]);
    await B.set('users/' + uid, { teamId: id }, true);
  } catch (e) { fail(e); }
}
export async function joinTeam(code) {
  state.error = ''; code = String(code || '').trim().replace(/.*[?&]join=/, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!code) return fail(new Error('code'), 'Enter the invite code or link.');
  const uid = state.user.uid;
  let inv; try { inv = await B.get('invites/' + code); } catch (e) { return fail(e); }
  if (!inv) return fail(new Error('invite'), 'That invite isn’t valid any more. Ask for a new link.');
  if (state.team && state.team.id !== inv.teamId) await leaveTeam();
  try {
    await B.update('teams/' + inv.teamId, { members: op.union(uid), ['memberInfo.' + uid]: me(), joinCode: code });
    await B.set('users/' + uid, { teamId: inv.teamId }, true);
  } catch (e) { fail(e); }
  return inv.name;
}
async function deleteItemsBy(uid, teamId = state.team?.id, list = state.items) {
  const mine = list.filter(i => !uid || i.by === uid);
  for (let i = 0; i < mine.length; i += 400) await B.batch(mine.slice(i, i + 400).map(x => ['del', 'teams/' + teamId + '/items/' + x._id]));
}
export async function leaveTeam() {
  if (!state.team) return; const uid = state.user.uid, t = state.team;
  if (t.owner === uid) { if (t.members.length > 1) return fail(new Error('owner'), 'You own this team. Remove the other members or delete the team instead.'); return deleteTeam(); }
  try {
    await deleteItemsBy(uid);
    await B.update('teams/' + t.id, { members: op.remove(uid), ['memberInfo.' + uid]: op.del() });
    await B.set('users/' + uid, { teamId: null }, true);
  } catch (e) { fail(e); }
}
export async function removeMember(uid) {
  if (!isOwner() || uid === state.user.uid) return;
  try {
    await deleteItemsBy(uid);
    await B.update('teams/' + state.team.id, { members: op.remove(uid), ['memberInfo.' + uid]: op.del() });
  } catch (e) { fail(e); }
}
export async function deleteTeam(teamId) {
  state.error = '';
  const t = teamId && teamId !== state.team?.id ? state.myTeams.find(x => x.id === teamId) : state.team;
  if (!t || t.owner !== state.user?.uid) return;
  const current = t.id === state.team?.id;
  try {
    const list = current ? state.items : B.listCol ? await B.listCol('teams/' + t.id + '/items') : [];
    await deleteItemsBy(null, t.id, list);
    const ops = [['del', 'invites/' + t.inviteCode], ['del', 'teams/' + t.id]];
    if (current) ops.push(['set', 'users/' + state.user.uid, { teamId: null }]);
    await B.batch(ops);
    state.myTeams = state.myTeams.filter(x => x.id !== t.id); emit();
  } catch (e) { fail(e); }
}
export async function newInvite() {
  if (!isOwner()) return; const t = state.team, code = rnd(10);
  try { await B.batch([['set', 'invites/' + code, { teamId: t.id, name: t.name }], ['del', 'invites/' + t.inviteCode], ['update', 'teams/' + t.id, { inviteCode: code }]]); } catch (e) { fail(e); }
}
export async function setScope(scope) { if (!isOwner()) return; try { await B.update('teams/' + state.team.id, { scope }); } catch (e) { fail(e); } }
export async function renameTeam(name) {
  if (!isOwner() || !name.trim()) return; const t = state.team; name = name.trim().slice(0, 40);
  try { await B.batch([['update', 'teams/' + t.id, { name }], ['set', 'invites/' + t.inviteCode, { teamId: t.id, name }]]); } catch (e) { fail(e); }
}

// ---------- default for new items (this phone) ----------
const DEF = 'lifebot.shareDefault';
export const shareDefault = () => { try { return localStorage.getItem(DEF) === 'shared' ? 'shared' : 'private'; } catch (e) { return 'private'; } };
export function setShareDefault(v) { try { localStorage.setItem(DEF, v === 'shared' ? 'shared' : 'private'); } catch (e) {} emit(); }

// ---------- shared items, for apps ----------
// Each app shares records by kind (e.g. Spare: 'exp' and 'fixed'). Ids are the app's own ids.
export const sharing = appId => !!(state.user && state.team && (state.team.scope || []).includes(appId));
export const teamKey = () => state.team ? state.team.id + ':' + state.user.uid : '';
const itemId = (app, kind, id) => app + '_' + kind + '_' + id;
export function putItem(app, kind, id, data) {
  if (!sharing(app)) return Promise.resolve();
  return B.set('teams/' + state.team.id + '/items/' + itemId(app, kind, id), { app, kind, id, data, by: state.user.uid, byName: me().name, updated: op.now() }).catch(e => console.warn('share', e));
}
export function removeItem(app, kind, id) {
  if (!state.team) return Promise.resolve();
  return B.del('teams/' + state.team.id + '/items/' + itemId(app, kind, id)).catch(e => console.warn('unshare', e));
}
export const items = (app, kind) => state.items.filter(i => i.app === app && (!kind || i.kind === kind));
export const memberName = uid => uid === state.user?.uid ? 'You' : state.team?.memberInfo?.[uid]?.name || 'Former member';
