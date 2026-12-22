// ============================================================
// Relay v2.61 — the work order exactly like BigShop (Douglas 21 Dec 2026: "do the work order section exactly how bigshop does every
// detail, no changes, just keep relays colors, all other actions same"; checklist docs/WORK-ORDER-EXACTLY-BIGSHOP-2026-12-21.md,
// screens design-docs/bigshop-frames-2/). This file adds BigShop's pieces onto the work order page (wo3.js):
//  top: "Customer ↗ · Unit · VIN ↗" under the number, ✦ Suggest title, + Label chips;
//  customer and vehicle: BigShop's dropdowns (search) and Edit Customer / Edit Vehicle panels in place (+ Create New);
//  description typed in place with Undo · Add Notes to Invoice · AI Rewrite · AI Create Services · Save;
//  inspections: Assign a mechanic; a failed item becomes a service ("Repair: …") when the inspection is completed;
//  services: No Duplicates check, a note per service with On invoice, rate list, Shop supplies %, drag lines between services,
//  Save Service as Template window; right side: Service writer, Due date, Convert from Invoice, discount and tax in place;
//  Print window (Estimate · Work Order · Invoice · Task Sheet) and the checks before Invoiced. Database: migration 0116.
// ============================================================
const W5 = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const w5Money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let w5 = { job: null, ctx: null, team: null, cust: null, unit: null, notes: {}, dup: null, descUndo: null };

function w5Close(){ document.querySelectorAll('.w5-pop').forEach(p => p.remove()); document.removeEventListener('mousedown', w5OutClick, true); }
function w5OutClick(e){ if(!e.target.closest('.w5-pop') && !e.target.closest('[data-w5open]')) w5Close(); }
// a small panel under a box (BigShop's dropdowns and edit panels)
function w5Pop(anchor, html, cls){
  w5Close();
  const pop = document.createElement('div'); pop.className = 'w5-pop' + (cls ? ' ' + cls : '') + (anchor.closest('.wo3-side') ? ' is-right' : ''); pop.innerHTML = html;
  anchor.insertAdjacentElement('afterend', pop);
  setTimeout(() => document.addEventListener('mousedown', w5OutClick, true), 0);
  return pop;
}

// ---------------- the hook: after the work order is laid out ----------------
async function wo5Enhance(job, ctx){
  w5 = { job, ctx, team: null, cust: ctx.cust || null, unit: ctx.unit || null, notes: {}, dup: null, descUndo: null };
  w5Close();
  const u = ctx.unit, c = ctx.cust;
  // 1. the line under the number: Customer ↗ · Unit 101 · VIN …↗ (BigShop); the unit strip is BigShop's line under the vehicle now
  const sub = document.querySelector('.wo3-ttl-sub');
  if(sub){
    const parts = [];
    parts.push(c ? `<button type="button" class="wo3-lnk" data-w5view="cust">${esc(c.company_name)} ↗</button>` : esc(job.customer || ''));
    if(u && u.unit_number) parts.push(esc(W5('Unit') + ' ' + u.unit_number)); else if(job.vehicle) parts.push(esc(job.vehicle));
    if(u && u.vin) parts.push(`<button type="button" class="wo3-lnk wo3-mono" data-w5view="unit">VIN ${esc(u.vin)} ↗</button>`);
    sub.innerHTML = parts.join(' <span class="w5-dot">•</span> ');
    sub.querySelectorAll('[data-w5view]').forEach(b => b.onclick = () => { if(b.dataset.w5view === 'cust' && c && typeof openCustomerProfile === 'function') openCustomerProfile(c.id); if(b.dataset.w5view === 'unit' && u && typeof openUnitHistory === 'function') openUnitHistory(u.id); });
  }
  const strip = document.querySelector('.wo3-unitbar .wo3-strip'); if(strip) strip.remove();
  // 2. Suggest title + labels
  w5TitleTools(job);
  // 3. customer and vehicle boxes
  w5CustVehBoxes(job);
  // 4. description in place with its buttons
  w5Description(job);
  // 5. inspections: Assign
  w5InspAssign(job);
  // 6. right side: service writer, due date
  w5Side(job);
  // services that came from failed inspection items (BigShop makes them when the inspection is completed)
  if(window.__w5InspFails && window.__w5InspFails.job === job.id){ const f = window.__w5InspFails; window.__w5InspFails = null; w5WhenWork(() => w5AddInspServices(f.items)); }
}
function w5WhenWork(fn, tries){ tries = tries || 0; if(typeof wo3W === 'object' && wo3W && wo3W.job && w5.job && wo3W.job.id === w5.job.id) return fn(); if(tries < 40) setTimeout(() => w5WhenWork(fn, tries + 1), 100); }

// ---------------- title: ✦ Suggest title, + Label ----------------
function w5TitleTools(job){
  const ti = document.getElementById('wo3Title'); if(!ti) return;
  const row = ti.previousElementSibling;
  if(row && !row.querySelector('#w5Suggest') && !ti.readOnly){
    row.insertAdjacentHTML('beforeend', `<button type="button" class="w5-ai" id="w5Suggest">✦ ${esc(W5('Suggest title'))}</button>`);
    row.querySelector('#w5Suggest').onclick = async (e) => {
      const b = e.currentTarget; const W = typeof wo3W === 'object' ? wo3W : null;
      const text = [job.complaint, (W && W.svcs || []).map(s => s.title).filter(Boolean).join(', '), (W && W.lines || []).filter(l => l.item_type === 'labor').map(l => l.description).filter(Boolean).slice(0, 6).join(', ')].filter(Boolean).join('. ');
      if(text.trim().length < 3){ if(typeof relayNotice === 'function') relayNotice(W5('Add the description or a service first: Natasha suggests the name from them.')); return; }
      b.disabled = true; b.textContent = '✦ ' + W5('Thinking…');
      const out = await w5Ai('service', text, job.id);
      b.disabled = false; b.innerHTML = '✦ ' + esc(W5('Suggest title'));
      if(out){ ti.value = out.replace(/\.$/, ''); ti.dispatchEvent(new Event('change')); }
    };
  }
  const chips = document.getElementById('wo3Chips'); if(!chips) return;
  const draw = () => {
    chips.querySelectorAll('.w5-label, .w5-addlabel').forEach(x => x.remove());
    (job.labels || []).forEach((l, i) => chips.insertAdjacentHTML('beforeend', `<span class="w5-label">${esc(l)}<button type="button" data-w5unlabel="${i}" aria-label="${esc(W5('Remove label'))}">×</button></span>`));
    if(!['invoiced', 'paid', 'cancelled'].includes(job.status)) chips.insertAdjacentHTML('beforeend', `<button type="button" class="w5-addlabel" data-w5open="1">+ ${esc(W5('Label'))}</button>`);
    chips.querySelectorAll('[data-w5unlabel]').forEach(b => b.onclick = () => w5SaveLabels(job, (job.labels || []).filter((_, i) => i !== Number(b.dataset.w5unlabel)), draw));
    const add = chips.querySelector('.w5-addlabel');
    if(add) add.onclick = () => {
      const pop = w5Pop(chips, `<div class="w5-pop-h">${esc(W5('Add a label'))}</div><input class="w5-in" id="w5LabelIn" maxlength="30" placeholder="${esc(W5('e.g. Waiting on customer, Warranty, Fleet'))}">
        <div class="w5-pop-row">${['Inspection', 'Warranty', 'Waiting on customer', 'Follow up', 'Fleet', 'Rush'].map(s => `<button type="button" class="w5-chipbtn" data-lbl="${esc(s)}">${esc(W5(s))}</button>`).join('')}</div>
        <div class="w5-pop-foot"><button type="button" class="w5-btn is-pri" id="w5LabelAdd">${esc(W5('Add'))}</button></div>`);
      const put = (v) => { v = String(v || '').trim().slice(0, 30).toUpperCase(); if(!v || (job.labels || []).includes(v)) return w5Close(); w5Close(); w5SaveLabels(job, (job.labels || []).concat(v).slice(0, 12), draw); };
      pop.querySelector('#w5LabelAdd').onclick = () => put(pop.querySelector('#w5LabelIn').value);
      pop.querySelector('#w5LabelIn').addEventListener('keydown', e => { if(e.key === 'Enter') put(e.target.value); });
      pop.querySelectorAll('[data-lbl]').forEach(b => b.onclick = () => put(W5(b.dataset.lbl)));
      setTimeout(() => pop.querySelector('#w5LabelIn').focus(), 20);
    };
  };
  draw();
}
async function w5SaveLabels(job, labels, redraw){
  const { error } = await sb.from('jobs').update({ labels }).eq('id', job.id);
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the label'); return; }
  job.labels = labels; redraw();
}

