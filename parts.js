// ============================================================
// RelayFleet — R11: barcode scanning, VIN scan & decode, parts fitment.
// Scanning uses the phone camera (html5-qrcode, loaded only when needed),
// a USB/Bluetooth scanner (types into the box), or typing.
// VIN decode: NHTSA vPIC (free, public). Fitment: part_fitment() in the
// database — the shop's own fitment notes and history; never a guess.
// ============================================================
const SCAN_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js';
let scanCam = null;
function loadScanLib(){
  if(window.Html5Qrcode) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = SCAN_LIB; s.onload = () => window.Html5Qrcode ? res() : rej(new Error('Scanner missing')); s.onerror = () => rej(new Error('Could not load the scanner')); document.head.appendChild(s); });
}
function stopScanCam(){ const c = scanCam; scanCam = null; if(c){ try { c.stop().catch(() => {}); } catch(_){} } }
// Opens the scanner sheet; calls onCode(text) once with the scanned or typed code.
function openScanner(title, onCode, opts){
  const node = document.createElement('div'); node.className = 'scan-box';
  node.innerHTML = `<div id="scanCam" class="scan-cam"></div><p class="meta" id="scanStatus">Starting the camera…</p>
    <div class="scan-manual"><input id="scanManual" ${opts && opts.vin ? 'maxlength="17" autocapitalize="characters" class="mono"' : ''} placeholder="${opts && opts.vin ? 'Or type the 17-character VIN' : 'Or type / use a barcode scanner'}" aria-label="Code"><button type="button" id="scanUse">Use</button></div>`;
  let done = false;
  const finish = (code) => { code = String(code || '').trim(); if(!code || done) return; done = true; stopScanCam(); closeFormSheet(); onCode(code); };
  openFormSheet(title, [node], () => { stopScanCam(); node.remove(); });
  const input = node.querySelector('#scanManual');
  node.querySelector('#scanUse').onclick = () => finish(input.value);
  input.addEventListener('keydown', (e) => { if(e.key === 'Enter'){ e.preventDefault(); finish(input.value); } });   // USB/Bluetooth scanners end with Enter
  const status = node.querySelector('#scanStatus');
  loadScanLib().then(() => {
    if(done) return;
    const F = window.Html5QrcodeSupportedFormats || {};
    const formats = ['CODE_128','CODE_39','EAN_13','EAN_8','UPC_A','UPC_E','QR_CODE','DATA_MATRIX','ITF'].map(k => F[k]).filter(v => v != null);
    scanCam = new window.Html5Qrcode('scanCam', { formatsToSupport: formats.length ? formats : undefined, experimentalFeatures:{ useBarCodeDetectorIfSupported:true }, verbose:false });
    return scanCam.start({ facingMode:'environment' }, { fps:10, qrbox:(w, h) => ({ width:Math.round(w * 0.85), height:Math.round(Math.min(h, w) * 0.4) }) }, (text) => finish(text), () => {})
      .then(() => { status.textContent = opts && opts.vin ? 'Point at the VIN barcode (driver door jamb or dash).' : 'Point the camera at the barcode or label.'; if(typeof scanTorchButton === 'function') scanTorchButton(node.querySelector('.scan-manual')); });
  }).catch(() => { status.textContent = "The camera isn't available here — type the code, or use a barcode scanner."; node.querySelector('#scanCam').classList.add('hidden'); setTimeout(() => input.focus(), 50); });
}

// ---------------- VIN ----------------
const VIN_W = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
const VIN_V = { A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9 };
function cleanVin(v){ return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^I(?=.{17}$)/, ''); }   // some VIN barcodes start with an extra "I"
function vinProblem(v){
  if(v.length !== 17) return 'A VIN has 17 characters (this has ' + v.length + ').';
  if(/[IOQ]/.test(v)) return 'A VIN never contains the letters I, O or Q — check for 1, 0 or 9.';
  if(/^[1-5]/.test(v)){   // North American VINs carry a check digit
    const sum = v.split('').reduce((t, ch, i) => t + (/\d/.test(ch) ? Number(ch) : VIN_V[ch] || 0) * VIN_W[i], 0) % 11;
    if((sum === 10 ? 'X' : String(sum)) !== v[8]) return "This VIN's check digit doesn't add up — one character is probably misread.";
  }
  return null;
}
const titleCase = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
async function decodeVin(v){
  const r = await fetch('https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/' + encodeURIComponent(v) + '?format=json');
  if(!r.ok) throw new Error('The VIN service did not answer (' + r.status + ').');
  const x = ((await r.json()).Results || [])[0] || {};
  const engine = [x.EngineManufacturer, x.EngineModel].filter(Boolean).join(' ').trim() || (x.DisplacementL ? Number(x.DisplacementL).toFixed(1) + ' L' : '');
  const t = String(x.VehicleType || '') + ' ' + String(x.BodyClass || '');
  return { year: x.ModelYear ? Number(x.ModelYear) : null, make: x.Make ? titleCase(x.Make) : '', model: x.Model || '', engine,
           type: /TRAILER/i.test(t) ? 'trailer' : /TRUCK|TRACTOR/i.test(t) ? 'truck' : '' };
}
async function vinFill(raw){
  const msg = document.getElementById('ufVinMsg'); const set = (t, cls) => { if(msg){ msg.textContent = t; msg.className = 'vin-msg ' + (cls || ''); } };
  const v = cleanVin(raw); const vin = document.getElementById('ufVin'); if(vin) vin.value = v;
  const bad = vinProblem(v); if(bad){ set(bad, 'warn'); if(v.length !== 17) return; }
  set('Looking up the VIN…');
  try {
    const d = await decodeVin(v);
    if(!d.make && !d.year){ set("The VIN service doesn't recognise this VIN. Check it, or fill in the details by hand.", 'warn'); return; }
    const put = (id, val) => { const el = document.getElementById(id); if(el && val) el.value = val; };
    put('ufYear', d.year); put('ufMake', d.make); put('ufModel', d.model); put('ufEngine', d.engine);
    const ty = document.getElementById('ufType'); if(ty && d.type && [...ty.options].some(o => o.value === d.type)) ty.value = d.type;
    set('Decoded: ' + [d.year, d.make, d.model].filter(Boolean).join(' ') + (d.engine ? ' · ' + d.engine : '') + '. Check it, then Save.' + (bad ? ' (' + bad + ')' : ''), bad ? 'warn' : 'ok');
  } catch(e){ set("Couldn't reach the VIN service — fill in the details by hand.", 'warn'); }
}
document.addEventListener('click', (e) => {
  if(e.target.closest('#ufVinScan')) openScanner('Scan the VIN', (code) => vinFill(code), { vin:true });
  if(e.target.closest('#ufVinDecode')) vinFill((document.getElementById('ufVin') || {}).value);
  if(e.target.closest('#ifBarcodeScan')) openScanner('Scan the part barcode', (code) => { const el = document.getElementById('ifBarcode'); if(el) el.value = code; });
});

