// ============================================================
// RelayFleet v2.26 — one invoice for many trailers (migration 0095). Plan: docs/MULTI-TRAILER-INVOICE-PLAN.md.
// v2.27 (Douglas, 10 Dec 2026, phone screenshots: "disgustingly bad, too complicated and me myself do not understand it"):
// redone as a plain list. Each trailer is ONE row (unit, spot, its work, amount). "+ Add trailer" opens one small box:
// unit (or scan the VIN), spot, and the work picked from the price list. Tapping a row opens the same box to change it.
// VIN, year, make and model are filled in quietly and go on the PDF; they are not boxes to fill. Facility, Summary only and
// the spreadsheet are folded under "More options". "Done" saves the invoice straight away.
// ============================================================
const MT = { doc: null, q: '' };
const mtKey = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mtVin = v => (typeof cleanVin === 'function' ? cleanVin(v) : String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
const mtIsVin = v => /^[A-HJ-NPR-Z0-9]{17}$/.test(mtVin(v)) && /[A-Z]/.test(mtVin(v)) && /\d/.test(mtVin(v));
const mtSum = (cur, key) => cur.lines.filter(l => l._uk === key && l.customer_decision !== 'declined').reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
const mtLinesOf = (cur, key) => cur.lines.map((l, i) => ({ l, i })).filter(x => x.l._uk === key);
const mtName = u => [u.year, u.make, u.model].filter(Boolean).join(' ');
const mtTitle = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());

// ---------- load (est.js openEstimateEditor) ----------
async function mtLoad(cur){
  const [u, j] = await Promise.all([
    sb.from('invoice_units').select('*').eq('invoice_id', cur.doc.id).order('position').order('id'),
    cur.doc.job_id ? sb.from('jobs').select('customer_id').eq('id', cur.doc.job_id).maybeSingle() : Promise.resolve({ data: null })]);
  cur.units = (u.data || []).map(r => ({ ...r, key: 'u' + r.id }));
  cur.customerId = j && j.data ? j.data.customer_id : null;
  cur.lines.forEach(l => { if(l.invoice_unit_id) l._uk = 'u' + l.invoice_unit_id; });
  if(MT.doc !== cur.doc.id){ MT.doc = cur.doc.id; MT.q = ''; }
}

// ---------- the list (est.js renderEstimateEditor, section 2) ----------
function mtSwitchBtnHtml(){
  return `<button type="button" class="ghost-btn mt-switch" id="mtSwitch">${esc(relayFmt('Many trailers'))}</button>`;
}
function mtWorkHtml(editable){
  const cur = estCurrent, d = cur.doc, units = cur.units;
  // a line without a trailer (e.g. added before the switch) goes to the first trailer; fees stay with the whole invoice
  cur.lines.forEach(l => { if(!l._uk && l.card_fee_pct == null && units.length) l._uk = units[0].key; });
  const q = MT.q.trim().toLowerCase();
  const shown = units.filter(u => !q || [u.unit_number, u.spot, u.vin].some(v => String(v || '').toLowerCase().includes(q)));
  const rows = shown.map(u => {
    const ls = mtLinesOf(cur, u.key).map(x => x.l), sum = mtSum(cur, u.key);
    const work = ls.length ? String(ls[0].description || '') + (ls.length > 1 ? ' ' + relayFmt('+{n} more', { n: ls.length - 1 }) : '') : relayFmt(editable ? 'Tap to add work' : 'No work');
    return `<button type="button" class="mt-row${ls.length ? '' : ' is-empty'}" data-mtopen="${esc(u.key)}">
      <b class="mt-num">${esc(u.unit_number)}</b>${u.spot ? `<span class="mt-spot">${esc(u.spot)}</span>` : ''}
      <span class="mt-work">${esc(work)}</span><b class="mt-amt">${money2(sum)}</b></button>`;
  }).join('');
  const loose = cur.lines.filter(l => !l._uk);
  return `<div class="mt-wrap">
    ${units.length > 8 ? `<input type="search" id="mtFind" class="mt-find" value="${esc(MT.q)}" placeholder="${esc(relayFmt('Find a trailer: unit or spot'))}" aria-label="${esc(relayFmt('Find a trailer: unit or spot'))}">` : ''}
    <div class="mt-list">${rows || (units.length ? `<p class="meta">${esc(relayFmt('No trailer matches.'))}</p>` : `<p class="meta mt-none">${esc(relayFmt('No trailers yet.'))}</p>`)}</div>
    ${loose.length ? `<div class="mt-loose">${loose.map(l => `<div class="mt-row ro"><span class="mt-work">${esc(l.description)}</span><b class="mt-amt">${money2((Number(l.quantity) || 0) * (Number(l.unit_price) || 0))}</b></div>`).join('')}</div>` : ''}
    ${editable ? `<button type="button" class="btn-primary mt-addbtn" id="mtAddBtn">+ ${esc(relayFmt('Add trailer'))}</button>` : ''}
    <div class="mt-links">${editable ? `<button type="button" class="text-btn" id="mtPaste">${esc(relayFmt('Paste a list'))}</button>
      ${units.length > 1 ? `<button type="button" class="text-btn" id="mtMany">${esc(relayFmt('Same work on many trailers'))}</button>` : ''}` : ''}
      ${units.length ? `<button type="button" class="text-btn" id="mtCsvDl">${esc(relayFmt('Download spreadsheet'))}</button>` : ''}</div>
    ${editable ? `<details class="mt-more"><summary>${esc(relayFmt('More options'))}</summary>
      <label class="mt-fl"><span>${esc(relayFmt('Facility (optional)'))}</span><input id="mtFacility" maxlength="120" value="${esc(d.facility || '')}" placeholder="${esc(relayFmt('e.g. ORL2 · Orlando yard'))}"></label>
      <label class="mt-check"><input type="checkbox" id="mtSummary" ${d.trailer_pdf === 'summary' ? 'checked' : ''}> ${esc(relayFmt('PDF: list of trailers only (no lines)'))}</label>
      <label class="mt-check"><input type="checkbox" id="mtCsv" ${d.attach_csv ? 'checked' : ''}> ${esc(relayFmt('Email a spreadsheet of every line with it'))}</label>
    </details>` : (d.facility ? `<p class="meta">${esc(relayFmt('Facility'))}: ${esc(d.facility)}</p>` : '')}
  </div>`;
}

