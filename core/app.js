// Life Bot shell: routing, side menu, home, settings, backup.
import apps from '../apps/registry.js';
import { openStore, scoped, dumpAll, replaceAll, removeApp, storeMode, isPersisted } from './store.js';
import { $, esc, toast, sheet, today, initials } from './ui.js';
import * as cloud from './cloud.js';
import * as sync from './sync.js';
import { pondInto } from './pond.js';

const VERSION = '2.20.0';
const main = $('#main'), tabsEl = $('#tabs'), drawer = $('#drawer');
const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 6l-6 6 6 6"/></svg>',
};

// ---------- routing ----------
let route = { app: null, view: null };
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
function parse() {
  const [a, v, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'settings') return { app: 'settings' };
  const app = apps.find(x => x.id === a);
  if (!app) return { app: null };
  const tabs = app.tabs || [];
  // app.views: extra screens that aren't tabs, e.g. { mon: 'dex' } for #/pokedex/mon/25 (highlights the dex tab)
  const ok = tabs.some(t => t.id === v) || (app.views && v in app.views);
  return { app: app.id, view: ok ? v : tabs[0]?.id, arg: ok ? decodeURIComponent(rest.join('/')) : '' };
}

const ctxs = new Map();
function ctxFor(app) {
  if (!ctxs.has(app.id)) ctxs.set(app.id, {
    store: sync.wrap(app, scoped(app.id)), toast, sheet, go, cloud,
    refresh: () => render(true),
    get route() { return route; },
    app: id => apps.find(a => a.id === id), // read another app's helpers (e.g. Year reads Quest's days)
  });
  return ctxs.get(app.id);
}

function render(keepScroll) {
  const prev = route.app + '/' + route.view + '/' + route.arg;
  route = parse();
  if (sheet.isOpen) sheet.close();
  main.onclick = main.onsubmit = main.onchange = main.oninput = main.onkeydown = null;
  const app = apps.find(a => a.id === route.app);
  $('#title').textContent = app ? app.name : route.app === 'settings' ? 'Settings' : 'Life Bot';
  document.title = app ? app.name + ' · Life Bot' : 'Life Bot';

  // header actions
  const acts = app?.actions?.(route.view) || [];
  $('#actions').innerHTML = acts.map(a => `<button class="ib" data-act="${esc(a.id)}" aria-label="${esc(a.label)}">${a.icon}</button>`).join('');
  $('#actions').onclick = e => { const b = e.target.closest('[data-act]'); const a = b && acts.find(x => x.id === b.dataset.act); if (a) a.onClick(); };

  // bottom tabs
  const tabs = app?.tabs || [];
  tabsEl.hidden = !tabs.length; document.body.classList.toggle('has-tabs', !!tabs.length);
  tabsEl.innerHTML = tabs.map(t => `<a href="#/${app.id}/${t.id}" class="${t.primary ? 'primary' : ''}" ${t.id === route.view || t.id === app.views?.[route.view] ? 'aria-current="page"' : ''}>${t.icon}${esc(t.label)}</a>`).join('');

  if (app) app.render(route.view, main, ctxFor(app));
  else if (route.app === 'settings') renderSettings();
  else renderHome();
  renderDrawer();
  if (!keepScroll || prev !== route.app + '/' + route.view + '/' + route.arg) scrollTo(0, 0);
}

// ---------- side menu ----------
function renderDrawer() {
  const cur = route.app || 'home';
  const link = (href, id, ico, name, desc) => `<a class="dlink" href="${href}" ${cur === id ? 'aria-current="page"' : ''}><span class="ico">${ico}</span><span>${esc(name)}${desc ? `<small>${esc(desc)}</small>` : ''}</span></a>`;
  $('#dpanel').innerHTML =
    `<div class="brand"><img src="icons/icon-192.png" alt=""><span><b>Life Bot</b><small>Everything, one app</small></span></div>` +
    link('#/', 'home', ICON.home, 'Home') +
    `<div class="dsec">Apps</div>` +
    apps.map(a => link('#/' + a.id, a.id, a.icon, a.name, a.desc)).join('') +
    `<div class="dnote">More apps coming soon</div><div class="grow"></div>` +
    link('#/settings', 'settings', ICON.settings, 'Settings', 'Backup, restore, storage');
}
function openDrawer(open) {
  drawer.hidden = !open; $('#menuBtn').setAttribute('aria-expanded', open);
  if (open) $('#dpanel').querySelector('[aria-current]')?.focus();
}
$('#menuBtn').onclick = () => openDrawer(true);
drawer.addEventListener('click', e => { if (e.target.closest('[data-close-drawer],a')) openDrawer(false); });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (sheet.isOpen) sheet.close(); else if (!drawer.hidden) openDrawer(false); } });
// swipe from the left edge to open, swipe left to close
let sx = null;
addEventListener('touchstart', e => { const x = e.touches[0].clientX; sx = (drawer.hidden && x < 24) || !drawer.hidden ? x : null; }, { passive: true });
addEventListener('touchend', e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (drawer.hidden && dx > 60) openDrawer(true); else if (!drawer.hidden && dx < -60) openDrawer(false); sx = null; }, { passive: true });

