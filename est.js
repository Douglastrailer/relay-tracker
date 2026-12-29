// ============================================================
// RelayFleet — Phase 3: estimates, customer approval, invoices.
// Loaded after script.js, ro.js and insp.js. Totals are always calculated
// by the database; the numbers shown while typing are a preview that uses
// the same formula. Locks (sent / approved / paid) are enforced there too.
// ============================================================

const LINE_TYPES = { labor:'Labor', part:'Part', fee:'Fee', mileage:'Mileage', other:'Other' };
const TERMS = { due_on_receipt:'Due on receipt', net_15:'Net 15', net_30:'Net 30', net_45:'Net 45', net_60:'Net 60' };
const DOC_STATUS = { draft:'Draft', sent:'Sent — waiting for customer', approved:'Approved', declined:'Declined', changes_requested:'Changes requested',
                     converted:'Turned into invoice', unpaid:'Unpaid', paid:'Paid', void:'Void' };
let estCurrent = null;   // { doc, lines, job, org, recs, priceList }
// v2 feature 1: a SENT invoice opens read-only; "Edit" (after a question) unlocks it for this invoice only.
let estEditUnlocked = null;
// today as YYYY-MM-DD on this device (the shop's own day, not UTC)
function estToday(){ const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function estDaysAhead(ymd){ if(!ymd) return 0; return Math.round((new Date(ymd + 'T12:00:00') - new Date(estToday() + 'T12:00:00')) / 86400000); }
// what is still owed: total − paid − credited (negative = the shop owes money back)
function docBalance(doc){ return Math.round((Number(doc.total || 0) - Number(doc.amount_paid || 0) - Number(doc.credited_amount || 0) - Number(doc.written_off_amount || 0)) * 100) / 100; }

function money2(n){ return '$' + (Math.round(Number(n || 0) * 100) / 100).toFixed(2); }
function approvalLink(token){ return location.origin + '/approve.html?t=' + token; }
// Same formula as the database (invoice_amounts).
function previewTotals(lines, taxRate, discount){
  const live = lines.filter(l => l.customer_decision !== 'declined');
  const sub = live.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
  const txb = live.filter(l => l.taxable).reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
  const disc = Math.min(Number(discount) || 0, sub);
  const tax = Math.round(Math.max(txb - (sub > 0 ? disc * txb / sub : 0), 0) * (Number(taxRate) || 0)) / 100;
  return { subtotal: Math.round(sub * 100) / 100, discount: disc, tax: Math.round(tax * 100) / 100, total: Math.round((sub - disc) * 100) / 100 + Math.round(tax * 100) / 100 };
}
function docEditable(doc){
  if(doc.kind === 'estimate') return ['draft','changes_requested'].includes(doc.status);
  return doc.status === 'draft' || (['unpaid','sent'].includes(doc.status) && estEditUnlocked === doc.id);
}
// a sent invoice that can be unlocked with "Edit" (paid and void ones are locked for good)
function docCanUnlock(doc){ return doc.kind === 'invoice' && ['unpaid','sent'].includes(doc.status) && estEditUnlocked !== doc.id; }

// ---------------- Repair Order: estimates, invoices, approval ----------------
async function loadRoEstimates(job, opts){
  opts = opts || {};   // some callers open the panel without options
  const box = document.getElementById('roEstimates');
  if(!box) return;
  const isShop = opts.isShop;
  const docs = isShop ? ((await sb.from('invoices').select('doc_number, id, kind, status, total, created_at, responded_at, approved_by_name').eq('job_id', job.id).order('created_at')).data || []) : [];
  let auth = '';
  if(job.requires_authorization){
    if(job.authorized_at) auth = `<div class="auth-banner ok">Approved by <b>${esc(job.authorized_by_name || 'customer')}</b> · ${fmtDateTime(job.authorized_at)}</div>`;
    else if(job.authorization_override_at) auth = `<div class="auth-banner warn">Approval overridden by the shop · ${fmtDateTime(job.authorization_override_at)}<br><span class="meta">${esc(job.authorization_override_reason || '')}</span></div>`;
    else auth = `<div class="auth-banner wait">Waiting for customer approval. Repair can't start until the estimate is approved${isShop ? ' or overridden' : ''}.
      ${isShop && (typeof can !== 'function' || can('override')) ? '<button type="button" class="ghost-btn" id="authOverrideBtn">Override…</button>' : ''}</div>`;
  }
  if(!isShop){
    // Mechanics and fleets see only whether approval is holding up the work.
    if(!auth){ box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = `<h4>Customer approval</h4>${auth}`;
    return;
  }
  box.innerHTML = `<h4>Estimates &amp; invoices</h4>${auth}
    ${isShop ? (docs.length ? docs.map(d => `<div class="insp-row">
        <div class="insp-row-main"><b>${d.kind === 'estimate' ? 'Estimate' : 'Invoice'} ${esc(docNo(d))}</b> <span class="meta">· ${money2(d.total)}</span>
          <div class="meta">${esc(DOC_STATUS[d.status] || d.status)}${d.approved_by_name && d.status === 'approved' ? ' by ' + esc(d.approved_by_name) : ''} · ${fmtDate(d.created_at)}</div></div>
        <button type="button" class="est-open" data-doc="${d.id}">Open</button></div>`).join('') : '<p class="meta">No estimate yet.</p>')
      + `<div class="insp-start"><button type="button" id="estNewBtn">New estimate</button></div>` : ''}`;
  box.querySelectorAll('.est-open').forEach(b => b.onclick = () => openEstimateEditor(Number(b.dataset.doc)));
  const nb = document.getElementById('estNewBtn');
  if(nb) nb.onclick = () => newEstimateForJob(job);
  const ob = document.getElementById('authOverrideBtn');
  if(ob) ob.onclick = async () => {
    const reason = await relayAsk({ title: 'Go ahead without approval?', message: 'Why is repair going ahead without customer approval? (This is recorded.)', label: 'Reason', confirmText: 'Go ahead' });
    if(reason === null) return;
    const { error } = await sb.rpc('override_job_authorization', { p_job: job.id, p_reason: reason });
    if(error){ relayFail(error.message); return; }
    recordsToast('Override recorded');
    openRepairOrder(job.id);
  };
}

async function newEstimateForJob(job, opts){   // opts.open === false: create the draft and return its id (Natasha)
  {   // v2.65 (Douglas: "one work order, one estimate, one invoice"): the one that is there is opened and changed, never a second one
    let { data: has } = await sb.rpc('wo_document', { p_job: job.id, p_create: false });
    if(has){
      const { data: d0 } = await sb.from('invoices').select('status').eq('id', has).maybeSingle();
      if(d0 && d0.status === 'void'){ const n = await sb.rpc('wo_document', { p_job: job.id, p_create: true }); if(n.error || !n.data){ relayFail(n.error || {}, 'Could not start an estimate'); return null; } if(opts && opts.open === false) return Number(n.data); if(typeof wpOn === 'function' && wpOn()){ await openRepairOrder(job.id); wpTab('work'); } else openEstimateEditor(Number(n.data)); return Number(n.data); }   // only a voided invoice: a new estimate
      if(opts && opts.open === false) return Number(has);
      if(typeof recordsToast === 'function') recordsToast(relayFmt('This work order already has one. Change it here.'));
      if(typeof wpOn === 'function' && wpOn() && typeof openRepairOrder === 'function'){ await openRepairOrder(job.id); if(typeof wpTab === 'function') wpTab('work'); return Number(has); }
      openEstimateEditor(Number(has)); return Number(has);
    }
  }
  const [custRes, orgRes] = await Promise.all([
    job.customer_id ? sb.from('customers').select('company_name, email, billing_email, billing_address, payment_terms, tax_exempt').eq('id', job.customer_id).maybeSingle() : Promise.resolve({ data:null }),
    sb.from('organizations').select('default_tax_rate').eq('id', session.orgId).maybeSingle()
  ]);
  const c = custRes.data || {};
  const { data, error } = await sb.from('invoices').insert([{
    org_id: session.orgId, job_id: job.id, kind: 'estimate', status: 'draft', created_by: session.id,
    customer_name: c.company_name || job.customer, customer_email: c.billing_email || c.email || null,
    customer_address: c.billing_address || null, unit_number: job.vehicle || null,
    payment_terms: c.payment_terms || 'due_on_receipt',
    tax_rate: c.tax_exempt ? 0 : Number(locRate(job.location_id, 'tax_rate') ?? ((orgRes.data || {}).default_tax_rate || 0))
  }]).select('id').single();
  if(error){ relayFail(error, 'Could not start an estimate'); return null; }
  if(opts && opts.open === false) return data.id;
  openEstimateEditor(data.id, true);
  return data.id;
}

// ---------------- Editor ----------------
async function openEstimateEditor(docId, suggestRecs){
  if(estEditUnlocked !== null && estEditUnlocked !== docId) estEditUnlocked = null;
  const overlay = document.getElementById('estModal');
  const body = document.getElementById('estBody');
  // v2.16: opening the document already on screen again (after a save) keeps it showing while it reloads: no flash, no jump to the top
  const again = !overlay.classList.contains('hidden') && body.dataset.doc === String(docId);
  if(!again){ body.dataset.doc = ''; body.innerHTML = '<div style="padding:24px;">' + skelRows(6, { wide: true }) + '</div>'; }
  overlay.classList.remove('hidden'); document.body.classList.add('modal-open');
  delete overlay.dataset.wpDirty; if(typeof pgPlacePage === 'function' && pgShopSide()) pgPlacePage('estModal');   // v2.64: a page beside the menu
  const { data: doc, error } = await sb.from('invoices').select('*').eq('id', docId).maybeSingle();
  if(error || !doc){ body.dataset.doc = ''; body.innerHTML = '<div class="form-error" style="padding:24px;">Could not load this document.</div>'; return; }
  const [linesRes, jobRes, orgRes, priceRes] = await Promise.all([
    sb.from('invoice_items').select('*').eq('invoice_id', docId).order('sort_order').order('id'),   // '*': card_fee_pct (0084) when the database has it
    doc.job_id ? sb.from('jobs').select('id, ro_number, customer, customer_id, vehicle, warranty_claim_status').eq('id', doc.job_id).maybeSingle() : Promise.resolve({ data:null }),
    sb.from('organizations').select('labor_rate, default_tax_rate').eq('id', doc.org_id).maybeSingle().then(r => {
      if(r && r.data){ const lr = locRate(doc.location_id, 'labor_rate'), tr = locRate(doc.location_id, 'tax_rate');
        if(lr != null) r.data.labor_rate = lr; if(tr != null) r.data.default_tax_rate = tr; }
      return r; }),
    sb.from('inventory_items').select('id, name, description, unit_price, part_number, track_stock, brand, core_charge, item_kind').eq('org_id', doc.org_id).eq('active', true).order('name')
  ]);
  const partsRes = doc.job_id ? await sb.from('job_parts').select('item_id, qty, returned_qty, unit_price, inventory_items(name, part_number, core_charge)').eq('job_id', doc.job_id) : { data:[] };
  const timeRes = doc.job_id ? await sb.from('job_time_summary').select('labor_minutes').eq('job_id', doc.job_id).maybeSingle() : { data:null };
  const recsRes = doc.job_id ? await sb.from('recommended_repairs').select('id, description, severity, status').eq('job_id', doc.job_id).in('status', ['recommended','approved']) : { data: [] };
  const feeRes = doc.kind === 'invoice' ? await sb.from('organizations').select('card_fee_percent').eq('id', doc.org_id).maybeSingle() : { data: null };
  if(orgRes.data && doc.customer_rate != null) orgRes.data.labor_rate = Number(doc.customer_rate);   // v2.68 (0122): new labor lines at this customer's rate
  if(orgRes.data) orgRes.data.card_fee_percent = (feeRes && !feeRes.error && feeRes.data) ? Number(feeRes.data.card_fee_percent) || 0 : 0;
  const shopFees = doc.kind === 'invoice' && typeof loadShopFees === 'function' ? await loadShopFees(doc.org_id) : null;   // v2.19 (0090): the shop's own fees
  estCurrent = { doc, lines: (linesRes.data || []).map(l => ({ ...l })), job: jobRes.data, org: orgRes.data || {}, recs: recsRes.data || [], priceList: priceRes.data || [],
                 fees: shopFees && shopFees.length ? shopFees : null,   // null: the one card fee from before v2.19 (or none)
                 laborMinutes: timeRes.data ? Number(timeRes.data.labor_minutes) || 0 : 0,
                 jobParts: (partsRes.data || []).map(p => ({ ...p, net: Number(p.qty) - Number(p.returned_qty) })).filter(p => p.net > 0) };
  if(suggestRecs && estCurrent.recs.length && !estCurrent.lines.length) addRecommendedLines();
  if(doc.multi_unit && typeof mtLoad === 'function') await mtLoad(estCurrent);   // v2.26: the trailers on a many-trailer invoice (0095)
  if(typeof cprDraft === 'function' && cprDraft(doc) && !doc.own_prices && 'own_prices' in doc && jobRes.data && jobRes.data.customer_id) estCurrent.own = (await cprLoad(jobRes.data.customer_id)).p;   // so "Use customer prices" can bring them back
  renderEstimateEditor();
}

// v2.17: Part or Service (0088). Before 0088 an item has no item_kind: the same rule the migration used.
function estKind(p){ return typeof itemKind === 'function' ? itemKind(p) : (p && p.item_kind) || 'part'; }
function estPriceListSorted(){ return estCurrent.priceList.slice().sort((a, b) => (estKind(a) === 'service') - (estKind(b) === 'service') || String(a.name).localeCompare(String(b.name))); }
// Parts with a core charge get it as its own line (Redesign R2).
function estCoreLine(name, qty, core){ return Number(core) > 0 ? [{ item_type: 'fee', description: 'Core charge — ' + name, quantity: qty, unit_price: Number(core), taxable: false }] : []; }
// v2.16: the boxes filled in after the window is drawn (payments, credit notes, who did the work, reminders, history, receipt).
// Adding or removing a line keeps them as they are, so the lines no longer jump while they load again.
const EST_ASYNC_BOXES = ['estPayments', 'estCredits', 'estLabor', 'estReminders', 'estVersions', 'estReceipt'];
function estTotalsHtml(doc, t){
  return `<div class="est-totals" id="estTotals">
      <div><span>Subtotal</span><b>${money2(t.subtotal)}</b></div>
      ${Number(t.discount) ? `<div><span>${esc(cprDiscLabel(doc))}</span><b>−${money2(t.discount)}</b></div>` : ''}
      <div><span>Tax (${Number(doc.tax_rate)}%)</span><b>${money2(t.tax)}</b></div>
      <div class="est-grand"><span>${doc.kind === 'estimate' ? 'Estimated total' : 'Total due'}</span><b>${money2(t.total)}</b></div>
    </div>`;
}
// v2.16: a typed change (quantity, price, tax...) only updates the line amounts and the totals: nothing is redrawn, focus stays put
function estRefreshNumbers(){
  if(!estCurrent) return;
  const { doc, lines } = estCurrent;
  document.querySelectorAll('#estBody .est-line[data-i]').forEach(r => {
    const l = lines[Number(r.dataset.i)], a = r.querySelector('.el-amt');
    if(l && a) a.textContent = money2((Number(l.quantity) || 0) * (Number(l.unit_price) || 0));
  });
  const t = previewTotals(lines, doc.tax_rate, cprDiscount(doc, lines));
  const di = document.getElementById('estDisc'); if(di && doc.discount_pct != null) di.value = di.dataset.auto = String(cprDiscount(doc, lines));   // v2.68: the percent follows the lines
  const box = document.getElementById('estTotals');
  if(box) box.outerHTML = estTotalsHtml(doc, t);
  const ft = document.getElementById('estFootTotal'); if(ft) ft.textContent = money2(t.total);   // v2.18: the total by the buttons
}
// v2.18 (Douglas: "mixed up with mechanic pay, customer and blah blah"): the window in sections. 1 Customer & details,
// 2 Work & parts, 3 Totals & notes; below a line, what only the office sees, each folded to one line with a summary.
const EST_OFFICE_SECS = [['estPayments', 'Payments'], ['estLabor', 'Who did the work · Pay'], ['estCredits', 'Credit notes']];
let EST_UI = { doc: null, open: {} };   // which sections the person opened or closed (kept while the same document is open)
function estUi(){
  if(!estCurrent || EST_UI.doc !== estCurrent.doc.id) EST_UI = { doc: estCurrent ? estCurrent.doc.id : null, open: {} };
  return EST_UI;
}
function estSecOpen(key, dflt){ const u = estUi(); return key in u.open ? u.open[key] : dflt; }
function estDetailsSummary(d){
  return [d.customer_name ? d.customer_name : relayFmt('No customer yet'), d.unit_number ? (d.multi_unit ? d.unit_number : relayFmt('Unit {u}', { u: d.unit_number })) : '',
    d.po_number ? relayFmt('PO {p}', { p: d.po_number }) : '', d.kind === 'invoice' ? (TERMS[d.payment_terms || 'due_on_receipt'] || '') : '', d.customer_email || ''].filter(Boolean).join(' · ');
}
// the one-line summary of each office box, worked out from what the box shows; a box with nothing in it is not shown
function estOfficeSync(){
  const office = document.getElementById('estOffice'); if(!office || !estCurrent) return;
  const doc = estCurrent.doc;
  const set = (el, txt) => { if(el && el.textContent !== txt) el.textContent = txt; };
  let any = false;
  office.querySelectorAll('.est-office-sec').forEach(sec => {
    const id = sec.dataset.box, box = document.getElementById(id);
    const empty = !box || !box.textContent.trim();
    sec.classList.toggle('hidden', empty);
    if(empty) return;
    any = true;
    let sum = '', needs = false;
    if(id === 'estPayments'){
      const paid = Number(doc.amount_paid || 0), bal = docBalance(doc);
      const overdue = ['unpaid', 'sent'].includes(doc.status) && bal > 0.004 && doc.due_date && doc.due_date < estToday();
      sum = doc.status === 'paid' ? relayFmt('Paid in full') + (paid ? ' · ' + money2(paid) : '')
        : paid > 0.004 ? relayFmt('{p} paid · {b} left', { p: money2(paid), b: money2(bal) }) : relayFmt('Nothing paid yet · {b} to pay', { b: money2(bal) });
      if(overdue){ sum += ' · ' + relayFmt('overdue'); needs = true; }
    } else if(id === 'estLabor'){
      const names = [...box.querySelectorAll('.mp-row .mp-name')].map(n => n.textContent.trim()), tot = box.querySelector('.mp-total b');
      if(box.querySelector('.mp-ask')){ sum = relayFmt('Choose who did the work'); needs = true; }
      else sum = names.length ? names.join(', ') + (tot ? ' · ' + relayFmt('pay {m}', { m: tot.textContent.trim() }) : '') : relayFmt('No mechanic');
    } else if(id === 'estCredits'){
      const n = box.querySelectorAll('.credit-row').length;
      sum = relayFmt(n === 1 ? '{n} credit note' : '{n} credit notes', { n });
    }
    set(sec.querySelector('.est-sum'), sum);
    sec.classList.toggle('needs', needs);
    if(needs && !(id in estUi().open) && !sec.open) sec.open = true;   // opens by itself when it needs you (unless you closed it)
  });
  ['estReminders', 'estVersions', 'estReceipt'].forEach(id => { const b = document.getElementById(id); if(b && b.textContent.trim()) any = true; });
  office.classList.toggle('hidden', !any);
}
function estWireSections(){
  const body = document.getElementById('estBody'); if(!body) return;
  body.querySelectorAll('details.est-fold').forEach(d => d.addEventListener('toggle', () => {
    if(!estCurrent) return;
    estUi().open[d.dataset.sec || d.dataset.box] = d.open;
    if(d.id === 'estDetails' && !d.open){   // folding it: the line shows what was typed
      const v = id => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
      const s = document.getElementById('estDetailsSum');
      if(s) s.textContent = estDetailsSummary(Object.assign({}, estCurrent.doc, { customer_name: v('estCust'), unit_number: v('estUnit'), po_number: v('estPo'),
        payment_terms: v('estTerms') || estCurrent.doc.payment_terms, customer_email: v('estEmail') }));
    }
  }));
  const office = document.getElementById('estOffice');
  if(office){ new MutationObserver(estOfficeSync).observe(office, { childList: true, subtree: true }); estOfficeSync(); }
}
// opts.keep: same document, only the lines changed (keep the loaded boxes and the scroll position)
// opts.added: index of the first new line (it is highlighted and scrolled into view)
// Add one item from the price list to the open document as a new line (v2.41: also used by the parts catalog's "Add to estimate").
// The line is saved when the person saves the document. Returns true when it was added.
function estAddPriceItem(itemId){
  if(!estCurrent || !document.getElementById('estBody')) return false;   // the editor is not open
  const p = (estCurrent.priceList || []).find(x => x.id === Number(itemId));
  if(!p) return false;
  collectEditor();
  const from = estCurrent.lines.length;
  estCurrent.lines.push({ item_id: p.id, item_type: estKind(p) === 'service' ? 'labor' : 'part', description: p.name + (p.part_number ? ' (' + p.part_number + ')' : '') + (p.description ? ' — ' + p.description : ''), quantity: 1, unit_price: Number(p.unit_price), taxable: !!(p.track_stock || p.part_number) });
  estCoreLine(p.name, 1, p.core_charge).forEach(l => estCurrent.lines.push(l));
  estRedrawLines(from);
  return true;
}
function renderEstimateEditor(opts){
  opts = opts || {};
  const body = document.getElementById('estBody');
  const { doc, lines, job } = estCurrent;
  const isEst = doc.kind === 'estimate';
  const editable = docEditable(doc);
  const t = editable ? previewTotals(lines, doc.tax_rate, cprDiscount(doc, lines)) : { subtotal: doc.subtotal, discount: Math.min(Number(doc.discount_amount), Number(doc.subtotal)), tax: doc.tax_amount, total: doc.total };
  const unusedRecs = estCurrent.recs.filter(r => !lines.some(l => l.recommended_repair_id === r.id));
  const sameDoc = body.dataset.doc === String(doc.id);
  const overlay = document.getElementById('estModal'), card = body.closest('.modal-card');
  const scroll = sameDoc ? [overlay ? overlay.scrollTop : 0, card ? card.scrollTop : 0] : null;
  const kept = {};
  if(opts.keep && sameDoc) EST_ASYNC_BOXES.forEach(id => { const el = document.getElementById(id); if(el) kept[id] = el; });
  // v2.26: the lines and the add buttons; on a many-trailer invoice (0095) they are drawn per trailer (multi.js)
  const estLinesHtml = `<div class="est-lines">
      <div class="est-line est-line-head"><span>Type</span><span>Description</span><span>Qty / hrs</span><span>Price</span><span>Tax</span><span>Amount</span><span></span></div>
      ${lines.map((l, i) => lineRowHtml(l, i, editable)).join('') || '<p class="meta">No lines yet.</p>'}
    </div>`;
  const estAddHtml = editable ? `<div class="est-add">
      <button type="button" class="ghost-btn" data-add="labor">+ Labor</button><button type="button" class="ghost-btn" data-add="part">+ Part</button>
      <button type="button" class="ghost-btn" data-add="fee">+ Fee</button><button type="button" class="ghost-btn" data-add="mileage">+ Mileage</button>
      ${estCurrent.priceList.length ? `<div class="est-pl"><select id="estPriceList" aria-label="Add from price list"><option value="">+ Part or service…</option>${estPriceListSorted().map(p => `<option value="${p.id}" data-search="${esc([p.part_number, p.brand, p.description, estKind(p) === 'service' ? 'service labor' : 'part'].filter(Boolean).join(' '))}" data-sub="${esc([estKind(p) === 'service' ? 'Service' : 'Part', p.part_number ? '#' + p.part_number : '', p.brand].filter(Boolean).join(' · '))}">${esc(p.name)}${p.part_number ? ' (' + esc(p.part_number) + ')' : ''} — ${money2(p.unit_price)}</option>`).join('')}</select></div>` : ''}
      ${typeof sjAddButtonHtml === 'function' ? sjAddButtonHtml() : ''}
      ${unusedRecs.length ? `<button type="button" class="ghost-btn" id="estAddRecs">+ Recommended repairs (${unusedRecs.length})</button>` : ''}
      ${estCurrent.jobParts && estCurrent.jobParts.length ? `<button type="button" class="ghost-btn" id="estAddParts">+ Parts used on this job (${estCurrent.jobParts.length})</button>` : ''}
      ${estCurrent.laborMinutes ? `<button type="button" class="ghost-btn" id="estAddTime">+ Labor from tracked time (${(Math.round(estCurrent.laborMinutes / 15) / 4).toFixed(2)} h)</button>` : ''}
    </div>` : '';
  body.innerHTML = `
    <div class="ro-head"><div>
      <div class="ro-head-num">${isEst ? 'ESTIMATE' : 'INVOICE'} ${esc(docNo(doc))}${job && job.ro_number ? ' · ' + esc(job.ro_number) : ''}</div>
      <h2>${esc(doc.customer_name)}${doc.unit_number ? ' — ' + esc(doc.unit_number) : ''}</h2>
      <div class="meta">${esc(DOC_STATUS[doc.status] || doc.status)} · dated ${fmtDate(doc.invoice_date || doc.created_at)}${doc.invoice_date && String(doc.created_at || '').slice(0, 10) !== doc.invoice_date ? ' · created ' + fmtDate(doc.created_at) : ''}</div></div></div>
    ${approvalInfoHtml(doc)}
    ${docBannersHtml(doc, editable)}
    <details class="est-sec est-fold" id="estDetails" data-sec="details"${estSecOpen('details', !String(doc.customer_name || '').trim()) ? ' open' : ''}>
      <summary class="est-sec-h"><span class="est-sec-n">1</span><b>${esc(relayFmt('Customer & details'))}</b><small class="est-sum" id="estDetailsSum">${esc(estDetailsSummary(doc))}</small><span class="est-sec-edit">${esc(relayFmt(editable ? 'Edit' : 'Show'))}</span></summary>
    <div class="rec-grid est-head-grid">
      <div class="field rec-span"><label for="estCust">Customer</label><input id="estCust" maxlength="200" value="${esc(doc.customer_name || '')}" ${editable ? '' : 'disabled'}></div>
      <div class="field rec-span"><label for="estAddr">Billing address</label><input id="estAddr" maxlength="500" value="${esc(doc.customer_address || '')}" ${editable ? '' : 'disabled'}></div>
      <div class="field"><label for="estUnit">Unit</label><input id="estUnit" maxlength="60" value="${esc(doc.unit_number || '')}" ${editable && !estCurrent.units ? '' : 'disabled'}${estCurrent.units ? ' title="Set by the trailer list"' : ''}></div>
      <div class="field"><label for="estDate">${isEst ? 'Estimate date' : 'Invoice date'}</label><input id="estDate" type="date" value="${esc(doc.invoice_date || '')}" ${editable ? '' : 'disabled'}>
        <span class="meta est-date-note" id="estDateNote">${estDateNote(doc)}</span></div>
      <div class="field"><label>PO number</label><input id="estPo" maxlength="60" value="${esc(doc.po_number || '')}" ${editable ? '' : 'disabled'}></div>
      <div class="field"><label>Payment terms</label><select id="estTerms" ${editable ? '' : 'disabled'}>${Object.keys(TERMS).map(k => `<option value="${k}" ${(doc.payment_terms || 'due_on_receipt') === k ? 'selected' : ''}>${TERMS[k]}</option>`).join('')}</select></div>
      <div class="field rec-span"><label>Customer email</label><input id="estEmail" type="email" maxlength="200" value="${esc(doc.customer_email || '')}"></div>
    </div></details>
    <section class="est-sec" data-sec="work">
      <div class="est-sec-h"><span class="est-sec-n">2</span><b>${esc(relayFmt('Work & parts'))}</b><small class="est-sum">${esc(estCurrent.units ? relayFmt(estCurrent.units.length === 1 ? '{n} trailer' : '{n} trailers', { n: estCurrent.units.length }) + ' · ' : '')}${esc(relayFmt(lines.length === 1 ? '{n} line' : '{n} lines', { n: lines.length }))}</small>${editable && !estCurrent.units && doc.kind === 'invoice' && typeof mtSwitchBtnHtml === 'function' ? mtSwitchBtnHtml() : ''}</div>
      <div class="est-sec-b">
    ${job && job.warranty_claim_status === 'warranty' ? '<div class="auth-banner ok">This repair was accepted as a <b>warranty claim</b>. Price it accordingly (often $0 to the customer).</div>'
      : job && job.warranty_claim_status === 'pending_review' ? '<div class="auth-banner wait"><b>Potential warranty repair.</b> Decide on the work order before billing.</div>' : ''}
    ${estCurrent.units && typeof mtWorkHtml === 'function' ? mtWorkHtml(editable, estAddHtml) : estLinesHtml + estAddHtml}
      </div></section>
    <section class="est-sec" data-sec="totals">
      <div class="est-sec-h"><span class="est-sec-n">3</span><b>${esc(relayFmt('Totals & notes'))}</b></div>
      <div class="est-sec-b est-totals-sec">
        <div class="est-totals-fields">
          <div class="rec-grid">
            <div class="field"><label for="estTax">Tax rate (%)</label><input id="estTax" type="number" min="0" max="30" step="0.001" inputmode="decimal" value="${Number(doc.tax_rate)}" ${editable ? '' : 'disabled'}></div>
            <div class="field"><label for="estDisc">Discount ($)</label><input id="estDisc" type="number" min="0" step="0.01" inputmode="decimal" value="${editable ? cprDiscount(doc, lines) : Number(doc.discount_amount)}"${doc.discount_pct != null && editable ? ` data-auto="${cprDiscount(doc, lines)}"` : ''} ${editable ? '' : 'disabled'}>${doc.discount_pct != null && editable ? `<span class="meta">${esc(relayFmt('{p}% of labor and parts. Type an amount to change it on this one.', { p: cprPct(doc.discount_pct) }))}</span>` : ''}</div>
          </div>
          <div class="field"><label for="estNotes">Notes for the customer</label><textarea id="estNotes" rows="2" maxlength="2000" ${editable ? '' : 'disabled'}>${esc(doc.notes || '')}</textarea></div>
        </div>
        ${estTotalsHtml(doc, t)}
      </div></section>
    <div class="est-office" id="estOffice">
      <div class="est-office-lbl">${esc(relayFmt('Office only: the customer never sees this'))}</div>
      ${EST_OFFICE_SECS.map(([id, title]) => `<details class="est-fold est-office-sec hidden" data-box="${id}"${estSecOpen(id, false) ? ' open' : ''}>
        <summary class="est-sec-h"><b>${esc(relayFmt(title))}</b><small class="est-sum"></small></summary><div id="${id}"></div></details>`).join('')}
      <div id="estReminders"></div><div id="estVersions"></div>${doc.kind === 'invoice' && doc.status === 'paid' ? '<div id="estReceipt" class="est-receipt" role="status">Checking the receipt…</div>' : ''}
    </div>
    <p class="form-error" id="estError"></p>
    <div class="est-check hidden" id="estCheck" role="alert"></div>
    <div class="insp-footer est-actions"><span class="est-foot-total">${esc(relayFmt(isEst ? 'Estimated total' : 'Total due'))} <b id="estFootTotal">${money2(t.total)}</b></span>${actionsHtml(doc, editable)}</div>`;
  body.dataset.doc = String(doc.id);
  Object.keys(kept).forEach(id => { const ph = document.getElementById(id); if(ph) ph.replaceWith(kept[id]); else delete kept[id]; });
  if(typeof cprEditor === 'function') cprEditor();   // v2.68: prices for this customer
  if(typeof wdEst === 'function') wdEst(body, doc);   // v2.66: the same look as the work order (wodocs.js)
  wireEditor(editable);
  estWireSections();
  const load = (id, fn) => { if(!kept[id] && typeof fn === 'function') fn(estCurrent.doc); };
  load('estPayments', typeof loadInvoicePayments === 'function' && loadInvoicePayments);
  load('estCredits', typeof loadInvoiceCredits === 'function' && loadInvoiceCredits);
  load('estVersions', typeof loadInvoiceVersions === 'function' && loadInvoiceVersions);
  load('estReminders', typeof remInvoiceBox === 'function' && remInvoiceBox);   // payment reminders (v2 feature 5, shopkit.js)
  load('estLabor', typeof loadInvoiceLabor === 'function' && loadInvoiceLabor);
  if(scroll){ if(overlay) overlay.scrollTop = scroll[0]; if(card) card.scrollTop = scroll[1]; }
  if(opts.added != null){
    const rows = [...body.querySelectorAll('.est-line[data-i]')].filter(r => Number(r.dataset.i) >= opts.added);
    rows.forEach(r => r.classList.add('is-new'));
    const last = rows[rows.length - 1];
    if(last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
  }
}
// adding or removing lines: redraw the lines only (see renderEstimateEditor opts)
function estRedrawLines(added){ renderEstimateEditor({ keep: true, added }); }

// "Due …" under the date, and a warning for a date far ahead (any past date is fine)
function estDateNote(doc){
  const ahead = estDaysAhead(doc.invoice_date);
  const warn = ahead > 30 ? `<b class="neg">${ahead} days ahead: is that right?</b> ` : '';
  return warn + (doc.kind === 'invoice' && doc.due_date && doc.status !== 'void' && docEditable(doc) ? 'Due ' + fmtDate(doc.due_date) + ' (from the date and terms)' : '');
}
// what the shop must know before touching it: voided, changed since sent, credited, refund owed
function docBannersHtml(doc, editable){
  if(doc.kind !== 'invoice') return '';
  const b = [];
  if(doc.status === 'void') b.push(`<div class="auth-banner bad"><b>Void.</b> ${esc(doc.void_reason || '')}${doc.voided_at ? ' · ' + fmtDateTime(doc.voided_at) : ''}<div class="meta">Nothing is owed on a voided invoice and it is not counted in Reports.</div></div>`);
  if(['unpaid','sent'].includes(doc.status) && editable && doc.sent_at) b.push('<div class="auth-banner warn"><b>Editing a sent invoice.</b> The customer has the earlier version: when you are done, Save, then Resend it.</div>');
  else if(['unpaid','sent'].includes(doc.status) && doc.edited_after_send_at) b.push(`<div class="auth-banner warn"><b>Changed since it was sent</b> (${fmtDateTime(doc.edited_after_send_at)}). The customer has the earlier version: resend it.</div>`);
  if(doc.status === 'paid' && !editable) b.push('<div class="auth-banner ok"><b>Paid, so it is locked.</b> To correct it, make a credit note.</div>');
  const bal = docBalance(doc);
  const owed = Math.min(Number(doc.amount_paid || 0), -bal);
  if(owed > 0.004) b.push(`<div class="auth-banner warn"><b>Refund owed to the customer: ${money2(owed)}.</b> The credit notes are more than what is left to pay. When you pay it back, record it under Payments.</div>`);
  return b.join('');
}
// the send checklist: what is missing, each with the field to fix it
function sendChecklist(cur, emailing){
  const d = cur.doc, miss = [];
  const val = (id, fallback) => { const e = document.getElementById(id); return e ? e.value.trim() : (fallback || ''); };
  if(!val('estCust', d.customer_name)) miss.push({ msg: 'Customer name', field: 'estCust' });
  if(emailing && !val('estEmail', d.customer_email)) miss.push({ msg: 'Customer email', field: 'estEmail' });
  if(!cur.lines.filter(l => String(l.description || '').trim()).length) miss.push({ msg: 'At least one line', field: null });
  return miss;
}
function showSendChecklist(miss){
  const box = document.getElementById('estCheck'); if(!box) return;
  if(!miss.length){ box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden'); setTimeout(() => { if(box.scrollIntoView) box.scrollIntoView({ block: 'center' }); }, 0);   // v2.70: never off the screen
  box.innerHTML = '<b>Before it can be sent:</b> ' + miss.map((m, i) => `<button type="button" class="text-btn est-check-item" data-i="${i}">${esc(m.msg)}</button>`).join(' · ');
  box.querySelectorAll('.est-check-item').forEach(b => b.onclick = () => {
    const m = miss[Number(b.dataset.i)];
    const f = m.field ? document.getElementById(m.field) : document.querySelector('#estBody [data-add]');
    if(f){ const fold = f.closest('details'); if(fold) fold.open = true;   // v2.18: the field may be in a folded section
      if(f.scrollIntoView) f.scrollIntoView({ block: 'center' }); f.focus(); }
  });
}
// checks before sending; true = go ahead (a $0 invoice is sent only when the shop says it is meant to be $0)
async function sendCheckOk(emailing, paying){
  const cur = estCurrent; if(!cur) return false;
  const miss = sendChecklist(cur, emailing);
  // feature 4: an invoice says who did the work (a mechanic, or None) before it is sent
  // v2.70: not when a payment is taken on a draft: that question can wait until the invoice is sent
  if(!paying && cur.doc.kind === 'invoice' && typeof invoiceLaborAsked === 'function' && typeof mpCan === 'function' && mpCan() && !(await invoiceLaborAsked(cur.doc.id)))
    miss.push({ msg: 'Which mechanic did the work', field: 'laborPick' });
  if(!estCurrent || estCurrent !== cur) return false;
  showSendChecklist(miss);
  if(miss.length) return false;
  if(cur.doc.kind === 'invoice'){
    const t = docEditable(cur.doc) ? previewTotals(cur.lines, cur.doc.tax_rate, cprDiscount(cur.doc, cur.lines)).total : Number(cur.doc.total);
    if(!(t > 0) && !(await relayConfirm({ title: 'Send a $0 invoice?', message: 'This invoice comes to $0. Send it anyway (for example a warranty repair)?', confirmText: 'Send at $0' }))) return false;
  }
  return true;
}

// v2.19: "+ Add fee" — the shop's fees, ticked when the invoice has them. Resolves { add: [fee], remove: [{fee_id, description}] } or null.
function estFeesDialog(cur){
  const on = cur.lines.filter(l => l.card_fee_pct != null);
  const rows = cur.fees.map(f => ({ key: 'f' + f.id, label: feeLabel(f), checked: on.some(l => l.fee_id === f.id), fee: f,
    note: f.pay_method ? relayFmt('offered for {m}', { m: relayFmt((FEE_PAY.find(p => p[0] === f.pay_method) || [, f.pay_method])[1]) }) : '' }));
  on.filter(l => !l.fee_id || !cur.fees.some(f => f.id === l.fee_id)).forEach((l, i) => rows.push({ key: 'l' + i, label: l.description, checked: true, line: l, note: relayFmt('not in your list any more') }));
  if(typeof window !== 'undefined' && window.__relayTestHooks && window.__relayTestHooks.fees) return Promise.resolve(window.__relayTestHooks.fees(rows));
  return new Promise((resolve) => {
    const wrap = document.createElement('div'); wrap.className = 'relay-dlg-backdrop';
    wrap.innerHTML = `<div class="relay-dlg relay-dlg-confirm" role="dialog" aria-modal="true" aria-labelledby="feeDlgT">
      <h2 id="feeDlgT">${esc(relayFmt('Fees on this invoice'))}</h2>
      <p class="meta">${esc(relayFmt('Each fee is its own line the customer sees, worked out from the work (never a fee on a fee).'))}</p>
      <div class="fee-pick">${rows.map(r => `<label><input type="checkbox" data-k="${r.key}"${r.checked ? ' checked' : ''}> <span>${esc(r.label)}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}</label>`).join('')}</div>
      <p class="meta">${esc(relayFmt('Change your fees in Settings, Rates & fees.'))}</p>
      <div class="relay-dlg-actions"><button type="button" class="relay-dlg-no">${esc(relayFmt('Cancel'))}</button><button type="button" class="relay-dlg-yes">${esc(relayFmt('Save'))}</button></div></div>`;
    document.body.appendChild(wrap);
    const done = (v) => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(v); };
    const onKey = (e) => { if(e.key === 'Escape') done(null); };
    wrap.querySelector('.relay-dlg-no').onclick = () => done(null);
    wrap.querySelector('.relay-dlg-yes').onclick = () => {
      const now = k => wrap.querySelector(`[data-k="${k}"]`).checked;
      done({ add: rows.filter(r => r.fee && !r.checked && now(r.key)).map(r => r.fee),
             remove: rows.filter(r => r.checked && !now(r.key)).map(r => r.fee ? { fee_id: r.fee.id } : { fee_id: r.line.fee_id || null, description: r.line.description }) });
    };
    document.addEventListener('keydown', onKey);
    const first = wrap.querySelector('.fee-pick input'); if(first) first.focus();
  });
}

function lineRowHtml(l, i, editable){
  const amt = (Number(l.quantity) || 0) * (Number(l.unit_price) || 0);
  const declined = l.customer_decision === 'declined';
  if(!editable) return `<div class="est-line ro${declined ? ' is-declined' : ''}"><span class="rec-tag">${esc(LINE_TYPES[l.item_type] || l.item_type)}</span><span>${esc(l.description)}${declined ? ' <em class="meta">(declined by customer)</em>' : ''}</span><span>${Number(l.quantity)}</span><span>${money2(l.unit_price)}</span><span>${l.taxable ? 'Yes' : '—'}</span><span>${money2(amt)}</span><span></span></div>`;
  if(l.card_fee_pct != null) return `<div class="est-line is-cardfee" data-i="${i}" data-cardfee="1">
    <select class="el-type" aria-label="Type" disabled><option value="fee" selected>${esc(LINE_TYPES.fee || 'Fee')}</option></select>
    <input class="el-desc" maxlength="500" value="${esc(l.description)}" aria-label="Description" readonly>
    <input class="el-qty" type="number" value="1" aria-label="Quantity" readonly>
    <input class="el-price" type="number" value="${Number(l.unit_price)}" aria-label="Price" readonly title="${esc(relayFmt('Relay works this out from the invoice total when you save'))}">
    <label class="el-tax" title="Not taxed"><input type="checkbox" class="el-taxable" disabled> <span class="el-tax-lbl">Tax</span></label>
    <span class="el-amt">${money2(amt)}</span>
    <button type="button" class="el-del" aria-label="${esc(relayFmt('Remove this fee'))}">×</button></div>`;
  return `<div class="est-line" data-i="${i}">
    <select class="el-type" aria-label="Type">${Object.keys(LINE_TYPES).map(k => `<option value="${k}" ${l.item_type === k ? 'selected' : ''}>${LINE_TYPES[k]}</option>`).join('')}</select>
    <input class="el-desc" maxlength="500" value="${esc(l.description)}" placeholder="Description" aria-label="Description">
    <input class="el-qty" type="number" min="0.01" step="0.01" inputmode="decimal" value="${Number(l.quantity)}" aria-label="Quantity">
    <input class="el-price" type="number" min="0" step="0.01" inputmode="decimal" value="${Number(l.unit_price)}" aria-label="Price">
    <label class="el-tax" title="Taxable"><input type="checkbox" class="el-taxable" ${l.taxable ? 'checked' : ''}> <span class="el-tax-lbl">Tax</span></label>
    <span class="el-amt">${money2(amt)}</span>
    <button type="button" class="el-del" aria-label="Remove line">×</button></div>`;
}

function approvalInfoHtml(doc){
  if(doc.kind !== 'estimate') return doc.due_date && doc.status !== 'void' ? `<p class="meta">Due ${fmtDate(doc.due_date)}</p>` : '';
  if(doc.status === 'approved') return `<div class="auth-banner ok">Approved by <b>${esc(doc.approved_by_name || '')}</b> · ${fmtDateTime(doc.responded_at)} · ${doc.approved_via === 'link' ? 'online' : 'recorded by shop'} · ${money2(doc.approved_amount)}
      ${doc.approval_note ? `<div class="meta">“${esc(doc.approval_note)}”</div>` : ''}
      ${doc.approval_signature ? `<img class="est-sig" src="${esc(doc.approval_signature)}" alt="Customer signature">` : ''}
      ${doc.approval_ip ? `<div class="meta">Device: ${esc(doc.approval_ip)}${doc.approval_user_agent ? ' · ' + esc(doc.approval_user_agent.slice(0, 80)) : ''}</div>` : ''}</div>`;
  if(doc.status === 'declined') return `<div class="auth-banner bad">Declined by <b>${esc(doc.approved_by_name || '')}</b> · ${fmtDateTime(doc.responded_at)}${doc.approval_note ? `<div class="meta">“${esc(doc.approval_note)}”</div>` : ''}</div>`;
  if(doc.status === 'changes_requested') return `<div class="auth-banner wait"><b>${esc(doc.approved_by_name || 'Customer')}</b> asked for changes · ${fmtDateTime(doc.responded_at)}<div>“${esc(doc.approval_note || '')}”</div></div>`;
  if(doc.status === 'sent') return `<div class="auth-banner wait">Waiting for the customer · sent ${fmtDateTime(doc.approval_requested_at || doc.sent_at)}</div>`;
  return '';
}

function actionsHtml(doc, editable){
  const b = [];
  if(editable) b.push('<button type="button" class="ghost-btn" id="estSave">Save</button>');
  if(doc.kind === 'estimate'){
    if(['draft','changes_requested','sent'].includes(doc.status)) b.push(`<button type="button" id="estSend">${doc.status === 'sent' ? 'Resend' : 'Send for approval'}</button>`);
    if(doc.approval_token && doc.status === 'sent') b.push('<button type="button" class="ghost-btn" id="estCopy">Copy approval link</button>');
    if(['draft','sent','changes_requested'].includes(doc.status)) b.push('<button type="button" class="ghost-btn" id="estPhone">Approved by phone…</button>');
    if(['sent','approved','declined','changes_requested'].includes(doc.status)) b.push('<button type="button" class="ghost-btn" id="estRevise">Revise</button>');
    if(doc.status === 'approved') b.push('<button type="button" id="estConvert">Turn into invoice</button>');
    if(doc.status === 'converted') b.push('<button type="button" id="estOpenInvoice">Open the invoice</button>');   // payments are recorded on the invoice, not on the estimate
  } else {
    const billing = typeof can !== 'function' || can('billing');
    if(doc.status === 'draft') b.push('<button type="button" id="estEmailInv">Email invoice</button>');
    // v2.39 (GK, 13 Dec 2026: "they cannot get the paid invoice even though they record the payment"): a customer paying at the
    // counter needs no email first. Recording a payment on a draft finalizes it (draft -> unpaid, nothing is emailed).
    if(doc.status === 'draft' && billing) b.push('<button type="button" class="ghost-btn" id="estPayDraft">Record payment</button><button type="button" class="ghost-btn" id="estPaidDraft">Mark paid in full</button>');
    if(docCanUnlock(doc) && billing) b.push('<button type="button" class="ghost-btn" id="estEdit">Edit</button>');
    if(['unpaid','sent'].includes(doc.status)) b.push(`<button type="button" ${doc.edited_after_send_at || editable ? '' : 'class="ghost-btn" '}id="estEmailInv">Resend invoice</button>`);
    if(['unpaid','sent'].includes(doc.status) && !editable) b.push('<button type="button" id="estRecordPay">Record payment</button><button type="button" class="ghost-btn" id="estPaid">Mark paid in full</button>');
    if(doc.status === 'paid') b.push('<button type="button" id="estEmailPaid">Email paid invoice</button>');
    if(['unpaid','sent','paid'].includes(doc.status) && !editable && billing && Number(doc.total) - Number(doc.credited_amount || 0) > 0.004) b.push('<button type="button" class="ghost-btn" id="estCredit">Credit note…</button>');
    if(['unpaid','sent'].includes(doc.status) && !editable && billing && !(Number(doc.amount_paid) > 0) && !(Number(doc.credited_amount) > 0) && !(Number(doc.written_off_amount) > 0)) b.push('<button type="button" class="ghost-btn est-del" id="estVoid">Void…</button>');
  }
  if(doc.kind === 'invoice' && ['draft', 'unpaid', 'sent'].includes(doc.status) && (typeof can !== 'function' || can('billing')) && typeof estCurrent !== 'undefined' && estCurrent && estCurrent.doc === doc){
    const hasFee = estCurrent.lines.some(l => l.card_fee_pct != null), pct = Number((estCurrent.org || {}).card_fee_percent) || 0;
    const nFees = estCurrent.lines.filter(l => l.card_fee_pct != null).length;
    if(estCurrent.fees) b.push(`<button type="button" class="ghost-btn" id="estFees">${esc(nFees ? relayFmt('Fees ({n})', { n: nFees }) : relayFmt('+ Add fee'))}</button>`);   // v2.19
    else if(hasFee) b.push(`<button type="button" class="ghost-btn" id="estCardFee" data-on="0">${esc(relayFmt('Remove card fee'))}</button>`);
    else if(pct > 0) b.push(`<button type="button" class="ghost-btn" id="estCardFee" data-on="1">${esc(relayFmt('Add card fee ({p}%)', { p: pct }))}</button>`);
  }
  b.push('<button type="button" class="ghost-btn" id="estPdf">PDF</button>');
  b.push('<button type="button" class="ghost-btn" id="estPrint">Print</button>');
  if((typeof can !== 'function' || can('billing')) && (typeof canDeleteDocs !== 'function' || canDeleteDocs()) && !(doc.kind === 'invoice' && Number(doc.credited_amount) > 0)) b.push(`<button type="button" class="ghost-btn est-del" id="estDelete">${doc.status === 'draft' ? 'Delete draft' : 'Delete…'}</button>`);
  if(!(window.relayDesign && window.relayDesign.on)) return b.join('');
  // New design: ONE main action for this stage (plus Save while editing), everything else behind a single "More" menu.
  // The buttons are the same buttons with the same ids, so every click action keeps working.
  const idOf = h => (h.match(/id="(\w+)"/) || [])[1];
  const stateKind = doc.kind === 'estimate' ? 'estimate' : doc.status;
  const show = doc.kind === 'estimate' ? ['estSave', 'estSend', 'estConvert', 'estOpenInvoice']
    : stateKind === 'draft' ? ['estSave', 'estEmailInv', 'estPayDraft']
    : ['unpaid', 'sent'].includes(stateKind) ? (editable ? ['estSave', 'estEmailInv'] : ['estRecordPay', 'estEmailInv'])
    : stateKind === 'paid' ? ['estEmailPaid'] : ['estSave'];
  const items = b.flatMap(h => h.split(/(?=<button )/).filter(Boolean));
  const main = show.map(id => items.find(h => idOf(h) === id)).filter(Boolean).map(h => h.replace('class="ghost-btn" ', ''));   // in the order of `show`: the strong button first
  const rest = items.filter(h => !show.includes(idOf(h)));
  if(!main.length && rest.length) main.push(rest.shift().replace('class="ghost-btn" ', ''));   // never leave a stage with only "More": the first action becomes the main one
  // the first main button is the strong one; a second main button (Resend) is the quiet one
  const strong = main.map((h, i) => i === 0 || /id="est(Save)"/.test(h) ? h : h.replace('<button type="button" ', '<button type="button" class="ghost-btn" ').replace('class="ghost-btn" class="ghost-btn"', 'class="ghost-btn"'));
  return strong.join('') + (rest.length ? `<details class="est-more"><summary class="ghost-btn" aria-label="More actions">More \u22ef</summary><div class="est-more-menu">${rest.join('')}</div></details>` : '');
}

function collectEditor(){
  const d = estCurrent.doc;
  const rows = [...document.querySelectorAll('#estBody .est-line[data-i]')];
  rows.forEach(r => {
    const l = estCurrent.lines[Number(r.dataset.i)];
    l.item_type = r.querySelector('.el-type').value;
    l.description = r.querySelector('.el-desc').value;
    // a typed line that names one of your parts is a Part, not "Other"
    if(l.item_type === 'other' && estCurrent.priceList && l.description){
      const d0 = l.description.trim().toLowerCase();
      const hit = estCurrent.priceList.find(p => p.name && (d0 === p.name.trim().toLowerCase() || (p.part_number && d0.includes(String(p.part_number).toLowerCase()))));
      if(hit) l.item_type = estKind(hit) === 'service' ? 'labor' : 'part';   // v2.17: a service is labor (as the database does, 0088)
    }
    l.quantity = Number(r.querySelector('.el-qty').value);
    l.unit_price = Number(r.querySelector('.el-price').value);
    const tb = r.querySelector('.el-taxable'); if(tb) l.taxable = tb.checked;
  });
  if(document.getElementById('estPo') && !document.getElementById('estPo').disabled){
    const cu = document.getElementById('estCust'); if(cu) d.customer_name = cu.value.trim();
    const ad = document.getElementById('estAddr'); if(ad) d.customer_address = ad.value.trim() || null;
    const un = document.getElementById('estUnit'); if(un) d.unit_number = un.value.trim() || null;
    const dt = document.getElementById('estDate'); if(dt && dt.value) d.invoice_date = dt.value;
    // v2.14: every box is read only if it is there (live error 6 Dec: the window was redrawn while "Email invoice" waited)
    const po = document.getElementById('estPo'); if(po) d.po_number = po.value.trim() || null;
    const te = document.getElementById('estTerms'); if(te) d.payment_terms = te.value;
    const tx = document.getElementById('estTax'); if(tx) d.tax_rate = Math.min(30, Math.max(0, Number(tx.value) || 0));
    const di = document.getElementById('estDisc'); if(di && !(d.discount_pct != null && di.value === di.dataset.auto)){ if(d.discount_pct != null) d.discount_pct = null; d.discount_amount = Math.max(0, Number(di.value) || 0); }   // v2.68: a typed amount ends the percent
    const no = document.getElementById('estNotes'); if(no) d.notes = no.value.trim() || null;
  }
  const em = document.getElementById('estEmail'); if(em) d.customer_email = em.value.trim() || null;
  if(estCurrent.units && typeof mtCollect === 'function') mtCollect();   // v2.26: trailers, facility, PDF choice
}

function wireEditor(editable){
  const body = document.getElementById('estBody');
  const rerender = () => { collectEditor(); estRefreshNumbers(); };   // v2.16: no redraw while typing
  if(editable){
    body.querySelectorAll('.est-line[data-i] input, .est-line[data-i] select, #estTax, #estDisc').forEach(el => el.addEventListener('change', rerender));
    const dt = document.getElementById('estDate');
    if(dt) dt.addEventListener('change', () => { const n = document.getElementById('estDateNote'); const ahead = estDaysAhead(dt.value);
      if(n) n.innerHTML = ahead > 30 ? `<b class="neg">${ahead} days ahead: is that right?</b> The due date is worked out when you save.` : 'The due date is worked out when you save.'; });
    body.querySelectorAll('.el-del').forEach(b => b.onclick = () => { collectEditor(); estCurrent.lines.splice(Number(b.closest('.est-line').dataset.i), 1); estRedrawLines(); });
    body.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
      collectEditor();
      const type = b.dataset.add, from = estCurrent.lines.length;
      estCurrent.lines.push({ item_type: type, description: type === 'labor' ? 'Labor' : type === 'mileage' ? 'Mileage' : '', quantity: 1,
        unit_price: type === 'labor' ? Number(estCurrent.org.labor_rate || 0) : 0, taxable: type === 'part' });
      estRedrawLines(from);
      const descs = body.querySelectorAll('.el-desc'); if(descs.length) descs[descs.length - 1].focus();
    });
    const pl = document.getElementById('estPriceList');
    if(pl && typeof relaySearchableSelect === 'function') relaySearchableSelect(pl, { label: 'Add a part or service from the price list', placeholder: 'Search parts and services: name, part number' });
    if(pl) pl.onchange = () => estAddPriceItem(Number(pl.value));
    const ap = document.getElementById('estAddParts');
    if(ap) ap.onclick = () => {
      collectEditor();
      const from = estCurrent.lines.length;
      estCurrent.jobParts.forEach(p => { const n = p.inventory_items || {};
        estCurrent.lines.push({ item_id: p.item_id || null, item_type: 'part', description: (n.name || 'Part') + (n.part_number ? ' (' + n.part_number + ')' : ''), quantity: p.net, unit_price: Number(p.unit_price || 0), taxable: true });
        estCoreLine(n.name || 'Part', p.net, n.core_charge).forEach(l => estCurrent.lines.push(l)); });
      estRedrawLines(from);
    };
    const at = document.getElementById('estAddTime');
    if(at) at.onclick = () => {
      collectEditor();
      const from = estCurrent.lines.length;
      // Tracked labor, rounded to the nearest quarter hour, at the shop's labor rate.
      estCurrent.lines.push({ item_type: 'labor', description: 'Labor (tracked time)', quantity: Math.max(0.25, Math.round(estCurrent.laborMinutes / 15) / 4), unit_price: Number(estCurrent.org.labor_rate || 0), taxable: false });
      estRedrawLines(from);
    };
    if(typeof sjWireAdd === 'function') sjWireAdd();   // + Standard job (v2 feature 6, shopkit.js)
    const ar = document.getElementById('estAddRecs');
    if(ar) ar.onclick = () => { collectEditor(); const from = estCurrent.lines.length; addRecommendedLines(); estRedrawLines(from); };
    document.getElementById('estSave').onclick = async () => { if(await saveEstimate()) recordsToast('Saved'); };
  }
  const on = (id, fn) => { const el = document.getElementById(id); if(el) el.onclick = (e) => { if(!estCurrent) return; return fn(e); }; };   // a late click on a closed editor does nothing
  on('estSend', sendEstimate);
  on('estPrint', () => { if(typeof printDocument === 'function') printDocument(estCurrent.doc.id); });
  on('estDelete', async () => {
    const d = estCurrent.doc;
    if(typeof deleteDocument !== 'function') return;
    if(await deleteDocument(d.id, d)){ closeEstimateEditor(); if(typeof refreshInvoices === 'function') refreshInvoices(); if(d.job_id && typeof openRepairOrder === 'function' && document.getElementById('roModal') && !document.getElementById('roModal').classList.contains('hidden')) openRepairOrder(d.job_id); }
  });
  on('estCopy', async () => { const tok = estCurrent.doc.approval_token; await copyText(approvalLink(tok)); recordsToast('Approval link copied — paste it in a text or WhatsApp'); });
  on('estPhone', recordPhoneApproval);
  on('estRevise', async () => {
    if(!(await relayConfirm({ message: 'Revise this estimate? The customer\'s link will stop working until you send the new version.' }))) return;
    const id = estCurrent.doc.id;
    const { error } = await sb.rpc('revise_estimate', { p_invoice: id });
    if(error){ showEstError(error.message); return; }
    afterChange(id);
  });
  on('estOpenInvoice', async () => {
    const { data } = await sb.from('invoices').select('id').eq('source_estimate_id', estCurrent.doc.id).order('id', { ascending: false }).limit(1);
    const inv = data && data[0];
    if(inv) openEstimateEditor(Number(inv.id));
    else showEstError('The invoice for this estimate could not be found. Look for it in the list, marked INV.');
  });
  on('estConvert', async () => {
    if(!(await relayConfirm({ message: 'Create an invoice from the approved lines?' }))) return;
    const estId = estCurrent.doc.id;
    const { data, error } = await sb.rpc('convert_estimate_to_invoice', { p_estimate: estId });
    if(error){ showEstError(error.message); return; }
    recordsToast('Invoice created');
    afterChange(Number(data));
  });
  on('estEmailInv', async () => {
    const id = estCurrent.doc.id;
    collectEditor();
    if(!(await sendCheckOk(true)) || !estCurrent) return;
    if(!(await saveEstimate())) return;
    if(!estCurrent){ return; }
    if(typeof relaySendDoc === 'function'){ relaySendDoc(id, { onDone: () => { estEditUnlocked = null; afterChange(id); } }); return; }   // v2.60: the Send window with the paper on the left
    if(!estCurrent.doc.customer_email){ showEstError('Add the customer\'s email first.'); return; }
    if(await emailDoc(id, estCurrent.doc.customer_email)) estEditUnlocked = null;   // sent: back to read-only
    afterChange(id);
  });
  // a sent invoice: ask, then unlock it (the database keeps the version before every change)
  on('estEdit', async () => {
    const d = estCurrent.doc;
    const paidNote = Number(d.amount_paid) > 0 ? ` ${money2(d.amount_paid)} is already paid, so the total can't go below that.` : '';
    if(!(await relayConfirm({ title: 'Edit a sent invoice?', message: 'This was already sent to the customer. Edit it, then resend it? Relay keeps a copy of the version the customer has.' + paidNote, confirmText: 'Edit it' }))) return;
    if(!estCurrent || estCurrent.doc.id !== d.id) return;
    estEditUnlocked = d.id;
    renderEstimateEditor();
  });
  on('estVoid', async () => {
    const d = estCurrent.doc;
    const reason = await relayAsk({ title: 'Void ' + docNo(d) + '?', message: 'Voiding cancels the invoice: nothing is owed on it and it leaves Reports. It stays in your records, stamped VOID. This cannot be undone.',
      label: 'Why is it being voided?', placeholder: 'e.g. Billed the wrong customer', confirmText: 'Void invoice', danger: true, minLength: 3 });
    if(!reason || !estCurrent) return;
    const { error } = await sb.rpc('void_invoice', { p_invoice: d.id, p_reason: reason });
    if(error){ showEstError(friendlyError(error).message); return; }
    recordsToast('Invoice voided');
    estEditUnlocked = null;
    afterChange(d.id);
  });
  on('estCredit', () => { if(typeof openCreditNoteForm === 'function') openCreditNoteForm(estCurrent); });
  on('estRecordPay', () => { if(typeof focusPaymentForm === 'function') focusPaymentForm(true); });   // v2.40: unfolds Payments, waits for it
  on('estPayDraft', async () => { if(await finalizeDraftInvoice() && typeof focusPaymentForm === 'function') await focusPaymentForm(true); });
  on('estPaidDraft', async () => {
    if(!(await finalizeDraftInvoice()) || !estCurrent) return;
    const id = estCurrent.doc.id;
    const { error } = await sb.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', id);
    if(error){ showEstError(error.message); return; }
    recordsToast('Marked paid'); afterChange(id);
  });
  on('estCardFee', async (e) => {   // v2.8: the shop's card fee, a line the customer sees, worked out from the invoice total
    const btn = e.currentTarget, want = btn.dataset.on === '1', id = estCurrent.doc.id;
    const m = btn.closest('details'); if(m) m.open = false;
    if(docEditable(estCurrent.doc)){ collectEditor(); if(!(await saveEstimate())) return; }   // keep what was typed
    const { data, error } = await sb.rpc('invoice_card_fee', { p_invoice: id, p_on: want });
    if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the card fee'); return; }
    if(typeof recordsToast === 'function') recordsToast(want ? relayFmt('Card fee added: {m}', { m: money2(data) }) : relayFmt('Card fee removed'));
    if(estCurrent && estCurrent.doc.id === id) await reloadDoc(id);
    if(typeof refreshDocsTable === 'function') refreshDocsTable(true);
  });
  on('estFees', async (e) => {   // v2.19: the shop's own fees; tick to add, untick to take off. Each is a line the customer sees.
    const m = e.currentTarget.closest('details'); if(m) m.open = false;
    const id = estCurrent.doc.id, picked = await estFeesDialog(estCurrent);
    if(!picked) return;
    if(docEditable(estCurrent.doc)){ collectEditor(); if(!(await saveEstimate())) return; }   // keep what was typed
    const { data: rows } = await sb.from('invoice_items').select('id, fee_id, card_fee_pct, description').eq('invoice_id', id);
    const onNow = (rows || []).filter(l => l.card_fee_pct != null);
    let err = null, added = 0, removed = 0;
    for(const f of picked.add){ const r = await sb.rpc('invoice_add_fee', { p_invoice: id, p_fee: f.id }); if(r.error){ err = r.error; break; } added++; }
    if(!err) for(const k of picked.remove){
      const l = onNow.find(x => (k.fee_id != null ? x.fee_id === k.fee_id : x.description === k.description));
      if(!l) continue;
      const r = await sb.rpc('invoice_remove_fee', { p_invoice: id, p_line: l.id }); if(r.error){ err = r.error; break; } removed++;
    }
    if(err){ if(typeof relayFail === 'function') relayFail(err, 'Could not change the fees'); }
    else if(typeof recordsToast === 'function' && (added || removed)) recordsToast(added && !removed ? relayFmt(added === 1 ? 'Fee added' : '{n} fees added', { n: added }) : !added ? relayFmt(removed === 1 ? 'Fee removed' : '{n} fees removed', { n: removed }) : relayFmt('Fees updated'));
    if(estCurrent && estCurrent.doc.id === id) await reloadDoc(id);
    if(typeof refreshDocsTable === 'function') refreshDocsTable(true);
  });
  on('estPaid', async () => {
    const id = estCurrent.doc.id;
    const { error } = await sb.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', id);
    if(error){ showEstError(error.message); return; }
    recordsToast('Marked paid'); afterChange(id);
  });
  // a paid invoice can always be emailed by hand (the automatic receipt can be off, skipped or waiting)
  on('estEmailPaid', async () => {
    const id = estCurrent.doc.id, typed = ((document.getElementById('estEmail') || {}).value || estCurrent.doc.customer_email || '').trim();
    const email = typed || (await relayAsk({ title: 'Send the paid invoice', message: 'Send the paid invoice to which email address?', label: 'Email', type: 'email', confirmText: 'Send' }) || '');
    if(!email) return;
    if(email !== estCurrent.doc.customer_email){ try { await sb.from('invoices').update({ customer_email: email }).eq('id', id); } catch(_){} }   // remember it on the invoice (not required)
    await emailDoc(id, email);
  });
  on('estPdf', () => { if(typeof viewInvoicePdf === 'function') viewInvoicePdf(estCurrent.doc.id); });
  if(estCurrent.doc.kind === 'invoice' && estCurrent.doc.status === 'paid') loadReceiptStatus(estCurrent.doc);
  if(typeof mtWire === 'function') mtWire(editable);   // v2.26: many trailers (and the switch to it)
}