// ---------------- finding a part by its code ----------------
const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function findPartByCode(items, code){
  const c = normCode(code); if(c.length < 3) return null;
  return items.find(i => normCode(i.barcode) === c) || items.find(i => normCode(i.part_number) === c)
    // cross-references are often written with a brand in front ("WEB 66864F"): match the whole entry or any word in it
    || items.find(i => String(i.cross_ref || '').split(/[,;/]+/).some(x => normCode(x) === c || x.trim().split(/\s+/).some(w => normCode(w).length >= 3 && normCode(w) === c))) || null;
}
async function fitmentFor(itemId, unitId){
  if(!unitId) return { verdict:'unknown', reason:'This work order has no unit linked, so fitment can\'t be checked.' };
  const { data, error } = await sb.rpc('part_fitment', { p_item: itemId, p_unit: unitId });
  return error ? { verdict:'unknown', reason:"Fitment couldn't be checked right now." } : data;
}
function fitmentHtml(f){
  if(!f) return '';
  const icon = { fits:'✓', mismatch:'⚠', unknown:'?' }[f.verdict] || '?';
  return `<span class="fit fit-${esc(f.verdict)}"><b>${icon} ${f.verdict === 'fits' ? 'Fits' : f.verdict === 'mismatch' ? "Doesn't match this unit" : 'Fitment unknown'}</b> ${esc(f.reason || '')}</span>`;
}

// ---------------- Inventory: Scan ----------------
// v2.22: the Parts page's "Scan part" opens the same part card as the Scan button (parts.js, openScanPart)
async function inventoryScan(){ openScanPart(); }

