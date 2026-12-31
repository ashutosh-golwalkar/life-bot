// Content: plan and track Instagram and YouTube posts on a calendar.
// Each post moves through stages (Idea → Posted), has a format, and gets its numbers after posting.
import { esc, uid, pad, today, curYM, ymAdd, ymDate, ymLabel, daysIn, dayLabel, num } from '../../core/ui.js';

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  app: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6"/>'),
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  board: svg('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>'),
  stats: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  prev: svg('<path d="M15 6l-6 6 6 6"/>'),
  next: svg('<path d="M9 6l6 6-6 6"/>'),
  fwd: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
};
const PF = {
  ig: { name: 'Instagram', short: 'IG', color: '#a033b5', formats: { reel: 'Reel', carousel: 'Carousel', photo: 'Photo post', story: 'Story' } },
  yt: { name: 'YouTube', short: 'YT', color: '#e62117', formats: { video: 'Video', short: 'Short', live: 'Live' } },
};
const STAGES = [
  ['idea', 'Idea', '#8a96a3'], ['script', 'Scripted', '#6b7fd7'], ['shot', 'Shot', '#d99a2b'],
  ['edit', 'Edited', '#b065cc'], ['sched', 'Scheduled', '#2585cc'], ['posted', 'Posted', '#23915f'],
];
const ST = Object.fromEntries(STAGES.map(([id, label, color], i) => [id, { label, color, i }]));
const STATS = p => [['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['saves', p === 'yt' ? 'Shares' : 'Saves']];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmtN = n => n >= 1e7 ? (n / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr' : n >= 1e5 ? (n / 1e5).toFixed(1).replace(/\.0$/, '') + 'L' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n));
const timeLabel = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + pad(m) : '') + (h < 12 ? ' am' : ' pm'); };
const dateAdd = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };

let S, ctx;
const ui = { ym: curYM(), day: today(), pf: 'all', period: 30, showPosted: false };
const save = () => ctx.store.set('data', S);
const blank = () => ({ v: 1, posts: [] });
const byPf = p => ui.pf === 'all' || p.pf === ui.pf;
const overdue = p => p.date && p.date < today() && p.stage !== 'posted';
const sortDay = (a, b) => (a.time || '99').localeCompare(b.time || '99') || a.created - b.created;
const stageChip = s => `<span class="ct-stage" style="--sc:${ST[s].color}">${ST[s].label}</span>`;
const pfBadge = pf => `<span class="ct-pf" style="--pc:${PF[pf].color}">${PF[pf].short}</span>`;
const pfChips = () => `<div class="chips ct-pfchips">${[['all', 'All'], ['ig', 'Instagram'], ['yt', 'YouTube']].map(([k, l]) => `<button class="chip" data-pf="${k}" aria-pressed="${ui.pf === k}">${l}</button>`).join('')}</div>`;

function postRow(p, showDate) {
  const when = [showDate ? (p.date ? dayLabel(p.date) : 'No date yet') : '', timeLabel(p.time)].filter(Boolean).join(', ');
  const next = STAGES[ST[p.stage].i + 1];
  return `<div class="ct-post${p.stage === 'posted' ? ' done' : ''}">
    <button class="ct-main" data-post="${esc(p.id)}">${pfBadge(p.pf)}<span class="t"><b>${esc(p.title)}</b>
      <small>${esc(PF[p.pf].formats[p.format] || '')}${when ? ' · ' + esc(when) : ''}${overdue(p) ? ' · <em>overdue</em>' : ''}${p.stage === 'posted' && p.stats?.views ? ' · ' + fmtN(p.stats.views) + ' views' : ''}</small></span>${stageChip(p.stage)}</button>
    ${next ? `<button class="ib ct-adv" data-next="${esc(p.id)}" aria-label="Move to ${next[1]}" title="Move to ${next[1]}">${I.fwd}</button>` : ''}
  </div>`;
}

