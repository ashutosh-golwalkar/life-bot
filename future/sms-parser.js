// NOT LOADED BY THE APP. Parked for the Android APK release (see ROADMAP.md, "SMS transaction drafts").
// Tested against common Indian bank, card and UPI SMS formats. To use it, move it to apps/spare/sms.js.
// Finds spending transactions in bank, card and UPI SMS text. Runs entirely on the phone.
// parseMessages(text) -> [{ ok:true, amt, date, merchant, account, bank, hash, raw } | { ok:false, reason, raw }]

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const BANKS = ['HDFC', 'ICICI', 'SBI', 'Axis', 'Kotak', 'IDFC', 'Yes Bank', 'PNB', 'Bank of Baroda', 'BOB', 'Canara', 'Union Bank', 'AU Bank', 'IndusInd', 'Federal', 'RBL', 'Paytm', 'Amex', 'OneCard', 'Citi', 'HSBC', 'Standard Chartered', 'IDBI', 'Indian Bank', 'Bank of India', 'Jupiter', 'Fi', 'Slice'];

const SKIP = [
  [/\b(otp|one[- ]time password|verification code|security code)\b/i, 'otp'],
  [/\b(will be (?:debited|deducted|charged)|is due|due (?:on|by|date)|min(?:imum)?\.? (?:amt|amount) due|payment reminder|bill (?:is )?generated|statement (?:is )?(?:ready|generated)|has requested|collect request|requested (?:money|payment)|to approve|is scheduled|will be auto|mandate (?:is |has been )?(?:registered|created|set up)|pre-?approved|offer|apply now|eligible for)\b/i, 'reminder'],
];
const DEBIT = /\b(debited|debit(?:ed)? (?:for|by|with)|spent|paid|sent|withdrawn|withdrawal|purchase[ds]?|txn of|transaction of|used (?:at|for|on)|deducted|transferred|payment of|dr\.?)(?=\W|$)/i;
const CREDIT = /\b(credited to (?:your|a\/c|acct|account)|(?:a\/c|acct|account) .{0,25}credited|received|deposited|refund(?:ed)?|cashback|reversed|reversal|cr\.?)(?=\W|$)/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rs\.?|inr)(?=\W|$)|debited (?:by|for)\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;

const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(36) + s.length.toString(36); };
const pad = n => String(n).padStart(2, '0');

function amountOf(t) {
  for (const m of t.matchAll(AMOUNT)) {
    const before = t.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    if (/(bal|balance|avl|available|limit|outstanding|o\/s)\W*(?:is|:)?\W*$/.test(before) || /(bal|balance|avl|available|limit)\b[^.;]{0,12}$/.test(before)) continue;
    const v = parseFloat((m[1] || m[2] || m[3]).replace(/,/g, ''));
    if (v > 0) return v;
  }
  return 0;
}