// ---------- read what was typed in the list (est.js collectEditor) ----------
function mtCollect(){
  const cur = estCurrent; if(!cur || !cur.units) return;
  const v = id => document.getElementById(id);
  if(v('mtFacility')) cur.doc.facility = v('mtFacility').value.trim() || null;
  if(v('mtSummary')) cur.doc.trailer_pdf = v('mtSummary').checked ? 'summary' : 'full';
  if(v('mtCsv')) cur.doc.attach_csv = v('mtCsv').checked;
}

// ---------- save (est.js saveEstimate): the trailers, then the lines get their ids ----------
async function mtSaveUnits(cur){
  const blank = cur.units.find(u => !String(u.unit_number || '').trim());
  if(blank) return { error: { message: relayFmt('Every trailer needs a unit number.') } };
  const seen = {};
  for(const u of cur.units){ const k = String(u.unit_number).trim().toLowerCase(); if(seen[k]) return { error: { message: relayFmt('Unit {u} is on this invoice twice.', { u: u.unit_number }) } }; seen[k] = 1; }
  const { data, error } = await sb.rpc('save_invoice_units', { p_invoice: cur.doc.id, p_units: cur.units.map(u => ({
    id: u.id || null, key: u.key, unit_number: u.unit_number, vin: u.vin || null, year: u.year || null, make: u.make || null, model: u.model || null,
    spot: u.spot || null, work_date: u.work_date || null, mechanic: u.mechanic || null })) });
  if(error) return { error };
  const ids = {}; (data || []).forEach(r => { if(r && r.key) ids[r.key] = r.id; });
  return { ids };
}

