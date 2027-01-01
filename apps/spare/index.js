// Spare: fixed monthly costs, income, expenses by category, savings history.
import { esc, uid, pad, today, curYM, ymAdd, ymLabel, daysIn, dayLabel, money, kmoney, num, initials } from '../../core/ui.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${d}</svg>`;
const I = {
  app: svg('<circle cx="12" cy="12" r="9"/><path d="M9 8h6M9 11h6M9 8c3 0 4 1.5 4 3s-1.5 3-4 3l4 3"/>'),
  month: svg('<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  fixed: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 6v12M6 12h12"/></svg>',
  insights: svg('<path d="M5 20V11M12 20V5M19 20v-6"/>'),
  gear: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
  prev: svg('<path d="M15 6l-6 6 6 6"/>'),
  next: svg('<path d="M9 6l6 6-6 6"/>'),
  team: svg('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.8.3 5 2.7 5 5.8"/>'),
};
// Savings jar: money put in is an expense in the special category 'jar' (so it comes out of this month's
// left to spend); money taken out is money in with category 'jarout'. The jar's balance is ins minus outs.
const JAR_IN = 'jar', JAR_OUT = 'jarout';
const isJar = e => e.cat === JAR_IN || e.cat === JAR_OUT;
const FTYPES = ['EMI', 'Loan', 'Rent', 'Insurance', 'Bills', 'Subscription', 'Other'];
const DCATS = ['Food & dining', 'Groceries', 'Transport', 'Shopping', 'Bills & utilities', 'Health', 'Entertainment', 'Travel', 'Personal care', 'Other'];
const OLD_KEY = 'spare.v1'; // the standalone Spare app's localStorage key (same github.io origin)
const MIGRATED = 'lifebot.migrated.spare'; // set once, so erasing data later doesn't re-import the old app
const migrated = () => { try { return localStorage.getItem(MIGRATED) === '1'; } catch (e) { return true; } };
const markMigrated = () => { try { localStorage.setItem(MIGRATED, '1'); } catch (e) {} };
const DIN = ['Payback', 'Refund', 'Cashback', 'Gift', 'Interest', 'Other income'];
const SALARY = { id: 'gs', name: 'Salary', income: true }; // money-in type that counts as income
const blank = () => ({ v: 1, cats: DCATS.map((n, i) => ({ id: 'c' + i, name: n })), inCats: [{ ...SALARY }, ...DIN.map((n, i) => ({ id: 'g' + i, name: n }))], fixed: [], months: {}, exp: [], incomeAsEntries: true });
// An entry with type 'in' is money coming back (payback, refund, cashback…); anything else is an expense.
const isIn = e => e.type === 'in';
const isIncomeCat = id => !!S.inCats?.find(c => c.id === id)?.income;
const isIncome = e => isIn(e) && isIncomeCat(e.cat);
const incomeCatId = () => (S.inCats.find(c => c.income) || S.inCats[0]).id;
const isSpare = d => d && Array.isArray(d.exp) && Array.isArray(d.fixed) && d.months && typeof d.months === 'object';

let S, ctx, ym = curYM(), selCat = null, lastView = 'month', cloudHooked = false;
const save = () => { syncShared(); ctx.store.set('data', S); };
const snap = () => JSON.stringify(S);
// After an undo, re-send every shared item (sets are idempotent), since the cloud may have changed meanwhile.
const undoTo = js => () => { S = JSON.parse(js); S.synced = {}; S.syncTeam = null; save(); ctx.refresh(); };

// ---------- sharing ----------
// Items marked vis:'shared' are mirrored to the team; S.synced remembers what was last sent.
const shareOn = () => !!ctx?.cloud?.sharing('spare');
function syncShared() {
  if (!shareOn()) return;
  const key = ctx.cloud.teamKey();
  if (S.syncTeam !== key) { S.synced = {}; S.syncTeam = key; }
  S.synced ||= {};
  const want = {};
  for (const e of S.exp) if (e.vis === 'shared') want['exp:' + e.id] = { amt: e.amt, date: e.date, cat: catName(e.cat), note: e.note || '', ...(isIn(e) ? { type: 'in' } : {}), ...(isIncome(e) ? { income: true } : {}) };
  for (const f of S.fixed) if (f.vis === 'shared') want['fixed:' + f.id] = { name: f.name, amt: f.amt, type: f.type, due: f.due || null };
  // Opt-in: share only each month's "left to spend" figure, nothing else.
  if (S.shareLeft) for (const k of months()) want['summary:' + k] = { left: Math.round(stats(k).saved) };
  for (const [k, d] of Object.entries(want)) { const sig = JSON.stringify(d); if (S.synced[k] !== sig) { const [kind, id] = k.split(':'); ctx.cloud.putItem('spare', kind, id, d); S.synced[k] = sig; } }
  for (const k of Object.keys(S.synced)) if (!want[k]) { const [kind, id] = k.split(':'); ctx.cloud.removeItem('spare', kind, id); delete S.synced[k]; }
  // Clean up copies of mine that the team still has but this phone no longer knows about (left behind when
  // Spare's data was lost, restored or re-entered with new ids). Only once this phone is in step with the
  // online save, so a phone that is still restoring never removes anything real.
  if (ctx.inStep?.() !== false) {
    const me = ctx.cloud.state.user?.uid;
    for (const i of ctx.cloud.items('spare')) {
      const k = i.kind + ':' + i.id;
      if (i.by === me && !want[k] && !removing.has(i._id)) { removing.add(i._id); ctx.cloud.removeItem('spare', i.kind, i.id)?.finally?.(() => setTimeout(() => removing.delete(i._id), 5000)); delete S.synced[k]; }
    }
  }
}
const removing = new Set();
// Before replacing all Spare data (sample, erase, import), take my shared items out of the team.
function unshareAll() { if (!shareOn()) return; for (const k of Object.keys(S.synced || {})) { const [kind, id] = k.split(':'); ctx.cloud.removeItem('spare', kind, id); } S.synced = {}; }
const teamName = () => ctx.cloud.state.team?.name || 'team';
const visPicker = cur => shareOn() ? `<span class="lbl">Who can see this</span><div class="chips sp-vis"><button type="button" class="chip" data-vis="private" aria-pressed="${cur !== 'shared'}">Only me</button><button type="button" class="chip" data-vis="shared" aria-pressed="${cur === 'shared'}">${I.team}Shared with ${esc(teamName())}</button></div>` : '';
const readVis = root => root.querySelector('[data-vis][aria-pressed=true]')?.dataset.vis;
const pickVis = (root, btn) => root.querySelectorAll('[data-vis]').forEach(c => c.setAttribute('aria-pressed', c === btn));
const shTag = x => x.vis === 'shared' ? ' · <span class="sp-sh">Shared</span>' : '';
let selVis = null;
const defaultVis = () => ctx.cloud.shareDefault?.() || 'private';
function commit(msg, before) { save(); ctx.refresh(); if (msg) ctx.toast(msg, before ? undoTo(before) : null); }

// Past months keep the fixed list they had; the current and future months follow the live list.
function freezePast() {
  const cm = curYM();
  for (const e of S.exp) { const k = e.date.slice(0, 7); if (!S.months[k]) S.months[k] = { income: 0 }; }
  for (const k in S.months) if (k < cm && !S.months[k].fixed) S.months[k].fixed = S.fixed.map(f => ({ ...f }));
}
const sum = a => a.reduce((s, x) => s + (+x.amt || 0), 0);
const fixedFor = k => (k < curYM() && S.months[k]?.fixed) || S.fixed;
const expFor = k => S.exp.filter(e => e.date.startsWith(k));
const catName = id => id === JAR_IN ? 'Savings jar' : id === JAR_OUT ? 'From savings jar' : (S.cats.find(c => c.id === id) || S.inCats?.find(c => c.id === id) || { name: 'Other' }).name;
const outFor = k => expFor(k).filter(e => !isIn(e));
const inFor = k => expFor(k).filter(isIn);

// Due dates: a fixed expense can have an optional day of the month (1–31) it's due on.
// Months with fewer days use their last day.
const ord = n => n + ([11, 12, 13].includes(n % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function nextDue(f) {
  if (!f.due) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const at = (y, m) => new Date(y, m, Math.min(f.due, new Date(y, m + 1, 0).getDate()));
  let d = at(t.getFullYear(), t.getMonth());
  if (d < t) d = at(t.getFullYear(), t.getMonth() + 1);
  return { d, days: Math.round((d - t) / 864e5) };
}
const whenText = n => n.days === 0 ? 'today' : n.days === 1 ? 'tomorrow' : n.d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' · in ' + n.days + ' days';
const upcoming = () => S.fixed.map(f => ({ f, n: nextDue(f) })).filter(x => x.n).sort((a, b) => a.n.days - b.n.days);
function stats(k) {
  const ins = inFor(k), income = (S.months[k]?.income || 0) + sum(ins.filter(isIncome)), gained = sum(ins.filter(e => !isIncome(e)));
  const fixed = sum(fixedFor(k)), spent = sum(outFor(k));
  return { income, fixed, spent, gained, spare: income + gained - fixed, saved: income + gained - fixed - spent };
}
function months() { const cm = curYM(), ks = Object.keys(S.months).filter(k => k <= cm && (S.months[k].income || expFor(k).length)); if (!ks.includes(cm)) ks.push(cm); return ks.sort().slice(-12); }

// ---------- savings jar ----------
const jarBal = () => S.exp.reduce((a, e) => a + (e.cat === JAR_IN ? e.amt : e.cat === JAR_OUT ? -e.amt : 0), 0);
function jarSVG(f) {
  // a glass jar that fills with coins up to f (0–1)
  const top = 30 + 74 * (1 - Math.min(1, f)), coins = [];
  for (let y = 100; y > top; y -= 9) for (let x = 0; x < 5; x++) { const cx = 30 + x * 11 + (Math.round(y / 9) % 2) * 5.5; if (cx < 84) coins.push(`<ellipse cx="${cx}" cy="${y}" rx="6" ry="3.4"/>`); }
  return `<svg class="sp-jar" viewBox="0 0 110 120" aria-hidden="true"><defs><clipPath id="spJc"><path d="M24 26h62v76a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10z"/></clipPath></defs>
    <g clip-path="url(#spJc)"><rect x="0" y="${top}" width="110" height="120" class="sp-jfill"/><g class="sp-coins">${coins.join('')}</g></g>
    <path d="M24 26h62v76a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10z" class="sp-jglass"/><rect x="30" y="14" width="50" height="12" rx="4" class="sp-jlid"/><path d="M32 40v52" class="sp-jshine"/></svg>`;
}
function jarCard() {
  const bal = jarBal(), goal = S.jar?.goal || 0, f = goal ? bal / goal : Math.min(1, bal / 10000);
  return `<button class="sp-jarcard" data-do="jar">${jarSVG(f)}<span class="t"><small>${esc(S.jar?.name || 'Savings jar')}</small><b class="num">${money(bal)}</b><small>${goal ? `${Math.round(Math.min(1, bal / goal) * 100)}% of ${money(goal)}${bal >= goal ? ' · goal reached 🎉' : ''}` : 'Tap to add money or set a goal'}</small></span></button>`;
}
function jarSheet() {
  const bal = jarBal(), hist = S.exp.filter(isJar).sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  ctx.sheet.open(`<h3>${esc(S.jar?.name || 'Savings jar')}</h3>
    <div class="sp-jarhd">${jarSVG(S.jar?.goal ? bal / S.jar.goal : Math.min(1, bal / 10000))}<div><b class="num">${money(bal)}</b><small>${S.jar?.goal ? 'of ' + money(S.jar.goal) : 'No goal yet'}</small></div></div>
    <p class="note" style="margin:8px 0 0">Money you add comes out of this month’s left to spend. Taking money out adds it back.</p>
    <div class="chips sp-jq">${[100, 500, 1000, 5000].map(n => `<button type="button" class="chip" data-jq="${n}">+ ${money(n)}</button>`).join('')}</div>
    <form id="jF" class="two" style="margin-top:10px"><input class="fld" id="jA" inputmode="decimal" placeholder="Other amount"><div class="sp-jbtns"><button class="btn" data-jdir="in">Add</button><button type="button" class="btn ghost" data-jdir="out" ${bal > 0 ? '' : 'disabled'}>Take out</button></div></form>
    <span class="lbl" style="margin-top:16px">Goal and name</span>
    <form id="jG" class="two"><input class="fld" id="jGoal" inputmode="decimal" placeholder="Goal, e.g. 50000" value="${S.jar?.goal || ''}"><input class="fld" id="jName" maxlength="30" placeholder="Savings jar" value="${esc(S.jar?.name || '')}"></form>
    <button class="btn ghost wide" id="jGs" style="margin-top:8px">Save goal</button>
    ${hist.length ? `<span class="lbl" style="margin-top:16px">History</span><div class="list" style="margin:0">${hist.slice(0, 30).map(e => `<button class="item" data-jx="${esc(e.id)}"><span class="t"><b>${e.cat === JAR_IN ? 'Added' : 'Taken out'}</b><small>${esc(dayLabel(e.date))}${e.note && !/savings jar/i.test(e.note) ? ' · ' + esc(e.note) : ''}</small></span><span class="a num${e.cat === JAR_IN ? ' sp-in' : ''}">${e.cat === JAR_IN ? '+' : '−'}${money(e.amt)}</span></button>`).join('')}</div>` : ''}`, p => {
    const move = (amt, dir) => {
      if (!amt || amt <= 0) return ctx.toast('Enter an amount');
      if (dir === 'out' && amt > jarBal()) return ctx.toast('The jar only has ' + money(jarBal()));
      const b = snap(), id = uid(), date = today(), before = jarBal();
      S.exp.push({ id, date, amt, cat: dir === 'in' ? JAR_IN : JAR_OUT, ...(dir === 'out' ? { type: 'in' } : {}), note: dir === 'in' ? 'Into savings jar' : 'From savings jar', ts: Date.now() });
      freezePast(); ctx.sheet.close();
      const hit = S.jar?.goal && before < S.jar.goal && jarBal() >= S.jar.goal;
      commit(hit ? `Goal reached! ${money(jarBal())} in the jar 🎉` : (dir === 'in' ? `${money(amt)} into the jar` : `${money(amt)} taken out`), b);
      ctx.sound?.(dir === 'in' ? 'coin' : 'tick');
    };
    p.onclick = ev => {
      const q = ev.target.closest('[data-jq]'); if (q) { move(+q.dataset.jq, 'in'); return; }
      const d = ev.target.closest('[data-jdir="out"]'); if (d) { move(num(p.querySelector('#jA').value), 'out'); return; }
      const x = ev.target.closest('[data-jx]'); if (x) { const e = S.exp.find(v => v.id === x.dataset.jx); ctx.sheet.confirm('Remove this entry?', `${e.cat === JAR_IN ? 'Added' : 'Taken out'} ${money(e.amt)} on ${dayLabel(e.date)}. The month’s totals change back.`, 'Remove', () => { const b = snap(); S.exp = S.exp.filter(v => v.id !== e.id); commit('Removed', b); }); return; }
      if (ev.target.closest('#jGs')) { const g = num(p.querySelector('#jGoal').value); S.jar = { ...(S.jar || {}), goal: g > 0 ? Math.round(g) : 0, name: p.querySelector('#jName').value.trim() }; ctx.sheet.close(); commit('Jar saved'); }
    };
    p.querySelector('#jF').onsubmit = ev => { ev.preventDefault(); move(num(p.querySelector('#jA').value), 'in'); };
  });
}

// ---------- budgets ----------
// A monthly limit per expense category (optional). Same limit every month.
function budgetRows(k) {
  const by = {}; for (const e of outFor(k)) if (!isJar(e)) by[e.cat] = (by[e.cat] || 0) + e.amt;
  return Object.entries(S.budgets || {}).filter(([c, v]) => v > 0 && S.cats.some(x => x.id === c)).map(([c, lim]) => ({ c, lim, spent: by[c] || 0 })).sort((a, b) => b.spent / b.lim - a.spent / a.lim);
}
function budgetSection(k) {
  const rows = budgetRows(k);
  if (!rows.length) return `<div class="sec yr-sechd sp-sechd"><div><h2>Budgets</h2><p class="sub">Set a monthly limit for categories like food or shopping.</p></div><button class="lnk" data-do="budgets">Set budgets</button></div>`;
  const over = rows.filter(r => r.spent > r.lim).length;
  return `<div class="sec sp-sechd"><div><h2>Budgets</h2><p class="sub">${over ? `${over} over budget` : 'All within budget'}</p></div><button class="lnk" data-do="budgets">Edit</button></div>
    <div class="list">${rows.map(r => { const p = r.spent / r.lim; return `<div class="sp-cbar sp-bud${p > 1 ? ' over' : p > 0.85 ? ' near' : ''}"><div><span>${esc(catName(r.c))}</span><span class="num">${money(r.spent)} <small>/ ${money(r.lim)}</small></span></div><i style="width:${Math.min(100, p * 100)}%"></i>${p > 1 ? `<small class="sp-bover">Over by ${money(r.spent - r.lim)}</small>` : ''}</div>`; }).join('')}</div>`;
}
function budgetSheet() {
  ctx.sheet.open(`<h3>Monthly budgets</h3><p class="sub">Leave a category empty for no limit. The same limits apply every month.</p>
    <form id="bF">${S.cats.map(c => `<label class="sp-brow"><span>${esc(c.name)}</span><span class="sp-money"><span>₹</span><input inputmode="decimal" data-b="${esc(c.id)}" value="${S.budgets?.[c.id] || ''}" placeholder="—"></span></label>`).join('')}
    <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save budgets</button></div></form>`, p => {
    p.querySelector('#bF').onsubmit = ev => {
      ev.preventDefault(); const b = snap(); S.budgets = {};
      p.querySelectorAll('[data-b]').forEach(i => { const v = num(i.value); if (v > 0) S.budgets[i.dataset.b] = Math.round(v); });
      ctx.sheet.close(); commit('Budgets saved', b);
    };
  });
}

// ---------- no-spend days ----------
// A day with no expenses (money put in the savings jar doesn't count as spending). Only days up to today count.
function noSpend(k) {
  const t = today(), n = daysIn(k), spent = new Set(outFor(k).filter(e => !isJar(e)).map(e => e.date)), days = [];
  for (let i = 1; i <= n; i++) { const d = `${k}-${pad(i)}`; days.push({ d, i, fut: d > t, ok: d <= t && !spent.has(d), today: d === t }); }
  return days;
}
function noSpendSection(k) {
  if (k > curYM()) return '';
  const days = noSpend(k), cnt = days.filter(x => x.ok).length, first = (new Date(k + '-01T00:00').getDay() + 6) % 7;
  return `<div class="sec"><h2>No-spend days</h2><p class="sub">${cnt ? `${cnt} day${cnt > 1 ? 's' : ''} this month without spending` : 'Days you spend nothing get a leaf'}</p></div>
    <div class="sp-ns">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="w">${w}</span>`).join('')}${'<span></span>'.repeat(first)}${days.map(x => `<span class="${x.ok ? 'ok' : ''}${x.fut ? ' fut' : ''}${x.today ? ' today' : ''}">${x.ok ? '🌿' : x.i}</span>`).join('')}</div>`;
}

function readOld() { try { const r = localStorage.getItem(OLD_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
function normalize(d) {
  if (!d.cats?.length) d.cats = blank().cats; if (!d.inCats?.length) d.inCats = blank().inCats;
  d.months ||= {}; d.exp ||= []; d.fixed ||= [];
  if (!d.inCats.some(c => c.income)) d.inCats.unshift({ ...SALARY });
  // Income used to be typed into the Month screen; turn each month's figure into a Salary entry (once).
  if (!d.incomeAsEntries) {
    const cat = d.inCats.find(c => c.income).id;
    for (const [k, m] of Object.entries(d.months)) if (m.income > 0) { d.exp.push({ id: uid(), date: k + '-01', amt: m.income, cat, type: 'in', note: 'Income', ts: Date.now() }); m.income = 0; }
    d.incomeAsEntries = true;
  }
  return d;
}

// ---------- sample data ----------
function sample() {
  const s = blank(); s.sample = true;
  s.fixed = [['Home loan EMI', 24500, 'EMI'], ['Car loan EMI', 11200, 'EMI'], ['Rent', 18000, 'Rent'], ['Term insurance', 1850, 'Insurance'], ['Phone & internet', 1199, 'Bills'], ['Streaming', 649, 'Subscription']].map(([name, amt, type]) => ({ id: uid(), name, amt, type }));
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const plan = [['c0', 8, 200, 900, 'Swiggy|Lunch with team|Dinner out|Cafe'], ['c1', 4, 1200, 3200, 'BigBasket|Vegetables|Monthly groceries'], ['c2', 6, 150, 700, 'Uber|Petrol|Metro card'], ['c3', 2, 900, 4200, 'Clothes|Amazon order'], ['c4', 1, 1500, 2600, 'Electricity'], ['c5', 1, 300, 1800, 'Pharmacy'], ['c6', 2, 300, 900, 'Movie|Concert'], ['c8', 1, 400, 1200, 'Haircut']];
  const cm = curYM(), t = today();
  for (let k = -5; k <= 0; k++) {
    const m = ymAdd(cm, k); s.months[m] = { income: 0 };
    s.exp.push({ id: uid(), date: m + '-01', amt: k === -2 ? 128000 : 110000, cat: SALARY.id, type: 'in', note: 'Salary', ts: Date.now() });
    const last = k === 0 ? +t.slice(8) : daysIn(m);
    for (const [cat, n, lo, hi, notes] of plan) {
      const ns = notes.split('|'), cnt = k === 0 ? Math.max(1, Math.round(n * last / daysIn(m))) : n + (r() < 0.4 ? 1 : 0);
      for (let i = 0; i < cnt; i++) s.exp.push({ id: uid(), date: m + '-' + pad(1 + Math.floor(r() * last)), amt: Math.round((lo + r() * (hi - lo)) / 10) * 10, cat, note: ns[Math.floor(r() * ns.length)], ts: Date.now() });
    }
    if (k === -3) s.exp.push({ id: uid(), date: m + '-18', amt: 14500, cat: 'c7', note: 'Goa trip', ts: Date.now() });
  }
  for (const m in s.months) if (m < cm) s.months[m].fixed = s.fixed.map(f => ({ ...f }));
  return s;
}

// ---------- shared pieces ----------
const mnav = () => `<div class="sp-mnav"><button class="ib" data-m="-1" aria-label="Previous month">${I.prev}</button><b>${esc(ymLabel(ym))}</b><button class="ib" data-m="1" aria-label="Next month" ${ym >= ymAdd(curYM(), 1) ? 'disabled' : ''}>${I.next}</button></div>`;
const amtHTML = e => isIn(e) ? `<span class="a num sp-in">+${money(e.amt)}</span>` : `<span class="a num">${money(e.amt)}</span>`;
function dayTotal(items) { const o = sum(items.filter(x => !isIn(x))), i = sum(items.filter(isIn)); return (o || !i ? money(o) : '') + (i ? (o ? ' · ' : '') + '+' + money(i) : ''); }
function expRows(list, group) {
  if (!list.length) return `<div class="empty">Nothing logged yet for ${esc(ymLabel(ym))}.<br>Tap Add to log an expense or money in.</div>`;
  list = [...list].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  let out = '', d = '';
  for (const e of list) {
    if (group && e.date !== d) { d = e.date; out += `<div class="sp-day"><span>${esc(dayLabel(d))}</span><span class="num">${dayTotal(list.filter(x => x.date === d))}</span></div>`; }
    const cn = catName(e.cat);
    out += `<button class="item" data-exp="${esc(e.id)}"><span class="dot">${initials(cn)}</span><span class="t"><b>${esc(e.note || cn)}</b><small>${esc(cn)}${group ? '' : ' · ' + esc(dayLabel(e.date, { day: 'numeric', month: 'short' }))}${shTag(e)}</small></span>${amtHTML(e)}</button>`;
  }
  return out;
}

// ---------- views ----------
// Each member's "left to spend" for the month on screen. Yours is live; others' come from what they chose to share.
function teamLeft(myLeft) {
  if (!shareOn()) return '';
  const t = ctx.cloud.state.team, me = ctx.cloud.state.user.uid, sums = ctx.cloud.items('spare', 'summary').filter(i => i.id === ym);
  const rows = [me, ...t.members.filter(u => u !== me)].map(u => {
    const name = u === me ? 'You' : (t.memberInfo?.[u]?.name || 'Member').split(' ')[0];
    const v = u === me ? myLeft : sums.find(i => i.by === u)?.data?.left;
    return `<div class="sp-mrow"><span class="sp-av">${initials(u === me ? (t.memberInfo?.[u]?.name || 'You') : name)}</span><span>${esc(name)}</span><b class="num${v < 0 ? ' sp-over' : ''}">${v == null ? '<small>not shared</small>' : money(v)}</b></div>`;
  }).join('');
  return `<div class="sp-team"><p>Left to spend in ${esc(t.name)}</p>${rows}
    ${S.shareLeft ? '' : `<button class="lnk sp-share" data-do="shareLeft">Share yours with ${esc(t.name)}</button>`}</div>`;
}
function vMonth() {
  const s = stats(ym), cm = curYM(), isCur = ym === cm, past = ym < cm, nf = fixedFor(ym).length, ex = expFor(ym);
  let hero;
  if (!s.income) hero = `<p>${esc(ymLabel(ym))}</p><div class="big small">Add your income</div><button class="btn sp-hbtn" data-do="addIncome">+ Add income</button>${shareOn() ? teamLeft(s.saved) : ''}<p>${money(s.fixed)} is already committed to fixed costs</p><div class="sp-bar"><i style="width:0"></i></div><div class="meta"><span>${money(s.spent)} spent</span></div>`;
  else {
    const p = s.spare > 0 ? Math.min(100, s.spent / s.spare * 100) : 100, dl = daysIn(ym) - +today().slice(8) + 1;
    hero = `<p>${past ? 'Saved in ' + esc(ymLabel(ym)) : 'Left to spend in ' + esc(ymLabel(ym, 1))}</p>
      <div class="big num">${money(s.saved)}</div>
      <p>${s.spare >= 0 ? 'of ' + money(s.spare) + ' spare after ' + money(s.fixed) + ' fixed costs' + (s.gained ? ', incl. ' + money(s.gained) + ' money in' : '') : 'Fixed costs are ' + money(-s.spare) + ' more than income'}</p>${teamLeft(s.saved)}
      <div class="sp-bar${s.saved < 0 ? ' over' : ''}"><i style="width:${p}%"></i></div>
      <div class="meta"><span>${money(s.spent)} spent${s.spare > 0 ? ' · ' + Math.round(s.spent / s.spare * 100) + '% of spare' : ''}</span><span>${isCur && s.saved > 0 ? money(s.saved / dl) + ' a day for ' + dl + ' days' : s.saved < 0 ? 'Over by ' + money(-s.saved) : ''}</span></div>`;
  }
  const rows = [['Income', money(s.income), 'income'], ...(s.gained ? [['Money in (paybacks, refunds)', '+ ' + money(s.gained), 'add']] : []), ['Fixed costs (' + nf + ')', '− ' + money(s.fixed), 'fixed'], ['Spare after fixed', money(s.spare)], ['Spent on expenses', '− ' + money(s.spent), 'add'], [past ? 'Saved' : 'Left so far', money(s.saved), '', 1]]
    .map(([a, b, v, t]) => (v === 'income' ? '<button class="row" data-do="addIncome">' : v ? `<button class="row" data-go="${v}">` : `<div class="row${t ? ' tot' : ''}">`) + `<span>${esc(a)}</span><span class="num${t && s.saved < 0 ? ' neg' : ''}">${esc(b)}</span>` + (v ? '</button>' : '</div>')).join('');
  return `<div class="sp-strip">${mnav()}</div><section class="sp-hero">${hero}</section>
    ${S.sample ? '<div class="banner"><span>You’re looking at sample data.</span><button class="lnk" data-do="fresh">Clear it and start fresh</button></div>' : ''}
    ${S.fresh && !S.fixed.length && !S.exp.length ? '<div class="banner"><span>New here? Start by listing your fixed costs like EMIs and rent.</span><button class="lnk" data-go="fixed">Add fixed costs</button></div>' : ''}
    <div class="rows">${rows}</div>
    ${ym <= curYM() ? `<div class="pad sp-jarwrap">${jarCard()}</div>` : ''}
    ${budgetSection(ym)}
    ${noSpendSection(ym)}
    <div class="sec"><h2>Recent</h2></div>
    <div class="list">${expRows([...ex].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts).slice(0, 6))}</div>
    ${ex.length > 6 ? `<div class="pad"><button class="lnk" data-go="add">See all ${ex.length} entries</button></div>` : ''}`;
}

function vFixed() {
  const past = ym < curYM(), list = fixedFor(ym), up = past ? [] : upcoming();
  const order = past ? [...list].sort((a, b) => b.amt - a.amt)
    : [...up.map(x => x.f), ...list.filter(f => !f.due).sort((a, b) => b.amt - a.amt)];
  const sub = f => sub0(f) + shTag(f);
  const sub0 = f => {
    if (!f.due) return esc(f.type);
    if (past) return esc(f.type) + ' · due ' + ord(f.due);
    const n = nextDue(f);
    return esc(f.type) + ' · <span class="' + (n.days <= 3 ? 'sp-soon' : '') + '">Due ' + esc(whenText(n)) + '</span>';
  };
  const next = up[0];
  return `<div class="sp-strip">${mnav()}</div>
    <div class="sec"><h2>Fixed every month</h2><p class="sub">${past ? 'What was committed in ' + esc(ymLabel(ym)) : 'EMIs, loans, rent and other costs that repeat every month'}</p></div>
    <div class="rows"><div class="row tot"><span>Total fixed</span><span class="num">${money(sum(list))}</span></div></div>
    ${next ? `<div class="banner sp-next"><span>Next due <b>${next.n.days < 2 ? esc(whenText(next.n)) : 'on ' + esc(next.n.d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</b></span><span>${esc(next.f.name)} · <b class="num">${money(next.f.amt)}</b></span></div>` : ''}
    <div class="list">${list.length ? order.map(f => `<button class="item" ${past ? 'disabled' : `data-fx="${esc(f.id)}"`}><span class="dot">${f.due ? '<span class="sp-dd">' + f.due + '</span>' : initials(f.type)}</span><span class="t"><b>${esc(f.name)}</b><small>${sub(f)}</small></span><span class="a num">${money(f.amt)}</span></button>`).join('') : '<div class="empty" style="margin:8px 0">No fixed expenses yet.<br>Add your EMIs, rent, loans and bills.</div>'}</div>
    <p class="note">${past ? 'Past months keep the fixed list they had, so your savings history stays accurate. Switch to the current month to make changes.' : 'Changes apply to this month and every month after. Past months keep what they had.'}</p>
    ${past ? '' : '<div class="pad"><button class="btn wide" data-do="newFixed">Add a fixed expense</button></div>'}`;
}

let addMode = 'out', selInCat = null, keepMode = false;
const listFor = mode => mode === 'in' ? S.inCats : S.cats;
function catChips() {
  const list = listFor(addMode), cur = addMode === 'in' ? selInCat : selCat;
  return list.map(c => `<button type="button" class="chip" data-cat="${esc(c.id)}" aria-pressed="${c.id === cur}">${esc(c.name)}</button>`).join('');
}
const addLabel = () => addMode === 'in' ? 'Add money in' : 'Add expense';
function vAdd() {
  if (!selCat || !S.cats.some(c => c.id === selCat)) selCat = S.cats[0]?.id;
  if (!selInCat || !S.inCats.some(c => c.id === selInCat)) selInCat = S.inCats[0]?.id;
  const ex = expFor(ym), dflt = ym === curYM() ? today() : ym + '-01', o = sum(outFor(ym)), i = sum(inFor(ym));
  return `<div class="sp-strip">${mnav()}</div>
    <form class="sp-form${addMode === 'in' ? ' in' : ''}" id="spAdd" autocomplete="off">
      <div class="sp-seg" role="group" aria-label="Type"><button type="button" data-mode="out" aria-pressed="${addMode === 'out'}">Expense</button><button type="button" data-mode="in" aria-pressed="${addMode === 'in'}">Money in</button></div>
      <div class="sp-amt"><span id="spSign">${addMode === 'in' ? '+₹' : '₹'}</span><input id="spAmt" inputmode="decimal" placeholder="0" aria-label="Amount"></div>
      <span class="lbl" id="spCatLbl">${addMode === 'in' ? 'What is it?' : 'Category'}</span>
      <div class="chips" role="group" aria-label="Category" id="spCats">${catChips()}</div>
      ${visPicker(selVis ?? (addMode === 'in' && isIncomeCat(selInCat) ? 'private' : defaultVis()))}
      <div class="two"><div><label class="lbl" for="spDate">Date</label><input class="fld" type="date" id="spDate" value="${dflt}"></div>
        <div><label class="lbl" for="spNote">Note</label><input class="fld" id="spNote" placeholder="Optional" maxlength="60"></div></div>
      <button class="btn wide" style="margin-top:16px" id="spSave">${addLabel()}</button>
    </form>
    <div class="sec"><h2>${esc(ymLabel(ym))}</h2><p class="sub">${ex.length ? ex.length + ' entr' + (ex.length === 1 ? 'y' : 'ies') + ' · ' + money(o) + ' spent' + (i ? ' · +' + money(i) + ' in' : '') : ''}</p></div>
    <div class="list">${expRows(ex, 1)}</div>`;
}

function vInsights() {
  const ms = months(), done = ms.filter(k => k < curYM() && stats(k).income), sv = done.map(k => stats(k).saved), tot = sv.reduce((a, b) => a + b, 0);
  const bi = sv.indexOf(Math.max(...sv));
  const by = {}; for (const e of outFor(ym)) by[e.cat] = (by[e.cat] || 0) + e.amt;
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]), s = stats(ym), mx = Math.max(...rows.map(r => r[1]), 1);
  return `<div class="sp-strip">${mnav()}</div>
    <div class="sec"><h2>${done.length ? (tot >= 0 ? 'You saved ' + money(tot) : 'You overspent ' + money(-tot)) : 'Your savings'}</h2>
      <p class="sub">${done.length ? 'Across ' + done.length + ' finished month' + (done.length > 1 ? 's' : '') + ', after fixed costs and expenses' : 'Savings show up here once a month with income is over'}</p></div>
    <div class="sp-kpis"><div><small>Total saved</small><b class="num${tot < 0 ? ' neg' : ''}">${done.length ? kmoney(tot) : '—'}</b></div><div><small>Avg a month</small><b class="num">${done.length ? kmoney(tot / done.length) : '—'}</b></div><div><small>Best month</small><b class="num">${done.length ? esc(ymLabel(done[bi], 1)) + ' ' + kmoney(sv[bi]) : '—'}</b></div></div>
    <div class="pad"><svg class="sp-chart" id="spChart" role="img" aria-label="Money saved each month"></svg></div>
    <div class="sec"><h2>Where it went in ${esc(ymLabel(ym, 1))}</h2><p class="sub">${money(s.spent)} on expenses${s.fixed ? ', plus ' + money(s.fixed) + ' in fixed costs' : ''}</p></div>
    <div class="list">${rows.map(([c, v]) => { const lim = S.budgets?.[c]; return `<div class="sp-cbar${lim && v > lim ? ' sp-bud over' : ''}"><div><span>${esc(catName(c))}</span><span class="num">${money(v)} <small>${lim ? 'of ' + money(lim) + ' budget' : Math.round(v / (s.spent || 1) * 100) + '%'}</small></span></div><i style="width:${Math.max(1, v / mx * 100)}%"></i></div>`; }).join('') || `<div class="empty" style="margin:8px 0">Nothing spent in ${esc(ymLabel(ym))} yet.</div>`}</div>
    <div class="sec"><h2>Month by month</h2></div>
    <div class="pad"><table class="sp-tbl num"><thead><tr><th>Month</th><th>Income</th><th>Out</th><th>Saved</th></tr></thead><tbody>${[...ms].reverse().map(k => { const t = stats(k); return `<tr><td>${esc(ymLabel(k, 1) + " '" + k.slice(2, 4))}</td><td>${kmoney(t.income)}</td><td>${kmoney(t.fixed + t.spent)}</td><td class="${t.saved < 0 ? 'neg' : ''}">${kmoney(t.saved)}${k === curYM() ? '*' : ''}</td></tr>`; }).join('')}</tbody></table>
    <p class="note" style="margin:8px 0">* this month so far</p></div>`;
}

function vTeam() {
  const c = ctx.cloud.state, head = `<div class="sp-strip">${mnav()}</div>`;
  if (c.team && shareOn()) syncShared();
  if (!c.configured) return head + `<div class="empty">Sharing isn’t switched on in this version of Life Bot yet.</div>`;
  if (!c.user || !c.team) return head + `<section class="sp-hero"><p>Team</p><div class="big small">Spend together, see it together</div><p>Create a team, invite family or flatmates, and mark expenses as Shared. Everyone sees the combined view here.</p></section>
    <div class="pad" style="margin-top:16px"><button class="btn wide" data-goto="#/settings">${c.loading ? 'Loading…' : c.user ? 'Create or join a team' : 'Sign in to get started'}</button></div>
    <p class="note">Only items you mark Shared go to the team. Everything else stays private on your phone.</p>`;
  if (!shareOn()) return head + `<div class="empty">Spare isn’t shared in ${esc(c.team.name)}. The team owner can turn it on in Settings.</div>`;
  const all = ctx.cloud.items('spare'), entries = all.filter(i => i.kind === 'exp' && i.data?.date?.startsWith(ym)), fixed = all.filter(i => i.kind === 'fixed');
  const gain = i => i.data?.type === 'in', exps = entries.filter(i => !gain(i)), gains = entries.filter(i => gain(i) && !i.data.income);
  const amt = i => +i.data?.amt || 0, tot = exps.reduce((a, i) => a + amt(i), 0), back = gains.reduce((a, i) => a + amt(i), 0), ftot = fixed.reduce((a, i) => a + amt(i), 0);
  const group = key => { const m = {}; for (const i of exps) m[key(i)] = (m[key(i)] || 0) + amt(i); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const bars = rows => { const mx = Math.max(...rows.map(r => r[1]), 1); return rows.map(([n, v]) => `<div class="sp-cbar"><div><span>${esc(n)}</span><span class="num">${money(v)} <small>${Math.round(v / (tot || 1) * 100)}%</small></span></div><i style="width:${Math.max(1, v / mx * 100)}%"></i></div>`).join(''); };
  const who = i => ctx.cloud.memberName(i.by);
  const members = c.team.members.map(u => `<span class="sp-av" title="${esc(c.team.memberInfo?.[u]?.name || '')}">${initials(c.team.memberInfo?.[u]?.name || '?')}</span>`).join('');
  let list = '', d = '';
  for (const i of [...entries].sort((a, b) => b.data.date.localeCompare(a.data.date) || amt(b) - amt(a))) {
    if (i.data.date !== d) { d = i.data.date; list += `<div class="sp-day"><span>${esc(dayLabel(d))}</span><span class="num">${dayTotal(entries.filter(x => x.data.date === d).map(x => ({ amt: amt(x), type: x.data.type })))}</span></div>`; }
    list += `<button class="item" data-ti="${esc(i._id)}"><span class="dot">${initials(who(i))}</span><span class="t"><b>${esc(i.data.note || i.data.cat)}</b><small>${esc(i.data.cat)} · ${esc(who(i))}</small></span>${amtHTML({ amt: amt(i), type: i.data.type })}</button>`;
  }
  return head + `<section class="sp-hero"><p>${esc(c.team.name)} · ${esc(ymLabel(ym))}</p>
      <div class="big num">${money(tot - back)}</div>
      <p>${back ? money(tot) + ' spent − ' + money(back) + ' money back · ' : 'spent together on '}${exps.length} shared expense${exps.length === 1 ? '' : 's'}${ftot ? ' · plus ' + money(ftot) + ' a month in shared fixed costs' : ''}</p>
      <div class="sp-avs">${members}<span>${c.online ? 'Synced' : 'Offline · will sync'}</span></div></section>
    ${exps.length ? `<div class="sec"><h2>Who spent</h2></div><div class="list">${bars(group(who))}</div>
      <div class="sec"><h2>By category</h2></div><div class="list">${bars(group(i => i.data.cat))}</div>` : `<div class="empty">No shared expenses in ${esc(ymLabel(ym))} yet.<br>When you add an expense, choose “Shared with ${esc(c.team.name)}”.</div>`}
    ${fixed.length ? `<div class="sec"><h2>Shared fixed costs</h2><p class="sub">${money(ftot)} every month</p></div><div class="list">${[...fixed].sort((a, b) => amt(b) - amt(a)).map(i => `<button class="item" data-ti="${esc(i._id)}"><span class="dot">${i.data.due ? '<span class="sp-dd">' + i.data.due + '</span>' : initials(i.data.type || 'F')}</span><span class="t"><b>${esc(i.data.name)}</b><small>${esc(i.data.type || '')}${i.data.due ? ' · due ' + ord(i.data.due) : ''} · ${esc(who(i))}</small></span><span class="a num">${money(amt(i))}</span></button>`).join('')}</div>` : ''}
    ${entries.length ? `<div class="sec"><h2>Shared entries</h2></div><div class="list">${list}</div>` : ''}
    <p class="note">Each person’s own expenses and income stay private. Tap your own items to edit them; others’ items are view-only.</p>`;
}
function teamItemSheet(docId) {
  const i = ctx.cloud.state.items.find(x => x._id === docId); if (!i) return;
  if (i.by === ctx.cloud.state.user?.uid) {
    if (i.kind === 'exp') { const e = S.exp.find(x => x.id === i.id); if (e) return expSheet(e); }
    if (i.kind === 'fixed') { const f = S.fixed.find(x => x.id === i.id); if (f) return fixedSheet(f); }
  }
  const d = i.data || {}, rows = i.kind === 'exp'
    ? [['Amount', (d.type === 'in' ? '+' : '') + money(d.amt)], ['Type', d.type === 'in' ? 'Money in' : 'Expense'], ['Date', dayLabel(d.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })], ['Category', d.cat], ['Added by', ctx.cloud.memberName(i.by)]]
    : [['Every month', money(d.amt)], ['Type', d.type], ['Due', d.due ? ord(d.due) + ' of every month' : 'No due date'], ['Added by', ctx.cloud.memberName(i.by)]];
  ctx.sheet.open(`<h3>${esc(d.note || d.name || d.cat)}</h3><div class="rows" style="margin:0">${rows.map(([a, b]) => `<div class="row"><span>${esc(a)}</span><span class="num">${esc(b)}</span></div>`).join('')}</div>
    <p class="note" style="margin:12px 0 0">Only ${esc(ctx.cloud.memberName(i.by))} can change this.</p><div class="acts"><button class="btn ghost" data-close>Close</button></div>`);
}

function drawChart() {
  const el = document.getElementById('spChart'); if (!el) return;
  const W = el.clientWidth, H = 220; if (!W) return;
  const ms = months(), vals = ms.map(k => stats(k).saved), max = Math.max(0, ...vals), min = Math.min(0, ...vals), rng = (max - min) || 1;
  const top = 22, bot = 24, h = H - top - bot, y = v => top + (max - v) / rng * h, step = W / ms.length, bw = Math.min(44, step * 0.62);
  let o = `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" opacity=".25"/>`;
  ms.forEach((k, i) => {
    const v = vals[i], x = step * i + step / 2, y0 = y(0), y1 = y(v), cur = k === curYM();
    o += `<rect x="${x - bw / 2}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(1, Math.abs(y1 - y0))}" rx="3" fill="${v < 0 ? 'var(--red)' : 'var(--teal)'}" opacity="${cur ? 0.45 : 1}"/>`;
    if (ms.length <= 8 || i % 2 === ms.length % 2 || cur) o += `<text class="v" x="${x}" y="${v < 0 ? y1 + 14 : y1 - 6}" text-anchor="middle">${esc(kmoney(v))}</text>`;
    o += `<text x="${x}" y="${H - 6}" text-anchor="middle">${esc(ymLabel(k, 1))}</text>`;
  });
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = o;
}
addEventListener('resize', () => { if (lastView === 'insights') drawChart(); });

