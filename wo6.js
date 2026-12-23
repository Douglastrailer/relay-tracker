// ============================================================
// Relay v2.62 — the rest of BigShop's work order (Douglas 21 Dec 2026: "Yes, start release 3"; checklist
// docs/WORK-ORDER-EXACTLY-BIGSHOP-2026-12-21.md, release 3). Database: migration 0117.
//  services: a timer on each labor line (Start · Pause asks why · Complete), ✦ AI hours in EXP, the shop's rate list in RATE;
//  right side: the Balance due breakdown like BigShop (Labor, Parts & Materials, Tires, Shop Supplies ✎, Waste Tire Fees, EPA ✎,
//  Discount ✎, Subtotal, Tax On/Off, Grand Total, You save), editable dates (Created, Invoiced, each payment), labor times in the
//  Timeline, the QuickBooks box, tiles (Edit · POs · Inv · Profit · Audit · Delete);
//  windows: Record Payment (Full Balance, payment-method cards) and Payment Receipt Ready (Print · Email · Text);
//  inspections: full screen like BigShop (progress, counters, ✓ ⚠ ✗ n/a, notes with Undo · AI Rewrite · 🎤, Photo / Video / File,
//  + Add Custom Item, items remaining, Exit) and Send Inspection to Customer (the report link by email or text).
// ============================================================
const W6 = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const w6Money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const w6Esc = s => (typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
let w6 = { rates: null, ratesOrg: null, tick: null, qbo: {}, rcptArm: null };

// ---------------- labor timers ----------------
function w6Secs(l){ return Number(l.timer_seconds || 0) + (l.timer_started_at ? Math.max(0, (Date.now() - new Date(l.timer_started_at).getTime()) / 1000) : 0); }
function w6Dur(s){ s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); }
function w6HM(s){ s = Math.max(0, Math.round(s / 60)); const h = Math.floor(s / 60), m = s % 60; return h ? W6('{h}h {m}m', { h, m }) : W6('{m}m', { m }); }
const W6_WHY = ['Waiting for parts', 'Waiting for approval', 'Waiting for the customer', 'End of shift', 'Break', 'Moved to another job'];

// BigShop: pausing a labor asks why (quick choices, or type it)
function w6PauseReason(desc){
  if(window.__relayTestHooks && window.__relayTestHooks.pauseWhy) return Promise.resolve(window.__relayTestHooks.pauseWhy(desc));
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'wo3-modal w6-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="wo3-modal-card w6-why"><div class="wo3-modal-head"><div><h3>⏸ ${w6Esc(W6('Why is the work paused?'))}</h3><p class="wo3-sub">${w6Esc(desc || '')}</p></div><button type="button" class="wo3-icon" data-x aria-label="${w6Esc(W6('Close'))}">×</button></div>
      <div class="w6-why-body"><div class="w6-chips">${W6_WHY.map(w => `<button type="button" class="w6-chip" data-why="${w6Esc(w)}">${w6Esc(W6(w))}</button>`).join('')}</div>
        <textarea class="w5-in" id="w6WhyIn" rows="2" maxlength="200" placeholder="${w6Esc(W6('Or type the reason'))}"></textarea><p class="form-error" id="w6WhyErr" role="alert"></p></div>
      <div class="wo3-modal-foot"><span class="wo3-right"></span><button type="button" class="ghost-btn" data-x>${w6Esc(W6('Cancel'))}</button><button type="button" class="w5-btn is-ok" id="w6WhyGo">⏸ ${w6Esc(W6('Pause'))}</button></div></div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector('#w6WhyIn');
    const done = v => { document.removeEventListener('keydown', key, true); ov.remove(); resolve(v); };
    const key = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); done(null); } };
    document.addEventListener('keydown', key, true);
    ov.querySelectorAll('[data-x]').forEach(b => b.onclick = () => done(null));
    ov.querySelectorAll('[data-why]').forEach(b => b.onclick = () => { inp.value = W6(b.dataset.why); ov.querySelectorAll('[data-why]').forEach(x => x.classList.toggle('is-on', x === b)); });
    ov.querySelector('#w6WhyGo').onclick = () => { const v = inp.value.trim(); if(v.length < 2){ ov.querySelector('#w6WhyErr').textContent = W6('Pick or type a reason.'); inp.focus(); return; } done(v.slice(0, 200)); };
    setTimeout(() => inp.focus(), 20);
  });
}
async function w6Timer(l, action, seconds){
  const W = wo3W; if(!W || !l) return false;
  if(W.edit && (W.timer || !l.id)) await wo3SaveLines();   // a new line gets its id from the save
  if(wo3W !== W) return false;
  if(!l.id){ if(typeof relayNotice === 'function') relayNotice(W6('Name the labor line first, then start its timer.')); return false; }
  let reason = null;
  if(action === 'pause'){ reason = await w6PauseReason(l.description); if(!reason) return false; }
  const { data, error } = await sb.rpc('wo_line_timer', { p_item: Number(l.id), p_action: action, p_reason: reason, p_seconds: seconds != null ? Math.round(seconds) : null });
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the timer'); return false; }
  const d = data || {};
  l.line_status = d.status || l.line_status; l.timer_started_at = d.started_at || null; l.timer_seconds = Number(d.seconds || 0);
  if(action === 'pause') l.pause_reason = d.reason || reason; else if(action !== 'set') l.pause_reason = null;
  if(wo3W === W){ wo3RenderWork(); wo3Money_(W.job, W.doc, W.lines.filter(x => (x.description || '').trim()), W.billing); }
  if(typeof wdAuto === 'function') wdAuto(W.job, action);   // v2.65: the work order's status follows (wodocs.js)
  return true;
}
// the status list on a labor line uses the timer for In progress / Paused / Complete (BigShop: a running clock, Pause asks why)
async function w6StatusChange(sel){
  const W = wo3W; if(!W || sel.dataset.f !== 'line_status') return false;
  const l = W.lines[Number(sel.dataset.i)]; if(!l || l.item_type !== 'labor') return false;
  const act = { in_progress: 'start', paused: 'pause', complete: 'complete' }[sel.value]; if(!act) return false;
  if(!l.id && !W.edit) return false;
  const ok = await w6Timer(l, act);
  if(!ok && wo3W === W) wo3RenderWork();
  return true;
}
function w6TickStart(){
  if(w6.tick) clearInterval(w6.tick);
  w6.tick = setInterval(() => {
    const W = wo3W, run = document.querySelectorAll('#wo3Work .w6-timer.is-run');
    if(!W || !run.length){ clearInterval(w6.tick); w6.tick = null; return; }
    run.forEach(b => { const l = W.lines[Number(b.dataset.w6t)]; if(l) b.querySelector('.w6-t').textContent = w6Dur(w6Secs(l)); });
  }, 1000);
}

// ---------------- the shop's labor rates (Settings) ----------------
async function w6Rates(orgId){
  if(w6.ratesOrg === orgId && w6.rates) return w6.rates;
  w6.ratesOrg = orgId; w6.rates = [];
  try { const { data, error } = await sb.from('organizations').select('labor_rates').eq('id', orgId).maybeSingle(); if(!error && data && Array.isArray(data.labor_rates)) w6.rates = data.labor_rates.filter(r => r && r.name && Number(r.rate) >= 0); } catch(_){}
  return w6.rates;
}
function w6RatesSettings(list){
  const box = document.getElementById('billingRates'); if(!box) return;
  const rows = (Array.isArray(list) ? list : []).slice(0, 12);
  const draw = () => {
    box.innerHTML = rows.map((r, i) => `<div class="w6-rate-row"><input class="w6-rate-name" data-i="${i}" maxlength="40" placeholder="${w6Esc(W6('Name, e.g. VIP'))}" value="${w6Esc(r.name || '')}" aria-label="${w6Esc(W6('Rate name'))}"><span>$</span><input class="w6-rate-val" data-i="${i}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="85" value="${r.rate != null && r.rate !== '' ? w6Esc(String(r.rate)) : ''}" aria-label="${w6Esc(W6('Rate per hour'))}"><span>/hr</span><button type="button" class="text-btn danger" data-del="${i}" aria-label="${w6Esc(W6('Remove this rate'))}">×</button></div>`).join('')
      + (rows.length < 12 ? `<button type="button" class="ghost-btn" id="billingRateAdd">+ ${w6Esc(W6('Add rate'))}</button>` : '');
    box.querySelectorAll('.w6-rate-name').forEach(i => i.oninput = () => { rows[i.dataset.i].name = i.value; });
    box.querySelectorAll('.w6-rate-val').forEach(i => i.oninput = () => { rows[i.dataset.i].rate = i.value; });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { rows.splice(Number(b.dataset.del), 1); draw(); });
    const add = document.getElementById('billingRateAdd'); if(add) add.onclick = () => { rows.push({ name: '', rate: '' }); draw(); const n = box.querySelectorAll('.w6-rate-name'); if(n.length) n[n.length - 1].focus(); };
  };
  box.dataset.ready = '1'; box.__rows = rows; draw();
}
function w6RatesRead(){
  const box = document.getElementById('billingRates'); if(!box || box.dataset.ready !== '1') return undefined;
  return (box.__rows || []).map(r => ({ name: String(r.name || '').trim().slice(0, 40), rate: Math.round(Math.min(10000, Math.max(0, parseFloat(r.rate))) * 100) / 100 }))
    .filter(r => r.name && Number.isFinite(r.rate));
}