// Natasha (the assistant function's rewrite mode): one short text back
async function w5Ai(field, text, jobId){
  try {
    const { data, error } = await sb.functions.invoke('assistant', { body: { mode: 'rewrite', field, text, job_id: jobId, lang: (typeof relayLang !== 'undefined' && relayLang) || 'en' } });
    let msg = data && data.error;
    if(error){ msg = error.message; try { const b = error.context && typeof error.context.json === 'function' ? await error.context.clone().json() : null; if(b && b.error) msg = b.error; } catch(_){} }
    if(msg){ if(typeof relayNotice === 'function') relayNotice(msg, { kind: 'info', title: 'Natasha' }); return null; }
    return data && data.text ? String(data.text).trim() : null;
  } catch(e){ if(typeof relayNotice === 'function') relayNotice(e && e.message ? e.message : String(e), { kind: 'error' }); return null; }
}

// ---------------- customer and vehicle (BigShop: dropdown to change, click to edit, + Create New) ----------------
function w5CustVehBoxes(job){
  const sels = [...document.querySelectorAll('.wo3-job .wo3-sel[data-change]')]; if(sels.length < 2) return;
  const [cb, vb] = sels, c = w5.cust, u = w5.unit;
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status);
  const wrap = (btn, kind, label) => {
    btn.removeAttribute('data-change'); btn.classList.add('w5-box'); btn.dataset.w5open = '1';
    btn.innerHTML = `<span class="w5-box-t">${esc(label)}</span>${locked ? '' : `<span class="w5-chev" data-w5list="${kind}" aria-label="${esc(W5(kind === 'cust' ? 'Change the customer' : 'Change the vehicle'))}">▾</span>`}`;
    btn.onclick = (e) => { if(locked) return; if(e.target.closest('[data-w5list]')) return w5List(btn, kind, job); w5Edit(btn, kind, job); };
  };
  wrap(cb, 'cust', c ? c.company_name : (job.customer || W5('Walk-in customer')));
  wrap(vb, 'unit', u ? ([u.year, u.make, u.model].filter(Boolean).join(' ') || W5('Unit') + ' ' + u.unit_number) : (job.vehicle || W5('TBD')));
  // under the customer: Fleet / Individual and the created date; under the vehicle: VIN (copy) · Unit · Mileage
  const cMeta = cb.nextElementSibling, vMeta = vb.nextElementSibling;
  if(cMeta && cMeta.classList.contains('wo3-meta')) cMeta.insertAdjacentHTML('afterbegin', `<span class="w5-tag">${esc(W5(c && c.fleet_profile_id ? 'Fleet' : c ? 'Customer' : 'Walk-in'))}</span> `);
  if(vMeta && vMeta.classList.contains('wo3-meta') && u){
    const miles = job.odometer != null ? job.odometer : u.odometer;
    vMeta.innerHTML = [u.vin ? `VIN <span class="wo3-mono">${esc(u.vin)}</span> <button type="button" class="w5-copy" data-copy="${esc(u.vin)}" aria-label="${esc(W5('Copy the VIN'))}">⧉</button>` : '',
      u.unit_number ? esc(W5('Unit') + ' ' + u.unit_number) : '', miles != null ? esc(W5('Mileage') + ' ' + Number(miles).toLocaleString('en-US')) : ''].filter(Boolean).join(' · ');
    const cp = vMeta.querySelector('[data-copy]'); if(cp) cp.onclick = () => { if(typeof copyText === 'function') copyText(cp.dataset.copy); if(typeof recordsToast === 'function') recordsToast(W5('VIN copied')); };
  }
}
async function w5List(btn, kind, job){
  const org = job.org_id || session.orgId;
  const pop = w5Pop(btn, `<input class="w5-in" id="w5Q" placeholder="${esc(W5(kind === 'cust' ? 'Search customers…' : 'Search vehicles (VIN, unit, make)…'))}" autocomplete="off"><div class="w5-list" id="w5L"><p class="w5-hint">${esc(W5('Loading…'))}</p></div>
    <button type="button" class="w5-create" id="w5New">+ ${esc(W5(kind === 'cust' ? 'Create New Customer' : 'Create New Vehicle'))}</button>`, 'is-list');
  let rows = [];
  if(kind === 'cust'){ const { data } = await sb.from('customers').select('id, company_name, phone, email, fleet_profile_id, active').eq('org_id', org).order('company_name').limit(3000); rows = (data || []).filter(x => x.active !== false); }
  else { let q = sb.from('units').select('id, customer_id, unit_number, unit_type, vin, year, make, model, odometer, active').eq('org_id', org).order('unit_number').limit(5000); const { data } = await q; rows = (data || []).filter(x => x.active !== false && (!job.customer_id || x.customer_id === job.customer_id || !w5.cust)); }
  if(!pop.isConnected) return;
  const L = pop.querySelector('#w5L'), Q = pop.querySelector('#w5Q');
  const draw = () => {
    const q = Q.value.trim().toLowerCase();
    const list = rows.filter(r => !q || (kind === 'cust' ? [r.company_name, r.phone, r.email] : [r.year, r.make, r.model, r.vin, r.unit_number]).filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0, 30);
    L.innerHTML = list.map(r => kind === 'cust'
      ? `<button type="button" class="w5-row" data-id="${r.id}"><b>${esc(r.company_name)}</b><small>${esc([r.phone, r.email].filter(Boolean).join(' · '))}</small></button>`
      : `<button type="button" class="w5-row" data-id="${r.id}"><b>${esc([r.year, r.make, r.model].filter(Boolean).join(' ') || W5('Unit') + ' ' + r.unit_number)}</b><small>${esc(['VIN ' + (r.vin || '—'), W5('Unit') + ': ' + r.unit_number].join(' · '))}</small></button>`).join('')
      || `<p class="w5-hint">${esc(W5(kind === 'cust' ? 'No customer matches.' : 'No vehicle matches. Create a new one.'))}</p>`;
    L.querySelectorAll('[data-id]').forEach(b => b.onclick = () => w5Pick(kind, rows.find(r => String(r.id) === b.dataset.id), job));
  };
  Q.oninput = draw; draw(); Q.focus();
  pop.querySelector('#w5New').onclick = () => w5Edit(btn, kind, job, true);
}
async function w5Pick(kind, r, job){
  if(!r) return;
  w5Close();
  const patch = kind === 'cust' ? { customer_id: r.id, customer: r.company_name } : { unit_id: r.id, vehicle: r.unit_number };
  if(kind === 'cust' && w5.unit && w5.unit.customer_id && w5.unit.customer_id !== r.id){ patch.unit_id = null; }
  if(kind === 'unit' && r.customer_id && !job.customer_id){ const { data: c } = await sb.from('customers').select('id, company_name').eq('id', r.customer_id).maybeSingle(); if(c){ patch.customer_id = c.id; patch.customer = c.company_name; } }
  const { error } = await sb.from('jobs').update(patch).eq('id', job.id);
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change it'); return; }
  const dp = {}; if(patch.customer) dp.customer_name = patch.customer; if(patch.vehicle) dp.unit_number = patch.vehicle;
  if(Object.keys(dp).length) await sb.from('invoices').update(dp).eq('job_id', job.id).eq('status', 'draft');
  if(typeof recordsToast === 'function') recordsToast(W5(kind === 'cust' ? 'Customer changed' : 'Vehicle changed'));
  if(typeof openRepairOrder === 'function') openRepairOrder(job.id);
}
// BigShop's Edit Customer / Edit Vehicle panels (and the same panel empty for + Create New)
async function w5Edit(btn, kind, job, isNew){
  const org = job.org_id || session.orgId;
  let r = {};
  if(!isNew){
    if(kind === 'cust' && job.customer_id){ const { data } = await sb.from('customers').select('*').eq('id', job.customer_id).maybeSingle(); r = data || {}; }
    if(kind === 'unit' && job.unit_id){ const { data } = await sb.from('units').select('*').eq('id', job.unit_id).maybeSingle(); r = data || {}; }
    if(!r.id) isNew = true;
  }
  const f = (id, label, val, opts) => `<label class="w5-f${opts && opts.wide ? ' is-wide' : ''}">${esc(W5(label))}<input class="w5-in${opts && opts.mono ? ' w5-mono' : ''}" id="${id}" value="${esc(val == null ? '' : String(val))}"${opts && opts.type ? ` type="${opts.type}"` : ''}${opts && opts.max ? ` maxlength="${opts.max}"` : ''}${opts && opts.ph ? ` placeholder="${esc(W5(opts.ph))}"` : ''}></label>`;
  const html = kind === 'cust'
    ? `<div class="w5-pop-h">${esc(W5(isNew ? 'New Customer' : 'Edit Customer'))}<button type="button" class="w5-x" data-w5x>×</button></div>
      <div class="w5-grid">${f('w5CName', 'Company name *', r.company_name, { wide: 1, max: 160 })}${f('w5CEmail', 'Email', r.email, { type: 'email', max: 200 })}${f('w5CPhone', 'Phone', r.phone, { type: 'tel', max: 40 })}
        ${f('w5CAddr', 'Address', r.billing_address, { wide: 1, max: 300, ph: 'Street, city, state, ZIP' })}${f('w5CDot', 'DOT number', r.dot_number, { max: 20 })}
        <label class="w5-f w5-check"><input type="checkbox" id="w5CTax"${r.tax_exempt ? ' checked' : ''}> ${esc(W5('Tax exempt'))}</label>
        <label class="w5-f is-wide">${esc(W5('Notes'))}<textarea class="w5-in" id="w5CNotes" rows="2" maxlength="2000">${esc(r.notes || '')}</textarea></label></div>`
    : `<div class="w5-pop-h">${esc(W5(isNew ? 'New Vehicle' : 'Edit Vehicle'))}<button type="button" class="w5-x" data-w5x>×</button></div>
      <div class="w5-grid"><label class="w5-f is-wide">${esc(W5('VIN'))}<span class="w5-vin"><input class="w5-in w5-mono" id="w5UVin" maxlength="17" value="${esc(r.vin || '')}" autocapitalize="characters"><button type="button" class="w5-btn" id="w5UScan">📷 ${esc(W5('Scan'))}</button></span></label>
        <p class="w5-vinmsg is-wide" id="w5UMsg" role="status"></p>
        ${f('w5UYear', 'Year', r.year, { type: 'number' })}${f('w5UMake', 'Make', r.make, { max: 60 })}${f('w5UModel', 'Model', r.model, { max: 60 })}
        ${f('w5UNum', 'Unit #', r.unit_number, { max: 60 })}${f('w5UNick', 'Nickname', r.nickname, { max: 60 })}<label class="w5-f">${esc(W5('Last mileage'))}<input class="w5-in" value="${esc(r.odometer != null ? Number(r.odometer).toLocaleString('en-US') : '—')}" disabled></label>
        ${f('w5UMiles', 'Active mileage', job.odometer != null ? job.odometer : '', { type: 'number', wide: 1, ph: 'Enter current odometer reading' })}
        ${f('w5UPlate', 'License plate', r.plate, { max: 20 })}${f('w5UState', 'State', r.plate_state, { max: 20 })}${f('w5UColor', 'Color', r.color, { max: 30 })}
        <label class="w5-f is-wide">${esc(W5('Notes'))}<textarea class="w5-in" id="w5UNotes" rows="2" maxlength="2000">${esc(r.notes || '')}</textarea></label></div>`;
  const pop = w5Pop(btn, html + `<p class="form-error" id="w5Err" role="alert"></p><div class="w5-pop-foot"><button type="button" class="w5-btn" data-w5x>${esc(W5('Cancel'))}</button><button type="button" class="w5-btn is-ok" id="w5Save">✓ ${esc(W5('Save'))}</button></div>
    ${isNew ? '' : `<button type="button" class="w5-create" id="w5New2">+ ${esc(W5(kind === 'cust' ? 'Create New Customer' : 'Create New Vehicle'))}</button>`}`, 'is-edit');
  const $ = id => pop.querySelector('#' + id);
  pop.querySelectorAll('[data-w5x]').forEach(b => b.onclick = w5Close);
  if($('w5New2')) $('w5New2').onclick = () => w5Edit(btn, kind, job, true);
  if(kind === 'unit'){
    const fill = async (raw) => {
      const v = typeof cleanVin === 'function' ? cleanVin(raw) : String(raw || '').toUpperCase(); $('w5UVin').value = v;
      if(v.length !== 17) return;
      $('w5UMsg').textContent = W5('Looking up the VIN…');
      try { const d = typeof decodeVin === 'function' ? await decodeVin(v) : null;
        if(!d || (!d.make && !d.year)){ $('w5UMsg').textContent = W5('The VIN service does not know this VIN. Check it, or fill in the details by hand.'); return; }
        if(d.year) $('w5UYear').value = d.year; if(d.make) $('w5UMake').value = d.make; if(d.model) $('w5UModel').value = d.model;
        if(!$('w5UNum').value.trim()) $('w5UNum').value = v.slice(-6);
        $('w5UMsg').textContent = W5('Found: {v}', { v: [d.year, d.make, d.model, d.engine].filter(Boolean).join(' ') }); w5.vinEngine = d.engine || null; w5.vinType = d.type || null;
      } catch(e){ $('w5UMsg').textContent = W5('The VIN service did not answer. Fill in the details by hand.'); }
    };
    $('w5UVin').addEventListener('input', () => { if((typeof cleanVin === 'function' ? cleanVin($('w5UVin').value) : $('w5UVin').value).length === 17) fill($('w5UVin').value); });
    $('w5UScan').onclick = () => { if(typeof openScanner === 'function') openScanner(W5('Scan the VIN'), code => fill(code), { vin: true }); };
  }
  setTimeout(() => { const first = pop.querySelector('input:not([disabled])'); if(first) first.focus(); }, 20);
  $('w5Save').onclick = async () => {
    const err = $('w5Err'); err.textContent = ''; const val = id => ($(id) && $(id).value || '').trim();
    $('w5Save').disabled = true; const stop = m => { err.textContent = m; $('w5Save').disabled = false; };
    if(kind === 'cust'){
      const row = { company_name: val('w5CName'), email: val('w5CEmail') || null, phone: val('w5CPhone') || null, billing_address: val('w5CAddr') || null, dot_number: val('w5CDot') || null, tax_exempt: $('w5CTax').checked, notes: val('w5CNotes') || null };
      if(!row.company_name) return stop(W5('Enter the company name.'));
      let id = r.id;
      if(isNew){ const { data, error } = await sb.from('customers').insert([Object.assign({ org_id: org }, row)]).select('id').single(); if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message); id = data.id; }
      else { const { error } = await sb.from('customers').update(row).eq('id', r.id); if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message); }
      const { error: je } = await sb.from('jobs').update({ customer_id: id, customer: row.company_name }).eq('id', job.id); if(je) return stop(je.message);
      await sb.from('invoices').update({ customer_name: row.company_name }).eq('job_id', job.id).eq('status', 'draft');
    } else {
      const vin = typeof cleanVin === 'function' ? cleanVin(val('w5UVin')) : val('w5UVin');
      const row = { vin: vin || null, year: val('w5UYear') ? Number(val('w5UYear')) : null, make: val('w5UMake') || null, model: val('w5UModel') || null, unit_number: val('w5UNum') || (vin ? vin.slice(-6) : ''),
        nickname: val('w5UNick') || null, plate: val('w5UPlate') || null, plate_state: val('w5UState') || null, color: val('w5UColor') || null, notes: val('w5UNotes') || null };
      if(w5.vinEngine && !r.engine) row.engine = w5.vinEngine;
      if(isNew && w5.vinType) row.unit_type = w5.vinType;
      if(!row.unit_number) return stop(W5('Enter the unit number or the VIN.'));
      if(vin && vin.length !== 17) return stop(W5('A VIN has 17 characters.'));
      const miles = val('w5UMiles') !== '' ? Math.max(0, parseInt(val('w5UMiles'), 10) || 0) : null;
      if(miles != null) row.odometer = miles;
      let id = r.id;
      if(isNew){ const { data, error } = await sb.from('units').insert([Object.assign({ org_id: org, customer_id: job.customer_id || null }, row)]).select('id').single(); if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message); id = data.id; }
      else { const { error } = await sb.from('units').update(row).eq('id', r.id); if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message); }
      const jp = { unit_id: id, vehicle: row.unit_number }; if(miles != null) jp.odometer = miles;
      const { error: je } = await sb.from('jobs').update(jp).eq('id', job.id); if(je) return stop(je.message);
      await sb.from('invoices').update({ unit_number: row.unit_number }).eq('job_id', job.id).eq('status', 'draft');
    }
    w5Close();
    if(typeof recordsToast === 'function') recordsToast(W5('Saved'));
    if(typeof openRepairOrder === 'function') openRepairOrder(job.id);
  };
}