// ---------- calendar ----------
function vCal() {
  const ym = ui.ym, first = ymDate(ym), lead = (first.getDay() + 6) % 7, n = daysIn(ym), t = today();
  const posts = S.posts.filter(p => p.date && p.date.startsWith(ym) && byPf(p));
  const onDay = new Map(); for (const p of posts) { if (!onDay.has(p.date)) onDay.set(p.date, []); onDay.get(p.date).push(p); }
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="ct-cell pad"></span>';
  for (let d = 1; d <= n; d++) {
    const date = ym + '-' + pad(d), list = (onDay.get(date) || []).sort(sortDay);
    cells += `<button class="ct-cell${date === t ? ' today' : ''}${date === ui.day ? ' sel' : ''}" data-day="${date}" aria-label="${dayLabel(date)}, ${list.length} post${list.length === 1 ? '' : 's'}">
      <span class="ct-d">${d}</span><span class="ct-dots">${list.slice(0, 4).map(p => `<i class="${p.stage === 'posted' ? 'on' : ''}${overdue(p) ? ' late' : ''}" style="--pc:${PF[p.pf].color}"></i>`).join('')}${list.length > 4 ? '<b>+</b>' : ''}</span></button>`;
  }
  const posted = posts.filter(p => p.stage === 'posted').length, planned = posts.length - posted;
  const dayList = S.posts.filter(p => p.date === ui.day && byPf(p)).sort(sortDay);
  return `<div class="ct-monthbar">
      <button class="ib" data-mon="-1" aria-label="Previous month">${I.prev}</button>
      <h2>${ymLabel(ym)}</h2>
      <button class="ib" data-mon="1" aria-label="Next month">${I.next}</button>
      ${ym !== curYM() || ui.day !== t ? '<button class="chip" data-today="1">Today</button>' : ''}
    </div>
    <div class="ct-sum"><span>${posted} posted</span><span>${planned} planned</span>${posts.filter(overdue).length ? `<span class="late">${posts.filter(overdue).length} overdue</span>` : ''}</div>
    ${pfChips()}
    <div class="ct-grid">${WEEK.map(w => `<span class="ct-wd">${w[0]}</span>`).join('')}${cells}</div>
    <div class="ct-legend"><span><i style="--pc:${PF.ig.color}"></i>Instagram</span><span><i style="--pc:${PF.yt.color}"></i>YouTube</span><span><i class="on" style="--pc:var(--mute)"></i>Posted</span><span><i style="--pc:var(--mute)"></i>Planned</span></div>
    <div class="sec"><h2>${dayLabel(ui.day, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><p class="sub">${dayList.length ? `${dayList.length} post${dayList.length > 1 ? 's' : ''}` : 'Nothing planned'}</p></div>
    <div class="ct-list">${dayList.map(p => postRow(p)).join('')}</div>
    <div class="acts pad"><button class="btn" data-add="${ui.day}">${I.plus} Plan a post for this day</button></div>`;
}

// ---------- pipeline ----------
function vBoard() {
  const posts = S.posts.filter(byPf);
  const order = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || sortDay(a, b);
  return `<div class="ct-pad">${pfChips()}</div>` + STAGES.map(([id, label, color]) => {
    let list = posts.filter(p => p.stage === id);
    if (id === 'posted') list = list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    else list = list.sort(order);
    const shown = id === 'posted' && !ui.showPosted ? list.slice(0, 5) : list;
    return `<section class="ct-col"><div class="sec"><h2><i class="ct-sdot" style="--sc:${color}"></i>${label}</h2><p class="sub">${list.length || 'None'}</p></div>
      <div class="ct-list">${shown.map(p => postRow(p, true)).join('')}</div>
      ${shown.length < list.length ? `<div class="acts pad" style="margin-top:4px"><button class="lnk" data-allposted="1">Show all ${list.length} posted</button></div>` : ''}
      ${id === 'idea' ? `<div class="acts pad" style="margin-top:4px"><button class="btn ghost" data-add="">${I.plus} New idea</button></div>` : ''}</section>`;
  }).join('');
}