// ---------- trailers ----------
async function mtFindUnit(cur, number, vin){
  // the customer's own unit with this number or VIN (never another customer's)
  if(!cur.customerId) return null;
  let qy = sb.from('units').select('id, unit_number, vin, year, make, model, customer_id').eq('customer_id', cur.customerId).limit(5);
  qy = vin ? qy.eq('vin', vin) : qy.ilike('unit_number', String(number).trim().replace(/[\\%_]/g, '\\$&'));
  const { data } = await qy;
  const want = String(number || '').trim().toLowerCase();
  return (data || []).find(u => u.customer_id === cur.customerId && (vin ? u.vin === vin : String(u.unit_number || '').trim().toLowerCase() === want)) || null;
}
async function mtDecode(u){
  if(!u || !u.vin || u.vin.length !== 17 || typeof vinDecodeFull !== 'function') return false;
  try {
    const x = await vinDecodeFull(u.vin);
    if(!x || !(x.Make || x.ModelYear)) return false;
    if(!u.year && /^\d{4}$/.test(String(x.ModelYear || ''))) u.year = Number(x.ModelYear);
    const make = mtTitle(x.Make), model = String(x.Model || '').trim();
    if(!u.make && make) u.make = make.slice(0, 60);
    // trailers often come back with the maker's name as the model too: printed once
    if(!u.model && model && !make.toLowerCase().includes(model.toLowerCase()) && !model.toLowerCase().includes(make.toLowerCase())) u.model = model.slice(0, 60);
    return true;
  } catch(_){ return false; }
}
async function mtAddTrailer(raw, opts){   // used by "Paste a list" (adds quietly)
  opts = opts || {};
  const cur = estCurrent; if(!cur || !cur.units) return null;
  const typed = String(raw || '').trim(); if(!typed) return null;
  const isVin = mtIsVin(typed), vin = isVin ? mtVin(typed) : (opts.vin ? mtVin(opts.vin) : null);
  let number = isVin ? (opts.unit || '') : typed;
  const known = await mtFindUnit(cur, number, isVin ? vin : null).catch(() => null);
  if(known) number = known.unit_number;
  if(!number && vin) number = vin.slice(-6);
  if(cur.units.some(u => String(u.unit_number || '').trim().toLowerCase() === String(number).trim().toLowerCase() || (vin && u.vin === vin))) return null;
  const u = { key: mtKey(), id: null, unit_number: number, vin: (known && known.vin) || vin || null, year: known ? known.year : null, make: known ? known.make : null,
    model: known ? known.model : null, spot: opts.spot || null, work_date: typeof estToday === 'function' ? estToday() : null, mechanic: null };
  cur.units.push(u);
  return u;
}