// ---------------- after each redraw of the Services card ----------------
async function wo6AfterRender(){
  const W = wo3W, work = document.getElementById('wo3Work'); if(!W || !work || !W.billing) return;
  const live = W.edit || (typeof wo3LiveDoc === 'function' && wo3LiveDoc());
  let running = false;
  work.querySelectorAll('tr[data-i]').forEach(tr => {
    const i = Number(tr.dataset.i), l = W.lines[i]; if(!l || l.item_type !== 'labor') return;
    // STATUS: the timer
    const st = tr.querySelector('.wo3-st2');
    if(st && !st.querySelector('.w6-timer')){
      const run = !!l.timer_started_at, secs = w6Secs(l); if(run) running = true;
      const can = live && (l.id || W.edit) && l.line_status !== 'complete';
      st.insertAdjacentHTML('beforeend', `<button type="button" class="w6-timer${run ? ' is-run' : ''}${l.line_status === 'paused' ? ' is-paused' : ''}" data-w6t="${i}"${can ? '' : ' disabled'} title="${w6Esc(run ? W6('Pause (asks why)') : l.line_status === 'complete' ? W6('Complete') : W6('Start the timer'))}">${run ? '⏸' : l.line_status === 'complete' ? '✓' : '▶'} <span class="w6-t">${w6Esc(w6Dur(secs))}</span></button>${l.line_status === 'paused' && l.pause_reason ? `<span class="w6-why-tag" title="${w6Esc(W6('Paused'))}">⏸ ${w6Esc(l.pause_reason)}</span>` : ''}`);
      const b = st.querySelector('.w6-timer');
      b.onclick = () => w6Timer(l, l.timer_started_at ? 'pause' : 'start');
    }
    if(!W.edit) return;
    // EXP: ✦ Natasha suggests the hours
    const ex = tr.querySelector('.wo3-exp');
    if(ex && !ex.querySelector('.w6-aihrs')){
      ex.insertAdjacentHTML('beforeend', `<button type="button" class="w6-aihrs" title="${w6Esc(W6('Natasha suggests the hours'))}" aria-label="${w6Esc(W6('Natasha suggests the hours'))}">✦</button>`);
      ex.querySelector('.w6-aihrs').onclick = () => w6AiHours(l, ex.querySelector('.w6-aihrs'));
    }
    // RATE: the shop's rate list
    if(w6.ratesOrg === W.job.org_id && w6.rates && w6.rates.length){
      const pc = tr.querySelector('input[data-f="unit_price"]'), td = pc && pc.closest('td');
      if(td && !td.querySelector('.w6-rate')){
        const opts = [{ name: W6('Default'), rate: Number(W.shopRate != null ? W.shopRate : W.rate || 0) }].concat(w6.rates.map(r => ({ name: r.name, rate: Number(r.rate) })));
        if(!opts.some(o => Math.abs(o.rate - Number(W.rate || 0)) < 0.005)) opts.push({ name: W6('This customer'), rate: Number(W.rate) });   // v2.68: the customer's own rate
        const cur = opts.find(o => Math.abs(o.rate - Number(l.unit_price)) < 0.005);
        td.insertAdjacentHTML('beforeend', `<select class="w6-rate" aria-label="${w6Esc(W6('Rate'))}"><option value="">${w6Esc(cur ? '' : W6('Custom'))}</option>${opts.map((o, n) => `<option value="${n}"${cur === o ? ' selected' : ''}>${w6Esc(o.name)} · ${w6Money(o.rate)}/hr</option>`).join('')}</select>`);
        td.querySelector('.w6-rate').onchange = e => { const o = opts[Number(e.target.value)]; if(!o) return; l.unit_price = o.rate; wo3RenderWork(); wo3SaveSoon(200); };
      }
    }
  });
  if(running) w6TickStart();
  if(W.edit && w6.ratesOrg !== W.job.org_id){ await w6Rates(W.job.org_id); if(wo3W === W && w6.rates.length) wo3RenderWork(); }
}
async function w6AiHours(l, btn){
  const W = wo3W; if(!W) return;
  if(!(l.description || '').trim()){ if(typeof relayNotice === 'function') relayNotice(W6('Name the labor first, e.g. “Replace front brake chambers”.')); return; }
  btn.disabled = true; btn.classList.add('is-busy');
  const u = (typeof w5 === 'object' && w5 && w5.unit) || (wo3Ctx && wo3Ctx.unit) || null;
  const { data, error } = await sb.functions.invoke('assistant', { body: { mode: 'labor_hours', job_id: W.job.id, text: l.description.trim(), lang: typeof relayLang === 'function' ? relayLang() : 'en',
    unit: u ? [u.year, u.make, u.model].filter(Boolean).join(' ') : '' } });
  btn.disabled = false; btn.classList.remove('is-busy');
  const h = data && Number(data.hours);
  if(error || !(h > 0)){ if(typeof relayFail === 'function') relayFail(error || { message: (data && data.error) || 'Natasha could not suggest the hours.' }, 'Could not suggest the hours'); return; }
  if(wo3W !== W) return;
  l.expected_hours = Math.round(h * 10) / 10;
  wo3RenderWork(); wo3SaveSoon(200);
  if(typeof recordsToast === 'function') recordsToast(W6('Natasha suggests {h} h', { h: l.expected_hours }) + (data.note ? ' — ' + data.note : ''));
}