// ---------------- description and comments, typed in place (BigShop's 5 buttons) ----------------
function w5Description(job){
  const box = document.querySelector('.wo3-job .wo3-desc'); if(!box) return;
  const head = box.previousElementSibling;
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status);
  const ta = document.createElement('textarea'); ta.className = 'wo3-box1 w5-desc'; ta.id = 'w5Desc'; ta.rows = 3; ta.maxLength = 4000;
  ta.placeholder = W5('Add work order description, notes, comments, or instructions…'); ta.value = job.complaint || ''; ta.readOnly = locked;
  box.replaceWith(ta);
  if(head && !locked){
    head.querySelectorAll('[data-wo3go="diagnosis"], [data-wo3go="overview"]').forEach(b => b.remove());
    head.insertAdjacentHTML('beforeend', `<span class="w5-dtools"><button type="button" class="w5-t" id="w5DUndo" disabled>↶ ${esc(W5('Undo'))}</button><button type="button" class="w5-t" id="w5DInv">▤ ${esc(W5('Add Notes to Invoice'))}</button>
      <button type="button" class="w5-t is-ai" id="w5DRw">✦ ${esc(W5('AI Rewrite'))}</button><button type="button" class="w5-t is-ai2" id="w5DSvc">✦ ${esc(W5('AI Create Services'))}</button><button type="button" class="w5-t is-save" id="w5DSave">✓ ${esc(W5('Save'))}</button></span>`);
    const undo = head.querySelector('#w5DUndo');
    const setUndo = (v) => { w5.descUndo = v; undo.disabled = v == null; };
    undo.onclick = () => { if(w5.descUndo == null) return; ta.value = w5.descUndo; setUndo(null); };
    head.querySelector('#w5DSave').onclick = () => w5SaveDesc(job, ta.value);
    ta.addEventListener('change', () => w5SaveDesc(job, ta.value, true));
    head.querySelector('#w5DRw').onclick = async (e) => {
      const b = e.currentTarget; if(ta.value.trim().length < 3){ if(typeof relayNotice === 'function') relayNotice(W5('Type something first, then Rewrite.')); return; }
      b.disabled = true; const out = await w5Ai('complaint', ta.value, job.id); b.disabled = false;
      if(out){ setUndo(ta.value); ta.value = out; w5SaveDesc(job, out, true); }
    };
    head.querySelector('#w5DSvc').onclick = async (e) => {
      if(ta.value.trim() !== (job.complaint || '').trim()) await w5SaveDesc(job, ta.value, true);
      if(typeof wo3NatDraft === 'function') wo3NatDraft(e.currentTarget);
    };
    head.querySelector('#w5DInv').onclick = async () => {
      const W = typeof wo3W === 'object' ? wo3W : null;
      if(!W || !W.doc){ if(typeof relayNotice === 'function') relayNotice(W5('Add the work first: the estimate is made from the lines.')); return; }
      const { error } = await sb.from('invoices').update({ notes: ta.value.trim() || null }).eq('id', W.doc.id);
      if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not add the notes'); return; }
      if(typeof recordsToast === 'function') recordsToast(W5('The notes will print on the estimate and invoice'));
    };
  }
}
async function w5SaveDesc(job, v, quiet){
  v = String(v || '').trim().slice(0, 4000);
  { const old = document.getElementById('roComplaint'); if(old) old.value = v; }   // v2.64: "Save work order" (More details) writes that box too: it must never hold an older text
  if(v === (job.complaint || '').trim()) return;
  const { error } = await sb.from('jobs').update({ complaint: v || null }).eq('id', job.id);
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the description'); return; }
  job.complaint = v;
  if(typeof recordsToast === 'function') recordsToast(W5('Saved'));
}

