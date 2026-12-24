// ============================================================
// Relay v2.12 — Counter sale ("+ Sale"): parts sold over the counter, no repair (idea from Douglas's BigShop review).
// One short form: the customer (or Walk-in), the parts from the shop's own list (price from the list, can be changed),
// tax as on invoices, and how they paid (or "Bill them later"). Saving is ONE database step (counter_sale, migration 0086):
// a "Counter sale" work order, its parts (stock goes down, the cost is kept), its invoice, the card fee if ticked, and the
// payment. The invoice then opens, to print or email it like any other.
// ============================================================
const SALE = { items: [], lines: [], taxRate: 0, cardPct: 0, fees: null, custs: [], busy: false };
const SALE_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const SALE_PAY = [['cash', 'Cash'], ['card', 'Card'], ['zelle', 'Zelle'], ['check', 'Check'], ['ach', 'Bank transfer (ACH)'], ['money_code', 'Money code'], ['other', 'Other'], ['', 'Bill them later']];
const saleMoney = n => '$' + (Math.round(Number(n || 0) * 100) / 100).toFixed(2);

function saleCan(){ return typeof session !== 'undefined' && session && session.role === 'shop' && (typeof can !== 'function' || can('billing')); }

async function openCounterSale(){
  if(!saleCan()) return;
  SALE.lines = [];
  const [items, org, fee, custs] = await Promise.all([
    sb.from('inventory_items').select('id, name, part_number, unit_price, track_stock, brand').eq('org_id', session.orgId).eq('active', true).order('name').limit(3000),
    sb.from('organizations').select('default_tax_rate').eq('id', session.orgId).maybeSingle(),
    sb.from('organizations').select('card_fee_percent').eq('id', session.orgId).maybeSingle(),
    typeof relayCustomers === 'function' ? relayCustomers(true) : Promise.resolve([])]);   // type any name (custpick.js), with "tax exempt"
  SALE.items = items.data || [];
  SALE.taxRate = Number((org.data || {}).default_tax_rate || 0);
  SALE.cardPct = !fee.error && fee.data ? Number(fee.data.card_fee_percent || 0) : 0;
  { const list = typeof loadShopFees === 'function' ? await loadShopFees(session.orgId) : null;   // v2.19 (0090): the shop's own fees
    SALE.fees = list && list.length ? list.filter(f => f.pay_method) : null; }
  SALE.custs = (Array.isArray(custs) ? custs : []).filter(c => c.active !== false);
  const f = document.createElement('div'); f.className = 'rec-form sale-form'; f.id = 'saleForm';
  f.innerHTML = `<p class="meta">${esc(SALE_T('Parts sold over the counter, without a repair. Relay makes the invoice and takes the parts out of stock.'))}</p>
    ${relayCustomerFieldHtml('saleCust', SALE_T('Customer'), '', SALE_T('Leave empty for a walk-in, or type a name'))}
    <div class="field sale-find"><label for="saleFind">${esc(SALE_T('Add a part'))}</label>
      <input id="saleFind" type="search" autocomplete="off" placeholder="${esc(SALE_T('Search name, part # or brand'))}">
      <div class="sale-results hidden" id="saleResults" role="listbox"></div></div>
    <div class="sale-lines" id="saleLines"></div>
    <div class="sale-totals" id="saleTotals"></div>
    <div class="rec-grid">
      <div class="field"><label for="salePay">${esc(SALE_T('Paid now?'))}</label><select id="salePay">${SALE_PAY.map(([k, l]) => `<option value="${k}">${esc(SALE_T(l))}</option>`).join('')}</select></div>
      <div class="field" id="saleRefField"><label for="saleRef" id="saleRefLabel">${esc(SALE_T('Reference (optional)'))}</label><input id="saleRef" maxlength="80"></div>
    </div>
    <label class="pay-cardfee hidden" id="saleFeeBox"><input type="checkbox" id="saleFee" checked> <span id="saleFeeTxt"></span></label>
    <div class="field"><label for="saleNote">${esc(SALE_T('Note (optional)'))}</label><input id="saleNote" maxlength="300" placeholder="${esc(SALE_T('e.g. Picked up by the driver'))}"></div>
    <p class="form-error" id="saleErr" role="alert"></p>
    <div class="job-actions"><button type="button" class="btn-primary" id="saleGo">${esc(SALE_T('Save the sale'))}</button></div>`;
  if(typeof openFormSheet === 'function') openFormSheet(SALE_T('Counter sale'), [f]); else document.body.appendChild(f);
  const find = f.querySelector('#saleFind'), res = f.querySelector('#saleResults');
  find.oninput = () => saleShowResults(find.value);
  find.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); const first = res.querySelector('[data-additem]'); if(first) first.click(); } if(e.key === 'Escape') res.classList.add('hidden'); };
  res.onclick = e => { const b = e.target.closest('[data-additem]'); if(!b) return; saleAdd(Number(b.dataset.additem)); find.value = ''; res.classList.add('hidden'); find.focus(); };
  f.querySelector('#salePay').onchange = saleDraw;
  relayCustomerFieldWire(f.querySelector('#saleCust'), SALE.custs, () => saleRefresh());
  const hint = f.querySelector('#saleCustHint'), cin = f.querySelector('#saleCust');
  const walk = () => { if(!cin.value.trim() && hint) hint.textContent = SALE_T('Walk-in (no customer)'); }; cin.addEventListener('input', walk); walk();
  f.querySelector('#saleFee').onchange = saleDraw;
  f.querySelector('#saleGo').onclick = saleSave;
  saleDraw();
  setTimeout(() => find.focus(), 50);
}
function saleShowResults(q){
  const res = document.getElementById('saleResults'); if(!res) return;
  q = String(q || '').trim().toLowerCase();
  if(!q){ res.classList.add('hidden'); res.innerHTML = ''; return; }
  const hits = SALE.items.filter(i => [i.name, i.part_number, i.brand].some(v => v && String(v).toLowerCase().includes(q))).slice(0, 8);
  res.innerHTML = hits.length ? hits.map(i => `<button type="button" class="sale-hit" data-additem="${i.id}" role="option"><b>${esc(i.name)}</b>${i.part_number ? ` <span class="meta">${esc(i.part_number)}</span>` : ''}<span class="sale-hit-price">${saleMoney(i.unit_price)}</span></button>`).join('')
    : `<p class="meta sale-none">${esc(SALE_T('No part matches. Add it in Parts & inventory first.'))}</p>`;
  res.classList.remove('hidden');
}
function saleAdd(id){
  const it = SALE.items.find(i => i.id === id); if(!it) return;
  const have = SALE.lines.find(l => l.item_id === id);
  if(have) have.qty += 1; else SALE.lines.push({ item_id: id, name: it.name, part_number: it.part_number, qty: 1, unit_price: Number(it.unit_price || 0) });
  saleDraw();
}
// v2.19: the fees tied to this way of paying (the shop's list), or before 0090 the one card fee
function saleFeesFor(pay){
  if(!pay) return [];
  if(SALE.fees) return SALE.fees.filter(f => f.pay_method === pay);
  return pay === 'card' && SALE.cardPct > 0 ? [{ name: 'Card fee', percent: SALE.cardPct, pay_method: 'card', legacy: true }] : [];
}
function saleTotals(){
  const cust = document.getElementById('saleCust'), m = cust && typeof relayCustomerMatch === 'function' ? relayCustomerMatch(cust.value, SALE.custs) : null;
  const rate = m && m.tax_exempt ? 0 : SALE.taxRate;
  const sub = SALE.lines.reduce((s, l) => s + l.qty * l.unit_price, 0), tax = Math.round(sub * rate) / 100;
  const pay = (document.getElementById('salePay') || {}).value, mine = saleFeesFor(pay);
  const feeOn = mine.length > 0 && !!(document.getElementById('saleFee') || {}).checked;
  const fees = feeOn ? mine.map(f => ({ ...f, amt: Math.round((sub + tax) * f.percent) / 100 })) : [];   // each from the parts and tax, never a fee on a fee
  const fee = fees.reduce((a, f) => a + f.amt, 0);
  return { sub, tax, rate, fee, fees, mine, total: Math.round((sub + tax + fee) * 100) / 100, pay, feeOn };
}
function saleDraw(){
  const box = document.getElementById('saleLines'); if(!box) return;
  box.innerHTML = SALE.lines.length ? SALE.lines.map((l, i) => `<div class="sale-line" data-li="${i}"><span class="sale-name"><b>${esc(l.name)}</b>${l.part_number ? ` <span class="meta">${esc(l.part_number)}</span>` : ''}</span>
      <input type="number" class="sale-qty" min="0.01" step="1" inputmode="decimal" value="${l.qty}" aria-label="${esc(SALE_T('Quantity'))}">
      <input type="number" class="sale-price" min="0" step="0.01" inputmode="decimal" value="${l.unit_price}" aria-label="${esc(SALE_T('Price'))}">
      <span class="sale-amt">${saleMoney(l.qty * l.unit_price)}</span><button type="button" class="el-del" data-saledel="${i}" aria-label="${esc(SALE_T('Remove'))}">×</button></div>`).join('')
    : `<p class="meta sale-empty">${esc(SALE_T('No parts yet: search above and pick one.'))}</p>`;
  box.querySelectorAll('.sale-line').forEach(row => {
    const l = SALE.lines[Number(row.dataset.li)];
    row.querySelector('.sale-qty').oninput = e => { l.qty = Math.max(0, Number(e.target.value) || 0); saleRefresh(row, l); };
    row.querySelector('.sale-price').oninput = e => { l.unit_price = Math.max(0, Number(e.target.value) || 0); saleRefresh(row, l); };
  });
  box.querySelectorAll('[data-saledel]').forEach(b => b.onclick = () => { SALE.lines.splice(Number(b.dataset.saledel), 1); saleDraw(); });
  saleRefresh();
}
function saleRefresh(row, l){
  if(row && l){ const a = row.querySelector('.sale-amt'); if(a) a.textContent = saleMoney(l.qty * l.unit_price); }
  const t = saleTotals(), box = document.getElementById('saleTotals'); if(!box) return;
  box.innerHTML = `<div><span>${esc(SALE_T('Subtotal'))}</span><b>${saleMoney(t.sub)}</b></div>`
    + `<div><span>${esc(SALE_T('Tax ({p}%)', { p: t.rate }))}</span><b>${saleMoney(t.tax)}</b></div>`
    + t.fees.map(f => `<div><span>${esc(f.legacy ? SALE_T('Card fee ({p}%)', { p: f.percent }) : feeLabel(f))}</span><b>${saleMoney(f.amt)}</b></div>`).join('')
    + `<div class="sale-total"><span>${esc(SALE_T('Total'))}</span><b>${saleMoney(t.total)}</b></div>`;
  const feeBox = document.getElementById('saleFeeBox');
  if(feeBox){ feeBox.classList.toggle('hidden', !t.mine.length);
    document.getElementById('saleFeeTxt').textContent = t.mine.length === 1 && t.mine[0].legacy ? SALE_T('Add the card fee ({p}%)', { p: t.mine[0].percent })
      : SALE_T('Add {f}', { f: t.mine.map(feeLabel).join(' + ') }); }
  const refF = document.getElementById('saleRefField'), refL = document.getElementById('saleRefLabel');
  if(refF) refF.classList.toggle('hidden', !t.pay);
  if(refL) refL.textContent = SALE_T(t.pay === 'check' ? 'Check number (required)' : t.pay === 'money_code' ? 'Money code (required)' : t.pay === 'card' ? 'Card receipt / last 4 (optional)' : 'Reference (optional)');
  const go = document.getElementById('saleGo');
  if(go) go.textContent = t.pay ? SALE_T('Save the sale: {m} paid', { m: saleMoney(t.total) }) : SALE_T('Save the sale: bill {m}', { m: saleMoney(t.total) });
}
async function saleSave(){
  if(SALE.busy) return;
  const err = document.getElementById('saleErr'); err.textContent = '';
  const lines = SALE.lines.filter(l => l.qty > 0);
  if(!lines.length){ err.textContent = SALE_T('Add at least one part.'); document.getElementById('saleFind').focus(); return; }
  const t = saleTotals(), ref = document.getElementById('saleRef').value.trim();
  if(t.pay === 'check' && !ref){ err.textContent = SALE_T('Enter the check number.'); document.getElementById('saleRef').focus(); return; }
  if(t.pay === 'money_code' && !ref){ err.textContent = SALE_T('Enter the money code.'); document.getElementById('saleRef').focus(); return; }
  const go = document.getElementById('saleGo'); SALE.busy = true; go.disabled = true;
  const c = await relayFindOrMakeCustomer(document.getElementById('saleCust').value);   // empty = walk-in; a new name is added
  if(c.error){ SALE.busy = false; go.disabled = false; err.textContent = c.error; return; }
  const { data, error } = await sb.rpc('counter_sale', { p_customer: c.customerId || null, p_lines: lines.map(l => ({ item_id: l.item_id, qty: l.qty, unit_price: l.unit_price })),
    p_pay_method: t.pay || null, p_pay_ref: ref || null, p_card_fee: t.feeOn, p_note: document.getElementById('saleNote').value.trim() || null, p_location: null });
  SALE.busy = false; go.disabled = false;
  if(error || !data){ err.textContent = (error && error.message) || SALE_T('The sale could not be saved.'); return; }
  if(typeof closeFormSheet === 'function') closeFormSheet();
  if(typeof recordsToast === 'function') recordsToast(SALE_T('Counter sale saved: {d}', { d: data.doc_number || '' }));
  if(typeof refreshDocsTable === 'function') refreshDocsTable(true);
  if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(data.invoice_id));   // to print or email it
}