// ---------------- the right side ----------------
const W6_EPA = l => l.item_type === 'fee' && (/^EPA\b/i.test(l.description || '') || l.description === W6('EPA fee'));
const W6_SUP = l => l.item_type === 'fee' && /^Shop supplies \(/.test(l.description || '');
const W6_WASTE = l => l.item_type === 'fee' && (/waste tire/i.test(l.description || '') || l.description === W6('Waste tire fee'));
function w6DocOpen(doc){ return !!doc && !(doc.kind === 'invoice' ? ['paid', 'void'].includes(doc.status) : ['declined', 'converted', 'approved'].includes(doc.status)); }
function w6HeadEditable(W){ const d = W && W.doc; return !!d && (W.edit || (d.kind === 'invoice' && !['paid', 'void', 'draft'].includes(d.status))) && !['cancelled'].includes(W.job.status); }

function wo6Money(job, doc, lines, billing){
  const W = wo3W, box = document.getElementById('wo3Money'); if(!box || !billing || !doc || !W) return;
  const brk = box.querySelector('.wo3-break');
  if(brk){
    const live = lines.filter(l => l.customer_decision !== 'declined' && l.card_fee_pct == null);
    const sum = f => live.filter(f).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
    const labor = sum(l => l.item_type === 'labor'), tires = sum(l => l.item_type === 'part' && l.line_kind === 'tire'), parts = sum(l => l.item_type === 'part' && l.line_kind !== 'tire');
    const sup = sum(W6_SUP), waste = sum(W6_WASTE), epa = sum(W6_EPA), fees = sum(l => (l.item_type === 'fee' && !W6_SUP(l) && !W6_WASTE(l) && !W6_EPA(l)) || l.item_type === 'mileage'), other = sum(l => l.item_type === 'other');
    const cardFee = lines.filter(l => l.card_fee_pct != null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
    const disc = Number(doc.discount_amount || 0), rate = Number(doc.tax_rate || 0), tax = Number(doc.tax_amount || 0), total = Number(doc.total || 0);
    const isInv = doc.kind === 'invoice', paid = isInv ? Number(doc.amount_paid || 0) + Number(doc.credited_amount || 0) + Number(doc.written_off_amount || 0) : 0;
    const canL = !!W.edit, canH = w6HeadEditable(W);
    const pct = W.doc && W.doc.shop_supplies_pct != null ? Number(W.doc.shop_supplies_pct) : (typeof w5 === 'object' && w5 && w5.suppliesPct != null ? w5.suppliesPct : null);
    const row = (k, v, o) => `<div class="wo3-row${o && o.cls ? ' ' + o.cls : ''}"><span>${w6Esc(k)}${o && o.edit ? ` <button type="button" class="w6-pen" data-w6edit="${o.edit}" aria-label="${w6Esc(W6('Change') + ' ' + k)}" title="${w6Esc(W6('Change'))}">✎</button>` : ''}</span><span class="wo3-mono">${v}</span></div>`;
    brk.innerHTML = [
      labor ? row(W6('Labor'), w6Money(labor)) : '',
      parts ? row(W6('Parts & Materials'), w6Money(parts)) : '',
      tires ? row(W6('Tires'), w6Money(tires)) : '',
      sup || canL ? row(pct ? W6('Shop Supplies ({p}%)', { p: pct }) : W6('Shop Supplies'), w6Money(sup), { edit: canL ? 'sup' : '' }) : '',
      waste ? row(W6('Waste Tire Fees'), w6Money(waste)) : '',
      epa || canL ? row(W6('EPA'), w6Money(epa), { edit: canL ? 'epa' : '' }) : '',
      fees ? row(W6('Fees & mileage'), w6Money(fees)) : '',
      other ? row(W6('Sublet & other'), w6Money(other)) : '',
      disc > 0 || canH ? row(cprDiscLabel(doc), disc > 0 ? '−' + w6Money(disc) : w6Money(0), { edit: canH ? 'disc' : '', cls: disc > 0 ? 'is-good' : '' }) : '',
      row(W6('Subtotal'), w6Money((Number(doc.subtotal || 0) || (labor + parts + tires + sup + waste + epa + fees + other)) - Math.min(disc, Number(doc.subtotal || 0) || (labor + parts + tires + sup + waste + epa + fees + other))), { cls: 'is-sub' }),
      `<div class="wo3-row w6-taxrow"><span>${w6Esc(W6('Tax'))} ${w6Esc(rate + '%')}</span><span class="w6-taxr">${canH ? `<label class="w6-switch" title="${w6Esc(W6('Tax on or off'))}"><input type="checkbox" id="w6Tax"${rate > 0 ? ' checked' : ''}><span>${w6Esc(W6(rate > 0 ? 'On' : 'Off'))}</span></label>` : ''}<span class="wo3-mono">${w6Money(tax)}</span></span></div>`,
      cardFee ? row(W6('Card fee'), w6Money(cardFee)) : '',
      row(W6('Grand Total'), w6Money(total), { cls: 'is-total' }),
      disc > 0 ? row(W6('You save'), w6Money(disc), { cls: 'is-good w6-save' }) : '',
      isInv && paid > 0.005 ? row(W6('Paid'), '−' + w6Money(paid), { cls: 'is-good' }) : '',
      isInv && paid > 0.005 ? row(W6('Balance due'), w6Money(Math.max(0, total - paid)), { cls: 'is-total' }) : ''].join('');
    brk.querySelectorAll('[data-w6edit]').forEach(b => b.onclick = () => w6EditMoney(b.dataset.w6edit, b));
    const tx = brk.querySelector('#w6Tax'); if(tx) tx.onchange = () => w6SetTax(tx.checked);
  }
  w6Timeline(job);
  w6Qbo(doc);
  w6Tiles(job);
  if(typeof wpMoney === 'function') wpMoney();   // v2.64
}
async function w6ReloadDoc(){
  const W = wo3W; if(!W || !W.doc) return;
  const { data } = await sb.from('invoices').select('*').eq('id', W.doc.id).maybeSingle();
  if(wo3W !== W || !data) return;
  W.doc = Object.assign({}, W.doc, data);
  wo3RenderWork(); wo3Money_(W.job, W.doc, W.lines.filter(l => (l.description || '').trim()), W.billing);
}
async function w6SetTax(on){
  const W = wo3W; if(!W || !W.doc) return;
  await wo3Flush();
  let rate = 0;
  if(on){
    const lr = typeof locRate === 'function' ? locRate(W.job.location_id, 'tax_rate') : null;
    if(lr != null) rate = Number(lr);
    else { const { data } = await sb.from('organizations').select('default_tax_rate').eq('id', W.job.org_id).maybeSingle(); rate = Number(data && data.default_tax_rate || 0); }
    if(!(rate > 0)){ if(typeof relayNotice === 'function') relayNotice(W6('Set your tax rate in Settings first.')); return w6ReloadDoc(); }
  }
  const { error } = await sb.from('invoices').update({ tax_rate: rate }).eq('id', W.doc.id);
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the tax'); }
  return w6ReloadDoc();
}
function w6EditMoney(what, btn){
  const W = wo3W; if(!W || !W.doc || typeof w5Pop !== 'function') return;
  const anchor = btn.closest('.wo3-row');
  if(what === 'disc'){
    const pct0 = W.doc.discount_pct != null ? Number(W.doc.discount_pct) : 0, hasPct = 'discount_pct' in W.doc, cur = Number(W.doc.discount_amount || 0);
    const sub = Number(W.doc.subtotal || 0), base = hasPct ? cprDiscount({ discount_pct: 100 }, W.lines) : sub;   // v2.68 (0122): a percent is of labor and parts, and follows them
    const pop = w5Pop(anchor, `<div class="w5-pop-h">${w6Esc(W6('Discount'))}</div><div class="w6-seg"><button type="button" class="${pct0 ? '' : 'is-on'}" data-u="$">$</button><button type="button" class="${pct0 ? 'is-on' : ''}" data-u="%">%</button></div>
      <input class="w5-in" id="w6Val" type="number" min="0" step="0.01" inputmode="decimal" value="${pct0 || (cur > 0 ? cur : '')}" placeholder="0"><p class="wo3-sub" id="w6Hint"></p>
      <div class="w5-pop-foot"><button type="button" class="w5-btn is-ok" id="w6Ok">✓ ${w6Esc(W6('Save'))}</button></div>`);
    let unit = pct0 ? '%' : '$';
    const inp = pop.querySelector('#w6Val'), hint = pop.querySelector('#w6Hint');
    const amt = () => { const v = Math.max(0, parseFloat(inp.value) || 0); return Math.round((unit === '%' ? base * Math.min(100, v) / 100 : Math.min(v, sub)) * 100) / 100; };
    const say = () => { hint.textContent = unit === '%' ? W6('= {m} off', { m: w6Money(amt()) }) + (hasPct ? ' · ' + W6('labor and parts') : '') : ''; };
    pop.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { unit = b.dataset.u; pop.querySelectorAll('[data-u]').forEach(x => x.classList.toggle('is-on', x === b)); inp.value = ''; say(); inp.focus(); });
    inp.oninput = say; say(); inp.focus();
    pop.querySelector('#w6Ok').onclick = async () => {
      const v = amt(), p = Math.round(Math.min(100, Math.max(0, parseFloat(inp.value) || 0)) * 100) / 100, up = !hasPct ? { discount_amount: v } : unit === '%' && p > 0 ? { discount_pct: p } : { discount_amount: v, discount_pct: null }; if(typeof w5Close === 'function') w5Close();
      await wo3Flush();
      const { error } = await sb.from('invoices').update(up).eq('id', W.doc.id);
      if(error && typeof relayFail === 'function') relayFail(error, 'Could not change the discount');
      w6ReloadDoc();
    };
    return;
  }
  if(what === 'sup'){
    const cur = W.doc.shop_supplies_pct;
    const pop = w5Pop(anchor, `<div class="w5-pop-h">${w6Esc(W6('Shop Supplies'))}</div><p class="wo3-sub">${w6Esc(W6('% of each service’s labor and parts, on this document only.'))}</p>
      <input class="w5-in" id="w6Val" type="number" min="0" max="50" step="0.1" inputmode="decimal" value="${cur != null ? Number(cur) : ''}" placeholder="${w6Esc(W6('Shop default'))}">
      <div class="w5-pop-foot">${cur != null ? `<button type="button" class="w5-btn" id="w6Def">${w6Esc(W6('Use the shop default'))}</button>` : ''}<button type="button" class="w5-btn is-ok" id="w6Ok">✓ ${w6Esc(W6('Save'))}</button></div>`);
    const save = async v => {
      if(typeof w5Close === 'function') w5Close();
      const { error } = await sb.from('invoices').update({ shop_supplies_pct: v }).eq('id', W.doc.id);
      if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the shop supplies'); return; }
      W.doc.shop_supplies_pct = v;
      if(typeof w5 === 'object' && w5) w5.suppliesPct = null;
      await wo3SaveLines(); w6ReloadDoc();
    };
    pop.querySelector('#w6Val').focus();
    pop.querySelector('#w6Ok').onclick = () => { const v = parseFloat(pop.querySelector('#w6Val').value); save(Number.isFinite(v) ? Math.round(Math.min(50, Math.max(0, v)) * 10) / 10 : null); };
    const d = pop.querySelector('#w6Def'); if(d) d.onclick = () => save(null);
    return;
  }
  if(what === 'epa'){
    const cur = W.lines.filter(W6_EPA).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
    const pop = w5Pop(anchor, `<div class="w5-pop-h">${w6Esc(W6('EPA'))}</div><input class="w5-in" id="w6Val" type="number" min="0" step="0.01" inputmode="decimal" value="${cur > 0 ? cur.toFixed(2) : ''}" placeholder="0.00">
      <div class="w5-pop-foot"><button type="button" class="w5-btn is-ok" id="w6Ok">✓ ${w6Esc(W6('Save'))}</button></div>`);
    pop.querySelector('#w6Val').focus();
    pop.querySelector('#w6Ok').onclick = async () => {
      const v = Math.round(Math.max(0, parseFloat(pop.querySelector('#w6Val').value) || 0) * 100) / 100;
      if(typeof w5Close === 'function') w5Close();
      const epa = W.lines.filter(W6_EPA);
      W.lines = W.lines.filter(l => !W6_EPA(l) || l === epa[0]);
      if(v > 0){
        if(epa[0]){ epa[0].quantity = 1; epa[0].unit_price = v; }
        else { if(!W.svcs.length){ W.svcs.push({ k: 's' + (W.n++), title: '' }); } W.lines.push({ item_type: 'fee', description: W6('EPA fee'), quantity: 1, unit_price: v, taxable: false, item_id: null, _pn: '', _s: W.svcs[0].k }); }
      } else if(epa[0]) W.lines = W.lines.filter(l => l !== epa[0]);
      wo3RenderWork(); await wo3SaveLines(); w6ReloadDoc();
    };
  }
}

// Timeline: the dates can be changed (BigShop), and each labor's time
function w6Timeline(job){
  const box = document.getElementById('wo3Time'), W = wo3W; if(!box || !W) return;
  const first = box.querySelector('.wo3-tl li');
  if(first && !first.querySelector('[data-w6date]') && W.billing) first.querySelector('.wo3-tl-d').insertAdjacentHTML('beforeend', ` <button type="button" class="w6-pen" data-w6date="created" aria-label="${w6Esc(W6('Change the created date'))}" title="${w6Esc(W6('Change'))}">✎</button>`);
  let inv = box.querySelector('.w6-invd');
  const doc = W.doc;
  if(doc && doc.kind === 'invoice' && doc.invoice_date){
    const fmt = (() => { try { return new Date(doc.invoice_date + 'T12:00:00').toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined); } catch(_){ return doc.invoice_date; } })();
    const html = `<span class="wo3-dot"></span><span class="wo3-tl-t"><b>${w6Esc(W6('Invoiced'))}</b><small>${w6Esc(doc.doc_number || '')}</small></span><span class="wo3-tl-d">${w6Esc(fmt)}${doc.status !== 'paid' && doc.status !== 'void' ? ` <button type="button" class="w6-pen" data-w6date="invoiced" aria-label="${w6Esc(W6('Change the invoice date'))}" title="${w6Esc(W6('Change'))}">✎</button>` : ''}</span>`;
    if(!inv){ inv = document.createElement('li'); inv.className = 'w6-invd'; const ol = box.querySelector('.wo3-tl'); if(ol) ol.appendChild(inv); }
    inv.innerHTML = html;
  } else if(inv) inv.remove();
  // labor x of y, each with its time (✎ to change it)
  const labs = W.lines.filter(l => l.item_type === 'labor' && (l.description || '').trim());
  let lb = box.querySelector('#w6Labor');
  if(!labs.length){ if(lb) lb.remove(); }
  else {
    if(!lb){ lb = document.createElement('div'); lb.id = 'w6Labor'; lb.className = 'w6-labor'; box.appendChild(lb); }
    const done = labs.filter(l => l.line_status === 'complete').length, live = typeof wo3LiveDoc === 'function' && wo3LiveDoc();
    lb.innerHTML = `<div class="wo3-rowx"><span class="wo3-lbl">${w6Esc(W6('Labor'))}</span><span class="wo3-meta wo3-right">${w6Esc(W6('{a} of {b} complete', { a: done, b: labs.length }))}</span></div>`
      + labs.map(l => { const i = W.lines.indexOf(l); return `<div class="w6-lab"><span class="w6-lab-n">${w6Esc(l.description)}</span><span class="w6-lab-s is-${w6Esc(l.line_status || 'pending')}">${w6Esc(W6({ pending: 'Pending', in_progress: 'In progress', paused: 'Paused', complete: 'Complete' }[l.line_status || 'pending']))}</span><span class="wo3-mono w6-lab-t">${w6Esc(w6HM(w6Secs(l)))}</span>${live && l.id && !l.timer_started_at ? `<button type="button" class="w6-pen" data-w6lt="${i}" aria-label="${w6Esc(W6('Change the time worked'))}" title="${w6Esc(W6('Change'))}">✎</button>` : ''}</div>`; }).join('');
  }
  box.querySelectorAll('[data-w6date]').forEach(b => b.onclick = () => w6EditDate(b.dataset.w6date, b));
  box.querySelectorAll('[data-w6lt]').forEach(b => b.onclick = () => w6EditTime(W.lines[Number(b.dataset.w6lt)], b));
}
function w6LocalInput(d, withTime){
  const x = new Date(d); if(isNaN(x)) return '';
  const p = n => String(n).padStart(2, '0');
  return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()) + (withTime ? 'T' + p(x.getHours()) + ':' + p(x.getMinutes()) : '');
}
function w6EditDate(what, btn, payment){
  const W = wo3W; if(!W || typeof w5Pop !== 'function') return;
  const timed = what === 'created';
  const cur = what === 'created' ? W.job.created_at : what === 'invoiced' ? (W.doc && W.doc.invoice_date + 'T12:00:00') : (payment && (payment.paid_on + 'T12:00:00'));
  const title = { created: 'Created', invoiced: 'Invoice date', paid: 'Payment date' }[what];
  const pop = w5Pop(btn.closest('li, .wo3-pay, .wo3-row') || btn, `<div class="w5-pop-h">${w6Esc(W6(title))}</div><input class="w5-in" id="w6DateIn" type="${timed ? 'datetime-local' : 'date'}" value="${w6Esc(w6LocalInput(cur, timed))}">
    <p class="form-error" id="w6DateErr" role="alert"></p><div class="w5-pop-foot"><button type="button" class="w5-btn is-ok" id="w6DateOk">✓ ${w6Esc(W6('Save'))}</button></div>`);
  pop.querySelector('#w6DateOk').onclick = async () => {
    const v = pop.querySelector('#w6DateIn').value; if(!v) return;
    const at = new Date(timed ? v : v + 'T12:00:00').toISOString();
    const id = what === 'created' ? W.job.id : what === 'invoiced' ? W.doc.id : payment.id;
    const { error } = await sb.rpc('wo_set_date', { p_what: what, p_id: Number(id), p_at: at });
    if(error){ pop.querySelector('#w6DateErr').textContent = typeof friendlyError === 'function' ? friendlyError(error).message : error.message; return; }
    if(typeof w5Close === 'function') w5Close();
    if(typeof recordsToast === 'function') recordsToast(W6('Date changed'));
    if(typeof openRepairOrder === 'function') openRepairOrder(W.job.id);
  };
}
function w6EditTime(l, btn){
  if(!l || typeof w5Pop !== 'function') return;
  const s = Math.round(w6Secs(l));
  const pop = w5Pop(btn.closest('.w6-lab') || btn, `<div class="w5-pop-h">${w6Esc(W6('Time worked'))}</div><div class="w6-hm"><input class="w5-in" id="w6H" type="number" min="0" max="9999" step="1" inputmode="numeric" value="${Math.floor(s / 3600)}" aria-label="${w6Esc(W6('Hours'))}"><span>h</span>
    <input class="w5-in" id="w6M" type="number" min="0" max="59" step="1" inputmode="numeric" value="${Math.floor(s % 3600 / 60)}" aria-label="${w6Esc(W6('Minutes'))}"><span>m</span></div>
    <div class="w5-pop-foot"><button type="button" class="w5-btn is-ok" id="w6TimeOk">✓ ${w6Esc(W6('Save'))}</button></div>`);
  pop.querySelector('#w6TimeOk').onclick = async () => {
    const h = Math.max(0, parseInt(pop.querySelector('#w6H').value, 10) || 0), m = Math.min(59, Math.max(0, parseInt(pop.querySelector('#w6M').value, 10) || 0));
    if(typeof w5Close === 'function') w5Close();
    await w6Timer(l, 'set', h * 3600 + m * 60);
  };
}