// ---------------- VIN lookup elsewhere (R11b): New work order + unit history ----------------
// One shared lookup: clean, check, decode. Never throws.
async function lookupVin(raw){
  const vin = cleanVin(raw); const problem = vinProblem(vin);
  if(vin.length !== 17) return { vin, problem, decoded:null };
  try { const d = await decodeVin(vin); return { vin, problem, decoded: (d.make || d.year) ? d : null, unknown: !(d.make || d.year) }; }
  catch(_){ return { vin, problem, decoded:null, offline:true }; }
}
function vinSummary(d){ return [d.year, d.make, d.model].filter(Boolean).join(' ') + (d.engine ? ' · ' + d.engine : '') + (d.type ? ' · ' + (d.type === 'trailer' ? 'Trailer' : 'Truck') : ''); }
// New work order form
async function njVinFill(raw){
  const msg = document.getElementById('njVinMsg'), inp = document.getElementById('njVin');
  const set = (t, cls) => { if(msg){ msg.textContent = t; msg.className = 'vin-msg ' + (cls || ''); } };
  window.njVinDecoded = null;
  set('Looking up the VIN…');
  const r = await lookupVin(raw); if(inp) inp.value = r.vin;
  if(r.vin.length !== 17){ set(r.problem, 'warn'); return; }
  if(r.decoded){
    window.njVinDecoded = { vin: r.vin, ...r.decoded };
    const ty = document.getElementById('njUnitType'); if(ty && r.decoded.type && [...ty.options].some(o => o.value === r.decoded.type)) ty.value = r.decoded.type;
    set(vinSummary(r.decoded) + ' — saved to the unit when you create the work order.' + (r.problem ? ' (' + r.problem + ')' : ''), r.problem ? 'warn' : 'ok');
  } else set(r.offline ? "Couldn't reach the VIN service — the VIN will still be saved." : (r.problem || "The VIN service doesn't recognise this VIN — it will still be saved."), 'warn');
}
// After "Create": put the VIN and decoded details on the unit — filling blanks only, never overwriting.
async function applyVinToUnit(unitId, raw, decoded){
  try {
    const vin = cleanVin(raw); if(!unitId || vin.length < 11) return;
    const { data: u } = await sb.from('units').select('vin, year, make, model, engine').eq('id', unitId).maybeSingle();
    if(!u) return;
    const d = decoded && decoded.vin === vin ? decoded : null;
    const patch = {};
    if(!u.vin) patch.vin = vin.slice(0, 17);
    if(d){ if(!u.year && d.year) patch.year = d.year; if(!u.make && d.make) patch.make = d.make; if(!u.model && d.model) patch.model = d.model; if(!u.engine && d.engine) patch.engine = d.engine; }
    if(Object.keys(patch).length) await sb.from('units').update(patch).eq('id', unitId);
  } catch(_){ /* a VIN problem must never block the work order */ }
}
// Unit history: decode and save to the unit (an explicit action, so it updates the unit)
async function uhVinLookup(unitId){
  const box = document.getElementById('uhVinBox'); if(!box) return;
  const { data: u } = await sb.from('units').select('id, vin, unit_type').eq('id', unitId).maybeSingle();
  const show = async (raw) => {
    box.classList.remove('hidden'); box.innerHTML = '<p class="meta">Looking up the VIN…</p>';
    const r = await lookupVin(raw);
    if(r.vin.length !== 17){ box.innerHTML = `<p class="vin-msg warn">${esc(r.problem)}</p>`; return; }
    if(!r.decoded){ box.innerHTML = `<p class="vin-msg warn">${esc(r.offline ? "Couldn't reach the VIN service right now." : (r.problem || "The VIN service doesn't recognise this VIN."))}</p>`; return; }
    box.innerHTML = `<div class="uh-vin"><div><span class="meta">VIN <span class="mono">${esc(r.vin)}</span></span><b>${esc(vinSummary(r.decoded))}</b>${r.problem ? `<p class="vin-msg warn">${esc(r.problem)}</p>` : ''}</div>
      <div class="job-actions"><button type="button" id="uhVinSave">Save to unit</button><button type="button" class="ghost-btn" id="uhVinClose">Close</button></div></div>`;
    document.getElementById('uhVinClose').onclick = () => { box.classList.add('hidden'); box.innerHTML = ''; };
    document.getElementById('uhVinSave').onclick = async () => {
      const d = r.decoded; const patch = { vin: r.vin, year: d.year || null, make: d.make || null, model: d.model || null, engine: d.engine || null };
      if(d.type) patch.unit_type = d.type;
      const { error } = await sb.from('units').update(patch).eq('id', unitId);
      if(error){ box.insertAdjacentHTML('beforeend', `<p class="form-error">${esc(error.message)}</p>`); return; }
      recordsToast('Unit updated from its VIN'); if(typeof openUnitHistory === 'function') openUnitHistory(unitId);
    };
  };
  if(u && u.vin) show(u.vin);
  else openScanner('Scan the VIN', (code) => show(code), { vin:true });
}
document.addEventListener('click', (e) => {
  if(e.target.closest('#njVinScan')) openScanner('Scan the VIN', (code) => njVinFill(code), { vin:true });
  if(e.target.closest('#njVinDecode')) njVinFill((document.getElementById('njVin') || {}).value);
  const uh = e.target.closest('#uhVin'); if(uh) uhVinLookup(Number(uh.dataset.unit));
});


