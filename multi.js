// ============================================================
// RelayFleet v2.26 — one invoice for many trailers (migration 0095). Plan: docs/MULTI-TRAILER-INVOICE-PLAN.md.
// A shop working a big fleet's yard bills 30–40 trailers on ONE invoice: each trailer (unit, VIN, year/make/model, spot,
// date, mechanic) gets its own section with its own lines and subtotal. Made in the invoice window itself (est.js calls in
// here): add trailers by unit number or VIN, scan the VIN, or paste a list; add the same line to many trailers; find a
// trailer by unit or spot; download a spreadsheet of every line. One trailer is open at a time; the others are one line.
// ============================================================
const MT = { doc: null, open: null, q: '', empty: false };
const mtKey = () => 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mtVin = v => (typeof cleanVin === 'function' ? cleanVin(v) : String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
const mtIsVin = v => /^[A-HJ-NPR-Z0-9]{17}$/.test(mtVin(v)) && /[A-Z]/.test(mtVin(v)) && /\d/.test(mtVin(v));
const mtSum = (cur, key) => cur.lines.filter(l => l._uk === key && l.customer_decision !== 'declined').reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0);
const mtLinesOf = (cur, key) => cur.lines.map((l, i) => ({ l, i })).filter(x => x.l._uk === key);
const mtName = u => [u.year, u.make, u.model].filter(Boolean).join(' ');
const mtFmtDate = d => { if(!d) return ''; const x = new Date(d + 'T12:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

// ---------- load (est.js openEstimateEditor) ----------
async function mtLoad(cur){
  const [u, j] = await Promise.all([
    sb.from('invoice_units').select('*').eq('invoice_id', cur.doc.id).order('position').order('id'),
    cur.doc.job_id ? sb.from('jobs').select('customer_id').eq('id', cur.doc.job_id).maybeSingle() : Promise.resolve({ data: null })]);
  cur.units = (u.data || []).map(r => ({ ...r, key: 'u' + r.id }));
  cur.customerId = j && j.data ? j.data.customer_id : null;
  cur.lines.forEach(l => { if(l.invoice_unit_id) l._uk = 'u' + l.invoice_unit_id; });
  if(MT.doc !== cur.doc.id){ MT.doc = cur.doc.id; MT.q = ''; MT.empty = false; MT.open = cur.units.length ? cur.units[0].key : null; }
  else if(MT.open && !cur.units.some(x => x.key === MT.open)) MT.open = cur.units.length ? cur.units[0].key : null;
}

// ---------- draw (est.js renderEstimateEditor, section 2) ----------
function mtSwitchBtnHtml(){
  return `<button type="button" class="ghost-btn mt-switch" id="mtSwitch" title="${esc(relayFmt('One invoice for many trailers, each with its unit, VIN and spot'))}">${esc(relayFmt('Many trailers'))}</button>`;
}
function mtFieldHtml(u, f, label, opts){
  opts = opts || {};
  return `<label class="mt-fl${opts.wide ? ' mt-wide' : ''}"><span>${esc(relayFmt(label))}</span><input class="mt-f${opts.mono ? ' mono' : ''}" data-f="${f}" ${opts.type ? `type="${opts.type}"` : ''} ${opts.max ? `maxlength="${opts.max}"` : ''}
    ${opts.mode ? `inputmode="${opts.mode}"` : ''} value="${esc(u[f] == null ? '' : u[f])}" autocomplete="off"></label>`;
}
function mtWorkHtml(editable, addHtml){
  const cur = estCurrent, d = cur.doc, units = cur.units;
  // lines added with the normal buttons go to the open trailer (or the first); fees stay with the whole invoice
  cur.lines.forEach(l => { if(!l._uk && l.card_fee_pct == null && units.length) l._uk = MT.open || units[0].key; });
  const q = MT.q.trim().toLowerCase();
  const empties = units.filter(u => !cur.lines.some(l => l._uk === u.key)).length;
  const shown = units.filter(u => (!q || [u.unit_number, u.spot, u.vin, u.make].some(v => String(v || '').toLowerCase().includes(q)))
    && (!MT.empty || !cur.lines.some(l => l._uk === u.key)));
  const head = editable ? `<div class="mt-bar">
      <label class="mt-fl"><span>${esc(relayFmt('Facility'))}</span><input id="mtFacility" maxlength="120" value="${esc(d.facility || '')}" placeholder="${esc(relayFmt('e.g. ORL2 · Orlando yard'))}"></label>
      <label class="mt-fl"><span>${esc(relayFmt('PDF'))}</span><select id="mtPdf"><option value="full" ${d.trailer_pdf !== 'summary' ? 'selected' : ''}>${esc(relayFmt('Full: every trailer\'s lines'))}</option><option value="summary" ${d.trailer_pdf === 'summary' ? 'selected' : ''}>${esc(relayFmt('Summary only: the trailer list'))}</option></select></label>
      <label class="mt-check"><input type="checkbox" id="mtCsv" ${d.attach_csv ? 'checked' : ''}> ${esc(relayFmt('Email a spreadsheet of every line with it'))}</label>
    </div>
    <div class="mt-add">
      <input id="mtAdd" maxlength="60" autocomplete="off" autocapitalize="characters" placeholder="${esc(relayFmt('Add a trailer: unit or VIN'))}" aria-label="${esc(relayFmt('Add a trailer: unit number or VIN'))}">
      <button type="button" class="btn-primary" id="mtAddGo">${esc(relayFmt('Add'))}</button>
      <button type="button" class="ghost-btn" id="mtScan">${esc(relayFmt('Scan VIN'))}</button>
      <button type="button" class="ghost-btn" id="mtPaste">${esc(relayFmt('Paste a list'))}</button>
      ${units.length ? `<button type="button" class="ghost-btn" id="mtMany">${esc(relayFmt('Add a line to many trailers'))}</button>` : ''}
    </div>` : (d.facility ? `<p class="meta">${esc(relayFmt('Facility'))}: <b>${esc(d.facility)}</b></p>` : '');
  const tools = units.length ? `<div class="mt-tools">
      <input type="search" id="mtFind" value="${esc(MT.q)}" placeholder="${esc(relayFmt('Find a trailer: unit or spot'))}" aria-label="${esc(relayFmt('Find a trailer: unit or spot'))}">
      ${empties ? `<button type="button" class="ghost-btn mt-emptybtn${MT.empty ? ' active' : ''}" id="mtEmpty" aria-pressed="${MT.empty}">${esc(relayFmt(empties === 1 ? '{n} with no lines' : '{n} with no lines', { n: empties }))}</button>` : ''}
      <button type="button" class="ghost-btn" id="mtCsvDl">${esc(relayFmt('Spreadsheet'))}</button>
      <span class="meta mt-count">${esc(relayFmt(units.length === 1 ? '{n} trailer' : '{n} trailers', { n: units.length }))}</span>
    </div>` : '';
  const list = shown.map(u => {
    const open = MT.open === u.key, rows = mtLinesOf(cur, u.key), sum = mtSum(cur, u.key), idx = units.indexOf(u);
    const sumLine = [u.vin ? '…' + u.vin.slice(-6) : '', mtName(u), mtFmtDate(u.work_date), u.mechanic].filter(Boolean).join(' · ');
    return `<section class="mt-unit${open ? ' open' : ''}${rows.length ? '' : ' is-empty'}" data-uk="${esc(u.key)}">
      <button type="button" class="mt-head" data-mthead="${esc(u.key)}" aria-expanded="${open}">
        <b class="mt-num">${esc(u.unit_number || relayFmt('New trailer'))}</b>${u.spot ? `<span class="mt-spot">${esc(u.spot)}</span>` : ''}
        <span class="mt-sub">${esc(sumLine)}${rows.length ? '' : (sumLine ? ' · ' : '') + esc(relayFmt('no lines yet'))}</span>
        <span class="mt-n">${esc(relayFmt(rows.length === 1 ? '{n} line' : '{n} lines', { n: rows.length }))}</span><b class="mt-amt">${money2(sum)}</b>
      </button>
      ${open ? `<div class="mt-body">
        ${editable ? `<div class="mt-fields">
          ${mtFieldHtml(u, 'unit_number', 'Unit', { max: 60 })}${mtFieldHtml(u, 'spot', 'Spot', { max: 40 })}
          ${mtFieldHtml(u, 'work_date', 'Date', { type: 'date' })}${mtFieldHtml(u, 'mechanic', 'Mechanic', { max: 80 })}
          ${mtFieldHtml(u, 'vin', 'VIN', { max: 17, mono: true, wide: true })}<button type="button" class="ghost-btn mt-vingo" data-mtvin="${esc(u.key)}">${esc(relayFmt('Look up VIN'))}</button>
          ${mtFieldHtml(u, 'year', 'Year', { max: 4, mode: 'numeric' })}${mtFieldHtml(u, 'make', 'Make', { max: 60 })}${mtFieldHtml(u, 'model', 'Model', { max: 60 })}
        </div>` : `<p class="meta">${esc([u.vin ? 'VIN ' + u.vin : '', mtName(u), u.spot ? relayFmt('Spot {s}', { s: u.spot }) : '', mtFmtDate(u.work_date), u.mechanic].filter(Boolean).join(' · '))}</p>`}
        <div class="est-lines">${rows.length ? `<div class="est-line est-line-head"><span>Type</span><span>Description</span><span>Qty / hrs</span><span>Price</span><span>Tax</span><span>Amount</span><span></span></div>` : ''}
          ${rows.map(x => lineRowHtml(x.l, x.i, editable)).join('') || `<p class="meta">${esc(relayFmt('No lines for this trailer yet.'))}</p>`}</div>
        ${addHtml}
        ${editable ? `<div class="mt-foot"><button type="button" class="text-btn danger" data-mtdel="${esc(u.key)}">${esc(relayFmt('Remove this trailer'))}</button>
          ${idx < units.length - 1 ? `<button type="button" class="btn-primary mt-next" data-mtnext="${esc(units[idx + 1].key)}">${esc(relayFmt('Next trailer: {u}', { u: units[idx + 1].unit_number || '' }))} ›</button>` : ''}</div>` : ''}
      </div>` : ''}
    </section>`;
  }).join('');
  const loose = cur.lines.map((l, i) => ({ l, i })).filter(x => !x.l._uk);
  return `<div class="mt-wrap">${head}${tools}
    <div class="mt-list">${list || (units.length ? `<p class="meta">${esc(relayFmt('No trailer matches.'))}</p>` : `<p class="meta mt-none">${esc(relayFmt('No trailers yet. Add the first one above: type its unit number or VIN, scan the VIN, or paste a list.'))}</p>`)}</div>
    ${loose.length ? `<div class="mt-loose"><b>${esc(relayFmt('For the whole invoice'))}</b><div class="est-lines">${loose.map(x => lineRowHtml(x.l, x.i, editable)).join('')}</div></div>` : ''}
  </div>`;
}

// ---------- read what was typed (est.js collectEditor) ----------
function mtCollect(){
  const cur = estCurrent; if(!cur || !cur.units) return;
  const v = id => document.getElementById(id);
  if(v('mtFacility')) cur.doc.facility = v('mtFacility').value.trim() || null;
  if(v('mtPdf')) cur.doc.trailer_pdf = v('mtPdf').value;
  if(v('mtCsv')) cur.doc.attach_csv = v('mtCsv').checked;
  document.querySelectorAll('#estBody .mt-unit.open').forEach(sec => {
    const u = cur.units.find(x => x.key === sec.dataset.uk); if(!u) return;
    sec.querySelectorAll('.mt-f').forEach(inp => {
      let val = inp.value.trim();
      if(inp.dataset.f === 'vin') val = mtVin(val);
      if(inp.dataset.f === 'year') val = /^\d{4}$/.test(val) ? Number(val) : null;
      u[inp.dataset.f] = val === '' ? null : val;
    });
  });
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

// ---------- add trailers ----------
async function mtFindUnit(cur, number, vin){
  // the customer's own unit with this number or VIN (never another customer's)
  if(!cur.customerId) return null;
  let qy = sb.from('units').select('id, unit_number, vin, year, make, model, customer_id').eq('customer_id', cur.customerId).limit(5);
  qy = vin ? qy.eq('vin', vin) : qy.ilike('unit_number', String(number).trim().replace(/[\\%_]/g, '\\$&'));
  const { data } = await qy;
  const want = String(number || '').trim().toLowerCase();
  return (data || []).find(u => u.customer_id === cur.customerId && (vin ? u.vin === vin : String(u.unit_number || '').trim().toLowerCase() === want)) || null;
}
async function mtAddTrailer(raw, opts){
  opts = opts || {};
  const cur = estCurrent; if(!cur || !cur.units) return null;
  if(!opts.quiet) collectEditor();
  const typed = String(raw || '').trim(); if(!typed) return null;
  const isVin = mtIsVin(typed), vin = isVin ? mtVin(typed) : (opts.vin ? mtVin(opts.vin) : null);
  let number = isVin ? (opts.unit || '') : typed;
  const known = await mtFindUnit(cur, number, isVin ? vin : null).catch(() => null);
  if(known) number = known.unit_number;
  if(!number && vin) number = vin.slice(-6);   // a VIN with no unit number: the last 6 characters, which the shop can change
  const dup = cur.units.find(u => String(u.unit_number || '').trim().toLowerCase() === String(number).trim().toLowerCase() || (vin && u.vin === vin));
  if(dup){ if(!opts.quiet){ MT.open = dup.key; estRedrawLines(); recordsToast(relayFmt('Unit {u} is already on this invoice', { u: dup.unit_number })); } return null; }
  const last = cur.units[cur.units.length - 1];
  const u = { key: mtKey(), id: null, unit_number: number, vin: (known && known.vin) || vin || null, year: known ? known.year : null, make: known ? known.make : null,
    model: known ? known.model : null, spot: opts.spot || null, work_date: (last && last.work_date) || (typeof estToday === 'function' ? estToday() : null), mechanic: (last && last.mechanic) || null };
  cur.units.push(u);
  if(!opts.quiet){
    MT.open = u.key; MT.q = ''; MT.empty = false;
    estRedrawLines();
    if(u.vin && !u.make) mtDecode(u);
    const sp = document.querySelector(`.mt-unit[data-uk="${u.key}"] .mt-f[data-f="spot"]`); if(sp) sp.focus();
  }
  return u;
}
async function mtDecode(u){
  if(!u || !u.vin || u.vin.length !== 17 || typeof vinDecodeFull !== 'function') return;
  try {
    const x = await vinDecodeFull(u.vin);
    if(!x || !(x.Make || x.ModelYear)) return;
    collectEditor();
    if(!u.year && /^\d{4}$/.test(String(x.ModelYear || ''))) u.year = Number(x.ModelYear);
    if(!u.make && x.Make) u.make = typeof titleCase === 'function' ? titleCase(x.Make) : x.Make;
    if(!u.model && x.Model) u.model = x.Model;
    if(estCurrent && estCurrent.units && estCurrent.units.includes(u)) estRedrawLines();
  } catch(_){ /* the VIN service is not reachable: the shop types it */ }
}
function mtPasteDialog(){
  const f = document.createElement('div'); f.className = 'rec-form mt-paste';
  f.innerHTML = `<p class="meta">${esc(relayFmt('One trailer per line: unit number, VIN and spot, in any order (commas or tabs, so you can paste from a spreadsheet). Only the unit number is needed.'))}</p>
    <div class="field"><label for="mtPasteBox">${esc(relayFmt('Trailers'))}</label><textarea id="mtPasteBox" rows="9" placeholder="5521, 1JJV532D8KL174416, D-14&#10;5538, D-15&#10;6012"></textarea></div>
    <p class="meta" id="mtPasteN">0</p>
    <div class="job-actions"><button type="button" class="btn-primary" id="mtPasteGo">${esc(relayFmt('Add the trailers'))}</button></div>`;
  const box = f.querySelector('#mtPasteBox'), n = f.querySelector('#mtPasteN');
  box.oninput = () => { n.textContent = relayFmt('{n} found', { n: mtParseList(box.value).length }); };
  f.querySelector('#mtPasteGo').onclick = async () => {
    const rows = mtParseList(box.value); if(!rows.length) return;
    const go = f.querySelector('#mtPasteGo'); go.disabled = true;
    collectEditor();
    let added = 0, skipped = 0;
    for(const r of rows){ if(estCurrent.units.length >= 100) { skipped++; continue; }
      const u = await mtAddTrailer(r.unit || r.vin, { quiet: true, spot: r.spot, vin: r.vin, unit: r.unit }); if(u) added++; else skipped++; }
    closeFormSheet();
    if(added && !MT.open) MT.open = estCurrent.units[0].key;
    estRedrawLines();
    recordsToast(relayFmt('{a} trailers added', { a: added }) + (skipped ? ' · ' + relayFmt('{s} already on it or over 100', { s: skipped }) : ''));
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
function mtManyDialog(){
  const cur = estCurrent; collectEditor();
  const f = document.createElement('div'); f.className = 'rec-form mt-many';
  const pl = (typeof estPriceListSorted === 'function' ? estPriceListSorted() : []);
  f.innerHTML = `${pl.length ? `<div class="field"><label for="mtManyPl">${esc(relayFmt('From your parts and services (optional)'))}</label><select id="mtManyPl"><option value="">—</option>${pl.map(p => `<option value="${p.id}">${esc(p.name)} · ${money2(p.unit_price)}</option>`).join('')}</select></div>` : ''}
    <div class="field"><label for="mtManyDesc">${esc(relayFmt('Description'))}</label><input id="mtManyDesc" maxlength="500" placeholder="${esc(relayFmt('e.g. DOT annual inspection'))}"></div>
    <div class="rec-grid">
      <div class="field"><label for="mtManyType">${esc(relayFmt('Type'))}</label><select id="mtManyType">${Object.keys(LINE_TYPES).map(k => `<option value="${k}" ${k === 'labor' ? 'selected' : ''}>${esc(LINE_TYPES[k])}</option>`).join('')}</select></div>
      <div class="field"><label for="mtManyQty">${esc(relayFmt('Qty / hrs'))}</label><input id="mtManyQty" type="number" min="0.01" step="0.01" inputmode="decimal" value="1"></div>
      <div class="field"><label for="mtManyPrice">${esc(relayFmt('Price'))}</label><input id="mtManyPrice" type="number" min="0" step="0.01" inputmode="decimal" value="0"></div>
    </div>
    <label class="mt-check"><input type="checkbox" id="mtManyTax"> ${esc(relayFmt('Taxable'))}</label>
    <div class="field"><span class="mt-lbl">${esc(relayFmt('Add it to'))}</span>
      <div class="mt-pick-tools"><button type="button" class="text-btn" id="mtPickAll">${esc(relayFmt('All'))}</button><button type="button" class="text-btn" id="mtPickNone">${esc(relayFmt('None'))}</button><button type="button" class="text-btn" id="mtPickEmpty">${esc(relayFmt('Only those with no lines'))}</button></div>
      <div class="mt-pick">${cur.units.map(u => `<label><input type="checkbox" value="${esc(u.key)}" checked> <b>${esc(u.unit_number)}</b>${u.spot ? ' · ' + esc(u.spot) : ''}</label>`).join('')}</div></div>
    <p class="form-error" id="mtManyErr"></p>
    <div class="job-actions"><button type="button" class="btn-primary" id="mtManyGo">${esc(relayFmt('Add the line'))}</button></div>`;
  const $ = s => f.querySelector(s), boxes = () => [...f.querySelectorAll('.mt-pick input')];
  const sel = $('#mtManyPl');
  if(sel) sel.onchange = () => { const p = pl.find(x => x.id === Number(sel.value)); if(!p) return;
    $('#mtManyDesc').value = p.name + (p.part_number ? ' (' + p.part_number + ')' : ''); $('#mtManyPrice').value = Number(p.unit_price);
    $('#mtManyType').value = estKind(p) === 'service' ? 'labor' : 'part'; $('#mtManyTax').checked = estKind(p) !== 'service'; };
  $('#mtPickAll').onclick = () => boxes().forEach(b => b.checked = true);
  $('#mtPickNone').onclick = () => boxes().forEach(b => b.checked = false);
  $('#mtPickEmpty').onclick = () => boxes().forEach(b => b.checked = !cur.lines.some(l => l._uk === b.value));
  $('#mtManyGo').onclick = () => {
    const desc = $('#mtManyDesc').value.trim(), qty = Number($('#mtManyQty').value), price = Number($('#mtManyPrice').value);
    const keys = boxes().filter(b => b.checked).map(b => b.value);
    if(!desc){ $('#mtManyErr').textContent = relayFmt('Type what the line is.'); return; }
    if(!(qty > 0) || !(price >= 0)){ $('#mtManyErr').textContent = relayFmt('Each line needs a quantity above 0 and a price of 0 or more.'); return; }
    if(!keys.length){ $('#mtManyErr').textContent = relayFmt('Tick at least one trailer.'); return; }
    const p = sel ? pl.find(x => x.id === Number(sel.value)) : null;
    keys.forEach(k => cur.lines.push({ item_type: $('#mtManyType').value, description: desc, quantity: qty, unit_price: price, taxable: $('#mtManyTax').checked,
      ...(p ? { item_id: p.id } : {}), _uk: k }));
    closeFormSheet(); estRedrawLines();
    recordsToast(relayFmt('Line added to {n} trailers', { n: keys.length }));
  };
  openFormSheet(relayFmt('Add a line to many trailers'), [f]);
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
    if(!(await relayConfirm({ title: relayFmt('Many trailers on this invoice?'), message: relayFmt('Each trailer gets its own section with its unit, VIN, spot and lines, and the PDF lists them all. The lines already here go to the first trailer.'), confirmText: relayFmt('Many trailers') }))) return;
    collectEditor();
    cur.units = []; cur.doc.multi_unit = true; MT.doc = cur.doc.id; MT.q = ''; MT.empty = false; MT.open = null;
    const first = String(cur.doc.unit_number || '').trim();
    if(first){ const u = await mtAddTrailer(first, { quiet: true }); if(u) MT.open = u.key; }
    estRedrawLines();
  };
  if(!cur.units) return;
  document.querySelectorAll('#estBody [data-mthead]').forEach(b => b.onclick = () => { collectEditor(); MT.open = MT.open === b.dataset.mthead ? null : b.dataset.mthead; estRedrawLines(); });
  document.querySelectorAll('#estBody [data-mtnext]').forEach(b => b.onclick = () => {
    collectEditor(); MT.open = b.dataset.mtnext; estRedrawLines();
    const sec = document.querySelector(`.mt-unit[data-uk="${MT.open}"]`); if(sec && sec.scrollIntoView) sec.scrollIntoView({ block: 'start' });
  });
  const find = $('mtFind');
  if(find) find.oninput = () => { MT.q = find.value; clearTimeout(MT.t); MT.t = setTimeout(() => { collectEditor(); estRedrawLines();
    const n = $('mtFind'); if(n){ n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch(_){} } }, 250); };
  const em = $('mtEmpty'); if(em) em.onclick = () => { collectEditor(); MT.empty = !MT.empty; estRedrawLines(); };
  const dl = $('mtCsvDl'); if(dl) dl.onclick = () => { collectEditor(); mtDownloadCsv(cur); };
  if(!editable) return;
  const add = $('mtAdd'), go = $('mtAddGo');
  if(go) go.onclick = () => { if(add.value.trim()) mtAddTrailer(add.value); };
  if(add) add.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); if(add.value.trim()) mtAddTrailer(add.value); } });
  const sc = $('mtScan');
  if(sc) sc.onclick = () => { if(typeof openScanner === 'function') openScanner(relayFmt('Scan the VIN'), code => mtAddTrailer(code), { vin: true }); else relayNotice(relayFmt('The scanner is not available here. Type the VIN instead.')); };
  const pa = $('mtPaste'); if(pa) pa.onclick = () => { collectEditor(); mtPasteDialog(); };
  const many = $('mtMany'); if(many) many.onclick = mtManyDialog;
  document.querySelectorAll('#estBody [data-mtvin]').forEach(b => b.onclick = () => { collectEditor(); const u = cur.units.find(x => x.key === b.dataset.mtvin);
    if(!u || !u.vin || u.vin.length !== 17){ relayNotice(relayFmt('Type the 17-character VIN first.')); return; } u.make = u.make || null; mtDecode(Object.assign(u, { make: null, model: null, year: null })); });
  document.querySelectorAll('#estBody [data-mtdel]').forEach(b => b.onclick = async () => {
    collectEditor();
    const u = cur.units.find(x => x.key === b.dataset.mtdel); if(!u) return;
    const n = mtLinesOf(cur, u.key).length;
    if(n && !(await relayConfirm({ message: relayFmt('Remove unit {u} and its {n} lines from this invoice?', { u: u.unit_number || '', n }), confirmText: relayFmt('Remove'), danger: true }))) return;
    cur.lines = cur.lines.filter(l => l._uk !== u.key); cur.units = cur.units.filter(x => x !== u);
    if(MT.open === u.key) MT.open = cur.units.length ? cur.units[0].key : null;
    estRedrawLines();
  });
}
