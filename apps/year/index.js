// Year: your goals for the year, a dot for every day, a monthly reset and a vision board.
// Reads (never changes) Quest's days for the dots and linked goals, and Spare/Content for the monthly numbers.
import { esc, uid, pad, today, curYM, ymAdd, ymLabel, dayLabel, money } from '../../core/ui.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  app: svg('<path d="M12 3v2M12 19v2M5 12H3M21 12h-2"/><circle cx="12" cy="12" r="5"/>'),
  goals: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
  dots: svg('<circle cx="6" cy="6" r="1.5"/><circle cx="12" cy="6" r="1.5"/><circle cx="18" cy="6" r="1.5"/><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/><circle cx="6" cy="18" r="1.5"/><circle cx="12" cy="18" r="1.5"/>'),
  reset: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  vision: svg('<rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  left: svg('<path d="M15 6l-6 6 6 6"/>'), right: svg('<path d="M9 6l6 6-6 6"/>'),
  photo: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>'),
  quote: svg('<path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/>'),
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  repeat: svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
};
// Calendar: your own plans plus what other apps have on each day (read-only, tap to open there).
const SRC = { plan: ['Plan', '#a9bcff'], post: ['Content', '#c77dde'], due: ['Spare', '#f6c445'], todo: ['To-do', '#7fc98c'], workout: ['Workout', '#7fc1cf'] };
const REPEAT = { '': 'Doesn’t repeat', w: 'Every week', m: 'Every month', y: 'Every year' };
const WDS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const timeLabel = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + pad(m) : '') + (h < 12 ? ' am' : ' pm'); };
const MOOD = { 5: ['😄', 'Great', '#7fc98c'], 4: ['🙂', 'Good', '#b9dc7c'], 3: ['😐', 'Okay', '#f2cf5b'], 2: ['😕', 'Low', '#f2a25c'], 1: ['😣', 'Rough', '#e8736b'] };
const COLORS = ['#7fc98c', '#a9bcff', '#f2a7bd', '#f6c445', '#7fc1cf', '#c9a2e8'];
const PROMPTS = [['wins', 'Wins', 'What went well this month?'], ['drop', 'Let go', 'What will you stop or do less of?'], ['focus', 'Focus', 'One thing to focus on next month']];

let S, V, ctx;
const ui = { year: null, mode: 'mood', cym: null, cday: null };
const save = () => ctx.store.set('data', S);
const saveV = () => ctx.store.set('vision', V);
const blank = () => ({ v: 1, words: {}, goals: [], reviews: {}, plans: [] });
const quest = () => ctx.app('quest');

// Late in December you're planning next year, so show that one by default.
const defaultYear = () => { const d = new Date(); return d.getMonth() === 11 && d.getDate() >= 15 ? d.getFullYear() + 1 : d.getFullYear(); };
const curYear = () => ui.year || defaultYear();
const yearNav = () => `<div class="yr-nav"><button class="ib" data-yr="-1" aria-label="Previous year">${I.left}</button><b>${curYear()}</b><button class="ib" data-yr="1" aria-label="Next year">${I.right}</button></div>`;

