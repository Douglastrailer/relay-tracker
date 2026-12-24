// ============================================================
// RelayFleet — v2 feature 10b: reading bank and card statement files in the browser (nothing is sent until Import).
//  - OFX / QFX (what most US banks and card companies offer as the "Quicken" download): read as is, no matching needed.
//  - CSV: Relay finds the header row (or works without one), guesses the date, description and amount columns (or separate
//    money-out / money-in columns) and which sign means money out. The shop checks the guess once; the layout is then
//    remembered for that bank account (bank_accounts.layout).
// Every line becomes { posted_on: 'YYYY-MM-DD', description, amount (negative = money out), fitid, check_no }.
// Tested against the samples in docs/samples/finance/ (tests-app/t_finbank.js).
// ============================================================

// CSV with quotes, commas inside quotes and "" inside quotes
function fbCsvRows(text){
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for(let i = 0; i < s.length; i++){
    const c = s[i];
    if(q){ if(c === '"'){ if(s[i + 1] === '"'){ cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if(c === '"') q = true;
    else if(c === ',') { row.push(cell); cell = ''; }
    else if(c === '\n' || c === '\r'){ if(c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if(cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(x => x !== ''));
}
// "$1,234.56", "(12.00)", "-842.17", "1 250,00"? (US files only: comma = thousands)
function fbAmount(v){
  if(v == null) return null;
  let s = String(v).trim(); if(!s) return null;
  let neg = false;
  if(/^\(.*\)$/.test(s)){ neg = true; s = s.slice(1, -1); }
  s = s.replace(/[$\s]/g, '').replace(/,/g, '');
  if(/^[-+]?\d+(\.\d+)?-$/.test(s)){ neg = !neg; s = s.slice(0, -1); }   // "12.00-"
  if(!/^[-+]?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s); return Number.isFinite(n) ? (neg ? -n : n) : null;
}
// a date in the chosen order: mdy (US), ymd (ISO) or dmy; returns YYYY-MM-DD or null
function fbDate(v, order){
  const s = String(v || '').trim(); if(!s) return null;
  let y, m, d, x;
  if((x = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))){ y = +x[1]; m = +x[2]; d = +x[3]; }
  else if((x = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/))){ y = +x[3]; if(y < 100) y += 2000; if(order === 'dmy'){ d = +x[1]; m = +x[2]; } else { m = +x[1]; d = +x[2]; } }
  else if((x = s.match(/^(\d{4})(\d{2})(\d{2})/))){ y = +x[1]; m = +x[2]; d = +x[3]; }
  else return null;
  if(m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d)); if(dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ---------- OFX / QFX ----------
function fbIsOfx(text){ return /<OFX>/i.test(String(text || '')) || /OFXHEADER/i.test(String(text || '')); }
function fbOfx(text){
  const s = String(text || '');
  const tag = (blk, t) => { const m = blk.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
  const isCard = /<CREDITCARDMSGSRSV1>/i.test(s);
  const rows = [], bad = [];
  const blocks = s.split(/<STMTTRN>/i).slice(1).map(b => b.split(/<\/STMTTRN>/i)[0]);
  for(const b of blocks){
    const d = fbDate(tag(b, 'DTPOSTED').slice(0, 8), 'ymd'), amt = fbAmount(tag(b, 'TRNAMT'));
    const desc = [tag(b, 'NAME'), tag(b, 'MEMO')].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || tag(b, 'TRNTYPE');
    if(!d || amt == null || amt === 0){ bad.push(b.slice(0, 60)); continue; }
    rows.push({ posted_on: d, description: desc.slice(0, 300), amount: Math.round(amt * 100) / 100, fitid: tag(b, 'FITID') || null, check_no: tag(b, 'CHECKNUM') || null });
  }
  return { kind: 'ofx', card: isCard, rows, unreadable: bad.length, account: tag(s, 'ACCTID') };
}

// ---------- CSV ----------
const FB_HEAD = { date: /^(posting date|post date|posted date|date posted|transaction date|trans\.? date|date)$/i, desc: /^(description|payee|name|memo|transaction description|details)$/i,
  amount: /^(amount|transaction amount|amount \(usd\))$/i, debit: /^(debit|debits|withdrawal|withdrawals|money out|debit amount)$/i,
  credit: /^(credit|credits|deposit|deposits|money in|credit amount)$/i, check: /check|slip/i };
// the row holding the column names (bank files may have a summary block above it), or -1 when there is none
function fbHeaderRow(rows){
  for(let i = 0; i < Math.min(rows.length, 15); i++){
    const r = rows[i], hits = r.filter(c => FB_HEAD.date.test(c) || /^description$/i.test(c) || FB_HEAD.amount.test(c) || FB_HEAD.debit.test(c) || FB_HEAD.credit.test(c)).length;
    if(hits >= 2 && r.some(c => FB_HEAD.date.test(c))) return i;
  }
  return -1;
}
// a first guess at the layout, from the column names, or from the values when there are no names
function fbGuessLayout(rows){
  const h = fbHeaderRow(rows), names = h >= 0 ? rows[h] : null;
  const data = rows.slice(h + 1).filter(r => r.length > 1);
  const width = Math.max(...rows.map(r => r.length));
  const L = { header_row: h, date: -1, desc: -1, amount: -1, debit: -1, credit: -1, check: -1, sign: 'normal', date_order: 'mdy' };
  const pick = (re, prefer) => { if(!names) return -1; for(const p of prefer || []){ const i = names.findIndex(n => n.toLowerCase() === p); if(i >= 0) return i; } return names.findIndex(n => re.test(n)); };
  if(names){
    L.date = pick(FB_HEAD.date, ['posting date', 'post date', 'date', 'transaction date']);
    L.desc = pick(FB_HEAD.desc, ['description', 'payee', 'name', 'transaction description', 'memo']);
    L.amount = pick(FB_HEAD.amount); L.debit = pick(FB_HEAD.debit); L.credit = pick(FB_HEAD.credit);
    L.check = names.findIndex(n => FB_HEAD.check.test(n));
    if(L.amount >= 0){ L.debit = -1; L.credit = -1; }
  } else {
    // no names: the date column parses as dates, the amount column as numbers, the description is the longest text
    const score = (i, f) => data.filter(r => f(r[i])).length;
    for(let i = 0; i < width; i++) if(L.date < 0 && score(i, v => fbDate(v, 'mdy')) >= data.length * 0.8) L.date = i;
    for(let i = 0; i < width; i++) if(i !== L.date && L.amount < 0 && score(i, v => fbAmount(v) != null && /\d/.test(v)) >= data.length * 0.8) L.amount = i;
    let best = -1, len = -1;
    for(let i = 0; i < width; i++){ if(i === L.date || i === L.amount) continue; const avg = data.reduce((t, r) => t + String(r[i] || '').length, 0) / Math.max(1, data.length); if(avg > len){ len = avg; best = i; } }
    L.desc = best;
    const chk = [...Array(width).keys()].find(i => ![L.date, L.amount, L.desc].includes(i) && data.some(r => /^\d{3,8}$/.test(r[i] || '')) && data.every(r => !r[i] || /^\d{3,8}$/.test(r[i])));
    if(chk != null) L.check = chk;
  }
  // which way round: "YYYY-MM-DD" files, or a day above 12 in the first place, tell the order
  const ds = data.map(r => r[L.date]).filter(Boolean);
  if(ds.length && ds.every(v => /^\d{4}/.test(v))) L.date_order = 'ymd';
  else if(ds.some(v => { const m = v.match(/^(\d{1,2})[-/.](\d{1,2})/); return m && +m[1] > 12; })) L.date_order = 'dmy';
  // most lines on a statement are money going out; if most amounts are positive, positive means money out (Amex and some cards)
  if(L.amount >= 0){
    const vals = data.map(r => fbAmount(r[L.amount])).filter(v => v != null && v !== 0);
    if(vals.length >= 3 && vals.filter(v => v > 0).length > vals.length * 0.7) L.sign = 'flip';
  }
  L.names = names ? names.slice() : [...Array(width).keys()].map(i => 'Column ' + (i + 1));
  return L;
}
// the lines, with a layout (guessed or remembered)
function fbCsvLines(rows, L){
  const out = [], skipped = [];
  rows.slice(L.header_row + 1).forEach((r, i) => {
    const d = fbDate(r[L.date], L.date_order);
    let amt = null;
    if(L.amount >= 0){ amt = fbAmount(r[L.amount]); if(amt != null && L.sign === 'flip') amt = -amt; }
    else { const out2 = fbAmount(r[L.debit]), in2 = fbAmount(r[L.credit]); if(out2 != null || in2 != null) amt = (in2 != null ? Math.abs(in2) : 0) - (out2 != null ? Math.abs(out2) : 0); }
    const desc = String(r[L.desc] || '').replace(/\s+/g, ' ').trim();
    if(!d || amt == null || amt === 0 || !desc || /^beginning balance|^ending balance/i.test(desc)){ skipped.push(i); return; }
    const chk = L.check >= 0 ? String(r[L.check] || '').trim() : '';
    out.push({ posted_on: d, description: desc.slice(0, 300), amount: Math.round(amt * 100) / 100, fitid: null, check_no: /^\d{2,10}$/.test(chk) ? chk : null });
  });
  return { rows: out, skipped: skipped.length };
}
// one call for the screen: the file's text → { kind, rows, layout (CSV), unreadable }
function fbRead(text, remembered){
  if(fbIsOfx(text)) return fbOfx(text);
  const rows = fbCsvRows(text);
  if(!rows.length) return { kind: 'csv', rows: [], unreadable: 0, layout: null };
  const guess = fbGuessLayout(rows);
  // a remembered layout is used when the file still has the same columns
  const L = remembered && remembered.names && JSON.stringify(remembered.names) === JSON.stringify(guess.names) ? Object.assign({}, guess, remembered, { header_row: guess.header_row }) : guess;
  const r = fbCsvLines(rows, L);
  return { kind: 'csv', rows: r.rows, unreadable: r.skipped, layout: L, raw: rows, remembered: L !== guess };
}
if(typeof module !== 'undefined' && module.exports) module.exports = { fbCsvRows, fbAmount, fbDate, fbOfx, fbIsOfx, fbGuessLayout, fbCsvLines, fbRead };