function dateOf(t, now) {
  let y, mo, d, m;
  if ((m = t.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else if ((m = t.match(/\b(\d{1,2})[- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-, ]{0,2}(\d{4}|\d{2})?\b/i))) [d, mo, y] = [+m[1], MON[m[2].toLowerCase()], m[3] ? +m[3] : now.getFullYear()];
  else return null;
  if (y < 100) y += 2000;
  const dt = new Date(y, mo - 1, d);
  if (dt.getMonth() !== mo - 1 || dt > new Date(now.getTime() + 864e5) || dt < new Date(now.getFullYear() - 2, 0, 1)) return null;
  return y + '-' + pad(mo) + '-' + pad(d);
}

function clean(s) {
  if (!s) return '';
  s = s.replace(/\s+/g, ' ').replace(/[.,;:\-\s]+$/, '').trim();
  if (/@/.test(s)) s = s.split('@')[0].replace(/[._-]?\d{3,}$/, '').replace(/[._]/g, ' ').replace(/\b(upi|payu|pay|razorpay|paytm|ybl|okaxis|oksbi|okhdfcbank|okicici)\b/gi, '').trim().replace(/\b\w/g, c => c.toUpperCase());
  s = s.replace(/^(vpa|upi|m\/s|ms)\s+/i, '');
  if (!s || /^(a\/?c|acct|account|your|xx|\*|card|self|beneficiary)\b/i.test(s) || /^\d+$/.test(s)) return '';
  if ((s === s.toUpperCase() && s.length > 3) || s === s.toLowerCase()) s = s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return s.slice(0, 40);
}

const STOP = '(?=\\s+(?:on|via|ref|refno|upi|using|from|for|at|avl|avbl|bal|txn|dated|date|is|has|\\(|-)\\b|[.,;(]|$)';
const MERCHANT = [
  new RegExp('\\btrf to\\s+(.+?)' + STOP, 'i'),
  /;\s*([^;]+?)\s+credited\b/i,
  new RegExp('\\b(?:paid|sent|transferred|payment)\\s+(?:rs\\.?\\s*[\\d,.]+\\s+)?to\\s+(?:vpa\\s+)?(.+?)' + STOP, 'i'),
  new RegExp('\\bto\\s+(?:vpa\\s+)?(.+?)' + STOP, 'i'),
  new RegExp('\\btowards\\s+(.+?)' + STOP, 'i'),
  new RegExp('\\b(?:at|@)\\s+(.+?)' + STOP, 'i'),
  /\binfo[:\s-]+(?:upi\/)?(?:p2[am]\/)?(?:\d+\/)?([^.\/]+)/i,
  /\bupi\/(?:p2[am]\/)?\d+\/([^/.]+)/i,
];
function merchantOf(t) {
  for (const re of MERCHANT) { const m = t.match(re); const v = clean(m?.[1]); if (v) return v; }
  return '';
}

function accountOf(t) {
  let m = t.match(/\bcard\s*(?:no\.?\s*)?(?:ending\s*(?:with\s*)?)?[x*]*\s*(\d{4})\b/i);
  if (m) return 'Card ••' + m[1];
  m = t.match(/\b(?:a\/?c|acct|account)\s*(?:no\.?\s*)?[x*.]*\s*(\d{3,6})\b/i) || t.match(/\bending\s*(?:with\s*)?(\d{4})\b/i);
  return m ? 'A/c ••' + m[1].slice(-4) : '';
}
const bankOf = t => BANKS.find(b => new RegExp('\\b' + b.replace(' ', '\\s*') + '\\b', 'i').test(t)) || '';

export function parseOne(raw, now = new Date()) {
  const t = raw.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  for (const [re, reason] of SKIP) if (re.test(t)) return { ok: false, reason, raw };
  const amt = amountOf(t);
  const di = t.search(DEBIT), ci = t.search(CREDIT);
  if (di < 0 && ci < 0) return { ok: false, reason: 'not-txn', raw };
  if (di < 0 || (ci >= 0 && ci < di)) return { ok: false, reason: 'credit', raw };
  if (!amt) return { ok: false, reason: 'no-amount', raw };
  return { ok: true, amt, date: dateOf(t, now), merchant: merchantOf(t), account: accountOf(t), bank: bankOf(t), hash: hash(t.toLowerCase()), raw: t };
}

// Split pasted text into messages: blank lines separate messages; a block whose lines each look
// like a transaction is split line by line.
export function splitMessages(text) {
  const out = [];
  for (const block of String(text || '').split(/\n\s*\n/)) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    const txnish = l => /(?:rs\.?|inr|₹)\s*[\d,]/i.test(l) && (DEBIT.test(l) || CREDIT.test(l));
    if (lines.length > 1 && lines.filter(txnish).length > 1) out.push(...lines);
    else if (lines.length) out.push(lines.join(' '));
  }
  return out;
}
export const parseMessages = (text, now) => splitMessages(text).map(m => parseOne(m, now)).filter(Boolean);

// Category guess from merchant/SMS text -> one of Spare's default category names.
const GUESS = [
  ['Food & dining', /swiggy|zomato|restaurant|cafe|caf[eé]|coffee|starbucks|domino|pizza|mcdonald|kfc|burger|eatsure|biryani|dine|bakery|chaayos|haldiram/i],
  ['Groceries', /bigbasket|big basket|blinkit|zepto|instamart|dmart|d-mart|grocer|supermarket|more retail|reliance fresh|jiomart|nature'?s basket|kirana|milk|dairy|fresh/i],
  ['Transport', /uber|ola\b|olacabs|rapido|petrol|fuel|hpcl|bpcl|indian oil|iocl|shell|metro|irctc|fastag|parking|redbus|toll|namma yatri/i],
  ['Shopping', /amazon|flipkart|myntra|ajio|meesho|nykaa|tata ?cliq|decathlon|ikea|croma|reliance digital|lifestyle|westside|zara|h&m|uniqlo|shoppers stop/i],
  ['Bills & utilities', /electric|bescom|msedcl|tata power|adani|torrent power|airtel|jio|vodafone|\bvi\b|bsnl|act fibernet|broadband|recharge|dth|tata ?play|gas|indane|bharat gas|water bill|municipal|bbmp|bill ?pay/i],
  ['Health', /pharma|pharmacy|apollo|medplus|1mg|netmeds|pharmeasy|hospital|clinic|diagnostic|lab|practo|cult\.?fit|gym|healthkart/i],
  ['Entertainment', /netflix|prime video|hotstar|spotify|youtube|bookmyshow|pvr|inox|cinepolis|sonyliv|zee5|steam|playstation|gaana/i],
  ['Travel', /makemytrip|goibibo|cleartrip|yatra|ixigo|indigo|air india|vistara|akasa|spicejet|oyo|airbnb|hotel|booking\.com|agoda/i],
  ['Personal care', /salon|spa|urban company|urbanclap|barber|parlour|lakme|naturals/i],
];
export const guessCategory = text => (GUESS.find(([, re]) => re.test(text)) || [])[0] || '';