// ---------- the trailer box: add one, or change one ----------
function mtTrailerSheet(key){
  const cur = estCurrent; if(!cur || !cur.units) return;
  const editable = docEditable(cur.doc);
  let u = key ? cur.units.find(x => x.key === key) : null;
  const isNew = !u;
  if(isNew){ u = { key: mtKey(), id: null, unit_number: '', vin: null, year: null, make: null, model: null, spot: '', work_date: typeof estToday === 'function' ? estToday() : null, mechanic: null }; }
  const pl = typeof estPriceListSorted === 'function' ? estPriceListSorted() : [];
  const f = document.createElement('div'); f.className = 'mt-sheet';
  const linesHtml = () => (editable && mtLinesOf(cur, u.key).length ? `<div class="mt-line mt-lhead" aria-hidden="true"><span></span><span>${esc(relayFmt('Qty'))}</span><span>${esc(relayFmt('Price'))}</span><span></span></div>` : '') + mtLinesOf(cur, u.key).map(({ l, i }) => `<div class="mt-line" data-li="${i}">
      ${editable ? `<input class="mt-ld" value="${esc(l.description)}" maxlength="500" aria-label="${esc(relayFmt('Work'))}">
      <input class="mt-lq" type="number" min="0.01" step="0.01" inputmode="decimal" value="${Number(l.quantity)}" aria-label="${esc(relayFmt('Qty / hrs'))}">
      <input class="mt-lp" type="number" min="0" step="0.01" inputmode="decimal" value="${Number(l.unit_price)}" aria-label="${esc(relayFmt('Price'))}">
      <button type="button" class="mt-lx" aria-label="${esc(relayFmt('Remove'))}">×</button>`
      : `<span class="mt-ld">${esc(l.description)}</span><span class="meta">${Number(l.quantity)} × ${money2(l.unit_price)}</span>`}</div>`).join('')
    || `<p class="meta">${esc(relayFmt(editable ? 'No work yet. Pick it below.' : 'No work.'))}</p>`;
  const vinLine = () => [u.vin ? 'VIN ' + u.vin : '', mtName(u)].filter(Boolean).join(' · ');
  f.innerHTML = `
    <div class="mt-two">
      <label class="mt-fl"><span>${esc(relayFmt('Unit'))}</span><span class="mt-unitrow"><input id="mtU" maxlength="60" autocomplete="off" autocapitalize="characters" value="${esc(u.unit_number || '')}" ${editable ? '' : 'disabled'} placeholder="${esc(relayFmt('Unit number or VIN'))}">
        ${editable ? `<button type="button" class="ghost-btn mt-scan" id="mtScanBtn" aria-label="${esc(relayFmt('Scan the VIN'))}" title="${esc(relayFmt('Scan the VIN'))}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"></path></svg> ${esc(relayFmt('Scan'))}</button>` : ''}</span></label>
      <label class="mt-fl"><span>${esc(relayFmt('Spot'))}</span><input id="mtS" maxlength="40" autocomplete="off" value="${esc(u.spot || '')}" ${editable ? '' : 'disabled'} placeholder="${esc(relayFmt('optional'))}"></label>
    </div>
    <p class="meta mt-vinline" id="mtVinLine">${esc(vinLine())}</p>
    <div class="mt-sh"><b>${esc(relayFmt('Work'))}</b><b id="mtTot">${money2(mtSum(cur, u.key))}</b></div>
    <div id="mtLines">${linesHtml()}</div>
    ${editable ? `<div class="mt-addwork">
      ${pl.length ? `<select id="mtPick" aria-label="${esc(relayFmt('Add work from your price list'))}"><option value="">+ ${esc(relayFmt('Add work'))}</option>${pl.map(p => `<option value="${p.id}">${esc(p.name)} · ${money2(p.unit_price)}</option>`).join('')}</select>` : ''}
      <button type="button" class="ghost-btn" id="mtOther">+ ${esc(relayFmt(pl.length ? 'Other work' : 'Add work'))}</button>
    </div>
    <p class="form-error" id="mtErr" role="alert"></p>
    <div class="mt-sheetfoot">
      ${isNew ? `<button type="button" class="ghost-btn" id="mtNext">${esc(relayFmt('Add and next'))}</button>` : `<button type="button" class="text-btn danger" id="mtDel">${esc(relayFmt('Remove trailer'))}</button>`}
      <button type="button" class="btn-primary" id="mtDone">${esc(relayFmt(isNew ? 'Add' : 'Done'))}</button>
    </div>` : ''}`;
  const $ = s => f.querySelector(s);
  const redraw = () => { $('#mtLines').innerHTML = linesHtml(); $('#mtTot').textContent = money2(mtSum(cur, u.key)); wireLines(); };
  const wireLines = () => f.querySelectorAll('.mt-line').forEach(r => {
    const l = cur.lines[Number(r.dataset.li)]; if(!l || !editable) return;
    r.querySelector('.mt-ld').oninput = e => { l.description = e.target.value; };
    r.querySelector('.mt-lq').oninput = e => { l.quantity = Number(e.target.value); $('#mtTot').textContent = money2(mtSum(cur, u.key)); };
    r.querySelector('.mt-lp').oninput = e => { l.unit_price = Number(e.target.value); $('#mtTot').textContent = money2(mtSum(cur, u.key)); };
    r.querySelector('.mt-lx').onclick = () => { cur.lines.splice(cur.lines.indexOf(l), 1); redraw(); };
  });
  wireLines();
  const take = () => { u.unit_number = $('#mtU').value.trim(); u.spot = $('#mtS').value.trim() || null; };
  // unit or VIN typed: a known unit fills its VIN/make; a VIN is looked up
  const look = async () => {
    const typed = $('#mtU').value.trim(); if(!typed || !editable) return;
    if(mtIsVin(typed)){
      u.vin = mtVin(typed);
      const known = await mtFindUnit(cur, '', u.vin).catch(() => null);
      if(known){ Object.assign(u, { unit_number: known.unit_number, year: known.year, make: known.make, model: known.model }); }
      else { u.unit_number = u.vin.slice(-6); await mtDecode(u); }
      $('#mtU').value = u.unit_number;
    } else {
      const known = await mtFindUnit(cur, typed, null).catch(() => null);
      if(known && !u.vin){ Object.assign(u, { vin: known.vin, year: known.year, make: known.make, model: known.model }); }
    }
    $('#mtVinLine').textContent = vinLine();
  };
  if(editable){
    $('#mtU').addEventListener('change', look);
    const pick = $('#mtPick');
    if(pick && typeof relaySearchableSelect === 'function') relaySearchableSelect(pick, { label: relayFmt('Add work from your price list'), placeholder: relayFmt('Search your work and parts') });
    if(pick) pick.onchange = () => { const p = pl.find(x => x.id === Number(pick.value)); if(!p) return;
      cur.lines.push({ item_id: p.id, item_type: estKind(p) === 'service' ? 'labor' : 'part', description: p.name + (p.part_number ? ' (' + p.part_number + ')' : ''),
        quantity: 1, unit_price: Number(p.unit_price), taxable: estKind(p) !== 'service', _uk: u.key });
      estCoreLine(p.name, 1, p.core_charge).forEach(l => cur.lines.push({ ...l, _uk: u.key }));
      pick.value = ''; redraw(); };
    $('#mtOther').onclick = () => { cur.lines.push({ item_type: 'labor', description: '', quantity: 1, unit_price: 0, taxable: false, _uk: u.key }); redraw();
      const ds = f.querySelectorAll('.mt-ld'); if(ds.length) ds[ds.length - 1].focus(); };
    $('#mtScanBtn').onclick = () => {
      take();
      if(typeof openScanner !== 'function'){ relayNotice(relayFmt('The scanner is not available here. Type the VIN instead.')); return; }
      if(isNew && !cur.units.includes(u)) cur.units.push(u);   // keep it while the camera is open
      openScanner(relayFmt('Scan the VIN'), async code => {
        u.vin = mtVin(code);
        const known = await mtFindUnit(cur, '', u.vin).catch(() => null);
        if(known) Object.assign(u, { unit_number: known.unit_number, year: known.year, make: known.make, model: known.model });
        else { if(!u.unit_number) u.unit_number = u.vin.slice(-6); await mtDecode(u); }
        mtTrailerSheet(u.key);
      }, { vin: true });
    };
    const finish = async (next) => {
      take();
      const err = $('#mtErr'); err.textContent = '';
      if(!u.unit_number){ err.textContent = relayFmt('Type the unit number (or scan the VIN).'); $('#mtU').focus(); return; }
      if(cur.units.some(x => x !== u && String(x.unit_number || '').trim().toLowerCase() === u.unit_number.toLowerCase())){ err.textContent = relayFmt('Unit {u} is already on this invoice', { u: u.unit_number }); return; }
      if(cur.units.length >= 100 && !cur.units.includes(u)){ err.textContent = relayFmt('At most 100 trailers on one invoice.'); return; }
      const bad = cur.lines.find(l => l._uk === u.key && (!String(l.description || '').trim() || !(l.quantity > 0) || l.unit_price < 0));
      if(bad){ err.textContent = relayFmt('Each line needs a description, a quantity above 0 and a price.'); return; }
      if(!cur.units.includes(u)) cur.units.push(u);
      if(u.vin && !u.make) await mtDecode(u);
      closeFormSheet(true);
      estRedrawLines();
      const ok = await saveEstimate();
      if(ok) recordsToast(isNew ? relayFmt('Unit {u} added', { u: u.unit_number }) : relayFmt('Saved'));
      if(next && ok) mtTrailerSheet(null);
    };
    $('#mtDone').onclick = () => finish(false);
    const nx = $('#mtNext'); if(nx) nx.onclick = () => finish(true);
    const del = $('#mtDel');
    if(del) del.onclick = async () => {
      const n = mtLinesOf(cur, u.key).length;
      if(n && !(await relayConfirm({ message: relayFmt('Remove unit {u} and its {n} lines from this invoice?', { u: u.unit_number || '', n }), confirmText: relayFmt('Remove'), danger: true }))) return;
      cur.lines = cur.lines.filter(l => l._uk !== u.key); cur.units = cur.units.filter(x => x !== u);
      closeFormSheet(true); estRedrawLines(); if(await saveEstimate()) recordsToast(relayFmt('Removed'));
    };
  }
  // closing the box without Add: a new trailer and its unsaved work are dropped
  openFormSheet(isNew ? relayFmt('Add a trailer') : relayFmt('Unit {u}', { u: u.unit_number }), [f], (silent) => {
    if(silent) return;
    if(isNew && !u.id){ cur.units = cur.units.filter(x => x !== u); cur.lines = cur.lines.filter(l => l._uk !== u.key); }
    estRedrawLines();
  });
  if(isNew) setTimeout(() => { const i = $('#mtU'); if(i) i.focus(); }, 150);
}

