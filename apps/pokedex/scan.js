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

// Cut a band out of the card, scale it up, make it grey with stretched contrast (optionally inverted).
function band(src, top, bottom, invert, left = 0, right = 1) {
  const sx = src.width * left, sy = src.height * top, sw = src.width * (right - left), sh = src.height * (bottom - top);
  const s = Math.max(1, Math.min(3, 1400 / sw));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = v; hist[v]++; }
  const n = d.length / 4; let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * 0.02; lo++);
  acc = 0; for (; hi > 0 && (acc += hist[hi]) < n * 0.02; hi--);
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { let v = Math.max(0, Math.min(255, (d[i] - lo) * k)); if (invert) v = 255 - v; d[i] = d[i + 1] = d[i + 2] = v; }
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
async function ocr(canvas) {
  const w = await getWorker();
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  return { text: data.text || '', lines: wordsOf(data) };
}

// Reads the card: the name band at the top, the number band at the bottom, and the whole card if the name isn't found.
// onStep(text) reports what's happening. Returns { dex, score, name, num, total, text }.
export async function readCard(canvas, index, onStep = () => {}) {
  progress = m => { if (m.status === 'loading language traineddata' || m.status?.startsWith('loading tesseract')) onStep('Getting the card reader ready (first time only)…'); };
  onStep('Reading the card…');
  await getWorker();
  onStep('Reading the name…');
  let best = null, texts = [];
  for (const inv of [false, true]) {
    const r = await ocr(band(canvas, 0, 0.17, inv));
    texts.push(r.text);
    const m = matchName(r.lines, index);
    if (m && (!best || m.score > best.score)) best = m;
    if (best && best.score >= 0.92) break;
  }
  onStep('Reading the card number…');
  let numInfo = null;
  for (const inv of [false, true]) {
    const r = await ocr(band(canvas, 0.86, 1, inv));
    texts.push(r.text);
    numInfo = parseNumber(r.text);
    if (numInfo) break;
  }
  if (!best || best.score < 0.8) {
    onStep('Looking over the whole card…');
    const r = await ocr(band(canvas, 0, 1, false));
    texts.push(r.text);
    const m = matchName(r.lines, index, true);
    if (m && (!best || m.score > best.score)) best = m;
    numInfo ||= parseNumber(r.text);
  }
  progress = null;
  return { dex: best?.dex || null, score: best?.score || 0, name: best?.line || '', ...(numInfo || {}), text: texts.join('\n') };
}

// ---------- matching text to a Pokémon ----------
// "Farfetch’d" → "farfetchd", "Nidoran♀" → "nidoranf", "Mr. Mime" → "mrmime"
export const nkey = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
// Words of a card or Pokémon name, for whole-word comparison: "Nidoran ♀" → " nidoran f ", "Mr. Mime" → " mr mime "
export const nwords = s => ' ' + String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/♀/g, ' f ').replace(/♂/g, ' m ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

export function buildIndex(dex) {
  const byKey = new Map();
  dex.forEach((p, i) => byKey.set(nkey(p.n), i + 1));
  return { keys: [...byKey.entries()], byKey };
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
const NOISE = new Set(['basic', 'stage', 'stage1', 'stage2', 'evolves', 'from', 'hp', 'pokemon', 'trainer', 'energy', 'item', 'supporter', 'weakness', 'resistance', 'retreat', 'ability', 'ex', 'gx', 'v', 'vmax', 'vstar', 'break', 'tera', 'illus']);

// lines: [[{ text, h, conf }]]. Taller words count for more, so the big name beats the small "Evolves from …" text.
export function matchName(lines, index, wholeCard) {
  const maxH = Math.max(1, ...lines.flat().map(w => w.h || 1));
  let best = null;
  for (const line of lines) {
    const ws = line.map(w => ({ ...w, k: nkey(w.text) }));
    // skip the word(s) right after "from" ("Evolves from Pikachu")
    const skip = new Set();
    ws.forEach((w, i) => { if (w.k === 'from' || w.k === 'evolvesfrom') { skip.add(i + 1); if (ws[i + 2] && ws[i + 2].h < ws[i + 1]?.h * 1.2) skip.add(i + 2); } });
    for (let i = 0; i < ws.length; i++) for (let n = 1; n <= 3 && i + n <= ws.length; n++) {
      const part = ws.slice(i, i + n);
      if ([...Array(n).keys()].some(j => skip.has(i + j))) continue;
      const k = part.map(w => w.k).join('');
      if (k.length < 3 || (n === 1 && NOISE.has(k))) continue;
      const h = Math.max(...part.map(w => w.h || 1)) / maxH;
      for (const [key, id] of index.keys) {
        if (Math.abs(key.length - k.length) > 2) continue;
        const d = key === k ? 0 : lev(k, key);
        const sim = 1 - d / Math.max(key.length, k.length);
        if (key.length <= 4 ? d > 0 : sim < 0.75) continue;
        const score = sim * (wholeCard ? 0.75 + 0.25 * h : 0.55 + 0.45 * h);
        if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && key.length > best.len)) best = { dex: id, score: sim >= 0.999 && h > 0.6 ? Math.max(score, 0.95) : score, len: key.length, line: line.map(w => w.text).join(' ') };
      }
    }
  }
  return best;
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
async function getJSON(url) {
  const r = await fetch(url);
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
export const tcgCard = id => getJSON(TCG + '/cards/' + encodeURIComponent(id));
export const setIdOf = c => c.set?.id || (c.localId && c.id.endsWith('-' + c.localId) ? c.id.slice(0, -c.localId.length - 1) : c.id.replace(/-[^-]*$/, ''));
export const img = (base, q = 'low') => base ? base + '/' + q + '.webp' : '';