// ---------- insights ----------
function vStats() {
  const t = today(), from = ui.period ? dateAdd(t, -ui.period + 1) : '0000';
  const posted = S.posts.filter(p => p.stage === 'posted' && p.date && p.date >= from && p.date <= t && byPf(p));
  const withViews = posted.filter(p => p.stats?.views > 0);
  const sum = (list, k) => list.reduce((a, p) => a + (p.stats?.[k] || 0), 0);
  const views = sum(withViews, 'views'), eng = sum(withViews, 'likes') + sum(withViews, 'comments') + sum(withViews, 'saves');
  const best = [...withViews].sort((a, b) => b.stats.views - a.stats.views)[0];
  const missing = posted.filter(p => !(p.stats?.views > 0));
  // average views per format
  const fm = new Map();
  for (const p of withViews) { const k = p.pf + ':' + p.format; const e = fm.get(k) || { n: 0, v: 0, p }; e.n++; e.v += p.stats.views; fm.set(k, e); }
  const formats = [...fm].map(([k, e]) => ({ label: PF[e.p.pf].formats[e.p.format] || e.p.format, pf: e.p.pf, avg: e.v / e.n, n: e.n })).sort((a, b) => b.avg - a.avg);
  const maxAvg = Math.max(1, ...formats.map(f => f.avg));
  // posts per week, last 8 weeks
  const monday = d => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
  const w0 = monday(t), weeks = Array.from({ length: 8 }, (_, i) => dateAdd(w0, -7 * (7 - i)));
  const perWeek = weeks.map(w => ({ w, ig: 0, yt: 0 }));
  for (const p of S.posts) if (p.stage === 'posted' && p.date && byPf(p)) { const i = weeks.indexOf(monday(p.date)); if (i >= 0) perWeek[i][p.pf]++; }
  const maxW = Math.max(1, ...perWeek.map(w => w.ig + w.yt));
  const chip = (v, l) => `<button class="chip" data-period="${v}" aria-pressed="${ui.period === v}">${l}</button>`;
  return `<section class="ct-hero"><p>${ui.period ? 'Last ' + ui.period + ' days' : 'All time'}${ui.pf !== 'all' ? ' · ' + PF[ui.pf].name : ''}</p>
      <div class="ct-kpis"><div><b class="num">${posted.length}</b><span>posted</span></div><div><b class="num">${fmtN(views)}</b><span>views</span></div><div><b class="num">${withViews.length ? fmtN(views / withViews.length) : '–'}</b><span>avg views</span></div><div><b class="num">${views ? (eng / views * 100).toFixed(1) + '%' : '–'}</b><span>engagement</span></div></div></section>
    <div class="ct-pad"><div class="chips">${chip(30, '30 days')}${chip(90, '90 days')}${chip(0, 'All time')}</div>${pfChips()}</div>
    ${missing.length ? `<div class="banner ct-miss"><span><b>${missing.length} posted ${missing.length > 1 ? 'posts have' : 'post has'} no numbers yet</b><br><small>Add views and likes so they count here.</small></span></div><div class="ct-list">${missing.slice(0, 5).map(p => postRow(p, true)).join('')}</div>` : ''}
    ${best ? `<div class="sec"><h2>Best post</h2></div><div class="ct-list">${postRow(best, true)}</div>
      <div class="ct-statrow">${STATS(best.pf).map(([k, l]) => `<div><b class="num">${fmtN(best.stats[k] || 0)}</b><span>${l}</span></div>`).join('')}</div>` : ''}
    ${formats.length ? `<div class="sec"><h2>Average views by format</h2></div><div class="ct-bars">${formats.map(f => `<div class="ct-bar"><span>${pfBadge(f.pf)} ${esc(f.label)} <small>(${f.n})</small></span><i><u style="width:${f.avg / maxAvg * 100}%;--pc:${PF[f.pf].color}"></u></i><b class="num">${fmtN(f.avg)}</b></div>`).join('')}</div>` : ''}
    <div class="sec"><h2>Posts per week</h2><p class="sub">Last 8 weeks</p></div>
    <div class="ct-weeks">${perWeek.map(w => `<div class="ct-wk"><span class="ct-wbar">${w.yt ? `<u style="height:${w.yt / maxW * 100}%;--pc:${PF.yt.color}"></u>` : ''}${w.ig ? `<u style="height:${w.ig / maxW * 100}%;--pc:${PF.ig.color}"></u>` : ''}</span><b class="num">${w.ig + w.yt}</b><small>${dayLabel(w.w, { day: 'numeric', month: 'short' })}</small></div>`).join('')}</div>
    ${!posted.length ? '<div class="empty">No posts marked as posted in this period yet. When a post goes live, move it to Posted and add its numbers.</div>' : ''}`;
}

