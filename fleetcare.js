// ============================================================
// RelayFleet — v2 features 7, 8 and 13 (migration 0081). Decided by Douglas, 27 Nov.
//  7. Parts & inventory → Received invoices: every vendor invoice received, with its photo.
//  8. On each unit: maintenance schedules (every X days / miles / engine hours, whichever first), the DOT annual, and
//     documents with expiry dates. Units → "Due for service": what is due or coming up; the shop clicks to make the work
//     order (never automatic). Fleets see what is due on their units.
// 13. QR stickers: print a sheet from Units (or one from the unit), turn a sticker off. Drivers scan it and report defects
//     (report.html); reports land in the shop's request queue; fleets see their units' reports.
// ============================================================
const FC_QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
const FC_STATUS = { due: ['overdue', 'Due'], soon: ['waiting', 'Coming up'], ok: ['arrived', 'OK'], unknown: ['pending', 'No inspection on file'], expired: ['overdue', 'Expired'] };
const FC_DOC = { registration: 'Registration', insurance: 'Insurance', permit: 'Permit', ifta: 'IFTA', other: 'Other' };
function fcShop(){ return !!session && session.role === 'shop'; }
function fcCanEdit(){ return fcShop() && (typeof can !== 'function' || can('inventory')); }
function fcDate(d){ return d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
function fcBadge(st){ const [cls, label] = FC_STATUS[st] || ['pending', st]; return `<span class="badge ${cls}"><span class="bd"></span>${esc(label)}</span>`; }
function fcEvery(s){
  if(s.kind === 'dot_annual') return 'Every 12 months (FMCSA 396.17)';
  return [s.every_days ? relayFmt('every {n} days', { n: s.every_days }) : '', s.every_miles ? relayFmt('every {n} miles', { n: Number(s.every_miles).toLocaleString() }) : '',
    s.every_hours ? relayFmt('every {n} engine hours', { n: Number(s.every_hours).toLocaleString() }) : ''].filter(Boolean).join(' or ') + ', whichever comes first';
}
function fcWhen(s){
  const bits = [];
  if(s.due_on) bits.push(relayFmt('due {d}', { d: fcDate(s.due_on) }));
  if(s.miles_left != null) bits.push(s.miles_left <= 0 ? relayFmt('{n} miles over', { n: Math.abs(s.miles_left).toLocaleString() }) : relayFmt('{n} miles left', { n: Number(s.miles_left).toLocaleString() }));
  if(s.hours_left != null) bits.push(s.hours_left <= 0 ? relayFmt('{n} hours over', { n: Math.abs(s.hours_left) }) : relayFmt('{n} hours left', { n: s.hours_left }));
  return bits.join(' · ');
}

// ---------------- 7. Received invoices ----------------
async function fcReceivedInvoices(){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = typeof skelRows === 'function' ? skelRows(4) : '';
  if(typeof openFormSheet === 'function') openFormSheet('Received invoices', [wrap]);
  const { data, error } = await sb.from('vendor_bills').select('id, vendor_name, bill_number, bill_date, total, line_count, created_at, photo_path').eq('org_id', session.orgId).order('created_at', { ascending: false }).limit(50);
  if(error){ wrap.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  wrap.innerHTML = (data || []).length ? `<p class="meta">The last 50 vendor invoices received into stock.</p>${data.map(b => `<div class="ro-inv fc-bill"><span><b>${esc(b.vendor_name)}</b>${b.bill_number ? ' · #' + esc(b.bill_number) : ''}
      <span class="meta"> · ${esc(fcDate(b.bill_date || b.created_at))} · ${esc(relayFmt(b.line_count === 1 ? '{n} line' : '{n} lines', { n: b.line_count }))}</span></span>
      <b>${b.total != null ? '$' + Number(b.total).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}</b>
      ${b.photo_path ? `<button type="button" class="text-btn" data-fcbill="${esc(b.photo_path)}">Invoice photo</button>` : '<span class="meta">No photo</span>'}</div>`).join('')}`
    : '<p class="meta">No vendor invoices received yet. Use "Scan vendor invoice" to receive parts from a photo.</p>';
  wrap.querySelectorAll('[data-fcbill]').forEach(b => b.onclick = async () => {
    const { data: u, error: e } = await sb.storage.from('vendor-bills').createSignedUrls([b.dataset.fcbill], 600);
    const url = !e && u && u[0] && u[0].signedUrl; if(!url){ relayNotice('The photo could not be opened.', { kind: 'error' }); return; }
    const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  });
}

// ---------------- 8. the unit's maintenance, documents and QR sticker ----------------
async function fcUnitBox(u){
  const body = document.getElementById('unitBody'); if(!body || !u || !session) return;
  let box = document.getElementById('fcUnit');
  if(!box){ box = document.createElement('section'); box.id = 'fcUnit'; box.className = 'ro-sec fc-unit'; body.appendChild(box); }
  box.dataset.unit = u.id;
  const { data, error } = await sb.rpc('unit_maintenance', { p_unit: u.id });
  if(box.dataset.unit !== String(u.id)) return;
  if(error){ box.innerHTML = ''; return; }
  const m = data || {}, edit = fcCanEdit(), hasDot = (m.schedules || []).some(s => s.kind === 'dot_annual');
  box.innerHTML = `<h4>Maintenance schedules</h4>
    <p class="meta">${esc(relayFmt('Now: {m} miles · {h} engine hours', { m: m.odometer != null ? Number(m.odometer).toLocaleString() : '—', h: m.engine_hours != null ? Number(m.engine_hours).toLocaleString() : '—' }))}</p>
    ${(m.schedules || []).map(s => `<div class="ro-inv fc-sched"><span><b>${esc(s.name)}</b> ${fcBadge(s.status)}<br><span class="meta">${esc(fcEvery(s))}${fcWhen(s) ? ' · ' + esc(fcWhen(s)) : ''}${s.last_done_on ? ' · ' + esc(relayFmt('last done {d}', { d: fcDate(s.last_done_on) })) : ''}</span></span>
        <span class="fc-acts">${edit && s.status === 'due' && s.kind !== 'dot_annual' || edit && s.kind === 'dot_annual' && ['due', 'soon'].includes(s.status) ? `<button type="button" class="ghost-btn" data-fcwo="${s.id}">${s.open_job_id ? 'Open the work order' : 'Make the work order'}</button>` : ''}
          ${edit ? `<button type="button" class="text-btn" data-fcsch="${s.id}">Change</button><button type="button" class="text-btn danger" data-fcschdel="${s.id}">Remove</button>` : ''}</span></div>`).join('') || '<p class="meta">No schedules yet.</p>'}
    ${edit ? `<div class="sk-row"><button type="button" class="ghost-btn" id="fcAddSch">+ Schedule</button>${hasDot ? '' : '<button type="button" class="ghost-btn" id="fcAddDot">+ DOT annual (12 months)</button>'}</div>` : ''}
    <h4>Documents</h4>
    ${(m.documents || []).map(d => `<div class="ro-inv"><span><b>${esc(d.name || FC_DOC[d.kind] || d.kind)}</b> ${d.status === 'ok' ? '' : fcBadge(d.status)}<br><span class="meta">${esc(FC_DOC[d.kind] || d.kind)} · ${esc(relayFmt(d.days_left < 0 ? 'expired {d}' : 'expires {d}', { d: fcDate(d.expires_on) }))}${d.note ? ' · ' + esc(d.note) : ''}</span></span>
        ${edit ? `<span class="fc-acts"><button type="button" class="text-btn" data-fcdoc="${d.id}">Change</button><button type="button" class="text-btn danger" data-fcdocdel="${d.id}">Remove</button></span>` : ''}</div>`).join('') || '<p class="meta">No documents yet. Add the registration, insurance or permits to be reminded before they expire.</p>'}
    ${edit ? '<div class="sk-row"><button type="button" class="ghost-btn" id="fcAddDoc">+ Document</button></div>' : ''}
    ${edit ? `<h4>QR sticker</h4><p class="meta">Drivers scan it with their phone camera to report a problem. Their report comes into your Requests.</p>
      <div class="sk-row"><button type="button" class="ghost-btn" id="fcQrPrint">Print this unit's sticker</button><button type="button" class="text-btn danger" id="fcQrOff">Turn this sticker off</button></div>` : ''}`;
  const again = () => fcUnitBox(u);
  box.querySelectorAll('[data-fcwo]').forEach(b => b.onclick = () => fcMakeWorkOrder(Number(b.dataset.fcwo)));
  box.querySelectorAll('[data-fcsch]').forEach(b => b.onclick = () => fcScheduleForm(u, (m.schedules || []).find(s => s.id === Number(b.dataset.fcsch)), again));
  box.querySelectorAll('[data-fcschdel]').forEach(b => b.onclick = async () => { if(!(await relayConfirm({ message: 'Remove this schedule?', confirmText: 'Remove', danger: true }))) return; const { error: e } = await sb.rpc('remove_schedule', { p_id: Number(b.dataset.fcschdel) }); if(e){ relayFail(e, 'Could not remove it'); return; } again(); });
  box.querySelectorAll('[data-fcdoc]').forEach(b => b.onclick = () => fcDocForm(u, (m.documents || []).find(d => d.id === Number(b.dataset.fcdoc)), again));
  box.querySelectorAll('[data-fcdocdel]').forEach(b => b.onclick = async () => { if(!(await relayConfirm({ message: 'Remove this document?', confirmText: 'Remove', danger: true }))) return; const { error: e } = await sb.rpc('remove_unit_document', { p_id: Number(b.dataset.fcdocdel) }); if(e){ relayFail(e, 'Could not remove it'); return; } again(); });
  const as = document.getElementById('fcAddSch'); if(as) as.onclick = () => fcScheduleForm(u, null, again);
  const ad = document.getElementById('fcAddDot'); if(ad) ad.onclick = async () => { const { error: e } = await sb.rpc('save_schedule', { p_id: null, p_unit: u.id, p: { kind: 'dot_annual' } }); if(e){ relayFail(e, 'Could not add it'); return; } again(); };
  const adoc = document.getElementById('fcAddDoc'); if(adoc) adoc.onclick = () => fcDocForm(u, null, again);
  const qp = document.getElementById('fcQrPrint'); if(qp) qp.onclick = () => fcPrintStickers([u.id]);
  const qo = document.getElementById('fcQrOff'); if(qo) qo.onclick = async () => {
    if(!(await relayConfirm({ message: 'Turn this unit\'s sticker off? Scanning it will stop working at once. Print a new sticker to start again.', confirmText: 'Turn off', danger: true }))) return;
    const { error: e } = await sb.rpc('reset_unit_qr', { p_unit: u.id }); if(e){ relayFail(e, 'Could not turn it off'); return; } if(typeof recordsToast === 'function') recordsToast('Sticker turned off');
  };
}
function fcScheduleForm(u, s, done){
  const x = s || { name: '', every_days: '', every_miles: '', every_hours: '' };
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = `${x.kind === 'dot_annual' ? '<p class="meta">The DOT annual follows the last FMCSA 396.17 inspection done in Relay. Enter when it was last done if it was done elsewhere.</p>' : `
    <div class="field"><label for="fcsName">Name</label><input id="fcsName" maxlength="80" value="${esc(x.name)}" placeholder="e.g. PM A"></div>
    <div class="rec-grid"><div class="field"><label for="fcsDays">Every … days</label><input id="fcsDays" type="number" min="1" value="${x.every_days || ''}"></div>
      <div class="field"><label for="fcsMiles">Every … miles</label><input id="fcsMiles" type="number" min="1" value="${x.every_miles || ''}"></div>
      <div class="field"><label for="fcsHours">Every … engine hours</label><input id="fcsHours" type="number" min="1" value="${x.every_hours || ''}"></div></div>
    <p class="meta">Whichever comes first.</p>`}
    <div class="rec-grid"><div class="field"><label for="fcsLast">Last done on</label><input id="fcsLast" type="date" value="${esc(x.last_done_on || '')}"></div>
      ${x.kind === 'dot_annual' ? '' : `<div class="field"><label for="fcsLastMi">at … miles</label><input id="fcsLastMi" type="number" min="0" value="${x.last_done_miles ?? ''}"></div>`}</div>
    ${s ? '' : `<label class="check-row"><input type="checkbox" id="fcsAll"> Add it to every active unit of this customer too</label>`}
    <p class="form-error" id="fcsErr" role="alert"></p><button type="button" class="btn-primary" id="fcsSave">Save</button>`;
  if(typeof openFormSheet === 'function') openFormSheet(s ? 'Schedule' : 'New schedule', [wrap]);
  wrap.querySelector('#fcsSave').onclick = async () => {
    const v = (id) => { const e = wrap.querySelector(id); return e ? e.value.trim() : ''; };
    const p = x.kind === 'dot_annual' ? { kind: 'dot_annual', last_done_on: v('#fcsLast') } : { name: v('#fcsName'), every_days: v('#fcsDays'), every_miles: v('#fcsMiles'), every_hours: v('#fcsHours'), last_done_on: v('#fcsLast'), last_done_miles: v('#fcsLastMi') };
    let res;
    const all = wrap.querySelector('#fcsAll');
    if(all && all.checked && u.customer_id){
      const { data: list } = await sb.from('units').select('id').eq('org_id', session.orgId).eq('customer_id', u.customer_id).eq('active', true);
      res = await sb.rpc('add_schedule_to_units', { p_units: (list || []).map(r => r.id), p });
    } else res = await sb.rpc('save_schedule', { p_id: s ? s.id : null, p_unit: u.id, p });
    if(res.error){ wrap.querySelector('#fcsErr').textContent = friendlyError(res.error).message; return; }
    if(typeof closeFormSheet === 'function') closeFormSheet(); if(typeof recordsToast === 'function') recordsToast('Saved'); done();
  };
}
function fcDocForm(u, d, done){
  const x = d || { kind: 'registration', name: '', expires_on: '', note: '' };
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = `<div class="rec-grid"><div class="field"><label for="fcdKind">What it is</label><select id="fcdKind">${Object.entries(FC_DOC).map(([k, l]) => `<option value="${k}"${x.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="fcdName">Name (optional)</label><input id="fcdName" maxlength="80" value="${esc(x.name || '')}" placeholder="e.g. Progressive policy"></div>
      <div class="field"><label for="fcdExp">Expires on</label><input id="fcdExp" type="date" value="${esc(x.expires_on || '')}"></div>
      <div class="field rec-span"><label for="fcdNote">Note (optional)</label><input id="fcdNote" maxlength="300" value="${esc(x.note || '')}"></div></div>
    <p class="meta">You are reminded 30 and 7 days before it expires.</p><p class="form-error" id="fcdErr" role="alert"></p><button type="button" class="btn-primary" id="fcdSave">Save</button>`;
  if(typeof openFormSheet === 'function') openFormSheet(d ? 'Document' : 'New document', [wrap]);
  wrap.querySelector('#fcdSave').onclick = async () => {
    const { error } = await sb.rpc('save_unit_document', { p_id: d ? d.id : null, p_unit: u.id, p: { kind: wrap.querySelector('#fcdKind').value, name: wrap.querySelector('#fcdName').value, expires_on: wrap.querySelector('#fcdExp').value, note: wrap.querySelector('#fcdNote').value } });
    if(error){ wrap.querySelector('#fcdErr').textContent = friendlyError(error).message; return; }
    if(typeof closeFormSheet === 'function') closeFormSheet(); if(typeof recordsToast === 'function') recordsToast('Saved'); done();
  };
}
async function fcMakeWorkOrder(scheduleId){
  const { data, error } = await sb.rpc('create_due_work_order', { p_schedule: scheduleId });
  if(error){ relayFail(error, 'Could not make the work order'); return; }
  if(typeof closeUnitHistory === 'function') closeUnitHistory();
  if(typeof openRepairOrder === 'function') openRepairOrder(Number(data));
  fcDueList();
}

// ---------------- 8. Units → Due for service ----------------
async function fcDueList(){
  const box = document.getElementById('dueBox'); if(!box || !fcShop()) return;
  const { data, error } = await sb.rpc('due_list');
  if(error){ box.innerHTML = ''; return; }
  const rows = data || [];
  if(!rows.length){ box.innerHTML = ''; return; }
  const open = box.querySelector('details') ? box.querySelector('details').open : rows.some(r => ['due', 'expired'].includes(r.status));
  box.innerHTML = `<details class="card fc-due-card"${open ? ' open' : ''}><summary><b>${esc(relayFmt('Due for service ({n})', { n: rows.length }))}</b>
      <span class="meta">${esc(relayFmt('{d} due now, {s} coming up', { d: rows.filter(r => ['due', 'expired'].includes(r.status)).length, s: rows.filter(r => r.status === 'soon').length }))}</span></summary>
    ${rows.map(r => `<div class="ro-inv fc-due-row"><span><b>${esc(r.unit || 'Unit')}</b> · ${esc(r.name)} ${fcBadge(r.status)}<br><span class="meta">${esc(r.customer || '')}${r.type !== 'document' && fcWhen(r) ? ' · ' + esc(fcWhen(r)) : ''}${r.type === 'document' ? ' · ' + esc(relayFmt(r.status === 'expired' ? 'expired {d}' : 'expires {d}', { d: fcDate(r.due_on) })) : ''}</span></span>
      <span class="fc-acts">${r.type === 'schedule' && fcCanEdit() ? `<button type="button" class="ghost-btn" data-fcwo="${r.id}">${r.open_job_id ? 'Open the work order' : 'Make the work order'}</button>` : ''}<button type="button" class="text-btn" data-fcunit="${r.unit_id}">Unit</button></span></div>`).join('')}</details>`;
  box.querySelectorAll('[data-fcwo]').forEach(b => b.onclick = () => fcMakeWorkOrder(Number(b.dataset.fcwo)));
  box.querySelectorAll('[data-fcunit]').forEach(b => b.onclick = () => { if(typeof openUnitHistory === 'function') openUnitHistory(Number(b.dataset.fcunit)); });
}

// ---------------- 13. QR stickers ----------------
function fcLoadQr(){
  if(window.qrcode) return Promise.resolve(window.qrcode);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = FC_QR_LIB;
    s.onload = () => window.qrcode ? res(window.qrcode) : rej(new Error('The QR maker did not load.')); s.onerror = () => rej(new Error('The QR maker could not be loaded. Check the connection.')); document.head.appendChild(s); });
}
function fcQrSvg(lib, text){ const q = lib(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
async function fcStickerPicker(){
  const { data, error } = await sb.from('units').select('id, unit_number, unit_type, customer_id, customers(company_name)').eq('org_id', session.orgId).eq('active', true).order('unit_number').limit(1000);
  if(error){ relayFail(error, 'Could not load the units'); return; }
  const units = data || [];
  const custs = [...new Map(units.filter(u => u.customer_id).map(u => [u.customer_id, (u.customers && u.customers.company_name) || 'Customer'])).entries()];
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = `<p class="meta">Each unit gets its own sticker. Drivers scan it with their phone camera to report a problem; it never shows the unit's records or prices.</p>
    <div class="sk-row"><select id="fcqCust" aria-label="Customer"><option value="">All customers</option>${custs.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select>
      <button type="button" class="text-btn" id="fcqAll">Choose all</button><button type="button" class="text-btn" id="fcqNone">Choose none</button></div>
    <div class="fc-qr-list" id="fcqList"></div><p class="form-error" id="fcqErr" role="alert"></p><button type="button" class="btn-primary" id="fcqGo">Print stickers</button>`;
  if(typeof openFormSheet === 'function') openFormSheet('QR stickers', [wrap]);
  const draw = () => { const c = wrap.querySelector('#fcqCust').value;
    wrap.querySelector('#fcqList').innerHTML = units.filter(u => !c || String(u.customer_id) === c).map(u => `<label class="check-row"><input type="checkbox" value="${u.id}" checked> ${esc(u.unit_number)}<span class="meta"> · ${esc((u.customers && u.customers.company_name) || 'No customer')}</span></label>`).join('') || '<p class="meta">No active units.</p>'; };
  wrap.querySelector('#fcqCust').onchange = draw; draw();
  wrap.querySelector('#fcqAll').onclick = () => wrap.querySelectorAll('#fcqList input').forEach(i => { i.checked = true; });
  wrap.querySelector('#fcqNone').onclick = () => wrap.querySelectorAll('#fcqList input').forEach(i => { i.checked = false; });
  wrap.querySelector('#fcqGo').onclick = () => { const ids = [...wrap.querySelectorAll('#fcqList input:checked')].map(i => Number(i.value));
    if(!ids.length){ wrap.querySelector('#fcqErr').textContent = 'Choose at least one unit.'; return; } fcPrintStickers(ids); };
}
async function fcPrintStickers(ids){
  try {
    const [{ data, error }, lib] = await Promise.all([sb.rpc('unit_qr_codes', { p_units: ids }), fcLoadQr()]);
    if(error) throw error;
    const shop = session.orgName || '';
    const html = `<div class="fc-sheet">${(data || []).map(c => `<div class="fc-sticker">${fcQrSvg(lib, location.origin + '/report.html?u=' + c.token)}
        <div><b>${esc(c.unit)}</b><span>${esc(shop)}</span><em>Scan to report a problem</em></div></div>`).join('')}</div>`;
    if(typeof closeFormSheet === 'function') closeFormSheet();
    if(typeof printHtml === 'function') printHtml(html, 'QR stickers');
  } catch(e){ relayFail(e, 'Could not make the stickers'); }
}

// ---------------- the fleet portal: what is due, and drivers' reports ----------------
async function fcFleetDue(){
  const box = document.getElementById('fleetAttention'); if(!box || !session || session.role !== 'fleet') return;
  const [due, reps] = await Promise.all([sb.rpc('due_list'), sb.rpc('fleet_unit_reports')]);
  const items = [];
  (due.data || []).forEach(r => items.push(`<div class="attn-row${['due', 'expired'].includes(r.status) ? ' attn-overdue' : ''}"><div><b>${esc(relayFmt('Unit {u}: {n}', { u: r.unit || '', n: r.name }))}</b>
      <div class="meta">${esc(typeof fleetOrgName === 'function' ? fleetOrgName(r.org_id) : '')}${r.type !== 'document' && fcWhen(r) ? ' · ' + esc(fcWhen(r)) : ''}${r.type === 'document' ? ' · ' + esc(relayFmt(r.status === 'expired' ? 'expired {d}' : 'expires {d}', { d: fcDate(r.due_on) })) : ''}</div></div>${fcBadge(r.status)}</div>`));
  (reps.data || []).filter(r => r.status === 'pending').slice(0, 10).forEach(r => items.push(`<div class="attn-row"><div><b>${esc(relayFmt('Unit {u}: driver report', { u: r.unit || '' }))}${r.urgent ? ' · URGENT' : ''}</b>
      <div class="meta">${esc(String(r.what || '').replace(/^Driver report \(QR\): /, ''))} · ${esc(fcDate(r.created_at))} · ${esc(typeof fleetOrgName === 'function' ? fleetOrgName(r.org_id) : '')}</div></div><span class="badge waiting"><span class="bd"></span>Sent to the shop</span></div>`));
  if(!items.length) return;
  const empty = box.querySelector('.empty-note'); if(empty) empty.remove();
  box.insertAdjacentHTML('beforeend', items.join(''));
}

// open the due list with Units; the sticker button in the Units toolbar
document.addEventListener('click', (e) => {
  if(!e.target.closest) return;
  if(e.target.closest('.dash-tab[data-target="shop-units"]')) setTimeout(fcDueList, 40);
  if(e.target.closest('#unitsQrBtn')) fcStickerPicker();
});