// the QuickBooks box (BigShop: Invoice synced · Payments synced · last sync)
async function w6Qbo(doc){
  const side = document.querySelector('.wo3-side'); if(!side || !doc) return;
  let card = document.getElementById('w6Qbo');
  const key = doc.id + ':' + doc.status + ':' + doc.amount_paid;
  if(card && card.dataset.key === key) return;
  const { data, error } = await sb.rpc('wo_qbo_status', { p_invoice: Number(doc.id) });
  card = document.getElementById('w6Qbo');
  if(error || !data || !data.connected){ if(card) card.remove(); return; }
  if(!card){ card = document.createElement('section'); card.className = 'wo3-card w6-qbo'; card.id = 'w6Qbo'; const st = document.getElementById('wo3Status'); if(st) st.after(card); else side.appendChild(card); }
  card.dataset.key = key;
  const fmt = d => { try { return new Date(d).toLocaleString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch(_){ return ''; } };
  const word = doc.kind === 'invoice' ? 'Invoice' : 'Estimate';
  const docLine = { synced: ['ok', '✓ ' + W6('Synced')], pending: ['wait', W6('Waiting to sync')], processing: ['wait', W6('Syncing…')], failed: ['bad', W6('Will try again')], needs_attention: ['bad', W6('Needs attention')], not_sent: ['', W6('Not sent')] }[data.doc] || ['', data.doc];
  const pays = Number(data.payments || 0), ps = Number(data.payments_synced || 0);
  card.innerHTML = `<div class="wo3-rowx"><span class="wo3-lbl w6-qbo-h"><span class="w6-qb">qb</span> ${w6Esc(W6('QuickBooks'))}</span>${data.environment === 'sandbox' ? `<span class="wo3-chip wo3-right">${w6Esc(W6('Sandbox'))}</span>` : ''}</div>
    ${data.needs_reconnect ? `<p class="wo3-sub w6-bad">${w6Esc(W6('QuickBooks needs to be connected again (Settings → QuickBooks).'))}</p>` : ''}
    <div class="wo3-row"><span>${w6Esc(W6(word))}</span><span class="w6-q is-${docLine[0]}">${w6Esc(docLine[1])}</span></div>
    ${data.doc_error && data.doc !== 'synced' ? `<p class="wo3-sub w6-bad">${w6Esc(data.doc_error)}</p>` : ''}
    ${doc.kind === 'invoice' ? `<div class="wo3-row"><span>${w6Esc(W6('Payments'))}</span><span class="w6-q is-${pays && ps === pays ? 'ok' : pays ? 'wait' : ''}">${w6Esc(pays ? W6('{a} of {b} synced', { a: ps, b: pays }) : W6('None yet'))}</span></div>` : ''}
    <div class="wo3-row"><span>${w6Esc(W6('Last sync'))}</span><span class="wo3-meta">${w6Esc(data.last_sync ? fmt(data.last_sync) : '—')}</span></div>
    ${['failed', 'needs_attention'].includes(data.doc) ? `<button type="button" class="w5-btn" id="w6QboRetry">${relayIc('sync')} ${w6Esc(W6('Sync now'))}</button>` : ''}`;
  const rt = card.querySelector('#w6QboRetry');
  if(rt) rt.onclick = async () => { rt.disabled = true; const { error: e } = await sb.rpc('qbo_job_retry', { p_entity: doc.kind, p_relay: Number(doc.id) }); if(e){ rt.disabled = false; if(typeof relayFail === 'function') relayFail(e, 'Could not sync'); return; } card.dataset.key = ''; if(typeof recordsToast === 'function') recordsToast(W6('Sent to QuickBooks again')); w6Qbo(doc); };
}

// tiles (BigShop: Edit · POs · Inv · Profit · Audit · Delete)
function w6Tiles(job){
  const side = document.querySelector('.wo3-side'); if(!side || document.getElementById('w6Tiles')) return;
  const del = document.getElementById('woActDelete'), canDel = del && !del.classList.contains('hidden') && !del.disabled;
  const t = [['edit', '✎', 'Edit'], ['pos', '🧾', 'POs'], ['inv', '📦', 'Inv'], ['profit', '📈', 'Profit'], ['audit', '🕘', 'Audit']].concat(canDel ? [['del', '🗑', 'Delete']] : []);
  const card = document.createElement('section'); card.className = 'wo3-card w6-tiles'; card.id = 'w6Tiles';
  card.innerHTML = t.map(([k, ic, l]) => `<button type="button" class="w6-tile${k === 'del' ? ' is-danger' : ''}" data-w6tile="${k}"><span aria-hidden="true">${ic}</span>${w6Esc(W6(l))}</button>`).join('');
  side.appendChild(card);
  const inventory = tab => { if(typeof closeRepairOrder === 'function') closeRepairOrder(); if(typeof invState !== 'undefined') invState.tab = tab; const d = document.querySelector('.dash-tab[data-target="shop-inventory"]'); if(d) d.click(); };
  card.querySelectorAll('[data-w6tile]').forEach(b => b.onclick = () => {
    const k = b.dataset.w6tile;
    if(k === 'edit'){ if(typeof showWoTab === 'function') showWoTab('overview'); const e = document.getElementById('woEditBtn'); if(e) e.click(); }
    else if(k === 'pos') inventory('pos');
    else if(k === 'inv') inventory('parts');
    else if(k === 'profit') w6Profit();
    else if(k === 'audit'){ if(typeof showWoTab === 'function') showWoTab('history'); }
    else if(k === 'del'){ const d = document.getElementById('woActDelete'); if(d) d.click(); }
  });
}
function w6Profit(){
  const W = wo3W; if(!W) return;
  const live = W.lines.filter(l => l.customer_decision !== 'declined' && l.card_fee_pct == null && (l.description || '').trim());
  const rev = live.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0) - Number(W.doc && W.doc.discount_amount || 0);
  const parts = live.filter(l => l.item_type === 'part'), known = parts.filter(l => l._cost != null);
  const cost = known.reduce((s, l) => s + Number(l.quantity) * Number(l._cost), 0);
  const labs = live.filter(l => l.item_type === 'labor'), hrs = labs.reduce((s, l) => s + Number(l.quantity), 0), worked = labs.reduce((s, l) => s + w6Secs(l), 0);
  const gp = rev - cost, m = rev > 0 ? Math.round(gp * 1000 / rev) / 10 : 0;
  const ov = document.createElement('div'); ov.className = 'wo3-modal w6-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="wo3-modal-card w6-profit"><div class="wo3-modal-head"><div><h3>📈 ${w6Esc(W6('Profit'))} · <span class="wo3-mono">${w6Esc(W.job.ro_number || '')}</span></h3></div><button type="button" class="wo3-icon" data-x aria-label="${w6Esc(W6('Close'))}">×</button></div>
    <div class="w6-profit-body">
      <div class="wo3-row"><span>${w6Esc(W6('Sales (before tax)'))}</span><b class="wo3-mono">${w6Money(rev)}</b></div>
      <div class="wo3-row"><span>${w6Esc(W6('Parts cost'))}</span><span class="wo3-mono">−${w6Money(cost)}</span></div>
      <div class="wo3-row is-total"><span>${w6Esc(W6('Gross profit'))}</span><b class="wo3-mono">${w6Money(gp)}</b></div>
      <div class="wo3-row"><span>${w6Esc(W6('Margin'))}</span><b>${w6Esc(m + '%')}</b></div>
      <div class="wo3-row"><span>${w6Esc(W6('Labor billed'))}</span><span>${w6Esc(W6('{h} h', { h: Math.round(hrs * 10) / 10 }))}</span></div>
      <div class="wo3-row"><span>${w6Esc(W6('Time worked (timers)'))}</span><span>${w6Esc(w6HM(worked))}</span></div>
      <p class="wo3-sub">${w6Esc(parts.length > known.length ? W6('{n} parts have no cost in your inventory, so their cost is not counted.', { n: parts.length - known.length }) : W6('Parts cost comes from your inventory. Mechanics’ pay is not counted.'))}</p></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  ov.querySelector('[data-x]').onclick = close;
}

