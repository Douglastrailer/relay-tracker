// ============================================================
// RelayFleet — v2.68: prices for one customer (Douglas 23 Dec: "Yes, build it"; pictures design-docs/v268-plan/). Database: 0122.
// The box on the customer's form (own labor rate, discount in percent) and the note on each new estimate and invoice.
// The database puts the prices on a new paper and works out the discount; before 0122 nothing of this shows.
// ============================================================
const CPR = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const cprM = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cprPct = p => String(Number(p));
const cprDraft = d => !!d && (d.status === 'draft' || (d.kind === 'estimate' && d.status === 'changes_requested'));
// { ok: the database has 0122, p: this customer's prices or null }
async function cprLoad(id){
  if(!id) return { ok: true, p: null };
  try { const { data, error } = await sb.from('customer_prices').select('labor_rate, rate_name, discount_pct').eq('customer_id', id).maybeSingle(); return error ? { ok: false, p: null } : { ok: true, p: data || null }; }
  catch(_){ return { ok: false, p: null }; }
}
// the discount of a paper as the database works it out: percent of labor and parts, not of fees, not of declined lines
function cprDiscount(doc, lines){
  if(!doc || doc.discount_pct == null) return Number((doc || {}).discount_amount || 0);
  const base = (lines || []).filter(l => ['labor', 'part'].includes(l.item_type) && l.card_fee_pct == null && l.customer_decision !== 'declined').reduce((t, l) => t + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
  return Math.round(base * Number(doc.discount_pct) + 1e-7) / 100;
}
const cprDiscLabel = doc => (doc && doc.discount_pct != null ? CPR('Discount ({p}%)', { p: cprPct(doc.discount_pct) }) : CPR('Discount'));
const cprWords = (rate, name, pct) => [rate != null ? [name, CPR('{m} / hour', { m: cprM(rate) })].filter(Boolean).join(' ') : '', pct != null ? CPR('{p}% discount', { p: cprPct(pct) }) : ''].filter(Boolean).join(' · ');

// Natasha drafts labor at the shop's rate: on a paper with the customer's rate those lines take that one
const cprNatasha = (l, shop, own) => (own != null && (l.item_type || 'labor') === 'labor' && Math.abs(Number(l.unit_price) - (Number(shop) || 125)) < 0.005 ? Number(own) : Number(l.unit_price) || 0);

// ---------------- the note on an estimate or invoice ----------------
// own: the customer's prices now (cprLoad().p). Nothing to say: ''.
function cprNote(doc, own){
  if(!doc || typeof canBill === 'function' && !canBill()) return '';
  if(doc.own_prices && (doc.customer_rate != null || doc.discount_pct != null))
    return `<div class="cpr-note"><span><b>${esc(CPR('Prices for this customer:'))}</b> ${esc(cprWords(doc.customer_rate, doc.customer_rate_name, doc.discount_pct))}</span>${cprDraft(doc) ? `<button type="button" class="pg-b is-s" data-cpr="0">${esc(CPR('Use shop prices'))}</button>` : ''}</div>`;
  if(own && cprDraft(doc) && 'own_prices' in doc && !doc.own_prices && !doc.counter_sale)
    return `<div class="cpr-note is-off"><span>${esc(CPR('Shop prices here. This customer has own prices:'))} ${esc(cprWords(own.labor_rate, own.rate_name, own.discount_pct))}</span><button type="button" class="pg-b is-s" data-cpr="1">${esc(CPR('Use customer prices'))}</button></div>`;
  return '';
}
function cprWire(box, docId, before, after){
  box.querySelectorAll('[data-cpr]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    if((await before()) === false){ b.disabled = false; return; }
    const { error } = await sb.rpc('invoice_use_prices', { p_invoice: Number(docId), p_customer: b.dataset.cpr === '1' });
    if(error){ b.disabled = false; relayFail(error, 'Could not change the prices'); return; }
    recordsToast(CPR(b.dataset.cpr === '1' ? 'Customer prices are on this one' : 'Shop prices are on this one')); after();
  });
}
// the work order's Work tab
function cprWork(){
  const W = wo3W, work = document.getElementById('wo3Work'); if(!W || !work || !W.billing) return;
  const html = cprNote(W.doc, W.own); if(!html) return;
  const at = work.querySelector('.wo3-svc') || work.firstElementChild; if(!at) return;
  at.insertAdjacentHTML('beforebegin', html);
  cprWire(work, W.doc.id, async () => { await wo3Flush(); return wo3W === W; }, () => { if(typeof openRepairOrder === 'function') openRepairOrder(W.job.id); });
}
// the editor
function cprEditor(){
  const cur = estCurrent, sec = document.querySelector('#estBody [data-sec="work"]'); if(!cur || !sec) return;
  const html = cprNote(cur.doc, cur.own); if(!html) return;
  sec.insertAdjacentHTML('beforebegin', html);
  cprWire(document.getElementById('estBody'), cur.doc.id, () => saveEstimate(), () => reloadDoc(cur.doc.id));
}

