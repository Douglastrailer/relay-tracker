// ============================================================
// RelayFleet — v2 feature 4 (migration 0070): mechanic labor and pay, private to the shop office.
//  - On every invoice, a private box "Who did the work": the mechanics (filled in from the work order: its mechanic and
//    anyone who ran a labor timer), hours worked (their timer), hours to pay, pay rate, amount. Never on the invoice,
//    the PDF, the fleet portal or a mechanic's phone; the database refuses it to everyone but the owner and office.
//  - An invoice with nobody on it asks "Which mechanic worked on this job?" (the send checklist asks too).
//  - Reports → Mechanic pay: totals per mechanic for the dates chosen, every invoice, warnings, drafts "not counted yet",
//    CSV, a pay statement per mechanic, and each mechanic's normal pay rate.
// Douglas, 25 Nov: pay is never locked (every change is logged); sent and paid invoices count, drafts do not.
// ============================================================
const MP = { team: null };
const mpH = h => h == null ? '—' : (Math.round(Number(h) * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' h';
const mpMoney = n => n == null ? '—' : '$' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function mpCan(){ return !!session && session.role === 'shop' && (typeof can !== 'function' || can('billing')); }
async function mpTeam(){
  if(MP.team) return MP.team;
  const { data } = await sb.from('profiles').select('id, name, role, active').eq('org_id', session.orgId).eq('role', 'mechanic').order('name');
  MP.team = (data || []).filter(p => p.active !== false);
  return MP.team;
}
// true when the invoice says who did the work (mechanics, or "None")
async function invoiceLaborAsked(invoiceId){
  const { data, error } = await sb.rpc('invoice_labor', { p_invoice: invoiceId });
  if(error || !data) return true;   // never block sending because the pay box could not be read
  return !!data.asked;
}

// ---------- the private box on an invoice ----------
async function loadInvoiceLabor(doc){
  const box = document.getElementById('estLabor');
  if(!box || doc.kind !== 'invoice' || !mpCan()) return;
  const [{ data, error }, team] = await Promise.all([sb.rpc('invoice_labor', { p_invoice: doc.id }), mpTeam()]);
  if(typeof estCurrent !== 'undefined' && estCurrent && estCurrent.doc.id !== doc.id) return;   // the editor moved on
  if(error || !data){ box.innerHTML = ''; return; }
  const st = { none: !!data.no_mechanic, note: data.note || '', rows: (data.mechanics || []).map(m => ({ id: m.mechanic_id, name: m.name, worked: m.worked_hours,
    hours: m.pay_hours_set ? m.pay_hours : '', hoursDefault: m.pay_hours, rate: m.rate_is_custom ? m.pay_rate : '', rateDefault: m.mechanic_rate })) };
  const draw = () => {
    const amount = r => { const h = r.hours === '' ? Number(r.hoursDefault || 0) : Number(r.hours); const rt = r.rate === '' ? r.rateDefault : Number(r.rate); return rt == null ? null : Math.round(h * rt * 100) / 100; };
    const total = st.rows.reduce((t, r) => t + (amount(r) || 0), 0);
    const free = team.filter(m => !st.rows.some(r => r.id === m.id));
    box.innerHTML = `<section class="ro-sec mp-box"><h4>Who did the work · Pay</h4>
      <p class="meta mp-private">Only the office can see this. It is never on the invoice, the PDF or a mechanic's phone.</p>
      ${!st.rows.length && !st.none ? `<div class="auth-banner warn mp-ask" id="laborPick" tabindex="-1"><b>Which mechanic worked on this job?</b>
        <select id="mpPick" aria-label="Mechanic"><option value="">Choose…</option>${team.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}<option value="none">None</option></select></div>` : ''}
      ${st.none ? '<p><b>No mechanic</b> on this invoice. <button type="button" class="text-btn" id="mpUndoNone">Choose a mechanic</button></p>' : ''}
      ${st.rows.length ? `<div class="mp-head meta"><span>Hours billed on the invoice: <b>${mpH(data.billed_hours)}</b></span></div>
        <div class="mp-rows">${st.rows.map((r, i) => `<div class="mp-row" data-mi="${i}"><b class="mp-name">${esc(r.name)}</b>
          <span class="meta">Worked ${mpH(r.worked)}</span>
          <label class="mp-f">Hours to pay<input type="number" class="mp-hours" min="0" max="999" step="0.25" inputmode="decimal" value="${r.hours}" placeholder="${r.hoursDefault == null ? '' : Number(r.hoursDefault)}"></label>
          <label class="mp-f">Rate ($/h)<input type="number" class="mp-rate" min="0" max="9999" step="0.5" inputmode="decimal" value="${r.rate}" placeholder="${r.rateDefault == null ? 'no rate' : Number(r.rateDefault)}"></label>
          <b class="mp-amt">${amount(r) == null ? '<span class="neg">no rate</span>' : mpMoney(amount(r))}</b>
          <button type="button" class="text-btn danger mp-del" aria-label="Take ${esc(r.name)} off this invoice">×</button></div>`).join('')}</div>
        <div class="mp-total">Total pay <b>${mpMoney(total)}</b></div>` : ''}
      ${!st.none && st.rows.length && free.length ? `<div class="mp-add"><select id="mpAdd" aria-label="Add a mechanic"><option value="">+ Another mechanic…</option>${free.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label for="mpNote">Note for the office</label><input id="mpNote" maxlength="500" value="${esc(st.note)}" placeholder="Optional"></div>
      <p class="form-error" id="mpErr" role="alert"></p>
      <button type="button" class="ghost-btn" id="mpSave">Save pay</button></section>`;
    wire();
  };
  const read = () => {
    box.querySelectorAll('.mp-row').forEach(el => { const r = st.rows[Number(el.dataset.mi)]; r.hours = el.querySelector('.mp-hours').value; r.rate = el.querySelector('.mp-rate').value; });
    const n = document.getElementById('mpNote'); if(n) st.note = n.value;
  };
  const save = async () => {
    read();
    const err = document.getElementById('mpErr');
    const bad = st.rows.find(r => (r.hours !== '' && !(Number(r.hours) >= 0 && Number(r.hours) <= 999)) || (r.rate !== '' && !(Number(r.rate) >= 0 && Number(r.rate) <= 9999)));
    if(bad){ err.textContent = 'Hours to pay must be between 0 and 999, and the rate between 0 and 9,999.'; return false; }
    const { data: d2, error: e2 } = await sb.rpc('set_invoice_labor', { p_invoice: doc.id, p_none: st.none,
      p_mechanics: st.none ? null : st.rows.map(r => ({ mechanic_id: r.id, pay_hours: r.hours === '' ? null : Number(r.hours), pay_rate: r.rate === '' ? null : Number(r.rate) })),
      p_note: st.note.trim() || null });
    if(e2){ err.textContent = friendlyError(e2).message; return false; }
    recordsToast('Pay saved');
    if(typeof showSendChecklist === 'function') showSendChecklist([]);
    loadInvoiceLabor(doc);
    return d2;
  };
  const wire = () => {
    box.querySelectorAll('.mp-row input').forEach(el => el.addEventListener('change', () => { read(); draw(); }));
    box.querySelectorAll('.mp-del').forEach(b => b.onclick = () => { read(); st.rows.splice(Number(b.closest('.mp-row').dataset.mi), 1); draw(); });
    const pick = document.getElementById('mpPick');
    if(pick) pick.onchange = async () => {
      if(pick.value === 'none'){ st.none = true; st.rows = []; }
      else if(pick.value){ const m = team.find(x => x.id === pick.value); st.rows.push({ id: m.id, name: m.name, worked: null, hours: '', hoursDefault: data.billed_hours, rate: '', rateDefault: null }); }
      else return;
      await save();
    };
    const add = document.getElementById('mpAdd');
    if(add) add.onchange = () => { read(); const m = team.find(x => x.id === add.value); if(!m) return;
      st.rows.push({ id: m.id, name: m.name, worked: null, hours: '', hoursDefault: 0, rate: '', rateDefault: null }); draw(); };
    const un = document.getElementById('mpUndoNone');
    if(un) un.onclick = () => { st.none = false; draw(); };
    const sv = document.getElementById('mpSave'); if(sv) sv.onclick = save;   // the window may have been closed while this loaded
  };
  draw();
}

// ---------- Reports → Mechanic pay ----------
function mpYmd(d){ return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
async function openPayReport(){
  if(!mpCan()) return;
  const rg = typeof anRange === 'function' ? anRange() : null;
  const st = { from: rg ? mpYmd(rg.from) : mpYmd(new Date(Date.now() - 13 * 864e5)), to: rg ? mpYmd(new Date(rg.to.getTime() - 1)) : mpYmd(new Date()), data: null };
  const wrap = document.createElement('div'); wrap.className = 'mp-report';
  const run = async () => {
    wrap.innerHTML = `<div class="mp-dates"><label>From <input type="date" id="mpFrom" value="${st.from}"></label><label>To <input type="date" id="mpTo" value="${st.to}"></label>
      <button type="button" class="ghost-btn" id="mpShow">Show</button></div><div id="mpOut">${typeof skelRows === 'function' ? skelRows(4) : 'Loading…'}</div>`;
    document.getElementById('mpShow').onclick = () => { st.from = document.getElementById('mpFrom').value; st.to = document.getElementById('mpTo').value; run(); };
    const [{ data, error }, rates] = await Promise.all([sb.rpc('mechanic_pay_report', { p_from: st.from, p_to: st.to }), sb.rpc('mechanic_pay_rates_list')]);
    const out = document.getElementById('mpOut'); if(!out) return;
    if(error){ out.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
    st.data = data && typeof data === 'object' ? data : { rows: [], drafts: [] };   // nothing back: an empty report, never a broken page
    out.innerHTML = payReportHtml(st.data, rates.data || [], st);
    wireReport(st, rates.data || []);
  };
  if(typeof openFormSheet === 'function') openFormSheet('Mechanic pay', [wrap]); else document.body.appendChild(wrap);
  await run();
}
function payTotals(rows){
  const by = {};
  rows.filter(r => r.mechanic_id).forEach(r => { const t = by[r.mechanic_id] || (by[r.mechanic_id] = { id: r.mechanic_id, name: r.name, worked: 0, hours: 0, amount: 0, invoices: 0, noRate: 0 });
    t.worked += Number(r.worked_hours || 0); t.hours += Number(r.pay_hours || 0); t.amount += Number(r.pay_amount || 0); t.invoices++; if(r.pay_rate == null) t.noRate++; });
  return Object.values(by).sort((a, b) => b.amount - a.amount);
}
function payReportHtml(data, rates, st){
  data = data || {};
  const rows = data.rows || [], drafts = data.drafts || [];
  const tot = payTotals(rows), noMech = rows.filter(r => !r.mechanic_id && !r.no_mechanic);
  return `${noMech.length ? `<div class="auth-banner warn"><b>${noMech.length} invoice${noMech.length === 1 ? ' has' : 's have'} no mechanic yet:</b> ${noMech.map(r => `<button type="button" class="text-btn mp-open" data-inv="${r.invoice_id}">${esc(r.doc_number || '#' + r.invoice_id)}</button>`).join(' ')}</div>` : ''}
    ${tot.some(t => t.noRate) ? '<div class="auth-banner warn">Some mechanics have <b>no pay rate</b>: set it under Pay rates below.</div>' : ''}
    <table class="mp-table"><thead><tr><th>Mechanic</th><th class="num">Invoices</th><th class="num">Hours worked</th><th class="num">Hours to pay</th><th class="num">Pay</th><th></th></tr></thead>
      <tbody>${tot.map(t => `<tr><td><b>${esc(t.name)}</b></td><td class="num">${t.invoices}</td><td class="num">${mpH(t.worked)}</td><td class="num">${mpH(t.hours)}</td><td class="num"><b>${mpMoney(t.amount)}</b></td>
        <td><button type="button" class="text-btn mp-stmt" data-mech="${t.id}">Pay statement</button></td></tr>`).join('') || '<tr><td colspan="6" class="meta">No sent invoices in these dates.</td></tr>'}</tbody>
      ${tot.length ? `<tfoot><tr><td><b>Total</b></td><td></td><td class="num">${mpH(tot.reduce((a, t) => a + t.worked, 0))}</td><td class="num">${mpH(tot.reduce((a, t) => a + t.hours, 0))}</td><td class="num"><b>${mpMoney(tot.reduce((a, t) => a + t.amount, 0))}</b></td><td></td></tr></tfoot>` : ''}</table>
    <div class="mp-actions"><button type="button" class="ghost-btn" id="mpCsv">Download CSV</button></div>
    <details class="mp-detail"><summary>Every invoice (${new Set(rows.map(r => r.invoice_id)).size})</summary>
      <table class="mp-table"><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Mechanic</th><th class="num">Billed</th><th class="num">Worked</th><th class="num">To pay</th><th class="num">Rate</th><th class="num">Pay</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${fmtDate(r.date)}</td><td><button type="button" class="text-btn mp-open" data-inv="${r.invoice_id}">${esc(r.doc_number || '#' + r.invoice_id)}</button></td><td>${esc(r.customer || '')}</td>
        <td>${r.mechanic_id ? esc(r.name) : r.no_mechanic ? '<span class="meta">None</span>' : '<b class="neg">Not chosen</b>'}</td><td class="num">${mpH(r.billed_hours)}</td><td class="num">${r.mechanic_id ? mpH(r.worked_hours) : ''}</td>
        <td class="num">${r.mechanic_id ? mpH(r.pay_hours) : ''}</td><td class="num">${r.mechanic_id ? (r.pay_rate == null ? '<span class="neg">none</span>' : mpMoney(r.pay_rate)) : ''}</td><td class="num">${r.mechanic_id ? mpMoney(r.pay_amount) : ''}</td></tr>`).join('')}</tbody></table></details>
    ${drafts.length ? `<details class="mp-detail"><summary>Drafts, not counted yet (${drafts.length})</summary><p class="meta">Pay counts once an invoice is sent.</p>
      ${drafts.map(d => `<div class="ro-inv"><span>${fmtDate(d.date)}</span><button type="button" class="text-btn mp-open" data-inv="${d.invoice_id}">${esc(d.doc_number || '#' + d.invoice_id)}</button><span>${esc(d.customer || '')}</span><b>${mpMoney(d.total)}</b></div>`).join('')}</details>` : ''}
    <details class="mp-detail" id="mpRates"><summary>Pay rates (each mechanic's normal hourly pay)</summary>
      ${rates.map(r => `<div class="ro-inv mp-rate-row"><b>${esc(r.name)}</b><label>$/hour <input type="number" class="mp-rate-in" data-pid="${r.profile_id}" min="0" max="9999" step="0.5" inputmode="decimal" value="${r.hourly_rate == null ? '' : Number(r.hourly_rate)}"></label>
        <button type="button" class="text-btn" data-rsave="${r.profile_id}">Save</button></div>`).join('') || '<p class="meta">No mechanics on the team yet.</p>'}</details>`;
}
function wireReport(st, rates){
  const root = document.querySelector('.mp-report'); if(!root) return;
  root.querySelectorAll('.mp-open').forEach(b => b.onclick = () => { if(typeof closeFormSheet === 'function') closeFormSheet(); if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(b.dataset.inv)); });
  const csv = document.getElementById('mpCsv');
  if(csv) csv.onclick = () => {
    const rows = [['Date', 'Invoice', 'Customer', 'Mechanic', 'Hours billed', 'Hours worked', 'Hours to pay', 'Rate', 'Pay']]
      .concat((st.data.rows || []).map(r => [r.date, r.doc_number || r.invoice_id, r.customer || '', r.mechanic_id ? r.name : (r.no_mechanic ? 'None' : 'Not chosen'),
        r.billed_hours, r.mechanic_id ? r.worked_hours : '', r.mechanic_id ? r.pay_hours : '', r.mechanic_id ? r.pay_rate : '', r.mechanic_id ? r.pay_amount : '']));
    if(typeof downloadCsv === 'function') downloadCsv(`relay-mechanic-pay-${st.from}-to-${st.to}.csv`, rows);
  };
  root.querySelectorAll('.mp-stmt').forEach(b => b.onclick = () => printPayStatement(st, b.dataset.mech));
  root.querySelectorAll('[data-rsave]').forEach(b => b.onclick = async () => {
    const inp = root.querySelector(`.mp-rate-in[data-pid="${b.dataset.rsave}"]`), v = inp.value.trim();
    if(v !== '' && !(Number(v) >= 0 && Number(v) <= 9999)){ relayNotice('The pay rate must be between 0 and 9,999.', { kind: 'error' }); return; }
    const { error } = await sb.rpc('set_mechanic_pay_rate', { p_profile: b.dataset.rsave, p_rate: v === '' ? null : Number(v) });
    if(error){ relayFail(error, 'Could not save the pay rate'); return; }
    recordsToast('Pay rate saved');
  });
}
// one mechanic's pay for the dates: a clean page to print or save as PDF
function printPayStatement(st, mechId){
  const rows = (st.data.rows || []).filter(r => r.mechanic_id === mechId); if(!rows.length) return;
  const t = payTotals(rows)[0], shop = session.orgName || '';
  const html = `<div class="pay-stmt"><h1>Pay statement</h1><p><b>${esc(t.name)}</b> · ${esc(shop)}<br>${fmtDate(st.from)} – ${fmtDate(st.to)}</p>
    <table><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>Hours</th><th>Rate</th><th>Pay</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.doc_number || '#' + r.invoice_id)}</td><td>${esc(r.customer || '')}</td><td>${mpH(r.pay_hours)}</td><td>${mpMoney(r.pay_rate)}</td><td>${mpMoney(r.pay_amount)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3"><b>Total</b></td><td><b>${mpH(t.hours)}</b></td><td></td><td><b>${mpMoney(t.amount)}</b></td></tr></tfoot></table></div>`;
  if(typeof printHtml === 'function') printHtml(html, `Pay ${t.name} ${st.from} to ${st.to}`);
}

document.addEventListener('click', (e) => { if(e.target.closest && e.target.closest('#anPayBtn')){ e.preventDefault(); openPayReport(); } });