// Tells the shop what happened to the automatic paid receipt for this invoice (it is queued when the invoice becomes paid).
async function loadReceiptStatus(doc){
  const box = document.getElementById('estReceipt'); if(!box) return;
  const { data, error } = await sb.from('notification_outbox').select('status, skip_reason, error, to_address, attempts, created_at, sent_at').eq('invoice_id', doc.id).eq('event', 'payment_received').eq('channel', 'email').order('created_at', { ascending: false }).limit(1);
  if(!estCurrent || estCurrent.doc.id !== doc.id) return;   // the editor moved on
  const when = t => t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  let cls = 'info', html;
  if(error) html = `Couldn't check the receipt: ${esc(error.message)}`;
  else if(!data || !data.length) { cls = 'warn'; html = '<b>No automatic receipt was queued for this invoice.</b> It needs the work order to have a customer with an email (or an email typed on the invoice), and “Payment received” switched on under Customer updates. You can send the paid invoice yourself with <b>Email paid invoice</b>.'; }
  else {
    const r = data[0], to = esc(r.to_address || 'the customer');
    if(r.status === 'sent'){ cls = 'ok'; html = `✓ Paid receipt emailed to <b>${to}</b> on ${esc(when(r.sent_at || r.created_at))}.`; }
    else if(r.status === 'skipped'){ cls = 'warn'; html = `<b>Paid receipt not sent:</b> ${esc(r.skip_reason || 'skipped')}. You can send the paid invoice yourself with <b>Email paid invoice</b>.`; }
    else if(r.status === 'failed'){ cls = 'warn'; html = `<b>Paid receipt could not be sent to ${to}:</b> ${esc(r.error || 'unknown error')}${r.attempts ? ` (tried ${r.attempts} time${r.attempts === 1 ? '' : 's'})` : ''}. You can send it yourself with <b>Email paid invoice</b>.`; }
    else { const mins = Math.round((Date.now() - new Date(r.created_at).getTime()) / 60000); if(mins >= 3){ cls = 'warn'; html = `The receipt to <b>${to}</b> was queued ${mins} minutes ago but has not gone out. The scheduled sender may not be running. Use <b>Email paid invoice</b> to send it now.`; } else html = `Paid receipt to <b>${to}</b> is queued; it goes out within a minute.`; }
  }
  box.className = 'est-receipt ' + cls; box.innerHTML = html;
}

