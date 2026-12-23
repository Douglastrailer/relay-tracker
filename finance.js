// ============================================================
// RelayFleet — v2 feature 10a (migration 0075): Finance, the shop OWNER only.
// Overview · Profit & Loss (standard layout, click any amount to see what is behind it) · Expenses (splits, repeating,
// receipt photo and scan) · Wages · Categories · Reports. Every number comes from the database's finance ledger, so the
// statement and the click-through always agree. Decided by Douglas (23 Nov): counted when PAID (switch: when invoiced).
// ============================================================
const FIN = { open: null, view: 'overview', period: 'this_month', from: null, to: null, basis: 'cash', loc: null, cols: 'total', compare: 'none', pct: false,
              closed: {}, exp: { q: '', cat: '', from: null, to: null } };
const FIN_VIEWS = [['overview', 'Overview'], ['pnl', 'Profit & Loss'], ['expenses', 'Expenses'], ['bank', 'Bank & cards'], ['wages', 'Wages'], ['categories', 'Categories'], ['reports', 'Reports']];
const FIN_GROUPS = [['facility', 'Facility'], ['vehicles', 'Vehicles and fuel'], ['insurance', 'Insurance'], ['tools', 'Tools and equipment'], ['software', 'Software'],
                    ['wages', 'Office wages'], ['marketing', 'Marketing'], ['professional', 'Professional fees'], ['bank_fees', 'Bank and card fees'], ['other', 'Other']];
