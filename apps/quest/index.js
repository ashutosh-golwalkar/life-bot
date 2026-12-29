// Quest: daily tasks and exercise, as a game. XP for everything you do, levels, and a daily streak.
// Exercise follows four tracks (home, walk/run, yoga, gym) that start easy and step up as sessions feel right.
import { esc, uid, pad, today, dayLabel } from '../../core/ui.js';
import { TYPES, WARMUP, PROGRAM, DEFAULT_WEEK } from './program.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  app: svg('<path d="M12 2l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 16.8 6.1 20l1.3-6.5L2.5 8.9l6.6-.8z"/>'),
  today: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>'),
  ex: svg('<path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/>'),
  tasks: svg('<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'),
  progress: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  flame: svg('<path d="M12 22c4 0 7-2.8 7-7 0-3.5-2.2-5.8-3.6-7.6-.4 1.7-1.3 2.9-2.4 3.6C13.6 7.4 12 4.2 9 2c.2 3.3-1.4 5.4-3 7.3C4.8 10.8 5 12.8 5 15c0 4.2 3 7 7 7z"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
};
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const XP = { easy: 10, medium: 20, hard: 30 };
const XP_LABEL = { 10: 'Easy', 20: 'Medium', 30: 'Hard' };
const BONUS = 25, REST_XP = 20;
// A task you don't finish costs XP when its day ends: easy ones cost the most, since they're the easiest to do.
const MISS = { 10: 2, 20: 1.5, 30: 1 };
const missXP = xp => Math.round(xp * (MISS[xp] || 1));
const workoutXP = stage => 40 + 5 * (stage + 1);
const TITLES = [[1, 'Rookie'], [3, 'Explorer'], [5, 'Achiever'], [8, 'Warrior'], [12, 'Champion'], [16, 'Hero'], [20, 'Legend'], [30, 'Mythic']];
const SUGGEST = ['Drink 8 glasses of water', 'Read 20 pages', 'Meditate 10 minutes', 'No phone for the first hour', 'Plan tomorrow', 'In bed by 11 pm', 'Eat a fruit', 'Journal for 5 minutes'];
// Level L starts at 50·L·(L−1) XP: 0, 100, 300, 600, 1000…
const levelOf = xp => Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2);
const levelStart = L => 50 * L * (L - 1);
const titleOf = L => [...TITLES].reverse().find(([l]) => L >= l)[1];
const wd = d => (new Date(d + 'T00:00').getDay() + 6) % 7;
const dateAdd = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };

let S, ctx;
const ui = { ticks: new Set(), tickDay: '', warm: false };
const save = () => ctx.store.set('data', S);
const blank = () => ({ v: 1, tasks: [], log: {}, ex: {}, week: [...DEFAULT_WEEK], swap: {}, best: 0 });