// ---------------- inspections: Assign (BigShop) ----------------
async function w5Team(job){
  if(w5.team) return w5.team;
  const { data } = await sb.from('profiles').select('id, name, role, active').eq('org_id', job.org_id || session.orgId).order('name');
  w5.team = (data || []).filter(p => p.active !== false && p.name);
  return w5.team;
}
function w5InspAssign(job){
  const card = document.getElementById('wo3InspCard'); if(!card || card.querySelector('#w5Assign')) return;
  if(['invoiced', 'paid', 'cancelled'].includes(job.status)) return;
  const head = card.querySelector('.wo3-rowx'); if(!head) return;
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'w5Assign'; btn.className = 'w5-assign'; btn.dataset.w5open = '1';
  btn.innerHTML = '👤 ' + esc(W5('Assign')) + ' ▾';
  const add = head.querySelector('[data-wo3go="inspection"]');   // next to "+ Add" (the list below is redrawn when it loads)
  if(add) add.insertAdjacentElement('beforebegin', btn); else head.appendChild(btn);
  btn.onclick = async () => {
    const team = (await w5Team(job)).filter(p => p.role === 'mechanic' || p.role === 'shop');
    const pop = w5Pop(btn, `<div class="w5-pop-h">${esc(W5('Assign the inspection to'))}</div><div class="w5-list">${team.map(p => `<button type="button" class="w5-row" data-mid="${p.id}"><b>${esc(p.name)}</b><small>${esc(W5(p.role === 'mechanic' ? 'Technician' : 'Office'))}</small></button>`).join('') || `<p class="w5-hint">${esc(W5('No technicians on the team yet.'))}</p>`}</div>`, 'is-list');
    pop.querySelectorAll('[data-mid]').forEach(b => b.onclick = async () => {
      w5Close();
      const { data: open } = await sb.from('inspections').select('id, status').eq('job_id', job.id).order('id', { ascending: false }).limit(1);
      const cur = (open || [])[0];
      if(cur && !['completed', 'complete'].includes(cur.status)){
        const { error } = await sb.from('inspections').update({ assigned_to: b.dataset.mid }).eq('id', cur.id);
        if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not assign the inspection'); return; }
        if(typeof recordsToast === 'function') recordsToast(W5('Technician assigned'));
        if(typeof openRepairOrder === 'function') openRepairOrder(job.id);
      } else {
        window.__w5AssignNext = { job: job.id, mechanic: b.dataset.mid };   // the next inspection started on this work order gets this mechanic
        if(typeof recordsToast === 'function') recordsToast(W5('Pick the inspection: it is assigned to them'));
        if(typeof showWoTab === 'function') showWoTab('inspection');
      }
    });
  };
}
// when an inspection is completed: its failed items become services on the work order (BigShop), and an assignment waiting is applied
(function(){
  const wrap = () => {
    if(typeof completeInspection !== 'function' || completeInspection.__w5) return;
    const orig = completeInspection;
    completeInspection = async function(){
      try {
        if(typeof inspCurrent === 'object' && inspCurrent && inspCurrent.job){
          const fails = (inspCurrent.items || []).filter(i => i.result === 'repair').map(i => ({ label: i.label, notes: i.notes || '' }));
          if(fails.length) window.__w5InspFails = { job: inspCurrent.job.id, items: fails };
        }
      } catch(_){}
      return orig.apply(this, arguments);
    };
    completeInspection.__w5 = true;
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrap); else wrap();
  setTimeout(wrap, 1500);
})();
(function(){
  const wrap = () => {
    if(typeof openInspection !== 'function' || openInspection.__w5) return;
    const orig = openInspection;
    openInspection = async function(id){
      const r = await orig.apply(this, arguments);
      const a = window.__w5AssignNext;
      if(a && typeof inspCurrent === 'object' && inspCurrent && inspCurrent.job && inspCurrent.job.id === a.job){ window.__w5AssignNext = null; try { await sb.from('inspections').update({ assigned_to: a.mechanic }).eq('id', id); } catch(_){} }
      return r;
    };
    openInspection.__w5 = true;
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrap); else wrap();
  setTimeout(wrap, 1500);
})();
function w5AddInspServices(items){
  const W = wo3W; if(!W || !W.edit || !items || !items.length) return;
  items.forEach(it => {
    const k = 's' + (W.n++); const title = (W5('Repair') + ': ' + it.label).slice(0, 120);
    W.svcs.push({ k, title }); W.closed[k] = false;
    W.lines.push({ item_type: 'labor', line_kind: null, description: title.slice(0, 500), quantity: 1, unit_price: W.rate || 0, taxable: false, item_id: null, _pn: '', _s: k, line_status: 'pending' });
    if(it.notes) w5.notesPending = Object.assign(w5.notesPending || {}, { [title]: W5('From inspection') + ' ' + it.label + ': ' + it.notes });
  });
  wo3RenderWork(); wo3SaveSoon(0);
  if(typeof recordsToast === 'function') recordsToast(W5(items.length === 1 ? 'A service was made from the failed inspection item' : '{n} services were made from the failed inspection items', { n: items.length }));
}