// ---------- add / edit a post ----------
function openPost(id, date) {
  const p = id ? S.posts.find(x => x.id === id) : null;
  const d = p ? { ...p, stats: { ...(p.stats || {}) } } : { title: '', pf: 'ig', format: 'reel', stage: 'idea', date: date || '', time: '', stats: {} };
  const chips = (name, opts, cur) => `<div class="chips" data-group="${name}">${opts.map(([k, l, c]) => `<button type="button" class="chip${c ? ' ct-schip' : ''}" ${c ? `style="--sc:${c}"` : ''} data-v="${k}" aria-pressed="${k === cur}">${l}</button>`).join('')}</div>`;
  ctx.sheet.open(`<h3>${p ? 'Edit post' : 'Plan a post'}</h3>
    <form id="ctF">
      <label class="lbl" for="ctT">What’s it about?</label><input class="fld" id="ctT" maxlength="120" required value="${esc(d.title)}" placeholder="e.g. Day in my life vlog">
      <span class="lbl">Platform</span>${chips('pf', Object.entries(PF).map(([k, v]) => [k, v.name]), d.pf)}
      <span class="lbl">Format</span>${Object.entries(PF).map(([k, v]) => `<div data-fmts="${k}" ${k === d.pf ? '' : 'hidden'}>${chips('format-' + k, Object.entries(v.formats), d.pf === k ? d.format : Object.keys(v.formats)[0])}</div>`).join('')}
      <span class="lbl">Stage</span>${chips('stage', STAGES, d.stage)}
      <div class="ct-when"><div><label class="lbl" for="ctD">Date</label><input class="fld" type="date" id="ctD" value="${esc(d.date)}"></div>
        <div><label class="lbl" for="ctH">Time (optional)</label><input class="fld" type="time" id="ctH" value="${esc(d.time || '')}"></div></div>
      <p class="note" style="margin:6px 0 0">Leave the date empty for an idea you haven’t scheduled yet.</p>
      <div id="ctStats" ${d.stage === 'posted' ? '' : 'hidden'}><span class="lbl">Numbers</span><div class="ct-statin">${['ig', 'yt'].map(pf => `<div data-statpf="${pf}" ${pf === d.pf ? '' : 'hidden'} class="ct-statgrid">${STATS(pf).map(([k, l]) => `<label><small>${l}</small><input class="fld" inputmode="numeric" data-stat="${k}" value="${d.stats[k] ?? ''}" placeholder="0"></label>`).join('')}</div>`).join('')}</div></div>
      <div class="acts">${p ? '<button type="button" class="btn danger" id="ctDel">Delete</button>' : '<button type="button" class="btn ghost" data-close>Cancel</button>'}<button class="btn">${p ? 'Save' : 'Add post'}</button></div>
    </form>`, el => {
    const pick = g => el.querySelector(`[data-group="${g}"] [aria-pressed=true]`)?.dataset.v;
    el.onclick = e => {
      const c = e.target.closest('[data-group] [data-v]');
      if (c) {
        const g = c.closest('[data-group]');
        g.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === c));
        if (g.dataset.group === 'pf') { el.querySelectorAll('[data-fmts]').forEach(x => x.hidden = x.dataset.fmts !== c.dataset.v); el.querySelectorAll('[data-statpf]').forEach(x => x.hidden = x.dataset.statpf !== c.dataset.v); }
        if (g.dataset.group === 'stage') { el.querySelector('#ctStats').hidden = c.dataset.v !== 'posted'; if (c.dataset.v === 'posted' && !el.querySelector('#ctD').value) el.querySelector('#ctD').value = today(); }
      }
      if (e.target.closest('#ctDel')) {
        const i = S.posts.findIndex(x => x.id === p.id), gone = S.posts[i];
        S.posts.splice(i, 1); save(); ctx.sheet.close(); ctx.refresh();
        ctx.toast('Post deleted', () => { S.posts.splice(i, 0, gone); save(); ctx.refresh(); });
      }
    };
    el.querySelector('#ctF').onsubmit = e => {
      e.preventDefault();
      const pf = pick('pf'), stage = pick('stage'), stats = {};
      for (const inp of el.querySelectorAll(`[data-statpf="${pf}"] [data-stat]`)) if (inp.value.trim() !== '') stats[inp.dataset.stat] = num(inp.value);
      const rec = { title: el.querySelector('#ctT').value.trim(), pf, format: pick('format-' + pf), stage, date: el.querySelector('#ctD').value, time: el.querySelector('#ctH').value, stats, upd: Date.now() };
      if (!rec.title) return;
      if (stage === 'posted' && !rec.date) rec.date = today();
      if (p) Object.assign(p, rec); else S.posts.push({ id: uid(), created: Date.now(), ...rec });
      save(); ctx.sheet.close();
      if (rec.date) { ui.day = rec.date; ui.ym = rec.date.slice(0, 7); }
      ctx.refresh(); ctx.toast(p ? 'Post saved' : 'Post added');
    };
  });
}

function advance(id) {
  const p = S.posts.find(x => x.id === id); if (!p) return;
  const before = { stage: p.stage, date: p.date }, next = STAGES[ST[p.stage].i + 1];
  if (!next) return;
  p.stage = next[0]; p.upd = Date.now();
  if (p.stage === 'posted' && !p.date) p.date = today();
  save(); ctx.refresh();
  ctx.toast(`Moved to ${next[1]}`, () => { Object.assign(p, before); save(); ctx.refresh(); });
  if (p.stage === 'posted') setTimeout(() => openPost(p.id), 250); // ask for the numbers
}

