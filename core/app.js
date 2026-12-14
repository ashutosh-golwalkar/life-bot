// Life Bot shell: routing, side menu, home, settings, backup.
import apps from '../apps/registry.js';
import { openStore, scoped, dumpAll, replaceAll, storeMode, isPersisted } from './store.js';
import { $, esc, toast, sheet, today } from './ui.js';

const VERSION = '2.1.0';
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
  const [a, v] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'settings') return { app: 'settings' };
  const app = apps.find(x => x.id === a);
  if (!app) return { app: null };
  const tabs = app.tabs || [];
  return { app: app.id, view: tabs.some(t => t.id === v) ? v : tabs[0]?.id };
}

const ctxs = new Map();
function ctxFor(app) {
  if (!ctxs.has(app.id)) ctxs.set(app.id, {
    store: scoped(app.id), toast, sheet, go,
    refresh: () => render(true),
    get route() { return route; },
  });
  return ctxs.get(app.id);
}

function render(keepScroll) {
  const prev = route.app + '/' + route.view;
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
  tabsEl.innerHTML = tabs.map(t => `<a href="#/${app.id}/${t.id}" class="${t.primary ? 'primary' : ''}" ${t.id === route.view ? 'aria-current="page"' : ''}>${t.icon}${esc(t.label)}</a>`).join('');

  if (app) app.render(route.view, main, ctxFor(app));
  else if (route.app === 'settings') renderSettings();
  else renderHome();
  renderDrawer();
  if (!keepScroll || prev !== route.app + '/' + route.view) scrollTo(0, 0);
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

// ---------- home ----------
let deferredInstall = null;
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
    <div class="cards">${cards}</div>
    <div class="banner" id="installBanner" ${deferredInstall ? '' : 'hidden'}><span>Install Life Bot for one-tap access and offline use.</span><button class="lnk" id="installBtn">Install app</button></div>
    <div class="soon">More apps will show up here and in the menu as they're added.</div>`;
  main.onclick = e => {
    const q = e.target.closest('[data-href]'); if (q) { e.preventDefault(); go(q.dataset.href); return; }
    if (e.target.closest('#installBtn')) install();
  };
}
async function install() {
  if (!deferredInstall) return;
  deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch (e) {}
  deferredInstall = null; $('#installBanner')?.setAttribute('hidden', '');
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; $('#installBanner')?.removeAttribute('hidden'); });
addEventListener('appinstalled', () => { deferredInstall = null; toast('Life Bot is installed'); });

// ---------- settings ----------
async function renderSettings() {
  const where = { idb: 'Saved in this browser’s database on this phone.', local: 'Saved in this browser’s basic storage on this phone.', memory: 'This browser isn’t letting Life Bot save. Data will be lost when you close it, so download a backup.' }[storeMode()];
  main.innerHTML = `
    <div class="sec"><h2>Your data</h2><p class="sub">Nothing leaves your phone unless you export it.</p></div>
    <div class="set"><h3>Storage</h3><p id="stStatus">${esc(where)}</p></div>
    <div class="set"><h3>Backup</h3><p>One file with every app’s data. Keep it in Drive or email it to yourself, and restore it on any phone.</p>
      <div class="acts" style="margin-top:0"><button class="btn" id="bDown">Download file</button><button class="btn ghost" id="bCopy">Copy as text</button></div></div>
    <div class="set"><h3>Restore</h3><p>Replaces what’s on this phone. Backups from the old Spare app work too.</p>
      <label class="btn ghost wide" style="cursor:pointer">Choose backup file<input type="file" id="rFile" accept=".json,.txt,application/json,text/plain" hidden></label>
      <textarea class="fld" id="rPaste" style="margin-top:10px" placeholder="…or paste backup text here"></textarea>
      <button class="btn ghost wide" id="rPasteBtn" style="margin-top:8px">Restore pasted backup</button></div>
    <div class="set"><h3>Erase everything</h3><p>Deletes all Life Bot data from this phone.</p><button class="btn danger" id="eraseBtn">Erase all data</button></div>
    <p class="note">Life Bot ${VERSION}</p>`;
  isPersisted().then(p => { if (p && storeMode() === 'idb') $('#stStatus').textContent = where + ' Protected from automatic clean-up.'; });
  main.onclick = async e => {
    const id = e.target.closest('button')?.id;
    if (id === 'bDown') download();
    if (id === 'bCopy') { try { await navigator.clipboard.writeText(backupText()); toast('Backup copied'); } catch (err) { const t = $('#rPaste'); t.value = backupText(); t.select(); toast('Select all and copy the text'); } }
    if (id === 'rPasteBtn') restoreText($('#rPaste').value);
    if (id === 'eraseBtn') sheet.confirm('Erase all data?', 'Every app’s data will be deleted from this phone. Download a backup first if you might want it back.', 'Erase everything', async () => { await replaceAll({}); await initApps(); toast('All data erased'); go('#/'); });
  };
  main.onchange = e => { if (e.target.id === 'rFile' && e.target.files[0]) e.target.files[0].text().then(restoreText); };
}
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
    sheet.confirm('Restore this backup?', 'It replaces all Life Bot data on this phone.', 'Restore', async () => { await replaceAll(obj.data); await initApps(); toast('Backup restored'); go('#/'); });
    return;
  }
  for (const a of apps) if (a.importLegacy?.(obj)) { await initApps(); toast(a.name + ' backup restored'); go('#/' + a.id); return; }
  toast('That doesn’t look like a Life Bot backup');
}

// ---------- start ----------
async function initApps() { for (const a of apps) { try { await a.init(ctxFor(a)); } catch (e) { console.error(a.id, e); } } }
async function boot() {
  for (const a of apps) if (a.css) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${esc(a.css)}">`);
  await openStore();
  await initApps();
  addEventListener('hashchange', () => render());
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
