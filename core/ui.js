// Shared helpers every app can import.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

// Dates: always local, never UTC.
export const pad = n => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
export const curYM = () => today().slice(0, 7);
export const ymAdd = (ym, n) => { let [y, m] = ym.split('-').map(Number); m += n - 1; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12 + 1; return y + '-' + pad(m); };
export const ymDate = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1); };
export const ymLabel = (ym, short) => ymDate(ym).toLocaleDateString('en-IN', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
export const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const dayLabel = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T00:00').toLocaleDateString('en-IN', opts);

// Money (INR).
const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const money = n => INR.format(Math.round(n || 0)).replace('-₹', '−₹');
export const kmoney = n => { const a = Math.abs(n), s = n < 0 ? '−' : ''; return a >= 1e5 ? s + '₹' + (a / 1e5).toFixed(a >= 1e6 ? 0 : 1) + 'L' : a >= 1e3 ? s + '₹' + Math.round(a / 1e3) + 'k' : s + '₹' + Math.round(a); };
export const num = v => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); return isFinite(n) ? n : 0; };
export const initials = n => esc(String(n).split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase());

// Toast with optional undo.
let tTimer, undoFn = null;
export function toast(msg, undo) {
  $('#tMsg').textContent = msg; undoFn = undo || null;
  $('#tUndo').hidden = !undo; $('#toast').hidden = false;
  clearTimeout(tTimer); tTimer = setTimeout(() => { $('#toast').hidden = true; undoFn = null; }, 4500);
}
$('#tUndo').onclick = () => { const f = undoFn; $('#toast').hidden = true; undoFn = null; if (f) f(); };

// Bottom sheet dialogs.
export const sheet = {
  open(html, bind) {
    const p = $('#panel'); p.innerHTML = html; $('#sheet').hidden = false;
    if (bind) bind(p);
    setTimeout(() => p.querySelector('input:not([type=file]),select,button')?.focus(), 50);
  },
  close() { $('#sheet').hidden = true; $('#panel').innerHTML = ''; },
  get isOpen() { return !$('#sheet').hidden; },
  confirm(title, body, label, fn) {
    sheet.open(`<h3>${esc(title)}</h3><p class="sub">${esc(body)}</p><div class="acts"><button class="btn ghost" data-close>Cancel</button><button class="btn danger" id="okB">${esc(label)}</button></div>`,
      p => { p.querySelector('#okB').onclick = () => { sheet.close(); fn(); }; });
  },
};
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) sheet.close(); });