// ---------- paste a list ----------
function mtPasteDialog(){
  const f = document.createElement('div'); f.className = 'rec-form mt-paste';
  f.innerHTML = `<p class="meta">${esc(relayFmt('One trailer per line: unit number, then spot if you have it. Commas or tabs, so you can paste from a spreadsheet.'))}</p>
    <div class="field"><label for="mtPasteBox">${esc(relayFmt('Trailers'))}</label><textarea id="mtPasteBox" rows="8" placeholder="5521, D-14&#10;5538, D-15&#10;6012"></textarea></div>
    <p class="meta" id="mtPasteN"></p>
    <div class="job-actions"><button type="button" class="btn-primary" id="mtPasteGo">${esc(relayFmt('Add the trailers'))}</button></div>`;
  const box = f.querySelector('#mtPasteBox'), n = f.querySelector('#mtPasteN');
  box.oninput = () => { n.textContent = relayFmt('{n} found', { n: mtParseList(box.value).length }); };
  f.querySelector('#mtPasteGo').onclick = async () => {
    const rows = mtParseList(box.value); if(!rows.length) return;
    f.querySelector('#mtPasteGo').disabled = true;
    collectEditor();
    let added = 0, skipped = 0;
    for(const r of rows){ if(estCurrent.units.length >= 100){ skipped++; continue; }
      const u = await mtAddTrailer(r.unit || r.vin, { spot: r.spot, vin: r.vin, unit: r.unit }); if(u) added++; else skipped++; }
    closeFormSheet(true); estRedrawLines();
    if(await saveEstimate()) recordsToast(relayFmt('{a} trailers added', { a: added }) + (skipped ? ' · ' + relayFmt('{s} already on it or over 100', { s: skipped }) : ''));
  };
  openFormSheet(relayFmt('Paste a list of trailers'), [f]);
}
function mtParseList(text){
  return String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(line => {
    const cells = line.split(/\t|,|;/).map(c => c.trim()).filter(Boolean);
    const vi = cells.findIndex(c => mtIsVin(c));
    const vin = vi >= 0 ? mtVin(cells[vi]) : null, rest = cells.filter((_, i) => i !== vi);
    return { unit: rest[0] || '', spot: rest[1] || '', vin };
  }).filter(r => r.unit || r.vin);
}
// ---------- the same work on many trailers ----------
function mtManyDialog(){
  const cur = estCurrent; collectEditor();
  const pl = typeof estPriceListSorted === 'function' ? estPriceListSorted() : [];
  const f = document.createElement('div'); f.className = 'rec-form mt-many';
  const empties = cur.units.filter(u => !cur.lines.some(l => l._uk === u.key)).length;
  f.innerHTML = `${pl.length ? `<div class="field"><label for="mtManyPl">${esc(relayFmt('Work'))}</label><select id="mtManyPl"><option value="">—</option>${pl.map(p => `<option value="${p.id}">${esc(p.name)} · ${money2(p.unit_price)}</option>`).join('')}</select></div>` : ''}
    <div class="mt-two"><div class="field"><label for="mtManyDesc">${esc(relayFmt('Description'))}</label><input id="mtManyDesc" maxlength="500" placeholder="${esc(relayFmt('e.g. DOT annual inspection'))}"></div>
      <div class="field"><label for="mtManyPrice">${esc(relayFmt('Price'))}</label><input id="mtManyPrice" type="number" min="0" step="0.01" inputmode="decimal" value=""></div></div>
    <div class="field"><span class="mt-lbl">${esc(relayFmt('Add it to'))}</span>
      <label class="mt-check"><input type="radio" name="mtWho" value="all" checked> ${esc(relayFmt('All {n} trailers', { n: cur.units.length }))}</label>
      ${empties ? `<label class="mt-check"><input type="radio" name="mtWho" value="empty"> ${esc(relayFmt('Only the {n} with no work yet', { n: empties }))}</label>` : ''}</div>
    <p class="form-error" id="mtManyErr"></p>
    <div class="job-actions"><button type="button" class="btn-primary" id="mtManyGo">${esc(relayFmt('Add the work'))}</button></div>`;
  const $ = s => f.querySelector(s); let picked = null;
  const sel = $('#mtManyPl');
  if(sel && typeof relaySearchableSelect === 'function') relaySearchableSelect(sel, { label: relayFmt('Add work from your price list'), placeholder: relayFmt('Search your work and parts') });
  if(sel) sel.onchange = () => { picked = pl.find(x => x.id === Number(sel.value)) || null; if(!picked) return;
    $('#mtManyDesc').value = picked.name + (picked.part_number ? ' (' + picked.part_number + ')' : ''); $('#mtManyPrice').value = Number(picked.unit_price); };
  $('#mtManyGo').onclick = async () => {
    const desc = $('#mtManyDesc').value.trim(), price = Number($('#mtManyPrice').value);
    if(!desc || !($('#mtManyPrice').value !== '' && price >= 0)){ $('#mtManyErr').textContent = relayFmt('Pick the work, or type it with its price.'); return; }
    const who = (f.querySelector('input[name="mtWho"]:checked') || {}).value || 'all';
    const keys = cur.units.filter(u => who === 'all' || !cur.lines.some(l => l._uk === u.key)).map(u => u.key);
    const svc = picked ? estKind(picked) === 'service' : true;
    keys.forEach(k => cur.lines.push({ item_type: svc ? 'labor' : 'part', description: desc, quantity: 1, unit_price: price, taxable: !svc, ...(picked ? { item_id: picked.id } : {}), _uk: k }));
    closeFormSheet(true); estRedrawLines();
    if(await saveEstimate()) recordsToast(relayFmt('Added to {n} trailers', { n: keys.length }));
  };
  openFormSheet(relayFmt('Same work on many trailers'), [f]);
}