// ---------- goals ----------
const goalsOf = y => S.goals.filter(g => g.year === y);
function goalVal(g) {
  const linked = g.task && quest()?.taskCount ? quest().taskCount(g.task, g.from || g.year + '-01-01', g.year + '-12-31') : 0;
  return Math.max(0, (g.manual || 0) + linked);
}
const goalPct = g => g.target ? Math.min(1, goalVal(g) / g.target) : Math.min(1, (g.manual || 0) / 100);
const overall = y => { const gs = goalsOf(y); return gs.length ? Math.round(gs.reduce((a, g) => a + goalPct(g), 0) / gs.length * 100) : 0; };
function ring(p, color, size = 56) {
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  return `<svg class="yr-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" style="stroke:${color};stroke-dasharray:${c};stroke-dashoffset:${c * (1 - p)}"/></svg>`;
}
function vGoals() {
  const y = curYear(), gs = goalsOf(y), word = S.words[y], o = overall(y);
  const tasks = quest()?.taskList?.() || [];
  const lastM = ymAdd(curYM(), -1), nudge = new Date().getDate() <= 7 && !S.reviews[lastM] && lastM >= S.since?.slice(0, 7);
  return `${yearNav()}
    <section class="yr-hero">
      <button class="yr-word" data-word="1"><small>Word of the year</small><b>${word ? esc(word) : 'Pick a word'}</b></button>
      <div class="yr-big">${ring(o / 100, '#7fc98c', 92)}<span><b class="num">${o}%</b><small>${gs.length ? `${gs.length} goal${gs.length > 1 ? 's' : ''}` : 'no goals yet'}</small></span></div>
    </section>
    ${nudge ? `<a class="banner yr-nudge" href="#/year/reset"><span><b>Time for your monthly reset.</b><br>Look back at ${esc(ymLabel(lastM, 1))} and set a focus for this month.</span><span class="lnk">Start</span></a>` : ''}
    <div class="sec yr-sechd"><div><h2>Goals</h2><p class="sub">Tap + or − to move a goal along${tasks.length ? '; linked goals also move when you tick the Quest task' : ''}.</p></div><button class="btn yr-add" data-newgoal="1">${I.plus} Goal</button></div>
    ${gs.length ? `<div class="yr-goals">${gs.map(g => {
      const v = goalVal(g), p = goalPct(g), t = tasks.find(x => x.id === g.task);
      return `<div class="yr-goal" style="--gc:${g.color}">
        <button class="yr-gmain" data-goal="${esc(g.id)}">${ring(p, g.color, 48)}<span class="t"><b>${esc(g.title)}</b><small>${g.target ? `${v} / ${g.target}${g.unit ? ' ' + esc(g.unit) : ''}` : `${Math.round(p * 100)}%`}${t ? ` · ${I.link} ${esc(t.name)}` : ''}</small></span></button>
        <div class="yr-bar"><i style="width:${p * 100}%"></i></div>
        <div class="yr-step"><button class="ib" data-dec="${esc(g.id)}" aria-label="Less">${I.minus}</button><span>${p >= 1 ? 'Done! 🎉' : g.target ? `${Math.max(0, g.target - v)} to go` : 'step 5%'}</span><button class="ib" data-inc="${esc(g.id)}" aria-label="More">${I.plus}</button></div></div>`;
    }).join('')}</div>`
      : `<div class="empty">Three goals is a good number for a year. Make them specific, like “Read 24 books” or “Save ₹1,00,000”.<br><br><button class="btn" data-newgoal="1">Add your first goal</button></div>`}`;
}
function goalSheet(id) {
  const g = id ? S.goals.find(x => x.id === id) : null, tasks = quest()?.taskList?.() || [];
  const d = g || { title: '', target: '', unit: '', task: '', color: COLORS[S.goals.length % COLORS.length], manual: 0 };
  ctx.sheet.open(`<h3>${g ? 'Edit goal' : 'New goal for ' + curYear()}</h3><form id="gF">
    <label class="lbl" for="gT">Goal</label><input class="fld" id="gT" maxlength="80" required value="${esc(d.title)}" placeholder="e.g. Read 24 books">
    <div class="two"><div><label class="lbl" for="gN">Target (optional)</label><input class="fld" id="gN" type="number" min="1" max="1000000" value="${esc(d.target || '')}" placeholder="24"></div>
      <div><label class="lbl" for="gU">Unit</label><input class="fld" id="gU" maxlength="20" value="${esc(d.unit || '')}" placeholder="books"></div></div>
    <p class="note" style="margin:6px 0 0">No target? The goal moves in 5% steps.</p>
    ${tasks.length ? `<label class="lbl" for="gL">Link to a Quest daily task (optional)</label><select class="fld" id="gL"><option value="">Not linked</option>${tasks.map(t => `<option value="${esc(t.id)}" ${d.task === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <p class="note" style="margin:6px 0 0">Each day you tick it adds 1. Works best with a target, like “Meditate 100 times”.</p>` : ''}
    <span class="lbl">Colour</span><div class="chips yr-colors">${COLORS.map(c => `<button type="button" class="chip" data-c="${c}" aria-pressed="${d.color === c}" style="--c:${c}" aria-label="Colour"></button>`).join('')}</div>
    <div class="acts">${g ? '<button type="button" class="btn danger" id="gDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">${g ? 'Save' : 'Add goal'}</button></div></form>`, el => {
    el.onclick = e => {
      const c = e.target.closest('[data-c]'); if (c) el.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b === c));
      if (e.target.closest('#gDel')) {
        const i = S.goals.indexOf(g); S.goals.splice(i, 1); save(); ctx.sheet.close(); ctx.refresh();
        ctx.toast('Goal deleted', () => { S.goals.splice(i, 0, g); save(); ctx.refresh(); });
      }
    };
    el.querySelector('#gF').onsubmit = e => {
      e.preventDefault();
      const title = el.querySelector('#gT').value.trim(); if (!title) return;
      const target = Math.round(+el.querySelector('#gN').value) || 0, task = el.querySelector('#gL')?.value || '';
      const rec = { title, target: target > 0 ? target : 0, unit: el.querySelector('#gU').value.trim(), task, color: el.querySelector('[data-c][aria-pressed=true]')?.dataset.c || COLORS[0] };
      if (g) { if (task && task !== g.task) g.from = today(); Object.assign(g, rec); }
      else S.goals.push({ id: uid(), year: curYear(), manual: 0, created: Date.now(), from: curYear() + '-01-01' < today() ? today() : curYear() + '-01-01', ...rec });
      save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(g ? 'Goal saved' : 'Goal added');
    };
  });
}
function wordSheet() {
  const y = curYear();
  ctx.sheet.open(`<h3>Your word for ${y}</h3><p class="sub">One word to come back to all year, like Bloom, Steady or Brave. It shows on Home.</p>
    <form id="wF"><input class="fld" id="wW" maxlength="24" value="${esc(S.words[y] || '')}" placeholder="e.g. Bloom">
    <div class="acts"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn">Save</button></div></form>`, el => {
    el.querySelector('#wW').focus();
    el.querySelector('#wF').onsubmit = e => { e.preventDefault(); const w = el.querySelector('#wW').value.trim(); if (w) S.words[y] = w; else delete S.words[y]; save(); ctx.sheet.close(); ctx.refresh(); };
  });
}