// ---------------- the box on the customer's form ----------------
let cprForm = null;   // { shop, rates, was } while the box is on the form
async function cprFormInit(c){
  const box = document.getElementById('cfPrices'); cprForm = null; if(!box) return;
  if(typeof canBill === 'function' && !canBill()) return;
  const [r, org] = await Promise.all([cprLoad(c ? c.id : -1), sb.from('organizations').select('labor_rate, labor_rates').eq('id', session.orgId).maybeSingle()]);
  if(!r.ok || !box.isConnected) return;   // before 0122, or the form was closed
  const o = (org && org.data) || {}, lr = typeof locRate === 'function' && typeof currentLocationId === 'function' ? locRate(currentLocationId(), 'labor_rate') : null;
  const shop = Number(lr != null ? lr : o.labor_rate || 0), rates = (Array.isArray(o.labor_rates) ? o.labor_rates : []).filter(x => x && x.name && Number(x.rate) > 0), p = r.p || {};
  cprForm = { shop, rates, was: r.p };
  const own = p.labor_rate != null, hit = own ? rates.findIndex(x => x.name === p.rate_name && Math.abs(Number(x.rate) - Number(p.labor_rate)) < 0.005) : -1, sel = !own ? (rates.length ? 0 : -1) : hit;
  box.innerHTML = `<h4>${esc(CPR('Prices for this customer'))}</h4><span class="meta">${esc(CPR('Used by itself on every new estimate and invoice. You can still change it on each one.'))}</span>
    <div class="cpr-sw"><label class="cpr-tg"><input type="checkbox" id="cprRateOn"${own ? ' checked' : ''}><i></i><span><b>${esc(CPR('Own labor rate'))}</b><small>${esc(CPR('Your shop rate is {m} / hour', { m: cprM(shop) }))}</small></span></label>
      <span class="cpr-in" id="cprRateBox">${rates.length ? `<select id="cprRateSel" aria-label="${esc(CPR('Own labor rate'))}">${rates.map((x, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(x.name)}: ${esc(CPR('{m} / hour', { m: cprM(x.rate) }))}</option>`).join('')}<option value="-1"${sel === -1 ? ' selected' : ''}>${esc(CPR('Other rate…'))}</option></select>` : ''}<span class="cpr-num" id="cprRateNum">$ <input id="cprRate" type="number" min="0" max="10000" step="0.01" inputmode="decimal" aria-label="${esc(CPR('Rate for one hour'))}" value="${own && sel === -1 ? Number(p.labor_rate) : ''}"></span></span></div>
    <div class="cpr-sw"><label class="cpr-tg"><input type="checkbox" id="cprDiscOn"${p.discount_pct != null ? ' checked' : ''}><i></i><span><b>${esc(CPR('Discount'))}</b><small>${esc(CPR('Taken off labor and parts, before tax'))}</small></span></label>
      <span class="cpr-in" id="cprDiscBox"><span class="cpr-num"><input id="cprDisc" type="number" min="0" max="100" step="0.5" inputmode="decimal" aria-label="${esc(CPR('Discount'))} %" value="${p.discount_pct != null ? Number(p.discount_pct) : ''}"> %</span></span></div>
    <div class="cpr-ex" id="cprEx"></div>`;
  box.classList.remove('hidden');
  box.querySelectorAll('input, select').forEach(x => { x.oninput = cprFormShow; x.onchange = cprFormShow; });
  cprFormShow();
}
// what the box says now: { rate, name, pct } or { err }
function cprFormRead(){
  const $ = i => document.getElementById(i); if(!cprForm || !$('cprRateOn')) return null;
  const out = { rate: null, name: null, pct: null };
  if($('cprRateOn').checked){
    const s = $('cprRateSel'), i = s ? Number(s.value) : -1;
    if(i >= 0){ out.rate = Number(cprForm.rates[i].rate); out.name = String(cprForm.rates[i].name).slice(0, 40); }
    else { out.rate = Math.round(parseFloat($('cprRate').value) * 100) / 100; if(!(out.rate > 0 && out.rate <= 10000)) return { err: 'Enter this customer’s labor rate, or switch it off.' }; }
  }
  if($('cprDiscOn').checked){ out.pct = Math.round(parseFloat($('cprDisc').value) * 100) / 100; if(!(out.pct > 0 && out.pct <= 100)) return { err: 'Enter a discount above 0 and up to 100 percent, or switch it off.' }; }
  return out;
}
function cprFormShow(){
  const $ = i => document.getElementById(i), r = cprFormRead(), s = $('cprRateSel');
  $('cprRateBox').classList.toggle('hidden', !$('cprRateOn').checked); $('cprRateNum').classList.toggle('hidden', !!s && Number(s.value) >= 0); $('cprDiscBox').classList.toggle('hidden', !$('cprDiscOn').checked);
  const ex = $('cprEx'), on = r && !r.err && (r.rate != null || r.pct != null); ex.classList.toggle('hidden', !on); if(!on) return;
  const full = 2 * cprForm.shop + 100, now = (2 * (r.rate != null ? r.rate : cprForm.shop) + 100) * (1 - (r.pct || 0) / 100);
  ex.textContent = CPR('Example: 2 hours of labor and $100 in parts is {a} before tax, not {b}.', { a: cprM(now), b: cprM(full) });
}
// after the customer itself was saved; returns the reason when it did not work
async function cprFormSave(id){
  const r = cprFormRead(); if(!r) return '';
  const w = cprForm.was || {}, same = (a, b) => (a == null ? b == null : b != null && Math.abs(Number(a) - Number(b)) < 0.005);
  if(same(r.rate, w.labor_rate) && same(r.pct, w.discount_pct) && (r.name || null) === (w.rate_name || null)) return '';
  const { error } = await sb.rpc('customer_prices_set', { p_customer: id, p_rate: r.rate, p_rate_name: r.name, p_pct: r.pct });
  return error ? friendlyError(error).message : '';
}