// ---------- the day ----------
const day = d => (S.log[d] ||= { t: {} });
const peek = d => S.log[d] || { t: {} };
const typeOf = d => S.swap[d] || S.week[wd(d)] || 'rest';
const tasksFor = d => S.tasks.filter(t => t.days.includes(wd(d)) && (t.since || '0000') <= d);
const trackOf = type => (S.ex[type] ||= { stage: 0, pts: 0, hard: 0, done: 0 });
const stageOf = type => PROGRAM[type][Math.min(trackOf(type).stage, PROGRAM[type].length - 1)];
function status(d) {
  const L = peek(d), tasks = tasksFor(d), rest = typeOf(d) === 'rest';
  const done = tasks.filter(t => L.t[t.id] != null).length + (!rest && L.w ? 1 : 0);
  const total = tasks.length + (rest ? 0 : 1);
  return { done, total, pct: L.tot ? Math.min(1, done / L.tot) : total ? done / total : null, perfect: total > 0 && done >= total };
}
// Called after every change to a day: records its size and gives or takes back the perfect-day bonus.
function settle(d) {
  const L = day(d), s = status(d);
  L.tot = s.total;
  if (s.perfect && !L.b) { L.b = BONUS; return 'perfect'; }
  if (!s.perfect && L.b) delete L.b;
  return '';
}
const dayXP = L => Object.values(L.t || {}).reduce((a, b) => a + b, 0) + (L.w?.xp || 0) + (L.b || 0);
const lostXP = L => (L.miss || []).reduce((a, m) => a + m.xp, 0);
// Day by day: what you earned minus what missed tasks cost. XP never drops below 0.
const totalXP = () => Object.keys(S.log).sort().reduce((x, d) => Math.max(0, x + dayXP(S.log[d]) - lostXP(S.log[d])), 0);
// When a day is over, record the tasks left undone and what they cost. Kept with the day, so editing or
// deleting a task later doesn't change past days. Days before this feature existed are never charged.
function closeDays() {
  const t = today(), y = dateAdd(t, -1);
  if (!S.closed) { S.closed = y; return; }
  if (S.closed >= y) return;
  const before = levelOf(totalXP()), hit = [];
  for (let d = dateAdd(S.closed, 1); d <= y; d = dateAdd(d, 1)) {
    const L = peek(d), miss = tasksFor(d).filter(k => L.t[k.id] == null).map(k => ({ id: k.id, name: k.name, xp: missXP(k.xp) }));
    if (miss.length) { const D = day(d); D.miss = miss; if (D.tot == null) D.tot = status(d).total; hit.push(d); }
  }
  S.closed = y;
  if (hit.length) S.notice = { days: hit, from: before };
  save();
}
// A day counts towards the streak when at least 70% of it is done. Days with nothing planned don't break it,
// and today only adds once it reaches 70% (until midnight it can't break the streak).
function streak() {
  let n = 0, d = today(); const t = status(d);
  if (t.pct != null && t.pct >= 0.7) n++;
  for (let i = 0; i < 3650; i++) {
    d = dateAdd(d, -1);
    if (d < firstDay()) break;
    const s = status(d);
    if (s.pct == null) continue;
    if (s.pct >= 0.7) n++; else break;
  }
  return n;
}
const firstDay = () => Object.keys(S.log).sort()[0] || today();

// ---------- celebrations ----------
function celebrate(before, msg) {
  const after = levelOf(totalXP());
  if (after > before) {
    const o = document.createElement('div');
    o.className = 'qs-levelup';
    o.innerHTML = `<div class="qs-confetti">${Array.from({ length: 40 }, (_, i) => `<i style="--x:${Math.random() * 100}vw;--d:${(Math.random() * 0.8).toFixed(2)}s;--c:${['#f2b01e', '#e0703a', '#2c9a6a', '#7a6bd6', '#2f7fc8'][i % 5]}"></i>`).join('')}</div>
      <div class="qs-lucard"><small>Level up!</small><b>Level ${after}</b><span>${titleOf(after)}</span><button class="btn">Keep going</button></div>`;
    document.body.append(o);
    const close = () => o.remove();
    o.querySelector('button').onclick = close; setTimeout(close, 6000);
  } else if (msg) ctx.toast(msg);
}
function popXP(el, n) {
  if (!el || !n) return;
  const r = el.getBoundingClientRect(), p = document.createElement('span');
  p.className = 'qs-pop'; p.textContent = '+' + n + ' XP';
  p.style.left = r.right - 70 + 'px'; p.style.top = r.top + scrollY + 'px';
  document.body.append(p); setTimeout(() => p.remove(), 1000);
}