function addRecommendedLines(){
  estCurrent.recs.filter(r => !estCurrent.lines.some(l => l.recommended_repair_id === r.id)).forEach(r => {
    estCurrent.lines.push({ item_type: 'labor', description: r.description, quantity: 1, unit_price: Number(estCurrent.org.labor_rate || 0), taxable: false, recommended_repair_id: r.id });
  });
}
function showEstError(msg){ const e = document.getElementById('estError'); if(e) e.textContent = msg; else relayNotice(msg, { kind: 'error' }); }

// v2.39: a draft invoice is finalized without emailing anyone (the same step "Email invoice" takes: draft -> unpaid), so a
// payment can be recorded at once. The same checks as before sending (customer, a line, a $0 total) apply, but not the mechanic (v2.70).
async function finalizeDraftInvoice(){
  const cur = estCurrent;
  if(!cur || cur.doc.kind !== 'invoice') return false;
  if(cur.doc.status !== 'draft') return true;
  collectEditor();
  if(!(await sendCheckOk(false, true)) || !estCurrent) return false;
  if(!(await saveEstimate()) || !estCurrent) return false;
  if(!(await relayConfirm({ title: relayFmt('Finalize the invoice?'), message: relayFmt('To take a payment the invoice is finalized. Nothing is emailed. You can still change it later with Edit.'), confirmText: relayFmt('Finalize') }))) return false;
  const id = estCurrent.doc.id;
  const { error } = await sb.from('invoices').update({ status: 'unpaid' }).eq('id', id).eq('status', 'draft');
  if(error){ showEstError(error.message); return false; }
  await afterChange(id);
  return !!estCurrent && estCurrent.doc.status !== 'draft';
}