// ---------- calendar ----------
// Does a plan fall on day d? Repeats: weekly (same weekday), monthly (same date, or the month's last day),
// yearly (same date; 29 Feb falls on 28 Feb in other years).
function occurs(p, d) {
  if (d < p.date) return false;
  if (!p.repeat) return d === p.date;
  const a = new Date(p.date + 'T00:00'), b = new Date(d + 'T00:00');
  if (p.repeat === 'w') return a.getDay() === b.getDay();
  const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(), day = Math.min(a.getDate(), last);
  if (p.repeat === 'm') return b.getDate() === day;
  if (p.repeat === 'y') return b.getMonth() === a.getMonth() && b.getDate() === day;
  return false;
}
function monthItems(ym) {
  const n = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(), out = [];
  for (let i = 1; i <= n; i++) { const d = `${ym}-${pad(i)}`; for (const p of S.plans) if (occurs(p, d)) out.push({ date: d, time: p.time, kind: 'plan', id: p.id, title: p.title, sub: [p.note, p.repeat ? REPEAT[p.repeat] : ''].filter(Boolean).join(' · '), color: p.color }); }
  for (const id of ['content', 'spare', 'quest']) for (const it of ctx.app(id)?.calItems?.(ym) || []) out.push({ ...it, src: id });
  return out;
}
const byTime = (a, b) => (a.kind === 'plan' ? 0 : 1) - (b.kind === 'plan' ? 0 : 1) || (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title);
function vCal() {
  const t = today(), ym = ui.cym || curYM(), sel = ui.cday && ui.cday.startsWith(ym) ? ui.cday : (t.startsWith(ym) ? t : ym + '-01');
  const items = monthItems(ym), byDay = new Map();
  for (const it of items) { if (!byDay.has(it.date)) byDay.set(it.date, []); byDay.get(it.date).push(it); }
  const [y, m] = ym.split('-').map(Number), first = (new Date(y, m - 1, 1).getDay() + 6) % 7, n = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<span></span>');
  for (let i = 1; i <= n; i++) {
    const d = `${ym}-${pad(i)}`, list = (byDay.get(d) || []).filter(x => x.kind !== 'workout');
    const kinds = [...new Set(list.map(x => x.kind))].slice(0, 4);
    cells.push(`<button class="yr-cc${d === t ? ' today' : ''}${d === sel ? ' sel' : ''}${d < t ? ' past' : ''}" data-cday="${d}"><b>${i}</b><span class="yr-cdots">${kinds.map(k => `<i style="background:${SRC[k][1]}"></i>`).join('')}</span></button>`);
  }
  const day = (byDay.get(sel) || []).sort(byTime);
  const row = it => {
    const c = it.color || SRC[it.kind][1], tm = timeLabel(it.time);
    const attrs = it.kind === 'plan' ? `data-plan="${esc(it.id)}"` : it.kind === 'post' ? `data-post="${esc(it.id)}"` : `data-href="${esc(it.href || '')}"`;
    return `<button class="yr-ci${it.done ? ' done' : ''}" ${attrs} style="--ic:${c}">${tm || it.kind === 'plan' ? `<span class="yr-ctime">${tm || 'All day'}</span>` : ''}<span class="t"><b>${esc(it.title)}</b>${it.sub ? `<small>${it.kind === 'plan' && S.plans.find(p => p.id === it.id)?.repeat ? I.repeat : ''}${esc(it.sub)}</small>` : ''}</span>${it.kind !== 'plan' ? `<span class="yr-csrc">${SRC[it.kind][0]}</span>` : ''}</button>`;
  };
  return `<div class="yr-nav"><button class="ib" data-cm="-1" aria-label="Previous month">${I.left}</button><b>${esc(ymLabel(ym))}</b><button class="ib" data-cm="1" aria-label="Next month">${I.right}</button></div>
    ${ym !== curYM() ? '<div class="yr-ctoday"><button class="lnk" data-ctoday="1">Back to today</button></div>' : ''}
    <div class="yr-cal"><div class="yr-cwd">${WDS.map(w => `<span>${w}</span>`).join('')}</div><div class="yr-cgrid">${cells.join('')}</div></div>
    <div class="yr-legend yr-clegend">${['plan', 'post', 'due', 'todo'].map(k => `<span><i style="background:${SRC[k][1]}"></i>${SRC[k][0]}</span>`).join('')}</div>
    <div class="sec yr-sechd"><div><h2>${esc(dayLabel(sel, { weekday: 'long', day: 'numeric', month: 'short' }))}</h2><p class="sub">${day.length ? `${day.length} thing${day.length > 1 ? 's' : ''}` : 'Nothing yet'}</p></div><button class="btn yr-add" data-newplan="${sel}">${I.plus} Plan</button></div>
    ${day.length ? `<div class="yr-clist">${day.map(row).join('')}</div>` : `<p class="note">Tap + Plan to add something to this day. Posts from Content, due dates from Spare and Quest to-dos show up here too.</p>`}`;
}
function planSheet(id, date) {
  const p = id ? S.plans.find(x => x.id === id) : null;
  const d = p || { title: '', date: date || today(), time: '', repeat: '', note: '', color: SRC.plan[1] };
  const cols = ['#a9bcff', '#7fc98c', '#f2a7bd', '#f6c445', '#7fc1cf', '#e8736b'];
  ctx.sheet.open(`<h3>${p ? 'Edit plan' : 'New plan'}</h3><form id="pF">
    <label class="lbl" for="pT">What</label><input class="fld" id="pT" maxlength="80" required value="${esc(d.title)}" placeholder="e.g. Dentist">
    <div class="two"><div><label class="lbl" for="pD">Day</label><input class="fld" type="date" id="pD" required value="${esc(d.date)}"></div>
      <div><label class="lbl" for="pH">Time (optional)</label><input class="fld" type="time" id="pH" value="${esc(d.time || '')}"></div></div>
    <label class="lbl" for="pR">Repeat</label><select class="fld" id="pR">${Object.entries(REPEAT).map(([k, l]) => `<option value="${k}" ${d.repeat === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${p?.repeat ? '<p class="note" style="margin:6px 0 0">Changes apply to every repeat.</p>' : ''}
    <label class="lbl" for="pN">Note (optional)</label><input class="fld" id="pN" maxlength="120" value="${esc(d.note || '')}">
    <span class="lbl">Colour</span><div class="chips yr-colors">${cols.map(c => `<button type="button" class="chip" data-c="${c}" aria-pressed="${d.color === c}" style="--c:${c}" aria-label="Colour"></button>`).join('')}</div>
    <div class="acts">${p ? '<button type="button" class="btn danger" id="pDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">${p ? 'Save' : 'Add plan'}</button></div></form>`, el => {
    el.onclick = e => {
      const c = e.target.closest('[data-c]'); if (c) el.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b === c));
      if (e.target.closest('#pDel')) { const i = S.plans.indexOf(p); S.plans.splice(i, 1); save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(p.repeat ? 'Plan and its repeats deleted' : 'Plan deleted', () => { S.plans.splice(i, 0, p); save(); ctx.refresh(); }); }
    };
    el.querySelector('#pF').onsubmit = e => {
      e.preventDefault();
      const title = el.querySelector('#pT').value.trim(), date = el.querySelector('#pD').value; if (!title || !date) return;
      const rec = { title, date, time: el.querySelector('#pH').value, repeat: el.querySelector('#pR').value, note: el.querySelector('#pN').value.trim(), color: el.querySelector('[data-c][aria-pressed=true]')?.dataset.c || cols[0] };
      if (p) Object.assign(p, rec); else S.plans.push({ id: uid(), ...rec });
      ui.cym = date.slice(0, 7); ui.cday = date;
      save(); ctx.sheet.close(); ctx.refresh(); ctx.toast(p ? 'Plan saved' : 'Added to ' + dayLabel(date));
    };
  });
}