// ---------- Today ----------
const ring = (pct, perfect) => { const c = 2 * Math.PI * 26; return `<svg class="qs-ring${perfect ? ' perfect' : ''}" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="26" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - (pct || 0))}"/></svg>`; };
function hero() {
  const xp = totalXP(), L = levelOf(xp), a = levelStart(L), b = levelStart(L + 1), st = streak();
  return `<section class="qs-hero">
    <div class="qs-lvl"><span class="qs-badge"><small>LVL</small>${L}</span>
      <div class="qs-lv"><b>${titleOf(L)}</b><small>${xp - a} / ${b - a} XP to level ${L + 1}</small><div class="qs-xpbar"><i style="width:${(xp - a) / (b - a) * 100}%"></i></div></div>
      <div class="qs-streak${st ? ' on' : ''}">${I.flame}<b class="num">${st}</b><small>day${st === 1 ? '' : 's'}</small></div></div>`;
}
function missBanner() {
  const n = S.notice; if (!n) return '';
  const miss = n.days.flatMap(d => (S.log[d]?.miss || []).map(m => ({ ...m, d })));
  if (!miss.length) { delete S.notice; return ''; }
  const lost = miss.reduce((a, m) => a + m.xp, 0), now = levelOf(totalXP()), one = n.days.length === 1;
  const when = one ? (n.days[0] === dateAdd(today(), -1) ? 'yesterday' : 'on ' + dayLabel(n.days[0])) : `over ${n.days.length} days`;
  const list = miss.slice(0, 6).map(m => `<li><span>${esc(m.name)}${one ? '' : ` <small>${dayLabel(m.d)}</small>`}</span><b>−${m.xp}</b></li>`).join('');
  return `<div class="qs-miss"><div class="qs-misshd"><b>−${lost} XP</b><span>${miss.length} task${miss.length > 1 ? 's' : ''} missed ${when}${now < n.from ? ` · down to level ${now}` : ''}</span></div>
    <ul>${list}${miss.length > 6 ? `<li><span>and ${miss.length - 6} more</span></li>` : ''}</ul>
    <button class="btn ghost" data-missok="1">Got it, I’ll do better today</button></div>`;
}
function vToday() {
  const d = today(), s = status(d), L = peek(d), type = typeOf(d), tasks = tasksFor(d);
  const tr = type !== 'rest' ? trackOf(type) : null, stg = type !== 'rest' ? stageOf(type) : null;
  return hero() + `
      <div class="qs-day">${ring(s.pct, s.perfect)}<div><b>${s.total ? `${s.done} of ${s.total} done` : 'Nothing planned today'}</b>
        <small>${s.perfect ? `Perfect day! +${BONUS} XP earned` : s.total ? `Finish everything for a +${BONUS} XP bonus` : 'Add daily tasks to start earning XP'}</small>${!s.perfect && tasks.some(t => L.t[t.id] == null) ? `<small class="qs-risk">At midnight, unfinished tasks cost −${tasks.filter(t => L.t[t.id] == null).reduce((a, t) => a + missXP(t.xp), 0)} XP</small>` : ''}</div></div>
    </section>
    ${missBanner()}
    <div class="sec"><h2>Today’s workout</h2><p class="sub">${dayLabel(d, { weekday: 'long' })}</p></div>
    <a class="qs-wcard${L.w ? ' done' : ''}" href="#/quest/ex" style="--tc:${TYPES[type].color}">
      <span class="qs-wico">${L.w ? I.check : I.ex}</span>
      <span class="t"><b>${TYPES[type].name}</b><small>${type === 'rest' ? (L.w ? `Stretched · +${REST_XP} XP` : 'Recovery day · optional gentle stretch') : L.w ? `Done · +${L.w.xp} XP` : `Stage ${tr.stage + 1}: ${esc(stg.name)} · about ${stg.min} min · +${workoutXP(tr.stage)} XP`}</small></span>
      <span class="qs-go">${L.w ? 'View' : type === 'rest' ? 'Open' : 'Start'}</span></a>
    <div class="sec"><h2>Daily tasks</h2><a class="lnk" href="#/quest/tasks">${S.tasks.length ? 'Edit' : 'Add'}</a></div>
    ${tasks.length ? `<div class="qs-list">${tasks.map(t => { const on = L.t[t.id] != null; return `<button class="qs-task${on ? ' on' : ''}" data-tick="${esc(t.id)}" aria-pressed="${on}"><span class="qs-check">${on ? I.check : ''}</span><span class="t">${esc(t.name)}${on ? '' : `<small class="qs-cost">Miss it: −${missXP(t.xp)} XP</small>`}</span><span class="qs-xp">+${t.xp}</span></button>`; }).join('')}</div>`
      : `<div class="empty">${S.tasks.length ? 'No tasks for today.' : 'Add the things you want to do every day, and earn XP for each one.'}<br><br><a class="btn" href="#/quest/tasks">${S.tasks.length ? 'See your tasks' : 'Add daily tasks'}</a></div>`}`;
}

