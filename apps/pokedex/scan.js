// Pokédex card scanner: camera, reading the card (OCR), matching the name to a Pokémon,
// and looking the card up in the TCGdex card database (free, no key: https://tcgdex.dev).

export const TCG = 'https://api.tcgdex.net/v2/en';
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
export const CARD_RATIO = 88 / 63; // height / width of a Pokémon card

// ---------- camera ----------
let stream = null;
export async function startCamera(video) {
  stopCamera();
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocam');
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', ''); video.muted = true;
  await video.play().catch(() => {});
  // ask for continuous focus where the camera supports it
  try {
    const track = stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
    if (caps.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
  } catch (e) {}
  return stream;
}
export function stopCamera() {
  if (stream) for (const t of stream.getTracks()) t.stop();
  stream = null;
}
export const cameraOn = () => !!stream;

// Crop the part of the video that's inside the on-screen card frame (object-fit: cover), plus a small margin.
export function grabFrame(video, frame) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return null;
  const box = video.getBoundingClientRect(), f = frame.getBoundingClientRect();
  const scale = Math.max(box.width / vw, box.height / vh);
  const ox = (vw * scale - box.width) / 2, oy = (vh * scale - box.height) / 2;
  const m = 0.04;
  let x = (f.left - box.left + ox) / scale, y = (f.top - box.top + oy) / scale;
  let w = f.width / scale, h = f.height / scale;
  x -= w * m; y -= h * m; w *= 1 + 2 * m; h *= 1 + 2 * m;
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(vw - x, w); h = Math.min(vh - y, h);
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  c.getContext('2d').drawImage(video, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

// A photo from the file picker: use the whole image, turned upright, trimmed to a card shape around the centre.
export async function fileToCanvas(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  let w = bmp.width, h = bmp.height, x = 0, y = 0;
  if (h / w > CARD_RATIO * 1.25) { const nh = w * CARD_RATIO * 1.15; y = (h - nh) / 2; h = nh; }
  else if (h / w < CARD_RATIO * 0.8) { const nw = h / CARD_RATIO * 1.15; x = (w - nw) / 2; w = nw; }
  const s = Math.min(1, 2400 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

// Small JPEG of the scan, kept with a card that isn't in the database.
export function thumb(canvas, width = 360) {
  const s = width / canvas.width, c = document.createElement('canvas');
  c.width = width; c.height = Math.round(canvas.height * s);
  c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

// ---------- reading the card (Tesseract OCR, loaded on first use and cached for offline) ----------
let tessP = null, workerP = null, progress = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return tessP ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = TESS; s.crossOrigin = 'anonymous';
    s.onload = () => res(window.Tesseract);
    s.onerror = () => { tessP = null; s.remove(); rej(new Error('offline')); };
    document.head.append(s);
  });
}
function getWorker() {
  return workerP ||= loadTesseract()
    .then(T => T.createWorker('eng', 1, { logger: m => progress?.(m) }))
    .catch(e => { workerP = null; throw e; });
}
export const warmUp = () => getWorker().catch(() => {});

// Cut a band out of the card, scale it up, make it grey with stretched contrast.
// mode: 'gray' (luminance), 'min' (darkest channel: dark text on coloured/holo backgrounds), 'inv' (light text on dark).
function band(src, top, bottom, mode = 'gray', width = 1600) {
  const sy = src.height * top, sh = src.height * (bottom - top), sw = src.width;
  const s = Math.max(1, Math.min(4, width / sw));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, sy, sw, sh, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const v = mode === 'min' ? Math.min(d[i], d[i + 1], d[i + 2]) : (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
    d[i] = v; hist[v]++;
  }
  const n = d.length / 4; let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * 0.02; lo++);
  acc = 0; for (; hi > 0 && (acc += hist[hi]) < n * 0.02; hi--);
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { let v = Math.max(0, Math.min(255, (d[i] - lo) * k)); if (mode === 'inv') v = 255 - v; d[i] = d[i + 1] = d[i + 2] = v; }
  g.putImageData(img, 0, 0);
  return c;
}

// Words with their heights, flattened out of Tesseract's blocks.
function wordsOf(data) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const ws = (l.words || []).map(w => ({ text: w.text, conf: w.confidence, h: w.bbox.y1 - w.bbox.y0 }));
    if (ws.length) out.push(ws);
  }
  if (!out.length && data.text) for (const line of data.text.split('\n')) { const ws = line.split(/\s+/).filter(Boolean).map(t => ({ text: t, conf: 60, h: 1 })); if (ws.length) out.push(ws); }
  return out;
}
// psm 11 = "sparse text": finds scattered words on artwork instead of expecting paragraphs
async function ocr(canvas, psm = '11') {
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: psm });
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  return { text: data.text || '', lines: wordsOf(data) };
}

