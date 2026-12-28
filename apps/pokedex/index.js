// Pokédex: every Pokémon, which ones you've caught (own a card of), and your Pokémon cards.
// Cards are added by scanning them with the camera; the name and number are read on the phone,
// then matched against the TCGdex card database.
import { esc, uid } from '../../core/ui.js';
import * as scan from './scan.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  app: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h6M15 12h6"/><circle cx="12" cy="12" r="3"/>'),
  dex: svg('<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>'),
  scan: svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8.5" y="7" width="7" height="10" rx="1"/>'),
  cards: svg('<rect x="7" y="3" width="12" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/>'),
  back: svg('<path d="M15 6l-6 6 6 6"/>'),
  prev: svg('<path d="M15 6l-6 6 6 6"/>'),
  next: svg('<path d="M9 6l6 6-6 6"/>'),
  torch: svg('<path d="M9 2h6l-1 6h3l-7 14 1-9H8z"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
};
const SPR = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const sprite = id => SPR + id + '.png';
const art = id => SPR + 'other/official-artwork/' + id + '.png';
const TYPES = { normal: '#A8A77A', fire: '#EE8130', water: '#6390F0', electric: '#F7D02C', grass: '#7AC74C', ice: '#96D9D6', fighting: '#C22E28', poison: '#A33EA1', ground: '#E2BF65', flying: '#A98FF3', psychic: '#F95587', bug: '#A6B91A', rock: '#B6A136', ghost: '#735797', dragon: '#6F35FC', dark: '#705746', steel: '#B7B7CE', fairy: '#D685AD' };
const LIGHT = new Set(['normal', 'electric', 'ice', 'ground', 'steel', 'bug', 'rock', 'grass', 'fairy', 'flying']);
const GENS = ['', 'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar & Hisui', 'Paldea'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const STATS = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed'];
const FINISH = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse holo', firstEdition: '1st edition' };
const no4 = id => '#' + String(id).padStart(4, '0');
const cap = s => s[0].toUpperCase() + s.slice(1);
const typeChip = t => `<span class="pd-type${LIGHT.has(t) ? ' lt' : ''}" style="--tc:${TYPES[t]}">${cap(t)}</span>`;
const fmt = n => n.toLocaleString('en-IN');
const pctText = (a, b) => { const p = a / b * 100; return (p && p < 1 ? p.toFixed(1) : Math.round(p)) + '%'; };
let TOK = 0; // bumped whenever a scan step starts, so late results from an old step are ignored

let S, ctx, DEX = null, IDX = null, dexP = null, hooked = false;
const ui = { f: 'all', gen: 0, type: '', set: '', dsort: 'num', fOpen: false, q: '', sort: 'recent', cq: '' };
const DSORT = { num: 'Dex number', name: 'Name A–Z', cards: 'Most cards', recent: 'Newest' };
const CSORT = { recent: 'Recently added', value: 'Most valuable', dex: 'Pokédex order', set: 'By set' };
let sc = { step: 'camera' }; // scanner state
const blank = () => ({ v: 1, cards: [], gone: {} });

// ---------- saved online, in the signed-in Google account (users/{uid}/pokedex/{cardId}) ----------
// Every change goes through save(): it stamps changed cards with `upd`, notes deleted ids in S.gone,
// and sends the changes once the first online copy has been read. Newest `upd` wins when phones disagree.
// Local-only bookkeeping on each card: cl (confirmed online), pushed (last upd sent), _s (signature).
const LOCAL_ONLY = new Set(['cl', 'pushed', '_s']);
const sig = c => JSON.stringify(c, (k, v) => (LOCAL_ONLY.has(k) || k === 'upd' ? undefined : v));
const toDoc = c => JSON.parse(JSON.stringify(c, (k, v) => (LOCAL_ONLY.has(k) ? undefined : v)));
const MARK = 'lifebot.pokedex.syncMark';
const sync = { state: 'off', err: '' };
let unsync = null, unbackup = null, syncUid = null, lastBackup = null;
const inflight = new Set(), delSent = new Set();
const online = () => ctx.cloud.mine('pokedex');

function save() {
  const now = Date.now(), ids = new Set(), prev = new Set(S.ids || []);
  S.gone ||= {};
  for (const c of S.cards) {
    ids.add(c.id);
    const s = sig(c), back = !prev.has(c.id); // new, or brought back by an undo
    if (c._s !== s || back || S.gone[c.id]) {
      c._s = s; c.upd = now;
      if (back) { delete c.cl; delete c.pushed; }
      if (S.gone[c.id]) { delete S.gone[c.id]; delSent.delete(c.id); }
    }
  }
  for (const id of S.ids || []) if (!ids.has(id)) S.gone[id] = now;
  S.ids = [...ids];
  ctx.store.set('data', S);
  pushChanges();
}
const persist = () => { S.ids = S.cards.map(c => c.id); ctx.store.set('data', S); };

function pushChanges() {
  if (sync.state !== 'ok' || !online().ready() || online().uid() !== syncUid) return;
  const m = online();
  for (const c of S.cards) {
    const key = c.id + '@' + c.upd;
    if ((c.pushed || 0) >= c.upd || inflight.has(key)) continue;
    inflight.add(key); const upd = c.upd;
    m.put(c.id, toDoc(c)).then(() => { c.pushed = Math.max(c.pushed || 0, upd); c.cl = true; persist(); })
      .catch(syncFail).finally(() => inflight.delete(key));
  }
  for (const id of Object.keys(S.gone)) if (!delSent.has(id)) { delSent.add(id); m.del(id).catch(e => { delSent.delete(id); syncFail(e); }); }
}
function syncFail(e) { console.warn('pokedex sync', e); sync.state = 'error'; sync.err = e?.code || ''; showSync(); }
function stopSync() { unsync?.(); unsync = null; unbackup?.(); unbackup = null; lastBackup = null; syncUid = null; sync.state = 'off'; inflight.clear(); delSent.clear(); }
function checkCloud() {
  if (!S || !ctx.cloud.state.configured) return;
  const u = ctx.cloud.state.user?.uid || null;
  if (u === syncUid && (unsync || !u)) return;
  stopSync();
  if (!u) return showSync();
  syncUid = u;
  if (S.cloudUid !== u) { for (const c of S.cards) { delete c.cl; delete c.pushed; } S.gone = {}; S.cloudUid = u; persist(); } // another account: upload everything
  sync.state = 'syncing'; showSync();
  unsync = online().watch(merge, syncFail);
  // When the daily backup last ran (written by the backup job, see tools/pokedex-backup)
  unbackup = ctx.cloud.mine('backupInfo').watch(list => { lastBackup = list.find(x => x._id === 'pokedex') || null; showSync(); }, () => {});
}
// list: every saved card online; meta.fromCache: false once the server has answered.
function merge(list, meta) {
  if (!S) return;
  const valid = d => d && Array.isArray(d.dex) && (d.dex.length || d.cat) && typeof d.name === 'string' && d.qty > 0;
  const remote = new Map(list.filter(valid).map(({ _id, ...d }) => [_id, d]));
  let changed = false;
  S.gone ||= {};
  for (const [id, r] of remote) {
    const rupd = r.upd || 0, l = S.cards.find(c => c.id === id);
    if (S.gone[id]) { if (S.gone[id] >= rupd) continue; delete S.gone[id]; delSent.delete(id); } // deleted here, but changed later elsewhere: keep it
    if (!l) { const c = { ...r, id, cl: true, pushed: rupd }; c._s = sig(c); S.cards.push(c); changed = true; }
    else if (rupd > (l.upd || 0)) { for (const k of Object.keys(l)) delete l[k]; Object.assign(l, r, { id, cl: true, pushed: rupd }); l._s = sig(l); changed = true; }
    else if (rupd === (l.upd || 0) && (!l.cl || (l.pushed || 0) < rupd)) { l.cl = true; l.pushed = rupd; changed = true; }
  }
  if (!meta?.fromCache) { // only trust what's missing once the server has answered
    const n = S.cards.length;
    S.cards = S.cards.filter(c => remote.has(c.id) || !(c.cl && (c.pushed || 0) >= (c.upd || 0))); // removed on another phone
    if (S.cards.length !== n) changed = true;
    for (const id of Object.keys(S.gone)) if (!remote.has(id)) { delete S.gone[id]; delSent.delete(id); changed = true; }
    sync.state = 'ok'; sync.err = ''; sync.at = Date.now();
  }
  if (changed) { persist(); if (onApp() && !ctx.sheet.isOpen && ctx.route.view !== 'scan') ctx.refresh(); }
  showSync(); pushChanges();
}
function syncHTML() {
  if (!ctx.cloud.state.configured) return '';
  const u = ctx.cloud.state.user;
  if (!u) return `<span>Saved only on this phone.</span> <a href="#/settings">Sign in with Google</a> to save your collection online.`;
  if (sync.state === 'error') return sync.err.includes('permission')
    ? 'Couldn’t save online: the database isn’t set up for Pokédex yet. Your cards are safe on this phone.'
    : 'Couldn’t save online right now. Your cards are safe on this phone and will be saved later.';
  if (sync.state === 'ok') return `<b>✓</b> Saved to your Google account${u.email ? ` (${esc(u.email)})` : ''}${lastBackup?.at ? `<br>Daily backup: ${backupWhen(lastBackup.at)}, ${lastBackup.count} cards` : ''}`;
  return ctx.cloud.state.online ? 'Saving your collection online…' : 'Offline. Changes will be saved online when you’re back.';
}
function backupWhen(t) {
  const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return (days === 0 ? 'today' : days === 1 ? 'yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })) + ' ' + time;
}
// A backup file of just the Pokédex, the same format the daily backup writes. Restore it in Settings → Restore.
async function downloadBackup() {
  const cards = S.cards.map(toDoc), copies = cards.reduce((n, c) => n + (c.qty || 0), 0);
  const name = 'pokedex-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  const blob = new Blob([JSON.stringify({ app: 'life-bot-pokedex', v: 1, exported: new Date().toISOString(), count: cards.length, copies, cards }, null, 1)], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Pokédex backup' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  ctx.toast('Backup downloaded');
}
function showSync() { const el = document.getElementById('pdSync'); if (el) el.innerHTML = syncHTML(); }
const syncRow = () => ctx.cloud.state.configured ? `<p class="pd-sync" id="pdSync">${syncHTML()}</p>` : '';

function loadDex() {
  return dexP ||= fetch('apps/pokedex/dex.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { DEX = d; IDX = scan.buildIndex(d); })
    .catch(e => { dexP = null; throw e; });
}
const mon = id => DEX[id - 1];
const onApp = () => ctx.route.app === 'pokedex';

// ---------- collection helpers ----------
function counts() { const m = new Map(); for (const c of S.cards) for (const d of c.dex) m.set(d, (m.get(d) || 0) + c.qty); return m; }
// Trainer and Energy cards have no Pokémon (dex: []) and a category instead.
const MISC = { trainer: { title: 'Trainer cards', one: 'Trainer card', sub: 'Items, Supporters, Stadiums and Tools' }, energy: { title: 'Energy cards', one: 'Energy card', sub: 'Basic and Special Energy' } };
const guessCat = name => (/\benergy\b/i.test(name) ? 'energy' : 'trainer');
const catOf = c => (c.dex?.length ? null : c.cat || guessCat(c.name));
const IMISC = { trainer: svg('<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-1.5A5.5 5.5 0 0 1 10.5 14h3a5.5 5.5 0 0 1 5.5 5.5V21"/>'), energy: svg('<circle cx="12" cy="12" r="9"/><path d="M13 6l-4 7h4l-2 5 5-8h-4z"/>') };
const miscCards = cat => S.cards.filter(c => catOf(c) === cat);
const cardsOf = id => S.cards.filter(c => c.dex.includes(id)).sort((a, b) => b.added - a.added);
const totalCards = () => S.cards.reduce((s, c) => s + c.qty, 0);
const cardImg = (c, q = 'low') => c.img ? scan.img(c.img, q) : c.photo || '';
const numText = c => c.num ? c.num + (c.total ? '/' + String(c.total).padStart(String(c.num).replace(/\D/g, '').length, '0') : '') : '';
// A card picture, or (when the card database has none, or it fails to load) the Pokémon's artwork with the card name.
const noPic = (name, dex) => `<span class="pd-noimg">${dex ? `<i style="background-image:url('${art(dex)}')"></i>` : ''}<b>${esc(name)}</b><small>No picture in the card database</small></span>`;
const pic = (src, name, dex, lazy = true) => src ? `<img class="pd-cimg" src="${esc(src)}" alt="" ${lazy ? 'loading="lazy"' : ''} data-name="${esc(name)}" data-dex="${dex || ''}">` : noPic(name, dex);
const cardSub = c => [c.set, numText(c)].filter(Boolean).join(' · ');
// ---------- prices ----------
// Market prices come with each card in the card database (TCGdex): TCGplayer (US dollars, per finish) and
// Cardmarket (euros). They're kept in the store under 'prices' and refreshed at most once a day.
const PFIN = { normal: 'normal', holo: 'holofoil', reverse: 'reverse-holofoil', firstEdition: '1st-edition-holofoil' };
const prices = () => ctx.store.get('prices') || {};
let FX = null, pq = null, pDone = 0, pTotal = 0;
function trimPricing(p) {
  if (!p) return null;
  const out = {};
  if (p.tcgplayer) { out.tp = { at: p.tcgplayer.updated }; for (const [k, v] of Object.entries(p.tcgplayer)) if (v && typeof v === 'object' && (v.marketPrice || v.midPrice)) out.tp[k] = v.marketPrice || v.midPrice; }
  if (p.cardmarket) { const m = p.cardmarket; out.cm = { at: m.updated, trend: m.trend || m.avg30 || m.avg || null, holo: m['trend-holo'] || m['avg30-holo'] || m['avg-holo'] || null }; }
  return out;
}
// { amt, cur, src } for one copy in its finish, or null
function pick(pr, finish) {
  if (!pr) return null;
  const tp = pr.tp || {}, cm = pr.cm;
  let v = tp[PFIN[finish] || 'normal'] || (finish === 'firstEdition' && tp['1st-edition-normal']);
  if (v) return { amt: v, cur: 'USD', src: 'TCGplayer' };
  const c = cm && (finish === 'reverse' ? cm.holo : cm.trend);
  if (c) return { amt: c, cur: 'EUR', src: 'Cardmarket' };
  for (const [k, x] of Object.entries(tp)) if (k !== 'at' && x) return { amt: x, cur: 'USD', src: 'TCGplayer' }; // finish recorded differently
  return null;
}
const toINR = p => (p && FX ? p.amt * (p.cur === 'USD' ? FX.usd : FX.eur) : null);
const priceOf = c => (c.tcg ? pick(prices()[c.tcg], c.finish) : null);
const inrOf = c => toINR(priceOf(c));
function money(p) {
  if (!p) return '';
  const inr = toINR(p);
  if (inr != null) return '₹' + (inr < 10 ? inr.toFixed(1).replace(/\.0$/, '') : Math.round(inr).toLocaleString('en-IN'));
  return (p.cur === 'USD' ? '$' : '€') + p.amt.toFixed(2);
}
const priceTag = c => c.tcg ? `<small class="pd-price" data-price="${esc(c.id)}">${money(priceOf(c)) ? '≈ ' + money(priceOf(c)) : ''}</small>` : '';
function collectionValue(list = S.cards) {
  let v = 0, priced = 0, n = 0;
  for (const c of list) if (c.tcg) { n++; const x = inrOf(c); if (x != null) { v += x * c.qty; priced++; } }
  return { v, priced, n };
}
const valueText = list => { const { v, priced, n } = collectionValue(list); return n ? (priced ? `Worth about ₹${Math.round(v).toLocaleString('en-IN')}${priced < n ? ` (${priced} of ${n} cards priced)` : ''}` : (pq ? 'Getting prices…' : '')) : ''; };
// Fetch prices that are missing or older than a day, a few at a time, updating the screen as they arrive.
async function refreshPrices() {
  if (pq || navigator.onLine === false) return;
  FX = await scan.fxRates(ctx.store);
  const P = prices(), ids = [...new Set(S.cards.filter(c => c.tcg).map(c => c.tcg))].filter(id => !P[id] || Date.now() - P[id].at > 864e5);
  if (!ids.length) { updatePrices(); return; }
  pq = ids.slice(); pDone = 0; pTotal = ids.length;
  const batch = {};
  const flush = () => { const all = { ...prices(), ...batch }; for (const k in batch) delete batch[k]; ctx.store.set('prices', all); updatePrices(); };
  const worker = async () => {
    while (pq?.length) {
      const id = pq.shift();
      try { const full = await scan.tcgCard(id); batch[id] = { at: Date.now(), ...trimPricing(full.pricing) }; }
      catch (e) { if (String(e.message).includes('404')) batch[id] = { at: Date.now() }; }
      pDone++; if (pDone % 15 === 0) flush();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  pq = null; flush();
}
function updatePrices() {
  for (const el of document.querySelectorAll('[data-price]')) { const c = S.cards.find(x => x.id === el.dataset.price); const m = c && money(priceOf(c)); el.textContent = m ? '≈ ' + m : ''; }
  const v = document.getElementById('pdValue'); if (v) v.textContent = pq ? `Getting prices… ${pDone} of ${pTotal}` : valueText(v.dataset.mon ? cardsOf(+v.dataset.mon) : S.cards);
}

function cardTile(c, showMon) {
  const src = cardImg(c);
  return `<button class="pd-card" data-card="${esc(c.id)}">
    ${pic(src, c.name, c.dex[0])}
    ${c.qty > 1 ? `<span class="pd-cq">×${c.qty}</span>` : '<span class="pd-cq" hidden></span>'}
    <b>${esc(showMon ? c.name : c.set || c.name)}</b><small>${esc(showMon ? cardSub(c) : [numText(c), c.finish && c.finish !== 'normal' ? FINISH[c.finish] : ''].filter(Boolean).join(' · '))}</small>
    ${priceTag(c)}
  </button>`;
}

// ---------- Pokédex grid ----------
// ---------- Filter and Sort dropdowns ----------
const IFILTER = svg('<path d="M4 6h16M7 12h10M10 18h4"/>'), ISORT = svg('<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>');
function activeFilters() {
  const a = [];
  if (ui.f !== 'all') a.push(['f', ui.f === 'have' ? 'Caught' : 'Missing']);
  if (ui.gen) a.push(['gen', GENS[ui.gen]]);
  if (ui.type) a.push(['type', cap(ui.type) + ' type']);
  if (ui.set) a.push(['set', setName(ui.set)]);
  return a;
}
function filterBar(chip) {
  const act = activeFilters();
  const typeChip = t => `<button class="chip pd-tchip${LIGHT.has(t) ? ' lt' : ''}" style="--tc:${TYPES[t]}" data-type="${t}" aria-pressed="${ui.type === t}">${cap(t)}</button>`;
  return `<div class="pd-ddrow">
      <button class="pd-dd${ui.fOpen ? ' open' : ''}" id="pdFBtn" aria-expanded="${ui.fOpen}">${IFILTER}<span>Filter</span>${act.length ? `<i class="pd-badge">${act.length}</i>` : ''}<span class="pd-caret">▾</span></button>
      <label class="pd-dd">${ISORT}<select id="pdSort" aria-label="Sort">${Object.entries(DSORT).map(([k, v]) => `<option value="${k}" ${ui.dsort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </div>
    ${ui.fOpen ? `<div class="pd-fpanel">
      <span class="lbl">Show</span><div class="chips">${chip('f', 'all', 'All')}${chip('f', 'have', 'Caught')}${chip('f', 'need', 'Missing')}</div>
      <span class="lbl">Region</span><div class="chips">${chip('gen', 0, 'All regions')}${GENS.slice(1).map((n, i) => chip('gen', i + 1, n)).join('')}</div>
      <span class="lbl">Type</span><div class="chips"><button class="chip" data-type="" aria-pressed="${!ui.type}">All types</button>${Object.keys(TYPES).map(typeChip).join('')}</div>
      <span class="lbl">Card set</span>${setSelect()}
      <div class="acts"><button class="btn ghost" data-fclear="1" ${act.length ? '' : 'disabled'}>Clear all</button><button class="btn" data-fdone="1">Done</button></div>
    </div>` : ''}
    ${act.length && !ui.fOpen ? `<div class="chips pd-active">${act.map(([k, l]) => `<button class="chip" data-unset="${k}" aria-label="Remove ${esc(l)} filter">${esc(l)} <span aria-hidden="true">✕</span></button>`).join('')}</div>` : ''}`;
}

// ---------- card set filter ----------
// Picking a set shows only the Pokémon printed in it; "caught" then means you own a card of it from that set.
let SETS = null, setsP = null;
const setInfo = new Map(); // set id → { name, count: Map(dex → cards of it in the set) } | 'loading' | 'error'
function loadSets() {
  if (SETS || setsP) return;
  setsP = scan.tcgSets(ctx.store).then(list => {
    SETS = list.filter(x => !scan.isPocket(x.id)).reverse(); // newest first
    const el = document.getElementById('pdSet'); if (el) el.outerHTML = setSelect();
  }).catch(() => { setsP = null; });
}
function loadSet(sid) {
  if (setInfo.has(sid) && setInfo.get(sid) !== 'error') return;
  setInfo.set(sid, 'loading');
  scan.tcgSet(sid).then(full => {
    const count = new Map(), misc = { trainer: [], energy: [] }, official = full.cardCount?.official || SETS?.find(x => x.id === sid)?.official || null;
    for (const c of full.cards || []) {
      const d = dexOfName(c.name);
      if (d) count.set(d, (count.get(d) || 0) + 1);
      else misc[guessCat(c.name)].push({ ...c, sid, setName: full.name || sid, official });
    }
    setInfo.set(sid, { name: full.name || sid, count, misc });
  }).catch(() => setInfo.set(sid, 'error'))
    .finally(() => { if (onApp() && (ctx.route.view === 'dex' || ctx.route.view === 'misc') && ui.set === sid && !ctx.sheet.isOpen) ctx.refresh(); });
}
const ownedSets = () => { const m = new Map(); for (const c of S.cards) if (c.setId) m.set(c.setId, c.set || c.setId); return m; };
const setName = sid => setInfo.get(sid)?.name || ownedSets().get(sid) || SETS?.find(x => x.id === sid)?.name || sid;
function setSelect() {
  const own = ownedSets(), opt = (id, n) => `<option value="${esc(id)}" ${ui.set === id ? 'selected' : ''}>${esc(n)}</option>`;
  const rest = (SETS || []).filter(x => !own.has(x.id));
  if (ui.set && !own.has(ui.set) && !rest.some(x => x.id === ui.set)) rest.unshift({ id: ui.set, name: setName(ui.set) });
  return `<select class="fld pd-setsel" id="pdSet" aria-label="Card set"><option value="">All card sets</option>
    ${own.size ? `<optgroup label="Sets you have cards from">${[...own].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => opt(id, n)).join('')}</optgroup>` : ''}
    ${rest.length ? `<optgroup label="All sets, newest first">${rest.map(x => opt(x.id, x.name)).join('')}</optgroup>` : `<option disabled>${SETS ? '' : 'Loading sets…'}</option>`}</select>`;
}

function vDex() {
  loadSets();
  const info = ui.set ? setInfo.get(ui.set) : null;
  if (ui.set && !info?.count) loadSet(ui.set);
  const inSet = info?.count ? id => info.count.has(id) : () => !ui.set;
  const cnt = ui.set ? (() => { const m = new Map(); for (const c of S.cards) if (c.setId === ui.set) for (const d of c.dex) m.set(d, (m.get(d) || 0) + c.qty); return m; })() : counts();
  const pool = ui.set ? (info?.count ? [...info.count.keys()] : []) : DEX.map((p, i) => i + 1);
  const caught = pool.filter(id => cnt.has(id)).length, total = pool.length || (ui.set ? 0 : DEX.length), pct = total ? caught / total * 100 : 0;
  const chip = (k, v, label) => `<button class="chip" data-${k}="${v}" aria-pressed="${ui[k] === v}">${label}</button>`;
  let grid = '';
  if (ui.set && !info?.count) grid = info === 'error' ? `<div class="empty">Couldn’t load ${esc(setName(ui.set))}. Check your internet and try again.<br><br><button class="btn ghost" data-setretry="1">Try again</button></div>` : `<div class="empty pd-loading">Loading ${esc(setName(ui.set))}…</div>`;
  else {
    const ok = id => { const p = mon(id); return (!ui.gen || p.gen === ui.gen) && (!ui.type || p.t.includes(ui.type)) && inSet(id) && (ui.f === 'all' || (ui.f === 'have') === cnt.has(id)); };
    const tile = id => { const p = mon(id), q = cnt.get(id);
      return `<a class="pd-tile${q ? '' : ' miss'}" href="#/pokedex/mon/${id}" data-k="${esc(scan.nkey(p.n))} ${id}"><img src="${sprite(id)}" alt="" loading="lazy" crossorigin="anonymous" width="96" height="96"><small>${no4(id)}</small><b>${esc(p.n)}</b>${q ? `<i class="pd-q">${q}</i>` : ''}</a>`; };
    if (ui.dsort === 'num') for (let g = 1; g <= 9; g++) { // grouped by region
      const ids = DEX.map((p, i) => i + 1).filter(id => mon(id).gen === g && ok(id));
      if (!ids.length) continue;
      const inGen = pool.filter(id => mon(id).gen === g && (!ui.type || mon(id).t.includes(ui.type)));
      grid += `<section class="pd-gen" data-g="${g}"><h3>${esc(GENS[g])} <small>Gen ${ROMAN[g]} · ${inGen.filter(id => cnt.has(id)).length}/${inGen.length}</small></h3><div class="pd-grid">${ids.map(tile).join('')}</div></section>`;
    } else {
      const last = new Map(); for (const c of S.cards) if (!ui.set || c.setId === ui.set) for (const d of c.dex) last.set(d, Math.max(last.get(d) || 0, c.added || 0));
      const ids = DEX.map((p, i) => i + 1).filter(ok);
      const by = { name: (a, b) => mon(a).n.localeCompare(mon(b).n), cards: (a, b) => (cnt.get(b) || 0) - (cnt.get(a) || 0) || a - b, recent: (a, b) => (last.get(b) || 0) - (last.get(a) || 0) || a - b }[ui.dsort];
      if (ids.length) grid = `<section class="pd-gen" data-g="0"><div class="pd-grid" style="padding-top:14px">${ids.sort(by).map(tile).join('')}</div></section>`;
    }
  }
  if ((!ui.set || info?.count) && !ui.gen && !ui.type) grid += `<section class="pd-gen" data-g="misc"><h3>Misc <small>Trainer and Energy cards</small></h3><div class="pd-grid">${Object.keys(MISC).map(cat => {
    const mine = miscCards(cat).filter(c => !ui.set || c.setId === ui.set), n = mine.reduce((a, c) => a + c.qty, 0);
    const inSet = info?.misc?.[cat], have = inSet ? new Set(mine.map(c => c.tcg)).size : 0;
    if (ui.f === 'have' && !n) return '';
    if (ui.f === 'need' && inSet && have >= inSet.length) return '';
    return `<a class="pd-tile pd-misct${n ? '' : ' miss'}" href="#/pokedex/misc/${cat}" data-k="${cat} misc ${cat === 'trainer' ? 'item supporter stadium tool' : ''} 0"><span class="pd-mi">${IMISC[cat]}</span><small>${inSet ? `${have}/${inSet.length} in this set` : `${n} card${n === 1 ? '' : 's'}`}</small><b>${MISC[cat].title}</b>${n ? `<i class="pd-q">${n}</i>` : ''}</a>`;
  }).join('')}</div></section>`;
  const setCards = ui.set ? S.cards.filter(c => c.setId === ui.set).reduce((a, c) => a + c.qty, 0) : totalCards();
  return `<section class="pd-hero">
      <p>${ui.set ? 'Caught in ' + esc(setName(ui.set)) : 'Caught'}</p><div class="big num">${fmt(caught)}<span> / ${ui.set && !info?.count ? '…' : fmt(total)}</span></div>
      <div class="pd-bar"><i style="width:${pct}%"></i></div>
      <div class="meta"><span>${ui.set ? (info?.count ? `${pctText(caught, total)} of the Pokémon in this set` : 'Loading the set…') : `${pctText(caught, DEX.length)} of the Pokédex`}</span><span>${fmt(setCards)} card${setCards === 1 ? '' : 's'}${ui.set ? ' from this set' : ''}</span></div>
    </section>${syncRow()}
    <div class="pd-tools">
      <input class="fld" type="search" id="pdQ" placeholder="Search by name or number" value="${esc(ui.q)}" autocomplete="off">
      ${filterBar(chip)}
    </div>
    <div id="pdGrid">${grid || `<div class="empty">${ui.f === 'have' ? (ui.set ? 'No cards from this set yet.' : 'Nothing caught here yet. Scan a card to catch your first Pokémon.') : ui.set && !pool.length ? 'The card database doesn’t list any Pokémon cards for this set yet.' : ui.set && !pool.some(id => !ui.gen || mon(id).gen === ui.gen) ? 'No Pokémon from this region in this set.' : 'You’ve caught every Pokémon here!'}</div>`}</div>
    <div class="empty" id="pdNone" hidden>No Pokémon match that search.</div>`;
}
function filterDex(el) {
  const q = ui.q.trim().toLowerCase(), k = scan.nkey(q), n = q.replace(/^#/, '').replace(/^0+/, '');
  let any = false;
  for (const sec of el.querySelectorAll('.pd-gen')) {
    let vis = 0;
    for (const t of sec.querySelectorAll('.pd-tile')) {
      const [key, id] = t.dataset.k.split(' ');
      const ok = !q || (k && t.dataset.k.replace(/ \d+$/, '').replace(/ /g, '').includes(k)) || (/^\d+$/.test(n) && id !== '0' && id.startsWith(n));
      t.hidden = !ok; if (ok) vis++;
    }
    sec.hidden = !vis; if (vis) any = true;
  }
  const none = el.querySelector('#pdNone'); if (none) none.hidden = any || !q;
}

// ---------- one Pokémon ----------
function evoHTML(id) {
  const p = mon(id), chain = DEX.map((x, i) => i + 1).filter(i => mon(i).c === p.c);
  if (chain.length < 2) return `<p class="note">${esc(p.n)} doesn’t evolve.</p>`;
  const cnt = counts(), kids = i => chain.filter(j => mon(j).e === i);
  let stage = chain.filter(i => !mon(i).e || !chain.includes(mon(i).e)), cols = [];
  while (stage.length) { cols.push(stage); stage = stage.flatMap(kids); }
  const cell = i => `<a class="pd-evo${i === id ? ' cur' : ''}${cnt.has(i) ? '' : ' miss'}" href="#/pokedex/mon/${i}"><img src="${sprite(i)}" alt="" loading="lazy" crossorigin="anonymous" width="96" height="96"><b>${esc(mon(i).n)}</b></a>`;
  return `<div class="pd-chain">${cols.map(c => `<div class="pd-stage${c.length > 3 ? ' many' : ''}">${c.map(cell).join('')}</div>`).join(`<span class="pd-arrow">${I.next}</span>`)}</div>`;
}
function vMon() {
  const id = Math.max(1, Math.min(DEX.length, parseInt(ctx.route.arg) || 1)), p = mon(id), cards = cardsOf(id), n = cards.reduce((s, c) => s + c.qty, 0);
  const tc = TYPES[p.t[0]], tag = p.M ? 'Mythical' : p.L ? 'Legendary' : '';
  const abil = p.a.map(a => a.endsWith('*') ? esc(a.slice(0, -1)) + ' <small>(hidden)</small>' : esc(a)).join(', ');
  const bars = p.s.map((v, i) => `<div class="pd-stat"><span>${STATS[i]}</span><b class="num">${v}</b><i><u style="width:${Math.min(100, v / 200 * 100)}%"></u></i></div>`).join('');
  return `<section class="pd-mon${LIGHT.has(p.t[0]) ? ' lt' : ''}" style="--tc:${tc}">
      <div class="pd-mnav">
        <a class="pd-backl" href="#/pokedex/dex">${I.back}Pokédex</a>
        <span class="num">${no4(id)}</span>
        <a class="ib pd-pn" href="#/pokedex/mon/${id - 1}" aria-label="Previous Pokémon" ${id <= 1 ? 'hidden' : ''}>${I.prev}</a>
        <a class="ib pd-pn" href="#/pokedex/mon/${id + 1}" aria-label="Next Pokémon" ${id >= DEX.length ? 'hidden' : ''}>${I.next}</a>
      </div>
      <img class="pd-art" src="${art(id)}" alt="${esc(p.n)}" crossorigin="anonymous">
      <h2>${esc(p.n)}</h2>
      <p class="pd-genus">${esc(p.g)}${tag ? ' · ' + tag : ''}</p>
      <div class="pd-types">${p.t.map(typeChip).join('')}</div>
      <p class="pd-status ${n ? 'got' : ''}">${n ? `Caught · ${n} card${n > 1 ? 's' : ''}` : 'Not caught yet'}</p>
    </section>
    ${p.f ? `<p class="pd-flavor">${esc(p.f)}</p>` : ''}
    <div class="rows">
      <div class="row"><span>Height</span><span class="num">${(p.h / 10).toFixed(1)} m</span></div>
      <div class="row"><span>Weight</span><span class="num">${(p.w / 10).toFixed(1)} kg</span></div>
      <div class="row"><span>Abilities</span><span class="pd-r">${abil}</span></div>
      <div class="row"><span>Region</span><span>${esc(GENS[p.gen])} · Gen ${ROMAN[p.gen]}</span></div>
    </div>
    <div class="sec"><h2>Your cards</h2><p class="sub">${n ? `${n} card${n > 1 ? 's' : ''}${cards.length !== n ? ` · ${cards.length} different` : ''}` : `You don’t have a ${esc(p.n)} card yet.`}</p>${n ? `<p class="sub" id="pdValue" data-mon="${id}">${valueText(cards)}</p>` : ''}</div>
    ${cards.length ? `<div class="pd-cards">${cards.map(c => cardTile(c)).join('')}</div>` : ''}
    <div class="acts pad"><a class="btn" href="#/pokedex/scan" data-scanfor="${id}">Scan a card</a><button class="btn ghost" data-findfor="${id}">Find by name</button></div>
    <div class="acts pad" style="margin-top:2px"><button class="lnk" data-manualfor="${id}">Card not in the database? Add it manually</button></div>
    <div class="sec"><h2>Base stats</h2><p class="sub">Total ${p.s.reduce((a, b) => a + b, 0)}</p></div>
    <div class="pd-stats">${bars}</div>
    <div class="sec"><h2>Evolution</h2></div>
    ${evoHTML(id)}`;
}

// ---------- Misc: Trainer and Energy cards ----------
function vMisc() {
  const cat = MISC[ctx.route.arg] ? ctx.route.arg : 'trainer', M = MISC[cat];
  loadSets();
  const info = ui.set ? setInfo.get(ui.set) : null;
  if (ui.set && !info?.count) loadSet(ui.set);
  const mine = miscCards(cat).sort((a, b) => b.added - a.added), n = mine.reduce((a, c) => a + c.qty, 0);
  let check = '';
  if (ui.set) {
    if (!info?.misc) check = info === 'error' ? `<div class="empty">Couldn’t load ${esc(setName(ui.set))}.<br><br><button class="btn ghost" data-setretry="1">Try again</button></div>` : `<div class="empty pd-loading">Loading ${esc(setName(ui.set))}…</div>`;
    else {
      const list = info.misc[cat], qty = id => S.cards.filter(c => c.tcg === id).reduce((a, c) => a + c.qty, 0), have = list.filter(c => qty(c.id)).length;
      check = `<div class="sec"><h2>${esc(setName(ui.set))}</h2><p class="sub">${list.length ? `You have ${have} of ${list.length}. Tap a missing card to add it.` : `No ${M.title.toLowerCase()} listed for this set.`}</p></div>
        ${list.length ? `<div class="pd-cgrid">${list.map(c => { const q = qty(c.id), mineCard = q && S.cards.find(x => x.tcg === c.id);
          return `<button class="pd-ct${q ? '' : ' pd-missing'}" ${q ? `data-card="${esc(mineCard.id)}"` : `data-addset="${esc(c.id)}"`}>${q > 1 ? `<span class="pd-cq">×${q}</span>` : ''}${pic(c.image && scan.img(c.image), c.name, 0)}<b>${esc(c.name)}</b><small>${esc(c.localId)}${c.official ? '/' + c.official : ''}${q ? ' · You have it' : ''}</small></button>`; }).join('')}</div>` : ''}`;
    }
  }
  return `<section class="pd-mon pd-miscbg">
      <div class="pd-mnav"><a class="pd-backl" href="#/pokedex/dex">${I.back}Pokédex</a><span></span></div>
      <span class="pd-mbig">${IMISC[cat]}</span>
      <h2>${M.title}</h2><p class="pd-genus">${M.sub}</p>
      <p class="pd-status ${n ? 'got' : ''}">${n ? `${n} card${n > 1 ? 's' : ''}${mine.length !== n ? ` · ${mine.length} different` : ''}` : 'None yet'}</p>
    </section>
    <div class="pd-tools"><span class="lbl" style="margin:0">Set checklist</span>${setSelect()}</div>
    ${check}
    <div class="sec"><h2>Your ${M.title.toLowerCase()}</h2><p class="sub">${n ? 'From every set' : `You haven’t added any ${M.title.toLowerCase()} yet.`}</p></div>
    ${mine.length ? `<div class="pd-cards">${mine.map(c => cardTile(c, true)).join('')}</div>` : ''}
    <div class="acts pad"><a class="btn" href="#/pokedex/scan" data-scanmisc="${cat}">Scan a card</a><button class="btn ghost" data-tfind="${cat}">Find by name</button></div>
    <div class="acts pad" style="margin-top:2px"><button class="lnk" data-tmanual="${cat}">Card not in the database? Add it manually</button></div>`;
}

// ---------- all my cards ----------
function vCards() {
  const total = totalCards(), mons = counts().size;
  if (!S.cards.length) return `<section class="pd-hero"><p>Your cards</p><div class="big">0</div><div class="meta"><span>Scan a card to add it to your Pokédex</span></div></section>${syncRow()}
    <div class="empty">No cards yet.<br><br><a class="btn" href="#/pokedex/scan">Scan your first card</a></div>`;
  let list = [...S.cards], body = '';
  if (ui.sort === 'recent' || ui.sort === 'value') {
    if (ui.sort === 'value') list.sort((a, b) => ((inrOf(b) ?? -1) * b.qty) - ((inrOf(a) ?? -1) * a.qty) || b.added - a.added); else list.sort((a, b) => b.added - a.added);
    body = `<div class="pd-cards">${list.map(c => cardTile(c, true)).join('')}</div>`;
  }
  else {
    const key = ui.sort === 'dex' ? c => (c.dex.length ? Math.min(...c.dex) : 1e6 + (catOf(c) === 'energy' ? 1 : 0)) : c => c.set || 'Other';
    const groups = new Map();
    for (const c of list) { const k = key(c); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    const ks = [...groups.keys()].sort((a, b) => (typeof a === 'number' ? a - b : String(a).localeCompare(b)));
    body = ks.map(k => `<section class="pd-grp"><h3>${ui.sort === 'dex' ? (k >= 1e6 ? `<a href="#/pokedex/misc/${k > 1e6 ? 'energy' : 'trainer'}">${k > 1e6 ? 'Energy cards' : 'Trainer cards'}</a>` : `<a href="#/pokedex/mon/${k}">${no4(k)} ${esc(mon(k)?.n || '')}</a>`) : esc(k)}</h3><div class="pd-cards">${groups.get(k).sort((a, b) => String(a.num).localeCompare(String(b.num), undefined, { numeric: true })).map(c => cardTile(c, true)).join('')}</div></section>`).join('');
  }
  return `<section class="pd-hero"><p>Your cards</p><div class="big num">${fmt(total)}</div>
      <div class="meta"><span>${fmt(S.cards.length)} different</span><span>${fmt(mons)} Pokémon caught</span></div>
      <p class="pd-value" id="pdValue">${valueText()}</p></section>${syncRow()}
    <div class="pd-tools"><input class="fld" type="search" id="pdCQ" placeholder="Search cards or sets" value="${esc(ui.cq)}" autocomplete="off">
      <div class="pd-ddrow"><label class="pd-dd">${ISORT}<select id="pdCSort" aria-label="Sort">${Object.entries(CSORT).map(([k, v]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div></div>
    <div id="pdCList">${body}</div><div class="empty" id="pdNone" hidden>No cards match that search.</div>
    <div class="acts pad" style="margin-top:20px"><button class="btn ghost" data-pdbackup="1">Download a backup of your cards</button></div>
    <p class="note" style="text-align:center;margin:6px 16px 0">A JSON file of your whole collection. To restore it, use Settings → Restore.</p>`;
}
function filterCards(el) {
  const q = ui.cq.trim().toLowerCase(); let any = false;
  for (const t of el.querySelectorAll('.pd-card')) {
    const c = S.cards.find(x => x.id === t.dataset.card);
    const ok = !q || [c?.name, c?.set, c?.num, ...(c?.dex || []).map(d => mon(d)?.n)].some(v => String(v || '').toLowerCase().includes(q));
    t.hidden = !ok; if (ok) any = true;
  }
  for (const g of el.querySelectorAll('.pd-grp')) g.hidden = ![...g.querySelectorAll('.pd-card')].some(t => !t.hidden);
  const none = el.querySelector('#pdNone'); if (none) none.hidden = any || !q;
}

// ---------- card sheet ----------
function priceBox(c) {
  const pr = prices()[c.tcg], p = pick(pr, c.finish);
  if (!pr) return '<p class="sub">Getting the market price…</p>';
  if (!p) return '<p class="sub">No market price for this card yet.</p>';
  const when = d => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
  const tp = pr.tp?.[PFIN[c.finish]], cm = c.finish === 'reverse' ? pr.cm?.holo : pr.cm?.trend;
  return `<div class="pd-pbig"><small>Market price${c.finish && c.finish !== 'normal' ? ' · ' + FINISH[c.finish] : ''}</small><b>${money(p)}</b>${c.qty > 1 && toINR(p) != null ? `<span>${c.qty} copies ≈ ₹${Math.round(toINR(p) * c.qty).toLocaleString('en-IN')}</span>` : ''}</div>
    <p class="note" style="margin:6px 0 0">${[tp ? `TCGplayer (US) $${tp.toFixed(2)}` : '', cm ? `Cardmarket (EU) €${cm.toFixed(2)}` : ''].filter(Boolean).join(' · ')}${(pr.tp?.at || pr.cm?.at) ? ' · updated ' + when(pr.tp?.at || pr.cm?.at) : ''}. Estimates converted to rupees; prices in India can differ.</p>`;
}
function cardSheet(id) {
  const c = S.cards.find(x => x.id === id); if (!c) return;
  if (c.tcg && !prices()[c.tcg]) refreshPrices().then(() => { const b = document.getElementById('cPrice'); if (b) b.innerHTML = priceBox(c); });
  const big = cardImg(c, 'high');
  const rows = [['Set', c.set], ['Number', numText(c)], ['Rarity', c.rarity], ['Finish', FINISH[c.finish]], ['Pokédex', c.dex.length ? c.dex.map(d => no4(d) + ' ' + (mon(d)?.n || '')).join(', ') : MISC[catOf(c)].one], ['Added', new Date(c.added).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })]].filter(r => r[1]);
  const onMon = ctx.route.view === 'mon';
  ctx.sheet.open(`<div class="pd-sheetcard">${pic(big, c.name, c.dex[0], false)}</div>
    ${!c.img ? `<div class="acts" style="margin:-4px 0 10px"><label class="btn ghost">${c.photo ? 'Change photo' : 'Add your photo'}<input type="file" accept="image/*" id="cPhoto" hidden></label></div>` : ''}
    <h3>${esc(c.name)}</h3>
    ${c.tcg ? `<div class="pd-pricebox" id="cPrice">${priceBox(c)}</div>` : ''}
    <div class="rows" style="margin:0">${rows.map(([a, b]) => `<div class="row"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('')}
      <div class="row"><span>Copies</span><span class="pd-step"><button type="button" class="ib" data-q="-1" aria-label="One fewer">−</button><b class="num" id="cQty">${c.qty}</b><button type="button" class="ib" data-q="1" aria-label="One more">+</button></span></div></div>
    ${!onMon ? `<div class="chips" style="margin-top:14px">${c.dex.length ? c.dex.map(d => `<a class="chip pd-chipl" href="#/pokedex/mon/${d}">See ${esc(mon(d)?.n || no4(d))} in the Pokédex</a>`).join('') : ctx.route.view !== 'misc' ? `<a class="chip pd-chipl" href="#/pokedex/misc/${catOf(c)}">See all ${MISC[catOf(c)].title.toLowerCase()}</a>` : ''}</div>` : ''}
    <div class="acts"><button class="btn danger" id="cDel">Remove</button><button class="btn" id="cDone">Done</button></div>`, p => {
    p.onchange = async e => {
      if (e.target.id !== 'cPhoto' || !e.target.files[0]) return;
      try { c.photo = scan.thumb(await scan.fileToCanvas(e.target.files[0])); save(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Photo added'); }
      catch (err) { ctx.toast('Couldn’t open that photo'); }
    };
    p.onclick = e => {
      const q = e.target.closest('[data-q]');
      if (q) {
        c.qty = Math.max(1, c.qty + +q.dataset.q); save();
        p.querySelector('#cQty').textContent = c.qty;
        const pb = p.querySelector('#cPrice'); if (pb) pb.innerHTML = priceBox(c);
        document.querySelectorAll(`[data-card="${CSS.escape(c.id)}"] .pd-cq`).forEach(b => { b.hidden = c.qty < 2; b.textContent = '×' + c.qty; });
      }
      if (e.target.closest('#cDone')) { ctx.sheet.close(); ctx.refresh(); }
      if (e.target.closest('#cDel')) {
        const before = JSON.stringify(S.cards);
        S.cards = S.cards.filter(x => x.id !== c.id); save(); ctx.sheet.close(); ctx.refresh();
        ctx.toast(c.name + ' removed', () => { S.cards = JSON.parse(before); save(); ctx.refresh(); });
      }
      if (e.target.closest('.pd-chipl')) ctx.sheet.close();
    };
  });
}

// ---------- scanner ----------
const scanView = () => ctx.route.app === 'pokedex' && ctx.route.view === 'scan';
function vScan() {
  if (sc.step === 'read') return `<div class="pd-readw"><div class="pd-shot${sc.strip ? ' wide' : ''}"><img src="${sc.shot}" alt=""><i class="pd-line"></i></div>
      <p class="pd-stepmsg" id="pdStep">${esc(sc.msg || 'Reading the card…')}</p>
      <div class="acts pad"><button class="btn ghost" id="pdCancel">Cancel</button></div></div>`;
  if (sc.step === 'pick') return pickHTML();
  if (sc.step === 'nf') return `<div class="pd-nocam">
      ${sc.shot ? `<div class="pd-shot wide"><img src="${sc.shot}" alt=""></div>` : `<span class="pd-big">${I.scan}</span>`}
      <h3>${esc(sc.nfTitle)}</h3><p class="sub">${esc(sc.nfMsg)}</p>
      <button class="btn wide" id="pdManual">Add it manually</button>
      <button class="btn ghost wide" id="pdNumMode">Try again</button>
      <button class="lnk" id="pdAgain">${sc.back ? 'Cancel' : 'Scan a whole card instead'}</button></div>`;
  const last = sc.last;
  if (sc.camErr) return `<div class="pd-nocam">
      <span class="pd-big">${I.scan}</span>
      <h3>${esc(sc.camErr)}</h3>
      <p class="sub">You can take a photo of the card instead, or look it up by the Pokémon’s name.</p>
      <label class="btn wide">Take a photo<input type="file" accept="image/*" capture="environment" id="pdFile" hidden></label>
      <label class="btn ghost wide">Choose a photo<input type="file" accept="image/*" id="pdFile2" hidden></label>
      <button class="btn ghost wide" id="pdType">Find by name</button>
      ${sc.camErr !== CAM_NONE ? '<button class="lnk" id="pdRetry">Try the camera again</button>' : ''}
    </div>${lastHTML(last)}`;
  const num = sc.mode === 'num';
  return `<div class="pd-cam" id="pdCam">
      <video id="pdVid" playsinline muted autoplay></video>
      <div class="pd-frame${num ? ' num' : ''}" id="pdFrame"><i></i><i></i><i></i><i></i></div>
      <div class="pd-mode"><button data-mode="card" aria-pressed="${!num}">Whole card</button><button data-mode="num" aria-pressed="${num}">Number only</button></div>
      <p class="pd-hint">${sc.camOn ? (num ? HINT_NUM : HINT) : 'Starting camera…'}</p>
      <button class="ib pd-torch" id="pdTorch" aria-label="Torch" hidden>${I.torch}</button>
    </div>
    <div class="pd-shoot">
      <label class="lnk">Upload photo<input type="file" accept="image/*" id="pdFile2" hidden></label>
      <button class="pd-shutter" id="pdSnap" aria-label="Scan this card"><i></i></button>
      <button class="lnk" id="pdType">Find by name</button>
    </div>${lastHTML(last)}`;
}
const lastHTML = c => c ? `<a class="banner pd-last" href="${c.dex.length ? '#/pokedex/mon/' + c.dex[0] : '#/pokedex/misc/' + catOf(c)}">${cardImg(c) ? `<img src="${esc(cardImg(c))}" alt="">` : ''}<span><b>Added ${esc(c.name)}</b><br><small>${esc(cardSub(c) || 'to your Pokédex')}</small></span><span class="lnk">View</span></a>` : '';
const HINT = 'Fill the frame with the card, avoid glare, then tap the button';
const HINT_NUM = 'Hold the bottom of the card close so the number, like 223/197, fills the box';
const CAM_NONE = 'This phone or browser can’t use the camera here';

function pickHTML() {
  const p = sc.dex ? mon(sc.dex) : null;
  const head = sc.manual && !p ? `<div class="pd-found"><div><b>Which Pokémon is on the card?</b><small>Type its name or Pokédex number.</small></div></div>` : `<div class="pd-found">${sc.shot && !sc.strip ? `<img class="pd-mini" src="${sc.shot}" alt="">` : ''}
      ${p ? `<img class="pd-spr" src="${sprite(sc.dex)}" alt="" crossorigin="anonymous"><div><small>${sc.shot ? 'Looks like' : 'Cards of'}</small><b>${esc(p.n)}</b><span class="num">${no4(sc.dex)}</span></div>` : `<div><b>${sc.shot ? (sc.cands?.length ? 'Not sure which Pokémon' : 'Couldn’t read the name') : 'Which Pokémon?'}</b><small>${sc.shot ? (sc.cands?.length ? 'Pick it below or type its name.' : 'Type the Pokémon on the card.') : 'Type its name or number.'}</small></div>`}
      ${p ? '<button class="lnk" id="pdChange">Change</button>' : ''}</div>`;
  const cands = (sc.cands || []).filter(c => c.dex !== sc.dex).slice(0, 6);
  const guess = !p && cands.length ? `<p class="note">Is it one of these?</p><div class="pd-guess">${cands.map(c => `<button class="pd-evo" data-pick="${c.dex}"><img src="${sprite(c.dex)}" alt="" width="96" height="96" crossorigin="anonymous"><b>${esc(mon(c.dex).n)}</b></button>`).join('')}</div><p class="note">Or type its name:</p>` : '';
  if (sc.trainer) return trainerHTML();
  if (!p && sc.hits?.length) return `<div class="pd-found"><div><b>${sc.hits.length > 1 ? 'Which card is yours?' : esc(sc.hits[0].name)}</b><small>Card ${esc(sc.num)}/${sc.total}</small></div></div>` + `<p class="note">${sc.hits.length > 1 ? `Cards numbered ${esc(sc.num)}/${sc.total}. Which one is yours?` : `Card ${esc(sc.num)}/${sc.total}`}</p><div class="pd-cgrid">${sc.hits.map(c => `<button class="pd-ct" data-tcg="${esc(c.id)}">${pic(c.image && scan.img(c.image), c.name, c.dex)}<b>${esc(c.name)}</b><small>${esc(c.setName)} · ${esc(c.localId)}/${c.official}</small></button>`).join('')}</div>
    <div class="acts pad"><button class="lnk" id="pdAgain">${sc.back ? 'Cancel' : 'Scan another card'}</button></div>`;
  const tip = !p && sc.shot && !sc.strip && !sc.manual ? `<div class="banner pd-tip"><span><b>Shiny or full-art card?</b><br><small>Scan just the number at the bottom instead. It finds the exact card.</small></span><button class="btn" id="pdNumMode">Scan number</button></div>` : '';
  if (!p || sc.changing) return head + tip + guess + `<div class="pad"><input class="fld" id="pdName" placeholder="Pokémon name or number" autocomplete="off" value="${esc(sc.nameQ || '')}"><div id="pdSugg" class="pd-sugg">${suggHTML(sc.nameQ || '')}</div></div>
    <div class="acts pad"><button class="btn ghost" id="pdAgain">${sc.back ? 'Cancel' : 'Scan again'}</button></div>
    <div class="acts pad" style="margin-top:2px"><button class="lnk" data-tfind="trainer">It’s a Trainer or Energy card</button></div>`;
  let body;
  if (sc.err) body = `<div class="empty">${esc(sc.err)}<br><br><button class="btn ghost" id="pdRetryNet">Try again</button></div>`;
  else if (!sc.results) body = `<div class="empty pd-loading">Finding ${esc(p.n)} cards…</div>`;
  else if (!sc.results.length) body = `<div class="empty">No ${esc(p.n)} cards found in the card database.</div>`;
  else body = `<div class="pd-cgrid" id="pdRes">${sc.results.map(c => `<button class="pd-ct${c.score >= 3 ? ' best' : ''}" data-tcg="${esc(c.id)}" data-num="${esc(scan.normNum(c.localId))}">
      ${c.score >= 3 ? '<span class="pd-rib">Best match</span>' : c.score >= 2 ? '<span class="pd-rib alt">Same number</span>' : ''}
      ${pic(c.image && scan.img(c.image), c.name, sc.dex)}
      <b>${esc(c.setName)}</b><small>${esc(c.name)} · ${esc(c.localId)}${c.official ? '/' + c.official : ''}</small></button>`).join('')}</div>
`;
  return head + `<div class="pd-numrow pad"><label for="pdNum">Card number</label><input class="fld" id="pdNum" value="${esc(sc.num || '')}" placeholder="e.g. 223" autocomplete="off" inputmode="text">${sc.total ? `<span>/ ${sc.total}</span>` : ''}</div>
    <p class="note" id="pdNumNote"></p>
    ${body}
    <div class="acts pad"><button class="btn ghost" id="pdOwn">Not listed? Add it manually</button></div>
    <div class="acts pad" style="margin-top:4px"><button class="lnk" id="pdAgain">${sc.back ? 'Cancel' : 'Scan another card'}</button></div>`;
}
// Find a Trainer or Energy card by its name.
let tTimer = 0;
function trainerHTML() {
  return `<div class="pd-found"><div><b>Trainer or Energy card</b><small>Search by the card’s name, like Arven, Rare Candy or Fire Energy.</small></div></div>
    <div class="pad"><input class="fld" id="pdTName" placeholder="Card name" autocomplete="off" value="${esc(sc.tq || '')}"></div>
    <div id="pdTRes">${tResHTML()}</div>
    <div class="acts pad"><button class="btn ghost" data-tmanual="${sc.trainer === 'energy' ? 'energy' : 'trainer'}">Not listed? Add it manually</button></div>
    <div class="acts pad" style="margin-top:4px"><button class="lnk" id="pdAgain">${sc.back ? 'Cancel' : 'Scan a card instead'}</button></div>`;
}
function tResHTML() {
  if (!sc.tq || sc.tq.trim().length < 3) return '<p class="note">Type at least 3 letters.</p>';
  if (sc.tres === 'loading') return '<div class="empty pd-loading">Searching…</div>';
  if (sc.tres === 'error') return '<div class="empty">Couldn’t reach the card database. Check your internet and try again.</div>';
  if (!sc.hits?.length) return `<div class="empty">No Trainer or Energy cards called “${esc(sc.tq.trim())}”.</div>`;
  return `<p class="note">${sc.hits.length} card${sc.hits.length > 1 ? 's' : ''}, newest sets first. Tap yours.</p><div class="pd-cgrid">${sc.hits.map(c => `<button class="pd-ct" data-tcg="${esc(c.id)}">${pic(c.image && scan.img(c.image), c.name, 0)}<b>${esc(c.name)}</b><small>${esc(c.setName)} · ${esc(c.localId)}${c.official ? '/' + c.official : ''}</small></button>`).join('')}</div>`;
}
function searchTrainers() {
  clearTimeout(tTimer);
  const q = (sc.tq || '').trim(), box = () => document.getElementById('pdTRes');
  if (q.length < 3) { sc.hits = []; sc.tres = null; if (box()) box().innerHTML = tResHTML(); return; }
  sc.tres = 'loading'; if (box()) box().innerHTML = tResHTML();
  tTimer = setTimeout(async () => {
    try {
      const [list, sets] = await Promise.all([scan.tcgFind(q), scan.tcgSets(ctx.store).catch(() => [])]);
      if ((sc.tq || '').trim() !== q) return;
      const byId = new Map(sets.map((x, i) => [x.id, { ...x, i }]));
      sc.hits = list.filter(c => !dexOfName(c.name)).map(c => { const sid = scan.setIdOf(c), st = byId.get(sid); return { ...c, sid, setName: st?.name || sid, official: st?.official || null, ord: st?.i ?? -1, cat: guessCat(c.name) }; })
        .filter(c => !scan.isPocket(c.sid)).sort((a, b) => b.ord - a.ord).slice(0, 120);
      sc.tres = 'ok';
    } catch (e) { if ((sc.tq || '').trim() === q) sc.tres = 'error'; }
    if (box()) box().innerHTML = tResHTML();
  }, 400);
}

function suggHTML(q) {
  q = q.trim(); if (!q) return '';
  const k = scan.nkey(q), n = q.replace(/^#/, '').replace(/^0+/, '');
  const hits = [];
  DEX.forEach((p, i) => { const key = scan.nkey(p.n); const r = key.startsWith(k) ? 0 : key.includes(k) ? 1 : /^\d+$/.test(n) && String(i + 1).startsWith(n) ? 2 : -1; if (r >= 0 && (k || r === 2)) hits.push([r, i + 1]); });
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return hits.slice(0, 8).map(([, id]) => `<button class="item" data-pick="${id}"><img src="${sprite(id)}" alt="" width="48" height="48" crossorigin="anonymous"><span class="t"><b>${esc(mon(id).n)}</b><small>${no4(id)}</small></span></button>`).join('') || '<p class="note">No Pokémon with that name.</p>';
}
function filterNum(el) {
  const n = scan.normNum(sc.num?.trim()), tiles = [...el.querySelectorAll('.pd-ct')];
  const any = !n || tiles.some(t => t.dataset.num === n);
  for (const t of tiles) t.hidden = any && !!n && t.dataset.num !== n;
  const note = el.querySelector('#pdNumNote'), p = sc.dex && mon(sc.dex);
  if (note && p && tiles.length) note.textContent = !n ? `${tiles.length} ${p.n} cards, including special and full arts. Type the number printed at the bottom of your card to jump to it.`
    : any ? `Showing ${p.n} cards numbered ${sc.num.trim()}. Clear the number to see all ${tiles.length}.` : `No ${p.n} card numbered ${sc.num.trim()}, so all ${tiles.length} are shown.`;
}

async function startCam(el) {
  const v = el.querySelector('#pdVid'); if (!v) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { sc.camErr = CAM_NONE; return ctx.refresh(); }
  try {
    const st = await scan.startCamera(v);
    if (!scanView() || sc.step !== 'camera' || !v.isConnected) { scan.stopCamera(); return; }
    sc.camOn = true; const h = el.querySelector('.pd-hint'); if (h) h.textContent = sc.mode === 'num' ? HINT_NUM : HINT;
    const track = st.getVideoTracks()[0];
    if (track?.getCapabilities?.().torch) { const b = el.querySelector('#pdTorch'); b.hidden = false; let on = false; b.onclick = () => { on = !on; track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}); b.classList.toggle('on', on); }; }
    scan.warmUp(); // load the card reader while the card is lined up
  } catch (e) {
    scan.stopCamera();
    sc.camErr = e?.name === 'NotAllowedError' ? 'Camera permission is off' : e?.name === 'NotFoundError' || e?.message === 'nocam' ? CAM_NONE : 'The camera couldn’t start';
    if (scanView()) ctx.refresh();
  }
}

async function read(canvas) {
  scan.stopCamera();
  const tok = sc.tok = ++TOK;
  sc = { ...sc, step: 'read', shot: canvas.toDataURL('image/jpeg', 0.8), canvas, msg: '', camOn: false, last: null, strip: false };
  ctx.refresh();
  let r = null;
  try {
    r = await scan.readCard(canvas, IDX, m => { sc.msg = m; const s = document.getElementById('pdStep'); if (s && sc.tok === tok) s.textContent = m; });
  } catch (e) {
    if (sc.tok !== tok) return;
    ctx.toast(e.message === 'offline' ? 'The card reader needs internet the first time. Pick the Pokémon instead.' : 'Couldn’t read the card. Pick the Pokémon instead.');
  }
  if (sc.tok !== tok || !scanView()) return;
  const extra = { num: r?.num || '', total: r?.total || null, cands: r?.cands || [] };
  // The number and set size (e.g. 223/197) find the exact card even when the name can't be read.
  if (r?.num && r?.total) {
    sc.msg = 'Looking up card ' + r.num + '/' + r.total + '…'; const s = document.getElementById('pdStep'); if (s) s.textContent = sc.msg;
    const hits = (await scan.tcgByNumber(ctx.store, r.num, r.total).catch(() => [])).map(h => ({ ...h, dex: dexOfName(h.name) })).filter(h => h.dex);
    if (sc.tok !== tok || !scanView()) return;
    const named = hits.find(h => extra.cands.some(c => c.dex === h.dex)) || (hits.length === 1 || !extra.cands.length ? hits[0] : null);
    if (named) return openPick(named.dex, extra);
  }
  if (r?.dex && r.score >= 0.8) return openPick(r.dex, extra);
  openPick(null, extra);
}
// The Pokémon a card is of, from its name: "Charizard ex" → 6, "Alolan Raichu" → 26 (longest name that fits).
let NW = null;
function dexOfName(name) {
  NW ||= DEX.map(p => scan.nwords(p.n));
  const w = scan.nwords(name); let best = 0;
  NW.forEach((k, i) => { if (w.includes(k) && (!best || k.length > NW[best - 1].length)) best = i + 1; });
  return best;
}
async function readNum(canvas) {
  scan.stopCamera();
  const tok = sc.tok = ++TOK;
  sc = { ...sc, step: 'read', shot: canvas.toDataURL('image/jpeg', 0.8), canvas: null, msg: '', camOn: false, last: null, strip: true };
  ctx.refresh();
  const say = m => { sc.msg = m; const s = document.getElementById('pdStep'); if (s && sc.tok === tok) s.textContent = m; };
  let r = null;
  try { r = await scan.readNumber(canvas, say); } catch (e) { r = null; }
  if (sc.tok !== tok || !scanView()) return;
  const back = (msg, title) => { sc = { ...sc, step: 'nf', nfTitle: title, nfMsg: msg, num: r?.num || '', total: r?.total || null }; ctx.refresh(); };
  if (!r) return back('Hold it a little closer and steady, then try again.', 'Couldn’t read the number');
  if (!r.total) return back(`Read “${r.num}” but not the set size after the slash. Try again with the whole number in the box.`, 'Only part of the number was read');
  say(`Looking up card ${r.num}/${r.total}…`);
  let hits;
  try { hits = (await scan.tcgByNumber(ctx.store, r.num, r.total)).map(h => ({ ...h, dex: dexOfName(h.name) })); }
  catch (e) { if (sc.tok === tok) back('Check your internet and try again.', 'Couldn’t reach the card database'); return; }
  if (sc.tok !== tok || !scanView()) return;
  if (!hits.length) return back('Japanese and other Asian-language cards use their own numbers, so they aren’t in the card database. You can add it yourself.', `No card numbered ${r.num}/${r.total}`);
  const mons = hits.filter(h => h.dex);
  if (mons.length === hits.length && (mons.length === 1 || new Set(mons.map(h => h.dex)).size === 1)) return openPick(mons[0].dex, { num: r.num, total: r.total, cands: [] });
  openPick(null, { num: r.num, total: r.total, cands: [], hits }); // several cards, or a Trainer/Energy card: pick it
  if (hits.length === 1) addTcg(hits[0]);
}
function openPick(dex, extra = {}, quiet) {
  sc = { ...sc, step: 'pick', dex, results: null, err: '', changing: false, nameQ: '', hits: null, ...extra };
  if (dex) loadCards();
  if (!quiet) ctx.refresh();
}
async function loadCards() {
  const tok = sc.tok = ++TOK, dex = sc.dex;
  sc.results = null; sc.err = '';
  try {
    const [list, sets] = await Promise.all([scan.tcgSearch(mon(dex).n), scan.tcgSets(ctx.store).catch(() => [])]);
    if (sc.tok !== tok) return;
    const order = new Map(sets.map((s, i) => [s.id, i])), byId = new Map(sets.map(s => [s.id, s]));
    const n = sc.num ? scan.normNum(sc.num) : '';
    sc.results = list.map(c => {
      const sid = scan.setIdOf(c), s = byId.get(sid), nm = !!n && scan.normNum(c.localId) === n, tm = !!sc.total && s?.official === sc.total;
      return { ...c, sid, setName: s?.name || sid, official: s?.official || null, score: (nm ? 2 : 0) + (nm && tm ? 2 : 0), ord: order.get(sid) ?? -1 };
    }).filter(c => !scan.isPocket(c.sid)) // leave out TCG Pocket (digital) sets
      .sort((a, b) => b.score - a.score || b.ord - a.ord);
  } catch (e) {
    if (sc.tok !== tok) return;
    sc.err = navigator.onLine === false ? 'You’re offline, so the card list can’t load. You can still add the card with your photo.' : 'Couldn’t reach the card database. Check your internet and try again, or add the card with your photo.';
  }
  if (sc.tok === tok && scanView() && sc.step === 'pick' && !ctx.sheet.isOpen) ctx.refresh();
}

function finishChips(variants, cur) {
  const has = Array.isArray(variants) ? k => variants.some(v => v.type === k) : k => variants[k];
  const opts = Object.keys(FINISH).filter(k => !variants || has(k));
  if (!opts.length) opts.push('normal');
  if (!opts.includes(cur)) cur = opts[0];
  return `<span class="lbl">Finish</span><div class="chips" id="aFin">${opts.map(k => `<button type="button" class="chip" data-fin="${k}" aria-pressed="${k === cur}">${FINISH[k]}</button>`).join('')}</div>`;
}
const stepper = `<span class="lbl">Copies</span><div class="pd-step big"><button type="button" class="ib" data-aq="-1" aria-label="One fewer">−</button><b class="num" id="aQty">1</b><button type="button" class="ib" data-aq="1" aria-label="One more">+</button></div>`;
function bindAdd(p, onSave) {
  let qty = 1;
  p.onclick = e => {
    const f = e.target.closest('[data-fin]'); if (f) p.querySelectorAll('[data-fin]').forEach(c => c.setAttribute('aria-pressed', c === f));
    const q = e.target.closest('[data-aq]'); if (q) { qty = Math.max(1, Math.min(99, qty + +q.dataset.aq)); p.querySelector('#aQty').textContent = qty; }
    if (e.target.closest('#aOk')) onSave({ qty, finish: p.querySelector('[data-fin][aria-pressed=true]')?.dataset.fin || 'normal' });
  };
}

// Picked a card from the database: show it, ask finish and copies, then save.
async function addTcg(brief) {
  const base = { tcg: brief.id, name: brief.name, set: brief.setName, setId: brief.sid, num: brief.localId, total: brief.official, img: brief.image || null };
  const draw = (full) => {
    const variants = full?.variants, dexIds = (full?.dexId || []).filter(d => d >= 1 && d <= DEX.length);
    const one = sc.dex || brief.dex, dex = dexIds.length ? dexIds : one ? [one] : [];
    const fcat = String(full?.category || '').toLowerCase();
    const cat = dex.length ? undefined : fcat === 'energy' ? 'energy' : fcat === 'trainer' ? 'trainer' : brief.cat || guessCat(brief.name);
    const info = { ...base, rarity: full?.rarity || '', dex, cat, set: full?.set?.name || base.set, total: full?.set?.cardCount?.official || base.total };
    if (full?.pricing) ctx.store.set('prices', { ...prices(), [brief.id]: { at: Date.now(), ...trimPricing(full.pricing) } });
    const worth = full ? money(pick(prices()[brief.id], sc.finish || (full.variants?.holo && !full.variants?.normal ? 'holo' : 'normal'))) : '';
    ctx.sheet.open(`<div class="pd-sheetcard">${info.img ? pic(scan.img(info.img, 'high'), info.name, dex[0], false) : sc.canvas ? `<img src="${sc.shot}" alt="">` : noPic(info.name, dex[0])}</div>
      ${!info.img && sc.canvas ? '<p class="sub" style="text-align:center">No picture in the card database, so your scan will be used.</p>' : ''}
      <h3>${esc(info.name)}</h3><p class="sub">${esc([info.set, numText(info), info.rarity].filter(Boolean).join(' · '))}</p>
      ${worth ? `<p class="pd-worth">Worth about <b>${worth}</b></p>` : ''}
      ${dex.length > 1 ? `<p class="sub">Counts for ${dex.map(d => esc(mon(d).n)).join(' and ')} in your Pokédex.</p>` : ''}
      ${cat ? `<p class="sub">Goes in Misc · ${MISC[cat].title}.</p>` : ''}
      ${full ? '' : '<p class="sub">Loading card details…</p>'}
      ${finishChips(variants, sc.finish)}${stepper}
      <div class="acts"><button class="btn ghost" data-close>Back</button><button class="btn" id="aOk">Add to Pokédex</button></div>`, p => bindAdd(p, o => addCard({ ...info, ...o })));
  };
  draw(null);
  try { const full = await scan.tcgCard(brief.id); if (ctx.sheet.isOpen && document.getElementById('aOk')) draw(full); } catch (e) {}
}
// Not in the database (or offline): save with the scan photo and what was typed.
function addOwn() {
  const p = sc.dex ? mon(sc.dex) : null, mcat = p ? null : (sc.cat || 'trainer');
  ctx.sheet.open(`<h3>${p ? `Add ${esc(p.n)} card` : 'Add a Trainer or Energy card'}</h3>
    ${p ? '' : `<span class="lbl">Kind</span><div class="chips" id="oCat">${Object.keys(MISC).map(k => `<button type="button" class="chip" data-ocat="${k}" aria-pressed="${k === mcat}">${MISC[k].one}</button>`).join('')}</div>`}
    ${sc.canvas ? `<div class="pd-sheetcard small"><img src="${sc.shot}" alt=""></div>` : `<div class="pd-sheetcard small" id="oPicWrap" hidden><img id="oPic" alt=""></div>
    <label class="btn ghost wide" style="margin-bottom:6px">Add a photo of the card (optional)<input type="file" accept="image/*" id="oPhoto" hidden></label>`}
    <label class="lbl" for="oN">Card name</label><input class="fld" id="oN" maxlength="60" value="${esc(p ? p.n : '')}" ${p ? '' : 'placeholder="e.g. Rare Candy" required'}>
    <label class="lbl" for="oS">Set (optional)</label><input class="fld" id="oS" maxlength="60" placeholder="e.g. Surging Sparks, or a Japanese set like sv3">
    <label class="lbl" for="oNum">Number (optional)</label><input class="fld" id="oNum" maxlength="20" placeholder="e.g. 025/191" value="${esc(sc.num ? sc.num + (sc.total ? '/' + sc.total : '') : '')}">
    ${finishChips(null, 'normal')}${stepper}
    <div class="acts"><button class="btn ghost" data-close>Back</button><button class="btn" id="aOk">Add to Pokédex</button></div>`, el => {
    let photo = sc.canvas ? scan.thumb(sc.canvas) : null;
    el.onchange = async e => {
      if (e.target.id !== 'oPhoto' || !e.target.files[0]) return;
      try { photo = scan.thumb(await scan.fileToCanvas(e.target.files[0])); el.querySelector('#oPic').src = photo; el.querySelector('#oPicWrap').hidden = false; }
      catch (err) { ctx.toast('Couldn’t open that photo'); }
    };
    bindAdd(el, o => {
      const [num, total] = el.querySelector('#oNum').value.trim().split('/').map(s => s.trim());
      const name = el.querySelector('#oN').value.trim() || p?.n;
      if (!name) { el.querySelector('#oN').focus(); return ctx.toast('Type the card’s name'); }
      const cat = p ? undefined : el.querySelector('[data-ocat][aria-pressed=true]')?.dataset.ocat || 'trainer';
      addCard({ tcg: null, name, set: el.querySelector('#oS').value.trim(), num: num || '', total: +total || null, img: null, photo, rarity: '', dex: p ? [sc.dex] : [], cat, ...o });
    });
    el.addEventListener('click', e => { const k = e.target.closest('[data-ocat]'); if (k) el.querySelectorAll('[data-ocat]').forEach(x => x.setAttribute('aria-pressed', x === k)); });
  });
}
function addCard(info) {
  ctx.sheet.close();
  const before = JSON.stringify(S.cards);
  let c = info.tcg && S.cards.find(x => x.tcg === info.tcg && x.finish === info.finish);
  if (c) c.qty += info.qty;
  else { if (!info.img && !info.photo && sc.canvas) info.photo = scan.thumb(sc.canvas);
    c = { id: uid(), tcg: info.tcg, name: info.name, dex: info.dex, set: info.set || '', setId: info.setId || '', num: info.num || '', total: info.total || null, rarity: info.rarity || '', img: info.img || null, photo: info.photo || null, finish: info.finish, qty: info.qty, added: Date.now() }; if (info.cat) c.cat = info.cat; S.cards.push(c); }
  save();
  const back = sc.back;
  sc = { step: 'camera', last: c };
  ctx.toast(c.qty > info.qty ? `${c.name} · you now have ${c.qty}` : `${c.name} added to your Pokédex`, () => { S.cards = JSON.parse(before); save(); sc.last = null; ctx.refresh(); });
  if (back) ctx.go(back); else ctx.refresh();
}

function bindScan(el) {
  if (sc.step === 'camera' && !sc.camErr) startCam(el);
  if (sc.step === 'pick' && sc.results) filterNum(el);
  el.onclick = e => {
    const t = e.target;
    if (t.closest('#pdSnap') || t.closest('#pdFrame')) {
      const c = scan.grabFrame(el.querySelector('#pdVid'), el.querySelector('#pdFrame'));
      if (!c) return ctx.toast('The camera isn’t ready yet');
      if (sc.mode === 'num') readNum(c); else read(c);
    }
    if (t.closest('#pdCancel') || t.closest('#pdAgain')) { const back = sc.back, mode = sc.mode; ++TOK; sc = { step: 'camera', mode }; if (back) ctx.go(back); else ctx.refresh(); }
    const md = t.closest('[data-mode]'); if (md) { sc.mode = md.dataset.mode; ctx.refresh(); return; }
    if (t.closest('#pdNumMode')) { const back = sc.back; ++TOK; sc = { step: 'camera', mode: 'num', back }; ctx.refresh(); return; }
    if (t.closest('#pdType')) openPick(null, { shot: null, canvas: null, num: '', total: null });
    if (t.closest('#pdRetry')) { sc.camErr = ''; ctx.refresh(); }
    if (t.closest('#pdChange')) { sc.changing = true; ctx.refresh(); setTimeout(() => document.getElementById('pdName')?.focus(), 50); }
    const pk = t.closest('[data-pick]'); if (pk) { if (sc.manual) { sc.dex = +pk.dataset.pick; addOwn(); } else openPick(+pk.dataset.pick); }
    if (t.closest('#pdManual')) { sc.manual = true; openPick(null, { cands: sc.cands || [], hits: null }); }
    if (t.closest('#pdRetryNet')) { loadCards(); ctx.refresh(); }
    const tf = t.closest('[data-tfind]'); if (tf) { sc = { ...sc, step: 'pick', trainer: tf.dataset.tfind, hits: [], tres: null, tq: sc.tq || '' }; ctx.refresh(); setTimeout(() => document.getElementById('pdTName')?.focus(), 60); return; }
    const tm = t.closest('[data-tmanual]'); if (tm) { sc.dex = null; sc.cat = tm.dataset.tmanual; addOwn(); return; }
    const ct = t.closest('[data-tcg]'); if (ct) addTcg((sc.results || []).find(r => r.id === ct.dataset.tcg) || (sc.hits || []).find(r => r.id === ct.dataset.tcg));
    if (t.closest('#pdOwn')) addOwn();
  };
  el.oninput = e => {
    if (e.target.id === 'pdName') { sc.nameQ = e.target.value; el.querySelector('#pdSugg').innerHTML = suggHTML(sc.nameQ); }
    if (e.target.id === 'pdNum') { sc.num = e.target.value; filterNum(el); }
    if (e.target.id === 'pdTName') { sc.tq = e.target.value; searchTrainers(); }
  };
  el.onkeydown = e => { if (e.target.id === 'pdName' && e.key === 'Enter') el.querySelector('[data-pick]')?.click(); };
  el.onchange = async e => {
    if ((e.target.id === 'pdFile' || e.target.id === 'pdFile2') && e.target.files[0]) {
      try { read(await scan.fileToCanvas(e.target.files[0])); } catch (err) { ctx.toast('Couldn’t open that photo'); }
    }
  };
  if (sc.step === 'pick' && (!sc.dex || sc.changing)) setTimeout(() => { const f = document.getElementById('pdName'); if (f && !f.value) f.focus(); }, 60);
}

// ---------- module ----------
export default {
  id: 'pokedex',
  name: 'Pokédex',
  desc: 'Pokémon card collection',
  icon: I.app,
  css: 'apps/pokedex/pokedex.css',
  tabs: [
    { id: 'dex', label: 'Pokédex', icon: I.dex },
    { id: 'scan', label: 'Scan', icon: I.scan, primary: true },
    { id: 'cards', label: 'My cards', icon: I.cards },
  ],
  views: { mon: 'dex', misc: 'dex' },

  async init(c) {
    ctx = c;
    const d = ctx.store.get('data');
    S = d && Array.isArray(d.cards) ? d : blank();
    S.gone ||= {};
    // Data that didn't come from this phone's last run (a restored backup) can't be trusted as "confirmed online".
    let mark = null; try { mark = localStorage.getItem(MARK); } catch (e) {}
    if (!mark || S.syncMark !== mark) for (const c of S.cards) { delete c.cl; delete c.pushed; }
    S.syncMark = uid(); try { localStorage.setItem(MARK, S.syncMark); } catch (e) {}
    stopSync(); persist();
    if (!hooked) {
      hooked = true;
      ctx.cloud.onChange(() => { if (S) { checkCloud(); showSync(); } });
      document.addEventListener('error', e => {
        const t = e.target;
        if (t.tagName === 'IMG' && t.classList.contains('pd-cimg')) t.outerHTML = noPic(t.dataset.name || '', +t.dataset.dex || 0);
      }, true);
      addEventListener('hashchange', () => { if (!location.hash.startsWith('#/pokedex/scan')) { scan.stopCamera(); sc.camOn = false; } });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { scan.stopCamera(); sc.camOn = false; }
        else if (scanView() && sc.step === 'camera' && !sc.camErr && !ctx.sheet.isOpen) ctx.refresh();
      });
    }
    checkCloud();
    loadDex().catch(() => {});
  },

  // Settings → Restore with a Pokédex backup file: adds back every card in it (newer copies win, nothing is removed).
  importLegacy(obj) {
    if (obj?.app !== 'life-bot-pokedex' || !Array.isArray(obj.cards)) return false;
    const d = ctx.store.get('data'), T = d && Array.isArray(d.cards) ? d : blank();
    T.gone ||= {};
    for (const b of obj.cards) {
      if (!b?.id || !Array.isArray(b.dex) || typeof b.name !== 'string' || !(b.qty > 0)) continue;
      const c = { ...b }; for (const k of LOCAL_ONLY) delete c[k];
      const i = T.cards.findIndex(x => x.id === c.id);
      if (i < 0) T.cards.push(c); else if ((c.upd || 0) > (T.cards[i].upd || 0)) T.cards[i] = c;
      delete T.gone[c.id];
    }
    for (const c of T.cards) { delete c.cl; delete c.pushed; } // check everything against the online copy again
    T.ids = T.cards.map(c => c.id);
    ctx.store.set('data', T);
    return true;
  },

  onlineCopy: () => !!(ctx?.cloud.state.configured && ctx.cloud.state.user),
  async deleteOnline() {
    stopSync();
    let t; const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('offline')), 20000); });
    try { await Promise.race([online().delAll(), timeout]); } finally { clearTimeout(t); }
  },

  render(view, el) {
    if (view !== 'scan') scan.stopCamera();
    if (!DEX) {
      el.innerHTML = '<div class="boot">Loading the Pokédex…</div>';
      loadDex().then(() => { if (onApp()) ctx.refresh(); })
        .catch(() => { if (onApp()) el.innerHTML = '<div class="empty">Couldn’t load the Pokédex. Check your internet connection, then reopen the app.</div>'; });
      return;
    }
    if (view === 'scan') { el.innerHTML = vScan(); bindScan(el); return; }
    if (view !== 'dex' && !FX) FX = ctx.store.get('fx') || null;
    el.innerHTML = { dex: vDex, mon: vMon, cards: vCards, misc: vMisc }[view]();
    if (view === 'cards' || view === 'mon' || view === 'misc') refreshPrices();
    if (view === 'dex' && ui.q) filterDex(el);
    if (view === 'cards' && ui.cq) filterCards(el);
    el.onclick = e => {
      const t = e.target;
      const f = t.closest('[data-f]'); if (f) { ui.f = f.dataset.f; ctx.refresh(); }
      if (t.closest('[data-setretry]')) { setInfo.delete(ui.set); ctx.refresh(); }
      const ty = t.closest('[data-type]'); if (ty) { ui.type = ty.dataset.type; ctx.refresh(); }
      if (t.closest('#pdFBtn')) { ui.fOpen = !ui.fOpen; ctx.refresh(); }
      if (t.closest('[data-fdone]')) { ui.fOpen = false; ctx.refresh(); }
      if (t.closest('[data-fclear]')) { Object.assign(ui, { f: 'all', gen: 0, type: '', set: '' }); ctx.refresh(); }
      const un = t.closest('[data-unset]'); if (un) { ui[un.dataset.unset] = { f: 'all', gen: 0, type: '', set: '' }[un.dataset.unset]; ctx.refresh(); }
      const g = t.closest('[data-gen]'); if (g) { ui.gen = +g.dataset.gen; ctx.refresh(); }
      const so = t.closest('[data-sort]'); if (so) { ui.sort = so.dataset.sort; ctx.refresh(); }
      const cd = t.closest('[data-card]'); if (cd) cardSheet(cd.dataset.card);
      const sf = t.closest('[data-scanfor]'); if (sf) { sc = { step: 'camera', back: '#/pokedex/mon/' + sf.dataset.scanfor }; }
      const tf = t.closest('[data-tfind]'); if (tf) { sc = { step: 'pick', trainer: tf.dataset.tfind, hits: [], tres: null, tq: '', back: '#/pokedex/misc/' + tf.dataset.tfind }; ctx.go('#/pokedex/scan'); setTimeout(() => document.getElementById('pdTName')?.focus(), 120); }
      const tm = t.closest('[data-tmanual]'); if (tm) { sc = { step: 'camera', dex: null, cat: tm.dataset.tmanual, back: '#/pokedex/misc/' + tm.dataset.tmanual }; addOwn(); }
      const sm = t.closest('[data-scanmisc]'); if (sm) { sc = { step: 'camera', mode: 'num', back: '#/pokedex/misc/' + sm.dataset.scanmisc }; }
      const as = t.closest('[data-addset]'); if (as) { const b = setInfo.get(ui.set)?.misc && Object.values(setInfo.get(ui.set).misc).flat().find(x => x.id === as.dataset.addset); if (b) { sc = { step: 'camera', dex: null, back: location.hash }; addTcg(b); } }
      if (t.closest('[data-pdbackup]')) downloadBackup();
      const mf = t.closest('[data-manualfor]'); if (mf) { sc = { step: 'camera', dex: +mf.dataset.manualfor, back: '#/pokedex/mon/' + mf.dataset.manualfor }; addOwn(); }
      const ff = t.closest('[data-findfor]'); if (ff) { sc = { step: 'camera', back: '#/pokedex/mon/' + ff.dataset.findfor }; openPick(+ff.dataset.findfor, { num: '', total: null }, true); ctx.go('#/pokedex/scan'); }
    };
    el.onchange = e => {
      if (e.target.id === 'pdSet') { ui.set = e.target.value; ctx.refresh(); }
      if (e.target.id === 'pdSort') { ui.dsort = e.target.value; ctx.refresh(); }
      if (e.target.id === 'pdCSort') { ui.sort = e.target.value; ctx.refresh(); }
    };
    el.oninput = e => {
      if (e.target.id === 'pdQ') { ui.q = e.target.value; filterDex(el); }
      if (e.target.id === 'pdCQ') { ui.cq = e.target.value; filterCards(el); }
    };
  },

  summary() {
    if (!S) return {};
    const caught = counts().size, total = DEX?.length || 1025, n = totalCards();
    const recent = S.cards.filter(c => Date.now() - c.added < 7 * 864e5).length;
    return {
      label: 'Caught', value: fmt(caught) + ' / ' + fmt(total),
      sub: n ? `${fmt(n)} card${n > 1 ? 's' : ''} · ${pctText(caught, total)} of the Pokédex` : 'Scan a Pokémon card to start your Pokédex',
      note: recent ? `${recent} card${recent > 1 ? 's' : ''} added this week` : '',
      meter: caught / total * 100,
      quick: [{ label: '+ Scan a card', href: '#/pokedex/scan' }, { label: 'Pokédex', href: '#/pokedex/dex' }, ...(n ? [{ label: 'My cards', href: '#/pokedex/cards' }] : [])],
    };
  },
};
