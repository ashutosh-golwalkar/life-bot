// Quest: daily tasks and exercise, as a game. XP for everything you do, levels, and a daily streak.
// Exercise follows four tracks (home, walk/run, yoga, gym) that start easy and step up as sessions feel right.
import { esc, uid, pad, today, dayLabel } from '../../core/ui.js';
import { TYPES, WARMUP, PROGRAM, DEFAULT_WEEK } from './program.js';
import { pondInto } from '../../core/pond.js';
const isPond = () => document.documentElement.dataset.theme === 'pond';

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
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
};
// Health: steps goal gives XP like water; sleep is just tracked. Quick workouts count as the day's workout.
const STEPS_XP = 10;
const ACTS = ['Walk', 'Run', 'Gym', 'Yoga', 'Pilates', 'Dance', 'Cycle', 'Swim', 'Sport', 'Other'];
const MINS = [15, 20, 30, 45, 60, 90];
// Extras that sit outside the day total (they never change the streak, perfect-day bonus or midnight penalty).
const TODO_XP = 5, MOOD_XP = 5, WATER_XP = 10;
const MOODS = [[5, '😄', 'Great'], [4, '🙂', 'Good'], [3, '😐', 'Okay'], [2, '😕', 'Low'], [1, '😣', 'Rough']];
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
const ui = { ticks: new Set(), tickDay: '', warm: false, filter: 'all', upcoming: false, act: 'Walk', min: 30, pour: false };
const save = () => ctx.store.set('data', S);
const blank = () => ({ v: 1, tasks: [], log: {}, ex: {}, week: [...DEFAULT_WEEK], swap: {}, best: 0, todos: [], waterGoal: 8 });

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
const sumv = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
// t: daily tasks, w: workout, b: perfect-day bonus, td: to-dos ticked that day, mx: mood, wx: water goal, sx: steps goal
const dayXP = L => sumv(L.t) + (L.w?.xp || 0) + (L.b || 0) + sumv(L.td) + (L.mx || 0) + (L.wx || 0) + (L.sx || 0);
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

// ---------- task streaks ----------
const scheduled = (t, d) => t.days.includes(wd(d)) && (t.since || '0000') <= d;
const didTask = (t, d) => peek(d).t[t.id] != null;
// Scheduled days in a row that were done, counting back from today. Today only adds once it's done
// (until midnight it can't break the streak). Days the task isn't planned are skipped.
function taskStreak(t) {
  let n = 0, d = today();
  if (scheduled(t, d) && didTask(t, d)) n++;
  for (let i = 0; i < 3650; i++) {
    d = dateAdd(d, -1);
    if ((t.since || '0000') > d) break;
    if (!scheduled(t, d)) continue;
    if (didTask(t, d)) n++; else break;
  }
  return n;
}
// Last 7 days, oldest first: done, missed, off (not planned) or today (not done yet)
function lastWeek(t) {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = dateAdd(today(), -i);
    out.push(!scheduled(t, d) ? 'off' : didTask(t, d) ? 'done' : i === 0 ? 'today' : 'miss');
  }
  return out;
}

// ---------- to-dos ----------
// One-off to-dos: { id, text, date, done (the day it was ticked) }. Unfinished ones move to the next day
// and never cost XP; ticking one gives TODO_XP on the day it's ticked (log[day].td).
const todosToday = () => {
  const t = today(), list = (S.todos || []).filter(x => x.done ? x.done === t : x.date <= t);
  return list.sort((a, b) => (!!a.done - !!b.done) || a.date.localeCompare(b.date) || a.added - b.added);
};
const upcoming = () => (S.todos || []).filter(x => !x.done && x.date > today()).sort((a, b) => a.date.localeCompare(b.date) || a.added - b.added);
const fromText = d => { const y = dateAdd(today(), -1); return d === y ? 'from yesterday' : 'from ' + dayLabel(d); };
function todoRow(x) {
  const on = !!x.done, late = !on && x.date < today();
  return `<div class="qs-todo${on ? ' on' : ''}"><button class="qs-todotick" data-todo="${esc(x.id)}" aria-pressed="${on}"><span class="qs-check">${on ? I.check : ''}</span><span class="t">${esc(x.text)}${late ? `<small class="qs-late">${fromText(x.date)}</small>` : ''}</span><span class="qs-xp">+${TODO_XP}</span></button><button class="qs-todoed" data-todoedit="${esc(x.id)}" aria-label="Edit to-do">${I.edit}</button></div>`;
}
function todoSheet(id) {
  const x = S.todos.find(t => t.id === id); if (!x) return;
  ctx.sheet.open(`<h3>Edit to-do</h3><form id="tdF"><label class="lbl" for="tdT">To-do</label><input class="fld" id="tdT" maxlength="120" required value="${esc(x.text)}">
    <label class="lbl" for="tdD">Day</label><input class="fld" type="date" id="tdD" value="${esc(x.date)}" ${x.done ? 'disabled' : ''}>
    ${x.done ? '<p class="note" style="margin:6px 0 0">Done today. Untick it to change the day.</p>' : '<p class="note" style="margin:6px 0 0">Not done by then? It moves to the next day. No XP is lost.</p>'}
    <div class="acts"><button type="button" class="btn danger" id="tdDel">Delete</button><button class="btn">Save</button></div></form>`, el => {
    el.querySelector('#tdDel').onclick = () => {
      const i = S.todos.indexOf(x), xp = x.done ? peek(x.done).td?.[x.id] : null;
      S.todos.splice(i, 1); if (x.done && S.log[x.done]?.td) delete S.log[x.done].td[x.id];
      save(); ctx.sheet.close(); ctx.refresh();
      ctx.toast('To-do deleted', () => { S.todos.splice(i, 0, x); if (xp) (day(x.done).td ||= {})[x.id] = xp; save(); ctx.refresh(); });
    };
    el.querySelector('#tdF').onsubmit = e => {
      e.preventDefault();
      const text = el.querySelector('#tdT').value.trim(); if (!text) return;
      x.text = text; if (!x.done) x.date = el.querySelector('#tdD').value || x.date;
      save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(x.date > today() && !x.done ? 'Moved to ' + dayLabel(x.date) : 'To-do saved');
    };
  });
}