// ---------------- right side: Service writer, Due date, Convert from Invoice ----------------
async function w5Side(job){
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status);
  // Service writer (BigShop's Assignment → Service writer ✎)
  const as = document.getElementById('wo3Assign');
  if(as){
    const team = await w5Team(job);
    const cur = team.find(p => p.id === job.service_writer_id) || team.find(p => p.id === job.created_by);
    const rows = [...as.querySelectorAll('.wo3-row')]; const old = rows.find(r => /Service writer|Escritor|Rédacteur|Приёмщик|Consultor/i.test(r.textContent) || r.dataset.w5 === 'writer');
    const html = `<div class="wo3-row" data-w5="writer"><span>${esc(W5('Service writer'))}</span><span><button type="button" class="w5-inline" id="w5Writer" data-w5open="1">${esc(cur ? cur.name : W5('Choose'))} ✎</button></span></div>`;
    if(old) old.outerHTML = html; else { const first = as.querySelector('.wo3-row'); if(first) first.insertAdjacentHTML('afterend', html); else as.insertAdjacentHTML('beforeend', html); }
    const wb = as.querySelector('#w5Writer');
    if(wb) wb.onclick = () => {
      if(locked) return;
      const office = team.filter(p => p.role === 'shop');
      const pop = w5Pop(wb.closest('.wo3-row'), `<div class="w5-pop-h">${esc(W5('Service writer'))}</div><div class="w5-list">${office.map(p => `<button type="button" class="w5-row${p.id === (cur && cur.id) ? ' on' : ''}" data-wid="${p.id}"><b>${esc(p.name)}</b></button>`).join('')}</div>`, 'is-list');
      pop.querySelectorAll('[data-wid]').forEach(b => b.onclick = async () => {
        w5Close();
        const { error } = await sb.from('jobs').update({ service_writer_id: b.dataset.wid }).eq('id', job.id);
        if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the service writer'); return; }
        job.service_writer_id = b.dataset.wid; wb.textContent = (team.find(p => p.id === b.dataset.wid) || {}).name + ' ✎';
      });
    };
  }
  // Due date (BigShop's Timeline → Due date · Add)
  const tl = document.getElementById('wo3Time');
  if(tl && !tl.querySelector('#w5Due')){
    const fmt = d => { try { return new Date(d).toLocaleString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch(_){ return ''; } };
    tl.insertAdjacentHTML('beforeend', `<div class="w5-due"><span>${relayIc('clock')} ${esc(W5('Due date'))}</span>${job.due_at ? `<b>${esc(fmt(job.due_at))}</b>` : ''}${locked ? '' : `<button type="button" class="w5-inline" id="w5Due">${esc(W5(job.due_at ? 'Change' : 'Add'))}</button>`}</div>`);
    const db = tl.querySelector('#w5Due');
    if(db) db.onclick = () => {
      const pad = n => String(n).padStart(2, '0'); const d = job.due_at ? new Date(job.due_at) : new Date(Date.now() + 864e5);
      const local = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      const pop = w5Pop(db.parentElement, `<div class="w5-pop-h">${esc(W5('Due date'))}</div><input type="datetime-local" class="w5-in" id="w5DueIn" value="${local}"><div class="w5-pop-foot">${job.due_at ? `<button type="button" class="w5-btn" id="w5DueClear">${esc(W5('Clear'))}</button>` : ''}<button type="button" class="w5-btn is-ok" id="w5DueOk">✓ ${esc(W5('Save'))}</button></div>`);
      const save = async (v) => { w5Close(); const { error } = await sb.from('jobs').update({ due_at: v }).eq('id', job.id); if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the due date'); return; } job.due_at = v; if(typeof openRepairOrder === 'function') openRepairOrder(job.id); };
      pop.querySelector('#w5DueOk').onclick = () => { const v = pop.querySelector('#w5DueIn').value; save(v ? new Date(v).toISOString() : null); };
      if(pop.querySelector('#w5DueClear')) pop.querySelector('#w5DueClear').onclick = () => save(null);
    };
  }
  if(typeof wpSide === 'function') wpSide(job);   // v2.64: technician, priority and due date on the details card
}

// ---------------- services: after each redraw of the Services card ----------------
async function w5Supplies(){ if(typeof wo3W === 'object' && wo3W && wo3W.doc && wo3W.doc.shop_supplies_pct != null) return Number(wo3W.doc.shop_supplies_pct);   // v2.62 (0117): this document's own %
  if(w5.suppliesPct != null) return w5.suppliesPct;
  try { const { data } = await sb.from('organizations').select('shop_supplies_pct').eq('id', (w5.job && w5.job.org_id) || session.orgId).maybeSingle(); w5.suppliesPct = Number(data && data.shop_supplies_pct) || 0; } catch(_){ w5.suppliesPct = 0; }
  return w5.suppliesPct; }
async function w5LoadNotes(){
  const W = wo3W; if(!W || !W.doc) return {};
  if(w5.notesFor === W.doc.id) return w5.notes;
  w5.notesFor = W.doc.id; w5.notes = {};
  try { const { data } = await sb.rpc('wo_service_notes', { p_invoice: Number(W.doc.id) }); (Array.isArray(data) ? data : []).forEach(n => { w5.notes[n.service_title || ''] = n; }); } catch(_){}
  if(w5.notesPending){ for(const [t, n] of Object.entries(w5.notesPending)){ if(!w5.notes[t]){ w5.notes[t] = { service_title: t, note: n, on_invoice: false }; try { await sb.rpc('wo_service_note_set', { p_invoice: Number(W.doc.id), p_service: t, p_note: n, p_on_invoice: false }); } catch(_){} } } w5.notesPending = null; }
  return w5.notes;
}
async function w5LoadDup(){
  const W = wo3W; if(!W || !W.job || !W.job.unit_id) return [];
  if(w5.dupFor === W.job.id) return w5.dup || [];
  w5.dupFor = W.job.id; w5.dup = [];
  try { const { data } = await sb.rpc('unit_repeat_repairs', { p_job: W.job.id }); w5.dup = Array.isArray(data) ? data : []; } catch(_){}
  return w5.dup;
}
async function wo5AfterRender(){
  const W = typeof wo3W === 'object' ? wo3W : null; const work = document.getElementById('wo3Work'); if(!W || !work) return;
  const [notes, dup, pct] = await Promise.all([w5LoadNotes(), w5LoadDup(), w5Supplies()]);
  if(wo3W !== W || !document.getElementById('wo3Work')) return;
  work.querySelectorAll('.wo3-svc[data-svc]').forEach(sec => {
    const sv = W.svcs.find(x => x.k === sec.dataset.svc); if(!sv) return;
    const head = sec.querySelector('.wo3-svc-head'); if(!head || head.querySelector('.w5-dup')) return;
    const title = (sv.title || '').trim(), words = title.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    const hit = words.length ? (dup || []).find(r => { const t = ((r.complaint || '') + ' ' + (r.correction || '')).toLowerCase(); return words.filter(w => t.includes(w)).length >= Math.min(2, words.length); }) : null;
    const badge = document.createElement('span');
    badge.className = 'w5-dup ' + (hit ? 'is-warn' : 'is-ok');
    badge.textContent = hit ? '⚠ ' + W5('Possible duplicate') : '✓ ' + W5('No Duplicates');
    if(hit) badge.title = W5('{wo}: {d} days ago', { wo: hit.ro_number || '', d: hit.days_ago });
    const auth = head.querySelector('.wo3-auth'); (auth || head.lastElementChild).insertAdjacentElement('beforebegin', badge);
    // the note icon → a note under the header with On invoice and AI Rewrite
    const n = notes[title];
    const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'w5-noteic' + (n ? ' has' : ''); nb.title = W5('Note for this service'); nb.setAttribute('aria-label', W5('Note for this service')); nb.textContent = '🗒';
    const more = head.querySelector('.wo3-svc-more'); (more || head.lastElementChild).insertAdjacentElement('beforebegin', nb);
    const body = sec.querySelector('.wo3-svc-body');
    const drawNote = (open) => {
      const ex = sec.querySelector('.w5-note'); if(ex) ex.remove();
      if(!open || !body) return;
      const cur = notes[title] || { note: '', on_invoice: false };
      body.insertAdjacentHTML('afterbegin', `<div class="w5-note"><textarea class="w5-in" rows="2" maxlength="2000" placeholder="${esc(W5('Note for this service…'))}">${esc(cur.note || '')}</textarea>
        <div class="w5-note-bar"><label class="w5-switch"><input type="checkbox"${cur.on_invoice ? ' checked' : ''}> ${esc(W5('On invoice'))}</label><button type="button" class="w5-t is-ai">✦ ${esc(W5('AI Rewrite'))}</button></div></div>`);
      const box = body.querySelector('.w5-note'), ta = box.querySelector('textarea'), on = box.querySelector('input[type=checkbox]');
      const save = async () => {
        const { error } = await sb.rpc('wo_service_note_set', { p_invoice: Number(W.doc.id), p_service: title, p_note: ta.value, p_on_invoice: on.checked });
        if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the note'); return; }
        if(ta.value.trim()) notes[title] = { service_title: title, note: ta.value.trim(), on_invoice: on.checked }; else delete notes[title];
        nb.classList.toggle('has', !!ta.value.trim());
      };
      ta.addEventListener('change', save); on.addEventListener('change', save);
      box.querySelector('.is-ai').onclick = async (e) => { if(ta.value.trim().length < 3) return; e.currentTarget.disabled = true; const out = await w5Ai('note', ta.value, W.job.id); e.currentTarget.disabled = false; if(out){ ta.value = out; save(); } };
    };
    nb.onclick = () => { if(!W.doc){ if(typeof relayNotice === 'function') relayNotice(W5('Add the work first: the estimate is made from the lines.')); return; } drawNote(!sec.querySelector('.w5-note')); };
    if(n) drawNote(true);
    // the footer: Shop supplies %
    const sum = sec.querySelector('.wo3-sumline');
    if(sum && pct > 0 && !sum.querySelector('.w5-sup')) sum.insertAdjacentHTML('afterbegin', `<span class="w5-sup">⛁ ${esc(W5('Shop supplies {p}%', { p: pct }))}</span>`);
  });
  // drag lines to reorder them or move them to another service (BigShop)
  if(W.edit) w5Drag(work);
}
function w5Drag(work){
  work.querySelectorAll('tr[data-i]').forEach(tr => {
    const grip = tr.querySelector('.wo3-ki'); if(!grip || tr.dataset.w5drag) return;
    tr.dataset.w5drag = '1'; grip.classList.add('w5-grip'); grip.title = W5('Drag to move this line'); tr.draggable = true;
    tr.addEventListener('dragstart', e => { if(e.target.closest('input, select, textarea')){ e.preventDefault(); return; } e.dataTransfer.setData('text/plain', tr.dataset.i); tr.classList.add('w5-dragging'); });
    tr.addEventListener('dragend', () => { tr.classList.remove('w5-dragging'); work.querySelectorAll('.w5-over').forEach(x => x.classList.remove('w5-over')); });
  });
  work.querySelectorAll('.wo3-svc[data-svc]').forEach(sec => {
    if(sec.dataset.w5drop) return; sec.dataset.w5drop = '1';
    sec.addEventListener('dragover', e => { e.preventDefault(); sec.classList.add('w5-over'); });
    sec.addEventListener('dragleave', e => { if(!sec.contains(e.relatedTarget)) sec.classList.remove('w5-over'); });
    sec.addEventListener('drop', e => {
      e.preventDefault(); sec.classList.remove('w5-over');
      const W = wo3W; const from = Number(e.dataTransfer.getData('text/plain')); if(!W || !W.edit || !Number.isInteger(from) || !W.lines[from]) return;
      const line = W.lines[from]; const target = e.target.closest('tr[data-i]');
      line._s = sec.dataset.svc;
      W.lines.splice(from, 1);
      let at = W.lines.length;
      if(target && target.dataset.i !== String(from)){ const ti = Number(target.dataset.i); at = ti > from ? ti - 1 : ti; }
      W.lines.splice(at, 0, line);
      wo3RenderWork(); wo3SaveSoon(200);
    });
  });
}
// before the lines are saved: each service's "Shop supplies (x%)" line follows its labor and parts
async function wo5BeforeSave(W){
  const pct = await w5Supplies(); if(!W) return;
  const tag = /^Shop supplies \(\d+(\.\d+)?%\)$/;
  const keep = [];
  W.lines.forEach(l => { if(!(l.item_type === 'fee' && tag.test(l.description || ''))) keep.push(l); });
  if(pct > 0){
    W.svcs.forEach(sv => {
      const base = keep.filter(l => l._s === sv.k && ['labor', 'part'].includes(l.item_type) && l.customer_decision !== 'declined').reduce((t, l) => t + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
      const amt = Math.round(base * pct) / 100;
      if(amt > 0) keep.push({ item_type: 'fee', description: 'Shop supplies (' + pct + '%)', quantity: 1, unit_price: amt, taxable: false, item_id: null, _pn: '', _s: sv.k });
    });
  }
  W.lines = keep;
}
// BigShop's "Save Service as Template" window
async function w5SaveTemplate(k){
  const W = wo3W; const sv = W && W.svcs.find(x => x.k === k); if(!sv) return;
  const mine = W.lines.filter(l => l._s === k && (l.description || '').trim() && !/^Shop supplies \(/.test(l.description || ''));
  const cnt = kind => mine.filter(l => (typeof wo3KindOf === 'function' ? wo3KindOf(l) : l.item_type) === kind).length;
  const total = mine.reduce((t, l) => t + Number(l.quantity || 0) * Number(l.unit_price || 0), 0);
  const ov = document.createElement('div'); ov.className = 'wo3-modal w5-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="wo3-modal-card w5-tpl"><div class="wo3-modal-head"><div><h3>🔖 ${esc(W5('Save Service as Template'))}</h3><p class="wo3-sub">${esc(W5('Saves every line on this service — labor, parts, tires, materials, fees — so you can add it again from Templates.'))}</p></div><button type="button" class="wo3-icon" data-x>×</button></div>
    <div class="w5-tpl-body"><label class="w5-f">${esc(W5('Template name'))}<input class="w5-in" id="w5TplName" maxlength="120" value="${esc(sv.title || '')}"></label>
      <div class="w5-will"><div class="wo3-lbl">${esc(W5('Will save'))} · ${esc(W5('{n} lines', { n: mine.length }))} · ${w5Money(total)}</div>
        <div class="w5-pop-row">${cnt('labor') ? `<span class="w5-k k-labor">${esc(W5('{n} labor', { n: cnt('labor') }))}</span>` : ''}${cnt('part') ? `<span class="w5-k k-part">${esc(W5('{n} parts', { n: cnt('part') }))}</span>` : ''}${cnt('tire') ? `<span class="w5-k k-tire">${esc(W5('{n} tires', { n: cnt('tire') }))}</span>` : ''}${cnt('fee') ? `<span class="w5-k k-fee">${esc(W5('{n} fees', { n: cnt('fee') }))}</span>` : ''}</div></div></div>
    <div class="wo3-modal-foot"><span class="wo3-right"></span><button type="button" class="ghost-btn" data-x>${esc(W5('Cancel'))}</button><button type="button" class="w5-btn is-ok" id="w5TplGo">${esc(W5('Save Template'))}</button></div></div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove(); ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  setTimeout(() => { const i = ov.querySelector('#w5TplName'); i.focus(); i.select(); }, 20);
  ov.querySelector('#w5TplGo').onclick = async () => {
    const name = ov.querySelector('#w5TplName').value.trim() || W5('Saved service');
    const lines = mine.map(l => ({ item_type: l.item_type, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), taxable: !!l.taxable }));
    const { error } = await sb.rpc('save_standard_job', { p_id: null, p: { name, description: null, target_margin_pct: null, lines } });
    if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the template'); return; }
    close(); W.tpls = null; if(typeof recordsToast === 'function') recordsToast(W5('Saved as a template: {n}', { n: name }));
  };
}

// ---------------- Print (BigShop: Estimate · Work Order · Invoice · Task Sheet) ----------------
async function w5Print(job){
  const { data: docs } = await sb.from('invoices').select('id, kind, status, doc_number, total').eq('job_id', job.id).neq('status', 'void').order('id');
  const est = wdPick(docs, 'estimate'), inv = wdPick(docs, 'invoice');   // v2.65: the real one, not an empty newer draft
  const types = [['estimate', 'Estimate', est], ['wo', 'Work Order', est || inv], ['invoice', 'Invoice', inv], ['task', 'Task Sheet', true]].filter(t => t[2]);
  const ov = document.createElement('div'); ov.className = 'wo3-modal w5-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="wo3-modal-card w5-print"><div class="wo3-modal-head"><div><h3>${relayIc('print')} ${esc(W5('Print'))}</h3></div><button type="button" class="wo3-icon" data-x>×</button></div>
    <div class="w5-print-bar"><label class="w5-f">${esc(W5('Document type'))}<select class="w5-in" id="w5PType">${types.map(([k, l]) => `<option value="${k}"${k === (inv ? 'invoice' : 'estimate') ? ' selected' : ''}>${esc(W5(l))}</option>`).join('')}</select></label></div>
    <div class="w5-print-prev" id="w5PPrev"></div>
    <div class="wo3-modal-foot"><span class="wo3-right"></span><button type="button" class="ghost-btn" data-x>${esc(W5('Cancel'))}</button><button type="button" class="ghost-btn" id="w5PPdf">${relayIc('down')} ${esc(W5('PDF'))}</button><button type="button" class="w5-btn is-pri" id="w5PGo">${relayIc('print')} ${esc(W5('Print'))}</button></div></div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove(); ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  const prev = ov.querySelector('#w5PPrev'); let blob = null, html = null, fname = '';
  const show = async () => {
    const t = ov.querySelector('#w5PType').value; blob = null; html = null;
    prev.innerHTML = `<div class="sd-wait"><span class="scan-spin"></span>${esc(W5('Getting the document…'))}</div>`;
    if(t === 'task'){ html = await w5TaskSheetHtml(job); fname = (job.ro_number || 'work-order') + '-task-sheet'; prev.innerHTML = ''; const f = document.createElement('iframe'); f.className = 'w5-frame'; f.title = W5('Task Sheet'); prev.appendChild(f); f.srcdoc = html; return; }
    const d = t === 'invoice' ? inv : t === 'estimate' ? est : (est || inv);
    try { blob = typeof fetchInvoicePdfBlob === 'function' ? await fetchInvoicePdfBlob(d.id) : null; fname = (d.doc_number || ('document-' + d.id)) + '.pdf';
      if(!ov.isConnected) return; prev.innerHTML = ''; if(blob && typeof renderPdfInto === 'function') await renderPdfInto(prev, blob, () => ov.isConnected); }
    catch(e){ prev.innerHTML = `<div class="sd-wait"><b>${esc(W5('The document could not be shown here.'))}</b><span class="meta">${esc(e && e.message ? e.message : '')}</span></div>`; }
  };
  ov.querySelector('#w5PType').onchange = show; show();
  ov.querySelector('#w5PGo').onclick = () => { if(html){ const f = prev.querySelector('iframe'); if(f && f.contentWindow) f.contentWindow.print(); } else if(blob && typeof printPdfBlob === 'function') printPdfBlob(blob, fname); };
  ov.querySelector('#w5PPdf').onclick = () => {
    if(html){ const f = prev.querySelector('iframe'); if(f && f.contentWindow) f.contentWindow.print(); return; }   // the browser's Print → Save as PDF
    if(!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click(); a.remove();
  };
}
// the Task Sheet: what the technician needs — work order notes, each service's lines with part #, qty, hours, technician, done and signature
async function w5TaskSheetHtml(job){
  const W = typeof wo3W === 'object' && wo3W && wo3W.job && wo3W.job.id === job.id ? wo3W : null;
  const u = w5.unit || {}, names = (w5.ctx && w5.ctx.names) || {};
  const svcs = W ? W.svcs : [], lines = W ? W.lines.filter(l => (l.description || '').trim() && l.item_type !== 'fee') : [];
  const e = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svcHtml = svcs.map((sv, i) => { const mine = lines.filter(l => l._s === sv.k); if(!mine.length) return '';
    return `<table><caption>${e(W5('Service {n}', { n: i + 1 }))}: ${e(sv.title || W5('Work'))}</caption><tr><th>${e(W5('Description'))}</th><th>${e(W5('Part #'))}</th><th>${e(W5('Qty'))}</th><th>${e(W5('Hrs'))}</th><th>${e(W5('Tech'))}</th><th>${e(W5('Done'))}</th></tr>
      ${mine.map(l => `<tr><td>${e(l.description)}</td><td>${e(l._pn || '')}</td><td>${l.item_type === 'labor' ? '' : e(Number(l.quantity))}</td><td>${l.item_type === 'labor' ? e(Number(l.quantity)) : ''}</td><td>${e(l.mechanic_id ? names[l.mechanic_id] || '' : '')}</td><td class="box">☐</td></tr>`).join('')}</table>
      <p class="sig">☐ ${e(W5('Done'))} &nbsp; ${e(W5('Signature'))}: ________________________</p>`; }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(job.ro_number || '')}</title><style>body{font-family:-apple-system,Arial,sans-serif;font-size:12px;color:#111;margin:24px} h1{font-size:18px;margin:0} .m{color:#555;margin:2px 0 14px}
    .notes{border:1px solid #ccc;border-radius:6px;padding:8px 10px;margin-bottom:14px} table{width:100%;border-collapse:collapse;margin:10px 0 4px;border:1.5px solid #333} caption{text-align:left;font-weight:700;padding:6px 0;font-size:13px}
    th,td{border:1px solid #bbb;padding:6px 8px;text-align:left} th{background:#f1f3f4;font-size:11px;text-transform:uppercase} td.box{text-align:center;font-size:16px} .sig{margin:4px 0 16px;color:#333}</style></head><body>
    <h1>${e(job.ro_number || '')} &nbsp; ${e([u.year, u.make, u.model].filter(Boolean).join(' ') || job.vehicle || '')}</h1>
    <p class="m">${e([u.unit_number ? W5('Unit') + ' #' + u.unit_number : '', u.vin ? 'VIN ' + u.vin : '', job.odometer != null ? W5('Mileage') + ' ' + Number(job.odometer).toLocaleString('en-US') : ''].filter(Boolean).join(' · '))} &nbsp; ${e(new Date().toLocaleString())}</p>
    <div class="notes"><b>${e(W5('Work order notes'))}</b><div>${e(job.complaint || '').replace(/\n/g, '<br>')}</div></div>${svcHtml || `<p>${e(W5('No services yet.'))}</p>`}</body></html>`;
}

// ---------------- checks before Invoiced (BigShop: work not complete → complete it first; 0 hours → fix it) ----------------
function w5InvoiceCheck(job){
  const W = typeof wo3W === 'object' ? wo3W : null;
  if(W){
    const zero = W.lines.filter(l => l.item_type === 'labor' && (l.description || '').trim() && !(Number(l.quantity) > 0) && l.customer_decision !== 'declined');
    if(zero.length){ if(typeof relayNotice === 'function') relayNotice(W5('A labor line has 0 hours: "{d}". Put the hours or remove the line, then make the invoice.', { d: zero[0].description }), { kind: 'info' }); return false; }
  }
  return true;
}

// Convert from Invoice (BigShop: back to a work order, reports stop counting it) — added each time the Order status card is drawn
function w5AfterStatus(job){
  const st = document.getElementById('wo3Status'), W = typeof wo3W === 'object' ? wo3W : null;
  if(!st || !W || !W.doc || W.doc.kind !== 'invoice' || st.querySelector('#w5Unconv') || Number(W.doc.amount_paid) > 0 || W.doc.status === 'void') return;
  const od = st.querySelector('#wo3OpenDoc');
  (od || st.lastElementChild).insertAdjacentHTML('afterend', `<button type="button" class="wo3-box1 w5-unconv" id="w5Unconv">⇆ ${esc(W5('Convert from Invoice'))} ›</button>`);
  st.querySelector('#w5Unconv').onclick = async () => {
    const draft = W.doc.status === 'draft';
    let reason = null;
    if(draft){ if(!(await relayConfirm({ title: W5('Convert from Invoice?'), message: W5('The invoice goes back to the work order’s estimate, so reports stop counting it. This draft invoice is removed.'), confirmText: W5('Convert back') }))) return; }
    else {
      reason = typeof relayAsk === 'function' ? await relayAsk({ title: W5('Convert from Invoice?'), message: W5('The invoice is voided (kept in your records, stamped VOID) and the work order goes back to its estimate, so reports stop counting it.'), label: W5('Why?'), placeholder: W5('e.g. Invoiced by mistake'), confirmText: W5('Convert back'), minLength: 3 }) : prompt(W5('Why?'));
      if(!reason) return;
    }
    const { error } = await sb.rpc('wo_unconvert', { p_invoice: Number(W.doc.id), p_reason: reason });
    if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not convert it back'); return; }
    if(typeof recordsToast === 'function') recordsToast(W5('Back to the work order'));
    if(typeof openRepairOrder === 'function') openRepairOrder(job.id);
  };
}