// ---------- year in dots ----------
function dotColor(info) {
  if (!info) return '';
  if (ui.mode === 'mood') return info.mood ? MOOD[info.mood][2] : '';
  if (info.pct == null) return '';
  return info.perfect ? '#f6c445' : `color-mix(in srgb,#7fc98c ${Math.round(15 + info.pct * 85)}%,transparent)`;
}
function vDots() {
  const y = curYear(), q = quest(), t = today(), months = [];
  let logged = 0, moodSum = 0, moodN = 0;
  for (let m = 1; m <= 12; m++) {
    const n = new Date(y, m, 0).getDate(), cells = [];
    for (let d = 1; d <= n; d++) {
      const key = `${y}-${pad(m)}-${pad(d)}`, info = key <= t ? q?.dayInfo?.(key) : null, c = dotColor(info);
      if (info?.mood) { moodSum += info.mood; moodN++; }
      if (c) logged++;
      cells.push(`<button class="yr-dot${key === t ? ' today' : ''}${key > t ? ' fut' : ''}" ${c ? `style="--dc:${c}"` : ''} data-day="${key}" aria-label="${esc(dayLabel(key))}"></button>`);
    }
    months.push(`<div class="yr-month"><small>${new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' })}</small><div class="yr-mdots">${cells.join('')}</div></div>`);
  }
  const avg = moodN ? MOOD[Math.round(moodSum / moodN)] : null;
  return `${yearNav()}
    <div class="sec"><h2>Year in dots</h2><p class="sub">${logged ? `${logged} day${logged > 1 ? 's' : ''} coloured in${avg && ui.mode === 'mood' ? ` · mostly ${avg[0]} ${avg[1].toLowerCase()}` : ''}` : 'Each dot is a day. Pick a mood or tick tasks in Quest and the dots fill in.'}</p></div>
    <div class="chips yr-mode"><button class="chip" data-mode="mood" aria-pressed="${ui.mode === 'mood'}">By mood</button><button class="chip" data-mode="done" aria-pressed="${ui.mode === 'done'}">By tasks done</button></div>
    <div class="yr-legend">${ui.mode === 'mood' ? [5, 4, 3, 2, 1].map(k => `<span><i style="background:${MOOD[k][2]}"></i>${MOOD[k][1]}</span>`).join('') : '<span><i style="background:color-mix(in srgb,#7fc98c 25%,transparent)"></i>A little</span><span><i style="background:#7fc98c"></i>All</span><span><i style="background:#f6c445"></i>Perfect day</span>'}</div>
    <div class="yr-months">${months.join('')}</div>`;
}
function daySheet(d) {
  const info = quest()?.dayInfo?.(d);
  if (!info || d > today()) { ctx.toast(d > today() ? 'That day hasn’t happened yet' : 'Nothing saved for that day'); return; }
  const m = info.mood ? MOOD[info.mood] : null;
  ctx.sheet.open(`<h3>${esc(dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>
    <div class="yr-dayhd">${m ? `<span class="yr-dmood">${m[0]}</span><b>${m[1]}</b>` : '<b class="sub">No mood picked</b>'}</div>
    ${info.note ? `<p class="yr-note">“${esc(info.note)}”</p>` : ''}
    <div class="rows" style="margin:12px 0 0">
      <div class="row"><span>Daily tasks</span><span>${info.total ? `${info.done} of ${info.total}${info.perfect ? ' · perfect day' : ''}` : '—'}</span></div>
      <div class="row"><span>Workout</span><span>${info.workout ? 'Done' : '—'}</span></div>
      <div class="row"><span>Water</span><span>${info.water ? info.water + ' glasses' : '—'}</span></div>
      <div class="row"><span>Sleep</span><span>${info.sleep ? info.sleep + ' h' : '—'}</span></div>
      <div class="row"><span>XP earned</span><span>${info.xp || 0}</span></div></div>
    <div class="acts"><button class="btn ghost" data-close>Close</button></div>`);
}