// ---------- Exercise ----------
function vEx() {
  const d = today(), L = peek(d), type = typeOf(d), rest = type === 'rest';
  if (ui.tickDay !== d + type) { ui.ticks = new Set(); ui.tickDay = d + type; }
  const swap = `<div class="chips qs-swap">${Object.entries(TYPES).map(([k, v]) => `<button class="chip" data-swap="${k}" aria-pressed="${k === type}" style="--tc:${v.color}">${v.short}</button>`).join('')}</div>`;
  let body;
  if (rest) {
    const items = PROGRAM.yoga[0].items.slice(0, 4);
    body = `<div class="qs-card" style="--tc:${TYPES.rest.color}"><h3>Rest day</h3><p class="sub">Recovery is part of getting fitter. If you feel like moving, try this gentle 10-minute stretch.</p>
      ${items.map((x, i) => exRow(x, 'r' + i)).join('')}
      ${L.w ? `<p class="qs-donemsg">${I.check} Stretched today · +${REST_XP} XP <button class="lnk" data-undo="1">Undo</button></p>` : `<button class="btn wide" data-restdone="1">I stretched · +${REST_XP} XP</button>`}</div>`;
  } else {
    const tr = trackOf(type), stg = stageOf(type), n = PROGRAM[type].length;
    body = `<div class="qs-card" style="--tc:${TYPES[type].color}">
      <div class="qs-stagehd"><span>Stage ${tr.stage + 1} of ${n}</span><span>about ${stg.min} min</span></div>
      <h3>${esc(stg.name)}</h3>
      ${tr.stage < n - 1 ? `<div class="qs-next"><span>Next stage</span>${[0, 1, 2].map(i => `<i class="${tr.pts >= i + 1 ? 'on' : tr.pts > i ? 'half' : ''}"></i>`).join('')}</div>` : '<div class="qs-next"><span>Top stage reached</span></div>'}
      ${stg.note ? `<p class="note" style="margin:8px 0 0">${esc(stg.note)}</p>` : ''}
      ${type === 'home' || type === 'gym' ? `<button class="qs-warm" data-warm="1" aria-expanded="${ui.warm}">Warm-up first · 3 min <span>${ui.warm ? '▴' : '▾'}</span></button>${ui.warm ? WARMUP.map((x, i) => exRow(x, 'w' + i)).join('') : ''}` : ''}
      <div class="qs-exlist">${stg.items.map((x, i) => exRow(x, i)).join('')}</div>
      ${L.w ? `<p class="qs-donemsg">${I.check} Done today · +${L.w.xp} XP · felt ${({ easy: 'too easy', right: 'just right', hard: 'too hard' })[L.w.rating]} <button class="lnk" data-undo="1">Undo</button></p>`
        : `<button class="btn wide" data-finish="1">I did this workout · +${workoutXP(tr.stage)} XP</button>`}</div>`;
  }
  const tracks = ['home', 'walk', 'yoga', 'gym'].map(k => { const t = trackOf(k), n = PROGRAM[k].length; return `<button class="qs-track" data-track="${k}" style="--tc:${TYPES[k].color}"><span class="t"><b>${TYPES[k].name}</b><small>Stage ${t.stage + 1} of ${n}: ${esc(PROGRAM[k][t.stage].name)} · ${t.done} session${t.done === 1 ? '' : 's'}</small></span><span class="qs-tbar"><i style="width:${(t.stage + Math.min(t.pts, 3) / 3) / n * 100}%"></i></span></button>`; }).join('');
  const week = WD.map((w, i) => `<label class="qs-wkrow${i === wd(d) ? ' today' : ''}"><span>${w}</span><select data-week="${i}">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${S.week[i] === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>`).join('');
  return `<div class="qs-pad"><span class="lbl" style="margin:0">Today’s workout${S.swap[d] ? ' (changed for today)' : ''}</span>${swap}</div>${body}
    <p class="note qs-safe">Start easy and stop if anything hurts. If you have a health condition or injury, check with a doctor first.</p>
    <div class="sec"><h2>Your tracks</h2><p class="sub">Each moves up a stage after about three sessions that feel right. Tap to change a stage.</p></div>
    <div class="qs-list">${tracks}</div>
    <div class="sec"><h2>Weekly plan</h2><p class="sub">The workout suggested for each day</p></div>
    <div class="qs-week">${week}</div>`;
}
function exRow([name, dose, cue], key) {
  const on = ui.ticks.has(String(key));
  return `<button class="qs-ex${on ? ' on' : ''}" data-extick="${key}"><span class="qs-check">${on ? I.check : ''}</span><span class="t"><b>${esc(name)}</b><small>${esc(cue)}</small></span><span class="qs-dose">${esc(dose)}</span></button>`;
}
// Finished a workout: how did it feel? That decides when the track moves up.
function finishSheet() {
  const d = today(), type = typeOf(d), tr = trackOf(type);
  ctx.sheet.open(`<h3>Nice work!</h3><p class="sub">How did it feel? This sets when you move up a stage.</p>
    <div class="qs-rate">${[['easy', 'Too easy', 'Move up sooner'], ['right', 'Just right', 'Keep building'], ['hard', 'Too hard', 'Stay here a bit longer']].map(([k, l, s]) => `<button class="qs-rbtn" data-rate="${k}"><b>${l}</b><small>${s}</small></button>`).join('')}</div>
    <div class="acts"><button class="btn ghost" data-close>Not yet</button></div>`, el => {
    el.onclick = e => {
      const r = e.target.closest('[data-rate]'); if (!r) return;
      ctx.sheet.close();
      const before = levelOf(totalXP()), snap = JSON.stringify({ t: tr, L: S.log[d] || null });
      const xp = workoutXP(tr.stage);
      day(d).w = { type, stage: tr.stage, rating: r.dataset.rate, xp, at: Date.now() };
      tr.done++;
      const rate = r.dataset.rate; let msg = `Workout done · +${xp} XP`;
      if (rate === 'easy') { tr.pts += 1.5; tr.hard = 0; } else if (rate === 'right') { tr.pts += 1; tr.hard = 0; } else { tr.pts = Math.max(0, tr.pts - 0.5); tr.hard++; }
      if (tr.pts >= 3 && tr.stage < PROGRAM[type].length - 1) { tr.stage++; tr.pts = 0; msg = `Stage up! ${TYPES[type].name}: ${PROGRAM[type][tr.stage].name}`; }
      if (settle(d) === 'perfect') msg += ` · Perfect day! +${BONUS} XP`;
      save(); ctx.refresh();
      celebrate(before, null);
      ctx.toast(msg, () => { const o = JSON.parse(snap); S.ex[type] = o.t; if (o.L) S.log[d] = o.L; else delete S.log[d]; save(); ctx.refresh(); });
      if (rate === 'hard' && tr.hard >= 2 && tr.stage > 0) setTimeout(() => ctx.sheet.confirm('Go back a stage?', `${TYPES[type].name} has felt too hard twice in a row. Going back to “${PROGRAM[type][tr.stage - 1].name}” for a while is a good way to keep progressing.`, 'Go back a stage', () => { tr.stage--; tr.pts = 0; tr.hard = 0; save(); ctx.refresh(); }), 400);
    };
  });
}
function stageSheet(type) {
  const tr = trackOf(type);
  ctx.sheet.open(`<h3>${TYPES[type].name}</h3><p class="sub">Pick the stage that matches you. The plan builds up from there.</p>
    <div class="qs-list" style="padding:0">${PROGRAM[type].map((s, i) => `<button class="qs-stagepick${i === tr.stage ? ' on' : ''}" data-stage="${i}"><b>Stage ${i + 1}: ${esc(s.name)}</b><small>${esc(s.items.slice(0, 3).map(x => x[0] + ' ' + x[1]).join(' · '))}</small></button>`).join('')}</div>
    <div class="acts"><button class="btn ghost" data-close>Close</button></div>`, el => {
    el.onclick = e => { const b = e.target.closest('[data-stage]'); if (!b) return; tr.stage = +b.dataset.stage; tr.pts = 0; tr.hard = 0; save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(`${TYPES[type].name}: stage ${tr.stage + 1}`); };
  });
}

