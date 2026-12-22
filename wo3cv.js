// ============================================================
// Relay v2.60 — change the customer and the vehicle inside the work order (work order fix plan step 4; Douglas 19 Dec: "within the
// work order or invoice they should be able to edit the customer and vehicle info … enter the VIN number and relay should
// automatically fill up all info or just scan"). One window, two sides:
//  - Customer: search your customers and pick one, or add a new one (name, phone, email).
//  - Vehicle: pick one of that customer's units, or add / fix one: type the VIN (Relay fills year, make, model, engine and truck or
//    trailer from the free US government VIN service, as on the units page) or Scan it with the camera; unit number, plate, miles.
// Save puts both on the work order (and on its draft estimate or invoice) and refreshes the work order in place.
// Uses existing tables only; the database rules decide what each person may change.
// ============================================================
const CV_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const cvUnitLabel = u => [u.unit_type === 'truck' ? CV_T('Truck') : u.unit_type === 'trailer' ? CV_T('Trailer') : '', u.unit_number].filter(Boolean).join(' ');
const cvYmm = u => [u.year, u.make, u.model].filter(Boolean).join(' ');

async function wo3CustVeh(job){
  if(typeof session !== 'object' || !session || !session.orgId) return;
  const org = job.org_id || session.orgId;
  const [cr, ur] = await Promise.all([
    sb.from('customers').select('id, company_name, phone, email, active').eq('org_id', org).order('company_name').limit(3000),
    sb.from('units').select('id, customer_id, unit_number, unit_type, vin, year, make, model, engine, plate, plate_state, odometer, active').eq('org_id', org).order('unit_number').limit(5000)]);
  const custs = (cr.data || []).filter(c => c.active !== false), units = (ur.data || []).filter(u => u.active !== false);
  const st = { custId: job.customer_id || null, unitId: job.unit_id || null, newCust: false, unitMode: job.unit_id ? 'pick' : (job.customer_id ? 'pick' : 'new'), q: '' };
  document.querySelectorAll('.cv-modal').forEach(x => x.remove());
  const ov = document.createElement('div'); ov.className = 'cv-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', CV_T('Customer and vehicle'));
  ov.innerHTML = `<div class="cv-card"><div class="cv-head"><div><h3>${esc(CV_T('Customer and vehicle'))}</h3><p>${esc(job.ro_number || '')}</p></div><button type="button" class="cv-x" data-cvx aria-label="${esc(CV_T('Close'))}">×</button></div>
    <div class="cv-cols"><section class="cv-side" id="cvCust"></section><section class="cv-side" id="cvVeh"></section></div>
    <p class="form-error cv-err" id="cvErr" role="alert"></p>
    <div class="cv-foot"><button type="button" class="ghost-btn" data-cvx>${esc(CV_T('Cancel'))}</button><button type="button" class="cv-save" id="cvSave">${esc(CV_T('Save to the work order'))}</button></div></div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if(e.key === 'Escape' && !document.querySelector('.scan-box')){ e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  ov.querySelectorAll('[data-cvx]').forEach(b => b.onclick = close);

  const drawCust = () => {
    const box = $('cvCust'), cur = custs.find(c => c.id === st.custId);
    const q = st.q.toLowerCase(), list = custs.filter(c => !q || (c.company_name + ' ' + (c.phone || '') + ' ' + (c.email || '')).toLowerCase().includes(q)).slice(0, 8);
    box.innerHTML = `<h4>👤 ${esc(CV_T('Customer'))}</h4>
      ${st.newCust ? `<div class="cv-new"><label>${esc(CV_T('Company or name'))}<input class="cv-in" id="cvCName" maxlength="160"></label>
          <label>${esc(CV_T('Phone'))}<input class="cv-in" id="cvCPhone" type="tel" maxlength="40"></label><label>${esc(CV_T('Email'))}<input class="cv-in" id="cvCEmail" type="email" maxlength="200"></label>
          <button type="button" class="cv-link" id="cvCBack">← ${esc(CV_T('Pick an existing customer'))}</button></div>`
      : `${cur ? `<div class="cv-chosen"><b>${esc(cur.company_name)}</b><small>${esc([cur.phone, cur.email].filter(Boolean).join(' · '))}</small></div>` : `<p class="cv-hint">${esc(CV_T('No customer on this work order yet.'))}</p>`}
        <input type="search" class="cv-in" id="cvCQ" value="${esc(st.q)}" placeholder="${esc(CV_T('Search customers (name, phone, email)…'))}" aria-label="${esc(CV_T('Search customers'))}" autocomplete="off">
        <div class="cv-list">${list.map(c => `<button type="button" class="cv-row${c.id === st.custId ? ' on' : ''}" data-cid="${c.id}"><b>${esc(c.company_name)}</b><small>${esc([c.phone, c.email].filter(Boolean).join(' · '))}</small></button>`).join('') || `<p class="cv-hint">${esc(CV_T('No customer matches.'))}</p>`}</div>
        <button type="button" class="cv-link" id="cvCNew">+ ${esc(CV_T('New customer'))}</button>`}`;
    const qi = $('cvCQ'); if(qi){ qi.oninput = () => { st.q = qi.value; const pos = qi.selectionStart; drawCust(); const n = $('cvCQ'); n.focus(); try { n.setSelectionRange(pos, pos); } catch(_){} }; }
    box.querySelectorAll('[data-cid]').forEach(b => b.onclick = () => { const id = Number(b.dataset.cid); if(id !== st.custId){ st.custId = id; const mine = units.filter(u => u.customer_id === id); st.unitId = mine.length === 1 ? mine[0].id : null; st.unitMode = mine.length ? 'pick' : 'new'; } drawCust(); drawVeh(); });
    if($('cvCNew')) $('cvCNew').onclick = () => { st.newCust = true; st.custId = null; st.unitId = null; st.unitMode = 'new'; drawCust(); drawVeh(); setTimeout(() => $('cvCName') && $('cvCName').focus(), 20); };
    if($('cvCBack')) $('cvCBack').onclick = () => { st.newCust = false; drawCust(); drawVeh(); };
  };
  const drawVeh = () => {
    const box = $('cvVeh');
    const mine = units.filter(u => st.custId ? u.customer_id === st.custId : u.id === st.unitId);
    const cur = units.find(u => u.id === st.unitId) || null;
    const form = st.unitMode !== 'pick';
    const v = st.unitMode === 'edit' && cur ? cur : {};
    box.innerHTML = `<h4>🚚 ${esc(CV_T('Vehicle'))}</h4>
      ${!form ? `<div class="cv-list">${mine.map(u => `<button type="button" class="cv-row${u.id === st.unitId ? ' on' : ''}" data-uid="${u.id}"><b>${esc(cvUnitLabel(u))}</b><small>${esc([cvYmm(u), u.vin ? 'VIN ' + u.vin : ''].filter(Boolean).join(' · '))}</small></button>`).join('')
          || `<p class="cv-hint">${esc(CV_T(st.custId ? 'This customer has no vehicles yet.' : 'Pick the customer first, or add the vehicle.'))}</p>`}</div>
        <div class="cv-rowbtns">${cur ? `<button type="button" class="cv-link" id="cvUEdit">✎ ${esc(CV_T('Fix this vehicle (VIN, plate, miles)'))}</button>` : ''}<button type="button" class="cv-link" id="cvUNew">+ ${esc(CV_T('New vehicle'))}</button></div>`
      : `<div class="cv-new">
          <label>${esc(CV_T('VIN'))}<span class="cv-vin"><input class="cv-in cv-mono" id="cvVin" maxlength="17" autocapitalize="characters" value="${esc(v.vin || '')}" placeholder="${esc(CV_T('17 characters'))}">
            <button type="button" class="cv-btn" id="cvVinGo">${esc(CV_T('Look up'))}</button><button type="button" class="cv-btn" id="cvVinScan">📷 ${esc(CV_T('Scan'))}</button></span></label>
          <p class="cv-vinmsg" id="cvVinMsg" role="status"></p>
          <div class="cv-g2"><label>${esc(CV_T('Unit number'))}<input class="cv-in" id="cvUNum" maxlength="60" value="${esc(v.unit_number || '')}"></label>
            <label>${esc(CV_T('Type'))}<select class="cv-in" id="cvUType">${[['truck', 'Truck'], ['trailer', 'Trailer'], ['other', 'Other']].map(([k, l]) => `<option value="${k}"${(v.unit_type || 'truck') === k ? ' selected' : ''}>${esc(CV_T(l))}</option>`).join('')}</select></label>
            <label>${esc(CV_T('Year'))}<input class="cv-in" id="cvUYear" type="number" min="1950" max="2100" value="${esc(String(v.year || ''))}"></label>
            <label>${esc(CV_T('Make'))}<input class="cv-in" id="cvUMake" maxlength="60" value="${esc(v.make || '')}"></label>
            <label>${esc(CV_T('Model'))}<input class="cv-in" id="cvUModel" maxlength="60" value="${esc(v.model || '')}"></label>
            <label>${esc(CV_T('Engine'))}<input class="cv-in" id="cvUEngine" maxlength="80" value="${esc(v.engine || '')}"></label>
            <label>${esc(CV_T('Plate'))}<input class="cv-in" id="cvUPlate" maxlength="20" value="${esc(v.plate || '')}"></label>
            <label>${esc(CV_T('Miles'))}<input class="cv-in" id="cvUMiles" type="number" min="0" value="${esc(String(job.odometer != null ? job.odometer : v.odometer != null ? v.odometer : ''))}"></label></div>
          ${mine.length || cur ? `<button type="button" class="cv-link" id="cvUBack">← ${esc(CV_T('Pick a vehicle from the list'))}</button>` : ''}</div>`}`;
    box.querySelectorAll('[data-uid]').forEach(b => b.onclick = () => { st.unitId = Number(b.dataset.uid); drawVeh(); });
    if($('cvUNew')) $('cvUNew').onclick = () => { st.unitMode = 'new'; drawVeh(); setTimeout(() => $('cvVin') && $('cvVin').focus(), 20); };
    if($('cvUEdit')) $('cvUEdit').onclick = () => { st.unitMode = 'edit'; drawVeh(); };
    if($('cvUBack')) $('cvUBack').onclick = () => { st.unitMode = 'pick'; drawVeh(); };
    if($('cvVinGo')) $('cvVinGo').onclick = () => cvVinFill($('cvVin').value);
    if($('cvVin')) $('cvVin').addEventListener('input', () => { const c = typeof cleanVin === 'function' ? cleanVin($('cvVin').value) : $('cvVin').value.toUpperCase(); if(c.length === 17) cvVinFill(c); });
    if($('cvVinScan')) $('cvVinScan').onclick = () => { if(typeof openScanner === 'function') openScanner(CV_T('Scan the VIN'), code => cvVinFill(code), { vin: true }); };
  };
  // the VIN → year, make, model, engine, truck or trailer (the units page's lookup)
  const cvVinFill = async (raw) => {
    const msg = $('cvVinMsg'), set = (t, cls) => { if(msg){ msg.textContent = t; msg.className = 'cv-vinmsg ' + (cls || ''); } };
    const v = typeof cleanVin === 'function' ? cleanVin(raw) : String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if($('cvVin')) $('cvVin').value = v;
    const bad = typeof vinProblem === 'function' ? vinProblem(v) : (v.length === 17 ? '' : CV_T('A VIN has 17 characters.'));
    if(bad){ set(bad, 'warn'); if(v.length !== 17) return; }
    if(st.vinBusy === v) return; st.vinBusy = v;
    set(CV_T('Looking up the VIN…'));
    try {
      const d = typeof decodeVin === 'function' ? await decodeVin(v) : null;
      if(!d || (!d.make && !d.year)){ set(CV_T('The VIN service does not know this VIN. Check it, or fill in the details by hand.'), 'warn'); return; }
      const put = (id, val) => { const el = $(id); if(el && val) el.value = val; };
      put('cvUYear', d.year); put('cvUMake', d.make); put('cvUModel', d.model); put('cvUEngine', d.engine);
      if(d.type && $('cvUType')) $('cvUType').value = d.type;
      set(CV_T('Found: {v}', { v: [d.year, d.make, d.model].filter(Boolean).join(' ') }), 'good');
      if($('cvUNum') && !$('cvUNum').value.trim()){ $('cvUNum').value = v.slice(-6); }
    } catch(e){ set(e && e.message ? e.message : CV_T('The VIN service did not answer. Fill in the details by hand.'), 'warn'); }
    finally { st.vinBusy = null; }
  };
  drawCust(); drawVeh();

  $('cvSave').onclick = async () => {
    const err = $('cvErr'); err.textContent = '';
    const btn = $('cvSave'); btn.disabled = true;
    const stop = (m) => { err.textContent = m; btn.disabled = false; };
    try {
      // 1. the customer
      let cust = custs.find(c => c.id === st.custId) || null;
      if(st.newCust){
        const name = ($('cvCName').value || '').trim(); if(!name) return stop(CV_T('Enter the customer’s name.'));
        const { data, error } = await sb.from('customers').insert([{ org_id: job.org_id || session.orgId, company_name: name, phone: ($('cvCPhone').value || '').trim() || null, email: ($('cvCEmail').value || '').trim() || null }]).select('id, company_name, phone, email').single();
        if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message);
        cust = data; custs.push(data); st.custId = data.id; st.newCust = false;
      }
      // 2. the vehicle
      let unit = units.find(u => u.id === st.unitId) || null, miles = null;
      if(st.unitMode !== 'pick'){
        const val = id => ($(id) && $(id).value || '').trim();
        const vin = typeof cleanVin === 'function' ? cleanVin(val('cvVin')) : val('cvVin').toUpperCase();
        const row = { unit_number: val('cvUNum') || (vin ? vin.slice(-6) : ''), unit_type: val('cvUType') || 'truck', vin: vin || null, year: val('cvUYear') ? Number(val('cvUYear')) : null,
          make: val('cvUMake') || null, model: val('cvUModel') || null, engine: val('cvUEngine') || null, plate: val('cvUPlate') || null };
        miles = val('cvUMiles') !== '' ? Math.max(0, parseInt(val('cvUMiles'), 10) || 0) : null;
        if(!row.unit_number) return stop(CV_T('Enter the unit number or the VIN.'));
        if(vin && vin.length !== 17) return stop(CV_T('A VIN has 17 characters.'));
        if(st.unitMode === 'edit' && unit){
          const { error } = await sb.from('units').update(Object.assign({}, row, miles != null ? { odometer: miles } : {})).eq('id', unit.id);
          if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message);
          Object.assign(unit, row);
        } else {
          const { data, error } = await sb.from('units').insert([Object.assign({ org_id: job.org_id || session.orgId, customer_id: cust ? cust.id : null }, row, miles != null ? { odometer: miles } : {})]).select('id, customer_id, unit_number, unit_type, vin, year, make, model, engine, plate, odometer').single();
          if(error) return stop(typeof friendlyError === 'function' ? friendlyError(error).message : error.message);
          unit = data; units.push(data); st.unitId = data.id;
        }
      }
      // 3. the work order (and its draft estimate / invoice)
      const patch = { customer_id: cust ? cust.id : null, unit_id: unit ? unit.id : null };
      if(cust) patch.customer = cust.company_name;
      if(unit) patch.vehicle = unit.unit_number;
      if(miles != null) patch.odometer = miles;
      const { error: je } = await sb.from('jobs').update(patch).eq('id', job.id);
      if(je) return stop(typeof friendlyError === 'function' ? friendlyError(je).message : je.message);
      const docPatch = {}; if(cust) docPatch.customer_name = cust.company_name; if(unit) docPatch.unit_number = unit.unit_number; if(cust && cust.email) docPatch.customer_email = cust.email;
      if(Object.keys(docPatch).length) await sb.from('invoices').update(docPatch).eq('job_id', job.id).eq('status', 'draft');
      close();
      if(typeof recordsToast === 'function') recordsToast(CV_T('Saved on the work order'));
      if(typeof openRepairOrder === 'function') openRepairOrder(job.id);
    } catch(e){ stop(e && e.message ? e.message : String(e)); }
  };
}