// ---------------- payments: Record Payment and Payment Receipt Ready (BigShop) ----------------
function w6PayDecorate(ov, doc){
  const body = ov.querySelector('.wo3-paybody'), form = ov.querySelector('#payForm'); if(!body) return;
  const bal = typeof payBalance === 'function' ? payBalance(doc) : Math.max(0, Number(doc.total || 0) - Number(doc.amount_paid || 0));
  const h = ov.querySelector('.wo3-modal-head h3'); if(h) h.innerHTML = `${w6Esc(W6('Record Payment'))} · <span class="wo3-mono">${w6Esc(doc.doc_number || '')}</span>`;
  ov.classList.add('w6-pay');
  body.insertAdjacentHTML('afterbegin', `<div class="w6-paysum"><div><span>${w6Esc(W6('Grand Total'))}</span><b class="wo3-mono">${w6Money(doc.total)}</b></div><div class="is-due"><span>${w6Esc(W6('Balance due'))}</span><b class="wo3-mono">${w6Money(bal)}</b></div></div>`);
  if(!form) return;
  const amt = form.querySelector('#payAmt');
  if(amt && !form.querySelector('#w6Full')){
    amt.insertAdjacentHTML('afterend', `<button type="button" class="w5-btn w6-full" id="w6Full">${w6Esc(W6('Full Balance'))}</button>`);
    form.querySelector('#w6Full').onclick = () => { amt.value = bal.toFixed(2); amt.dispatchEvent(new Event('input')); };
  }
  const method = form.querySelector('#payMethod');
  if(method && !form.querySelector('.w6-methods')){
    const ic = { cash: '💵', check: '🧾', zelle: '⚡', ach: '🏦', money_code: '⛽', card: '💳', other: '•' };
    const opts = [...method.options].map(o => [o.value, o.textContent]);
    const wrap = document.createElement('div'); wrap.className = 'w6-methods'; wrap.setAttribute('role', 'radiogroup'); wrap.setAttribute('aria-label', W6('Payment method'));
    wrap.innerHTML = opts.map(([v, t]) => `<button type="button" class="w6-meth${method.value === v ? ' is-on' : ''}" data-meth="${w6Esc(v)}" role="radio" aria-checked="${method.value === v}"><span aria-hidden="true">${ic[v] || '•'}</span>${w6Esc(W6(t))}</button>`).join('');
    const field = method.closest('.field') || method;
    field.classList.add('w6-methfield'); field.insertAdjacentElement('afterbegin', wrap);
    method.classList.add('w6-hidden'); const lab = field.querySelector('label[for="payMethod"]'); if(lab) lab.textContent = W6('Payment method');
    wrap.querySelectorAll('[data-meth]').forEach(b => b.onclick = () => { method.value = b.dataset.meth; method.dispatchEvent(new Event('change')); wrap.querySelectorAll('[data-meth]').forEach(x => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); }); });
  }
  const add = form.querySelector('#payAdd');
  if(add){ add.textContent = W6('Record'); add.addEventListener('click', () => { w6.rcptArm = Number(doc.id); }, true); }
  const hook = window.payAfterHook;
  window.payAfterHook = function(id){ if(w6.rcptArm === Number(doc.id)) window.__w6Rcpt = Number(doc.id); w6.rcptArm = null; return hook ? hook.apply(this, arguments) : false; };
}
// after the payments list is drawn: change a payment's date; the receipt opens BigShop's window; a new payment opens it at once
function w6AfterPays(list){
  const box = document.getElementById('wo3Pays'), W = wo3W; if(!box || !W || !W.doc) return;
  box.querySelectorAll('.wo3-pay').forEach((row, n) => {
    const p = list[n]; if(!p) return;
    const acts = row.querySelector('.wo3-pay-acts');
    if(acts && !acts.querySelector('[data-w6pd]') && W.doc.status !== 'void') acts.insertAdjacentHTML('beforeend', `<button type="button" class="wo3-lnk" data-w6pd="${p.id}">📅 ${w6Esc(W6('Change date'))}</button>`);
    const r = row.querySelector('[data-rcpt]'); if(r) r.onclick = () => w6Receipt(p);
  });
  box.querySelectorAll('[data-w6pd]').forEach(b => b.onclick = () => w6EditDate('paid', b, list.find(p => String(p.id) === b.dataset.w6pd)));
  if(window.__w6Rcpt === Number(W.doc.id) && list.length){ window.__w6Rcpt = null; w6Receipt(list.reduce((a, p) => (Number(p.id) > Number(a.id) ? p : a), list[0])); }
}
// what the receipt is about: the open work order, or (v2.63, Take payment on the customer page) what was handed over
const w6RcOf = ctx => ctx || (wo3W && wo3W.doc ? { doc: wo3W.doc, job: wo3W.job, cust: wo3Ctx && wo3Ctx.cust, unit: wo3Ctx && wo3Ctx.unit } : null);
function w6ReceiptHtml(p, ctx){
  const W = w6RcOf(ctx), doc = W.doc, c = W.cust, u = W.unit;
  const e = w6Esc, shop = w6.shopName || '';
  const due = Math.max(0, Number(doc.total || 0) - Number(doc.amount_paid || 0) - Number(doc.credited_amount || 0) - Number(doc.written_off_amount || 0));
  const meth = (typeof PAY_METHODS !== 'undefined' && PAY_METHODS[p.method]) || p.method || '';
  const day = (() => { try { return new Date((p.paid_on ? p.paid_on + 'T12:00:00' : p.created_at)).toLocaleDateString(); } catch(_){ return ''; } })();
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(W6('Payment receipt'))}</title><style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#14232B;max-width:600px;margin:24px auto;padding:0 22px}h1{font-size:21px;margin:0 0 2px}.m{color:#53666E;font-size:13px}.g{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}.b{border:1px solid #E1E5EA;border-radius:10px;padding:12px}.l{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#53666E;margin-bottom:4px}.r{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #EEF1F3;font-size:14px}.t{font-weight:700;font-size:16px;border:none}.big{font-size:30px;font-weight:800;color:#0D5C6E;margin:10px 0 2px}.mono{font-family:ui-monospace,Menlo,monospace}.ok{display:inline-block;background:#E7F5EF;color:#177A50;border-radius:999px;padding:2px 10px;font-weight:700;font-size:12px}</style></head><body>
    <h1>${e(W6('Payment receipt'))}</h1><div class="m">${e(shop)}${shop ? ' · ' : ''}${e(day)} · ${e(W6('Receipt'))} #RCP-${e(doc.doc_number || doc.id)}-${e(p.id)}</div>
    <div class="big mono">${w6Money(p.amount)}</div><span class="ok">${e(due <= 0.005 ? W6('Paid in full') : W6('Payment received'))}</span>
    <div class="g"><div class="b"><div class="l">${e(W6('Bill to'))}</div><b>${e(c ? c.company_name : W.job.customer || '')}</b></div>
      <div class="b"><div class="l">${e(W6('Work order'))}</div><b>${e(W.job.ro_number || '')}</b><div class="m">${e(u ? [u.year, u.make, u.model].filter(Boolean).join(' ') : W.job.vehicle || '')}${u && u.unit_number ? ' · ' + e(W6('Unit')) + ' ' + e(u.unit_number) : ''}${u && u.vin ? '<br>VIN <span class="mono">' + e(u.vin) + '</span>' : ''}</div></div></div>
    <div class="l">${e(W6('Payment details'))}</div>
    <div class="r"><span>${e(W6('Payment method'))}</span><b>${e(W6(meth))}</b></div>${p.reference ? `<div class="r"><span>${e(W6('Reference'))}</span><span class="mono">${e(p.reference)}</span></div>` : ''}
    <div class="l" style="margin-top:16px">${e(W6('Invoice summary'))}</div>
    <div class="r"><span>${e(W6('Invoice'))} #${e(doc.doc_number || '')}</span><span>${w6Money(doc.total)}</span></div><div class="r"><span>${e(W6('This payment'))}</span><span>−${w6Money(p.amount)}</span></div>
    <div class="r t"><span>${e(W6('Balance due'))}</span><span>${w6Money(due)}</span></div>${p.note ? `<p class="m">${e(p.note)}</p>` : ''}<p class="m">${e(W6('Thank you for your business.'))}</p></body></html>`;
}
function w6ReceiptText(p, ctx){
  const W = w6RcOf(ctx), doc = W.doc;
  const due = Math.max(0, Number(doc.total || 0) - Number(doc.amount_paid || 0) - Number(doc.credited_amount || 0) - Number(doc.written_off_amount || 0));
  const meth = (typeof PAY_METHODS !== 'undefined' && PAY_METHODS[p.method]) || p.method || '';
  return [W6('Payment receipt'), W6('Invoice') + ' #' + (doc.doc_number || doc.id) + (W.job.ro_number ? ' · ' + W.job.ro_number : ''),
    W6('Date') + ': ' + (p.paid_on || ''), W6('Amount paid') + ': ' + w6Money(p.amount) + ' (' + W6(meth) + (p.reference ? ', ' + p.reference : '') + ')',
    W6('Invoice total') + ': ' + w6Money(doc.total), W6('Balance due') + ': ' + w6Money(due), '', W6('Thank you for your business.')].join('\n');
}
async function w6Receipt(p, ctx){
  const w0 = wo3W, W = w6RcOf(ctx); if(!W || !p) return;
  ctx = W;
  if(w6.shopName == null){ w6.shopName = ''; try { const { data } = await sb.from('organizations').select('name').eq('id', W.job.org_id).maybeSingle(); w6.shopName = (data && data.name) || ''; } catch(_){} }
  if(wo3W !== w0) return;
  document.querySelectorAll('.w6-rcpt').forEach(x => x.remove());
  const c = W.cust;
  const email = (W.doc.customer_email || (c && (c.billing_email || c.email)) || '').trim(), phone = (c && c.phone) || '';
  const ov = document.createElement('div'); ov.className = 'wo3-modal w6-modal w6-rcpt'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="wo3-modal-card w6-rcpt-card"><div class="wo3-modal-head"><div><h3>✓ ${w6Esc(W6('Payment Receipt Ready'))}</h3><p class="wo3-sub">${w6Money(p.amount)} · ${w6Esc(W.doc.doc_number || '')}</p></div><button type="button" class="wo3-icon" data-x aria-label="${w6Esc(W6('Close'))}">×</button></div>
    <div class="w6-rcpt-body"><iframe class="w6-paper" title="${w6Esc(W6('Payment receipt'))}"></iframe>
      <div class="w6-rcpt-side">
        <button type="button" class="w5-btn is-ok" id="w6RPrint">${relayIc('print')} ${w6Esc(W6('Print'))}</button>
        <label class="w5-f">${w6Esc(W6('Email'))}<input class="w5-in" id="w6REmail" type="email" value="${w6Esc(email)}" placeholder="customer@example.com"></label>
        <button type="button" class="w5-btn" id="w6RMail">✉ ${w6Esc(W6('Email receipt'))}</button>
        <label class="w5-f">${w6Esc(W6('Text message'))}<input class="w5-in" id="w6RPhone" type="tel" value="${w6Esc(phone)}" placeholder="+1 555 000 0000"></label>
        <button type="button" class="w5-btn" id="w6RSms">💬 ${w6Esc(W6('Text receipt'))}</button>
        <p class="form-error" id="w6RErr" role="alert"></p><p class="wo3-sub" id="w6ROk" role="status"></p></div></div></div>`;
  document.body.appendChild(ov);
  const fr = ov.querySelector('.w6-paper'); fr.setAttribute('srcdoc', w6ReceiptHtml(p, ctx));
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  ov.querySelector('[data-x]').onclick = close;
  const err = ov.querySelector('#w6RErr'), ok = ov.querySelector('#w6ROk');
  ov.querySelector('#w6RPrint').onclick = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch(_){ if(typeof wo3Receipt === 'function') wo3Receipt(p); } };
  ov.querySelector('#w6RMail').onclick = async () => {
    err.textContent = ''; ok.textContent = '';
    const to = ov.querySelector('#w6REmail').value.trim();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){ err.textContent = W6('Enter the customer’s email address.'); return; }
    const b = ov.querySelector('#w6RMail'); b.disabled = true;
    const { data: conv, error } = await sb.rpc('inbox_start', { p_email: to, p_name: (c && c.company_name) || null });
    let msg = error ? (typeof friendlyError === 'function' ? friendlyError(error).message : error.message) : '';
    if(!msg){
      const { data, error: e2 } = await sb.functions.invoke('inbox-send', { body: { conversationId: Number(conv), body: w6ReceiptText(p, ctx), subject: W6('Payment receipt') + ' · ' + (W.doc.doc_number || ''), files: [] } });
      msg = (e2 && (e2.message || String(e2))) || (data && data.error && !data.message ? data.error : '');
    }
    b.disabled = false;
    if(msg){ err.textContent = msg; return; }
    ok.textContent = W6('Receipt emailed to {e}', { e: to });
  };
  ov.querySelector('#w6RSms').onclick = () => {
    err.textContent = '';
    const ph = ov.querySelector('#w6RPhone').value.trim();
    if(ph.replace(/\D/g, '').length < 7){ err.textContent = W6('Enter the customer’s phone number.'); return; }
    location.href = 'sms:' + encodeURIComponent(ph) + '?&body=' + encodeURIComponent(w6ReceiptText(p, ctx));
  };
}

