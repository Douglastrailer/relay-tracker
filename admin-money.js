// ============================================================
// RelayFleet — Admin → Finance and the top of Admin → Overview (v2.72, Douglas, 28 Dec 2026: "i want finance or accounting page
// on my admin page so i can add my expenses and it will calculate me the net profit"). Database: migration 0123 (admin_money,
// admin_money_save, admin_money_delete). Subscriptions marked paid count as money in by themselves. Only the Relay admin.
// No pop-ups: adding, changing and deleting happen in the page.
// ============================================================
const AMN = { tab: 'overview', year: null, month: null, years: {}, first: null, today: null, unpaid: 0, edit: null, del: false, busy: false, error: null };
const AMN_TABS = [['overview', 'Overview'], ['expense', 'Expenses'], ['income', 'Income'], ['months', 'Profit by month']];
const AMN_TYPES = { expense: ['Hosting', 'AI and phone', 'Email', 'Software', 'Ads', 'Pay', 'Office', 'Travel', 'Taxes and fees', 'Other'], income: ['Subscriptions', 'Setup and training', 'Other'] };
const AMN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const amnCents = n => Math.round(Number(n || 0) * 100);
const amnMoney = (n, exact) => { const v = Number(n || 0), d = exact || amnCents(v) % 100 ? 2 : 0; return (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
const amnDay = iso => { const [, m, d] = String(iso).split('-').map(Number); return AMN_MONTHS[m - 1].slice(0, 3) + ' ' + d; };
const amnToday = () => AMN.today || astIso(new Date());
const amnMissing = e => /admin_money|schema cache|does not exist/i.test((e && e.message) || '');

async function amnLoad(year){
  const { data, error } = await sb.rpc('admin_money', { p_year: year });
  if(error || !data) throw new Error(amnMissing(error) || !data ? 'Finance opens after the database update 0123.' : error.message);
  AMN.years[year] = data.lines || []; AMN.first = Number(data.first_year) || year; AMN.today = data.today; AMN.unpaid = Number(data.unpaid || 0);
  return data;
}
// one month ('2026-12') or a whole year ('2026'): money in, costs, net. In cents while adding, so nothing drifts.
function amnSum(period){
  let i = 0, c = 0;
  (AMN.years[Number(period.slice(0, 4))] || []).forEach(l => { if(String(l.on_date).startsWith(period)){ if(l.kind === 'income') i += amnCents(l.amount); else c += amnCents(l.amount); } });
  return { in: i / 100, out: c / 100, net: (i - c) / 100 };
}
function amnMonthsBack(n){
  const [y, m] = amnToday().split('-').map(Number), out = [];
  for(let k = n - 1; k >= 0; k--){ const d = new Date(y, m - 1 - k, 1); out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); }
  return out;
}
const amnMonthName = p => AMN_MONTHS[Number(p.slice(5, 7)) - 1];

// ---------- Admin → Finance ----------
async function renderAdminFinance(){
  const box = document.getElementById('adminFinanceBox'); if(!box) return;
  if(!box.firstElementChild) box.innerHTML = '<p class="rm-soft">Loading…</p>';
  const now = AMN.today ? Number(AMN.today.slice(0, 4)) : new Date().getFullYear(), sel = AMN.year || now;
  try {
    await Promise.all([...new Set([now, now - 1, sel])].map(amnLoad)); AMN.error = null;
  } catch(e){ AMN.error = e.message; }
  if(AMN.error){ box.innerHTML = `<h1 class="rm-h1">Finance</h1><p class="form-error">${esc(AMN.error)}</p>`; return; }
  if(!AMN.year) AMN.year = now;
  if(box.querySelector('.rm-fin')) amnDraw(true); else amnShell();
}
function amnShell(){
  const box = document.getElementById('adminFinanceBox');
  box.innerHTML = `<div class="rm-fin"><header class="rm-head"><h1 class="rm-h1">Finance</h1>
      <div class="rm-tabs" role="tablist" aria-label="Finance">${AMN_TABS.map(([k, l]) => `<button type="button" role="tab" data-amtab="${k}">${l}</button>`).join('')}</div></header>
    <div id="amnTop"></div><div id="amnForm"></div><div id="amnList"></div></div>`;
  box.querySelectorAll('[data-amtab]').forEach(b => b.onclick = () => { AMN.tab = b.dataset.amtab; AMN.edit = null; AMN.del = false; amnDraw(); });
  amnDraw();
}
// auto = a refresh by itself: what is being typed (the form, an open line) is never touched
function amnDraw(auto){
  const top = document.getElementById('amnTop'), form = document.getElementById('amnForm'), list = document.getElementById('amnList'); if(!top) return;
  document.querySelectorAll('#adminFinanceBox [data-amtab]').forEach(b => { const on = b.dataset.amtab === AMN.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  top.innerHTML = AMN.tab === 'overview' ? amnOverviewHtml() : amnYearHtml();
  top.querySelectorAll('[data-ammonth]').forEach(b => b.onclick = () => { AMN.month = b.dataset.ammonth; AMN.edit = null; amnDraw(); });
  const y = top.querySelector('#amnYear'); if(y) y.onchange = async () => { AMN.year = Number(y.value); AMN.edit = null; await renderAdminFinance(); };
  const dl = top.querySelector('#amnCsv'); if(dl) dl.onclick = amnCsv;
  if(!auto || !form.firstElementChild){
    form.innerHTML = AMN.tab === 'months' ? '' : amnFormHtml(AMN.tab === 'income' ? 'income' : 'expense');
    if(form.firstElementChild) amnWireForm(form.querySelector('form'), null);
  }
  if(auto && AMN.edit) return;
  list.innerHTML = AMN.tab === 'months' ? amnMonthsHtml() : amnListHtml();
  amnWireList(list);
}

function amnOverviewHtml(){
  const cur = amnToday().slice(0, 7);
  let months = amnMonthsBack(6); const has = p => { const s = amnSum(p); return s.in || s.out; };
  while(months.length > 3 && !has(months[0])) months.shift();   // no empty months in front of the first money
  if(!AMN.month || !months.includes(AMN.month)) AMN.month = cur;
  const s = amnSum(AMN.month), y = amnSum(AMN.month.slice(0, 4)), max = Math.max(1, ...months.map(p => Math.max(amnSum(p).in, amnSum(p).out)));
  const costs = !Object.values(AMN.years).some(l => l.some(x => x.kind === 'expense'));
  return `<div class="rm-top"><div><p class="rm-soft">Net profit, ${amnMonthName(AMN.month)}</p>
      <p class="rm-big${s.net < 0 ? ' neg' : ''}">${amnMoney(s.net)}</p>
      <p class="rm-say">${amnMoney(s.in)} came in and ${amnMoney(s.out)} went out. ${AMN.month.slice(0, 4) === cur.slice(0, 4) ? 'This year' : AMN.month.slice(0, 4)}: ${amnMoney(y.net)}.${AMN.unpaid ? ` Shops still owe Relay ${amnMoney(AMN.unpaid)}.` : ''}${costs ? ' Add what Relay pays below, and the profit works itself out.' : ''}</p></div>
    <div><div class="rm-bars">${months.map(p => { const m = amnSum(p); return `<button type="button" data-ammonth="${p}" class="${p === AMN.month ? 'on' : ''}" aria-pressed="${p === AMN.month}" aria-label="${amnMonthName(p)}: ${amnMoney(m.in)} in, ${amnMoney(m.out)} costs, ${amnMoney(m.net)} net" title="${amnMoney(m.in)} in, ${amnMoney(m.out)} costs">
        <span class="rm-pair"><i style="height:${(m.in / max * 100).toFixed(1)}%"></i><i class="c" style="height:${(m.out / max * 100).toFixed(1)}%"></i></span>
        <span class="rm-m"><b>${amnMonthName(p).slice(0, 3)}</b> <em>${amnMoney(m.net)}</em></span></button>`; }).join('')}</div>
      <p class="rm-key"><i></i> Money in <i class="c"></i> Costs</p></div></div>`;
}
function amnYearHtml(){
  const now = Number(amnToday().slice(0, 4)), s = amnSum(String(AMN.year)), years = [];
  for(let y = now; y >= Math.min(AMN.first || now, AMN.year); y--) years.push(y);
  const t = AMN.tab, big = t === 'expense' ? s.out : t === 'income' ? s.in : s.net;
  return `<div class="rm-yr"><div><p class="rm-soft">${t === 'expense' ? 'Costs' : t === 'income' ? 'Money in' : 'Net profit'}, ${AMN.year}</p><p class="rm-mid${big < 0 ? ' neg' : ''}">${amnMoney(big)}</p></div>
    <div class="rm-yr-r">${years.length > 1 ? `<label class="rm-sel"><span class="sr-only">Year</span><select id="amnYear">${years.map(y => `<option ${y === AMN.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
      <button type="button" class="rm-btn soft" id="amnCsv">Download for the accountant</button></div></div>`;
}

// ---------- the form: a new line, or one that is being changed ----------
function amnFormHtml(kind, x){
  const v = x || {}, types = AMN_TYPES[kind].slice(); if(v.category && !types.includes(v.category)) types.push(v.category);
  const names = [...new Set(Object.values(AMN.years).flat().filter(l => l.kind === kind && l.source === 'typed').map(l => l.party))].sort(), id = x ? 'amnNamesE' : 'amnNames';
  const type = v.category || types[0], every = v.every || '';
  return `<form class="rm-form${x ? ' edit' : ''}" novalidate data-kind="${kind}">
    <label class="f-amt"><span>Amount</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${x ? Number(v.amount).toFixed(2) : ''}"></label>
    <label class="f-who"><span>${kind === 'income' ? 'From' : 'Paid to'}</span><input name="party" maxlength="120" autocomplete="off" list="${id}" value="${esc(v.party || '')}"><datalist id="${id}">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label><span>Type</span><select name="category">${types.map(t => `<option ${t === type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label><span>Date</span><input name="on_date" type="date" value="${esc(v.on_date || amnToday())}"></label>
    <label><span>Repeats</span><select name="every">${[['', 'No'], ['month', 'Every month'], ['year', 'Every year']].map(([k, l]) => `<option value="${k}" ${k === every ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f-file"><span>Receipt</span><span class="rm-file"><input name="file" type="file" accept="image/*,application/pdf"><b>${v.receipt_path ? 'Change file' : 'Add photo'}</b></span></label>
    <label class="f-note"><span>Note</span><input name="note" maxlength="500" autocomplete="off" placeholder="Optional" value="${esc(v.note || '')}"></label>
    <span class="rm-acts">${x ? `<button type="button" class="rm-btn soft" data-amdel>Delete</button><button type="button" class="rm-btn soft" data-amcancel>Cancel</button>` : ''}<button type="submit" class="rm-btn">${x ? 'Save' : kind === 'income' ? 'Add income' : 'Add expense'}</button></span>
    <p class="form-error" role="alert"></p></form>`;
}
function amnWireForm(f, line){
  const err = f.querySelector('.form-error'), file = f.elements.file, kind = f.dataset.kind;
  file.onchange = () => { f.querySelector('.rm-file b').textContent = file.files[0] ? file.files[0].name : 'Add photo'; };
  // a name used before brings its type along
  if(!line) f.elements.party.onchange = () => { const n = f.elements.party.value.trim().toLowerCase(), p = Object.values(AMN.years).flat().find(l => l.kind === kind && l.source === 'typed' && l.party.toLowerCase() === n);
    if(p && [...f.elements.category.options].some(o => o.value === p.category)) f.elements.category.value = p.category; };
  f.onsubmit = async e => {
    e.preventDefault(); if(AMN.busy) return; err.textContent = '';
    const amount = Number(String(f.elements.amount.value).replace(/[$,\s]/g, '')), party = f.elements.party.value.trim(), date = f.elements.on_date.value;
    const stop = (el, m) => { err.textContent = m; f.elements[el].focus(); };
    if(!(amount > 0)) return stop('amount', 'Type an amount above zero.');
    if(!party) return stop('party', kind === 'income' ? 'Type who paid.' : 'Type who it was paid to.');
    if(!date) return stop('on_date', 'Choose the date.');
    const up = file.files[0];
    if(up && up.size > 10485760) return stop('file', 'This file is over 10 MB. Choose a smaller one.');
    const p = { kind, amount, party, on_date: date, category: f.elements.category.value, every: f.elements.every.value, note: f.elements.note.value.trim() };
    const btn = f.querySelector('[type=submit]'); AMN.busy = true; btn.disabled = true;
    try {
      if(up){
        p.receipt_path = `${date.slice(0, 4)}/${Date.now()}-${String(up.name || 'receipt').replace(/[^\w.\-]+/g, '_').slice(-80)}`;
        const r = await sb.storage.from('relay-receipts').upload(p.receipt_path, up, { contentType: up.type });
        if(r && r.error) throw new Error('The receipt could not be uploaded. Try again, or add it without the receipt.');
      }
      const { error } = await sb.rpc('admin_money_save', { p_id: line ? line.id : null, p });
      if(error) throw new Error(error.message);
      AMN.edit = null; AMN.del = false;
      if(!line){ AMN.month = date.slice(0, 7) <= amnToday().slice(0, 7) ? date.slice(0, 7) : AMN.month; if(AMN.tab !== 'overview') AMN.year = Number(date.slice(0, 4)); document.getElementById('amnForm').innerHTML = ''; }
      if(typeof recordsToast === 'function') recordsToast(line ? 'Saved' : p.every && date < amnToday() ? 'Added. It repeats by itself, and what was due since then is in the list.' : p.every ? 'Added. It repeats by itself.' : 'Added');
      await renderAdminFinance();
    } catch(x){ err.textContent = x.message || 'Could not save. Try again.'; }
    AMN.busy = false; btn.disabled = false;
  };
  const c = f.querySelector('[data-amcancel]'); if(c) c.onclick = () => { AMN.edit = null; amnDraw(true); };
  // deleting asks in the same place, no window
  const d = f.querySelector('[data-amdel]');
  if(d) d.onclick = () => {
    const a = f.querySelector('.rm-acts'), rep = !!line.every;
    a.innerHTML = `<button type="button" class="rm-btn soft" data-no>Keep it</button><button type="button" class="rm-btn danger" data-yes="0">${rep ? 'Delete only this one' : 'Yes, delete'}</button>${rep ? '<button type="button" class="rm-btn danger" data-yes="1">Delete and stop repeating</button>' : ''}`;
    a.querySelector('[data-no]').onclick = () => amnDraw();
    a.querySelectorAll('[data-yes]').forEach(b => b.onclick = async () => {
      a.querySelectorAll('button').forEach(z => { z.disabled = true; });
      const { data, error } = await sb.rpc('admin_money_delete', { p_id: line.id, p_stop: b.dataset.yes === '1' });
      if(error){ err.textContent = error.message; a.querySelectorAll('button').forEach(z => { z.disabled = false; }); return; }
      if(data) sb.storage.from('relay-receipts').remove([data]);
      AMN.edit = null; if(typeof recordsToast === 'function') recordsToast('Deleted'); await renderAdminFinance();
    });
  };
}

// ---------- the list ----------
function amnLines(){
  if(AMN.tab === 'overview') return (AMN.years[Number(AMN.month.slice(0, 4))] || []).filter(l => String(l.on_date).startsWith(AMN.month));
  return (AMN.years[AMN.year] || []).filter(l => l.kind === AMN.tab);
}
function amnRow(l){
  const auto = l.source === 'subscription', key = l.source + l.id, inc = l.kind === 'income';
  if(AMN.edit === key) return `<li class="rm-open" data-amedit="${key}">${amnFormHtml(l.kind, l)}</li>`;
  return `<li><${auto ? 'div' : `button type="button" data-amrow="${key}"`} class="rm-row"><span class="d">${amnDay(l.on_date)}</span><span class="w"><b>${esc(l.party)}</b>${l.note ? `<em>${auto ? 'Paid invoice ' : ''}${esc(l.note)}</em>` : ''}</span>
    <span class="t">${esc(l.category)}</span><span class="r">${l.every ? (l.every === 'year' ? 'Every year' : 'Every month') : ''}</span><b class="a${inc ? ' in' : ''}">${inc && AMN.tab === 'overview' ? '+ ' : ''}${amnMoney(l.amount, true)}</b></${auto ? 'div' : 'button'}>
    ${l.receipt_path ? `<button type="button" class="rm-rec" data-amrec="${esc(l.receipt_path)}">Receipt</button>` : ''}</li>`;
}
function amnListHtml(){
  const rows = amnLines();
  if(!rows.length) return `<p class="rm-empty">${AMN.tab === 'income' ? `No money came in during ${AMN.year}. A subscription invoice you mark paid shows here by itself.` : AMN.tab === 'expense' ? `No expenses in ${AMN.year} yet.` : `Nothing in ${amnMonthName(AMN.month)} yet.`}</p>`;
  return `<ul class="rm-list">${rows.map(amnRow).join('')}</ul>`;
}
function amnMonthsHtml(){
  const y = String(AMN.year), cur = amnToday().slice(0, 7), all = amnSum(y), costs = {}, list = [];
  for(let m = 12; m >= 1; m--){ const p = y + '-' + String(m).padStart(2, '0'), s = amnSum(p); if(p > cur && !s.in && !s.out) continue; list.push([p, s]); }
  while(list.length > 1 && !list[list.length - 1][1].in && !list[list.length - 1][1].out) list.pop();
  (AMN.years[AMN.year] || []).forEach(l => { if(l.kind === 'expense') costs[l.category] = (costs[l.category] || 0) + amnCents(l.amount); });
  const by = Object.entries(costs).sort((a, b) => b[1] - a[1]);
  return `<div class="rm-two"><table class="rm-tbl"><thead><tr><th>Month</th><th>Money in</th><th>Costs</th><th>Net profit</th></tr></thead><tbody>
      ${list.map(([p, s]) => `<tr><td>${amnMonthName(p)}</td><td>${amnMoney(s.in, true)}</td><td>${amnMoney(s.out, true)}</td><td class="${s.net < 0 ? 'neg' : ''}"><b>${amnMoney(s.net, true)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>${y}</td><td>${amnMoney(all.in, true)}</td><td>${amnMoney(all.out, true)}</td><td class="${all.net < 0 ? 'neg' : ''}">${amnMoney(all.net, true)}</td></tr></tfoot></table>
    <div class="rm-by"><h2>Where the money went</h2>${by.length ? by.map(([k, c]) => `<div><span>${esc(k)}</span><b>${amnMoney(c / 100, true)}</b><i style="width:${(c / by[0][1] * 100).toFixed(1)}%"></i></div>`).join('') : '<p class="rm-soft">No expenses yet.</p>'}</div></div>`;
}
function amnWireList(list){
  list.querySelectorAll('[data-amrow]').forEach(b => b.onclick = () => { AMN.edit = b.dataset.amrow; amnDraw2(list); });
  list.querySelectorAll('[data-amrec]').forEach(b => b.onclick = async () => {
    const w = window.open('', '_blank'); if(w) w.opener = null;   // opened at the click, or Safari blocks it
    const { data, error } = await sb.storage.from('relay-receipts').createSignedUrls([b.dataset.amrec], 300), u = !error && data && data[0] && data[0].signedUrl;
    if(!u){ if(w) w.close(); if(typeof recordsToast === 'function') recordsToast('The receipt could not be opened. Try again.'); return; }
    if(w) w.location = u;
  });
  const li = list.querySelector('[data-amedit]');
  if(li) amnWireForm(li.querySelector('form'), amnLines().find(l => l.source + l.id === li.dataset.amedit));
}
function amnDraw2(list){ list.innerHTML = amnListHtml(); amnWireList(list); const a = list.querySelector('[data-amedit] [name=amount]'); if(a) a.focus(); }
function amnCsv(){
  const rows = [['Date', 'Kind', 'Who', 'Type', 'Amount', 'Repeats', 'Note', 'Receipt']];
  (AMN.years[AMN.year] || []).slice().reverse().forEach(l => rows.push([l.on_date, l.kind === 'income' ? 'Money in' : 'Cost', l.party, l.category, (l.kind === 'income' ? 1 : -1) * Number(l.amount), l.every ? 'Every ' + l.every : '', l.note || '', l.receipt_path ? 'yes' : '']));
  const s = amnSum(String(AMN.year)); rows.push([], ['', '', '', 'Money in', s.in], ['', '', '', 'Costs', -s.out], ['', '', '', 'Net profit', s.net]);
  if(typeof downloadCsv === 'function') downloadCsv(`relay-finance-${AMN.year}.csv`, rows);
}

// ---------- the top of Admin → Overview: who needs an invoice, and this month's money ----------
const amnWord = n => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][n] || String(n);
const amnLong = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return AMN_MONTHS[m - 1] + ' ' + d + (y !== new Date().getFullYear() && Math.abs(new Date(y, m - 1, d) - Date.now()) > 15e9 ? ', ' + y : ''); };
function amnDueRows(rows){
  const people = r => `${Number(r.people || 0)} ${Number(r.people) === 1 ? 'person' : 'people'}`;
  return rows.map(r => {
    const priced = Number(r.monthly_price) > 0, trial = r.billing_status === 'trial', owed = Number(r.owed || 0);
    if(!['past_due', 'due_soon', 'no_date', 'trial'].includes(r.state)) return owed ? { r, rank: 1, amount: owed, text: 'Invoice sent, not paid yet', act: 'Open invoice', go: 'panel' } : null;
    const text = trial ? (r.state === 'past_due' ? 'Free trial is over' : r.trial_ends_at ? 'Free trial until ' + amnLong(r.trial_ends_at) : 'Free trial') + ', ' + people(r)
      : r.paid_through ? 'Paid until ' + amnLong(r.paid_through) : 'No paid date yet';
    const late = r.state === 'past_due';
    if(owed) return { r, rank: late ? 0 : 1, late, amount: owed, text: text + ', invoice not paid yet', act: 'Open invoice', go: 'panel', main: late };
    if(!priced) return { r, rank: late ? 0 : 4, late, amount: null, text, act: 'Set a price', go: 'panel' };
    if(r.state === 'trial') return { r, rank: 3, amount: r.monthly_price, text, act: 'Open billing', go: 'panel' };
    return { r, rank: late ? 0 : r.state === 'due_soon' ? 1 : 2, late, amount: r.monthly_price, text, act: late ? 'Send invoice' : 'Prepare invoice', go: 'invoice', main: late };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank || String(a.r.paid_through || '9').localeCompare(String(b.r.paid_through || '9')) || a.r.name.localeCompare(b.r.name));
}
function amnHeadline(due, pending){
  const late = due.filter(d => d.late && d.r.billing_status !== 'trial').length, over = due.filter(d => d.late && d.r.billing_status === 'trial').length, soon = due.filter(d => d.r.state === 'due_soon').length;
  if(late) return late === 1 ? 'One shop is past its paid date.' : `${amnWord(late)} shops are past their paid date.`;
  if(pending) return pending === 1 ? 'One shop asked to join Relay.' : `${amnWord(pending)} shops asked to join Relay.`;
  if(over) return over === 1 ? 'One free trial is over.' : `${amnWord(over)} free trials are over.`;
  if(soon) return soon === 1 ? 'One shop pays this week.' : `${amnWord(soon)} shops pay this week.`;
  return 'Every shop is paid up.';
}
async function renderAdminHome(asked, more){   // asked = shops that asked to join; more = { failed lines, quiet shops }
  const box = document.getElementById('adminHome'); if(!box) return;
  const year = new Date().getFullYear(), list = Array.isArray(asked) ? asked : [], pending = Array.isArray(asked) ? asked.length : Number(asked || 0), { failed = [], quiet = [] } = more || {};
  const [shops, money] = await Promise.all([sb.rpc('admin_shop_table'), amnLoad(year).then(() => null, e => e.message)]);
  const rows = (!shops.error && Array.isArray(shops.data) && shops.data) || [];
  if(rows.length){ astState.rows = rows; if(typeof subState !== 'undefined') subState.rows = rows; }   // the invoice form and the billing panel read the shop from here
  const due = amnDueRows(rows), pays = rows.filter(r => AST_PAYING.includes(r.state) && r.billing_status !== 'trial' && Number(r.monthly_price) > 0);
  const comp = new Set(rows.filter(r => r.billing_status === 'comp').map(r => r.org_id)), bad = failed.filter(f => !comp.has(f.org_id));
  const also = [ ...list.map(p => [p.name, 'Asked to join Relay', 'Review', 'admin-requests', true]),
    ...bad.map(f => [f.name, 'The AI phone line could not be set up', 'Open phone lines', 'admin-lines']),
    ...(quiet.length ? [[quiet.length === 1 ? quiet[0].name : amnWord(quiet.length) + ' quiet shops', (quiet.length === 1 ? '' : quiet.slice(0, 4).map(q => q.name).join(', ') + (quiet.length > 4 ? ' and ' + (quiet.length - 4) + ' more' : '') + '. ') + 'Nobody used Relay for 7 days or more', 'Open usage', 'admin-usage']] : []) ];
  const alsoHtml = also.map(([n, t, act, go, main]) => `<li class="also"><div><b>${esc(n)}</b><span>${esc(t)}</span></div><i></i><button type="button" class="rm-btn${main ? '' : ' soft'}" data-go="${go}">${act}</button></li>`).join('');
  const cur = amnToday().slice(0, 7), s = amnSum(cur), kv = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  box.innerHTML = `<p class="rm-soft">${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
    <h1 class="rm-hero">${shops.error ? 'The shops could not be loaded.' : amnHeadline(due, pending)}</h1>
    <div class="rm-home"><div>${shops.error ? `<p class="form-error">${esc(shops.error.message)}</p>` : due.length || also.length ? `<ul class="rm-due">${list.length ? alsoHtml : ''}${due.map((d, i) => `<li><div><button type="button" class="rm-name" data-amopen="${i}">${esc(d.r.name)}</button><span>${esc(d.text)}</span></div>
        <b>${d.amount == null ? 'No price' : amnMoney(d.amount)}</b><button type="button" class="rm-btn${d.main ? '' : ' soft'}" data-amdo="${i}">${d.act}</button></li>`).join('')}${list.length ? '' : alsoHtml}</ul>`
        : '<p class="rm-say">Nobody needs an invoice in the next 7 days.</p>'}</div>
      <aside class="rm-side">${money ? `<p class="rm-soft">Net profit</p><p>${esc(money)}</p>` : `<p class="rm-soft">Net profit, ${amnMonthName(cur)}</p><p class="rm-mid${s.net < 0 ? ' neg' : ''}">${amnMoney(s.net)}</p>${kv('Money in', amnMoney(s.in))}${kv('Costs', s.out ? '− ' + amnMoney(s.out) : amnMoney(0))}`}
        ${kv('Paying shops', pays.length)}${kv('A month, if all pay', amnMoney(pays.reduce((t, r) => t + Number(r.monthly_price), 0)))}
        ${money ? '' : '<button type="button" class="rm-link" data-go="admin-finance">Open Finance</button>'}</aside></div>`;
  box.querySelectorAll('[data-amopen]').forEach(b => b.onclick = () => openBillingPanel(due[b.dataset.amopen].r.org_id));
  box.querySelectorAll('[data-amdo]').forEach(b => b.onclick = () => { const d = due[b.dataset.amdo];
    if(d.go === 'invoice' && typeof openSubInvoiceForm === 'function') openSubInvoiceForm(d.r.org_id, () => loadAdminOverview()); else openBillingPanel(d.r.org_id); });
}