// ============================================================
// v2.22 (Douglas, 8 Dec 2026): one Scan button and barcode labels (migration 0093; plan in
// docs/AUDIT-2026-12-08-inventory-scanning-compliance.md, phases B and C). His choices: both label sizes, price off by default,
// mechanics only check stock and add to their own work order, Code 128.
// ============================================================
const SCAN_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const scanCanStock = () => session && session.role === 'shop' && (typeof can !== 'function' || can('inventory'));
// a short beep and a buzz when a code is read (where the phone allows)
function scanFeedback(ok){
  try { if(navigator.vibrate) navigator.vibrate(ok ? 60 : [40, 60, 40]); } catch(_){}
  try { const A = window.AudioContext || window.webkitAudioContext; if(!A) return; const a = scanFeedback.ctx || (scanFeedback.ctx = new A());
    const o = a.createOscillator(), g = a.createGain(); o.frequency.value = ok ? 1250 : 330; g.gain.value = 0.08; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + (ok ? 0.09 : 0.2)); } catch(_){}
}
// the flashlight button, only on cameras that have one (most Android phones; usually not iPhones)
function scanTorchButton(host){
  const cam = scanCam; if(!cam || !host) return;
  let caps = null; try { caps = cam.getRunningTrackCapabilities ? cam.getRunningTrackCapabilities() : null; } catch(_){}
  if(!caps || !caps.torch || host.querySelector('.scan-torch')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost-btn scan-torch'; b.textContent = SCAN_T('Flashlight'); let on = false;
  b.onclick = async () => { try { await cam.applyVideoConstraints({ advanced: [{ torch: !on }] }); on = !on; b.classList.toggle('active', on); } catch(_){ b.remove(); } };
  host.appendChild(b);
}

// ---- the Scan button: scan → the part card ----
function openScanPart(){
  openScanner(SCAN_T('Scan a part'), (code) => showScanCard(code));
}
async function showScanCard(code){
  const { data, error } = await sb.rpc('find_part_by_code', { p_code: code });
  if(error){ scanFeedback(false); relayNotice(SCAN_T('The part could not be looked up') + ': ' + error.message, { kind: 'error' }); return; }
  if(!data){ scanFeedback(false); return scanUnknownCode(code); }
  scanFeedback(true);
  openPartCard(data);
}
function scanLevelsHtml(p){
  const lv = p.levels || [];
  if(!p.track_stock) return `<p class="meta">${esc(SCAN_T('Stock is not counted for this part.'))}</p>`;
  return `<div class="scan-levels">${lv.map(l => `<div><span>${esc(l.name)}${l.bin ? ` <span class="meta">· ${esc(SCAN_T('bin {b}', { b: l.bin }))}</span>` : ''}</span><b class="${Number(l.qty) < 0 ? 'neg' : ''}">${Number(l.qty)}</b></div>`).join('')}
    <div class="scan-total"><span>${esc(SCAN_T('On hand'))}</span><b>${Number(p.on_hand)}</b></div></div>`;
}
// the shop's first place (the oldest), the usual home of the stock
function scanFirstShop(locs){ const s = locs.filter(l => l.kind === 'shop').sort((a, b) => a.id - b.id); return (s[0] || locs[0] || {}).id; }
async function scanLocations(){
  const { data } = await sb.from('stock_locations').select('id, name, kind, mechanic_id, active').eq('active', true).order('name');
  return (data || []).filter(l => session.role !== 'mechanic' || l.kind === 'shop' || l.mechanic_id === session.id);
}
async function openPartCard(p){
  const node = document.createElement('div'); node.className = 'scan-card';
  const shop = scanCanStock(), mech = session.role === 'mechanic';
  node.innerHTML = `<div class="scan-head"><div><b class="scan-name">${esc(p.name)}</b><div class="meta">${esc([p.part_number, p.brand].filter(Boolean).join(' · '))}</div>
      <div class="meta mono">${esc(p.barcode || '')}</div></div>${p.unit_price != null && !mech ? `<b class="scan-price">${esc(typeof money2 === 'function' ? money2(p.unit_price) : '$' + Number(p.unit_price).toFixed(2))}</b>` : ''}</div>
    ${scanLevelsHtml(p)}
    <div class="scan-actions">${shop ? [['receive', 'Receive'], ['use', 'Use on a work order'], ['move', 'Move'], ['count', 'Count'], ['label', 'Print label'], ['open', 'Open part']]
        .map(([k, l]) => `<button type="button" class="${k === 'receive' || k === 'use' ? '' : 'ghost-btn'}" data-scanact="${k}">${esc(SCAN_T(l))}</button>`).join('')
      : mech ? `<button type="button" data-scanact="use">${esc(SCAN_T('Add to my work order'))}</button>` : ''}
      <button type="button" class="ghost-btn" data-scanact="again">${esc(SCAN_T('Scan another'))}</button></div>
    <div class="scan-form" id="scanForm"></div>`;
  openFormSheet(SCAN_T('Part'), [node], () => node.remove());
  const form = node.querySelector('#scanForm');
  const locs = shop || mech ? await scanLocations() : [];
  const opts = (sel) => locs.map(l => `<option value="${l.id}"${l.id === sel ? ' selected' : ''}>${esc(l.name)}</option>`).join('');
  const firstShop = scanFirstShop(locs);
  const done = async (msg) => { recordsToast(msg); const { data } = await sb.rpc('find_part_by_code', { p_code: p.barcode || p.part_number || code0 }); if(data){ Object.assign(p, data); const lv = node.querySelector('.scan-levels'); if(lv) lv.outerHTML = scanLevelsHtml(p); } form.innerHTML = ''; if(typeof refreshInventoryV2 === 'function') refreshInventoryV2(); };
  const code0 = p.barcode || p.part_number || '';
  const err = () => form.querySelector('.form-error');
  node.querySelectorAll('[data-scanact]').forEach(b => b.onclick = async () => {
    const a = b.dataset.scanact;
    if(a === 'again'){ closeFormSheet(); return openScanPart(); }
    if(a === 'open'){ closeFormSheet(); if(typeof goToPanel === 'function') goToPanel('shop-inventory'); setTimeout(() => { if(typeof openItemForm === 'function') openItemForm(p.id); }, 120); return; }
    if(a === 'label'){ closeFormSheet(); return openLabels([p.id]); }
    if(a === 'receive') form.innerHTML = `<div class="scan-row"><label>${esc(SCAN_T('How many'))}<input type="number" id="sfQty" min="0.01" step="1" value="1" inputmode="decimal"></label>
        <label>${esc(SCAN_T('Cost each'))}<input type="number" id="sfCost" min="0" step="0.01" inputmode="decimal" value="${p.cost != null ? Number(p.cost) : ''}"></label>
        <label>${esc(SCAN_T('Into'))}<select id="sfLoc">${opts(firstShop)}</select></label></div><p class="form-error"></p><button type="button" id="sfGo">${esc(SCAN_T('Receive'))}</button>`;
    if(a === 'move') form.innerHTML = `<div class="scan-row"><label>${esc(SCAN_T('How many'))}<input type="number" id="sfQty" min="0.01" step="1" value="1" inputmode="decimal"></label>
        <label>${esc(SCAN_T('From'))}<select id="sfFrom">${opts((p.levels.find(l => Number(l.qty) > 0) || {}).location_id)}</select></label>
        <label>${esc(SCAN_T('To'))}<select id="sfTo">${opts()}</select></label></div><p class="form-error"></p><button type="button" id="sfGo">${esc(SCAN_T('Move'))}</button>`;
    if(a === 'count') form.innerHTML = `<div class="scan-row"><label>${esc(SCAN_T('In'))}<select id="sfLoc">${opts(firstShop)}</select></label>
        <label>${esc(SCAN_T('On the shelf'))}<input type="number" id="sfQty" min="0" step="1" inputmode="decimal"></label></div><p class="form-error"></p><button type="button" id="sfGo">${esc(SCAN_T('Save count'))}</button>`;
    if(a === 'use'){
      let q = sb.from('jobs').select('id, ro_number, customer, vehicle, status, mechanic_id').not('status', 'in', '(complete,invoiced,paid,cancelled)').order('created_at', { ascending: false }).limit(200);
      if(mech) q = q.eq('mechanic_id', session.id);
      const { data: jobs } = await q;
      const js = (jobs || []).filter(j => !['complete', 'invoiced', 'paid', 'cancelled'].includes(j.status) && (!mech || j.mechanic_id === session.id));
      form.innerHTML = js.length ? `<div class="scan-row"><label class="scan-wide">${esc(SCAN_T(mech ? 'My work order' : 'Work order'))}<select id="sfJob">${js.map(j => `<option value="${j.id}">${esc((j.ro_number || '#' + j.id) + ' · ' + (j.customer || '') + (j.vehicle && j.vehicle !== '—' ? ' · ' + j.vehicle : ''))}</option>`).join('')}</select></label>
          <label>${esc(SCAN_T('How many'))}<input type="number" id="sfQty" min="0.01" step="1" value="1" inputmode="decimal"></label>
          ${p.track_stock ? `<label>${esc(SCAN_T('From'))}<select id="sfLoc">${opts((p.levels.find(l => Number(l.qty) > 0) || {}).location_id || firstShop)}</select></label>` : ''}</div>
          <p class="form-error"></p><button type="button" id="sfGo">${esc(SCAN_T(mech ? 'Add to my work order' : 'Use on this work order'))}</button>`
        : `<p class="meta">${esc(SCAN_T(mech ? 'You have no open work orders.' : 'No open work orders.'))}</p>`;
    }
    const go = form.querySelector('#sfGo'); if(!go) return;
    const v = id => (form.querySelector(id) || {}).value;
    go.onclick = async () => {
      go.disabled = true; let r;
      if(a === 'receive') r = await sb.rpc('receive_stock', { p_item: p.id, p_location: Number(v('#sfLoc')), p_qty: Number(v('#sfQty')), p_unit_cost: v('#sfCost') === '' ? null : Number(v('#sfCost')), p_note: null });
      if(a === 'move') r = await sb.rpc('transfer_stock', { p_item: p.id, p_from: Number(v('#sfFrom')), p_to: Number(v('#sfTo')), p_qty: Number(v('#sfQty')), p_note: SCAN_T('Moved (scan)') });
      if(a === 'count'){ if(v('#sfQty') === ''){ go.disabled = false; err().textContent = SCAN_T('Enter how many are on the shelf.'); return; }
        r = await sb.rpc('apply_count_session', { p_location: Number(v('#sfLoc')), p_counts: [{ item_id: p.id, counted: Number(v('#sfQty')) }], p_note: SCAN_T('Stock count (scan)') }); }
      if(a === 'use') r = await sb.rpc('use_part', { p_job: Number(v('#sfJob')), p_item: p.id, p_location: v('#sfLoc') ? Number(v('#sfLoc')) : null, p_qty: Number(v('#sfQty')) });
      go.disabled = false;
      if(r.error){ err().textContent = r.error.message; return; }
      done(({ receive: SCAN_T('Received'), move: SCAN_T('Moved'), count: SCAN_T('Count saved'), use: SCAN_T('Added to the work order') })[a]);
    };
  });
}
// a code Relay doesn't know: link it to a part, or a new part with the code filled in
async function scanUnknownCode(code){
  if(!scanCanStock()){ relayNotice(SCAN_T('No part has the code {c}.', { c: code }), { kind: 'info' }); return; }
  const { data } = await sb.from('inventory_items').select('id, name, part_number').eq('org_id', session.orgId).eq('active', true).order('name').limit(10000);
  const items = data || [];
  const node = document.createElement('div'); node.className = 'scan-box';
  node.innerHTML = `<p>${SCAN_T('No part has the code {c} yet. Link it to one of your parts: from then on, scanning it finds that part.', { c: `<b class="mono">${esc(code)}</b>` })}</p>
    <div class="scan-manual"><input list="scanLinkList2" id="scanLink" placeholder="${esc(SCAN_T('Part name or number'))}" aria-label="${esc(SCAN_T('Part'))}"><datalist id="scanLinkList2">${items.map(i => `<option value="${esc((i.part_number ? i.part_number + ' — ' : '') + i.name)}">`).join('')}</datalist>
    <button type="button" id="scanLinkGo">${esc(SCAN_T('Link'))}</button></div>
    <p class="form-error" id="scanLinkErr"></p><button type="button" class="ghost-btn" id="scanNew">${esc(SCAN_T('New part with this code'))}</button>`;
  openFormSheet(SCAN_T('New barcode'), [node], () => node.remove());
  node.querySelector('#scanLinkGo').onclick = async () => {
    const val = node.querySelector('#scanLink').value; const pick = items.find(i => (i.part_number ? i.part_number + ' — ' : '') + i.name === val);
    if(!pick){ node.querySelector('#scanLinkErr').textContent = SCAN_T('Pick a part from the list.'); return; }
    const { error } = await sb.from('inventory_items').update({ barcode: code }).eq('id', pick.id);
    if(error){ node.querySelector('#scanLinkErr').textContent = error.message; return; }
    closeFormSheet(); recordsToast(SCAN_T('Linked to {n}', { n: pick.name })); showScanCard(code);
  };
  node.querySelector('#scanNew').onclick = () => { closeFormSheet(); if(typeof goToPanel === 'function') goToPanel('shop-inventory');
    setTimeout(() => { if(typeof openItemForm === 'function'){ openItemForm(null, 'part'); setTimeout(() => { const b = document.getElementById('ifBarcode'); if(b) b.value = code; }, 40); } }, 120); };
}

// ---- Scan many: keep scanning; each scan adds 1; then Receive all or Count all ----
let scanMany = null;
async function openScanMany(mode){
  if(!scanCanStock()) return;
  const locs = await scanLocations(), first = scanFirstShop(locs);
  scanMany = { mode: mode || 'receive', lines: [], last: '', lastAt: 0 };
  const node = document.createElement('div'); node.className = 'scan-many';
  node.innerHTML = `<div class="scan-row"><label>${esc(SCAN_T('What'))}<select id="smMode"><option value="receive">${esc(SCAN_T('Receive (a delivery)'))}</option><option value="count">${esc(SCAN_T('Count (a shelf)'))}</option></select></label>
      <label>${esc(SCAN_T('Where'))}<select id="smLoc">${locs.map(l => `<option value="${l.id}"${l.id === first ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></div>
    <div id="smCam" class="scan-cam scan-cam-small"></div><div class="scan-tools" id="smTools"></div><p class="meta" id="smStatus">${esc(SCAN_T('Starting the camera…'))}</p>
    <div class="scan-manual"><input id="smManual" placeholder="${esc(SCAN_T('Or type / use a barcode scanner'))}" aria-label="${esc(SCAN_T('Code'))}" autocomplete="off"><button type="button" id="smAdd">${esc(SCAN_T('Add'))}</button></div>
    <div id="smList" class="sm-list"></div><p class="form-error" id="smErr"></p>
    <div class="job-actions"><button type="button" id="smGo" disabled></button></div>`;
  openFormSheet(SCAN_T('Scan many'), [node], () => { stopScanCam(); node.remove(); scanMany = null; });
  const mode$ = node.querySelector('#smMode'); mode$.value = scanMany.mode;
  const status = node.querySelector('#smStatus'), input = node.querySelector('#smManual');
  const draw = () => {
    const L = scanMany.lines, go = node.querySelector('#smGo');
    node.querySelector('#smList').innerHTML = L.length ? `<table class="an-table sm-table"><tbody>${L.map((l, i) => `<tr><td><b>${esc(l.name)}</b><div class="meta">${esc(l.part_number || l.barcode || '')}</div></td>
        <td><input type="number" class="sm-qty" data-i="${i}" min="0" step="1" value="${l.qty}" aria-label="${esc(SCAN_T('How many'))}"></td><td><button type="button" class="el-del" data-rm="${i}" aria-label="${esc(SCAN_T('Remove'))}">×</button></td></tr>`).join('')}</tbody></table>`
      : `<p class="meta">${esc(SCAN_T('Nothing scanned yet.'))}</p>`;
    node.querySelectorAll('.sm-qty').forEach(x => x.oninput = () => { scanMany.lines[Number(x.dataset.i)].qty = Math.max(0, Number(x.value) || 0); });
    node.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { scanMany.lines.splice(Number(x.dataset.rm), 1); draw(); });
    const units = L.reduce((s, l) => s + Number(l.qty || 0), 0);
    go.disabled = !L.length;
    go.textContent = scanMany.mode === 'receive' ? SCAN_T('Receive all ({n})', { n: units }) : SCAN_T('Save count ({n} parts)', { n: L.length });
  };
  const add = async (code, fromCam) => {
    code = String(code || '').trim(); if(!code || !scanMany) return;
    const now = Date.now(); if(fromCam && code === scanMany.last && now - scanMany.lastAt < 1500) return;   // the camera reads the same label many times a second
    scanMany.last = code; scanMany.lastAt = now;
    const { data } = await sb.rpc('find_part_by_code', { p_code: code });
    if(!data){ scanFeedback(false); status.textContent = SCAN_T('No part has the code {c}.', { c: code }); return; }
    scanFeedback(true);
    const hit = scanMany.lines.find(l => l.item_id === data.id);
    if(hit) hit.qty = Number(hit.qty) + 1; else scanMany.lines.push({ item_id: data.id, name: data.name, part_number: data.part_number, barcode: data.barcode, qty: 1 });
    status.textContent = SCAN_T('Added: {n}', { n: data.name }); draw();
  };
  mode$.onchange = () => { scanMany.mode = mode$.value; draw(); };
  input.addEventListener('keydown', (e) => { if(e.key === 'Enter'){ e.preventDefault(); add(input.value); input.value = ''; } });   // USB/Bluetooth scanners end with Enter
  node.querySelector('#smAdd').onclick = () => { add(input.value); input.value = ''; input.focus(); };
  node.querySelector('#smGo').onclick = async () => {
    const go = node.querySelector('#smGo'), loc = Number(node.querySelector('#smLoc').value), lines = scanMany.lines.filter(l => scanMany.mode === 'count' || Number(l.qty) > 0);
    go.disabled = true;
    const r = scanMany.mode === 'receive'
      ? await sb.rpc('receive_many', { p_location: loc, p_lines: lines.map(l => ({ item_id: l.item_id, qty: Number(l.qty) })), p_note: SCAN_T('Received (scan)') })
      : await sb.rpc('apply_count_session', { p_location: loc, p_counts: lines.map(l => ({ item_id: l.item_id, counted: Number(l.qty) })), p_note: SCAN_T('Stock count (scan)') });
    go.disabled = false;
    if(r.error){ node.querySelector('#smErr').textContent = r.error.message; return; }
    recordsToast(scanMany.mode === 'receive' ? SCAN_T('Received {n} parts', { n: lines.length }) : SCAN_T('Count saved'));
    closeFormSheet(); if(typeof refreshInventoryV2 === 'function') refreshInventoryV2();
  };
  draw();
  loadScanLib().then(() => {
    if(!scanMany) return;
    const F = window.Html5QrcodeSupportedFormats || {};
    const formats = ['CODE_128', 'CODE_39', 'EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'QR_CODE', 'ITF'].map(k => F[k]).filter(v => v != null);
    scanCam = new window.Html5Qrcode('smCam', { formatsToSupport: formats.length ? formats : undefined, experimentalFeatures: { useBarCodeDetectorIfSupported: true }, verbose: false });
    return scanCam.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, h) => ({ width: Math.round(w * 0.85), height: Math.round(Math.min(h, w) * 0.4) }) }, (t) => add(t, true), () => {})
      .then(() => { status.textContent = SCAN_T('Scan each part. Each scan adds 1.'); scanTorchButton(node.querySelector('#smTools')); });
  }).catch(() => { status.textContent = SCAN_T("The camera isn't available here: type the code, or use a barcode scanner."); const c = node.querySelector('#smCam'); if(c) c.classList.add('hidden'); setTimeout(() => input.focus(), 50); });
}

// ---- labels ----
const LABEL_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.6/JsBarcode.all.min.js';
const LABEL_SIZES = { sheet: { name: '30 per sheet (Avery 5160, letter)' }, single: { name: 'Label printer, one at a time (2.25 × 1.25 in)' } };
async function openLabels(preIds){
  if(!scanCanStock()) return;
  const [itemsRes, levelsRes] = await Promise.all([
    sb.from('inventory_items').select('id, name, part_number, barcode, unit_price, min_qty, item_kind, track_stock').eq('org_id', session.orgId).eq('active', true).order('name').limit(5000),
    sb.from('stock_levels').select('item_id, location_id, qty, bin')]);
  const items = (itemsRes.data || []).filter(i => (i.item_kind || 'part') === 'part');
  const lv = levelsRes.data || [], onHand = id => lv.filter(l => l.item_id === id).reduce((s, l) => s + Number(l.qty || 0), 0);
  const bin = id => (lv.find(l => l.item_id === id && l.bin) || {}).bin || '';
  const st = { picked: new Set(preIds || []), copies: {}, size: 'sheet', price: false };
  const node = document.createElement('div'); node.className = 'labels-box';
  openFormSheet(SCAN_T('Print labels'), [node], () => node.remove());
  const draw = () => {
    const noCode = items.filter(i => !i.barcode).length, pickedNoCode = items.filter(i => st.picked.has(i.id) && !i.barcode).length;
    node.innerHTML = `<div class="labels-quick">
        <button type="button" class="ghost-btn" data-lq="all">${esc(SCAN_T('Tick all'))}</button><button type="button" class="ghost-btn" data-lq="low">${esc(SCAN_T('Low stock'))}</button>
        <button type="button" class="ghost-btn" data-lq="nocode">${esc(SCAN_T('No label yet'))}</button><button type="button" class="ghost-btn" data-lq="onhand">${esc(SCAN_T('One per part on the shelf'))}</button>
        <button type="button" class="ghost-btn" data-lq="none">${esc(SCAN_T('Clear'))}</button></div>
      ${noCode ? `<div class="inv-warn">${esc(SCAN_T('{n} parts have no barcode.', { n: noCode }))} <button type="button" class="link" id="lbAssign">${esc(SCAN_T('Give them Relay codes'))}</button></div>` : ''}
      <div class="labels-list">${items.map(i => `<label class="labels-row"><input type="checkbox" data-lp="${i.id}"${st.picked.has(i.id) ? ' checked' : ''}>
          <span><b>${esc(i.name)}</b> <span class="meta">${esc([i.part_number, i.barcode || SCAN_T('no barcode')].filter(Boolean).join(' · '))}</span></span>
          <input type="number" class="labels-copies" data-lc="${i.id}" min="1" max="200" step="1" value="${st.copies[i.id] || 1}" aria-label="${esc(SCAN_T('Copies'))}"></label>`).join('') || `<p class="meta">${esc(SCAN_T('No parts yet.'))}</p>`}</div>
      <div class="scan-row"><label class="scan-wide">${esc(SCAN_T('Size'))}<select id="lbSize">${Object.entries(LABEL_SIZES).map(([k, v]) => `<option value="${k}"${st.size === k ? ' selected' : ''}>${esc(SCAN_T(v.name))}</option>`).join('')}</select></label>
        <label class="labels-price"><input type="checkbox" id="lbPrice"${st.price ? ' checked' : ''}> ${esc(SCAN_T('Show the price'))}</label></div>
      ${pickedNoCode ? `<p class="meta">${esc(SCAN_T('{n} ticked parts have no barcode yet: their labels show only the name.', { n: pickedNoCode }))}</p>` : ''}
      <p class="form-error" id="lbErr"></p>
      <div class="job-actions"><button type="button" id="lbPrint"${st.picked.size ? '' : ' disabled'}>${esc(SCAN_T('Print {n} labels', { n: [...st.picked].reduce((s, id) => s + (Number(st.copies[id]) || 1), 0) }))}</button></div>`;
    node.querySelectorAll('[data-lp]').forEach(x => x.onchange = () => { const id = Number(x.dataset.lp); if(x.checked) st.picked.add(id); else st.picked.delete(id); draw(); });
    node.querySelectorAll('[data-lc]').forEach(x => x.onchange = () => { st.copies[Number(x.dataset.lc)] = Math.min(200, Math.max(1, Math.round(Number(x.value) || 1))); draw(); });
    node.querySelectorAll('[data-lq]').forEach(x => x.onclick = () => {
      const q = x.dataset.lq;
      if(q === 'all') items.forEach(i => st.picked.add(i.id));
      if(q === 'none'){ st.picked.clear(); st.copies = {}; }
      if(q === 'low') items.filter(i => Number(i.min_qty) > 0 && onHand(i.id) <= Number(i.min_qty)).forEach(i => st.picked.add(i.id));
      if(q === 'nocode') items.filter(i => !i.barcode).forEach(i => st.picked.add(i.id));
      if(q === 'onhand') [...st.picked].forEach(id => { st.copies[id] = Math.min(200, Math.max(1, Math.round(onHand(id)))); });
      draw();
    });
    node.querySelector('#lbSize').onchange = (e) => { st.size = e.target.value; };
    node.querySelector('#lbPrice').onchange = (e) => { st.price = e.target.checked; };
    const as = node.querySelector('#lbAssign');
    if(as) as.onclick = async () => {
      const list = items.filter(i => !i.barcode);
      if(!(await relayConfirm({ title: SCAN_T('Give Relay codes'), message: SCAN_T('{n} parts with no barcode get a Relay code (RF00001, RF00002, ...). Codes are never reused.', { n: list.length }), confirmText: SCAN_T('Give codes') }))) return;
      const { data, error } = await sb.rpc('assign_relay_barcodes', { p_items: null });
      if(error){ node.querySelector('#lbErr').textContent = error.message; return; }
      (data || []).forEach(g => { const it = items.find(i => i.id === g.id); if(it) it.barcode = g.barcode; });
      recordsToast(SCAN_T('{n} parts got a Relay code', { n: (data || []).length })); draw();
    };
    node.querySelector('#lbPrint').onclick = () => {
      const labels = [];
      items.filter(i => st.picked.has(i.id)).forEach(i => { for(let k = 0; k < (Number(st.copies[i.id]) || 1); k++) labels.push({ ...i, bin: bin(i.id) }); });
      if(!printLabels(labels, { size: st.size, price: st.price })) node.querySelector('#lbErr').textContent = SCAN_T('Allow pop-ups for relayfleet.us to print labels.');
    };
  };
  draw();
}
// the printable page: Code 128 barcodes drawn by JsBarcode, then the browser's print window (Save as PDF works there too)
function labelPageHtml(labels, o){
  const shop = (document.getElementById('whoOrg') || {}).textContent || (session && session.orgName) || '';
  const money = n => '$' + Number(n || 0).toFixed(2);
  const css = o.size === 'single'
    ? '@page{size:2.25in 1.25in;margin:0}.lbl{width:2.25in;height:1.25in;page-break-after:always;padding:.06in .1in}'
    : '@page{size:letter;margin:0}.sheet{padding:.5in .1875in 0;display:grid;grid-template-columns:repeat(3,2.625in);grid-auto-rows:1in;column-gap:.125in}.lbl{width:2.625in;height:1in;padding:.05in .12in}.sheet:not(:last-child){page-break-after:always}';
  const one = (l) => `<div class="lbl"><div class="lt"><b>${esc(l.name)}</b>${o.price && l.unit_price != null ? `<span class="pr">${money(l.unit_price)}</span>` : ''}</div>
      <div class="ln">${esc([l.part_number, l.bin ? SCAN_T('Bin {b}', { b: l.bin }) : ''].filter(Boolean).join(' · '))}</div>
      ${l.barcode ? `<svg class="bc" data-code="${esc(l.barcode)}"></svg>` : `<div class="nb">${esc(SCAN_T('No barcode'))}</div>`}<div class="sh">${esc(shop)}</div></div>`;
  const body = o.size === 'single' ? labels.map(one).join('')
    : Array.from({ length: Math.ceil(labels.length / 30) }, (_, p) => `<div class="sheet">${labels.slice(p * 30, p * 30 + 30).map(one).join('')}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(SCAN_T('Labels'))}</title><style>*{box-sizing:border-box;margin:0}body{font-family:Arial,Helvetica,sans-serif;color:#000}
    ${css}.lbl{overflow:hidden;display:flex;flex-direction:column;justify-content:space-between}.lt{display:flex;justify-content:space-between;gap:4px;font-size:9pt;line-height:1.1}
    .lt b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.pr{font-weight:700;white-space:nowrap}.ln{font-size:7pt;color:#333}.bc{width:100%;height:.42in}.nb{font-size:7pt;color:#777}.sh{font-size:5.5pt;color:#666;text-align:right}
    @media screen{body{background:#eee}.sheet,.lbl{background:#fff}.sheet{margin:10px auto;width:8.5in;min-height:11in}}</style>
    <script src="${LABEL_LIB}"><\/script></head><body>${body}
    <script>window.onload=function(){try{document.querySelectorAll('svg.bc').forEach(function(s){JsBarcode(s,s.getAttribute('data-code'),{format:'CODE128',displayValue:true,fontSize:11,height:34,margin:0,textMargin:1});});}catch(e){}setTimeout(function(){window.print();},250);};<\/script></body></html>`;
}
function printLabels(labels, o){
  if(!labels.length) return true;
  const w = window.open('', '_blank'); if(!w) return false;
  w.document.open(); w.document.write(labelPageHtml(labels, o)); w.document.close();
  return true;
}

// the Scan button for mechanics, on their own screen
function initMechanicScan(){
  if(!session || session.role !== 'mechanic' || document.getElementById('mechScanBtn')) return;
  const row = document.querySelector('#mechanicView .go-live-row'); if(!row) return;
  row.insertAdjacentHTML('beforeend', `<button type="button" class="ghost-btn" id="mechScanBtn">${esc(SCAN_T('Scan a part'))}</button>`);
  document.getElementById('mechScanBtn').onclick = () => openScanPart();
}