// ---------------- inspections: full screen like BigShop ----------------
const W6_RES = { good: ['✓', 'Good'], monitor: ['⚠', 'Monitor'], repair: ['✗', 'Repair'], na: ['n/a', 'N/A'] };
async function w6InspEditor(){
  const ov = document.getElementById('inspModal'), body = document.getElementById('inspBody'); if(!ov || !body || typeof inspCurrent !== 'object' || !inspCurrent) return;
  const { insp, job } = inspCurrent;
  ov.classList.add('w6-full');
  const head = body.querySelector('.insp-head');
  if(head){
    head.classList.add('w6-ihead');
    head.innerHTML = `<button type="button" class="w5-btn w6-exit" id="w6IExit">‹ ${w6Esc(W6('Exit'))}</button>
      <div class="w6-ititle"><div class="ro-head-num">${w6Esc(job.ro_number || '')}</div><h2>${w6Esc(insp.template_name)}</h2><div class="meta" id="w6IVeh">${w6Esc(job.vehicle || '')}</div></div>
      <div class="w6-iprog"><div class="w6-ipct"><b id="w6IPct">0%</b> ${w6Esc(W6('complete'))}</div><div class="w6-ibar"><span id="w6IBar"></span></div>
        <div class="w6-icount"><span class="is-good" title="${w6Esc(W6('Good'))}">✓ <b id="w6IG">0</b></span><span class="is-mon" title="${w6Esc(W6('Monitor'))}">⚠ <b id="w6IM">0</b></span><span class="is-bad" title="${w6Esc(W6('Repair'))}">✗ <b id="w6IR">0</b></span></div></div>`;
    head.querySelector('#w6IExit').onclick = () => { if(typeof closeInspection === 'function') closeInspection(); };
    if(insp.unit_id){
      try { const { data: u } = await sb.from('units').select('unit_number, year, make, model, vin').eq('id', insp.unit_id).maybeSingle();
        const v = document.getElementById('w6IVeh'); if(u && v) v.innerHTML = `${w6Esc([u.year, u.make, u.model].filter(Boolean).join(' '))}${u.unit_number ? ' · ' + w6Esc(W6('Unit')) + ' ' + w6Esc(u.unit_number) : ''}${u.vin ? ` · VIN <span class="wo3-mono">${w6Esc(u.vin)}</span>` : ''}`; } catch(_){}
    }
  }
  body.querySelectorAll('.insp-item').forEach(el => {
    el.querySelectorAll('.insp-seg button').forEach(b => { const r = W6_RES[b.dataset.r]; if(r){ b.textContent = r[0]; b.title = W6(r[1]); b.setAttribute('aria-label', W6(r[1])); } });
    const id = Number(el.dataset.item), det = el.querySelector('.insp-detail'), note = el.querySelector('.insp-note');
    if(det && note && !det.querySelector('.w6-ntools')){
      det.insertAdjacentHTML('beforeend', `<div class="w6-ntools"><button type="button" class="wo3-lnk" data-n="undo" disabled>↶ ${w6Esc(W6('Undo'))}</button><button type="button" class="wo3-lnk wo3-ai" data-n="ai">✦ ${w6Esc(W6('AI Rewrite'))}</button>${('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) ? `<button type="button" class="wo3-lnk" data-n="mic" aria-label="${w6Esc(W6('Speak the note'))}">🎤</button>` : ''}</div>`);
      let undo = null;
      const set = v => { undo = note.value; note.value = v; note.dispatchEvent(new Event('change')); det.querySelector('[data-n="undo"]').disabled = false; };
      det.querySelector('[data-n="undo"]').onclick = () => { if(undo == null) return; note.value = undo; undo = null; note.dispatchEvent(new Event('change')); det.querySelector('[data-n="undo"]').disabled = true; };
      det.querySelector('[data-n="ai"]').onclick = async e => {
        const b = e.currentTarget; if(!note.value.trim()){ note.focus(); return; }
        b.disabled = true;
        const { data, error } = await sb.functions.invoke('assistant', { body: { mode: 'rewrite', field: 'note', job_id: job.id, text: note.value.trim(), lang: typeof relayLang === 'function' ? relayLang() : 'en' } });
        b.disabled = false;
        if(error || !data || !data.text){ if(typeof relayFail === 'function') relayFail(error || { message: (data && data.error) || 'Natasha could not rewrite it.' }, 'Could not rewrite'); return; }
        set(data.text);
      };
      const mic = det.querySelector('[data-n="mic"]');
      if(mic) mic.onclick = () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if(!SR) return;
        const rec = new SR(); rec.lang = (typeof relayLang === 'function' ? relayLang() : 'en') === 'ru' ? 'ru-RU' : 'en-US'; rec.interimResults = false;
        mic.classList.add('is-on');
        rec.onresult = ev => { const t = [...ev.results].map(r => r[0].transcript).join(' ').trim(); if(t) set((note.value.trim() ? note.value.trim() + ' ' : '') + t); };
        rec.onend = () => mic.classList.remove('is-on'); rec.onerror = () => mic.classList.remove('is-on');
        try { rec.start(); } catch(_){ mic.classList.remove('is-on'); }
      };
    }
    const media = el.querySelector('.insp-media');
    if(media && !media.querySelector('.w6-file')){
      const cam = media.querySelector('.insp-cam'); if(cam && cam.firstChild && cam.firstChild.nodeType === 3) cam.firstChild.textContent = '📷 ' + W6('Photo / Video');
      media.querySelector('.insp-thumbs').insertAdjacentHTML('beforebegin', `<label class="insp-cam w6-file">📎 ${w6Esc(W6('File'))}<input type="file" accept="application/pdf,image/*" hidden></label>`);
      media.querySelector('.w6-file input').onchange = ev => { if(typeof uploadItemMedia === 'function') uploadItemMedia(id, ev.target); };
    }
  });
  const foot = body.querySelector('.insp-footer');
  if(foot && !body.querySelector('#w6IAdd')){
    foot.insertAdjacentHTML('beforebegin', `<button type="button" class="w6-addcustom" id="w6IAdd">+ ${w6Esc(W6('Add Custom Item'))}</button>`);
    body.querySelector('#w6IAdd').onclick = e => w6InspAddItem(e.currentTarget);
    foot.insertAdjacentHTML('afterbegin', `<button type="button" class="ghost-btn" id="w6IExit2">${w6Esc(W6('Exit'))}</button>`);
    foot.querySelector('#w6IExit2').onclick = () => { if(typeof closeInspection === 'function') closeInspection(); };
  }
  w6InspCounts();
}
function w6InspCounts(){
  if(typeof inspCurrent !== 'object' || !inspCurrent || !document.getElementById('w6IPct')) return;
  const it = inspCurrent.items || [], n = it.length, done = it.filter(i => i.result).length;
  const pct = n ? Math.round(done * 100 / n) : 0, c = r => it.filter(i => i.result === r).length;
  document.getElementById('w6IPct').textContent = pct + '%';
  document.getElementById('w6IBar').style.width = pct + '%';
  document.getElementById('w6IG').textContent = c('good'); document.getElementById('w6IM').textContent = c('monitor'); document.getElementById('w6IR').textContent = c('repair');
  const p = document.getElementById('inspProgress');
  if(p) p.textContent = n - done ? W6(n - done === 1 ? '{n} item remaining' : '{n} items remaining', { n: n - done }) : W6('All items checked');
}
function w6InspAddItem(btn){
  if(typeof inspCurrent !== 'object' || !inspCurrent || typeof w5Pop !== 'function') return;
  const secs = [...new Set(inspCurrent.items.map(i => i.section).filter(Boolean))];
  const pop = w5Pop(btn, `<div class="w5-pop-h">${w6Esc(W6('Add Custom Item'))}</div><label class="w5-f">${w6Esc(W6('Item'))}<input class="w5-in" id="w6IName" maxlength="200" placeholder="${w6Esc(W6('e.g. Check gladhand seals'))}"></label>
    <label class="w5-f">${w6Esc(W6('Section'))}<input class="w5-in" id="w6ISec" maxlength="80" list="w6ISecs" value="${w6Esc(secs[secs.length - 1] || '')}"><datalist id="w6ISecs">${secs.map(s => `<option value="${w6Esc(s)}">`).join('')}</datalist></label>
    <p class="form-error" id="w6IErr" role="alert"></p><div class="w5-pop-foot"><button type="button" class="w5-btn is-ok" id="w6IGo">+ ${w6Esc(W6('Add'))}</button></div>`);
  pop.querySelector('#w6IName').focus();
  pop.querySelector('#w6IGo').onclick = async () => {
    const name = pop.querySelector('#w6IName').value.trim(); if(name.length < 2){ pop.querySelector('#w6IErr').textContent = W6('Name the item.'); return; }
    const id = inspCurrent.insp.id;
    const { error } = await sb.rpc('inspection_add_item', { p_inspection: Number(id), p_section: pop.querySelector('#w6ISec').value.trim() || null, p_label: name });
    if(error){ pop.querySelector('#w6IErr').textContent = typeof friendlyError === 'function' ? friendlyError(error).message : error.message; return; }
    if(typeof w5Close === 'function') w5Close();
    if(typeof openInspection === 'function') openInspection(id);
  };
}
function w6InspReport(){
  const ov = document.getElementById('inspModal'), body = document.getElementById('inspBody'); if(!ov || !body || typeof inspCurrent !== 'object' || !inspCurrent) return;
  ov.classList.add('w6-full');
  const foot = body.querySelector('.insp-footer');
  if(foot && inspCurrent.insp.status === 'completed' && typeof session === 'object' && session && session.role === 'shop' && !foot.querySelector('#w6ISend')){
    foot.insertAdjacentHTML('beforeend', `<button type="button" class="w5-btn is-ok" id="w6ISend">${relayIc('send')} ${w6Esc(W6('Send to Customer'))}</button>`);
    foot.querySelector('#w6ISend').onclick = () => w6InspSend(inspCurrent.insp.id, inspCurrent.job);
  }
}
function w6AfterInspComplete(id, job){ if(typeof session === 'object' && session && session.role === 'shop') setTimeout(() => w6InspSend(id, job), 400); }
// BigShop's "Send Inspection to Customer": a message with the report link, by email and / or text
async function w6InspSend(inspId, job){
  document.querySelectorAll('.w6-isend').forEach(x => x.remove());
  job = job || {};
  let cust = wo3Ctx && wo3Ctx.cust && (!job.id || (wo3W && wo3W.job.id === job.id)) ? wo3Ctx.cust : null;
  if(!cust && job.id){ try { const { data: j } = await sb.from('jobs').select('customer_id').eq('id', job.id).maybeSingle(); if(j && j.customer_id){ const { data: c } = await sb.from('customers').select('company_name, email, billing_email, phone').eq('id', j.customer_id).maybeSingle(); cust = c || null; } } catch(_){} }
  const name = (cust && cust.company_name) || job.customer || '';
  const ov = document.createElement('div'); ov.className = 'wo3-modal w6-modal w6-isend'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="wo3-modal-card w6-isend-card"><div class="wo3-modal-head"><div><h3>${relayIc('send')} ${w6Esc(W6('Send Inspection to Customer'))}</h3><p class="wo3-sub">${w6Esc(name)}${job.ro_number ? ' · ' + w6Esc(job.ro_number) : ''}</p></div><button type="button" class="wo3-icon" data-x aria-label="${w6Esc(W6('Close'))}">×</button></div>
    <div class="w6-isend-body"><label class="w5-f">${w6Esc(W6('Message'))}<textarea class="w5-in" id="w6IMsg" rows="4" maxlength="1500">${w6Esc(W6('Hi {n}, here is the inspection report for your vehicle{v}. Tap the link to see each item, the photos and what we recommend.', { n: name || W6('there'), v: job.vehicle ? ' (' + job.vehicle + ')' : '' }))}</textarea></label>
      <label class="sd-opt"><input type="checkbox" id="w6IEmailOn"${cust && (cust.billing_email || cust.email) ? ' checked' : ''}><span><b>✉ ${w6Esc(W6('Email'))}</b></span></label><input class="w5-in" id="w6IEmail" type="email" value="${w6Esc((cust && (cust.billing_email || cust.email)) || '')}" placeholder="customer@example.com">
      <label class="sd-opt"><input type="checkbox" id="w6ISmsOn"><span><b>💬 ${w6Esc(W6('Text message'))}</b><small>${w6Esc(W6('Opens your Messages app with the text and the link'))}</small></span></label><input class="w5-in" id="w6IPhone" type="tel" value="${w6Esc((cust && cust.phone) || '')}" placeholder="+1 555 000 0000">
      <p class="form-error" id="w6ISErr" role="alert"></p><p class="wo3-sub" id="w6ISOk" role="status"></p></div>
    <div class="wo3-modal-foot"><button type="button" class="w5-btn" id="w6ICopy">🔗 ${w6Esc(W6('Copy Link'))}</button><span class="wo3-right"></span><button type="button" class="ghost-btn" data-x>${w6Esc(W6('Not now'))}</button><button type="button" class="w5-btn is-ok" id="w6IGo">${relayIc('send')} ${w6Esc(W6('Send'))}</button></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  ov.querySelector('#w6IPhone').oninput = () => { if(ov.querySelector('#w6IPhone').value.trim()) ov.querySelector('#w6ISmsOn').checked = true; };
  ov.querySelector('#w6IEmail').oninput = () => { if(ov.querySelector('#w6IEmail').value.trim()) ov.querySelector('#w6IEmailOn').checked = true; };
  const err = ov.querySelector('#w6ISErr'), ok = ov.querySelector('#w6ISOk');
  let link = null;
  const getLink = async () => {
    if(link) return link;
    const { data, error } = await sb.rpc('create_inspection_share', { p_inspection: Number(inspId) });
    if(error || !data){ err.textContent = error ? (typeof friendlyError === 'function' ? friendlyError(error).message : error.message) : W6('Could not make the link.'); return null; }
    link = location.origin + '/inspection.html?t=' + encodeURIComponent(data); return link;
  };
  ov.querySelector('#w6ICopy').onclick = async () => { err.textContent = ''; const l = await getLink(); if(!l) return; try { await navigator.clipboard.writeText(l); ok.textContent = W6('Link copied'); } catch(_){ ok.textContent = l; } };
  ov.querySelector('#w6IGo').onclick = async () => {
    err.textContent = ''; ok.textContent = '';
    const wantE = ov.querySelector('#w6IEmailOn').checked, wantS = ov.querySelector('#w6ISmsOn').checked;
    const to = ov.querySelector('#w6IEmail').value.trim(), ph = ov.querySelector('#w6IPhone').value.trim(), msg = ov.querySelector('#w6IMsg').value.trim();
    if(!wantE && !wantS){ err.textContent = W6('Pick Email or Text message.'); return; }
    if(wantE && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){ err.textContent = W6('Enter the customer’s email address.'); return; }
    if(wantS && ph.replace(/\D/g, '').length < 7){ err.textContent = W6('Enter the customer’s phone number.'); return; }
    const go = ov.querySelector('#w6IGo'); go.disabled = true;
    const l = await getLink(); if(!l){ go.disabled = false; return; }
    const text = msg + '\n\n' + l;
    if(wantE){
      const { data: conv, error } = await sb.rpc('inbox_start', { p_email: to, p_name: name || null });
      let m = error ? (typeof friendlyError === 'function' ? friendlyError(error).message : error.message) : '';
      if(!m){ const { data, error: e2 } = await sb.functions.invoke('inbox-send', { body: { conversationId: Number(conv), body: text, subject: W6('Inspection report') + (job.ro_number ? ' · ' + job.ro_number : ''), files: [] } });
        m = (e2 && (e2.message || String(e2))) || (data && data.error && !data.message ? data.error : ''); }
      if(m){ go.disabled = false; err.textContent = m; return; }
      ok.textContent = W6('Emailed to {e}', { e: to });
    }
    go.disabled = false;
    if(wantS){ location.href = 'sms:' + encodeURIComponent(ph) + '?&body=' + encodeURIComponent(text); }
    if(typeof recordsToast === 'function') recordsToast(W6('Inspection sent'));
    if(!wantS) setTimeout(close, 900);
  };
}