async function saveEstimate(){
  if(!estCurrent) return false;
  collectEditor();
  const cur = estCurrent, d = cur.doc;   // the editor can be closed or reloaded while we wait on the database
  const bad = cur.lines.find(l => l.description.trim() && (!(l.quantity > 0) || l.unit_price < 0));
  if(bad){ showEstError('Each line needs a quantity above 0 and a price of 0 or more.'); return false; }
  const custEl = document.getElementById('estCust');
  if(docEditable(d) && custEl && !custEl.value.trim()){ showEstError('Enter the customer\'s name.'); return false; }
  const btn = document.getElementById('estSave'); if(btn) btn.disabled = true;
  const up = docEditable(d)
    ? { po_number: d.po_number, payment_terms: d.payment_terms, tax_rate: d.tax_rate, ...(d.discount_pct != null ? {} : { discount_amount: d.discount_amount, ...('discount_pct' in d ? { discount_pct: null } : {}) }), notes: d.notes, customer_email: d.customer_email,   // v2.68: a percent is worked out by the database
        customer_name: d.customer_name, customer_address: d.customer_address, unit_number: d.unit_number, invoice_date: d.invoice_date,
        ...(cur.units ? { facility: d.facility || null, trailer_pdf: d.trailer_pdf === 'summary' ? 'summary' : 'full', attach_csv: !!d.attach_csv } : {}) }
    : { customer_email: d.customer_email };
  const { error: e1 } = await sb.from('invoices').update(up).eq('id', d.id);
  let e2 = null, uids = null;
  // v2.26: the trailers first (0095), so each line can say which trailer it is for
  if(!e1 && docEditable(d) && cur.units && typeof mtSaveUnits === 'function'){ const r = await mtSaveUnits(cur); if(r.error) e2 = r.error; else uids = r.ids; }
  if(!e1 && !e2 && docEditable(d)){
    ({ error: e2 } = await sb.rpc('replace_invoice_items', { p_invoice: d.id, p_items: cur.lines.map(l => ({ ...(uids && l._uk && uids[l._uk] ? { invoice_unit_id: uids[l._uk] } : {}),
      description: l.description, quantity: l.quantity, unit_price: l.unit_price, item_type: l.item_type, taxable: !!l.taxable, recommended_repair_id: l.recommended_repair_id || null,
      ...(l.card_fee_pct != null ? { card_fee_pct: l.card_fee_pct, ...(l.fee_id ? { fee_id: l.fee_id } : {}) } : {}), ...(l.item_id ? { item_id: l.item_id } : {}),
      ...(l.service_title && l.card_fee_pct == null ? { service_title: l.service_title } : {}),
      ...(l.line_kind ? { line_kind: l.line_kind } : {}), ...(l.item_type === 'labor' && l.line_status ? { line_status: l.line_status } : {}),   // v2.62: status, technician, hours and timer stay
      ...(l.item_type === 'labor' && l.mechanic_id ? { mechanic_id: l.mechanic_id } : {}), ...(l.item_type === 'labor' && l.expected_hours != null ? { expected_hours: l.expected_hours } : {}),
      ...(l.item_type === 'labor' && (l.timer_seconds || l.timer_started_at) ? { timer_started_at: l.timer_started_at || null, timer_seconds: Number(l.timer_seconds || 0), pause_reason: l.pause_reason || null } : {}) })) }));   // v2.50 (0112): the work order's services stay
  }
  if(btn) btn.disabled = false;
  if(e1 || e2){ showEstError('Could not save: ' + (e1 || e2).message); return false; }
  await reloadDoc(d.id);
  return true;
}
async function reloadDoc(id){
  const keepRecs = estCurrent ? estCurrent.recs : [];
  await openEstimateEditor(id);
  if(estCurrent && !estCurrent.recs.length) estCurrent.recs = keepRecs;
}