// ---------- monthly reset ----------
function monthNumbers(ym) {
  const q = quest(), [y, m] = ym.split('-').map(Number), n = new Date(y, m, 0).getDate(), t = today();
  let tasks = 0, perfect = 0, workouts = 0, xp = 0, moodS = 0, moodN = 0, water = 0, days = 0;
  for (let d = 1; d <= n; d++) {
    const key = `${ym}-${pad(d)}`; if (key > t) break;
    const i = q?.dayInfo?.(key); if (!i) continue;
    tasks += i.done; perfect += i.perfect ? 1 : 0; workouts += i.workout ? 1 : 0; xp += i.xp; water += i.water;
    if (i.mood) { moodS += i.mood; moodN++; }
    if (i.done || i.mood || i.workout) days++;
  }
  const sp = ctx.app('spare')?.monthStats?.(ym);
  const ct = ctx.app('content')?.monthPosted?.(ym);
  return { tasks, perfect, workouts, xp, mood: moodN ? MOOD[Math.round(moodS / moodN)] : null, water, days, saved: sp && sp.income ? sp.saved : null, spent: sp ? sp.spent : null, posted: ct ?? null };
}
function vReset() {
  const cur = curYM(), last = ymAdd(cur, -1);
  const months = [...new Set([last, cur, ...Object.keys(S.reviews)])].sort().reverse();
  return `<div class="sec"><h2>Monthly reset</h2><p class="sub">At the start of each month, look back and set one focus. Takes about 3 minutes.</p></div>
    <div class="yr-rlist">${months.map(ym => {
      const r = S.reviews[ym], isCur = ym === cur && new Date().getDate() < new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - 2; // last 3 days: ready
      return `<button class="yr-rcard${r ? ' done' : ''}" data-review="${ym}"><span class="t"><b>${esc(ymLabel(ym))}</b><small>${r ? (r.focus ? 'Focus: ' + esc(r.focus) : 'Reviewed') : isCur ? 'In progress · you can review it at the end of the month' : 'Not reviewed yet'}</small></span><span class="yr-rgo">${r ? 'Open' : isCur ? 'Early' : 'Review'}</span></button>`;
    }).join('')}</div>`;
}
function reviewSheet(ym) {
  const r = S.reviews[ym] || {}, n = monthNumbers(ym);
  const stat = (v, l) => `<div><b class="num">${v}</b><span>${l}</span></div>`;
  ctx.sheet.open(`<h3>${esc(ymLabel(ym))}</h3><p class="sub">Your month in numbers</p>
    <div class="yr-stats">${stat(n.tasks, 'tasks done')}${stat(n.perfect, 'perfect days')}${stat(n.workouts, 'workouts')}${stat(n.xp, 'XP earned')}
      ${n.mood ? stat(n.mood[0], 'average mood') : ''}${n.saved != null ? stat(money(n.saved), n.saved >= 0 ? 'saved' : 'overspent') : n.spent ? stat(money(n.spent), 'spent') : ''}${n.posted != null ? stat(n.posted, 'posts out') : ''}${stat(n.days, 'active days')}</div>
    <form id="rF">${PROMPTS.map(([k, l, ph]) => `<label class="lbl" for="r_${k}">${l}</label><textarea class="fld yr-ta" id="r_${k}" maxlength="600" placeholder="${esc(ph)}">${esc(r[k] || '')}</textarea>`).join('')}
    <div class="acts">${S.reviews[ym] ? '<button type="button" class="btn danger" id="rDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">Save review</button></div></form>`, el => {
    el.querySelector('#rDel')?.addEventListener('click', () => { const old = S.reviews[ym]; delete S.reviews[ym]; save(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Review deleted', () => { S.reviews[ym] = old; save(); ctx.refresh(); }); });
    el.querySelector('#rF').onsubmit = e => {
      e.preventDefault();
      const rec = Object.fromEntries(PROMPTS.map(([k]) => [k, el.querySelector('#r_' + k).value.trim()]));
      if (!rec.wins && !rec.drop && !rec.focus) return ctx.toast('Write at least one line');
      S.reviews[ym] = { ...rec, at: Date.now() }; save(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Review saved');
    };
  });
}

// ---------- vision board ----------
// Kept under its own key ('vision') so the photos aren't re-saved every time a goal moves.
// One item = an optional photo + optional words + a background colour (+ an optional goal).
const MAX_PHOTOS = 40;
const BGS = ['#24384a', '#3b2f4f', '#2c4a3a', '#4a3528', '#1f3f4a', '#f2a7bd', '#f6c445', '#8fd69c', '#a9bcff', '#f4ede1'];
const inkOn = c => { const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#1c1c22' : '#fff'; };
function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res({ src: c.toDataURL('image/jpeg', 0.72), w: c.width, h: c.height });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src = url;
  });
}
function vVision() {
  const y = curYear(), items = V.items.filter(x => x.year === y), gs = goalsOf(y);
  return `${yearNav()}
    <div class="sec yr-sechd"><div><h2>Vision board</h2><p class="sub">${items.length ? 'Tap a card to change it. Press and hold, then drag to move it.' : 'Photos and words that show the year you want.'}</p></div><button class="btn yr-add" data-vadd="1">${I.plus} Add</button></div>
    ${items.length ? `<div class="yr-board" id="vBoard">${items.map(x => {
      const g = gs.find(z => z.id === x.goal), bg = x.bg || BGS[0];
      return `<button class="yr-vi${x.src ? ' photo' : ' quote'}" data-vi="${esc(x.id)}" style="--qb:${bg};--qi:${inkOn(bg)}">
        ${x.src ? `<img src="${x.src}" alt="${esc(x.text || 'Vision photo')}" draggable="false" style="aspect-ratio:${x.w}/${x.h}">` : ''}
        ${x.text || g ? `<span class="yr-vtxt">${x.text ? `<q>${esc(x.text)}</q>` : ''}${g ? `<em style="--gc:${g.color}">${esc(g.title)}</em>` : ''}</span>` : ''}</button>`;
    }).join('')}</div>` : `<button class="empty yr-vempty" data-vadd="1">${I.plus}<br>Add a photo of a place, person or moment you want this year, words that keep you going, or both.</button>`}`;
}
function visionSheet(id) {
  const x = id ? V.items.find(v => v.id === id) : null, gs = goalsOf(curYear());
  const st = { src: x?.src || '', w: x?.w || 0, h: x?.h || 0, bg: x?.bg || BGS[0] };
  ctx.sheet.open(`<h3>${x ? 'Edit card' : 'Add to your board'}</h3>
    <form id="vF">
      <div class="yr-vpick" id="vPick"></div>
      <input type="file" accept="image/*" id="vFile" class="yr-file" tabindex="-1">
      <label class="lbl" for="vT">Words ${'<small>(optional with a photo)</small>'}</label>
      <textarea class="fld yr-ta" id="vT" maxlength="160" placeholder="e.g. Small steps, every day">${esc(x?.text || '')}</textarea>
      <span class="lbl">Background colour</span>
      <div class="chips yr-colors">${BGS.map((c, i) => `<button type="button" class="chip" data-c="${c}" aria-pressed="${st.bg === c}" style="--c:${c}" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
      ${gs.length ? `<label class="lbl" for="vG">For a goal (optional)</label><select class="fld" id="vG"><option value="">None</option>${gs.map(g => `<option value="${esc(g.id)}" ${x?.goal === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select>` : ''}
      <div class="acts">${x ? '<button type="button" class="btn danger" id="vDel">Remove</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn" id="vSave">${x ? 'Save' : 'Add to board'}</button></div></form>`, el => {
    const pick = el.querySelector('#vPick'), file = el.querySelector('#vFile');
    const showPick = () => {
      pick.style.setProperty('--qb', st.bg);
      pick.innerHTML = st.src
        ? `<img src="${st.src}" alt=""><span class="yr-vpbtns"><button type="button" class="btn ghost" data-vp="change">${I.photo} Change photo</button><button type="button" class="btn ghost" data-vp="remove">Remove photo</button></span>`
        : `<button type="button" class="yr-vpadd" data-vp="change">${I.photo}<b>Attach a photo</b><small>Optional · from your gallery or camera</small></button>`;
    };
    showPick();
    file.onchange = async () => {
      const f = file.files?.[0]; if (!f) return;
      if (!x?.src && V.items.filter(v => v.src).length >= MAX_PHOTOS) { ctx.toast(`Your board holds up to ${MAX_PHOTOS} photos`); return; }
      pick.innerHTML = '<p class="note" style="margin:0;padding:30px 0;text-align:center">Adding photo…</p>';
      try { Object.assign(st, await shrink(f)); } catch (e) { ctx.toast('Couldn’t read that picture'); }
      file.value = ''; showPick();
    };
    el.onclick = e => {
      const c = e.target.closest('[data-c]'); if (c) { st.bg = c.dataset.c; el.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b === c)); pick.style.setProperty('--qb', st.bg); return; }
      const vp = e.target.closest('[data-vp]');
      if (vp) { if (vp.dataset.vp === 'change') file.click(); else { st.src = ''; st.w = st.h = 0; showPick(); } return; }
      if (e.target.closest('#vDel')) { const i = V.items.indexOf(x); V.items.splice(i, 1); saveV(); ctx.sheet.close(); ctx.refresh(); ctx.toast('Removed from your board', () => { V.items.splice(i, 0, x); saveV(); ctx.refresh(); }); }
    };
    el.querySelector('#vF').onsubmit = e => {
      e.preventDefault();
      const text = el.querySelector('#vT').value.trim();
      if (!text && !st.src) { ctx.toast('Attach a photo or write some words'); return; }
      const rec = { text, bg: st.bg, goal: el.querySelector('#vG')?.value || '', src: st.src || undefined, w: st.w, h: st.h, kind: st.src ? 'photo' : 'quote' };
      if (!rec.src) { delete rec.src; delete rec.w; delete rec.h; }
      if (x) { if (!st.src) { delete x.src; delete x.w; delete x.h; } Object.assign(x, rec); }
      else V.items.push({ id: uid(), year: curYear(), ...rec });
      saveV(); ctx.sheet.close(); ctx.refresh(); ctx.toast(x ? 'Card saved' : 'Added to your board');
    };
  });
}
// Press and hold, then drag onto another item to move it there.
function bindBoard(el) {
  const board = el.querySelector('#vBoard'); if (!board) return;
  let timer = null, drag = null, moved = false;
  const itemAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-vi]');
  board.onpointerdown = e => {
    const it = e.target.closest('[data-vi]'); if (!it) return;
    moved = false;
    timer = setTimeout(() => { drag = it; it.classList.add('lift'); board.classList.add('dragging'); navigator.vibrate?.(15); }, 320);
  };
  board.onpointermove = e => {
    if (!drag) { if (timer && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(timer); timer = null; } return; }
    e.preventDefault(); moved = true;
    const over = itemAt(e.clientX, e.clientY);
    board.querySelectorAll('.over').forEach(o => o !== over && o.classList.remove('over'));
    if (over && over !== drag) over.classList.add('over');
  };
  const end = e => {
    clearTimeout(timer); timer = null;
    if (!drag) return;
    const over = itemAt(e.clientX, e.clientY), from = drag.dataset.vi;
    drag.classList.remove('lift'); board.classList.remove('dragging'); board.querySelectorAll('.over').forEach(o => o.classList.remove('over'));
    drag = null;
    if (over && over.dataset.vi !== from) {
      const a = V.items.findIndex(v => v.id === from), b = V.items.findIndex(v => v.id === over.dataset.vi);
      const [it] = V.items.splice(a, 1); V.items.splice(b, 0, it); saveV(); ctx.refresh();
    }
  };
  board.onpointerup = end; board.onpointercancel = end;
  board.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  board.addEventListener('contextmenu', e => e.preventDefault());
}

// ---------- module ----------
export default {
  id: 'year',
  name: 'Year',
  desc: 'Goals, calendar, a dot for every day',
  icon: I.app,
  css: 'apps/year/year.css',
  tabs: [
    { id: 'goals', label: 'Goals', icon: I.goals },
    { id: 'cal', label: 'Calendar', icon: I.cal },
    { id: 'dots', label: 'Dots', icon: I.dots },
    { id: 'reset', label: 'Reset', icon: I.reset },
    { id: 'vision', label: 'Vision', icon: I.vision },
  ],
  backup: ['data', 'vision'], // also saved to your Google account when signed in (core/sync.js)

  async init(c) {
    ctx = c;
    const d = ctx.store.get('data');
    S = d && Array.isArray(d.goals) ? d : blank();
    S.words ||= {}; S.reviews ||= {}; S.plans ||= []; S.since ||= today();
    const v = ctx.store.get('vision');
    V = v && Array.isArray(v.items) ? v : { v: 1, items: [] };
  },

  render(view, el) {
    el.innerHTML = { goals: vGoals, cal: vCal, dots: vDots, reset: vReset, vision: vVision }[view]();
    if (view === 'vision') bindBoard(el);
    el.onclick = e => {
      const t = e.target;
      const cm = t.closest('[data-cm]'); if (cm) { ui.cym = ymAdd(ui.cym || curYM(), +cm.dataset.cm); ui.cday = null; ctx.refresh(); return; }
      if (t.closest('[data-ctoday]')) { ui.cym = null; ui.cday = null; ctx.refresh(); return; }
      const cd = t.closest('[data-cday]'); if (cd) { ui.cday = cd.dataset.cday; ctx.refresh(); return; }
      const np = t.closest('[data-newplan]'); if (np) { planSheet(null, np.dataset.newplan); return; }
      const pl = t.closest('[data-plan]'); if (pl) { planSheet(pl.dataset.plan); return; }
      const po = t.closest('[data-post]'); if (po) { ctx.app('content')?.openItem?.(po.dataset.post); return; }
      const hr = t.closest('[data-href]'); if (hr && hr.dataset.href) { ctx.go(hr.dataset.href); return; }
      const yr = t.closest('[data-yr]'); if (yr) { ui.year = curYear() + +yr.dataset.yr; ctx.refresh(); return; }
      if (t.closest('[data-word]')) { wordSheet(); return; }
      if (t.closest('[data-newgoal]')) { goalSheet(); return; }
      const g = t.closest('[data-goal]'); if (g) { goalSheet(g.dataset.goal); return; }
      const step = t.closest('[data-inc],[data-dec]');
      if (step) {
        const goal = S.goals.find(x => x.id === (step.dataset.inc || step.dataset.dec)); if (!goal) return;
        const dir = step.dataset.inc ? 1 : -1, by = goal.target ? 1 : 5, before = goalPct(goal);
        goal.manual = (goal.manual || 0) + dir * by;
        if (goalVal(goal) < 0 || (!goal.target && goal.manual > 100)) goal.manual -= dir * by;
        save(); ctx.refresh();
        if (before < 1 && goalPct(goal) >= 1) { ctx.toast(`Goal reached: ${goal.title} 🎉`); ctx.sound?.('chime'); } else if (dir > 0) ctx.sound?.('tick');
        return;
      }
      const md = t.closest('[data-mode]'); if (md) { ui.mode = md.dataset.mode; ctx.refresh(); return; }
      const dy = t.closest('[data-day]'); if (dy) { daySheet(dy.dataset.day); return; }
      const rv = t.closest('[data-review]'); if (rv) { reviewSheet(rv.dataset.review); return; }
      if (t.closest('[data-vadd]')) { visionSheet(null); return; }
      const vi = t.closest('[data-vi]'); if (vi) { visionSheet(vi.dataset.vi); return; }
    };
  },

  // From the first-run setup: set the word and add goals (titles already there aren't added again).
  applySetup({ year, word, goals = [] }) {
    if (!S) return;
    if (word) S.words[year] = word;
    const have = new Set(S.goals.filter(g => g.year === year).map(g => g.title.toLowerCase()));
    for (const title of goals) if (title && !have.has(title.toLowerCase())) {
      const n = title.match(/(\d[\d,]*)/), target = n ? Math.min(1e6, +n[1].replace(/,/g, '')) : 0;
      S.goals.push({ id: uid(), year, title, target: target > 1 ? target : 0, unit: '', task: '', color: COLORS[S.goals.length % COLORS.length], manual: 0, created: Date.now(), from: year + '-01-01' < today() ? today() : year + '-01-01' });
    }
    save();
  },
  word() { return S?.words?.[defaultYear()] || S?.words?.[new Date().getFullYear()] || ''; },

  summary() {
    if (!S) return {};
    const y = curYear(), gs = goalsOf(y), o = overall(y), w = S.words[y];
    return {
      label: String(y) + (w ? ' · ' + w : ''),
      value: gs.length ? `${o}%` : 'Plan your year',
      sub: gs.length ? `${gs.length} goal${gs.length > 1 ? 's' : ''} · ${gs.filter(g => goalPct(g) >= 1).length} done` : 'Goals, a word for the year and a vision board',
      meter: gs.length ? o : null,
      note: (() => { const d = today(), p = S.plans.filter(x => occurs(x, d)).sort((a, b) => (a.time || '99').localeCompare(b.time || '99')); return p.length ? 'Today: ' + p.slice(0, 2).map(x => x.title + (x.time ? ' ' + timeLabel(x.time) : '')).join(', ') + (p.length > 2 ? ` +${p.length - 2}` : '') : ''; })(),
      quick: [{ label: gs.length ? 'Goals' : '+ Add a goal', href: '#/year/goals' }, { label: 'Year in dots', href: '#/year/dots' }],
    };
  },
};