// Reads the card. The frame is often bigger than the card (sleeves, toploaders), so the name is looked for
// in the top third and the number in the bottom quarter, in a few contrast styles, then on the whole card.
// onStep(text) reports progress. Returns { cands: [{ dex, score }], dex, score, num, total, text }.
export async function readCard(canvas, index, onStep = () => {}) {
  progress = m => { if (m.status === 'loading language traineddata' || m.status?.startsWith('loading tesseract')) onStep('Getting the card reader ready (first time only)…'); };
  onStep('Reading the card…');
  await getWorker();
  const texts = [], cands = new Map();
  const add = m => { for (const [id, s] of m) if (s > (cands.get(id) || 0)) cands.set(id, s); };
  const top = () => Math.max(0, ...cands.values());
  onStep('Reading the name…');
  for (const mode of ['gray', 'min', 'inv']) {
    const r = await ocr(band(canvas, 0, 0.34, mode));
    texts.push(r.text); add(matchName(r.lines, index, r.text));
    if (top() >= 0.9) break;
  }
  onStep('Reading the card number…');
  let numInfo = null;
  for (const mode of ['gray', 'inv', 'min']) {
    const r = await ocr(band(canvas, 0.76, 1, mode, 2400));
    texts.push(r.text);
    if ((numInfo = parseNumber(r.text))) break;
  }
  if (top() < 0.8 || !numInfo) {
    onStep('Looking over the whole card…');
    for (const mode of ['gray', 'min']) {
      const r = await ocr(band(canvas, 0, 1, mode, 2000));
      texts.push(r.text); add(matchName(r.lines, index, r.text, true));
      numInfo ||= parseNumber(r.text);
      if (top() >= 0.8 && numInfo) break;
    }
  }
  progress = null;
  const list = [...cands].map(([dex, score]) => ({ dex, score })).sort((a, b) => b.score - a.score).slice(0, 6);
  return { cands: list, dex: list[0]?.dex || null, score: list[0]?.score || 0, ...(numInfo || {}), text: texts.join('\n') };
}

// Reads a close-up of the number strip at the bottom of a card ("OBF EN 223/197").
export async function readNumber(canvas, onStep = () => {}) {
  progress = m => { if (m.status === 'loading language traineddata' || m.status?.startsWith('loading tesseract')) onStep('Getting the card reader ready (first time only)…'); };
  onStep('Reading the number…');
  let out = null, text = '';
  outer: for (const psm of ['7', '11']) for (const mode of ['gray', 'inv', 'min']) {
    const r = await ocr(band(canvas, 0, 1, mode, 1600), psm);
    text += r.text + '\n';
    if ((out = parseNumber(r.text))) break outer;
  }
  progress = null;
  return out ? { ...out, text } : null;
}