// ---------- look ----------
// Pond (default) or Classic. Kept per device; index.html applies it before the first paint.
const THEME_KEY = 'lifebot.theme';
const isPond = () => document.documentElement.dataset.theme === 'pond';
function setTheme(t) {
  try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'pond' ? '#0d161c' : '#0b5d63');
  render(true);
}

// ---------- home ----------
let deferredInstall = null;
// The pond at the top of Home: one lily pad per daily task today (from any app with scene()), blooming when done.
function homePond(greet, date) {
  const slot = $('#pondSlot'); if (!slot) return;
  const src = apps.find(a => a.scene), sc = src?.scene() || {};
  const pads = sc.pads || [], done = pads.filter(p => p.done).length, word = apps.find(a => a.word)?.word?.();
  const chips = [sc.streak != null ? `<span>🔥 ${sc.streak} day${sc.streak === 1 ? '' : 's'}</span>` : '', sc.xpToday != null ? `<span>✦ ${sc.xpToday} XP today</span>` : ''].join('');
  pondInto(slot, 'home', {
    pads,
    html: `<div class="pond-txt"><h2>${esc(greet)}</h2><p>${esc(date)}${word ? ` · word of the year: <i>${esc(word)}</i>` : ''}</p></div>
      ${chips ? `<div class="pond-chips">${chips}</div>` : ''}
      <div class="pond-hint">${pads.length ? (done === pads.length ? 'Every lily is in bloom today 🌸' : `${done} of ${pads.length} in bloom · tap a lily pad when it’s done`) : 'Add daily tasks in Quest to grow lily pads'}</div>`,
    onPad: id => { src.tapScene?.(id); render(true); },
  });
}
function renderHome() {
  const h = new Date().getHours();
  const greet = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const cards = apps.map(a => {
    const s = a.summary?.() || {};
    return `<a class="acard" href="#/${a.id}">
      <div class="hd"><span class="ico">${a.icon}</span><span>${esc(a.name)}</span><span>${esc(s.label || a.desc)}</span></div>
      ${s.value ? `<div class="v num${s.over ? ' neg' : ''}">${esc(s.value)}</div>` : ''}
      ${s.sub ? `<div class="s">${esc(s.sub)}</div>` : ''}
      ${s.note ? `<div class="due">${esc(s.note)}</div>` : ''}
      ${s.meter != null ? `<div class="meter${s.over ? ' over' : ''}"><i style="width:${Math.max(0, Math.min(100, s.meter))}%"></i></div>` : ''}
      ${s.quick?.length ? `<div class="quick">${s.quick.map(q => `<span data-href="${esc(q.href)}">${esc(q.label)}</span>`).join('')}</div>` : ''}
    </a>`;
  }).join('');
  main.innerHTML = `
    <section class="hello"><p>${esc(date)}</p><h2>${greet}</h2></section>
    ${isPond() ? '<div id="pondSlot"></div>' : ''}
    ${storeMode() !== 'idb' && 'indexedDB' in window ? `<div class="banner warn" id="dbWarn"><span><b>Your saved data may not be showing.</b><br>Life Bot couldn’t open its database on this phone. Close Life Bot completely, then open it again. Don’t add anything until your data is back, and don’t clear the app’s storage.</span><button class="btn" id="dbRetry">Try again</button></div>` : ''}
    ${saveBanner()}
    <div class="cards">${cards}</div>
    <div class="banner" id="installBanner" ${deferredInstall ? '' : 'hidden'}><span>Install Life Bot for one-tap access and offline use.</span><button class="lnk" id="installBtn">Install app</button></div>
    <div class="soon">More apps will show up here and in the menu as they're added.</div>`;
  if (isPond()) homePond(greet, date);
  main.onclick = e => {
    const q = e.target.closest('[data-href]'); if (q) { e.preventDefault(); go(q.dataset.href); return; }
    if (e.target.closest('#installBtn')) install();
    if (e.target.closest('#dbRetry')) location.reload();
    const sb = e.target.closest('#saveSign'); if (sb) { sb.disabled = true; cloud.signIn().catch(() => {}).finally(() => { if (sb.isConnected) sb.disabled = false; }); }
  };
}
// Until you're signed in, everything lives only on this phone: say so on Home.
const saveBanner = () => cloud.state.configured && !cloud.state.user && !cloud.state.loading
  ? `<div class="banner save"><span><b>Your data is only on this phone.</b><br>Sign in with Google to save a copy in your account. If this phone’s data is ever cleared, it comes back by itself.</span><button class="btn" id="saveSign">Sign in with Google</button></div>${cloud.state.error ? `<p class="note neg">${esc(cloud.state.error)}</p>` : ''}` : '';