// ---------- spreadsheet of every line ----------
function mtCsv(cur){
  const q = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['Invoice', 'Unit', 'VIN', 'Year', 'Make', 'Model', 'Spot', 'Date', 'Mechanic', 'Type', 'Description', 'Qty', 'Rate', 'Amount']];
  const no = typeof docNo === 'function' ? docNo(cur.doc) : (cur.doc.doc_number || cur.doc.id);
  cur.units.forEach(u => mtLinesOf(cur, u.key).forEach(({ l }) => rows.push([no, u.unit_number, u.vin, u.year, u.make, u.model, u.spot, u.work_date, u.mechanic,
    LINE_TYPES[l.item_type] || l.item_type, l.description, Number(l.quantity), (Number(l.unit_price) || 0).toFixed(2), ((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)).toFixed(2)])));
  cur.lines.filter(l => !l._uk).forEach(l => rows.push([no, '', '', '', '', '', '', '', '', LINE_TYPES[l.item_type] || l.item_type, l.description, Number(l.quantity),
    (Number(l.unit_price) || 0).toFixed(2), ((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)).toFixed(2)]));
  return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}
function mtDownloadCsv(cur){
  const blob = new Blob([mtCsv(cur)], { type: 'text/csv' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = String((typeof docNo === 'function' ? docNo(cur.doc) : cur.doc.id)).replace(/[^A-Za-z0-9._-]/g, '_') + '-trailers.csv';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- wiring (est.js wireEditor) ----------
function mtWire(editable){
  const cur = estCurrent; if(!cur) return;
  const $ = id => document.getElementById(id);
  const sw = $('mtSwitch');
  if(sw) sw.onclick = async () => {
    if(!(await relayConfirm({ title: relayFmt('Many trailers on this invoice?'), message: relayFmt('The invoice becomes a list of trailers: each with its unit, spot and work. The PDF lists them all.'), confirmText: relayFmt('Many trailers') }))) return;
    collectEditor();
    cur.units = []; cur.doc.multi_unit = true; MT.doc = cur.doc.id; MT.q = '';
    const first = String(cur.doc.unit_number || '').trim();
    if(first) await mtAddTrailer(first);
    estRedrawLines();
    if(!cur.units.length) mtTrailerSheet(null);
  };
  if(!cur.units) return;
  document.querySelectorAll('#estBody [data-mtopen]').forEach(b => b.onclick = () => { collectEditor(); mtTrailerSheet(b.dataset.mtopen); });
  const add = $('mtAddBtn'); if(add) add.onclick = () => { collectEditor(); mtTrailerSheet(null); };
  const find = $('mtFind');
  if(find) find.oninput = () => { MT.q = find.value; clearTimeout(MT.t); MT.t = setTimeout(() => { collectEditor(); estRedrawLines();
    const n = $('mtFind'); if(n){ n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch(_){} } }, 250); };
  const dl = $('mtCsvDl'); if(dl) dl.onclick = () => { collectEditor(); mtDownloadCsv(cur); };
  const pa = $('mtPaste'); if(pa) pa.onclick = () => { collectEditor(); mtPasteDialog(); };
  const many = $('mtMany'); if(many) many.onclick = mtManyDialog;
}