export default {
  id: 'content',
  name: 'Content',
  desc: 'Plan and track your posts',
  icon: I.app,
  css: 'apps/content/content.css',
  tabs: [
    { id: 'cal', label: 'Calendar', icon: I.cal },
    { id: 'board', label: 'Pipeline', icon: I.board },
    { id: 'stats', label: 'Insights', icon: I.stats },
  ],
  views: { new: 'cal' },

  backup: ['data'], // also saved to your Google account when signed in (core/sync.js)

  async init(c) {
    ctx = c;
    const d = ctx.store.get('data');
    S = d && Array.isArray(d.posts) ? d : blank();
  },

  actions: () => [{ id: 'add', label: 'Plan a post', icon: I.plus, onClick: () => openPost(null, ctx.route.view === 'cal' ? ui.day : '') }],

  render(view, el) {
    if (view === 'new') { // quick action from Home: open the form on the calendar
      history.replaceState(null, '', '#/content/cal');
      el.innerHTML = vCal(); bind(el);
      setTimeout(() => openPost(null, ui.day), 30);
      return;
    }
    el.innerHTML = { cal: vCal, board: vBoard, stats: vStats }[view]();
    bind(el);
  },

  calItems(ym) {
    if (!S) return [];
    return S.posts.filter(p => p.date?.startsWith(ym)).map(p => ({ date: p.date, time: p.time || '', kind: 'post', id: p.id, title: p.title || 'Untitled post', sub: `${PF[p.pf].short} ${PF[p.pf].formats[p.format] || ''} · ${ST[p.stage]?.label || p.stage}`, color: PF[p.pf].color, done: p.stage === 'posted' }));
  },
  openItem(id) { openPost(id); },
  monthPosted(ym) { return S ? S.posts.filter(p => p.stage === 'posted' && p.date?.startsWith(ym)).length : null; }, // for the Year app

  summary() {
    if (!S) return {};
    const t = today(), end = dateAdd(t, 6);
    const week = S.posts.filter(p => p.date && p.date >= t && p.date <= end && p.stage !== 'posted').sort((a, b) => a.date.localeCompare(b.date) || sortDay(a, b));
    const late = S.posts.filter(overdue).length, ym = curYM();
    const month = S.posts.filter(p => p.date?.startsWith(ym)), done = month.filter(p => p.stage === 'posted').length;
    const nx = week[0];
    return {
      label: 'Next 7 days', value: week.length + ' planned',
      sub: nx ? `Next: ${nx.title} · ${PF[nx.pf].short} ${PF[nx.pf].formats[nx.format] || ''} · ${nx.date === t ? 'today' : dayLabel(nx.date)}` : 'Nothing planned this week',
      note: [late ? `${late} overdue` : '', month.length ? `${done} of ${month.length} posted this month` : ''].filter(Boolean).join(' · '),
      meter: month.length ? done / month.length * 100 : 0, over: late > 0,
      quick: [{ label: '+ Plan a post', href: '#/content/new' }, { label: 'Calendar', href: '#/content/cal' }],
    };
  },
};

function bind(el) {
  el.onclick = e => {
    const t = e.target;
    const d = t.closest('[data-day]'); if (d) { ui.day = d.dataset.day; ctx.refresh(); return; }
    const m = t.closest('[data-mon]'); if (m) { ui.ym = ymAdd(ui.ym, +m.dataset.mon); ui.day = ui.ym === curYM() ? today() : ui.ym + '-01'; ctx.refresh(); return; }
    if (t.closest('[data-today]')) { ui.ym = curYM(); ui.day = today(); ctx.refresh(); return; }
    const pf = t.closest('[data-pf]'); if (pf) { ui.pf = pf.dataset.pf; ctx.refresh(); return; }
    const pr = t.closest('[data-period]'); if (pr) { ui.period = +pr.dataset.period; ctx.refresh(); return; }
    if (t.closest('[data-allposted]')) { ui.showPosted = true; ctx.refresh(); return; }
    const nx = t.closest('[data-next]'); if (nx) { advance(nx.dataset.next); return; }
    const po = t.closest('[data-post]'); if (po) { openPost(po.dataset.post); return; }
    const ad = t.closest('[data-add]'); if (ad) openPost(null, ad.dataset.add);
  };
}