async function sendEstimate(){
  if(!estCurrent) return;
  const id = estCurrent.doc.id;
  collectEditor();
  if(!(await sendCheckOk(false)) || !estCurrent) return;   // the editor may have been closed meanwhile
  if(docEditable(estCurrent.doc) && !(await saveEstimate())) return;
  const cur = estCurrent; if(!cur) return;   // saving reloads the editor: use the fresh copy, and stop if it was closed
  if(typeof relaySendDoc === 'function') return relaySendDoc(id, { onDone: () => afterChange(id) });   // v2.60: the Send window with the paper on the left
  const { data: token, error } = await sb.rpc('send_estimate_for_approval', { p_invoice: id });
  if(error){ showEstError(error.message); return; }
  const emailEl = document.getElementById('estEmail'), email = ((emailEl && emailEl.value) || '').trim();
  if(email){
    if(email !== cur.doc.customer_email) await sb.from('invoices').update({ customer_email: email }).eq('id', id);
    await emailDoc(id, email);
  } else {
    await copyText(approvalLink(token));
    recordsToast('No email on file — approval link copied. Paste it in a text or WhatsApp.');
  }
  afterChange(id);
}

async function emailDoc(id, email){
  const { data, error } = await sb.functions.invoke('send-invoice-email', { body: { invoiceId: id, recipientEmail: email } });
  if(error || (data && data.error)){ relayNotice('The estimate is saved, but the email did not go out. Try sending it again.', { kind: 'error', detail: error ? error.message : data.error }); return false; }
  recordsToast('Emailed to ' + email);
  return true;
}