// ---------- sheets ----------
function fixedSheet(f) {
  ctx.sheet.open(`<h3>${f ? 'Edit fixed expense' : 'New fixed expense'}</h3><form id="fxF"><label class="lbl" for="fN">Name</label><input class="fld" id="fN" maxlength="40" placeholder="e.g. Home loan EMI" value="${esc(f?.name)}">
    <div class="two"><div><label class="lbl" for="fA">Amount a month</label><input class="fld" id="fA" inputmode="decimal" placeholder="₹" value="${f ? f.amt : ''}"></div><div><label class="lbl" for="fT">Type</label><select class="fld" id="fT">${FTYPES.map(t => `<option${f?.type === t ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <label class="lbl" for="fD">Due date each month (optional)</label>
    <select class="fld" id="fD"><option value="">No due date</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${f?.due === i + 1 ? ' selected' : ''}>${ord(i + 1)} of every month</option>`).join('')}</select>
    <p class="note" style="margin:6px 0 0">In shorter months, a 29th–31st due date falls on the last day.</p>
    ${visPicker(f ? f.vis : defaultVis())}
    <div class="acts">${f ? '<button type="button" class="btn danger" id="fDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">Save</button></div></form>`, p => {
    p.querySelector('#fxF').onsubmit = e => {
      e.preventDefault();
      const name = p.querySelector('#fN').value.trim(), amt = num(p.querySelector('#fA').value), type = p.querySelector('#fT').value, due = +p.querySelector('#fD').value || 0;
      if (!name || !amt) { p.querySelector(name ? '#fA' : '#fN').focus(); return; }
      const b = snap(); freezePast(); delete S.fresh;
      const item = f ? Object.assign(S.fixed.find(x => x.id === f.id), { name, amt, type }) : { id: uid(), name, amt, type };
      if (due) item.due = due; else delete item.due;
      const v = readVis(p); if (v) item.vis = v;
      if (!f) S.fixed.push(item);
      ctx.sheet.close(); commit(f ? 'Updated' : 'Fixed expense added', b);
    };
    p.onclick = ev => { const v = ev.target.closest('[data-vis]'); if (v) pickVis(p, v); };
    if (f) p.querySelector('#fDel').onclick = () => { const b = snap(); freezePast(); S.fixed = S.fixed.filter(x => x.id !== f.id); ctx.sheet.close(); commit('Removed ' + f.name, b); };
  });
}
function expSheet(e) {
  if (isJar(e)) return jarSheet();
  const opts = (mode, cur) => listFor(mode).map(c => `<option value="${esc(c.id)}"${c.id === cur ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  let mode = isIn(e) ? 'in' : 'out';
  ctx.sheet.open(`<h3>Edit entry</h3><form id="eF"><div class="sp-seg" role="group" aria-label="Type"><button type="button" data-et="out" aria-pressed="${mode === 'out'}">Expense</button><button type="button" data-et="in" aria-pressed="${mode === 'in'}">Money in</button></div>
    <label class="lbl" for="eA">Amount</label><input class="fld" id="eA" inputmode="decimal" value="${e.amt}">
    <label class="lbl" for="eC">Category</label><select class="fld" id="eC">${opts(mode, e.cat)}</select>
    <div class="two"><div><label class="lbl" for="eD">Date</label><input class="fld" type="date" id="eD" value="${esc(e.date)}"></div><div><label class="lbl" for="eN">Note</label><input class="fld" id="eN" maxlength="60" value="${esc(e.note)}"></div></div>
    ${visPicker(e.vis)}
    <div class="acts"><button type="button" class="btn danger" id="eDel">Delete</button><button class="btn">Save</button></div></form>`, p => {
    p.onclick = ev => {
      const v = ev.target.closest('[data-vis]'); if (v) pickVis(p, v);
      const t = ev.target.closest('[data-et]');
      if (t && t.dataset.et !== mode) { mode = t.dataset.et; p.querySelectorAll('[data-et]').forEach(b => b.setAttribute('aria-pressed', b.dataset.et === mode)); p.querySelector('#eC').innerHTML = opts(mode, null); }
    };
    p.querySelector('#eF').onsubmit = ev => {
      ev.preventDefault(); const amt = num(p.querySelector('#eA').value), date = p.querySelector('#eD').value; if (!amt || !date) return;
      const b = snap(), item = Object.assign(S.exp.find(x => x.id === e.id), { amt, date, cat: p.querySelector('#eC').value, note: p.querySelector('#eN').value.trim() });
      if (mode === 'in') item.type = 'in'; else delete item.type;
      const v = readVis(p); if (v) item.vis = v;
      freezePast(); ctx.sheet.close(); commit(mode === 'in' ? 'Money in updated' : 'Expense updated', b);
    };
    p.querySelector('#eDel').onclick = () => { const b = snap(); S.exp = S.exp.filter(x => x.id !== e.id); ctx.sheet.close(); commit('Entry deleted', b); };
  });
}
function shareLeftSheet() {
  const t = teamName();
  if (S.shareLeft) return ctx.sheet.confirm('Stop sharing your left to spend?', 'Members of ' + t + ' will no longer see it. Your shared expenses aren’t affected.', 'Stop sharing', () => { S.shareLeft = false; commit('Stopped sharing your left to spend'); });
  ctx.sheet.open(`<h3>Share your left to spend?</h3><p class="sub">Members of ${esc(t)} will see one number for each month: what you have left to spend. They won’t see your income, fixed costs or private expenses.</p>
    <div class="acts"><button class="btn ghost" data-close>Not now</button><button class="btn" id="okS">Share it</button></div>`, p => {
    p.querySelector('#okS').onclick = () => { ctx.sheet.close(); S.shareLeft = true; commit('Your left to spend is now shared with ' + t); };
  });
}
function settingsSheet() {
  const old = readOld();
  ctx.sheet.open(`<h3>Spare settings</h3>
    ${[['cats', 'Expense categories'], ['inCats', 'Money-in types']].map(([key, title]) => `
    <span class="lbl" style="margin-top:16px">${title} (tap to remove)</span>
    <div class="chips" data-list="${key}">${S[key].map(c => `<button type="button" class="chip" data-rm="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">${esc(c.name)}${c.income ? ' (income)' : ''} ✕</button>`).join('')}</div>
    <form data-addto="${key}" class="two" style="margin-top:10px"><input class="fld" maxlength="24" placeholder="${key === 'cats' ? 'New category' : 'New money-in type'}"><button class="btn ghost">Add</button></form>`).join('')}
    ${old ? '<span class="lbl" style="margin-top:20px">Old Spare app</span><p class="sub" style="margin:0 0 10px">Data from the standalone Spare app was found on this phone.</p><button class="btn ghost wide" id="sOld">Import it (replaces Spare data here)</button>' : ''}
    ${shareOn() ? `<span class="lbl" style="margin-top:20px">Team</span><div class="row" style="padding:4px 0;border:0"><span>Share my left to spend with ${esc(teamName())}</span><button class="lnk" id="sLeft">${S.shareLeft ? 'Turn off' : 'Turn on'}</button></div>` : ''}
    <div class="acts"><button class="btn ghost" id="sSample">Load sample data</button><button class="btn danger" id="sClear">Erase Spare data</button></div>
    <p class="note" style="margin:12px 0 0">Backup and restore for all apps is in Settings in the menu.</p>`, p => {
    p.querySelectorAll('[data-list]').forEach(box => box.onclick = ev => {
      const id = ev.target.closest('[data-rm]')?.dataset.rm, key = box.dataset.list; if (!id) return;
      if (S[key].length < 2) return ctx.toast('Keep at least one');
      if (key === 'inCats' && isIncomeCat(id) && S.inCats.filter(c => c.income).length < 2) return ctx.toast('Keep one income type, like Salary');
      const c = S[key].find(x => x.id === id), used = S.exp.filter(x => x.cat === id).length, b = snap();
      S[key] = S[key].filter(x => x.id !== id);
      const other = S[key].find(x => /^other/i.test(x.name)) || S[key][0];
      S.exp.forEach(x => { if (x.cat === id) x.cat = other.id; });
      commit('Removed ' + c.name + (used ? ' · ' + used + ' moved to ' + other.name : ''), b); settingsSheet();
    });
    p.querySelectorAll('[data-addto]').forEach(f => f.onsubmit = ev => {
      ev.preventDefault(); const key = f.dataset.addto, n = f.querySelector('input').value.trim(); if (!n) return;
      if (S[key].some(c => c.name.toLowerCase() === n.toLowerCase())) return ctx.toast('Already have ' + n);
      S[key].push({ id: uid(), name: n }); commit('Added ' + n); settingsSheet();
    });
    p.querySelector('#sOld')?.addEventListener('click', () => ctx.sheet.confirm('Import from old Spare?', 'Replaces the Spare data in Life Bot with the data from the old app. You can undo right after.', 'Import', () => { const b = snap(); unshareAll(); S = normalize(readOld()); delete S.sample; freezePast(); commit('Imported from old Spare app', b); }));
    p.querySelector('#sLeft')?.addEventListener('click', shareLeftSheet);
    p.querySelector('#sSample').onclick = () => ctx.sheet.confirm('Load sample data?', 'Replaces your Spare data. You can undo right after.', 'Load sample', () => { const b = snap(); unshareAll(); S = sample(); commit('Sample data loaded', b); });
    p.querySelector('#sClear').onclick = () => ctx.sheet.confirm('Erase Spare data?', 'Fixed expenses, income and every expense will be deleted, and anything you shared is removed from your team.', 'Erase', () => { const b = snap(); unshareAll(); S = blank(); S.fresh = true; commit('Spare data erased', b); });
  });
}

// ---------- events ----------
function bind(el) {
  el.onclick = e => {
    const x = e.target.closest('[data-exp],[data-fx],[data-go],[data-cat],[data-m],[data-do],[data-vis],[data-ti],[data-goto],[data-mode]'); if (!x) return;
    if (x.dataset.vis) { selVis = x.dataset.vis; pickVis(el, x); }
    else if (x.dataset.mode) {
      addMode = x.dataset.mode;
      el.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === addMode));
      el.querySelector('#spAdd').classList.toggle('in', addMode === 'in');
      el.querySelector('#spCats').innerHTML = catChips();
      el.querySelector('#spCatLbl').textContent = addMode === 'in' ? 'What is it?' : 'Category';
      el.querySelector('#spSign').textContent = addMode === 'in' ? '+₹' : '₹';
      el.querySelector('#spSave').textContent = addLabel();
    }
    else if (x.dataset.ti) teamItemSheet(x.dataset.ti);
    else if (x.dataset.goto) ctx.go(x.dataset.goto);
    else if (x.dataset.m) { ym = ymAdd(ym, +x.dataset.m); ctx.refresh(); }
    else if (x.dataset.exp) expSheet(S.exp.find(v => v.id === x.dataset.exp));
    else if (x.dataset.fx) fixedSheet(S.fixed.find(v => v.id === x.dataset.fx));
    else if (x.dataset.go) ctx.go('#/spare/' + x.dataset.go);
    else if (x.dataset.cat) {
      if (addMode === 'in') selInCat = x.dataset.cat; else selCat = x.dataset.cat;
      el.querySelectorAll('[data-cat]').forEach(c => c.setAttribute('aria-pressed', c.dataset.cat === x.dataset.cat));
      // income is personal: picking Salary switches to Only me (still changeable)
      const priv = el.querySelector('#spAdd [data-vis=private]');
      if (priv && addMode === 'in' && isIncomeCat(x.dataset.cat)) { selVis = 'private'; pickVis(el, priv); }
    }
    else if (x.dataset.do === 'newFixed') fixedSheet(null);
    else if (x.dataset.do === 'shareLeft') shareLeftSheet();
    else if (x.dataset.do === 'jar') jarSheet();
    else if (x.dataset.do === 'budgets') budgetSheet();
    else if (x.dataset.do === 'addIncome') { addMode = 'in'; selInCat = incomeCatId(); selVis = 'private'; keepMode = true; ctx.go('#/spare/add'); }
    else if (x.dataset.do === 'fresh') { const b = snap(); unshareAll(); S = blank(); S.fresh = true; commit('Cleared · add your fixed costs to begin', b); ctx.go('#/spare/fixed'); }
  };
  el.onsubmit = e => {
    if (e.target.id !== 'spAdd') return; e.preventDefault();
    const amt = num(el.querySelector('#spAmt').value), date = el.querySelector('#spDate').value;
    if (!amt) { el.querySelector('#spAmt').focus(); return ctx.toast('Enter an amount'); }
    if (!date) return ctx.toast('Pick a date');
    const id = uid(), gain = addMode === 'in', cat = gain ? selInCat : selCat, vis = shareOn() ? readVis(el) || 'private' : undefined;
    const item = { id, date, amt, cat, note: el.querySelector('#spNote').value.trim(), ts: Date.now() };
    if (gain) item.type = 'in';
    if (vis) { item.vis = vis; selVis = null; }
    S.exp.push(item); delete S.fresh; freezePast();
    if (date.slice(0, 7) !== ym) ym = date.slice(0, 7);
    save(); ctx.refresh();
    ctx.toast((gain ? '+' : '') + money(amt) + ' · ' + catName(cat) + (vis === 'shared' ? ' · Shared' : ''), () => { S.exp = S.exp.filter(v => v.id !== id); save(); ctx.refresh(); });
  };
}

export default {
  id: 'spare',
  name: 'Spare',
  desc: 'Budget & expenses',
  icon: I.app,
  css: 'apps/spare/spare.css',
  tabs: [
    { id: 'month', label: 'Month', icon: I.month },
    { id: 'fixed', label: 'Fixed', icon: I.fixed },
    { id: 'add', label: 'Add', icon: I.add, primary: true },
    { id: 'insights', label: 'Insights', icon: I.insights },
    { id: 'team', label: 'Team', icon: I.team },
  ],
  shareable: true,

  backup: ['data'], // also saved to your Google account when signed in (core/sync.js)

  async init(c) {
    ctx = c;
    let d = ctx.store.get('data');
    if (!isSpare(d)) {
      const old = migrated() ? null : readOld();
      if (isSpare(old) && !old.sample) { d = old; setTimeout(() => ctx.toast('Brought over your data from the Spare app'), 600); }
      else { d = blank(); d.fresh = true; }
    }
    S = normalize(d); freezePast(); save(); markMigrated();
    if (!cloudHooked) {
      cloudHooked = true;
      ctx.cloud.onChange(() => {
        if (!S) return;
        const before = JSON.stringify(S.synced || {}) + S.syncTeam; syncShared();
        if (JSON.stringify(S.synced || {}) + S.syncTeam !== before) ctx.store.set('data', S);
        if (ctx.route.app === 'spare' && (lastView === 'team' || lastView === 'month') && !ctx.sheet.isOpen) ctx.refresh();
      });
    }
  },

  // Called when Spare is in step with its online save: tidy up what's shared with the team.
  onSynced() {
    if (!S || !shareOn()) return;
    const before = JSON.stringify(S.synced || {}); syncShared();
    if (JSON.stringify(S.synced || {}) !== before) ctx.store.set('data', S);
  },

  actions: () => [{ id: 'sp-settings', label: 'Spare settings', icon: I.gear, onClick: settingsSheet }],

  render(view, el) {
    // Opening the Add tab starts on Expense with the default sharing choice, unless we came from "Add income".
    if (view === 'add' && lastView !== 'add') { if (!keepMode) { addMode = 'out'; selVis = null; } keepMode = false; }
    lastView = view;
    el.innerHTML = { month: vMonth, fixed: vFixed, add: vAdd, insights: vInsights, team: vTeam }[view]();
    bind(el);
    if (view === 'insights') requestAnimationFrame(drawChart);
  },

  calItems(ym) {
    if (!S) return [];
    const [y, m] = ym.split('-').map(Number), last = new Date(y, m, 0).getDate();
    return S.fixed.filter(f => f.due).map(f => ({ date: `${ym}-${pad(Math.min(f.due, last))}`, kind: 'due', title: f.name, sub: money(f.amt) + ' due', href: '#/spare/fixed' }));
  },
  monthStats(ym) { return S ? stats(ym) : null; }, // for the Year app's monthly review

  summary() {
    const k = curYM(), s = stats(k), dl = daysIn(k) - +today().slice(8) + 1;
    const quick = [{ label: '+ Add expense', href: '#/spare/add' }, { label: 'Insights', href: '#/spare/insights' }];
    if (shareOn()) quick.push({ label: 'Team', href: '#/spare/team' });
    const nx = upcoming()[0];
    const note = nx && nx.n.days <= 7 ? 'Next due ' + whenText(nx.n).split(' · ')[0] + ': ' + nx.f.name + ' · ' + money(nx.f.amt) : '';
    if (!s.income) return { label: ymLabel(k, 1), value: s.spent ? money(s.spent) + ' spent' : 'Set up your month', sub: S.fixed.length ? 'Add this month’s salary under Add → Money in' : 'Add fixed costs, then your salary under Add → Money in', note, quick };
    return { label: 'Left to spend in ' + ymLabel(k, 1), value: money(s.saved), over: s.saved < 0,
      sub: s.saved > 0 ? money(s.saved / dl) + ' a day for ' + dl + ' days · ' + money(s.spent) + ' spent' : 'Over by ' + money(-s.saved),
      meter: s.spare > 0 ? s.spent / s.spare * 100 : 100, note, quick };
  },

  importLegacy(obj) {
    if (!isSpare(obj)) return false;
    const d = normalize(obj); delete d.sample; ctx.store.set('data', d); return true;
  },
};