const FIN_GRP_LABEL = Object.assign({ cogs: 'Cost of goods sold', other_income: 'Other income', other_expense: 'Other expenses' }, Object.fromEntries(FIN_GROUPS));
const FIN_METHODS = { card: 'Card', cash: 'Cash', check: 'Check', ach: 'ACH / bank', zelle: 'Zelle', other: 'Other' };
const finMoney = n => (Number(n) < 0 ? '−' : '') + '$' + Math.abs(Number(n || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const finMoney0 = n => (Number(n) < 0 ? '−' : '') + '$' + Math.abs(Math.round(Number(n || 0))).toLocaleString();
function finYmd(d){ return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function finToday(){ return FIN.open && FIN.open.today ? FIN.open.today : finYmd(new Date()); }
function finCan(){ return typeof can === 'function' ? can('finance') : !!session && session.role === 'shop' && (session.staffRole || 'owner') === 'owner'; }
// v2 feature 10c (migration 0077): the owner's invited accountant also works in Finance
function finIsAccountant(){ return typeof session !== 'undefined' && !!session && session.role === 'accountant'; }
function finViews(){ return finIsAccountant() ? FIN_VIEWS : FIN_VIEWS.concat([['accountant', 'Accountant']]); }

// the date range for a named period (or the custom one)
function finRange(key, custom){
  const t = new Date(finToday() + 'T12:00:00'), y = t.getFullYear(), m = t.getMonth();
  const ymd = (yy, mm, dd) => finYmd(new Date(yy, mm, dd, 12));
  if(key === 'last_month') return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
  if(key === 'this_quarter'){ const q = Math.floor(m / 3) * 3; return { from: ymd(y, q, 1), to: finToday() }; }
  if(key === 'ytd') return { from: ymd(y, 0, 1), to: finToday() };
  if(key === 'last_year') return { from: ymd(y - 1, 0, 1), to: ymd(y - 1, 11, 31) };
  if(key === 'custom' && custom && custom.from && custom.to) return { from: custom.from, to: custom.to };
  return { from: ymd(y, m, 1), to: finToday() };
}
// the period to compare with: the one before (same length) or the same dates last year
function finCompareRange(r, how){
  const f = new Date(r.from + 'T12:00:00'), t = new Date(r.to + 'T12:00:00');
  if(how === 'ly'){ f.setFullYear(f.getFullYear() - 1); t.setFullYear(t.getFullYear() - 1); return { from: finYmd(f), to: finYmd(t) }; }
  const days = Math.round((t - f) / 864e5) + 1; const pt = new Date(f); pt.setDate(pt.getDate() - 1); const pf = new Date(pt); pf.setDate(pf.getDate() - days + 1);
  return { from: finYmd(pf), to: finYmd(pt) };
}
const finRaw = (e) => (e && e.message && String(e.message).trim()) ? String(e.message).trim() : friendlyError(e).message;   // the real reason (the generic permission text hid it)
function finLocName(id){ if(id === 'none' || id == null) return 'Company-wide'; const l = ((FIN.open && FIN.open.locations) || []).find(x => String(x.id) === String(id)); return l ? l.name : 'Location ' + id; }
function finCatName(id){ const c = ((FIN.open && FIN.open.categories) || []).find(x => x.id === Number(id)); return c ? c.name : ''; }

async function finInit(force){
  const root = document.getElementById('finRoot'); if(!root) return;
  if(!finCan()){ root.innerHTML = '<p class="meta">Finance is for the shop owner and their accountant.</p>'; return; }
  if(!FIN.open || force){
    root.innerHTML = typeof skelRows === 'function' ? skelRows(6) : 'Loading…';
    const { data, error } = await sb.rpc('finance_open');
    if(error){ root.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
    FIN.open = data || { categories: [], locations: [], settings: {} };
    if(FIN.open.added_repeats > 0 && typeof recordsToast === 'function') recordsToast(relayFmt(FIN.open.added_repeats === 1 ? '{n} repeating expense added' : '{n} repeating expenses added', { n: FIN.open.added_repeats }));
  }
  finRender();
}
// Design 2: four main tabs, the rest behind one "More" menu (every tab keeps its data-finview, so the clicks are the same)
function finTabsHtml(){
  const btn = ([k, l]) => `<button type="button" class="fleet-tab${FIN.view === k ? ' active' : ''}" data-finview="${k}" aria-pressed="${FIN.view === k}">${l}</button>`;
  const all = finViews();
  if(!(window.relayDesign && window.relayDesign.on)) return all.map(btn).join('');
  const main = all.slice(0, 4), more = all.slice(4), inMore = more.some(([k]) => k === FIN.view);
  return main.map(btn).join('') + (more.length ? `<details class="fin-more${inMore ? ' has-active' : ''}"><summary class="fleet-tab${inMore ? ' active' : ''}">${inMore ? esc(more.find(([k]) => k === FIN.view)[1]) : 'More'} ▾</summary><div class="fin-more-menu">${more.map(btn).join('')}</div></details>` : '');
}
function finRender(){
  const root = document.getElementById('finRoot'); if(!root) return;
  if(!finViews().some(([k]) => k === FIN.view)) FIN.view = 'overview';
  root.innerHTML = `<div class="fin-head">${accShopPicker()}<span class="meta fin-private">${finIsAccountant() ? esc(relayFmt('You are the accountant for {shop}. Only the owner and you can see this.', { shop: session.orgName || '' })) : 'Only you (the owner) and your accountant can see this.'}</span></div>
    <div class="fleet-tabs fin-tabs" role="tablist">${finTabsHtml()}</div>
    <div id="finOut"></div>`;
  root.querySelectorAll('[data-finview]').forEach(b => b.onclick = () => { FIN.view = b.dataset.finview; finRender(); });
  ({ overview: finOverview, pnl: finPnl, expenses: finExpenses, bank: finBank, wages: finWages, categories: finCategories, reports: finReports, accountant: finAccountant })[FIN.view]();
}
function finOut(){ return document.getElementById('finOut'); }
function finErr(e){ const o = finOut(); if(o) o.innerHTML = `<p class="form-error">${esc(friendlyError(e).message)}</p>`; }

// ---------------- Overview ----------------
async function finOverview(){
  const out = finOut(); out.innerHTML = typeof skelTiles === 'function' ? skelTiles(4) : '';
  const [{ data, error }, rv] = await Promise.all([sb.rpc('finance_overview', { p_location: FIN.loc }), sb.rpc('bank_review_count')]);
  if(error){ finErr(error); return; }
  if(FIN.view !== 'overview') return;
  const d = data || {}, t = d.tiles || {};
  const tile = (label, cur, ly, key, c) => { const v = Number((cur || {})[key] || 0), p = Number((ly || {})[key] || 0), ch = p ? Math.round((v - p) / Math.abs(p) * 100) : null;
    return `<div class="pg-tile ${c}"><span>${label}</span><b class="${key === 'net' && v < 0 ? 'neg' : ''}">${finMoney0(v)}</b><small>${ly ? (ch == null ? 'nothing last year' : (ch >= 0 ? '+' : '') + ch + '% vs last year') : ''}</small></div>`; };
  const four = (cur, ly) => `<div class="pg-tiles fin-tiles">${tile('Money received', cur, ly, 'income', 'c-bl')}${tile('Costs', cur, ly, 'costs', 'c-vi')}${tile('Net profit', cur, ly, 'net', 'c-gr')}<div class="pg-tile c-or"><span>Margin</span><b>${cur && cur.margin != null ? cur.margin + '%' : '—'}</b><small></small></div></div>`;
  const k1 = (n, d = 1) => { n = Number(n || 0); return Math.abs(n) >= 1000 ? (n < 0 ? '−' : '') + '$' + (Math.abs(n) / 1000).toFixed(d) + 'k' : finMoney0(n); }, topMax = Math.max(1, ...(d.top_costs || []).map(c => Number(c.this_month)));
  const s = d.series || [], max = Math.max(1, ...s.map(x => Math.max(Number(x.income), Number(x.cogs) + Number(x.opex))));
  const a = d.aging || { buckets: {}, invoices: [] }, b = a.buckets || {};
  const att = d.attention || {};
  const attention = [Number(rv && rv.data) > 0 ? relayFmt(Number(rv.data) === 1 ? '{n} bank or card line waits for review (Bank & cards).' : '{n} bank or card lines wait for review (Bank & cards).', { n: Number(rv.data) }) : '',
    att.parts_without_cost ? relayFmt(att.parts_without_cost === 1 ? '{n} recent job has parts with no cost: its profit looks too high.' : '{n} recent jobs have parts with no cost: their profit looks too high.', { n: att.parts_without_cost }) : '',
    (att.months_without_costs || []).length ? relayFmt('No running costs entered for {m}.', { m: att.months_without_costs.map(x => new Date(x + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })).join(', ') }) : '',
    att.unmapped_categories ? relayFmt('{n} categories have no QuickBooks account yet (Categories).', { n: att.unmapped_categories }) : ''].filter(Boolean);
  out.innerHTML = `<div class="fin-top">${finLocPicker()}<h4 class="fin-h">This month</h4><span class="fin-upd">✓ Updated just now</span></div>
    ${four(t.month, t.month_ly)}
    <h4 class="fin-h">Year to date</h4>${four(t.ytd, t.ytd_ly)}
    <div class="pg-card fin-sec"><h4>The last 12 months</h4>
    <div class="fin-chart" role="img" aria-label="Income and costs by month">${s.map(x => { const c = Number(x.cogs) + Number(x.opex);
      return `<div class="fin-bar-col" title="${esc(x.month)}: income ${finMoney0(x.income)}, costs ${finMoney0(c)}, net ${finMoney0(x.net)}">
        <div class="fin-bars"><span class="fin-bar inc" style="height:${Math.round(Number(x.income) / max * 100)}%"></span><span class="fin-bar cost" style="height:${Math.round(c / max * 100)}%"></span></div>
        <span class="fin-bar-net ${Number(x.net) < 0 ? 'neg' : 'pos'}"><i>${k1(x.net)}</i><u>${k1(x.net, 0)}</u></span><span class="fin-bar-lbl">${esc(new Date(x.month + '-15T12:00:00').toLocaleDateString(undefined, { month: 'short' }))}</span></div>`; }).join('')}</div>
    <p class="meta fin-legend"><span class="fin-key inc"></span> Income <span class="fin-key cost"></span> Cost of jobs and running costs · net profit under each month</p></div>
    <div class="fin-two">
      <div class="pg-card fin-sec"><h4>Biggest costs this month</h4>${(d.top_costs || []).map(c => { const ch = Number(c.last_month) ? Math.round((c.this_month - c.last_month) / Math.abs(c.last_month) * 100) : null;
        return `<div class="fin-line"><span>${esc(c.label)}</span><i class="fin-meter"><u style="width:${Math.max(0, Math.round(Number(c.this_month) / topMax * 100))}%"></u></i><b>${finMoney0(c.this_month)}</b><small>${ch == null ? '' : (ch >= 0 ? '+' : '') + ch + '% vs last month'}</small></div>`; }).join('') || '<p class="meta">No costs this month yet.</p>'}</div>
      <div class="pg-card fin-sec"><h4>Money not yet received</h4>
        <div class="fin-aging">${[['0_30', '0–30 days', ''], ['31_60', '31–60', 'c-or'], ['61_90', '61–90', 'c-or'], ['90_plus', '90+', 'c-rd']].map(([k, l, c]) => `<button type="button" class="fin-age pg-tile ${c}${k === '90_plus' && Number(b[k]) > 0 ? ' neg' : ''}" data-age="${k}"><span>${l}</span><b>${finMoney0(b[k])}</b></button>`).join('')}</div>
        <p class="meta">Total ${finMoney(a.total)} · days since the invoice date</p><div id="finAgeList"></div></div></div>
    ${attention.length ? `<section class="ro-sec"><h4>Needs attention</h4>${attention.map(x => `<p class="auth-banner warn">${esc(x)}</p>`).join('')}</section>` : ''}`;
  finWireLoc(finOverview);
  out.querySelectorAll('[data-age]').forEach(btn => btn.onclick = () => {
    const rows = (a.invoices || []).filter(i => i.bucket === btn.dataset.age);
    const list = document.getElementById('finAgeList'); if(!list) return;   // the overview was redrawn meanwhile
    list.innerHTML = rows.map(i => `<div class="ro-inv"><button type="button" class="text-btn" data-inv="${i.id}">${esc(i.doc_number || '#' + i.id)}</button><span>${esc(i.customer || '')}</span><span class="meta">${relayFmt('{n} days', { n: i.age })}</span><b>${finMoney(i.owed)}</b></div>`).join('') || '<p class="meta">Nothing here.</p>';
    document.querySelectorAll('#finAgeList [data-inv]').forEach(x => x.onclick = () => { if(typeof openEstimateEditor === 'function') relayOpenDoc(Number(x.dataset.inv)); });
  });
}
function finLocPicker(){
  const locs = (FIN.open && FIN.open.locations) || [];
  if(locs.length < 2) return '';
  return `<label class="fin-loc">Location <select id="finLoc"><option value="">All locations</option>${locs.map(l => `<option value="${l.id}"${String(FIN.loc) === String(l.id) ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`;
}
function finWireLoc(redraw){ const s = document.getElementById('finLoc'); if(s) s.onchange = () => { FIN.loc = s.value ? Number(s.value) : null; redraw(); }; }

// ---------------- Profit & Loss ----------------
function finPeriodControls(){
  const r = finRange(FIN.period, { from: FIN.from, to: FIN.to });
  return `<div class="fin-ctl">
    <label>Period <select id="finPeriod">${[['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['ytd', 'Year to date'], ['last_year', 'Last year'], ['custom', 'Custom dates']]
      .map(([k, l]) => `<option value="${k}"${FIN.period === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <span id="finCustom" class="${FIN.period === 'custom' ? '' : 'hidden'}"><input type="date" id="finFrom" value="${esc(FIN.from || r.from)}" aria-label="From"> – <input type="date" id="finTo" value="${esc(FIN.to || r.to)}" aria-label="To"></span>
    <label>Count income <select id="finBasis"><option value="cash"${FIN.basis === 'cash' ? ' selected' : ''}>when paid</option><option value="accrual"${FIN.basis === 'accrual' ? ' selected' : ''}>when invoiced</option></select></label>
    ${finLocPicker()}</div>`;
}
function finWirePeriod(redraw){
  const p = document.getElementById('finPeriod');
  if(p) p.onchange = () => { FIN.period = p.value; if(p.value === 'custom'){ const r = finRange('this_month'); FIN.from = FIN.from || r.from; FIN.to = FIN.to || r.to; } redraw(); };
  ['finFrom', 'finTo'].forEach(id => { const el = document.getElementById(id); if(el) el.onchange = () => { FIN.from = document.getElementById('finFrom').value; FIN.to = document.getElementById('finTo').value; redraw(); }; });
  const bs = document.getElementById('finBasis'); if(bs) bs.onchange = () => { FIN.basis = bs.value; redraw(); };
  finWireLoc(redraw);
}
async function finPnl(){
  const out = finOut();
  const r = finRange(FIN.period, { from: FIN.from, to: FIN.to });
  out.innerHTML = `${finPeriodControls()}
    <div class="fin-ctl"><label>Columns <select id="finCols"><option value="total">Total</option><option value="month">By month</option><option value="location">By location</option></select></label>
      <label>Compare with <select id="finCompare"><option value="none">Nothing</option><option value="prev">The period before</option><option value="ly">The same dates last year</option></select></label>
      <label class="check-row"><input type="checkbox" id="finPct"${FIN.pct ? ' checked' : ''}> % of income</label>
      <span class="fin-dl"><button type="button" class="ghost-btn" id="finCsv">CSV</button><button type="button" class="ghost-btn" id="finPrint">Print / PDF</button></span></div>
    <div id="finStmt">${typeof skelRows === 'function' ? skelRows(10) : ''}</div>`;
  document.getElementById('finCols').value = FIN.cols; document.getElementById('finCompare').value = FIN.compare;
  document.getElementById('finCompare').disabled = FIN.cols !== 'total';
  finWirePeriod(finPnl);
  document.getElementById('finCols').onchange = (e) => { FIN.cols = e.target.value; if(FIN.cols !== 'total') FIN.compare = 'none'; finPnl(); };
  document.getElementById('finCompare').onchange = (e) => { FIN.compare = e.target.value; finPnl(); };
  document.getElementById('finPct').onchange = (e) => { FIN.pct = e.target.checked; finPnl(); };
  const args = { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: FIN.loc, p_cols: FIN.cols };
  const cr = FIN.compare !== 'none' && FIN.cols === 'total' ? finCompareRange(r, FIN.compare) : null;
  const [main, cmp] = await Promise.all([sb.rpc('finance_pnl', args), cr ? sb.rpc('finance_pnl', Object.assign({}, args, { p_from: cr.from, p_to: cr.to })) : Promise.resolve({ data: null })]);
  if(main.error){ finErr(main.error); return; }
  if(FIN.view !== 'pnl') return;
  FIN.lastPnl = { data: main.data, cmp: cmp.data, range: r, cr };
  document.getElementById('finStmt').innerHTML = finStatementHtml(main.data, cmp.data, r, cr);
  finWireStatement(r);
  document.getElementById('finCsv').onclick = () => finPnlCsv();
  document.getElementById('finPrint').onclick = () => finPnlPrint();
}
// the statement's structure: [{kind:'head'|'line'|'group'|'total', ...}] built from the lines the database returned
function finStatementRows(data){
  const lines = (data && data.lines) || [];
  const cols = finColsOf(data);
  const sum = (ls, col) => ls.reduce((t, l) => t + Number(col === 'total' ? l.total : ((l.values || {})[col] || 0)), 0);
  const of = sec => lines.filter(l => l.section === sec);
  const val = (ls, sign) => Object.fromEntries(cols.map(c => [c, sign * sum(ls, c)]));
  const add = (a, b, sb2) => Object.fromEntries(cols.map(c => [c, (a[c] || 0) + (sb2 || 1) * (b[c] || 0)]));
  const lineRow = (l, sign) => ({ kind: 'line', label: l.label, section: l.section, line: l.line, vals: Object.fromEntries(cols.map(c => [c, sign * Number(c === 'total' ? l.total : ((l.values || {})[c] || 0))])) });
  const order = { labor: 1, parts: 2, fees: 3, mileage: 4, discount: 5, writeoff: 6, parts_cost: 1, mech_pay: 2 };
  const sortL = ls => ls.slice().sort((a, b) => (order[a.line] || 50) - (order[b.line] || 50) || String(a.label).localeCompare(String(b.label)));
  const rows = [];
  const inc = of('income'), cogs = of('cogs'), opex = of('opex'), oi = of('other_income'), oe = of('other_expense');
  const tInc = val(inc, 1), tCogs = val(cogs, 1), tOpex = val(opex, 1), tOi = val(oi, 1), tOe = val(oe, 1);
  rows.push({ kind: 'head', label: 'Income' }); sortL(inc).forEach(l => rows.push(lineRow(l, 1))); rows.push({ kind: 'total', label: 'Total income', vals: tInc, key: 'income' });
  rows.push({ kind: 'head', label: 'Cost of goods sold' }); sortL(cogs).forEach(l => rows.push(lineRow(l, 1))); rows.push({ kind: 'total', label: 'Total cost of goods sold', vals: tCogs });
  const gross = add(tInc, tCogs, -1); rows.push({ kind: 'total', label: 'Gross profit', vals: gross, strong: true });
  rows.push({ kind: 'head', label: 'Operating expenses' });
  FIN_GROUPS.forEach(([g, gl]) => { const ls = opex.filter(l => l.grp === g); if(!ls.length) return;
    rows.push({ kind: 'group', label: gl, grp: g, vals: val(ls, 1) }); if(!FIN.closed[g]) sortL(ls).forEach(l => rows.push(Object.assign(lineRow(l, 1), { indent: true }))); });
  rows.push({ kind: 'total', label: 'Total operating expenses', vals: tOpex });
  const noi = add(gross, tOpex, -1); rows.push({ kind: 'total', label: 'Net operating income', vals: noi, strong: true });
  if(oi.length || oe.length){
    rows.push({ kind: 'head', label: 'Other income and expenses' });
    sortL(oi).forEach(l => rows.push(lineRow(l, 1))); sortL(oe).forEach(l => rows.push(lineRow(l, -1)));
    rows.push({ kind: 'total', label: 'Net other income', vals: add(tOi, tOe, -1) });
  }
  rows.push({ kind: 'total', label: 'Net income', vals: add(noi, add(tOi, tOe, -1)), strong: true, key: 'net' });
  return { rows, cols, income: tInc };
}
function finColsOf(data){
  const cs = ((data && data.cols) || []).slice();
  if(FIN.cols === 'total' || !cs.length) return ['total'];
  return cs.sort((a, b) => FIN.cols === 'month' ? a.localeCompare(b) : finLocName(a).localeCompare(finLocName(b)));
}
function finColLabel(c){
  if(c === 'total') return 'Total';
  if(FIN.cols === 'month') return new Date(c + '-15T12:00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  return finLocName(c);
}
function finStatementHtml(data, cmp, r, cr){
  const s = finStatementRows(data), c2 = cmp ? finStatementRows(cmp) : null;
  const find = (rows, row) => rows.find(x => x.kind === row.kind && x.label === row.label && (x.line || '') === (row.line || ''));
  const head = `<tr><th></th>${s.cols.map(c => `<th class="num">${esc(finColLabel(c))}</th>`).join('')}${FIN.pct && FIN.cols === 'total' ? '<th class="num">% of income</th>' : ''}${c2 ? `<th class="num">${esc(FIN.compare === 'ly' ? 'Last year' : 'Before')}</th><th class="num">Change</th><th class="num">%</th>` : ''}</tr>`;
  const body = s.rows.map(row => {
    if(row.kind === 'head') return `<tr class="fin-sec"><th colspan="${1 + s.cols.length + (FIN.pct && FIN.cols === 'total' ? 1 : 0) + (c2 ? 3 : 0)}">${esc(row.label)}</th></tr>`;
    const cells = s.cols.map(c => { const v = row.vals[c] || 0;
      return `<td class="num">${row.kind === 'line' && FIN.cols === 'total' ? `<button type="button" class="fin-amt" data-sec="${esc(row.section)}" data-line="${esc(row.line)}" data-label="${esc(row.label)}">${finMoney(v)}</button>` : finMoney(v)}</td>`; }).join('');
    const pct = FIN.pct && FIN.cols === 'total' ? `<td class="num meta">${Number(s.income.total) ? Math.round((row.vals.total || 0) / s.income.total * 1000) / 10 + '%' : '—'}</td>` : '';
    let comp = '';
    if(c2){ const o = find(c2.rows, row), pv = o ? (o.vals.total || 0) : 0, cv = row.vals.total || 0, ch = cv - pv;
      comp = `<td class="num meta">${finMoney(pv)}</td><td class="num ${ch < 0 ? 'neg' : ''}">${finMoney(ch)}</td><td class="num meta">${pv ? Math.round(ch / Math.abs(pv) * 1000) / 10 + '%' : '—'}</td>`; }
    const label = row.kind === 'group' ? `<button type="button" class="fin-grp" data-grp="${row.grp}" aria-expanded="${!FIN.closed[row.grp]}">${FIN.closed[row.grp] ? '▸' : '▾'} ${esc(row.label)}</button>` : esc(row.label);
    return `<tr class="finr-${row.kind}${row.strong ? ' fin-strong' : ''}${row.indent ? ' fin-indent' : ''}"><td>${label}</td>${cells}${pct}${comp}</tr>`;
  }).join('');
  return `<p class="meta fin-basis">${esc(fmtDate(r.from))} – ${esc(fmtDate(r.to))} · ${FIN.basis === 'accrual' ? 'income counted when invoiced' : 'income counted when paid'}${FIN.loc ? ' · ' + esc(finLocName(FIN.loc)) : ''}${cr ? ' · compared with ' + esc(fmtDate(cr.from)) + ' – ' + esc(fmtDate(cr.to)) : ''}</p>
    <div class="fin-table-wrap"><table class="fin-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>
    <p class="meta fin-nyr">Not yet received (unpaid invoices, not income): <b>${finMoney(data && data.not_yet_received)}</b>. Sales tax is never income. ${FIN.cols === 'total' ? 'Click any amount to see what is behind it.' : ''}</p>`;
}
function finWireStatement(r){
  document.querySelectorAll('#finStmt .fin-grp').forEach(b => b.onclick = () => { FIN.closed[b.dataset.grp] = !FIN.closed[b.dataset.grp]; document.getElementById('finStmt').innerHTML = finStatementHtml(FIN.lastPnl.data, FIN.lastPnl.cmp, FIN.lastPnl.range, FIN.lastPnl.cr); finWireStatement(r); });
  document.querySelectorAll('#finStmt .fin-amt').forEach(b => b.onclick = () => finDrill(r, b.dataset.sec, b.dataset.line, b.dataset.label));
}
const FIN_SRC = { payment: 'Payment', invoice: 'Invoice', credit_note: 'Credit note', expense: 'Expense', relay_invoice: 'Relay invoice', relay_phone: 'Relay phone line', wage: 'Wage' };
async function finDrill(r, sec, line, label){
  const wrap = document.createElement('div'); wrap.className = 'fin-drill'; wrap.innerHTML = typeof skelRows === 'function' ? skelRows(5) : 'Loading…';
  if(typeof openFormSheet === 'function') openFormSheet(label, [wrap]);
  const { data, error } = await sb.rpc('finance_drill', { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: FIN.loc, p_section: sec, p_line: line });
  if(error){ wrap.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  const rows = (data && data.rows) || [];
  wrap.innerHTML = `<p class="meta">${esc(fmtDate(r.from))} – ${esc(fmtDate(r.to))} · ${FIN.basis === 'accrual' ? 'when invoiced' : 'when paid'}</p>
    <table class="fin-table"><thead><tr><th>Date</th><th>From</th><th>Number</th><th>Who</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows.map((x, i) => `<tr><td>${esc(fmtDate(x.date))}</td><td>${esc(FIN_SRC[x.src] || x.src)}</td><td>${['payment', 'invoice', 'credit_note', 'expense'].includes(x.src) && x.src_id ? `<button type="button" class="text-btn" data-di="${i}">${esc(x.ref || '#' + x.src_id)}</button>` : esc(x.ref || '')}</td><td>${esc(x.who || '')}</td><td class="num">${finMoney(x.amount)}</td></tr>`).join('')
      || '<tr><td colspan="5" class="meta">Nothing.</td></tr>'}</tbody>
    <tfoot><tr><td colspan="4"><b>Total</b></td><td class="num"><b>${finMoney(data && data.total)}</b></td></tr></tfoot></table>`;
  wrap.querySelectorAll('[data-di]').forEach(b => b.onclick = async () => {
    const x = rows[Number(b.dataset.di)];
    if(x.src === 'expense'){ if(typeof closeFormSheet === 'function') closeFormSheet(); return finExpenseForm(x.src_id); }
    let inv = x.src === 'invoice' ? x.src_id : null;
    if(x.src === 'payment') inv = ((await sb.from('payments').select('invoice_id').eq('id', x.src_id).maybeSingle()).data || {}).invoice_id;
    if(x.src === 'credit_note') inv = ((await sb.from('credit_notes').select('invoice_id').eq('id', x.src_id).maybeSingle()).data || {}).invoice_id;
    if(inv && typeof openEstimateEditor === 'function'){ if(typeof closeFormSheet === 'function') closeFormSheet(); relayOpenDoc(Number(inv)); }
  });
}
function finPnlCsv(){
  const p = FIN.lastPnl; if(!p) return;
  const s = finStatementRows(p.data);
  const rows = [[`Profit & Loss ${p.range.from} to ${p.range.to} (${FIN.basis === 'accrual' ? 'when invoiced' : 'when paid'})`], [''].concat(s.cols.map(finColLabel))]
    .concat(s.rows.map(r => r.kind === 'head' ? [r.label] : [(r.indent ? '  ' : '') + r.label].concat(s.cols.map(c => (Math.round((r.vals[c] || 0) * 100) / 100).toFixed(2)))));
  if(typeof downloadCsv === 'function') downloadCsv(`relay-profit-and-loss-${p.range.from}-to-${p.range.to}.csv`, rows);
}
function finPnlPrint(){
  const p = FIN.lastPnl; if(!p || typeof printHtml !== 'function') return;
  const was = FIN.closed; FIN.closed = {};   // print every line
  const html = `<div class="fin-print"><h1>${esc(session.orgName || '')}</h1><h2>Profit &amp; Loss</h2>${finStatementHtml(p.data, p.cmp, p.range, p.cr)}</div>`;
  FIN.closed = was;
  printHtml(html.replace(/<button[^>]*>([^<]*)<\/button>/g, '$1'), `Profit and Loss ${p.range.from} to ${p.range.to}`);
}

// ---------------- Expenses ----------------
async function finExpenses(){
  const out = finOut(); const e = FIN.exp;
  const r = finRange(FIN.period, { from: FIN.from, to: FIN.to });
  const cats = (FIN.open.categories || []).filter(c => !c.hidden);
  out.innerHTML = `${finPeriodControls()}
    <div class="fin-ctl"><input type="search" id="finExpQ" placeholder="Search payee or note" value="${esc(e.q)}" aria-label="Search expenses">
      <select id="finExpCat" aria-label="Category"><option value="">All categories</option>${cats.map(c => `<option value="${c.id}"${String(e.cat) === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <button type="button" id="finExpAdd" class="btn-primary">+ Expense</button>${(window.relayDesign && window.relayDesign.on)
        ? `<details class="fin-addmenu"><summary class="ghost-btn" aria-label="More expense actions">⋯</summary><div class="fin-more-menu"><button type="button" class="text-btn" id="finScan">Scan a receipt</button><button type="button" class="text-btn" id="finRepeats">Repeating…</button><button type="button" class="text-btn" id="finExpCsv">CSV</button></div></details>`
        : `<button type="button" class="ghost-btn" id="finScan">Scan a receipt</button><button type="button" class="ghost-btn" id="finRepeats">Repeating…</button>
      <button type="button" class="ghost-btn" id="finExpCsv">CSV</button>`}</div>
    <div class="fin-bulk hidden" id="finBulk"><span id="finBulkN"></span> <select id="finBulkCat"><option value="">Change category to…</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
    <div id="finExpList">${typeof skelRows === 'function' ? skelRows(6) : ''}</div>`;
  finWirePeriod(finExpenses);
  let t = null;
  document.getElementById('finExpQ').oninput = (ev) => { clearTimeout(t); t = setTimeout(() => { e.q = ev.target.value.trim(); finExpenseList(r); }, 300); };
  document.getElementById('finExpCat').onchange = (ev) => { e.cat = ev.target.value; finExpenseList(r); };
  document.getElementById('finExpAdd').onclick = () => finExpenseForm(null);
  document.getElementById('finScan').onclick = () => finExpenseForm(null, { scan: true });
  document.getElementById('finRepeats').onclick = () => finRepeats();
  document.getElementById('finExpCsv').onclick = () => finExpenseCsv(r);
  document.getElementById('finBulkCat').onchange = async (ev) => {
    const ids = [...document.querySelectorAll('.fin-exp-pick:checked')].map(x => Number(x.value)); if(!ids.length || !ev.target.value) return;
    if(!(await relayConfirm({ message: relayFmt('Change the category of {n} expenses to {c}?', { n: ids.length, c: finCatName(ev.target.value) }), confirmText: 'Change' }))){ ev.target.value = ''; return; }
    const { error } = await sb.rpc('set_expenses_category', { p_ids: ids, p_category: Number(ev.target.value) });
    if(error){ relayFail(error, 'Could not change the category'); return; }
    recordsToast('Category changed'); finExpenseList(r);
  };
  finExpenseList(r);
}
async function finExpenseRows(r){
  let q = sb.from('expenses').select('id, expense_date, payee, payment_method, reference, location_id, note, receipt_path, total, repeat_id, expense_lines(id, category_id, location_id, amount, note)')
    .eq('org_id', session.orgId).gte('expense_date', r.from).lte('expense_date', r.to).order('expense_date', { ascending: false }).order('id', { ascending: false }).limit(1000);
  const s = FIN.exp.q.replace(/[,()%*\\]/g, ' ').trim(); if(s) q = q.or(`payee.ilike.%${s}%,note.ilike.%${s}%`);
  const { data, error } = await q;
  if(error) return { error };
  let rows = data || [];
  if(FIN.exp.cat) rows = rows.filter(x => (x.expense_lines || []).some(l => String(l.category_id) === String(FIN.exp.cat)));
  if(FIN.loc) rows = rows.filter(x => (x.expense_lines || []).some(l => (l.location_id || x.location_id) === FIN.loc));
  return { rows };
}
async function finExpenseList(r){
  const box = document.getElementById('finExpList'); if(!box) return;
  const { rows, error } = await finExpenseRows(r);
  if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  const total = rows.reduce((t, x) => t + Number(x.total || 0), 0);
  box.innerHTML = rows.length ? `<table class="fin-table fin-exp"><thead><tr><th><input type="checkbox" id="finPickAll" aria-label="Choose all"></th><th>Date</th><th>Payee</th><th>Category</th><th>Paid by</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows.map(x => { const ls = x.expense_lines || [];
      return `<tr class="fin-exp-row" data-eid="${x.id}"><td><input type="checkbox" class="fin-exp-pick" value="${x.id}" aria-label="Choose"></td><td>${esc(fmtDate(x.expense_date))}</td>
        <td><b>${esc(x.payee)}</b>${x.repeat_id ? ' <span class="rec-tag">repeating</span>' : ''}${x.receipt_path ? ' <span class="rec-tag">receipt</span>' : ''}${x.note ? `<div class="meta">${esc(x.note)}</div>` : ''}</td>
        <td>${ls.length > 1 ? relayFmt('Split ({n})', { n: ls.length }) + `<div class="meta">${ls.map(l => esc(finCatName(l.category_id))).join(', ')}</div>` : esc(finCatName((ls[0] || {}).category_id))}</td>
        <td>${esc(FIN_METHODS[x.payment_method] || x.payment_method)}${x.reference ? ' ' + esc(x.reference) : ''}</td><td class="num">${finMoney(x.total)}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr><td colspan="5"><b>${relayFmt(rows.length === 1 ? '{n} expense' : '{n} expenses', { n: rows.length })}</b></td><td class="num"><b>${finMoney(total)}</b></td></tr></tfoot></table>`
    : '<p class="meta">No expenses in these dates. Add one, scan a receipt, or set up repeating ones (rent, insurance).</p>';
  box.querySelectorAll('.fin-exp-row').forEach(tr => tr.onclick = (e) => { if(e.target.closest('input')) return; finExpenseForm(Number(tr.dataset.eid)); });
  const bulk = () => { const n = document.querySelectorAll('.fin-exp-pick:checked').length; document.getElementById('finBulk').classList.toggle('hidden', !n); document.getElementById('finBulkN').textContent = relayFmt('{n} chosen', { n }); };
  box.querySelectorAll('.fin-exp-pick').forEach(c => c.onchange = bulk);
  const all = document.getElementById('finPickAll'); if(all) all.onchange = () => { box.querySelectorAll('.fin-exp-pick').forEach(c => c.checked = all.checked); bulk(); };
}
async function finExpenseCsv(r){
  const { rows, error } = await finExpenseRows(r); if(error){ relayFail(error, 'Could not download'); return; }
  const out = [['Date', 'Payee', 'Category', 'Amount', 'Location', 'Paid by', 'Reference', 'Note']];
  rows.forEach(x => (x.expense_lines || []).forEach(l => out.push([x.expense_date, x.payee, finCatName(l.category_id), Number(l.amount).toFixed(2), finLocName(l.location_id || x.location_id), FIN_METHODS[x.payment_method] || x.payment_method, x.reference || '', l.note || x.note || ''])));
  if(typeof downloadCsv === 'function') downloadCsv(`relay-expenses-${r.from}-to-${r.to}.csv`, out);
}
// add or change one expense: date, payee, how paid, location, note, receipt, and its lines (one, or a split)
async function finExpenseForm(id, opts){
  opts = opts || {};
  const cats = (FIN.open.categories || []).filter(c => !c.hidden), locs = FIN.open.locations || [];
  let x = { expense_date: finToday(), payee: '', payment_method: 'card', reference: '', location_id: FIN.loc, note: '', receipt_path: null, expense_lines: [{ category_id: '', amount: '' }] };
  if(id){ const { data } = await sb.from('expenses').select('*, expense_lines(id, category_id, location_id, amount, note)').eq('id', id).maybeSingle(); if(data) x = data; }
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  const st = { lines: (x.expense_lines || []).map(l => ({ category_id: l.category_id, amount: l.amount, location_id: l.location_id || null, note: l.note || '' })), receipt: x.receipt_path, file: null };
  const draw = () => {
    const total = st.lines.reduce((t, l) => t + (Number(l.amount) || 0), 0);
    wrap.innerHTML = `<div class="rec-grid">
      <div class="field"><label for="fxDate">Date</label><input type="date" id="fxDate" value="${esc(x.expense_date || '')}"></div>
      <div class="field"><label for="fxPayee">Paid to</label><input id="fxPayee" maxlength="120" value="${esc(x.payee || '')}" placeholder="e.g. Pilot, Landlord LLC"></div>
      <div class="field"><label for="fxMethod">Paid by</label><select id="fxMethod">${Object.entries(FIN_METHODS).map(([k, l]) => `<option value="${k}"${x.payment_method === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="fxRef">Reference</label><input id="fxRef" maxlength="80" value="${esc(x.reference || '')}" placeholder="Check number, card last 4…"></div>
      ${locs.length > 1 ? `<div class="field"><label for="fxLoc">Location</label><select id="fxLoc"><option value="">Company-wide</option>${locs.map(l => `<option value="${l.id}"${String(x.location_id) === String(l.id) ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>` : ''}
      <div class="field rec-span"><label for="fxNote">Note</label><input id="fxNote" maxlength="1000" value="${esc(x.note || '')}"></div></div>
      <h5 class="fin-h">${st.lines.length > 1 ? 'Split' : 'Category and amount'}</h5>
      ${st.lines.map((l, i) => `<div class="fin-line" data-li="${i}"><select class="fx-cat" aria-label="Category"><option value="">Category…</option>${cats.map(c => `<option value="${c.id}"${String(l.category_id) === String(c.id) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <input type="number" class="fx-amt" step="0.01" inputmode="decimal" value="${l.amount === '' ? '' : Number(l.amount)}" placeholder="0.00" aria-label="Amount">
        ${locs.length > 1 && st.lines.length > 1 ? `<select class="fx-loc" aria-label="Location"><option value="">Same location</option>${locs.map(lc => `<option value="${lc.id}"${String(l.location_id) === String(lc.id) ? ' selected' : ''}>${esc(lc.name)}</option>`).join('')}</select>` : ''}
        ${st.lines.length > 1 ? '<button type="button" class="text-btn danger fx-del" aria-label="Remove this line">×</button>' : ''}</div>`).join('')}
      <button type="button" class="text-btn" id="fxSplit">+ Split across another category or location</button>
      <p class="fin-total">Total <b>${finMoney(total)}</b></p>
      <div class="fin-receipt"><span class="meta">${st.receipt ? 'A receipt is attached.' : 'No receipt yet.'}</span>
        <label class="ghost-btn">Take a photo<input type="file" id="fxCam" accept="image/*" capture="environment" hidden></label>
        <label class="ghost-btn">Choose file<input type="file" id="fxFile" accept="image/*,application/pdf" hidden></label>
        ${st.receipt ? '<button type="button" class="text-btn" id="fxView">View</button>' : ''}<span class="meta" id="fxScanNote"></span></div>
      <p class="form-error" id="fxErr" role="alert"></p>
      <div class="insp-footer est-actions"><button type="button" class="btn-primary" id="fxSave">Save</button>${id ? '<button type="button" class="ghost-btn est-del" id="fxDelete">Delete</button>' : ''}</div>`;
    wire();
  };
  const read = () => {
    x.expense_date = wrap.querySelector('#fxDate').value; x.payee = wrap.querySelector('#fxPayee').value; x.payment_method = wrap.querySelector('#fxMethod').value;
    x.reference = wrap.querySelector('#fxRef').value; x.note = wrap.querySelector('#fxNote').value; const lc = wrap.querySelector('#fxLoc'); if(lc) x.location_id = lc.value ? Number(lc.value) : null;
    wrap.querySelectorAll('.fin-line').forEach(el => { const l = st.lines[Number(el.dataset.li)]; l.category_id = el.querySelector('.fx-cat').value; l.amount = el.querySelector('.fx-amt').value;
      const ll = el.querySelector('.fx-loc'); l.location_id = ll && ll.value ? Number(ll.value) : null; });
  };
  const takeFile = async (f, scan) => {
    if(!f) return;
    if(f.size > 10 * 1024 * 1024){ wrap.querySelector('#fxErr').textContent = 'The file is over 10 MB.'; return; }
    st.file = f; wrap.querySelector('#fxScanNote').textContent = f.name;
    if(!scan) return;
    // the existing invoice scanner reads the payee, date and total (nothing is saved until Save)
    wrap.querySelector('#fxScanNote').textContent = 'Reading the receipt…';
    try {
      const b64 = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(f); });
      const { data, error } = await sb.functions.invoke('scan-invoice', { body: { data: b64, media_type: f.type === 'application/pdf' ? 'application/pdf' : (f.type || 'image/jpeg') } });
      if(error || !data || data.error){ wrap.querySelector('#fxScanNote').textContent = (data && data.error) || 'The receipt could not be read. Type it in.'; return; }
      read();
      if(data.vendor_name) x.payee = data.vendor_name;
      if(data.invoice_date) x.expense_date = data.invoice_date;
      if(data.total != null && st.lines.length === 1) st.lines[0].amount = data.total;
      if(data.invoice_number) x.reference = data.invoice_number;
      draw(); wrap.querySelector('#fxScanNote').textContent = 'Filled in from the receipt: check it, choose the category, then Save.';
    } catch(e){ wrap.querySelector('#fxScanNote').textContent = 'The receipt could not be read. Type it in.'; }
  };
  const wire = () => {
    wrap.querySelectorAll('.fx-amt').forEach(el => el.onchange = () => { read(); draw(); });
    wrap.querySelectorAll('.fx-del').forEach(b => b.onclick = () => { read(); st.lines.splice(Number(b.closest('.fin-line').dataset.li), 1); draw(); });
    wrap.querySelector('#fxSplit').onclick = () => { read(); st.lines.push({ category_id: '', amount: '', location_id: null }); draw(); };
    wrap.querySelector('#fxCam').onchange = (e) => takeFile(e.target.files[0], opts.scan);
    wrap.querySelector('#fxFile').onchange = (e) => takeFile(e.target.files[0], opts.scan);
    const v = wrap.querySelector('#fxView'); if(v) v.onclick = async () => { const { data } = await sb.storage.from('expense-receipts').createSignedUrls([st.receipt], 300); if(data && data[0] && data[0].signedUrl) window.open(data[0].signedUrl, '_blank', 'noopener'); };
    wrap.querySelector('#fxSave').onclick = async () => {
      read(); const err = wrap.querySelector('#fxErr');
      if(!x.expense_date){ err.textContent = 'Choose the date.'; return; }
      if(!String(x.payee || '').trim()){ err.textContent = 'Enter who was paid.'; return; }
      if(st.lines.some(l => !l.category_id)){ err.textContent = 'Choose a category for each line.'; return; }
      if(st.lines.some(l => !(Number(l.amount) !== 0))){ err.textContent = 'Each line needs an amount.'; return; }
      const btn = wrap.querySelector('#fxSave'); btn.disabled = true;
      let path = st.receipt;
      if(st.file){
        path = `${session.orgId}/receipts/${Date.now()}-${String(st.file.name || 'receipt').replace(/[^\w.\-]+/g, '_').slice(-80)}`;
        const up = await sb.storage.from('expense-receipts').upload(path, st.file, { contentType: st.file.type });
        if(up && up.error){ btn.disabled = false; err.textContent = 'The receipt could not be uploaded. Try again, or save without it.'; st.file = null; return; }
      }
      const { error } = await sb.rpc('save_expense', { p_id: id || null,
        p_expense: { expense_date: x.expense_date, payee: x.payee.trim(), payment_method: x.payment_method, reference: x.reference || null, location_id: x.location_id || null, note: x.note || null, receipt_path: path || null },
        p_lines: st.lines.map(l => ({ category_id: Number(l.category_id), amount: Number(l.amount), location_id: l.location_id || null })) });
      btn.disabled = false;
      if(error){ err.textContent = finRaw(error); return; }
      recordsToast('Expense saved'); if(typeof closeFormSheet === 'function') closeFormSheet();
      if(FIN.view === 'expenses') finExpenses(); else if(FIN.view === 'pnl') finPnl();
    };
    const del = wrap.querySelector('#fxDelete');
    if(del) del.onclick = async () => {
      if(!(await relayConfirm({ message: 'Delete this expense? It is kept in the change log.', danger: true, confirmText: 'Delete' }))) return;
      const { error } = await sb.rpc('delete_expense', { p_id: id });
      if(error){ wrap.querySelector('#fxErr').textContent = finRaw(error); return; }
      recordsToast('Expense deleted'); if(typeof closeFormSheet === 'function') closeFormSheet(); if(FIN.view === 'expenses') finExpenses();
    };
  };
  draw();
  if(typeof openFormSheet === 'function') openFormSheet(id ? 'Expense' : (opts.scan ? 'Scan a receipt' : 'New expense'), [wrap]);
  if(opts.scan){ const c = wrap.querySelector('#fxCam'); if(c && c.click) try { c.click(); } catch(_){} }
}
// repeating expenses (rent, insurance, a loan): entered once, added each time they are due
async function finRepeats(){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  const cats = (FIN.open.categories || []).filter(c => !c.hidden);
  const draw = async () => {
    const { data } = await sb.from('expense_repeats').select('*').eq('org_id', session.orgId).order('next_date');
    const rows = data || [];
    wrap.innerHTML = `<p class="meta">Each one is added as an expense on its date (when Finance is opened). Change or stop it any time.</p>
      ${rows.map(r => `<div class="ro-inv"><b>${esc(r.payee)}</b><span>${esc(finCatName(r.category_id))}</span><span>${finMoney(r.amount)} ${esc(({ week: 'every week', month: 'every month', quarter: 'every 3 months', year: 'every year' })[r.every])}</span>
        <span class="meta">${r.active ? 'next ' + esc(fmtDate(r.next_date)) : 'stopped'}</span><button type="button" class="text-btn" data-rtoggle="${r.id}" data-on="${r.active ? 1 : 0}">${r.active ? 'Stop' : 'Start again'}</button><button type="button" class="text-btn danger" data-rdel="${r.id}">Delete</button></div>`).join('') || '<p class="meta">None yet.</p>'}
      <h5 class="fin-h">Add one</h5><div class="rec-grid">
        <div class="field"><label for="frPayee">Paid to</label><input id="frPayee" maxlength="120" placeholder="e.g. Landlord LLC"></div>
        <div class="field"><label for="frCat">Category</label><select id="frCat"><option value="">Category…</option>${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="frAmt">Amount</label><input id="frAmt" type="number" step="0.01" min="0.01" inputmode="decimal"></div>
        <div class="field"><label for="frEvery">How often</label><select id="frEvery"><option value="month">Every month</option><option value="week">Every week</option><option value="quarter">Every 3 months</option><option value="year">Every year</option></select></div>
        <div class="field"><label for="frNext">First date</label><input id="frNext" type="date" value="${esc(finToday())}"></div>
        <div class="field"><label for="frMethod">Paid by</label><select id="frMethod">${Object.entries(FIN_METHODS).map(([k, l]) => `<option value="${k}"${k === 'ach' ? ' selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <p class="form-error" id="frErr" role="alert"></p><button type="button" class="btn-primary" id="frAdd">Add repeating expense</button>`;
    wrap.querySelectorAll('[data-rtoggle]').forEach(b => b.onclick = async () => { const { error } = await sb.from('expense_repeats').update({ active: b.dataset.on !== '1' }).eq('id', Number(b.dataset.rtoggle)); if(error) relayFail(error, 'Could not change it'); draw(); });
    wrap.querySelectorAll('[data-rdel]').forEach(b => b.onclick = async () => { if(!(await relayConfirm({ message: 'Delete this repeating expense? Expenses already added stay.', danger: true, confirmText: 'Delete' }))) return;
      const { error } = await sb.from('expense_repeats').delete().eq('id', Number(b.dataset.rdel)); if(error) relayFail(error, 'Could not delete it'); draw(); });
    wrap.querySelector('#frAdd').onclick = async () => {
      const v = id => wrap.querySelector(id).value, err = wrap.querySelector('#frErr');
      if(!v('#frPayee').trim() || !v('#frCat') || !(Number(v('#frAmt')) > 0) || !v('#frNext')){ err.textContent = 'Fill in who, the category, the amount and the first date.'; return; }
      const { error } = await sb.from('expense_repeats').insert([{ org_id: session.orgId, payee: v('#frPayee').trim(), category_id: Number(v('#frCat')), amount: Number(v('#frAmt')), every: v('#frEvery'), next_date: v('#frNext'), payment_method: v('#frMethod'), location_id: FIN.loc }]);
      if(error){ err.textContent = friendlyError(error).message; return; }
      recordsToast('Repeating expense added'); await finInit(true); draw();
    };
  };
  if(typeof openFormSheet === 'function') openFormSheet('Repeating expenses', [wrap]);
  draw();
}

// ---------------- Wages ----------------
async function finWages(){
  const out = finOut(); out.innerHTML = typeof skelRows === 'function' ? skelRows(4) : '';
  const m = finRange('this_month');
  const [wRes, team, drill, mech] = await Promise.all([
    sb.from('finance_wages').select('*').eq('org_id', session.orgId).order('name'),
    finIsAccountant() ? sb.rpc('finance_team') : sb.from('profiles').select('id, name, role, staff_role, active').eq('org_id', session.orgId).eq('role', 'shop').order('name'),   // the accountant cannot read the team itself
    sb.rpc('finance_drill', { p_from: m.from, p_to: m.to, p_basis: 'cash', p_location: null, p_section: 'opex', p_line: 'wages' }),
    finIsAccountant() ? Promise.resolve({ data: null, accountant: true }) : sb.rpc('mechanic_pay_report', { p_from: m.from, p_to: m.to })]);
  if(FIN.view !== 'wages') return;
  if(wRes.error){ finErr(wRes.error); return; }
  const wages = wRes.data || [], set = (FIN.open && FIN.open.settings) || {};
  const costBy = {}; ((drill.data && drill.data.rows) || []).forEach(r => { costBy[r.who] = (costBy[r.who] || 0) + Number(r.amount); });
  const mechTot = {}; (((mech.data || {}).rows) || []).filter(r => r.mechanic_id).forEach(r => { const t = mechTot[r.name] || (mechTot[r.name] = 0); mechTot[r.name] = t + Number(r.pay_amount || 0); });
  out.innerHTML = `<p class="meta">Office people's pay, for the Profit &amp; Loss ("Office wages"). Only the owner and the accountant see this.</p>
    <div class="fin-ctl"><label>Employer cost on top (payroll taxes) <input type="number" id="fwPct" min="0" max="100" step="0.1" value="${Number(set.employer_cost_pct || 0)}" style="width:90px"> %</label><button type="button" class="ghost-btn" id="fwPctSave">Save</button></div>
    <table class="fin-table"><thead><tr><th>Name</th><th>Pay</th><th>From</th><th class="num">This month (with employer cost)</th><th></th></tr></thead>
      <tbody>${wages.map(w => `<tr><td><b>${esc(w.name)}</b></td><td>${w.pay_type === 'salary' ? finMoney(w.monthly_salary) + ' a month' : finMoney(w.hourly_rate) + ' an hour (time clock)'}</td>
        <td>${esc(fmtDate(w.start_date))}${w.end_date ? ' – ' + esc(fmtDate(w.end_date)) : ''}</td><td class="num">${finMoney(costBy[w.name] || 0)}</td>
        <td><button type="button" class="text-btn" data-wedit="${w.id}">Change</button></td></tr>`).join('') || '<tr><td colspan="5" class="meta">No office wages yet.</td></tr>'}</tbody></table>
    <button type="button" class="btn-primary" id="fwAdd">+ Office person</button>
    <section class="ro-sec"><h4>Mechanic pay this month (from invoices, read-only)</h4>${mech.accountant ? '<p class="meta">Mechanic pay is in the Profit &amp; Loss (Cost of goods sold). The list per mechanic stays with the owner.</p>' : Object.keys(mechTot).length ? Object.entries(mechTot).map(([n, a]) => `<div class="ro-inv"><span>${esc(n)}</span><b>${finMoney(a)}</b></div>`).join('') : '<p class="meta">None yet. Mechanic pay is set on each invoice and in Reports → Mechanic pay.</p>'}</section>`;
  document.getElementById('fwPctSave').onclick = async () => {
    const v = Number(document.getElementById('fwPct').value);
    if(!(v >= 0 && v <= 100)){ relayNotice('Enter a percent between 0 and 100.', { kind: 'error' }); return; }
    const { error } = await sb.from('finance_settings').upsert([{ org_id: session.orgId, employer_cost_pct: v }]);
    if(error){ relayFail(error, 'Could not save'); return; }
    FIN.open.settings = Object.assign({}, FIN.open.settings, { employer_cost_pct: v }); recordsToast('Saved'); finWages();
  };
  document.getElementById('fwAdd').onclick = () => finWageForm(null, team.data || []);
  out.querySelectorAll('[data-wedit]').forEach(b => b.onclick = () => finWageForm(wages.find(w => w.id === Number(b.dataset.wedit)), team.data || []));
}
function finWageForm(w, team){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  w = w || { name: '', pay_type: 'salary', monthly_salary: '', hourly_rate: '', profile_id: null, start_date: finToday(), end_date: null };
  wrap.innerHTML = `<div class="rec-grid">
    <div class="field"><label for="fwName">Name</label><input id="fwName" maxlength="120" value="${esc(w.name)}"></div>
    <div class="field"><label for="fwWho">Team member (needed for hourly pay)</label><select id="fwWho"><option value="">—</option>${team.map(p => `<option value="${p.id}"${w.profile_id === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="fwType">Pay</label><select id="fwType"><option value="salary"${w.pay_type === 'salary' ? ' selected' : ''}>Monthly salary</option><option value="hourly"${w.pay_type === 'hourly' ? ' selected' : ''}>Hourly (time clock)</option></select></div>
    <div class="field"><label for="fwAmt">Amount ($)</label><input id="fwAmt" type="number" min="0" step="0.01" inputmode="decimal" value="${w.pay_type === 'salary' ? (w.monthly_salary ?? '') : (w.hourly_rate ?? '')}"></div>
    <div class="field"><label for="fwStart">From</label><input id="fwStart" type="date" value="${esc(w.start_date || '')}"></div>
    <div class="field"><label for="fwEnd">Until (optional)</label><input id="fwEnd" type="date" value="${esc(w.end_date || '')}"></div></div>
    <p class="form-error" id="fwErr" role="alert"></p>
    <div class="insp-footer est-actions"><button type="button" class="btn-primary" id="fwSave">Save</button>${w.id ? '<button type="button" class="ghost-btn est-del" id="fwDel">Delete</button>' : ''}</div>`;
  if(typeof openFormSheet === 'function') openFormSheet(w.id ? w.name : 'Office person', [wrap]);
  const who = wrap.querySelector('#fwWho');
  who.onchange = () => { const p = team.find(x => x.id === who.value); if(p && !wrap.querySelector('#fwName').value.trim()) wrap.querySelector('#fwName').value = p.name; };
  wrap.querySelector('#fwSave').onclick = async () => {
    const err = wrap.querySelector('#fwErr'), type = wrap.querySelector('#fwType').value, amt = Number(wrap.querySelector('#fwAmt').value);
    const row = { org_id: session.orgId, name: wrap.querySelector('#fwName').value.trim(), pay_type: type, profile_id: who.value || null,
      monthly_salary: type === 'salary' ? amt : null, hourly_rate: type === 'hourly' ? amt : null, start_date: wrap.querySelector('#fwStart').value || finToday(), end_date: wrap.querySelector('#fwEnd').value || null };
    if(!row.name){ err.textContent = 'Enter the name.'; return; }
    if(!(amt >= 0) || wrap.querySelector('#fwAmt').value === ''){ err.textContent = 'Enter the pay.'; return; }
    if(type === 'hourly' && !row.profile_id){ err.textContent = 'Hourly pay uses the time clock: choose the team member.'; return; }
    const { error } = w.id ? await sb.from('finance_wages').update(row).eq('id', w.id) : await sb.from('finance_wages').insert([row]);
    if(error){ err.textContent = friendlyError(error).message; return; }
    recordsToast('Saved'); if(typeof closeFormSheet === 'function') closeFormSheet(); finWages();
  };
  const del = wrap.querySelector('#fwDel');
  if(del) del.onclick = async () => { if(!(await relayConfirm({ message: 'Delete this person\'s wage? Past months change too. To stop paying from a date, set "Until" instead.', danger: true, confirmText: 'Delete' }))) return;
    const { error } = await sb.from('finance_wages').delete().eq('id', w.id); if(error){ relayFail(error, 'Could not delete'); return; } if(typeof closeFormSheet === 'function') closeFormSheet(); finWages(); };
}

// ---------------- Categories ----------------
function finCategories(){
  const out = finOut(); const cats = FIN.open.categories || [], set = FIN.open.settings || {};
  const groups = [['cogs', 'Cost of goods sold']].concat(FIN_GROUPS.filter(g => g[0] !== 'wages')).concat([['other_income', 'Other income'], ['other_expense', 'Other expenses']]);
  out.innerHTML = `<p class="meta">Rename, add or hide categories. The QuickBooks account is used for the QuickBooks file (coming next).</p>
    <label class="check-row"><input type="checkbox" id="fcHideRelay"${set.hide_relay_fee ? ' checked' : ''}> Hide the Relay subscription (it is added to Software automatically)</label>
    <table class="fin-table"><thead><tr><th>Category</th><th>Group</th><th>QuickBooks account</th><th>Shown</th><th></th></tr></thead>
    <tbody>${cats.map(c => `<tr data-cid="${c.id}"><td><input class="fc-name" maxlength="80" value="${esc(c.name)}" aria-label="Name"></td>
      <td><select class="fc-grp" aria-label="Group">${groups.map(([k, l]) => `<option value="${k}"${c.grp === k ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input class="fc-qbo" maxlength="120" value="${esc(c.qbo_account || '')}" placeholder="e.g. Fuel or Repair Income:Labor" aria-label="QuickBooks account"></td>
      <td><input type="checkbox" class="fc-shown"${c.hidden ? '' : ' checked'} aria-label="Shown"></td><td><button type="button" class="text-btn fc-save">Save</button></td></tr>`).join('')}</tbody></table>
    <details class="fin-qbo-map"><summary>QuickBooks accounts for Relay's own lines (income, sales tax, cost of jobs, wages)</summary>
      <p class="meta">Type the account names exactly as they are in your QuickBooks Online chart of accounts. Empty = the name shown.</p>
      ${FIN_QBO_KEYS.map(([k, l, d]) => `<div class="fin-ctl"><label style="min-width:260px">${esc(l)}</label><input data-qbo="${k}" maxlength="120" value="${esc(((set.qbo_map || {})[k]) || '')}" placeholder="${esc(d)}"></div>`).join('')}
      <button type="button" class="ghost-btn" id="fcQboSave">Save QuickBooks accounts</button></details>
    <div class="fin-ctl"><input id="fcNew" maxlength="80" placeholder="New category" aria-label="New category"><select id="fcNewGrp" aria-label="Group">${groups.map(([k, l]) => `<option value="${k}"${k === 'other' ? ' selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ghost-btn" id="fcAdd">Add</button></div>`;
  document.getElementById('fcHideRelay').onchange = async (e) => { const { error } = await sb.from('finance_settings').upsert([{ org_id: session.orgId, hide_relay_fee: e.target.checked }]);
    if(error){ relayFail(error, 'Could not save'); return; } FIN.open.settings = Object.assign({}, set, { hide_relay_fee: e.target.checked }); recordsToast('Saved'); };
  out.querySelectorAll('.fc-save').forEach(b => b.onclick = async () => { const tr = b.closest('tr');
    const { error } = await sb.from('finance_categories').update({ name: tr.querySelector('.fc-name').value.trim(), grp: tr.querySelector('.fc-grp').value,
      qbo_account: tr.querySelector('.fc-qbo').value.trim() || null, hidden: !tr.querySelector('.fc-shown').checked }).eq('id', Number(tr.dataset.cid));
    if(error){ relayFail(error, 'Could not save the category'); return; } recordsToast('Saved'); await finInit(true); FIN.view = 'categories'; finRender(); });
  document.getElementById('fcQboSave').onclick = async () => {
    const m = {}; out.querySelectorAll('[data-qbo]').forEach(i => { if(i.value.trim()) m[i.dataset.qbo] = i.value.trim(); });
    const { error } = await sb.from('finance_settings').upsert([{ org_id: session.orgId, qbo_map: m }]);
    if(error){ relayFail(error, 'Could not save'); return; } FIN.open.settings = Object.assign({}, set, { qbo_map: m }); recordsToast('Saved'); };
  document.getElementById('fcAdd').onclick = async () => { const n = document.getElementById('fcNew').value.trim(); if(!n) return;
    const { error } = await sb.from('finance_categories').insert([{ org_id: session.orgId, name: n, grp: document.getElementById('fcNewGrp').value }]);
    if(error){ relayFail(error, 'Could not add the category'); return; } await finInit(true); FIN.view = 'categories'; finRender(); };
}

// ---------------- Reports for the accountant ----------------
async function finReports(){
  const out = finOut(); const r = finRange(FIN.period, { from: FIN.from, to: FIN.to });
  out.innerHTML = `${finPeriodControls()}
    <div class="fin-reports">
      <button type="button" class="ghost-btn" data-rep="pnl">Profit &amp; Loss (CSV)</button>
      <button type="button" class="ghost-btn" data-rep="expenses">Expense list (CSV)</button>
      <button type="button" class="ghost-btn" data-rep="tax">Sales tax collected by month</button>
      <button type="button" class="ghost-btn" data-rep="aging">Money not yet received</button>
      <button type="button" class="ghost-btn" data-rep="payments">Payments list (CSV)</button>
      <button type="button" class="ghost-btn" data-rep="log">Change log</button>
      <button type="button" class="btn-primary" data-rep="qbo">QuickBooks Online file</button></div><div id="finRep"></div>`;
  finWirePeriod(finReports);
  out.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => finReport(b.dataset.rep, r));
}
async function finReport(kind, r){
  const box = document.getElementById('finRep'); if(!box) return;
  const csv = (name, rows) => { if(typeof downloadCsv === 'function') downloadCsv(name, rows); };
  if(kind === 'pnl'){ const { data, error } = await sb.rpc('finance_pnl', { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: FIN.loc, p_cols: 'total' });
    if(error){ relayFail(error, 'Could not make the report'); return; } const keep = FIN.cols; FIN.cols = 'total'; FIN.lastPnl = { data, range: r }; finPnlCsv(); FIN.cols = keep; return; }
  if(kind === 'expenses') return finExpenseCsv(r);
  if(kind === 'qbo') return finQboFile(r);
  if(kind === 'tax'){
    const { data, error } = await sb.rpc('finance_sales_tax', { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: FIN.loc });
    if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
    const ms = (data && data.months) || [];
    box.innerHTML = `<h4 class="fin-h">Sales tax collected (${FIN.basis === 'accrual' ? 'when invoiced' : 'when paid'})</h4><table class="fin-table"><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Sales tax</th></tr></thead>
      <tbody>${ms.map(m => `<tr><td>${esc(new Date(m.month + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</td><td class="num">${finMoney(m.income)}</td><td class="num">${finMoney(m.tax)}</td></tr>`).join('') || '<tr><td colspan="3" class="meta">Nothing in these dates.</td></tr>'}</tbody>
      <tfoot><tr><td><b>Total</b></td><td></td><td class="num"><b>${finMoney(data && data.total)}</b></td></tr></tfoot></table><button type="button" class="ghost-btn" id="finTaxCsv">CSV</button>`;
    document.getElementById('finTaxCsv').onclick = () => csv(`relay-sales-tax-${r.from}-to-${r.to}.csv`, [['Month', 'Income', 'Sales tax']].concat(ms.map(m => [m.month, Number(m.income || 0).toFixed(2), Number(m.tax || 0).toFixed(2)])));
    return;
  }
  if(kind === 'aging'){
    const { data, error } = await sb.rpc('finance_aging', { p_location: FIN.loc });
    if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
    const inv = (data && data.invoices) || [];
    box.innerHTML = `<h4 class="fin-h">Money not yet received (today)</h4><table class="fin-table"><thead><tr><th>Invoice</th><th>Customer</th><th>Invoice date</th><th class="num">Days</th><th class="num">Owed</th></tr></thead>
      <tbody>${inv.map(i => `<tr><td><button type="button" class="text-btn" data-inv="${i.id}">${esc(i.doc_number || '#' + i.id)}</button></td><td>${esc(i.customer || '')}</td><td>${esc(fmtDate(i.invoice_date))}</td><td class="num">${i.age}</td><td class="num">${finMoney(i.owed)}</td></tr>`).join('') || '<tr><td colspan="5" class="meta">Nothing is owed.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="4"><b>Total</b></td><td class="num"><b>${finMoney(data && data.total)}</b></td></tr></tfoot></table><button type="button" class="ghost-btn" id="finAgeCsv">CSV</button>`;
    box.querySelectorAll('[data-inv]').forEach(b => b.onclick = () => { if(typeof openEstimateEditor === 'function') relayOpenDoc(Number(b.dataset.inv)); });
    document.getElementById('finAgeCsv').onclick = () => csv('relay-money-not-yet-received.csv', [['Invoice', 'Customer', 'Invoice date', 'Days', 'Owed']].concat(inv.map(i => [i.doc_number || i.id, i.customer || '', i.invoice_date, i.age, Number(i.owed).toFixed(2)])));
    return;
  }
  if(kind === 'payments'){
    const { data, error } = await sb.from('payments').select('paid_on, amount, method, kind, reference, note, to_credit, invoices(doc_number, customer_name)').eq('org_id', session.orgId)
      .gte('paid_on', r.from).lte('paid_on', r.to).order('paid_on').limit(5000);
    if(error){ relayFail(error, 'Could not make the list'); return; }
    csv(`relay-payments-${r.from}-to-${r.to}.csv`, [['Date', 'Invoice', 'Customer', 'Kind', 'Method', 'Reference', 'Amount', 'Kept as customer credit', 'Note']]
      .concat((data || []).map(p => [p.paid_on, p.invoices ? p.invoices.doc_number : '', p.invoices ? p.invoices.customer_name : '', p.kind || 'payment', p.method, p.reference || '', (p.kind === 'refund' ? -1 : 1) * Number(p.amount), Number(p.to_credit || 0).toFixed(2), p.note || ''])));
    return;
  }
  if(kind === 'log'){
    const { data, error } = await sb.rpc('finance_changes', { p_limit: 300 });
    if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
    const what = { expense: 'Expense', expense_line: 'Expense line', repeating_expense: 'Repeating expense', wage: 'Wage', finance_category: 'Category', finance_settings: 'Settings',
      invoice: 'Invoice', invoice_line: 'Invoice line', payment: 'Payment', credit_note: 'Credit note', installment: 'Installment', accountant_access: 'Accountant access' };
    const SENT = { invoice: 'Invoice sent', receipt: 'Receipt sent', reminder: 'Reminder sent' };
    const desc = (x) => { const d = x.details || {}, row = d.after || d.row || {};
      if(x.what === 'invoice_email') return [d.doc_number, d.recipient ? relayFmt('to {e}', { e: d.recipient }) : ''].filter(Boolean).join(' · ');
      if(x.what === 'accountant_access') return [d.name, d.email].filter(Boolean).join(' · ');
      return [row.doc_number, row.payee, row.name || row.description, row.amount != null ? finMoney(row.amount) : (row.total != null ? finMoney(row.total) : '')].filter(Boolean).join(' · '); };
    const label = (x) => x.what === 'invoice_email' ? (SENT[(x.details || {}).what] || 'Invoice sent') : (what[x.what] || x.what) + ' ' + x.action;
    box.innerHTML = `<h4 class="fin-h">Change log</h4><table class="fin-table"><thead><tr><th>When</th><th>Who</th><th>What</th><th></th></tr></thead>
      <tbody>${(data || []).map(x => `<tr><td>${esc(fmtDateTime(x.at))}</td><td>${esc(x.who)}</td><td>${esc(label(x))}</td><td class="meta">${esc(desc(x))}</td></tr>`).join('') || '<tr><td colspan="4" class="meta">No changes yet.</td></tr>'}</tbody></table>`;
  }
}

// open the page when its tab is chosen
document.addEventListener('click', (e) => { if(e.target.closest && e.target.closest('.dash-tab[data-target="shop-finance"]')) setTimeout(() => finInit(), 0); });

// ---------------- Bank & cards (v2 feature 10b, migration 0076) ----------------
// Upload a statement (CSV or OFX/QFX); lines land "For review": Add (an expense), Match (one already typed in) or
// Exclude (transfers, owner draws, card payments). Rules: "contains SHELL" → Fuel, or → exclude. Money coming IN is set
// aside by the database (income comes from Relay's payments).
FIN.bank = { tab: 'review', account: '' };
const FIN_LINE_TABS = [['review', 'For review'], ['added', 'Added'], ['matched', 'Matched'], ['excluded', 'Excluded']];
function finKeyword(desc){   // a sensible "contains" for a rule: the first words, without numbers and store numbers
  return String(desc || '').replace(/[#*_]+/g, ' ').split(/\s+/).filter(w => /^[A-Za-z][A-Za-z&'.-]+$/.test(w)).slice(0, 2).join(' ').toUpperCase().slice(0, 40);
}
async function finBank(){
  const out = finOut(); const st = FIN.bank;
  const [aRes, cRes] = await Promise.all([sb.from('bank_accounts').select('*').eq('org_id', session.orgId).order('name'), sb.from('bank_lines').select('status').eq('org_id', session.orgId).limit(20000)]);
  if(FIN.view !== 'bank') return;
  if(aRes.error){ finErr(aRes.error); return; }
  FIN.bank.accounts = aRes.data || [];
  const counts = {}; (cRes.data || []).forEach(x => { counts[x.status] = (counts[x.status] || 0) + 1; });
  out.innerHTML = `<p class="meta">Upload a statement from your bank or card (CSV, or the OFX / QFX "Quicken" download). Lines wait here until you add, match or exclude them. Money coming in is set aside: income comes from your Relay payments.</p>
    <div class="fin-ctl"><label>Account <select id="fbAcct"><option value="">All accounts</option>${FIN.bank.accounts.map(a => `<option value="${a.id}"${String(st.account) === String(a.id) ? ' selected' : ''}>${esc(a.name)}${a.last4 ? ' ••' + esc(a.last4) : ''}</option>`).join('')}</select></label>
      <button type="button" class="ghost-btn" id="fbNewAcct">+ Account</button>
      <label class="btn-primary fb-upload">Import a statement<input type="file" id="fbFile" accept=".csv,.ofx,.qfx,text/csv" hidden></label>
      <button type="button" class="ghost-btn" id="fbRules">Rules…</button></div>
    <div id="fbImport"></div>
    <div class="fleet-tabs fin-tabs">${FIN_LINE_TABS.map(([k, l]) => `<button type="button" class="fleet-tab${st.tab === k ? ' active' : ''}" data-fbtab="${k}">${l}${counts[k] ? ' (' + counts[k] + ')' : ''}</button>`).join('')}</div>
    <div id="fbLines">${typeof skelRows === 'function' ? skelRows(5) : ''}</div>`;
  document.getElementById('fbAcct').onchange = (e) => { st.account = e.target.value; finBankLines(); };
  document.getElementById('fbNewAcct').onclick = () => finBankAccountForm();
  document.getElementById('fbRules').onclick = () => finBankRules();
  document.getElementById('fbFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if(f) finBankImport(f); };
  out.querySelectorAll('[data-fbtab]').forEach(b => b.onclick = () => { st.tab = b.dataset.fbtab; out.querySelectorAll('[data-fbtab]').forEach(x => x.classList.toggle('active', x === b)); finBankLines(); });
  finBankLines();
}
function finBankAccountForm(){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = `<div class="rec-grid"><div class="field"><label for="faName">Name</label><input id="faName" maxlength="80" placeholder="e.g. Chase checking"></div>
    <div class="field"><label for="faKind">Kind</label><select id="faKind"><option value="bank">Bank account</option><option value="card">Credit card</option></select></div>
    <div class="field"><label for="faLast4">Last 4 digits (optional)</label><input id="faLast4" maxlength="4" inputmode="numeric"></div>
    <div class="field"><label for="faQbo">QuickBooks account (optional)</label><input id="faQbo" maxlength="120" placeholder="e.g. Checking"></div></div>
    <p class="form-error" id="faErr" role="alert"></p><button type="button" class="btn-primary" id="faSave">Add account</button>`;
  if(typeof openFormSheet === 'function') openFormSheet('Bank or card account', [wrap]);
  wrap.querySelector('#faSave').onclick = async () => {
    const name = wrap.querySelector('#faName').value.trim(), last4 = wrap.querySelector('#faLast4').value.trim();
    if(!name){ wrap.querySelector('#faErr').textContent = 'Enter a name.'; return; }
    if(last4 && !/^\d{2,4}$/.test(last4)){ wrap.querySelector('#faErr').textContent = 'The last digits are 2 to 4 numbers.'; return; }
    const { data, error } = await sb.from('bank_accounts').insert([{ org_id: session.orgId, name, kind: wrap.querySelector('#faKind').value, last4: last4 || null, qbo_account: wrap.querySelector('#faQbo').value.trim() || null }]).select('id').single();
    if(error){ wrap.querySelector('#faErr').textContent = friendlyError(error).message; return; }
    FIN.bank.account = data ? String(data.id) : ''; recordsToast('Account added'); if(typeof closeFormSheet === 'function') closeFormSheet(); finBank();
  };
}
// read the file, show what Relay understood (and the columns, for a CSV), then import
async function finBankImport(file){
  const box = document.getElementById('fbImport'); if(!box) return;
  const accts = FIN.bank.accounts || [];
  if(!accts.length){ relayNotice('Add the bank or card account first (+ Account).', { kind: 'info' }); return; }
  if(file.size > 5 * 1024 * 1024){ relayNotice('That file is over 5 MB. Download a shorter period.', { kind: 'error' }); return; }
  const text = await file.text();
  let acct = accts.find(a => String(a.id) === String(FIN.bank.account)) || (accts.length === 1 ? accts[0] : null);
  let res = fbRead(text, acct && acct.layout);
  const draw = () => {
    const L = res.layout, opt = (sel, none) => (none ? `<option value="-1"${sel === -1 ? ' selected' : ''}>${none}</option>` : '') + (L ? L.names : []).map((n, i) => `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(n || 'Column ' + (i + 1))}</option>`).join('');
    box.innerHTML = `<section class="ro-sec fb-import"><h4>Import ${esc(file.name)}</h4>
      <div class="fin-ctl"><label>Into <select id="fiAcct">${accts.map(a => `<option value="${a.id}"${acct && acct.id === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}${acct ? '' : '<option value="" selected>Choose…</option>'}</select></label></div>
      ${res.kind === 'ofx' ? '<p class="meta">An OFX / QFX file: no columns to match.</p>' : `<p class="meta">${res.remembered ? 'Using the columns you chose last time for this account.' : 'Check that Relay read the columns right. It remembers them for this account.'}</p>
      <div class="fin-ctl fb-map"><label>Date <select data-map="date">${opt(L.date)}</select></label>
        <label>Description <select data-map="desc">${opt(L.desc)}</select></label>
        <label>Amount <select data-map="amount">${opt(L.amount, 'Two columns (money out / money in)')}</select></label>
        ${L.amount < 0 ? `<label>Money out <select data-map="debit">${opt(L.debit, '—')}</select></label><label>Money in <select data-map="credit">${opt(L.credit, '—')}</select></label>`
          : `<label>Money out is shown <select data-map="sign"><option value="normal"${L.sign === 'normal' ? ' selected' : ''}>with a minus (−50.00)</option><option value="flip"${L.sign === 'flip' ? ' selected' : ''}>as a plus (50.00)</option></select></label>`}
        <label>Dates <select data-map="date_order"><option value="mdy"${L.date_order === 'mdy' ? ' selected' : ''}>month/day/year</option><option value="dmy"${L.date_order === 'dmy' ? ' selected' : ''}>day/month/year</option><option value="ymd"${L.date_order === 'ymd' ? ' selected' : ''}>year-month-day</option></select></label></div>`}
      <table class="fin-table"><thead><tr><th>Date</th><th>Description</th><th class="num">Amount</th></tr></thead>
        <tbody>${res.rows.slice(0, 6).map(x => `<tr><td>${esc(fmtDate(x.posted_on))}</td><td>${esc(x.description)}</td><td class="num ${x.amount < 0 ? '' : 'pos'}">${finMoney(x.amount)}</td></tr>`).join('') || '<tr><td colspan="3" class="meta">No lines could be read. Check the columns above.</td></tr>'}</tbody></table>
      <p class="meta">${relayFmt('{n} lines read', { n: res.rows.length })}${res.unreadable ? ' · ' + relayFmt('{n} lines left out (totals, balances or unreadable)', { n: res.unreadable }) : ''}. Money out is shown with a minus.</p>
      <p class="form-error" id="fiErr" role="alert"></p>
      <div class="insp-footer est-actions"><button type="button" class="btn-primary" id="fiGo"${res.rows.length ? '' : ' disabled'}>${relayFmt('Import {n} lines', { n: res.rows.length })}</button><button type="button" class="ghost-btn" id="fiCancel">Cancel</button></div></section>`;
    box.querySelector('#fiAcct').onchange = (e) => { acct = accts.find(a => String(a.id) === e.target.value) || null; res = fbRead(text, acct && acct.layout); draw(); };
    box.querySelectorAll('[data-map]').forEach(sel => sel.onchange = () => {
      const k = sel.dataset.map, v = ['sign', 'date_order'].includes(k) ? sel.value : Number(sel.value);
      const L2 = Object.assign({}, res.layout, { [k]: v });
      if(k === 'amount' && v === -1 && L2.debit < 0){ L2.debit = 0; L2.credit = 0; }
      const r2 = fbCsvLines(res.raw, L2); res = Object.assign({}, res, { layout: L2, rows: r2.rows, unreadable: r2.skipped, remembered: false }); draw();
    });
    box.querySelector('#fiCancel').onclick = () => { box.innerHTML = ''; };
    box.querySelector('#fiGo').onclick = async () => {
      if(!acct){ box.querySelector('#fiErr').textContent = 'Choose the account this statement is from.'; return; }
      const btn = box.querySelector('#fiGo'); btn.disabled = true;
      if(res.kind === 'csv' && res.layout){ const L = Object.assign({}, res.layout); delete L.header_row;
        await sb.from('bank_accounts').update({ layout: L }).eq('id', acct.id); }
      const { data, error } = await sb.rpc('import_bank_lines', { p_account: acct.id, p_file_name: file.name, p_lines: res.rows });
      btn.disabled = false;
      if(error){ box.querySelector('#fiErr').textContent = friendlyError(error).message; return; }
      box.innerHTML = `<p class="auth-banner ok">${esc(relayFmt('{n} new lines', { n: data.new }))}${data.skipped ? ' · ' + esc(relayFmt('{n} already imported, skipped', { n: data.skipped })) : ''}${data.money_in ? ' · ' + esc(relayFmt('{n} money in, set aside', { n: data.money_in })) : ''}${data.unreadable ? ' · ' + esc(relayFmt('{n} could not be read', { n: data.unreadable })) : ''}</p>`;
      FIN.bank.account = String(acct.id); FIN.bank.tab = 'review';
      setTimeout(() => finBank(), 1200);
    };
  };
  draw();
}
async function finBankLines(){
  const box = document.getElementById('fbLines'); if(!box) return;
  const st = FIN.bank, cats = (FIN.open.categories || []).filter(c => !c.hidden && !['other_income'].includes(c.grp));
  let q = sb.from('bank_lines').select('id, account_id, posted_on, description, amount, check_no, status, exclude_reason, suggested_category_id, suggested_payee, expense_id')
    .eq('org_id', session.orgId).eq('status', st.tab).order('posted_on', { ascending: false }).order('id', { ascending: false }).limit(500);
  if(st.account) q = q.eq('account_id', Number(st.account));
  const { data, error } = await q;
  if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  const rows = data || [];
  if(!rows.length){ box.innerHTML = `<p class="meta">${st.tab === 'review' ? 'Nothing waiting for review.' : 'None.'}</p>`; return; }
  const acctName = id => ((FIN.bank.accounts || []).find(a => a.id === id) || {}).name || '';
  if(st.tab !== 'review'){
    box.innerHTML = `<table class="fin-table"><thead><tr><th>Date</th><th>Description</th><th>${st.tab === 'excluded' ? 'Why' : 'Expense'}</th><th class="num">Amount</th><th></th></tr></thead><tbody>${rows.map(x => `<tr>
      <td>${esc(fmtDate(x.posted_on))}</td><td>${esc(x.description)}<div class="meta">${esc(acctName(x.account_id))}</div></td>
      <td>${st.tab === 'excluded' ? esc(x.exclude_reason || '') : (x.expense_id ? `<button type="button" class="text-btn" data-fbexp="${x.expense_id}">Open</button>` : '')}</td>
      <td class="num">${finMoney(x.amount)}</td><td><button type="button" class="text-btn" data-fbundo="${x.id}">Undo</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-fbexp]').forEach(b => b.onclick = () => finExpenseForm(Number(b.dataset.fbexp)));
    box.querySelectorAll('[data-fbundo]').forEach(b => b.onclick = async () => {
      if(st.tab === 'added' && !(await relayConfirm({ message: 'Undo? The expense this line added is deleted, and the line goes back to "For review".', confirmText: 'Undo' }))) return;
      const { error: e } = await sb.rpc('bank_line_undo', { p_line: Number(b.dataset.fbundo) });
      if(e){ relayFail(e, 'Could not undo'); return; } finBank(); });
    return;
  }
  box.innerHTML = `<div class="fb-bulk"><button type="button" class="ghost-btn" id="fbAddAll">Add all lines that have a category</button></div>
    ${rows.map(x => `<div class="fb-line" data-lid="${x.id}"><div class="fb-line-top"><span class="fb-date">${esc(fmtDate(x.posted_on))}</span><b class="fb-desc">${esc(x.description)}</b><b class="num">${finMoney(x.amount)}</b></div>
      <div class="fb-line-acts"><select class="fb-cat" aria-label="Category"><option value="">Category…</option>${cats.map(c => `<option value="${c.id}"${x.suggested_category_id === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <input class="fb-payee" maxlength="120" value="${esc(x.suggested_payee || '')}" aria-label="Payee">
        <button type="button" class="btn-primary fb-add">Add</button><button type="button" class="ghost-btn fb-match">Match…</button><button type="button" class="ghost-btn fb-excl">Exclude…</button>
        <label class="fb-rule"><input type="checkbox" class="fb-rule-on"> Always for <input class="fb-rule-text" maxlength="80" value="${esc(finKeyword(x.description))}" aria-label="Words for the rule"></label></div>
      <div class="fb-cands"></div></div>`).join('')}`;
  const ruleOf = (el) => el.querySelector('.fb-rule-on').checked ? el.querySelector('.fb-rule-text').value.trim() : null;
  const add = async (el, quiet) => {
    const cat = el.querySelector('.fb-cat').value; if(!cat){ if(!quiet) relayNotice('Choose a category first.', { kind: 'info' }); return false; }
    const { error: e } = await sb.rpc('bank_line_add', { p_line: Number(el.dataset.lid), p_category: Number(cat), p_payee: el.querySelector('.fb-payee').value.trim() || null, p_rule_contains: ruleOf(el) });
    if(e){ relayFail(e, 'Could not add it'); return false; } return true;
  };
  box.querySelectorAll('.fb-line').forEach(el => {
    el.querySelector('.fb-add').onclick = async () => { if(await add(el)){ recordsToast('Added as an expense'); finBank(); } };
    el.querySelector('.fb-excl').onclick = async () => {
      const why = await relayAsk({ title: 'Exclude this line?', message: 'It will not be an expense. For example a transfer between your accounts, an owner draw, or a card payment.', label: 'Why', placeholder: 'e.g. Transfer to savings', confirmText: 'Exclude', minLength: 2 });
      if(!why) return;
      const { error: e } = await sb.rpc('bank_line_exclude', { p_line: Number(el.dataset.lid), p_reason: why, p_rule_contains: ruleOf(el) });
      if(e){ relayFail(e, 'Could not exclude it'); return; } recordsToast('Excluded'); finBank();
    };
    el.querySelector('.fb-match').onclick = async () => {
      const cb = el.querySelector('.fb-cands');
      const { data: c, error: e } = await sb.rpc('bank_line_candidates', { p_line: Number(el.dataset.lid) });
      if(e){ relayFail(e, 'Could not look for matches'); return; }
      cb.innerHTML = (c || []).length ? (c || []).map(m => `<div class="ro-inv"><span>${esc(fmtDate(m.date))}</span><span>${esc(m.payee)}</span><b>${finMoney(m.total)}</b><button type="button" class="text-btn" data-fbm="${m.id}">Match</button></div>`).join('')
        : '<p class="meta">No expense with the same amount within 10 days. Add it instead.</p>';
      cb.querySelectorAll('[data-fbm]').forEach(b => b.onclick = async () => {
        const { error: e2 } = await sb.rpc('bank_line_match', { p_line: Number(el.dataset.lid), p_expense: Number(b.dataset.fbm) });
        if(e2){ relayFail(e2, 'Could not match it'); return; } recordsToast('Matched'); finBank(); });
    };
  });
  document.getElementById('fbAddAll').onclick = async () => {
    const ready = [...box.querySelectorAll('.fb-line')].filter(el => el.querySelector('.fb-cat').value);
    if(!ready.length){ relayNotice('Choose a category on the lines first.', { kind: 'info' }); return; }
    if(!(await relayConfirm({ message: relayFmt('Add {n} lines as expenses, each with the category shown?', { n: ready.length }), confirmText: 'Add them' }))) return;
    let n = 0; for(const el of ready){ if(await add(el, true)) n++; }
    recordsToast(relayFmt('{n} added', { n })); finBank();
  };
}
async function finBankRules(){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  const draw = async () => {
    const { data } = await sb.from('bank_rules').select('*').eq('org_id', session.orgId).order('contains');
    wrap.innerHTML = `<p class="meta">A rule fills in new lines that contain its words. Make one from a line with "Always for…", or here.</p>
      ${(data || []).map(r => `<div class="ro-inv"><b>${esc(r.contains)}</b><span>${r.action === 'exclude' ? 'Excluded' : esc(finCatName(r.category_id))}${r.payee ? ' · ' + esc(r.payee) : ''}</span><span class="meta">${relayFmt('used {n} times', { n: r.times_used })}</span><button type="button" class="text-btn danger" data-rdel="${r.id}">Delete</button></div>`).join('') || '<p class="meta">No rules yet.</p>'}
      <h5 class="fin-h">New rule</h5><div class="fin-ctl"><label>Contains <input id="frbText" maxlength="80" placeholder="e.g. SHELL"></label>
        <label>Then <select id="frbCat"><option value="exclude">Exclude</option>${(FIN.open.categories || []).filter(c => !c.hidden).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
        <button type="button" class="btn-primary" id="frbAdd">Add rule</button></div><p class="form-error" id="frbErr" role="alert"></p>`;
    wrap.querySelectorAll('[data-rdel]').forEach(b => b.onclick = async () => { const { error } = await sb.from('bank_rules').delete().eq('id', Number(b.dataset.rdel)); if(error) relayFail(error, 'Could not delete the rule'); draw(); });
    wrap.querySelector('#frbAdd').onclick = async () => {
      const t = wrap.querySelector('#frbText').value.trim(), c = wrap.querySelector('#frbCat').value;
      if(t.length < 2){ wrap.querySelector('#frbErr').textContent = 'Type at least 2 letters to look for.'; return; }
      const { error } = await sb.from('bank_rules').insert([{ org_id: session.orgId, contains: t, action: c === 'exclude' ? 'exclude' : 'category', category_id: c === 'exclude' ? null : Number(c) }]);
      if(error){ wrap.querySelector('#frbErr').textContent = friendlyError(error).message; return; } draw();
    };
  };
  if(typeof openFormSheet === 'function') openFormSheet('Bank rules', [wrap]);
  draw();
}

// ---------------- QuickBooks Online file (v2 feature 10b) ----------------
// A journal-entry CSV in QuickBooks Online's own import layout (Journal No., Journal Date, Account Name, Debits, Credits,
// Description, Name): per month, one entry for income (and sales tax), one for the cost of jobs, one for running costs.
// Each entry balances. The account names: each category's own (Categories), and these for Relay's own lines.
const FIN_QBO_KEYS = [['bank', 'Bank account money goes in and out of', 'Checking'], ['receivable', 'Money owed by customers (when invoiced)', 'Relay Receivables'],
  ['labor', 'Labor income', 'Repair Income:Labor'], ['parts', 'Parts income', 'Repair Income:Parts'], ['fees', 'Fees and shop supplies income', 'Repair Income:Fees'],
  ['mileage', 'Mileage income', 'Repair Income:Mileage'], ['discount', 'Discounts given', 'Discounts Given'], ['writeoff', 'Write-offs (bad debt)', 'Bad Debts'],
  ['sales_tax', 'Sales tax collected', 'Sales Tax Payable'], ['parts_cost', 'Parts cost (cost of goods sold)', 'Cost of Goods Sold:Parts'],
  ['inventory', 'Parts stock (inventory)', 'Inventory Asset'], ['mech_pay', 'Mechanic pay (cost of goods sold)', 'Cost of Goods Sold:Mechanic Pay'],
  ['mech_pay_owed', 'Mechanic pay owed', 'Payroll Liabilities'], ['wages', 'Office wages', 'Payroll Expenses:Wages'], ['relay_fee', 'Relay subscription', 'Software']];
function finQboMap(){ const m = ((FIN.open && FIN.open.settings) || {}).qbo_map || {}; return Object.fromEntries(FIN_QBO_KEYS.map(([k, , d]) => [k, (m[k] || '').trim() || d])); }
// rows of the CSV from a P&L by month and the sales tax by month (pure: tested in t_finance.js)
function finQboRows(pnl, tax, basis, cats, map, range){
  const rows = [['Journal No.', 'Journal Date', 'Account Name', 'Debits', 'Credits', 'Description', 'Name']];
  const months = ((pnl && pnl.cols) || []).filter(c => c !== 'total').sort();
  const catOf = line => cats.find(c => 'cat:' + c.id === line);
  const acct = line => { const c = catOf(line); if(c) return (c.qbo_account || '').trim() || c.name; return map[line] || line; };
  const r2 = n => Math.round(n * 100) / 100, money = n => n ? r2(Math.abs(n)).toFixed(2) : '';
  const lastDay = m => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm, 0)).toISOString().slice(0, 10); return range && range.to < d ? range.to : d; };
  const usDate = ymd => { const [y, m, d] = ymd.split('-'); return `${m}/${d}/${y}`; };
  const unmapped = new Set();
  months.forEach(m => {
    const v = l => Number(((l.values || {})[m]) || 0), lines = (pnl.lines || []).filter(l => Math.abs(v(l)) > 0.004);
    const entry = (no, desc, legs, balanceAcct) => {   // legs: [account, signed debit (+) or credit (−)]
      let net = 0; const out = [];
      legs.forEach(([a, amt]) => { amt = r2(amt); if(!amt) return; net = r2(net + amt); out.push([a, amt]); });
      if(!out.length) return;
      if(Math.abs(net) > 0.004) out.push([balanceAcct, -net]);
      out.forEach(([a, amt]) => rows.push([`RELAY-${m}-${no}`, usDate(lastDay(m)), a, amt > 0 ? money(amt) : '', amt < 0 ? money(amt) : '', `${desc} ${m} (Relay, ${basis === 'accrual' ? 'when invoiced' : 'when paid'})`, '']));
    };
    const legs1 = [];
    lines.filter(l => l.section === 'income').forEach(l => legs1.push([acct(l.line), -v(l)]));   // income is a credit; discounts and write-offs (negative) become debits
    lines.filter(l => l.section === 'other_income').forEach(l => { if(catOf(l.line) && !catOf(l.line).qbo_account) unmapped.add(catOf(l.line).name); legs1.push([acct(l.line), -v(l)]); });
    const t = ((tax && tax.months) || []).find(x => x.month === m); if(t && Number(t.tax)) legs1.push([map.sales_tax, -Number(t.tax)]);
    entry(1, 'Income', legs1, basis === 'accrual' ? map.receivable : map.bank);
    const legs2 = [];
    lines.filter(l => l.section === 'cogs' && l.line === 'parts_cost').forEach(l => { legs2.push([map.parts_cost, v(l)]); legs2.push([map.inventory, -v(l)]); });
    lines.filter(l => l.section === 'cogs' && l.line === 'mech_pay').forEach(l => { legs2.push([map.mech_pay, v(l)]); legs2.push([map.mech_pay_owed, -v(l)]); });
    entry(2, 'Cost of jobs', legs2, map.bank);
    const legs3 = [];
    lines.filter(l => (l.section === 'opex' || l.section === 'other_expense' || (l.section === 'cogs' && /^cat:/.test(l.line)))).forEach(l => {
      const c = catOf(l.line); if(c && !c.qbo_account) unmapped.add(c.name); legs3.push([acct(l.line), v(l)]); });
    entry(3, 'Running costs', legs3, map.bank);
  });
  return { rows, unmapped: [...unmapped], entries: new Set(rows.slice(1).map(r => r[0])).size };
}
async function finQboFile(r){
  const [p, t] = await Promise.all([sb.rpc('finance_pnl', { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: null, p_cols: 'month' }),
                                    sb.rpc('finance_sales_tax', { p_from: r.from, p_to: r.to, p_basis: FIN.basis, p_location: null })]);
  if(p.error || t.error){ relayFail(p.error || t.error, 'Could not make the QuickBooks file'); return; }
  const out = finQboRows(p.data, t.data, FIN.basis, FIN.open.categories || [], finQboMap(), r);
  if(out.rows.length < 2){ relayNotice('Nothing to send to QuickBooks in these dates.', { kind: 'info' }); return; }
  if(typeof downloadCsv === 'function') downloadCsv(`relay-quickbooks-journal-${r.from}-to-${r.to}.csv`, out.rows);
  relayNotice(relayFmt('QuickBooks file ready: {n} journal entries.', { n: out.entries }) + ' In QuickBooks Online: Settings → Import data → Journal entries. Check the account names exist there first.'
    + (out.unmapped.length ? ' ' + relayFmt('These categories have no QuickBooks account yet, so their own name is used: {c}.', { c: out.unmapped.join(', ') }) : ''), { kind: 'info' });
}

// ---------------- The accountant (v2 feature 10c, migration 0077) ----------------
// The owner invites their accountant by email (Finance → Accountant) and can remove access at any time. The accountant
// signs in to Finance and to the shop's invoices and payments, and nothing else (the database enforces it). Every change
// and every email they send is in the change log under their name.
const ACC_STATUS = { invited: ['waiting', 'Invitation sent'], active: ['arrived', 'Has access'], removed: ['cancelled', 'Access removed'] };
async function finAccountant(){
  const out = finOut(); out.innerHTML = typeof skelRows === 'function' ? skelRows(3) : '';
  const { data, error } = await sb.rpc('shop_accountants_list');
  if(FIN.view !== 'accountant') return;
  if(error){ finErr(error); return; }
  const rows = data || [];
  out.innerHTML = `<p class="meta">Your accountant can work in Finance (expenses, bank lines, wages, categories, reports, the QuickBooks file) and on your invoices and payments: correct invoices, record or remove payments, write off, refund, credit notes, and email invoices, receipts and reminders to customers in your shop's name. They never see work orders, parts and inventory, your team, settings or the AI phone line, and never send estimates. Everything they change or send is in the change log under their name.</p>
    <div class="fin-ctl acc-invite"><div class="field"><label for="accEmail">Accountant's email</label><input type="email" id="accEmail" maxlength="254" autocomplete="off" placeholder="books@yourcpa.com"></div>
      <div class="field"><label for="accName">Name (optional)</label><input id="accName" maxlength="120" placeholder="Cathy at Main St CPA"></div>
      <button type="button" class="btn-primary" id="accInvite">Invite</button></div>
    <div id="accLink"></div>
    <table class="fin-table"><thead><tr><th>Accountant</th><th>Status</th><th>Since</th><th></th></tr></thead>
      <tbody>${rows.map(a => { const [cls, label] = ACC_STATUS[a.status] || ['pending', a.status];
        return `<tr data-acc="${a.id}"><td><b>${esc(a.name || a.email)}</b>${a.name ? `<div class="meta">${esc(a.email)}</div>` : ''}</td>
          <td><span class="badge ${cls}"><span class="bd"></span>${esc(label)}</span></td>
          <td>${esc(fmtDate(a.status === 'removed' ? a.removed_at : a.status === 'active' ? a.accepted_at : a.invited_at))}</td>
          <td class="cw-acts">${a.status === 'invited' ? `<button type="button" class="text-btn" data-accresend="${a.id}">Send again</button>` : ''}${a.status !== 'removed' ? `<button type="button" class="text-btn danger" data-accremove="${a.id}">Remove access</button>` : ''}</td></tr>`; }).join('')
        || '<tr><td colspan="4" class="meta">No accountant yet.</td></tr>'}</tbody></table>`;
  const showLink = (link, email) => { const box = document.getElementById('accLink'); if(!box || !link) return;
    box.innerHTML = `<div class="auth-banner ok acc-link"><b>${esc(relayFmt('Invitation sent to {e}.', { e: email }))}</b> ${esc('If it does not arrive, send them this link yourself:')}
      <input type="text" readonly value="${esc(link)}" aria-label="Invitation link" class="acc-link-input"><button type="button" class="ghost-btn" id="accCopy">Copy link</button></div>`;
    document.getElementById('accCopy').onclick = async () => { try { await navigator.clipboard.writeText(link); recordsToast('Link copied'); } catch(_){ const i = box.querySelector('input'); i.select(); } }; };
  document.getElementById('accInvite').onclick = async () => {
    const email = document.getElementById('accEmail').value.trim(), name = document.getElementById('accName').value.trim();
    if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)){ relayNotice('Enter your accountant\'s email address.', { kind: 'error' }); return; }
    const btn = document.getElementById('accInvite'); btn.disabled = true;
    const { data: r, error: e } = await sb.rpc('invite_accountant', { p_email: email, p_name: name || null });
    btn.disabled = false;
    if(e){ relayFail(e, 'Could not invite'); return; }
    await finAccountant(); showLink(r && r.link, email.toLowerCase());
  };
  out.querySelectorAll('[data-accresend]').forEach(b => b.onclick = async () => {
    const { data: r, error: e } = await sb.rpc('resend_accountant_invite', { p_id: Number(b.dataset.accresend) });
    if(e){ relayFail(e, 'Could not send it again'); return; }
    const a = rows.find(x => x.id === Number(b.dataset.accresend)); showLink(r && r.link, a ? a.email : '');
  });
  out.querySelectorAll('[data-accremove]').forEach(b => b.onclick = async () => {
    const a = rows.find(x => x.id === Number(b.dataset.accremove)) || {};
    if(!(await relayConfirm({ message: relayFmt('Remove access for {who}? They can no longer open your Finance, invoices or payments. Everything they did stays in the change log.', { who: a.name || a.email || '' }), danger: true, confirmText: 'Remove access' }))) return;
    const { error: e } = await sb.rpc('remove_accountant', { p_id: Number(b.dataset.accremove) });
    if(e){ relayFail(e, 'Could not remove access'); return; }
    recordsToast('Access removed'); finAccountant();
  });
}

// ---- the accountant's side: the invitation link, making the login, and the app with Finance and invoices only ----
const ACC_KEY = 'relay.acct.invite', ACC_NAME_KEY = 'relay.acct.name';
function accGet(k){ try { return localStorage.getItem(k) || null; } catch(_){ return null; } }
function accSet(k, v){ try { if(v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch(_){} }
function accTokenFromUrl(){ try { const v = new URLSearchParams(location.search).get('accountant'); return /^[0-9a-f]{32,64}$/.test(v || '') ? v : null; } catch(_){ return null; } }

// the sign-in page, turned into "make your accountant login" for the invited email
async function accShowInvite(token){
  const card = document.querySelector('#authView .auth-card'); if(!card) return;
  if(typeof showPublicView === 'function') showPublicView('signin');
  const { data: inv } = await sb.rpc('accountant_invite_info', { p_token: token });
  let box = document.getElementById('accInvitePanel');
  if(!box){ box = document.createElement('div'); box.id = 'accInvitePanel'; card.appendChild(box); }
  const hideRest = (on) => { card.querySelectorAll('.auth-tabs, #loginForm, #signupForm, #completeProfileForm, #checkEmailPanel').forEach(el => el.classList.toggle('acc-hidden', on)); box.classList.toggle('hidden', !on); };
  const back = () => { hideRest(false); if(typeof showAuthForm === 'function') showAuthForm('login'); };
  const tt = document.getElementById('authTitle'), ts = document.getElementById('authSub');
  hideRest(true);
  if(!inv){
    accSet(ACC_KEY, null);
    if(tt) tt.textContent = 'This invitation has ended';
    if(ts) ts.textContent = 'Ask the shop owner to invite you again from Finance → Accountant.';
    box.innerHTML = '<button type="button" class="auth-outline" id="accBack">Go to sign in</button>';
    document.getElementById('accBack').onclick = back; return;
  }
  if(tt) tt.textContent = 'Your accountant login';
  if(ts) ts.textContent = relayFmt('{shop} invited you to their books in Relay: Finance, invoices and payments.', { shop: inv.shop });
  box.innerHTML = `<div class="field"><label for="accSuEmail">Email</label><input type="email" id="accSuEmail" value="${esc(inv.email)}" readonly></div>
    <div class="field"><label for="accSuName">Your name</label><input id="accSuName" maxlength="120" autocomplete="name" value="${esc(inv.name || '')}"></div>
    <div class="field"><label for="accSuPass">Choose a password (8 or more characters)</label><input type="password" id="accSuPass" autocomplete="new-password" minlength="8"></div>
    <p class="form-error" id="accSuErr" role="alert"></p>
    <button class="auth-submit" id="accSuBtn">Make my login</button>
    <div class="auth-switch"><span>Already have a Relay accountant login (for another shop)?</span><button type="button" class="auth-outline" id="accHaveLogin">Log in</button></div>`;
  document.getElementById('accHaveLogin').onclick = () => { back(); const le = document.getElementById('loginEmail'); if(le) le.value = inv.email; };   // the invitation is taken when they sign in
  document.getElementById('accSuBtn').onclick = async () => {
    const err = document.getElementById('accSuErr'), btn = document.getElementById('accSuBtn');
    const name = document.getElementById('accSuName').value.trim(), pass = document.getElementById('accSuPass').value;
    err.textContent = '';
    if(!name){ err.textContent = 'Enter your name.'; return; }
    if(pass.length < 8){ err.textContent = 'The password needs 8 or more characters.'; return; }
    btn.disabled = true; accSet(ACC_KEY, token); accSet(ACC_NAME_KEY, name);
    const { data: r, error } = await sb.auth.signUp({ email: inv.email, password: pass, options: {
      emailRedirectTo: location.origin + '/?accountant=' + token, data: { relay_accountant_invite: token, name } } });
    btn.disabled = false;
    if(error){
      err.textContent = /registered|exists/i.test(error.message || '') ? 'This email already has a Relay login. Use "Log in" below; the invitation is taken when you sign in.' : error.message;
      return;
    }
    if(r && r.session && r.user){ if(typeof appEntered === 'undefined' || !appEntered) onAuthed(r.user.id); return; }   // "Confirm email" is off
    if(tt) tt.textContent = 'Check your email';
    if(ts) ts.textContent = relayFmt('We sent a link to {e}. Open it to finish your login.', { e: inv.email });
    box.innerHTML = '';
  };
}

// called by sign-in (script.js onAuthed) before anything else: takes a waiting invitation
async function accBeforeProfile(userId, profile){
  const token = accGet(ACC_KEY), name = accGet(ACC_NAME_KEY);
  if(!token) return profile;   // (on another device the invitation comes with the account: accAcceptFromAccount)
  accSet(ACC_KEY, null); accSet(ACC_NAME_KEY, null);
  if(profile && profile.role !== 'accountant'){
    relayNotice('This invitation is for an accountant login. You are signed in with another Relay login: sign out, then open the invitation link again.', { kind: 'error' });
    return profile;
  }
  const { error } = await sb.rpc('accept_accountant_invite', { p_token: token, p_name: name || null });
  if(error){ relayNotice(friendlyError(error).message, { kind: 'error' }); return profile; }
  return (await fetchMyProfile(userId)) || profile;
}

// sign-in found no profile, and the account carries an invitation (the email was confirmed on another device)
async function accAcceptFromAccount(token, name){
  const { error } = await sb.rpc('accept_accountant_invite', { p_token: token, p_name: name || null });
  return error ? { error: friendlyError(error).message } : { made: true };
}

// the shop the accountant works on (their login itself belongs to no shop)
async function accPrepareSession(){
  const { data } = await sb.rpc('accountant_me');
  const me = data || { shops: [], current: null };
  session.accShops = me.shops || [];
  session.orgId = me.current || null;
  const cur = session.accShops.find(s => s.org_id === me.current);
  session.orgName = cur ? cur.name : null;
  session.orgStatus = 'approved';
}

// the app for the accountant: the shop screens, with Finance and Estimates & invoices only
const ACC_TABS = ['shop-finance', 'shop-invoices', 'shop-messages'];   // Messages: customers' replies (v2 feature 11)
function accEnter(){
  const view = document.getElementById('shopView'); if(!view) return;
  view.classList.remove('hidden'); view.classList.add('acc-mode');
  view.querySelectorAll('.dash-tab[data-target]').forEach(t => t.classList.toggle('hidden', !ACC_TABS.includes(t.dataset.target)));
  view.querySelectorAll(':scope > .dash-panel').forEach(p => p.classList.add('hidden'));
  const i = DOC_TABS.findIndex(([k]) => k === 'estimates'); if(i >= 0) DOC_TABS.splice(i, 1);   // estimates stay with the shop
  const nb = document.getElementById('docNewBtn'); if(nb) nb.classList.add('hidden');
  const nbox = document.getElementById('docNewBox'); if(nbox) nbox.classList.add('hidden');
  if(typeof buildNav === 'function') buildNav();
  const fin = document.getElementById('finRoot');
  if(!session.orgId){
    if(fin) fin.innerHTML = '<div class="auth-banner wait"><b>No shop has given you access right now.</b> A shop owner can invite you from Finance → Accountant.</div>';
    const p = document.getElementById('shop-finance'); if(p) p.classList.remove('hidden');
    return;
  }
  const inv = document.querySelector('#shopView .dash-tab[data-target="shop-invoices"]:not(.nav-group-btn)');
  if(inv && !inv.dataset.accWired){ inv.dataset.accWired = '1'; inv.addEventListener('click', () => setTimeout(() => { if(typeof refreshDocsTable === 'function') refreshDocsTable(true); }, 0)); }
  if(typeof navOpen === 'function' && document.querySelector('[data-navgroup="finance"]')) navOpen('finance', 'shop-finance');
  else { const t = document.querySelector('#shopView .dash-tab[data-target="shop-finance"]'); if(t) t.click(); }
  finInit();
}
// an accountant with more than one shop picks which one to work on (Finance shows the picker)
function accShopPicker(){
  if(!finIsAccountant() || !(session.accShops || []).length || session.accShops.length < 2) return '';
  return `<label class="acc-shop">Shop <select id="accShop">${session.accShops.map(s => `<option value="${esc(s.org_id)}"${s.org_id === session.orgId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
}
document.addEventListener('change', async (e) => {
  if(!e.target || e.target.id !== 'accShop') return;
  const { error } = await sb.rpc('accountant_choose_shop', { p_org: e.target.value });
  if(error){ relayFail(error, 'Could not switch'); return; }
  accReload();   // every screen starts again with the other shop
});
function accReload(){ location.reload(); }

// an invitation link opened: keep the token (out of the address bar) and show the login screen for it
(function accBoot(){
  const t = accTokenFromUrl(); if(!t) return;
  accSet(ACC_KEY, t);
  try { const u = new URL(location.href); u.searchParams.delete('accountant'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); } catch(_){}
  if(typeof sb === 'undefined' || !sb) return;
  sb.auth.getSession().then(({ data }) => { if(!(data && data.session)) accShowInvite(t); }).catch(() => {});   // signed in already: sign-in takes it (accBeforeProfile)
})();