async function recordPhoneApproval(){
  if(!estCurrent) return;
  const id = estCurrent.doc.id;
  if(docEditable(estCurrent.doc) && !(await saveEstimate())) return;
  const name = await relayAsk({ title: 'Record the approval', label: 'Who approved it?', placeholder: 'e.g. Dan, by phone', type: 'text', confirmText: 'Save' });
  if(name === null) return;
  const { error } = await sb.rpc('record_shop_approval', { p_invoice: id, p_name: name, p_note: null, p_declined_items: [] });
  if(error){ showEstError(error.message); return; }
  recordsToast('Approval recorded');
  afterChange(id);
}

async function copyText(text){
  try{ await navigator.clipboard.writeText(text); }
  catch(e){ prompt('Copy this link:', text); }
}

async function afterChange(id){
  if(typeof notifyKick === 'function') notifyKick();
  await reloadDoc(id);
  const ro = document.getElementById('roModal');
  if(estCurrent && estCurrent.doc.job_id && ro && !ro.classList.contains('hidden') && typeof openRepairOrder === 'function') openRepairOrder(estCurrent.doc.job_id);
  if(typeof refreshInvoices === 'function') refreshInvoices();
  if(typeof refreshCurrentView === 'function') refreshCurrentView();
}

function closeEstimateEditor(){
  document.getElementById('estModal').classList.add('hidden');
  const ro = document.getElementById('roModal');
  if(!ro || ro.classList.contains('hidden')) document.body.classList.remove('modal-open');
  estCurrent = null; estEditUnlocked = null;
  const body = document.getElementById('estBody'); if(body) body.dataset.doc = '';
  if(typeof wpAfterEditor === 'function') wpAfterEditor();   // v2.64: the work order under it shows the change
}

document.addEventListener('click', (e) => {
  if(e.target.id === 'estModal' || e.target.closest('#estClose')) closeEstimateEditor();
  const o = e.target.closest('.inv-open-editor');
  if(o){ e.preventDefault(); relayOpenDoc(Number(o.dataset.doc)); }
});
document.addEventListener('keydown', (e) => {
  const o = document.getElementById('estModal');
  if(e.key === 'Escape' && o && !o.classList.contains('hidden')){ e.stopImmediatePropagation(); closeEstimateEditor(); }
}, true);


// A location's own rate, if it has one (null means "use the company's").
function locRate(locationId, field){
  const all = (typeof window !== 'undefined' && window.relayAllLocations) || [];
  const l = all.find(x => x.id === locationId) || (typeof chosenLocation === 'function' ? chosenLocation() : null);
  const v = l ? l[field] : null;
  return v == null || v === '' ? null : Number(v);
}