// ---------- water & mood ----------
function glass(n, goal) {
  const f = Math.min(1, n / goal), top = f ? 62 - 50 * f : 70;
  return `<svg class="qs-glass" viewBox="0 0 48 64" aria-hidden="true"><defs><clipPath id="qsGl"><path d="M8 8h32l-4 50a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z"/></clipPath></defs>
    <g clip-path="url(#qsGl)"><rect x="0" y="${top}" width="48" height="64" fill="#5fb4e8" opacity=".85"/><path d="M0 ${top}q6 -3 12 0t12 0 12 0 12 0v3H0z" fill="#8fd0f5"/></g>
    <path d="M8 8h32l-4 50a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}
const waterGoal = () => S.waterGoal || 8;
function waterCard(d) {
  const L = peek(d), n = L.water || 0, g = waterGoal();
  const pour = ui.pour; ui.pour = false;
  return `<div class="qs-water"><button class="qs-glassbtn${pour ? ' pour' : ''}" data-water="1" aria-label="Add a glass of water">${glass(n, g)}</button>
    <div class="t"><b><span class="num">${n}</span> of ${g} glasses</b><small>${n >= g ? `Goal reached · +${WATER_XP} XP` : `Tap the glass after each one · +${WATER_XP} XP at ${g}`}</small>
      <div class="qs-dots">${Array.from({ length: g }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="qs-wbtns"><button class="ib" data-waterless="1" aria-label="Remove a glass" ${n ? '' : 'disabled'}>${I.minus}</button><button class="ib" data-watergoal="1" aria-label="Change water goal">${I.edit}</button></div></div>`;
}
function moodCard(d) {
  const L = peek(d);
  return `<div class="qs-moodcard"><div class="qs-moods" role="group" aria-label="Today’s mood">${MOODS.map(([v, e, l]) => `<button class="qs-mood" data-mood="${v}" aria-pressed="${L.mood === v}"><span>${e}</span><small>${l}</small></button>`).join('')}</div>
    <label class="lbl" for="qsJ" style="margin-top:12px">One line about today</label>
    <input class="fld" id="qsJ" maxlength="200" placeholder="What stood out today?" value="${esc(L.note || '')}"></div>`;
}

// ---------- celebrations ----------
// Confetti for a perfect day (no card, just falling colour).
function burst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const o = document.createElement('div');
  o.className = 'qs-burst';
  o.innerHTML = `<div class="qs-confetti">${Array.from({ length: 48 }, (_, i) => `<i style="--x:${Math.random() * 100}vw;--d:${(Math.random() * 0.6).toFixed(2)}s;--c:${['#f2b01e', '#e0703a', '#7fc98c', '#a9bcff', '#f2a7bd'][i % 5]}"></i>`).join('')}</div>`;
  document.body.append(o); setTimeout(() => o.remove(), 3200);
}
function celebrate(before, msg) {
  const after = levelOf(totalXP());
  if (after > before) {
    ctx.sound?.('level');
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
  return (isPond() ? '<div id="qsPond"></div>' : '') + hero() + `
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
    ${tasks.length ? taskList(tasks, L)
      : `<div class="empty">${S.tasks.length ? 'No tasks for today.' : 'Add the things you want to do every day, and earn XP for each one.'}<br><br><a class="btn" href="#/quest/tasks">${S.tasks.length ? 'See your tasks' : 'Add daily tasks'}</a></div>`}
    ${todoSection()}
    <div class="sec"><h2>Water</h2></div>${waterCard(d)}
    <div class="sec"><h2>How was today?</h2><p class="sub">${L.mood ? `Mood saved · +${MOOD_XP} XP` : `Pick a mood · +${MOOD_XP} XP`}</p></div>${moodCard(d)}`;
}
function taskList(tasks, L) {
  const open = tasks.filter(t => L.t[t.id] == null), done = tasks.filter(t => L.t[t.id] != null);
  const show = ui.filter === 'todo' ? open : ui.filter === 'done' ? done : tasks;
  const tabs = [['all', 'All', tasks.length], ['todo', 'To do', open.length], ['done', 'Done', done.length]];
  const row = t => {
    const on = L.t[t.id] != null, st = taskStreak(t);
    return `<button class="qs-task${on ? ' on' : ''}" data-tick="${esc(t.id)}" aria-pressed="${on}"><span class="qs-check">${on ? I.check : ''}</span>
      <span class="t">${esc(t.name)}${on ? '' : `<small class="qs-cost">Miss it: −${missXP(t.xp)} XP</small>`}
        <span class="qs-tstreak"><span class="qs-fl${st ? ' on' : ''}">${I.flame}${st} day${st === 1 ? '' : 's'}</span><span class="qs-7" aria-label="Last 7 days">${lastWeek(t).map(k => `<i class="${k}"></i>`).join('')}</span></span></span>
      <span class="qs-xp">+${t.xp}</span></button>`;
  };
  return `<div class="chips qs-filter" role="tablist">${tabs.map(([k, l, n]) => `<button class="chip" data-filter="${k}" aria-pressed="${ui.filter === k}">${l} · ${n}</button>`).join('')}</div>
    ${show.length ? `<div class="qs-list qs-tiles">${show.map(row).join('')}</div>` : `<p class="note">${ui.filter === 'done' ? 'Nothing ticked off yet.' : 'All done for today!'}</p>`}`;
}
function todoSection() {
  const list = todosToday(), up = upcoming(), open = list.filter(x => !x.done).length;
  return `<div class="sec"><h2>To-dos</h2><p class="sub">${list.length ? `${open} left · +${TODO_XP} XP each` : 'One-off things for today. Unfinished ones move to tomorrow, no XP lost.'}</p></div>
    <form class="qs-addtodo" id="qsTd"><input class="fld" id="qsTdT" maxlength="120" placeholder="Add a to-do" autocomplete="off"><button class="btn" aria-label="Add to-do">${I.plus}</button></form>
    ${list.length ? `<div class="qs-list">${list.map(todoRow).join('')}</div>` : ''}
    ${up.length ? `<button class="qs-upbtn" data-upcoming="1" aria-expanded="${ui.upcoming}">Upcoming · ${up.length} <span>${ui.upcoming ? '▴' : '▾'}</span></button>
      ${ui.upcoming ? `<div class="qs-list">${up.map(x => `<div class="qs-todo"><button class="qs-todotick" data-todoedit="${esc(x.id)}"><span class="qs-when">${esc(dayLabel(x.date))}</span><span class="t">${esc(x.text)}</span></button><button class="qs-todoed" data-todoedit="${esc(x.id)}" aria-label="Edit to-do">${I.edit}</button></div>`).join('')}</div>` : ''}` : ''}`;
}

// Tick or untick a daily task for today (from the list or a lily pad).
function tickTask(id, from) {
  const d = today(), task = S.tasks.find(x => x.id === id); if (!task) return;
  const before = levelOf(totalXP()), L = day(d), on = L.t[task.id] != null;
  if (on) delete L.t[task.id]; else L.t[task.id] = task.xp;
  const perfect = !on && settle(d) === 'perfect'; if (on) settle(d);
  save();
  if (!on) ctx.sound?.(perfect ? 'chime' : isPond() ? 'bloom' : 'tick');
  if (perfect) burst();
  if (!on && from) popXP(from, task.xp + (perfect ? BONUS : 0));
  celebrate(before, perfect ? `Perfect day! +${BONUS} XP bonus` : !from ? (on ? `${task.name}: unticked` : `${task.name} · +${task.xp} XP`) : null);
}
const padsFor = d => { const L = peek(d); return tasksFor(d).map(t => ({ id: t.id, label: t.name, done: L.t[t.id] != null })); };
function questPond(el) {
  const slot = el.querySelector('#qsPond'); if (!slot) return;
  const pads = padsFor(today()), done = pads.filter(p => p.done).length;
  pondInto(slot, 'quest', {
    cls: 'pond-hero pond-quest', pads,
    html: `<div class="pond-txt"><h2>${pads.length ? `${done} of ${pads.length} in bloom` : 'Your pond'}</h2><p>${pads.length ? 'Each lily pad is a daily task. Tap one when it’s done.' : 'Add daily tasks and they appear here as lily pads.'}</p></div>`,
    onPad: id => { tickTask(id, null); ctx.refresh(); },
  });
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
      ${L.w?.type === 'quick' ? `<p class="qs-donemsg">${I.check} Counted: ${esc(quickText(L))} (logged on Health) · +${L.w.xp} XP</p>` : L.w ? `<p class="qs-donemsg">${I.check} Stretched today · +${REST_XP} XP <button class="lnk" data-undo="1">Undo</button></p>` : `<button class="btn wide" data-restdone="1">I stretched · +${REST_XP} XP</button>`}</div>`;
  } else {
    const tr = trackOf(type), stg = stageOf(type), n = PROGRAM[type].length;
    body = `<div class="qs-card" style="--tc:${TYPES[type].color}">
      <div class="qs-stagehd"><span>Stage ${tr.stage + 1} of ${n}</span><span>about ${stg.min} min</span></div>
      <h3>${esc(stg.name)}</h3>
      ${tr.stage < n - 1 ? `<div class="qs-next"><span>Next stage</span>${[0, 1, 2].map(i => `<i class="${tr.pts >= i + 1 ? 'on' : tr.pts > i ? 'half' : ''}"></i>`).join('')}</div>` : '<div class="qs-next"><span>Top stage reached</span></div>'}
      ${stg.note ? `<p class="note" style="margin:8px 0 0">${esc(stg.note)}</p>` : ''}
      ${type === 'home' || type === 'gym' ? `<button class="qs-warm" data-warm="1" aria-expanded="${ui.warm}">Warm-up first · 3 min <span>${ui.warm ? '▴' : '▾'}</span></button>${ui.warm ? WARMUP.map((x, i) => exRow(x, 'w' + i)).join('') : ''}` : ''}
      <div class="qs-exlist">${stg.items.map((x, i) => exRow(x, i)).join('')}</div>
      ${L.w?.type === 'quick' ? `<p class="qs-donemsg">${I.check} Today’s workout: ${esc(quickText(L))} (logged on Health) · +${L.w.xp} XP</p><button class="btn ghost wide" data-finish="1">I did this workout too · moves your stage, no extra XP</button>`
        : L.w ? `<p class="qs-donemsg">${I.check} Done today · +${L.w.xp} XP · felt ${({ easy: 'too easy', right: 'just right', hard: 'too hard' })[L.w.rating]} <button class="lnk" data-undo="1">Undo</button></p>`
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
      const prev = peek(d).w, xp = prev?.type === 'quick' ? prev.xp : workoutXP(tr.stage); // one workout XP a day
      day(d).w = { type, stage: tr.stage, rating: r.dataset.rate, xp, at: Date.now() };
      tr.done++;
      const rate = r.dataset.rate; let msg = `Workout done · +${xp} XP`;
      if (rate === 'easy') { tr.pts += 1.5; tr.hard = 0; } else if (rate === 'right') { tr.pts += 1; tr.hard = 0; } else { tr.pts = Math.max(0, tr.pts - 0.5); tr.hard++; }
      if (tr.pts >= 3 && tr.stage < PROGRAM[type].length - 1) { tr.stage++; tr.pts = 0; msg = `Stage up! ${TYPES[type].name}: ${PROGRAM[type][tr.stage].name}`; }
      if (settle(d) === 'perfect') { msg += ` · Perfect day! +${BONUS} XP`; burst(); ctx.sound?.('chime'); }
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

// ---------- Health ----------
const sleepGoal = () => S.sleepGoal || 8, stepGoal = () => S.stepGoal || 8000, wkGoal = () => S.wkGoal || 3;
const fmtH = h => (h % 1 ? h.toFixed(1).replace('.5', '½').replace('.0', '') : h) + ' h';
const quickText = L => { const q = (L.qw || []).find(x => x.id === L.w?.ref) || {}; return `${q.act || 'Workout'} ${q.min || ''} min`.trim(); };
// Quick workouts live in log[day].qw. The first one on a day without a workout becomes the day's workout (L.w),
// worth the same XP as today's program workout (or the stretch on a rest day). It never moves a stage.
function quickXP(d) { const type = typeOf(d); return type === 'rest' ? REST_XP : workoutXP(trackOf(type).stage); }
function promoteQuick(d) {
  const L = peek(d); if (L.w || !L.qw?.length) return;
  const q = L.qw[0]; day(d).w = { type: 'quick', ref: q.id, xp: quickXP(d), at: q.at };
}
const mondayOf = d => dateAdd(d, -wd(d));
function weekWorkouts(d = today()) {
  const out = [];
  for (let i = 0, m = mondayOf(d); i < 7; i++) {
    const x = dateAdd(m, i), L = peek(x);
    if (L.w && PROGRAM[L.w.type]) out.push({ d: x, label: TYPES[L.w.type].name, min: PROGRAM[L.w.type][L.w.stage]?.min });
    for (const q of L.qw || []) out.push({ d: x, id: q.id, label: q.act, min: q.min });
  }
  return out;
}
function dial(h) {
  // half circle: 4 h on the left, 12 h on the right
  const f = (Math.min(12, Math.max(4, h || 4)) - 4) / 8, a = Math.PI * (1 - f), cx = 100, cy = 100, r = 80;
  const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
  const g = (sleepGoal() - 4) / 8, ga = Math.PI * (1 - g);
  return `<svg class="qs-dial" viewBox="0 0 200 118" data-dial="1" role="slider" aria-label="Hours slept" aria-valuemin="4" aria-valuemax="12" aria-valuenow="${h || 0}" tabindex="0">
    <path d="M20 100a80 80 0 0 1 160 0" class="trk"/>
    ${h ? `<path d="M20 100A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" class="val"/>` : ''}
    <line x1="${(cx + 68 * Math.cos(ga)).toFixed(1)}" y1="${(cy - 68 * Math.sin(ga)).toFixed(1)}" x2="${(cx + 92 * Math.cos(ga)).toFixed(1)}" y2="${(cy - 92 * Math.sin(ga)).toFixed(1)}" class="goal"/>
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11" class="knob${h ? '' : ' off'}"/>
    <text x="20" y="116" class="lb">4h</text><text x="180" y="116" class="lb" text-anchor="end">12h</text></svg>`;
}
function stepRing(n) {
  const c = 2 * Math.PI * 44, f = Math.min(1, n / stepGoal());
  return `<svg class="qs-sring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="44" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - f)}"/></svg>`;
}
function weekChart(d) {
  const m = mondayOf(d);
  return WD.map((w, i) => {
    const x = dateAdd(m, i), L = peek(x), sl = L.sleep || 0, wa = L.water || 0;
    return `<div class="qs-wc${x === d ? ' today' : ''}"><div class="bars"><i class="sl" style="height:${Math.min(1, sl / 12) * 100}%" title="${sl ? fmtH(sl) : ''}"></i><i class="wa" style="height:${Math.min(1, wa / waterGoal()) * 100}%"></i></div><small>${w[0]}</small></div>`;
  }).join('');
}
function vHealth() {
  const d = today(), L = peek(d), steps = L.steps || 0, wk = weekWorkouts(d), m = mondayOf(d);
  const wl = wk.length, c = 2 * Math.PI * 40, wf = Math.min(1, wl / wkGoal());
  const avgSleep = (() => { const v = [0, 1, 2, 3, 4, 5, 6].map(i => peek(dateAdd(m, i)).sleep).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; })();
  return `<div class="sec"><h2>Health</h2><p class="sub">${dayLabel(d, { weekday: 'long' })} · <button class="lnk" data-hgoals="1">Goals</button></p></div>
    <div class="qs-hgrid">
      <div class="qs-hcard"><div class="hd"><b>Sleep</b><small>last night · drag the dial</small></div>
        <div class="qs-dialwrap" id="qsDial">${dial(L.sleep)}</div>
        <div class="qs-sleeprow"><button class="ib" data-sleep="-0.5" aria-label="Less sleep">${I.minus}</button><span><b class="num" id="qsSl">${L.sleep ? fmtH(L.sleep) : '–'}</b><small>goal ${fmtH(sleepGoal())}</small></span><button class="ib" data-sleep="0.5" aria-label="More sleep">${I.plus}</button></div></div>
      <div class="qs-hcard"><div class="hd"><b>Steps</b><small>${steps >= stepGoal() ? `goal reached · +${STEPS_XP} XP` : `+${STEPS_XP} XP at ${stepGoal().toLocaleString('en-IN')}`}</small></div>
        <div class="qs-steps"><div class="qs-sringwrap">${stepRing(steps)}<span><b class="num">${steps.toLocaleString('en-IN')}</b><small>of ${stepGoal().toLocaleString('en-IN')}</small></span></div>
        <div class="qs-sbtns"><button class="btn" data-steps="1000">+ 1,000</button><button class="btn ghost" data-stepset="1">Enter</button>${steps ? '<button class="lnk" data-stepreset="1">Reset</button>' : ''}</div></div>
        <p class="note" style="margin:8px 0 0">Copy the number from your phone’s step counter. Life Bot can’t read it by itself.</p></div>
    </div>
    <div class="sec"><h2>Water</h2></div>${waterCard(d)}
    <div class="sec"><h2>This week</h2><p class="sub">${avgSleep ? `Sleep averages ${fmtH(Math.round(avgSleep * 2) / 2)}` : 'Sleep and water, Monday to Sunday'}</p></div>
    <div class="qs-week7">${weekChart(d)}</div>
    <div class="qs-legend"><span><i class="qs-lg sl"></i>Sleep</span><span><i class="qs-lg wa"></i>Water</span></div>
    <div class="sec"><h2>Workouts</h2><p class="sub">Goal: ${wkGoal()} a week · any of these counts as today’s Quest workout</p></div>
    <div class="qs-hcard qs-wlog" style="margin:0 16px">
      <div class="qs-wtop"><div class="qs-wring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="40" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - wf)}"/></svg><span><b class="num">${wl}</b><small>this week</small></span></div>
        <div class="qs-wpick"><div class="chips">${ACTS.map(a => `<button class="chip" data-wact="${a}" aria-pressed="${ui.act === a}">${a}</button>`).join('')}</div>
        <div class="chips">${MINS.map(n => `<button class="chip" data-min="${n}" aria-pressed="${ui.min === n}">${n} min</button>`).join('')}</div></div></div>
      <button class="btn wide" data-logw="1">Log ${esc(ui.act.toLowerCase())} · ${ui.min} min${L.w ? '' : ` · +${quickXP(d)} XP`}</button>
      ${L.w ? `<p class="note" style="margin:6px 0 0">Today’s workout is already done, so this is saved without extra XP.</p>` : ''}
      ${wk.length ? `<div class="qs-wlist">${wk.map(w => `<span class="qs-wi">${esc(WD[wd(w.d)])} · ${esc(w.label)}${w.min ? ' ' + w.min + 'm' : ''}${w.id ? `<button data-delq="${esc(w.d)}|${esc(w.id)}" aria-label="Remove">${I.x}</button>` : ''}</span>`).join('')}</div>` : ''}
    </div>`;
}
function hGoalsSheet() {
  ctx.sheet.open(`<h3>Health goals</h3><form id="hgF">
    <label class="lbl" for="hgS">Sleep (hours a night)</label><input class="fld" id="hgS" type="number" min="4" max="12" step="0.5" value="${sleepGoal()}">
    <label class="lbl" for="hgT">Steps a day</label><input class="fld" id="hgT" type="number" min="1000" max="50000" step="500" value="${stepGoal()}">
    <label class="lbl" for="hgW">Workouts a week</label><input class="fld" id="hgW" type="number" min="1" max="14" step="1" value="${wkGoal()}">
    <p class="note" style="margin:6px 0 0">Water goal: change it with the pencil on the water card.</p>
    <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, el => {
    el.querySelector('#hgF').onsubmit = e => {
      e.preventDefault();
      const num = (id, lo, hi, def) => { const v = +el.querySelector(id).value; return v >= lo && v <= hi ? v : def; };
      S.sleepGoal = Math.round(num('#hgS', 4, 12, 8) * 2) / 2; S.stepGoal = Math.round(num('#hgT', 1000, 50000, 8000)); S.wkGoal = Math.round(num('#hgW', 1, 14, 3));
      const L = S.log[today()]; if (L) { if ((L.steps || 0) >= S.stepGoal) L.sx ||= STEPS_XP; else delete L.sx; }
      save(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Health goals saved');
    };
  });
}
function setSteps(n, el) {
  const d = today(), before = levelOf(totalXP()), L = day(d);
  L.steps = Math.max(0, Math.min(200000, Math.round(n)));
  const hit = L.steps >= stepGoal() && !L.sx; if (hit) L.sx = STEPS_XP; if (L.steps < stepGoal()) delete L.sx;
  save(); if (hit) popXP(el, STEPS_XP); ctx.refresh(); celebrate(before, hit ? `Steps goal reached · +${STEPS_XP} XP` : null);
}
function setSleep(h) { const L = day(today()); h = Math.round(Math.min(12, Math.max(4, h)) * 2) / 2; L.sleep = h; save(); }
// Drag the sleep dial: angle from the centre of the half circle → 4–12 h, in half hours.
function bindDial(el) {
  const wrap = el.querySelector('#qsDial'); if (!wrap) return;
  const hours = e => {
    const svg = wrap.querySelector('svg'), r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 200 - 100, y = 100 - (e.clientY - r.top) / r.height * 118;
    let a = Math.atan2(Math.max(0, y), x); // 0 (right) … π (left)
    return Math.round((4 + 8 * (1 - a / Math.PI)) * 2) / 2;
  };
  let drag = false, val = null;
  const show = h => { wrap.innerHTML = dial(h); const t = el.querySelector('#qsSl'); if (t) t.textContent = fmtH(h); };
  wrap.onpointerdown = e => { drag = true; wrap.setPointerCapture?.(e.pointerId); val = hours(e); show(val); e.preventDefault(); };
  wrap.onpointermove = e => { if (!drag) return; const h = hours(e); if (h !== val) { val = h; show(h); } };
  wrap.onpointerup = wrap.onpointercancel = () => { if (!drag) return; drag = false; if (val != null) { setSleep(val); ctx.toast('Sleep: ' + fmtH(val)); } };
  wrap.onkeydown = e => { const k = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[e.key]; if (!k) return; e.preventDefault(); const h = (peek(today()).sleep || sleepGoal()) + k; setSleep(h); show(peek(today()).sleep); };
}

function waterGoalSheet() {
  ctx.sheet.open(`<h3>Water goal</h3><p class="sub">How many glasses a day? Reaching it gives +${WATER_XP} XP.</p>
    <div class="chips" style="flex-wrap:wrap">${[4, 5, 6, 7, 8, 9, 10, 12].map(n => `<button class="chip" data-g="${n}" aria-pressed="${waterGoal() === n}">${n} glasses</button>`).join('')}</div>
    <div class="acts"><button class="btn ghost" data-close>Close</button></div>`, el => {
    el.onclick = e => {
      const b = e.target.closest('[data-g]'); if (!b) return;
      S.waterGoal = +b.dataset.g; const L = peek(today());
      if (S.log[today()]) { if ((L.water || 0) >= S.waterGoal) S.log[today()].wx ||= WATER_XP; else delete S.log[today()].wx; }
      save(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Water goal: ' + S.waterGoal + ' glasses');
    };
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
    { id: 'health', label: 'Health', icon: I.heart },
    { id: 'tasks', label: 'Tasks', icon: I.tasks },
    { id: 'progress', label: 'Progress', icon: I.progress },
  ],

  backup: ['data'], // also saved to your Google account when signed in (core/sync.js)

  async init(c) {
    ctx = c;
    const d = ctx.store.get('data');
    S = d && Array.isArray(d.tasks) && d.log ? d : blank();
    S.ex ||= {}; S.swap ||= {}; S.todos ||= []; S.waterGoal ||= 8; S.sleepGoal ||= 8; S.stepGoal ||= 8000; S.wkGoal ||= 3; if (!Array.isArray(S.week) || S.week.length !== 7) S.week = [...DEFAULT_WEEK];
    for (const k of Object.keys(S.swap)) if (k < dateAdd(today(), -7)) delete S.swap[k]; // old day swaps
    closeDays();
  },

  render(view, el) {
    closeDays(); // the app may have stayed open past midnight
    el.innerHTML = { today: vToday, ex: vEx, health: vHealth, tasks: vTasks, progress: vProgress }[view]();
    if (view === 'health') bindDial(el);
    if (view === 'today' && isPond()) questPond(el);
    el.onclick = e => {
      const t = e.target, d = today();
      if (t.closest('[data-missok]')) { delete S.notice; save(); ctx.refresh(); return; }
      const fl = t.closest('[data-filter]'); if (fl) { ui.filter = fl.dataset.filter; ctx.refresh(); return; }
      // health
      if (t.closest('[data-hgoals]')) { hGoalsSheet(); return; }
      const sl = t.closest('[data-sleep]'); if (sl) { setSleep((peek(d).sleep || sleepGoal()) + +sl.dataset.sleep); ctx.refresh(); return; }
      const sp = t.closest('[data-steps]'); if (sp) { setSteps((peek(d).steps || 0) + +sp.dataset.steps, sp); return; }
      if (t.closest('[data-stepreset]')) { const old = peek(d).steps, oldx = peek(d).sx; setSteps(0); ctx.toast('Steps reset', () => { const L = day(d); L.steps = old; if (oldx) L.sx = oldx; save(); ctx.refresh(); }); return; }
      if (t.closest('[data-stepset]')) {
        ctx.sheet.open(`<h3>Steps today</h3><form id="stF"><input class="fld" id="stN" type="number" inputmode="numeric" min="0" max="200000" value="${peek(d).steps || ''}" placeholder="e.g. 6400"><div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, p => {
          p.querySelector('#stN').focus();
          p.querySelector('#stF').onsubmit = ev => { ev.preventDefault(); const v = +p.querySelector('#stN').value; ctx.sheet.close(); if (v >= 0) setSteps(v, document.querySelector('[data-stepset]')); };
        });
        return;
      }
      const ac = t.closest("[data-wact]"); if (ac) { ui.act = ac.dataset.wact; ctx.refresh(); return; }
      const mn = t.closest('[data-min]'); if (mn) { ui.min = +mn.dataset.min; ctx.refresh(); return; }
      if (t.closest('[data-logw]')) {
        const before = levelOf(totalXP()), L = day(d), q = { id: uid(), act: ui.act, min: ui.min, at: Date.now() }, counted = !L.w;
        (L.qw ||= []).push(q); promoteQuick(d); const perfect = counted && settle(d) === 'perfect';
        save(); if (counted) popXP(t.closest('[data-logw]'), L.w.xp + (perfect ? BONUS : 0)); ctx.refresh();
        celebrate(before, counted ? `${q.act} ${q.min} min · today’s workout done · +${L.w.xp} XP${perfect ? ` · Perfect day! +${BONUS} XP` : ''}` : `${q.act} ${q.min} min logged`);
        return;
      }
      const dq = t.closest('[data-delq]');
      if (dq) {
        const [x, id] = dq.dataset.delq.split('|'), L = S.log[x]; if (!L?.qw) return;
        const snap = JSON.stringify(L), i = L.qw.findIndex(q => q.id === id); if (i < 0) return;
        L.qw.splice(i, 1); if (!L.qw.length) delete L.qw;
        if (L.w?.type === 'quick' && L.w.ref === id) { delete L.w; promoteQuick(x); }
        settle(x); save(); ctx.refresh();
        ctx.toast('Workout removed', () => { S.log[x] = JSON.parse(snap); save(); ctx.refresh(); });
        return;
      }
      if (t.closest('[data-upcoming]')) { ui.upcoming = !ui.upcoming; ctx.refresh(); return; }
      const te = t.closest('[data-todoedit]'); if (te) { todoSheet(te.dataset.todoedit); return; }
      const td = t.closest('[data-todo]');
      if (td) {
        const x = S.todos.find(y => y.id === td.dataset.todo); if (!x) return;
        const before = levelOf(totalXP());
        if (x.done) { if (S.log[x.done]?.td) delete S.log[x.done].td[x.id]; x.done = null; }
        else { x.done = d; (day(d).td ||= {})[x.id] = TODO_XP; }
        save(); if (x.done) { popXP(td, TODO_XP); ctx.sound?.('tick'); } ctx.refresh(); celebrate(before, null);
        if (x.done && todosToday().every(y => y.done)) ctx.toast('All to-dos done for today!');
        return;
      }
      if (t.closest('[data-water]')) {
        const before = levelOf(totalXP()), L = day(d); L.water = (L.water || 0) + 1; ui.pour = true;
        const hit = L.water >= waterGoal() && !L.wx; if (hit) L.wx = WATER_XP;
        save(); ctx.sound?.('drop'); if (hit) popXP(t.closest('[data-water]'), WATER_XP); ctx.refresh(); celebrate(before, hit ? `Water goal reached · +${WATER_XP} XP` : null); return;
      }
      if (t.closest('[data-waterless]')) { const L = day(d); L.water = Math.max(0, (L.water || 0) - 1); if (L.water < waterGoal()) delete L.wx; save(); ctx.refresh(); return; }
      if (t.closest('[data-watergoal]')) { waterGoalSheet(); return; }
      const md = t.closest('[data-mood]');
      if (md) {
        const before = levelOf(totalXP()), L = day(d), v = +md.dataset.mood, first = !L.mood;
        if (L.mood === v) { delete L.mood; delete L.mx; } else { L.mood = v; L.mx = MOOD_XP; }
        save(); if (first && L.mood) popXP(md, MOOD_XP); ctx.refresh(); celebrate(before, null); return;
      }
      const tk = t.closest('[data-tick]');
      if (tk) { tickTask(tk.dataset.tick, tk); ctx.refresh(); return; }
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
        if (PROGRAM[w.type]) { const tr = trackOf(w.type); tr.done = Math.max(0, tr.done - 1); }
        delete L.w; promoteQuick(d); settle(d); save(); ctx.refresh();
        ctx.toast('Workout removed for today', () => { day(d).w = w; if (PROGRAM[w.type]) trackOf(w.type).done++; settle(d); save(); ctx.refresh(); });
        return;
      }
      const tr = t.closest('[data-track]'); if (tr) { stageSheet(tr.dataset.track); return; }
      if (t.closest('[data-newtask]')) { taskSheet(); return; }
      const ed = t.closest('[data-edit]'); if (ed) { taskSheet(ed.dataset.edit); return; }
      const sg = t.closest('[data-sugg]'); if (sg) { S.tasks.push({ id: uid(), since: today(), name: sg.dataset.sugg, xp: XP.easy, days: [0, 1, 2, 3, 4, 5, 6] }); settle(d); save(); ctx.refresh(); ctx.toast('Added: ' + sg.dataset.sugg); }
    };
    el.onsubmit = e => {
      if (e.target.id !== 'qsTd') return;
      e.preventDefault();
      const inp = el.querySelector('#qsTdT'), text = inp.value.trim(); if (!text) return;
      S.todos.push({ id: uid(), text, date: today(), done: null, added: Date.now() });
      save(); ctx.refresh(); requestAnimationFrame(() => document.getElementById('qsTdT')?.focus());
    };
    el.oninput = e => {
      if (e.target.id !== 'qsJ') return;
      const v = e.target.value, L = day(today());
      if (v.trim()) L.note = v.slice(0, 200); else delete L.note;
      save();
    };
    el.onchange = e => { const w = e.target.closest('[data-week]'); if (w) { S.week[+w.dataset.week] = w.value; settle(today()); save(); ctx.refresh(); ctx.toast(WD[+w.dataset.week] + ': ' + TYPES[w.value].name); } };
  },

  // For the pond on Home: today's daily tasks as lily pads, plus streak and XP earned today.
  scene() {
    if (!S) return {};
    const d = today();
    return { pads: padsFor(d), streak: streak(), xpToday: dayXP(peek(d)) };
  },
  tapScene(id) { tickTask(id, null); },
  // For the Year app: one day at a glance.
  dayInfo(d) {
    if (!S) return null;
    const L = peek(d), st = status(d);
    return { mood: L.mood || 0, note: L.note || '', done: st.done, total: st.total, pct: st.total ? st.done / st.total : null, perfect: !!L.b, water: L.water || 0, sleep: L.sleep || 0, steps: L.steps || 0, workout: !!L.w, xp: dayXP(L) };
  },
  // For the Life Bot calendar: workouts (done, or planned from today on) and dated to-dos in a month.
  calItems(ym) {
    if (!S) return [];
    const out = [], t = today(), [y, m] = ym.split('-').map(Number), n = new Date(y, m, 0).getDate();
    for (let i = 1; i <= n; i++) {
      const d = `${ym}-${pad(i)}`, L = peek(d);
      if (L.w) out.push({ date: d, kind: 'workout', title: L.w.type === 'quick' ? quickText(L) : L.w.type === 'rest' ? 'Stretched' : TYPES[L.w.type].name + ' workout', sub: 'Done · +' + L.w.xp + ' XP', href: '#/quest/ex', done: true });
      else if (d >= t && typeOf(d) !== 'rest') out.push({ date: d, kind: 'workout', title: TYPES[typeOf(d)].name, sub: 'Planned workout · stage ' + (trackOf(typeOf(d)).stage + 1), href: '#/quest/ex' });
    }
    for (const x of S.todos || []) { const d = x.done || x.date; if (d?.startsWith(ym)) out.push({ date: d, kind: 'todo', title: x.text, sub: x.done ? 'Done' : '', href: '#/quest/today', done: !!x.done }); }
    return out;
  },
  // From the first-run setup: add habits as easy, every-day tasks (names already there are skipped).
  addTasks(names) {
    if (!S) return 0;
    const have = new Set(S.tasks.map(t => t.name.toLowerCase())); let n = 0;
    for (const name of names) if (name && !have.has(name.toLowerCase())) { S.tasks.push({ id: uid(), since: today(), name, xp: XP.easy, days: [0, 1, 2, 3, 4, 5, 6] }); have.add(name.toLowerCase()); n++; }
    if (n) { settle(today()); save(); }
    return n;
  },
  taskList() { return S ? S.tasks.map(t => ({ id: t.id, name: t.name })) : []; },
  // How many times a daily task was ticked between two days (inclusive), for goals linked to it.
  taskCount(id, from, to = today()) { let n = 0; for (const [d, L] of Object.entries(S?.log || {})) if (d >= from && d <= to && L.t?.[id] != null) n++; return n; },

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