// ---------- matching text to a Pokémon ----------
// "Farfetch’d" → "farfetchd", "Nidoran♀" → "nidoranf", "Mr. Mime" → "mrmime"
export const nkey = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
// Words of a card or Pokémon name, for whole-word comparison: "Nidoran ♀" → " nidoran f ", "Mr. Mime" → " mr mime "
export const nwords = s => ' ' + String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/♀/g, ' f ').replace(/♂/g, ' m ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

// dex: the Pokédex list. kids: which species evolve from each one (for "Evolves from …").
export function buildIndex(dex) {
  const byKey = new Map(), kids = new Map();
  dex.forEach((p, i) => { byKey.set(nkey(p.n), i + 1); if (p.e) { if (!kids.has(p.e)) kids.set(p.e, []); kids.get(p.e).push(i + 1); } });
  return { keys: [...byKey.entries()], byKey, kids };
}
function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const NOISE = new Set(['basic', 'stage', 'stage1', 'stage2', 'evolves', 'from', 'hp', 'pokemon', 'trainer', 'energy', 'item', 'supporter', 'weakness', 'resistance', 'retreat', 'ability', 'ex', 'gx', 'v', 'vmax', 'vstar', 'break', 'tera', 'illus', 'rule', 'your', 'this', 'that', 'when', 'each', 'card', 'cards', 'damage', 'attack', 'opponent', 'bench', 'active', 'turn', 'more', 'prize', 'search', 'deck', 'hand', 'play', 'evolve', 'attach', 'them', 'they', 'then', 'shuffle', 'basic', 'long', 'prevent', 'both', 'does', 'taken', 'knocked', 'takes', 'paralyzed', 'flip', 'coin', 'heads', 'tails']);

// Best single-name match for one piece of text: exact or close (typos), else 0.
function closest(k, index) {
  let best = null;
  for (const [key, id] of index.keys) {
    if (Math.abs(key.length - k.length) > 2) continue;
    const d = key === k ? 0 : lev(k, key), sim = 1 - d / Math.max(key.length, k.length);
    if (key.length <= 4 ? d > 0 : sim < (key.length >= 8 ? 0.8 : 0.75)) continue;
    if (!best || sim > best.sim || (sim === best.sim && key.length > best.len)) best = { id, sim, len: key.length };
  }
  return best;
}

// lines: [[{ text, h, conf }]] from one OCR pass; text: its plain text.
// Returns Map(dex → score 0..1). Sources of evidence:
//  - whole names, allowing a typo or two (taller words count for more, so the big name beats small print)
//  - pieces of a stylised name, e.g. "Char" + "hariz" → Charizard, scored by how much of the name they cover
//  - "Evolves from Charmeleon" → whatever evolves from Charmeleon
export function matchName(lines, index, text = '', wholeCard) {
  const out = new Map(), put = (id, s) => { if (s > (out.get(id) || 0)) out.set(id, s); };
  const maxH = Math.max(1, ...lines.flat().map(w => w.h || 1));
  const frags = new Set();
  for (const line of lines) {
    const ws = line.map(w => ({ ...w, k: nkey(w.text) }));
    const skip = new Set(); // the word(s) right after "from"
    ws.forEach((w, i) => { if (w.k === 'from' || w.k.endsWith('evolvesfrom')) { skip.add(i + 1); if (ws[i + 2] && ws[i + 2].h < ws[i + 1]?.h * 1.2) skip.add(i + 2); } });
    for (let i = 0; i < ws.length; i++) for (let n = 1; n <= 3 && i + n <= ws.length; n++) {
      const part = ws.slice(i, i + n);
      if ([...Array(n).keys()].some(j => skip.has(i + j))) continue;
      const k = part.map(w => w.k).join('');
      if (k.length < 3 || (n === 1 && NOISE.has(k))) continue;
      const h = Math.max(...part.map(w => w.h || 1)) / maxH;
      const m = closest(k, index);
      if (m) put(m.id, m.sim * (wholeCard ? 0.75 + 0.25 * h : 0.55 + 0.45 * h) + (m.sim >= 0.999 && h > 0.6 ? 0.1 : 0));
      if (!wholeCard && n === 1 && h >= 0.45 && k.length >= 4 && !NOISE.has(k) && !/\d/.test(k)) frags.add(k);
    }
  }
  // pieces of a name: how much of each Pokémon's name the fragments cover
  if (frags.size) for (const [key, id] of index.keys) {
    if (key.length < 5) continue;
    const covered = new Uint8Array(key.length); let hit = false;
    for (const f of frags) { if (f.length > key.length) continue; const at = key.indexOf(f); if (at >= 0) { hit = true; covered.fill(1, at, at + f.length); } }
    if (!hit) continue;
    const cov = covered.reduce((a, b) => a + b, 0) / key.length;
    if (cov >= 0.4) put(id, 0.25 + 0.6 * cov);
  }
  // "Evolves from X": the card is one of X's evolutions
  const ev = String(text).replace(/\s+/g, ' ').match(/evolves?\s*from\s*([A-Za-z'’.\-]+(?:\s[A-Za-z]+)?)/i);
  if (ev) {
    const words = ev[1].split(' ');
    const m = closest(nkey(ev[1]), index) || closest(nkey(words[0]), index);
    if (m && m.sim >= 0.8) for (const kid of index.kids.get(m.id) || []) put(kid, (out.get(kid) || 0) + 0.45);
  }
  for (const [id, s] of out) out.set(id, Math.min(0.99, s));
  return out;
}

// "025/165", "TG05/TG30", "SV001/SV122", "SWSH050", "SVP 085"
export function parseNumber(text) {
  const t = String(text).toUpperCase().replace(/[|\\]/g, '/').replace(/O(?=\d)|(?<=\d)O/g, '0');
  const m = t.match(/\b([A-Z]{0,3}\d{1,3})\s*\/\s*([A-Z]{0,3}\d{2,3})\b/);
  if (m) return { num: m[1], total: +m[2].replace(/\D/g, '') || null };
  const p = t.match(/\b(SVP|SWSH|SM|XY|BW|DP|HGSS)\s?(\d{1,3})\b/);
  if (p) return { num: p[2], promo: p[1] };
  return null;
}
// "025" → "25", "TG05" → "TG5"
export const normNum = s => String(s ?? '').toUpperCase().replace(/^([A-Z]*)0*(\d)/, '$1$2');

// ---------- TCGdex ----------
async function getJSON(url, ms = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  const r = await fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// Every set, oldest first: [{ id, name, cardCount: { official, total } }]. Kept for a week.
export async function tcgSets(store) {
  const c = store.get('sets');
  if (c?.at && Date.now() - c.at < 7 * 864e5 && c.list?.length) return c.list;
  try {
    const list = (await getJSON(TCG + '/sets')).map(s => ({ id: s.id, name: s.name, official: s.cardCount?.official ?? null, total: s.cardCount?.total ?? null }));
    store.set('sets', { at: Date.now(), list });
    return list;
  } catch (e) { if (c?.list) return c.list; throw e; }
}
// Cards whose name includes the Pokémon's name as whole words: [{ id, localId, name, image }]
export async function tcgSearch(pokemonName) {
  const term = pokemonName.replace(/[♀♂]/g, '').split(/[^A-Za-zÀ-ÿ]+/).filter(Boolean).sort((a, b) => b.length - a.length)[0] || pokemonName;
  const list = await getJSON(TCG + '/cards?name=' + encodeURIComponent(term));
  const want = nwords(pokemonName);
  return (Array.isArray(list) ? list : []).filter(c => nwords(c.name).includes(want));
}
// Cards printed with this number in sets of this size, e.g. 223/197 → Obsidian Flames 223.
const setCache = new Map();
// One set with its card list: { id, name, cards: [{ id, localId, name, image }] }. Kept for this session.
export function tcgSet(id) {
  if (!setCache.has(id)) setCache.set(id, getJSON(TCG + '/sets/' + encodeURIComponent(id)).catch(e => { setCache.delete(id); throw e; }));
  return setCache.get(id);
}
export const isPocket = sid => /^(?:[A-Z]\d|P-[A-Z])/.test(sid); // TCG Pocket (digital) sets
export async function tcgByNumber(store, num, total) {
  const sets = (await tcgSets(store)).filter(s => s.official === total && !isPocket(s.id)).slice(-6);
  const n = normNum(num), out = [];
  await Promise.all(sets.map(async s => {
    try {
      const full = await tcgSet(s.id);
      for (const c of full.cards || []) if (normNum(c.localId) === n) out.push({ ...c, sid: s.id, setName: s.name, official: s.official });
    } catch (e) {}
  }));
  return out;
}
// Any cards whose name contains the text (used for Trainer and Energy cards).
export async function tcgFind(text) {
  const list = await getJSON(TCG + '/cards?name=' + encodeURIComponent(text.trim()));
  return Array.isArray(list) ? list : [];
}
// Exchange rates for showing prices in rupees (free, daily, from the European Central Bank via frankfurter.dev).
export async function fxRates(store) {
  const c = store.get('fx');
  if (c?.at && Date.now() - c.at < 864e5) return c;
  try {
    const r = await getJSON('https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR');
    const inr = r?.rates?.INR, eur = r?.rates?.EUR;
    if (!inr || !eur) throw new Error('no rates');
    const fx = { at: Date.now(), day: r.date, usd: inr, eur: inr / eur };
    store.set('fx', fx);
    return fx;
  } catch (e) { return c || null; }
}
export const tcgCard = id => getJSON(TCG + '/cards/' + encodeURIComponent(id));
export const setIdOf = c => c.set?.id || (c.localId && c.id.endsWith('-' + c.localId) ? c.id.slice(0, -c.localId.length - 1) : c.id.replace(/-[^-]*$/, ''));
export const img = (base, q = 'low') => base ? base + '/' + q + '.webp' : '';