function saveStatusHTML() {
  if (!cloud.state.configured) return '';
  const when = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  const line = a => {
    if (a.id === 'pokedex') return 'Saved card by card';
    const i = sync.info[a.id] || {};
    return { wait: 'Checking your account…', saving: 'Saving…', saved: 'Saved' + (i.at ? ' · ' + when(i.at) : ''), error: 'Couldn’t save yet. Trying again', off: 'Not saved' }[i.state] || '';
  };
  const list = apps.filter(a => sync.covers(a) || a.id === 'pokedex');
  if (!cloud.state.user) return `<div class="set"><h3>Save to your Google account</h3><p>Off. Sign in with Google (under Sharing above) and every app’s data is also saved to your account, so it comes back if this phone’s data is cleared.</p></div>`;
  return `<div class="set" id="saveSet"><h3>Save to your Google account</h3><p>On for ${esc(cloud.state.user.email || cloud.state.user.name)}. Changes are saved a moment after you make them; if this phone’s data is ever cleared, sign in again and everything comes back.</p>
    <div>${list.map(a => `<div class="item" style="min-height:52px"><span class="dot">${a.icon}</span><span class="t"><b>${esc(a.name)}</b></span><small class="sv">${esc(line(a))}</small></div>`).join('')}</div></div>`;
}
async function install() {
  if (!deferredInstall) return;
  deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch (e) {}
  deferredInstall = null; $('#installBanner')?.setAttribute('hidden', '');
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#installBanner')?.removeAttribute('hidden'); });
addEventListener('appinstalled', () => { deferredInstall = null; toast('Life Bot is installed'); });

// ---------- settings ----------
function sharingHTML() {
  const c = cloud.state, pending = sessionStorage.getItem('lifebot.join') || '';
  const err = c.error ? `<p class="neg" style="margin-top:10px">${esc(c.error)}</p>` : '';
  const head = `<div class="sec"><h2>Sharing</h2><p class="sub">Share chosen items with family or friends. Only things you mark <b>Shared</b> go to the cloud; everything else stays on this phone.</p></div>`;
  if (!c.configured) return head + `<div class="set"><p>Sharing needs a one-time Firebase setup before it can be switched on.</p></div>`;
  if (!c.user) return head + `<div class="set">${pending ? '<p><b>You’ve been invited to a team.</b> Sign in to join it.</p>' : ''}
      <button class="btn wide" id="cSign" ${c.loading ? 'disabled' : ''}>${c.loading ? 'Loading…' : 'Sign in with Google'}</button>${err}</div>`;
  const acct = `<div class="set"><div class="row" style="border:0;padding:0"><span><b style="color:var(--ink);font-weight:600">${esc(c.user.name)}</b><br><small>${esc(c.user.email)}</small></span><button class="lnk" id="cOut">Sign out</button></div></div>`;
  const when = t => { const ms = cloud.ts(t.created); return ms ? 'created ' + new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
  const teamRow = (t, open) => `<div class="item" style="min-height:56px"><span class="dot">${initials(t.name)}</span><span class="t"><b>${esc(t.name)}</b><small>${t.members.length} member${t.members.length > 1 ? 's' : ''}${t.owner === c.user.uid ? ' · you own it' : ''}${when(t) ? ' · ' + esc(when(t)) : ''}</small></span>${open ? `<button class="lnk" data-open="${esc(t.id)}">Open</button>` : ''}${t.owner === c.user.uid ? `<button class="lnk" data-tdel="${esc(t.id)}" style="color:var(--red)">Delete</button>` : ''}</div>`;
  if (!c.team) return head + acct + (c.myTeams.length ? `
    <div class="set"><h3>Your teams</h3><p>${c.myTeams.length > 1 ? 'You’re in more than one team. Open the one you want to use, and delete any you don’t need.' : 'Open your team to start sharing again.'}</p>${c.myTeams.map(t => teamRow(t, true)).join('')}</div>` : '') + `
    <div class="set"><h3>Create a team</h3><p>You’ll get a link to invite others.</p>
      <form class="two" id="cCreate"><input class="fld" id="tName" maxlength="40" placeholder="e.g. Home"><button class="btn">Create</button></form></div>
    <div class="set"><h3>Join a team</h3><p>Paste the invite link or code you were sent.</p>
      <form class="two" id="cJoin"><input class="fld" id="jCode" placeholder="Invite link or code" value="${esc(pending)}"><button class="btn ${pending ? '' : 'ghost'}">Join</button></form>${err}</div>`;
  const t = c.team, owner = cloud.isOwner(), shareable = apps.filter(a => a.shareable);
  const members = t.members.map(uid => { const m = t.memberInfo?.[uid] || {}; return `<div class="item" style="min-height:52px"><span class="dot">${initials(m.name || '?')}</span><span class="t"><b>${esc(m.name || 'Member')}${uid === c.user.uid ? ' (you)' : ''}</b><small>${esc(m.email || '')}${uid === t.owner ? ' · Owner' : ''}</small></span>${owner && uid !== c.user.uid ? `<button class="lnk" data-rm="${esc(uid)}" style="color:var(--red)">Remove</button>` : ''}</div>`; }).join('');
  return head + acct + `
    <div class="set"><div class="row" style="border:0;padding:0 0 4px"><h3 style="margin:0">${esc(t.name)}</h3>${owner ? '<button class="lnk" id="cRename">Rename</button>' : ''}</div>
      <p>${t.members.length} member${t.members.length > 1 ? 's' : ''}${c.online ? '' : ' · You’re offline. Changes will sync when you’re back online.'}</p>
      <div>${members}</div></div>
    <div class="set"><h3>Invite people</h3><p>Anyone with this link can join after signing in with Google.</p>
      <input class="fld" readonly id="cLink" value="${esc(cloud.inviteLink())}">
      <div class="acts" style="margin-top:10px"><button class="btn" id="cShare">Share link</button><button class="btn ghost" id="cCopy">Copy</button></div>
      ${owner ? '<button class="lnk" id="cNew">Make a new link (the old one stops working)</button>' : ''}</div>
    <div class="set"><h3>Default for new items</h3><p>Pre-selected when you add an expense, money in or fixed expense. You can still change it each time.</p>
      <div class="chips"><button class="chip" data-sdef="private" aria-pressed="${cloud.shareDefault() === 'private'}">Only me</button><button class="chip" data-sdef="shared" aria-pressed="${cloud.shareDefault() === 'shared'}">Shared with ${esc(t.name)}</button></div></div>
    <div class="set"><h3>Apps shared with this team</h3><p>${owner ? 'Choose which apps can share items with the team.' : 'Only the team owner can change this.'}</p>
      <div class="chips">${shareable.map(a => `<button class="chip" data-scope="${esc(a.id)}" aria-pressed="${(t.scope || []).includes(a.id)}" ${owner ? '' : 'disabled'}>${esc(a.name)}</button>`).join('')}</div></div>
    ${c.myTeams.filter(x => x.id !== t.id).length ? `<div class="set"><h3>Your other teams</h3><p>Only one team is active at a time. Open another to switch, or delete ones you don’t need.</p>${c.myTeams.filter(x => x.id !== t.id).map(x => teamRow(x, true)).join('')}</div>` : ''}
    <div class="set">${owner ? '<button class="btn danger" id="cDel">Delete team</button><p style="margin:8px 0 0">Removes the team and everything shared in it for all members. Each person’s private data stays on their phone.</p>' : '<button class="btn danger" id="cLeave">Leave team</button><p style="margin:8px 0 0">Your shared items are removed from the team. They stay on your phone.</p>'}${err}</div>`;
}

let lastShare = '', teamsAt = 0;
async function renderSettings() {
  const keep = ['tName', 'jCode', 'rPaste'].map(id => [id, $('#' + id)?.value]).filter(([, v]) => v);
  const where = { idb: 'Saved in this browser’s database on this phone.', local: 'Saved in this browser’s basic storage on this phone.', memory: 'This browser isn’t letting Life Bot save. Data will be lost when you close it, so download a backup.' }[storeMode()];
  if (cloud.state.user && Date.now() - teamsAt > 15000) { teamsAt = Date.now(); cloud.refreshMyTeams(); }
  lastShare = sharingHTML();
  main.innerHTML = lastShare + `
    <div class="sec"><h2>Look</h2><p class="sub">Only changes how Life Bot looks on this phone.</p></div>
    <div class="set"><div class="look">
      <button data-theme-pick="pond" aria-pressed="${isPond()}"><i class="lp"></i><b>Pond</b><small>Calm and dark, with the koi pond</small></button>
      <button data-theme-pick="classic" aria-pressed="${!isPond()}"><i class="lc"></i><b>Classic</b><small>The original teal look, light or dark</small></button></div></div>
    <div class="sec"><h2>Your data</h2><p class="sub">Saved on this phone and, when you’re signed in, in your own Google account (only you can see it).</p></div>
    ${saveStatusHTML()}
    <div class="set"><h3>Storage</h3><p id="stStatus">${esc(where)}</p></div>
    <div class="set"><h3>Backup</h3><p>One file with every app’s data. Keep it in Drive or email it to yourself, and restore it on any phone.</p>
      <div class="acts" style="margin-top:0"><button class="btn" id="bDown">Download file</button><button class="btn ghost" id="bCopy">Copy as text</button></div></div>
    <div class="set"><h3>Restore</h3><p>Replaces what’s on this phone. Backups from the old Spare app work too.</p>
      <label class="btn ghost wide" style="cursor:pointer">Choose backup file<input type="file" id="rFile" accept=".json,.txt,application/json,text/plain" hidden></label>
      <textarea class="fld" id="rPaste" style="margin-top:10px" placeholder="…or paste backup text here"></textarea>
      <button class="btn ghost wide" id="rPasteBtn" style="margin-top:8px">Restore pasted backup</button></div>
    <div class="sec"><h2>Delete data</h2><p class="sub">Every delete asks for your delete password. Shared items in your team aren’t affected.</p></div>
    <div class="set"><h3>Delete password</h3><p>${pw.has() ? 'Set. It’s asked for before any data is deleted.' : 'Not set yet. You’ll be asked to set one before deleting anything.'}</p>
      <button class="btn ghost" id="pwSet">${pw.has() ? 'Change password' : 'Set password'}</button></div>
    <div class="set"><h3>Delete one app’s data</h3><p>Only that app is cleared. Other apps keep their data.</p>
      <div>${apps.map(a => `<div class="item" style="min-height:56px"><span class="dot">${a.icon}</span><span class="t"><b>${esc(a.name)}</b><small>${esc(a.desc || '')}</small></span><button class="lnk" data-delapp="${esc(a.id)}" style="color:var(--red)">Delete</button></div>`).join('')}</div></div>
    <div class="set"><h3>Erase everything</h3><p>Deletes every app’s data from this phone.</p><button class="btn danger" id="eraseBtn">Erase all data</button></div>
    <p class="note">Life Bot ${VERSION}</p>`;
  for (const [id, v] of keep) { const el = $('#' + id); if (el) el.value = v; }
  isPersisted().then(p => { if (p && storeMode() === 'idb' && $('#stStatus')) $('#stStatus').textContent = where + ' Protected from automatic clean-up.'; });
  const busy = async (btn, fn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) {} finally { if (btn?.isConnected) btn.disabled = false; } };
  main.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const id = b.id;
    if (b.dataset.themePick) { setTheme(b.dataset.themePick); toast(b.dataset.themePick === 'pond' ? 'Pond look on' : 'Classic look on'); return; }
    if (id === 'bDown') download();
    if (id === 'bCopy') { try { await navigator.clipboard.writeText(backupText()); toast('Backup copied'); } catch (err) { const t = $('#rPaste'); t.value = backupText(); t.select(); toast('Select all and copy the text'); } }
    if (id === 'rPasteBtn') restoreText($('#rPaste').value);
    // Apps can also keep a copy in the signed-in account (onlineCopy/deleteOnline); deleting an app's data removes that too.
    const online = apps.filter(a => a.onlineCopy?.());
    const delOnline = async list => { for (const a of list) { try { await a.deleteOnline(); } catch (err) { console.error(a.id, err); toast('Couldn’t delete ' + a.name + '’s online copy. Try again when you’re online.'); return false; } } return true; };
    if (id === 'eraseBtn') guardedDelete('Erase all data?', 'Every app’s data will be deleted from this phone' + (online.length ? ', along with ' + online.map(a => a.name).join(' and ') + ' saved to your Google account' : '') + '. Download a backup first if you might want it back. Shared items in your team aren’t affected.', 'Erase everything', async () => { if (!(await delOnline(online))) return; await replaceAll({}); apps.forEach(a => sync.covers(a) && sync.forget(a.id)); await initApps(); toast('All data erased'); go('#/'); });
    if (b.dataset.delapp) { const a = apps.find(x => x.id === b.dataset.delapp); if (a) guardedDelete('Delete ' + a.name + ' data?', 'All of ' + a.name + '’s data on this phone will be deleted' + (a.onlineCopy?.() ? ', including the copy saved to your Google account' : '') + '. Other apps aren’t touched. Download a backup first if you might want it back.', 'Delete ' + a.name + ' data', async () => { if (a.onlineCopy?.() && !(await delOnline([a]))) return; await removeApp(a.id); sync.forget(a.id); try { await a.init(ctxFor(a)); } catch (err) { console.error(a.id, err); } toast(a.name + ' data deleted'); renderSettings(); }); }
    if (id === 'pwSet') setPasswordSheet(pw.has());
    // sharing
    if (id === 'cSign') busy(b, () => cloud.signIn());
    if (id === 'cOut') sheet.confirm('Sign out?', 'Your data stops saving to your Google account and shared items stop syncing on this phone until you sign in again. Nothing is deleted.', 'Sign out', () => cloud.signOut());
    if (id === 'cShare') { const url = cloud.inviteLink(); try { if (navigator.share) await navigator.share({ title: 'Join ' + cloud.state.team.name + ' on Life Bot', text: 'Join my team "' + cloud.state.team.name + '" on Life Bot:', url }); else throw 0; } catch (err) { if (err?.name !== 'AbortError') copyLink(); } }
    if (id === 'cCopy') copyLink();
    if (id === 'cNew') sheet.confirm('Make a new invite link?', 'The current link stops working. People already in the team stay in.', 'New link', () => cloud.newInvite().then(() => toast('New invite link ready')));
    if (id === 'cRename') sheet.open(`<h3>Rename team</h3><form id="rnF"><input class="fld" id="rnN" maxlength="40" value="${esc(cloud.state.team.name)}"><div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, p => { p.querySelector('#rnF').onsubmit = ev => { ev.preventDefault(); const n = p.querySelector('#rnN').value; sheet.close(); cloud.renameTeam(n); }; });
    if (b.dataset.rm) { const uid = b.dataset.rm, n = cloud.state.team.memberInfo?.[uid]?.name || 'this member'; sheet.confirm('Remove ' + n + '?', 'They leave the team and the items they shared are removed from it.', 'Remove', () => cloud.removeMember(uid).then(() => toast(n + ' removed'))); }
    if (b.dataset.scope) { const sc = new Set(cloud.state.team.scope || []); sc.has(b.dataset.scope) ? sc.delete(b.dataset.scope) : sc.add(b.dataset.scope); cloud.setScope([...sc]); }
    if (b.dataset.sdef) { cloud.setShareDefault(b.dataset.sdef); toast(b.dataset.sdef === 'shared' ? 'New items will be shared with ' + cloud.state.team.name : 'New items will be private'); }
    if (b.dataset.open) busy(b, async () => { await cloud.switchTeam(b.dataset.open); toast('Switched team'); });
    if (b.dataset.tdel) { const t = cloud.state.myTeams.find(x => x.id === b.dataset.tdel); if (t) sheet.confirm('Delete ' + t.name + '?', 'This team and everything shared in it are removed for all its members.', 'Delete team', () => cloud.deleteTeam(t.id).then(() => toast(t.name + ' deleted'))); }
    if (id === 'cLeave') sheet.confirm('Leave ' + cloud.state.team.name + '?', 'Your shared items are removed from the team. They stay on your phone as private.', 'Leave team', () => cloud.leaveTeam().then(() => toast('You left the team')));
    if (id === 'cDel') sheet.confirm('Delete ' + cloud.state.team.name + '?', 'Everything shared in this team is removed for all members. Private data on each phone isn’t touched.', 'Delete team', () => cloud.deleteTeam().then(() => toast('Team deleted')));
  };
  main.onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector('button');
    if (e.target.id === 'cCreate') busy(btn, async () => { await cloud.createTeam($('#tName').value || 'Home', apps.filter(a => a.shareable).map(a => a.id)); toast('Team created. Now invite people.'); cloud.refreshMyTeams(); });
    if (e.target.id === 'cJoin') busy(btn, async () => { const n = await cloud.joinTeam($('#jCode').value); sessionStorage.removeItem('lifebot.join'); toast('You joined ' + n); });
  };
  main.onchange = e => { if (e.target.id === 'rFile' && e.target.files[0]) e.target.files[0].text().then(restoreText); };
}
// ---------- delete password ----------
// Kept outside the data store (so backups, restores and erases don't touch it), as a salted PBKDF2 hash.
const PWKEY = 'lifebot.deletePassword';
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const pw = {
  get() { try { return JSON.parse(localStorage.getItem(PWKEY)); } catch (e) { return null; } },
  has() { return !!pw.get()?.hash; },
  async hash(text, salt, iter) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveBits']);
    return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)), iterations: iter }, key, 256));
  },
  async set(text) {
    const salt = b64(crypto.getRandomValues(new Uint8Array(16))), iter = 200000;
    localStorage.setItem(PWKEY, JSON.stringify({ salt, iter, hash: await pw.hash(text, salt, iter) }));
  },
  async check(text) { const p = pw.get(); return !!p && (await pw.hash(text, p.salt, p.iter)) === p.hash; },
};
let pwFails = 0, pwLockUntil = 0;
const FORGOT = 'Forgot it? Life Bot can’t recover it. Clearing this site’s data in your browser settings removes everything, including the password.';

// Ask for the delete password, then run fn. If no password exists yet, set one first.
function guardedDelete(title, body, label, fn) {
  if (!pw.has()) return setPasswordSheet(false, () => guardedDelete(title, body, label, fn), 'Set a delete password first. It will be asked for before any data is deleted.');
  sheet.open(`<h3>${esc(title)}</h3><p class="sub">${esc(body)}</p>
    <form id="gdF"><label class="lbl" for="gdP">Delete password</label><input class="fld" type="password" id="gdP" autocomplete="current-password" required>
    <p class="sub" id="gdE" style="color:var(--red);min-height:1.2em;margin:6px 0 0"></p>
    <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">${esc(label)}</button></div></form>
    <p class="note" style="margin:10px 0 0">${esc(FORGOT)}</p>`, p => {
    p.querySelector('#gdF').onsubmit = async e => {
      e.preventDefault();
      const err = p.querySelector('#gdE'), btn = p.querySelector('.btn.danger');
      const wait = Math.ceil((pwLockUntil - Date.now()) / 1000);
      if (wait > 0) { err.textContent = `Too many wrong tries. Try again in ${wait} s.`; return; }
      btn.disabled = true;
      const ok = await pw.check(p.querySelector('#gdP').value);
      btn.disabled = false;
      if (!ok) {
        pwFails++; if (pwFails >= 5) { pwLockUntil = Date.now() + 30000; pwFails = 0; }
        err.textContent = 'That password isn’t right.'; p.querySelector('#gdP').select(); return;
      }
      pwFails = 0; sheet.close(); fn();
    };
  });
}
function setPasswordSheet(change, then, intro) {
  sheet.open(`<h3>${change ? 'Change delete password' : 'Set a delete password'}</h3><p class="sub">${esc(intro || 'Asked for before any data is deleted, so nothing is erased by accident. It stays on this phone only.')}</p>
    <form id="psF">${change ? '<label class="lbl" for="psO">Current password</label><input class="fld" type="password" id="psO" autocomplete="current-password" required>' : ''}
    <label class="lbl" for="psN">${change ? 'New password' : 'Password'}</label><input class="fld" type="password" id="psN" autocomplete="new-password" minlength="4" required>
    <label class="lbl" for="psR">Type it again</label><input class="fld" type="password" id="psR" autocomplete="new-password" minlength="4" required>
    <p class="sub" id="psE" style="color:var(--red);min-height:1.2em;margin:6px 0 0"></p>
    <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save password</button></div></form>
    ${change ? `<p class="note" style="margin:10px 0 0">${esc(FORGOT)}</p>` : ''}`, p => {
    p.querySelector('#psF').onsubmit = async e => {
      e.preventDefault();
      const err = p.querySelector('#psE'), n = p.querySelector('#psN').value;
      if (change && !(await pw.check(p.querySelector('#psO').value))) { err.textContent = 'The current password isn’t right.'; return; }
      if (n.length < 4) { err.textContent = 'Use at least 4 characters.'; return; }
      if (n !== p.querySelector('#psR').value) { err.textContent = 'The two passwords don’t match.'; return; }
      await pw.set(n); sheet.close(); toast(change ? 'Delete password changed' : 'Delete password set');
      if (then) then(); else if (location.hash === '#/settings') renderSettings();
    };
  });
}

async function copyLink() { try { await navigator.clipboard.writeText(cloud.inviteLink()); toast('Invite link copied'); } catch (e) { const el = $('#cLink'); el?.select(); toast('Select the link and copy it'); } }
const backupText = () => JSON.stringify({ app: 'life-bot', v: 1, exported: new Date().toISOString(), data: dumpAll() });
async function download() {
  const name = 'life-bot-backup-' + today() + '.json';
  const blob = new Blob([backupText()], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Life Bot backup' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup downloaded');
}
async function restoreText(t) {
  let obj; try { obj = JSON.parse(t); } catch (e) { return toast('That isn’t a backup file'); }
  if (obj?.app === 'life-bot' && obj.data) {
    sheet.confirm('Restore this backup?', 'It replaces all Life Bot data on this phone.', 'Restore', async () => { await replaceAll(obj.data); await initApps(); sync.restored(); toast('Backup restored'); go('#/'); });
    return;
  }
  for (const a of apps) if (a.importLegacy?.(obj)) { await initApps(); sync.restored(); toast(a.name + ' backup restored'); go('#/' + a.id); return; }
  toast('That doesn’t look like a Life Bot backup');
}

// ---------- start ----------
async function initApps() { for (const a of apps) { try { await a.init(ctxFor(a)); } catch (e) { console.error(a.id, e); } } }
async function boot() {
  for (const a of apps) if (a.css) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${esc(a.css)}">`);
  await openStore();
  await initApps();
  // Apps with `backup` keys are also saved to the signed-in Google account (core/sync.js).
  for (const a of apps) if (sync.covers(a)) { a.onlineCopy = () => sync.signedIn(); a.deleteOnline = () => sync.deleteOnline(a); }
  sync.setup(apps, async (a, wasRestored) => {
    try { await a.init(ctxFor(a)); } catch (e) { console.error(a.id, e); }
    if (!sheet.isOpen && (route.app === a.id || !route.app)) render(true);
    if (wasRestored) toast(a.name + ' data brought back from your Google account');
  });
  sync.onStatus(() => { if (route.app === 'settings' && !sheet.isOpen) { const el = $('#saveSet'); if (el) el.outerHTML = saveStatusHTML(); } });
  addEventListener('hashchange', () => render());
  // invite links look like ...?join=CODE
  const q = new URLSearchParams(location.search);
  if (q.get('join')) { sessionStorage.setItem('lifebot.join', q.get('join')); history.replaceState(null, '', location.pathname + '#/settings'); }
  if (cloud.state.configured && (cloud.wasSignedIn() || sessionStorage.getItem('lifebot.join'))) cloud.start().catch(() => {});
  let lastBanner = null;
  cloud.onChange(() => {
    if (route.app === 'settings' && !sheet.isOpen && sharingHTML() !== lastShare) render(true);
    if (!route.app && !sheet.isOpen && saveBanner() !== lastBanner) { lastBanner = saveBanner(); render(true); }
  });
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    // When a new version takes over, reload once so the new code runs straight away.
    const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      // check for updates whenever the app comes back to the foreground
      addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  }
}
boot();