// ---------- Tasks ----------
const daysText = days => days.length === 7 ? 'Every day' : days.length === 5 && [0, 1, 2, 3, 4].every(i => days.includes(i)) ? 'Weekdays' : days.length === 2 && days.includes(5) && days.includes(6) ? 'Weekends' : days.map(i => WD[i]).join(', ');
function vTasks() {
  const used = new Set(S.tasks.map(t => t.name.toLowerCase()));
  const sugg = SUGGEST.filter(s => !used.has(s.toLowerCase()));
  return `<div class="sec"><h2>Daily tasks</h2><p class="sub">${S.tasks.length ? `${S.tasks.length} task${S.tasks.length > 1 ? 's' : ''} · tap one to change it` : 'The things you want to do regularly. Each one earns XP when you tick it off.'}</p><p class="sub">Missed tasks cost XP at midnight: easy 2×, medium 1.5×, hard 1×.</p></div>
    ${S.tasks.length ? `<div class="qs-list">${S.tasks.map(t => `<button class="qs-trow" data-edit="${esc(t.id)}"><span class="t"><b>${esc(t.name)}</b><small>${daysText(t.days)}</small></span><span class="qs-xp">${XP_LABEL[t.xp] || ''} +${t.xp}</span></button>`).join('')}</div>` : ''}
    <div class="acts pad"><button class="btn" data-newtask="1">${I.plus} Add a task</button></div>
    ${sugg.length ? `<div class="sec"><h2>Ideas</h2><p class="sub">Tap to add as a daily task</p></div><div class="chips qs-sugg">${sugg.map(s => `<button class="chip" data-sugg="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>` : ''}`;
}
function taskSheet(id) {
  const t = id ? S.tasks.find(x => x.id === id) : null;
  const d = t ? { ...t } : { name: '', xp: XP.easy, days: [0, 1, 2, 3, 4, 5, 6] };
  ctx.sheet.open(`<h3>${t ? 'Edit task' : 'New daily task'}</h3>
    <form id="qsF"><label class="lbl" for="qsN">Task</label><input class="fld" id="qsN" maxlength="80" required value="${esc(d.name)}" placeholder="e.g. Read 20 pages">
    <span class="lbl">How hard is it?</span><div class="chips" data-g="xp">${Object.entries(XP).map(([k, v]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${d.xp === v}">${XP_LABEL[v]} · +${v} XP</button>`).join('')}</div>
    <p class="note" style="margin:6px 0 0">Not done by midnight: easy −${missXP(10)} XP (2×), medium −${missXP(20)} XP (1.5×), hard −${missXP(30)} XP.</p>
    <span class="lbl">Which days?</span><div class="chips qs-days" data-g="days">${WD.map((w, i) => `<button type="button" class="chip" data-day="${i}" aria-pressed="${d.days.includes(i)}">${w}</button>`).join('')}</div>
    <div class="acts">${t ? '<button type="button" class="btn danger" id="qsDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">${t ? 'Save' : 'Add task'}</button></div></form>`, el => {
    el.onclick = e => {
      const x = e.target.closest('[data-g="xp"] [data-v]'); if (x) el.querySelectorAll('[data-g="xp"] [data-v]').forEach(c => c.setAttribute('aria-pressed', c === x));
      const dd = e.target.closest('[data-day]'); if (dd) dd.setAttribute('aria-pressed', dd.getAttribute('aria-pressed') !== 'true');
      if (e.target.closest('#qsDel')) {
        const i = S.tasks.indexOf(t); S.tasks.splice(i, 1); settle(today()); save(); ctx.sheet.close(); ctx.refresh();
        ctx.toast('Task deleted', () => { S.tasks.splice(i, 0, t); settle(today()); save(); ctx.refresh(); });
      }
    };
    el.querySelector('#qsF').onsubmit = e => {
      e.preventDefault();
      const days = [...el.querySelectorAll('[data-day][aria-pressed=true]')].map(b => +b.dataset.day);
      if (!days.length) return ctx.toast('Pick at least one day');
      const rec = { name: el.querySelector('#qsN').value.trim(), xp: +el.querySelector('[data-g="xp"] [aria-pressed=true]').dataset.v, days };
      if (!rec.name) return;
      if (t) Object.assign(t, rec); else S.tasks.push({ id: uid(), since: today(), ...rec });
      settle(today()); save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(t ? 'Task saved' : 'Task added');
    };
  });
}

// ---------- Progress ----------
function vProgress() {
  const xp = totalXP(), L = levelOf(xp), st = streak(); S.best = Math.max(S.best || 0, st);
  const t = today(), start = dateAdd(t, -(wd(t) + 7 * 4)); // five weeks, Monday first
  let cells = '';
  for (let d = start; d <= t; d = dateAdd(d, 1)) {
    const s = status(d), p = s.pct, lvl = p == null ? 'none' : s.perfect ? 'p' : p >= 0.7 ? 'h' : p >= 0.4 ? 'm' : p > 0 ? 'l' : 'z';
    cells += `<span class="qs-hm ${lvl}${d === t ? ' today' : ''}" title="${dayLabel(d)}${p != null ? ': ' + Math.round(p * 100) + '%' : ''}"><small>${+d.slice(8)}</small></span>`;
  }
  const logs = Object.values(S.log), workouts = logs.filter(x => x.w && x.w.type !== 'rest');
  const byType = Object.fromEntries(['home', 'walk', 'yoga', 'gym'].map(k => [k, workouts.filter(x => x.w.type === k).length]));
  const tasksDone = logs.reduce((a, x) => a + Object.keys(x.t || {}).length, 0), perfect = logs.filter(x => x.b).length;
  const missed = logs.reduce((a, x) => a + (x.miss || []).length, 0), lost = logs.reduce((a, x) => a + lostXP(x), 0);
  return `<section class="qs-hero">${hero().replace('<section class="qs-hero">', '')}</section>
    <div class="qs-stats"><div><b class="num">${xp}</b><span>total XP</span></div><div><b class="num">${S.best}</b><span>best streak</span></div><div><b class="num">${perfect}</b><span>perfect days</span></div><div><b class="num">${tasksDone}</b><span>tasks done</span></div></div>
    ${missed ? `<p class="note">${missed} task${missed > 1 ? 's' : ''} missed so far, costing ${lost} XP.</p>` : ''}
    <div class="sec"><h2>Last 5 weeks</h2><p class="sub">How much of each day you completed</p></div>
    <div class="qs-heat">${WD.map(w => `<span class="qs-wd">${w[0]}</span>`).join('')}${cells}</div>
    <div class="qs-legend"><span><i class="qs-hm z"></i>0%</span><span><i class="qs-hm m"></i>40%+</span><span><i class="qs-hm h"></i>70%+</span><span><i class="qs-hm p"></i>Perfect</span></div>
    <div class="sec"><h2>Workouts</h2><p class="sub">${workouts.length} done</p></div>
    <div class="qs-list">${Object.entries(byType).map(([k, n]) => `<div class="qs-trow static"><span class="t"><b>${TYPES[k].name}</b><small>Stage ${trackOf(k).stage + 1}: ${esc(stageOf(k).name)}</small></span><span class="qs-xp" style="--tc:${TYPES[k].color}">${n}</span></div>`).join('')}</div>
    <div class="sec"><h2>Titles</h2><p class="sub">Level up to unlock them</p></div>
    <div class="qs-titles">${TITLES.map(([l, n]) => `<div class="qs-title${L >= l ? ' on' : ''}">${L >= l ? I.check : I.lock}<b>${n}</b><small>Level ${l}</small></div>`).join('')}</div>`;
}

// ---------- module ----------
export default {
  id: 'quest',
  name: 'Quest',
  desc: 'Daily tasks and exercise, as a game',
  icon: I.app,
  css: 'apps/quest/quest.css',
  tabs: [
    { id: 'today', label: 'Today', icon: I.today },
    { id: 'ex', label: 'Exercise', icon: I.ex },
    { id: 'tasks', label: 'Tasks', icon: I.tasks },
    { id: 'progress', label: 'Progress', icon: I.progress },
  ],

  backup: ['data'], // also saved to your Google account when signed in (core/sync.js)

  async init(c) {
    ctx = c;
    const d = ctx.store.get('data');
    S = d && Array.isArray(d.tasks) && d.log ? d : blank();
    S.ex ||= {}; S.swap ||= {}; if (!Array.isArray(S.week) || S.week.length !== 7) S.week = [...DEFAULT_WEEK];
    for (const k of Object.keys(S.swap)) if (k < dateAdd(today(), -7)) delete S.swap[k]; // old day swaps
    closeDays();
  },

  render(view, el) {
    closeDays(); // the app may have stayed open past midnight
    el.innerHTML = { today: vToday, ex: vEx, tasks: vTasks, progress: vProgress }[view]();
    el.onclick = e => {
      const t = e.target, d = today();
      if (t.closest('[data-missok]')) { delete S.notice; save(); ctx.refresh(); return; }
      const tk = t.closest('[data-tick]');
      if (tk) {
        const task = S.tasks.find(x => x.id === tk.dataset.tick); if (!task) return;
        const before = levelOf(totalXP()), L = day(d), on = L.t[task.id] != null;
        if (on) delete L.t[task.id]; else L.t[task.id] = task.xp;
        const perfect = !on && settle(d) === 'perfect'; if (on) settle(d);
        save();
        if (!on) popXP(tk, task.xp + (perfect ? BONUS : 0));
        ctx.refresh();
        celebrate(before, perfect ? `Perfect day! +${BONUS} XP bonus` : null);
        return;
      }
      const sw = t.closest('[data-swap]'); if (sw) { if (sw.dataset.swap === S.week[wd(d)]) delete S.swap[d]; else S.swap[d] = sw.dataset.swap; settle(d); save(); ctx.refresh(); return; }
      const ex = t.closest('[data-extick]'); if (ex) { const k = ex.dataset.extick; ui.ticks.has(k) ? ui.ticks.delete(k) : ui.ticks.add(k); ex.classList.toggle('on'); ex.querySelector('.qs-check').innerHTML = ui.ticks.has(k) ? I.check : ''; return; }
      if (t.closest('[data-warm]')) { ui.warm = !ui.warm; ctx.refresh(); return; }
      if (t.closest('[data-finish]')) { finishSheet(); return; }
      if (t.closest('[data-restdone]')) {
        const before = levelOf(totalXP());
        day(d).w = { type: 'rest', stage: 0, rating: 'right', xp: REST_XP, at: Date.now() };
        const perfect = settle(d) === 'perfect'; save(); ctx.refresh();
        celebrate(before, `Stretched · +${REST_XP} XP${perfect ? ` · Perfect day! +${BONUS} XP` : ''}`); return;
      }
      if (t.closest('[data-undo]')) {
        const L = day(d), w = L.w; if (!w) return;
        if (w.type !== 'rest') { const tr = trackOf(w.type); tr.done = Math.max(0, tr.done - 1); }
        delete L.w; settle(d); save(); ctx.refresh();
        ctx.toast('Workout removed for today', () => { day(d).w = w; if (w.type !== 'rest') trackOf(w.type).done++; settle(d); save(); ctx.refresh(); });
        return;
      }
      const tr = t.closest('[data-track]'); if (tr) { stageSheet(tr.dataset.track); return; }
      if (t.closest('[data-newtask]')) { taskSheet(); return; }
      const ed = t.closest('[data-edit]'); if (ed) { taskSheet(ed.dataset.edit); return; }
      const sg = t.closest('[data-sugg]'); if (sg) { S.tasks.push({ id: uid(), since: today(), name: sg.dataset.sugg, xp: XP.easy, days: [0, 1, 2, 3, 4, 5, 6] }); settle(d); save(); ctx.refresh(); ctx.toast('Added: ' + sg.dataset.sugg); }
    };
    el.onchange = e => { const w = e.target.closest('[data-week]'); if (w) { S.week[+w.dataset.week] = w.value; settle(today()); save(); ctx.refresh(); ctx.toast(WD[+w.dataset.week] + ': ' + TYPES[w.value].name); } };
  },

  summary() {
    if (!S) return {};
    const d = today(), s = status(d), type = typeOf(d), L = levelOf(totalXP()), st = streak(), w = peek(d).w;
    return {
      label: `Level ${L} · ${st}-day streak`,
      value: s.total ? `${s.done} / ${s.total} done` : 'Plan your day',
      sub: type === 'rest' ? 'Rest day' + (w ? ' · stretched' : '') : `${TYPES[type].name}: ${w ? 'done' : `stage ${trackOf(type).stage + 1}, about ${stageOf(type).min} min`}`,
      note: s.perfect ? `Perfect day! +${BONUS} XP` : S.notice ? 'Missed tasks cost you XP' : '',
      meter: s.total ? s.done / s.total * 100 : 0,
      quick: [{ label: 'Today', href: '#/quest/today' }, { label: w || type === 'rest' ? 'Exercise' : 'Start workout', href: '#/quest/ex' }],
    };
  },
};
