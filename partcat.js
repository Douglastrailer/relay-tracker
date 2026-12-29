// ============================================================
// RelayFleet — Parts & prices as a catalog (v2.41; v2.42: the only view, with everything the old list had).
// Parts & prices opens on 5 catalogs with a photo (Brakes, Suspension, Tires & wheels, Engine, Body), plus Services and
// Other parts. Tap one: those items as cards (photo, brand, name, part #, price, cost, stock, Add to estimate).
// Tap a card: the details (stock by location and bin, vendor, cost, core…) and every action the old rows had:
// Edit, Count, Move, History, Usage, Remove. The toolbar keeps search, vendor and category filters, the stock chips
// (All / Parts / Services / Low stock / Below zero / None on hand), the below-zero warning, the stock value, and the
// tools (Scan part, Scan many, Labels, Scan vendor invoice, Received invoices, Change prices — folded into "…").
// Photos: Relay's own library of example photos by part type (pp-*.jpg, made with Higgsfield), matched from the name.
// No database change. The old ids (invAdd, invSearch, invVendorFilter, invCatFilter, invPrices…) are kept.
// ============================================================
const PC_CATS = [
  ['brakes', 'Brakes', 'pp-tile-brakes.jpg'], ['suspension', 'Suspension', 'pp-tile-susp.jpg'], ['tires', 'Tires & wheels', 'pp-tile-tires.jpg'],
  ['engine', 'Engine', 'pp-tile-engine.jpg'], ['body', 'Body', 'pp-tile-body.jpg']];
// Part type: words in the name → [photo, catalog]. The most specific words come first.
const PC_TYPES = [
  [['glad hand', 'gladhand'], 'gladhands', 'brakes'], [['air dryer', 'dryer cartridge', 'desiccant'], 'airdryer', 'brakes'],
  [['abs sensor', 'abs wheel', 'wheel speed sensor', 'abs '], 'abssensor', 'brakes'], [['slack adj', 'slack'], 'slack', 'brakes'],
  [['brake chamber', 'chamber', 'spring brake', 'maxi'], 'chamber', 'brakes'], [['brake drum', 'drum'], 'drum', 'brakes'],
  [['brake shoe', 'shoe kit', 'shoes', 'lining', 'reline'], 'shoes', 'brakes'], [['brake pad', 'pads', 'pad set'], 'pads', 'brakes'],
  [['rotor'], 'rotor', 'brakes'], [['clutch brake'], 'clutchbrake', 'engine'], [['break valve', 'brake valve', 'relay valve', 'valve'], 'airdryer', 'brakes'],
  [['wheel seal', 'hub seal', 'oil seal'], 'wheelseal', 'tires'], [['tire', 'tyre', '22.5', '24.5'], 'tire', 'tires'], [['wheel', 'rim'], 'tirewheel', 'tires'],
  [['cab shock', 'coil over', 'coilover'], 'cabshock', 'suspension'], [['shock'], 'shock', 'suspension'], [['ball joint'], 'balljoint', 'suspension'],
  [['leaf spring', 'leaf', 'spring'], 'leaf', 'suspension'], [['air bag', 'air spring', 'airbag'], 'leaf', 'suspension'],
  [['oil filter', 'lube filter'], 'oilfilter', 'engine'], [['fuel filter', 'water separator', 'fuel/water'], 'fuelfilter', 'engine'], [['filter'], 'oilfilter', 'engine'],
  [['turbo'], 'turbo', 'engine'], [['belt'], 'belt', 'engine'], [['alternator'], 'alternator', 'engine'], [['battery', 'batteries'], 'battery', 'engine'],
  [['radiator hose', 'coolant hose', 'hose'], 'radhose', 'engine'], [['coolant', 'antifreeze', 'elc'], 'coolant', 'engine'],
  [['condenser', 'a/c', 'ac compressor'], 'accondenser', 'engine'], [['refrigerant', 'r-134', 'r134', 'r-404', 'freon'], 'refrigerant', 'engine'],
  [['engine oil', '15w', 'motor oil', 'hub oil', 'oil'], 'engineoil', 'engine'], [['def sensor', 'def '], 'defsensor', 'engine'],
  [['mirror'], 'mirror', 'body'], [['mud flap', 'mudflap'], 'mudflap', 'body'], [['headlight', 'head light', 'headlamp'], 'headlight', 'body'],
  [['tail light', 'taillight', 'stop light', 'marker', 'lamp', 'light', 'led'], 'taillight', 'body'], [['7-way', '7 way', 'pigtail', 'cord', 'cable', 'harness'], 'sevenway', 'body'],
  [['door seal', 'weatherstrip', 'seal kit'], 'doorseal', 'body'], [['lock rod', 'cam keeper', 'door handle', 'trailer lock', 'lock'], 'lockrod', 'body'],
  [['landing gear', 'gearbox'], 'lggearbox', 'body'], [['windshield', 'glass'], 'windshield', 'body']];
// The shop's own category text, when it clearly names a catalog.
const PC_CATWORDS = [['brakes', ['brake', 'air system', 'air brake']], ['suspension', ['suspension', 'steering']], ['tires', ['tire', 'tyre', 'wheel']],
  ['engine', ['engine', 'filter', 'cooling', 'electrical', 'fluid', 'oil', 'drivetrain', 'a/c']], ['body', ['body', 'door', 'light', 'trailer', 'glass', 'roof', 'floor']]];
const pcState = { items: [], totals: {}, loaded: false, cat: null, q: '', filter: 'all', vendor: '', category: '', inStock: false, sort: 'name', loading: null };

function pcType(i){
  const n = ' ' + String(i.name || '').toLowerCase() + ' ';
  return PC_TYPES.find(([words]) => words.some(w => n.includes(w))) || null;
}
function pcPhoto(i){ if(itemKind(i) === 'service') return null; const t = pcType(i); return t ? 'pp-' + t[1] + '.jpg' : null; }
function pcCatalog(i){
  if(itemKind(i) === 'service') return 'services';
  const c = String(i.category || '').toLowerCase();
  const byCat = c && PC_CATWORDS.find(([, words]) => words.some(w => c.includes(w)));
  if(byCat) return byCat[0];
  const t = pcType(i); return t ? t[2] : 'other';
}
function pcT(s){ return relayFmt(s); }   // plain words in the chosen language
function pcN(n, one, many){ return relayFmt(n === 1 ? one : many, { n }); }

// Every item of the shop (parts and services), 200 per call; the forms (Edit, Count, Move, History) read invState.items.
async function pcLoad(){
  if(pcState.loading) return pcState.loading;
  pcState.loading = (async () => {
    let all = [], off = 0, totals = {};
    for(let page = 0; page < 10; page++){   // up to 2,000 items
      const { data, error } = await sb.rpc('parts_page', { p_search: null, p_filter: 'all', p_vendor: null, p_category: null, p_offset: off, p_limit: 200 });
      if(error || !data) throw new Error(error ? error.message : 'Parts could not be loaded.');
      if(!page) totals = data.totals || {};
      const rows = data.rows || []; all = all.concat(rows); off += rows.length;
      if(!rows.length || all.length >= Number(data.count || 0)) break;
    }
    pcState.items = all; pcState.totals = totals; pcState.loaded = true;
    invState.items = all;   // Edit / Count / Move / History find the item here
    if(typeof updateLowStockBadge === 'function') updateLowStockBadge(Number(totals.low || 0));
    return all;
  })();
  try { return await pcState.loading; } finally { pcState.loading = null; }
}

const pcCam = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const pcWrench = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>';
const pcBox = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>';
function pcImg(i){
  const p = pcPhoto(i);
  if(p) return `<img src="${p}" alt="" loading="lazy" decoding="async">`;
  return itemKind(i) === 'service' ? `<span class="pc-nophoto pc-svc">${pcWrench}${esc(pcT('Service'))}</span>` : `<span class="pc-nophoto">${pcCam}${esc(pcT('No photo yet'))}</span>`;
}
function pcStock(i){
  if(itemKind(i) === 'service') return `<span class="pc-stock nc">${esc(pcT('Service'))}</span>`;
  if(!i.track_stock) return `<span class="pc-stock nc">${esc(pcT('Stock not counted'))}</span>`;
  const n = Number(i.on_hand || 0);
  return n < 0 ? `<span class="pc-stock out"><i></i>${esc(relayFmt('Below zero ({n})', { n: qtyFmt(n) }))}</span>`
    : n === 0 ? `<span class="pc-stock out"><i></i>${esc(pcT('Out of stock'))}</span>`
    : i.low ? `<span class="pc-stock low"><i></i>${esc(relayFmt('Only {n} left', { n: qtyFmt(n) }))}</span>`
    : `<span class="pc-stock"><i></i>${esc(relayFmt('{n} in stock', { n: qtyFmt(n) }))}</span>`;
}
const PC_FILTERS = [['all', 'All'], ['part', 'Parts'], ['service', 'Services'], ['low', 'Low stock'], ['negative', 'Below zero'], ['nostock', 'None on hand'], ['way', 'On the way'], ['noshelf', 'No shelf']];
function pcMatchFilter(i, f){
  const svc = itemKind(i) === 'service', n = Number(i.on_hand || 0);
  return f === 'part' ? !svc : f === 'service' ? svc : f === 'low' ? !!(i.track_stock && i.low) : f === 'negative' ? !!(i.track_stock && n < 0)
    : f === 'nostock' ? !!(i.track_stock && n === 0) : f === 'way' ? pgOnWay().has(i.id) : f === 'noshelf' ? !!(i.track_stock && !pgHasShelf(i)) : true;   // v2.63
}

// The Parts & prices screen.
async function renderPartsCatalog(panel){
  panel.innerHTML = `<div class="pc-top">
      <div class="pc-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input type="search" id="invSearch" placeholder="Search name, part #, brand, cross-reference, vendor" aria-label="Search parts" value="${esc(pcState.q)}"></div>
      <button type="button" class="ghost-btn" id="invFilterBtn" aria-expanded="false" aria-controls="invFilterBox">Filter</button>
      <details class="g2-more" id="invMore"><summary class="ghost-btn" aria-label="More">⋯</summary><div class="g2-more-menu">
        <button type="button" class="g2-item" id="invScanCode">Scan part</button><button type="button" class="g2-item" id="invScanMany">Scan many</button><button type="button" class="g2-item" id="invLabels">Labels</button>
        <button type="button" class="g2-item" id="invBills">Received invoices</button><button type="button" class="g2-item" id="invPrices">Change prices</button></div></details>
      <button type="button" class="ghost-btn" id="invScan">Receive parts</button>
      <button type="button" id="invAdd" title="Add a part or service">+ Add</button></div>
    <p class="pc-sum" id="invSummary"></p>
    <div class="pc-filter hidden" id="invFilterBox"><div class="pg-chips" id="invFilters"></div><div class="pc-filter-r"><select id="invVendorFilter" aria-label="Filter by vendor"><option value="">All vendors</option>${invState.vendors.filter(v => v.active).map(v => `<option value="${v.id}" ${String(pcState.vendor) === String(v.id) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
      <select id="invCatFilter" aria-label="Filter by category"><option value="">All categories</option></select>
      <button type="button" class="link" data-pclear>Clear the filters</button></div></div>
    <div id="invNeeds"></div>
    <div id="pcBody"><div class="skel-wrap" role="status" aria-busy="true"><span class="skel-sr">Loading</span><div class="skel-row"><span class="skel w60"></span></div><div class="skel-row"><span class="skel w40"></span></div></div></div>`;
  const $id = (x) => document.getElementById(x);
  $id('invAdd').onclick = () => openItemForm(null);
  $id('invPrices').onclick = () => openPriceChange();
  { const b = $id('invScan'); if(typeof startInvoiceScan === 'function') b.onclick = () => startInvoiceScan(); else b.remove(); }
  { const b = $id('invBills'); b.onclick = () => { if(typeof fcReceivedInvoices === 'function') fcReceivedInvoices(); }; }
  { const b = $id('invScanCode'); if(typeof inventoryScan === 'function') b.onclick = () => inventoryScan(); else b.remove(); }
  { const b = $id('invScanMany'); if(typeof openScanMany === 'function') b.onclick = () => openScanMany('receive'); else b.remove(); }
  { const b = $id('invLabels'); if(typeof openLabels === 'function') b.onclick = () => openLabels([]); else b.remove(); }
  $id('invFilterBtn').onclick = (e) => { const x = $id('invFilterBox'); if(!x) return; e.currentTarget.setAttribute('aria-expanded', String(!x.classList.toggle('hidden'))); };
  $id('invMore').onclick = (e) => { if(e.target.closest('.g2-item')) e.currentTarget.open = false; };
  let tm = null;
  $id('invSearch').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { pcState.q = e.target.value.trim(); pcDraw(); }, 200); };
  $id('invVendorFilter').onchange = (e) => { pcState.vendor = e.target.value; pcDraw(); };
  $id('invCatFilter').onchange = (e) => { pcState.category = e.target.value; pcDraw(); };
  panel.addEventListener('click', (e) => {
    const f = e.target.closest('[data-pfilter]'); if(f){ pcState.filter = f.dataset.pfilter; pcDraw(); return; }
    if(e.target.closest('[data-pclear]')){ Object.assign(pcState, { q: '', filter: 'all', vendor: '', category: '', cat: null, inStock: false });
      ['invSearch', 'invVendorFilter', 'invCatFilter'].forEach(x => { const el = $id(x); if(el) el.value = ''; }); pcDraw(); }
  });
  try { await pcLoad(); } catch(err){ const b = $id('pcBody'); if(b) b.innerHTML = `<div class="form-error">${esc(relayFmt("Parts couldn't be loaded: {m}", { m: err.message }))}</div>`; return; }
  if(!panel.isConnected) return;
  const cats = [...new Set(pcState.items.map(i => i.category).filter(Boolean))].sort();
  $id('invCatFilter').innerHTML = `<option value="">${esc(pcT('All categories'))}</option>` + cats.map(c => `<option value="${esc(c)}" ${pcState.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  pcDraw();
}

// v2.77: one line of totals, the jobs that wait ("Needs you"), and every other group behind Filter
const pcNarrowed = () => !!(pcState.q || pcState.filter !== 'all' || pcState.vendor || pcState.category);
function pcHeader(){
  const t = pcState.totals || {}, items = pcState.items;
  const count = (f) => items.filter(i => pcMatchFilter(i, f)).length;
  const chips = document.getElementById('invFilters');
  if(chips) chips.innerHTML = pgPartChips(count);
  const fb = document.getElementById('invFilterBtn'), on = [pcState.filter !== 'all', pcState.vendor, pcState.category].filter(Boolean).length;
  if(fb){ fb.textContent = on ? relayFmt('Filter ({n})', { n: on }) : pcT('Filter'); fb.classList.toggle('is-on', on > 0); }
  const needs = document.getElementById('invNeeds');
  if(needs) needs.innerHTML = pcState.cat || pcNarrowed() ? '' : pgNeeds(count);
  const sum = document.getElementById('invSummary');
  if(sum){
    const sell = items.reduce((s, i) => s + (i.track_stock && Number(i.on_hand) > 0 ? Number(i.on_hand) * Number(i.unit_price || 0) : 0), 0);
    sum.innerHTML = items.length ? [pcN(count('part'), '{n} part', '{n} parts'), count('service') ? pcN(count('service'), '{n} service', '{n} services') : ''].filter(Boolean).map(x => esc(x)).join(' · ')
      + (t.stock_value != null ? ' · ' + relayFmt(esc('Stock cost you {v}'), { v: `<b>${invMoney(t.stock_value)}</b>` }) : '') + ' · ' + relayFmt(esc('Sells for {v}'), { v: `<b>${invMoney(sell)}</b>` }) : '';
  }
}

function pcFiltered(){
  const q = pcState.q.toLowerCase();
  return pcState.items.filter(i => (!pcState.cat || pcCatalog(i) === pcState.cat) && pcMatchFilter(i, pcState.filter)
    && (!pcState.vendor || String(i.vendor_id) === String(pcState.vendor)) && (!pcState.category || i.category === pcState.category)
    && (!q || [i.name, i.part_number, i.brand, i.cross_ref, i.barcode, i.category, vendorName(i.vendor_id)].filter(Boolean).join(' ').toLowerCase().includes(q))
    && (!pcState.inStock || itemKind(i) === 'service' || !i.track_stock || Number(i.on_hand) > 0));
}

function pcDraw(){
  const body = document.getElementById('pcBody'); if(!body) return;
  pcHeader();
  if(!pcState.cat && !pcNarrowed()){
    const n = (k) => pcState.items.filter(i => pcCatalog(i) === k).length;
    const extra = [['services', 'Services', pcWrench], ['other', 'Other parts', pcBox]].filter(([k]) => n(k) > 0);
    body.innerHTML = pcState.items.length ? `<h3 class="pc-h">${esc(pcT('Shop by catalog'))}</h3>
      <div class="pc-cats">${PC_CATS.map(([k, l, img]) => `<button type="button" class="pc-cat" data-pccat="${k}"><img src="${img}" alt="" loading="lazy" decoding="async"><span><b>${esc(pcT(l))}</b><em>${esc(pcN(n(k), '{n} part', '{n} parts'))}</em></span></button>`).join('')}</div>
      ${extra.length ? `<div class="pc-more-cats">${extra.map(([k, l, ico]) => `<button type="button" class="pc-mini" data-pccat="${k}">${ico}<b>${esc(pcT(l))}</b><em>${n(k)}</em></button>`).join('')}</div>` : ''}
      <p class="meta pc-note">${esc(pcT('Photos are example photos chosen by Relay from the part name. The real part may look different.'))}</p>`
      : `<div class="empty-note"><b>${esc(pcT('No parts or services yet.'))}</b> <span class="empty-acts"><button type="button" class="ghost-btn" data-click="invAdd">${esc(pcT('Add a part or service'))}</button><button type="button" class="ghost-btn" data-click="openMigrate">${esc(pcT('Import a list'))}</button></span></div>`;
  } else {
    let list = pcFiltered();
    const by = { name: (a, b) => String(a.name).localeCompare(String(b.name)), low: (a, b) => Number(a.unit_price) - Number(b.unit_price),
      high: (a, b) => Number(b.unit_price) - Number(a.unit_price), stock: (a, b) => Number(b.on_hand || 0) - Number(a.on_hand || 0) };
    list = list.sort(by[pcState.sort] || by.name);
    const c = PC_CATS.find(x => x[0] === pcState.cat);
    const title = c ? pcT(c[1]) : pcState.cat === 'services' ? pcT('Services') : pcState.cat === 'other' ? pcT('Other parts') : pcState.q ? relayFmt('Results for “{q}”', { q: pcState.q }) : pcState.filter !== 'all' ? pcT((PC_FILTERS.find(f => f[0] === pcState.filter) || [])[1]) : pcT('All parts and services');
    body.innerHTML = `<div class="pc-crumb"><button type="button" class="link" id="pcHome">${esc(pcT('All catalogs'))}</button> › ${esc(title)}</div>
      <div class="pc-chips">${PC_CATS.map(([k, l, img]) => `<button type="button" class="pc-chip${pcState.cat === k ? ' on' : ''}" data-pccat="${k}"><img src="${img}" alt="">${esc(pcT(l))}</button>`).join('')}
        <button type="button" class="pc-chip${pcState.cat === 'services' ? ' on' : ''}" data-pccat="services">${pcWrench}${esc(pcT('Services'))}</button></div>
      <div class="pc-bar"><h3 class="pc-h">${esc(title)} <small>${esc(pcN(list.length, '{n} item', '{n} items'))}</small></h3>
        <div class="pc-bar-r"><label><input type="checkbox" id="pcIn" ${pcState.inStock ? 'checked' : ''}> ${esc(pcT('In stock only'))}</label>
          <select id="pcSort" aria-label="Sort"><option value="name">${esc(pcT('Name A–Z'))}</option><option value="low">${esc(pcT('Price: low to high'))}</option><option value="high">${esc(pcT('Price: high to low'))}</option><option value="stock">${esc(pcT('Most in stock'))}</option></select></div></div>
      <div class="pc-grid" id="invList">${list.map(pcCard).join('') || `<div class="empty-note">${esc(pcT('Nothing matches.'))} <button type="button" class="link" data-pclear>${esc(pcT('Clear the filters'))}</button></div>`}</div>`;
    document.getElementById('pcSort').value = pcState.sort;
    document.getElementById('pcSort').onchange = (e) => { pcState.sort = e.target.value; pcDraw(); };
    document.getElementById('pcIn').onchange = (e) => { pcState.inStock = e.target.checked; pcDraw(); };
    document.getElementById('pcHome').onclick = () => { Object.assign(pcState, { cat: null, q: '', filter: 'all', vendor: '', category: '' });
      ['invSearch', 'invVendorFilter', 'invCatFilter'].forEach(x => { const el = document.getElementById(x); if(el) el.value = ''; }); pcDraw(); };
  }
  body.querySelectorAll('[data-pccat]').forEach(b => b.onclick = () => { pcState.cat = b.dataset.pccat; pcDraw(); });
  body.querySelectorAll('[data-pcopen]').forEach(x => x.onclick = (e) => { if(e.target.closest('[data-pcadd], [data-pccount]')) return; pcDetail(pcState.items.find(i => i.id === Number(x.dataset.pcopen))); });
  body.querySelectorAll('[data-pccount]').forEach(x => x.onclick = (e) => { e.stopPropagation(); openCountForm(Number(x.dataset.pccount)); });
  body.querySelectorAll('[data-pcadd]').forEach(x => x.onclick = () => pcAddToEstimate(pcState.items.find(i => i.id === Number(x.dataset.pcadd))));
}

function pcCard(i){
  const svc = itemKind(i) === 'service', n = Number(i.on_hand || 0);
  const tag = svc ? '' : i.track_stock && n < 0 ? `<span class="pc-tag out">${esc(pcT('Below zero'))}</span>` : i.track_stock && n === 0 ? `<span class="pc-tag out">${esc(pcT('Out of stock'))}</span>`
    : i.track_stock && i.low ? `<span class="pc-tag low">${esc(pcT('Low stock'))}</span>` : '';
  const office = [i.cost != null ? pcT('Cost') + ' ' + invMoney(i.cost) : '', !svc && i.track_stock ? pcT('Min') + ' ' + qtyFmt(i.min_qty) : '', Number(i.core_charge) > 0 ? pcT('Core') + ' ' + invMoney(i.core_charge) : ''].filter(Boolean).join(' · ');
  return `<article class="pc-card${i.low ? ' is-low' : ''}${n < 0 ? ' is-neg' : ''}" data-pcopen="${i.id}" tabindex="0"><div class="pc-photo">${pcImg(i)}${tag}</div>
    <div class="pc-body">${i.brand ? `<span class="pc-brand">${esc(i.brand)}</span>` : ''}<span class="pc-name">${esc(i.name)}</span>
      ${i.part_number ? `<span class="pc-pn">${esc(pcT('Part #'))} ${esc(i.part_number)}</span>` : ''}
      <span class="pc-price">${invMoney(i.unit_price)}</span>${pcStock(i)}${office ? `<span class="pc-office">${esc(office)}</span>` : ''}
      ${pcState.filter === 'negative' ? `<button type="button" class="btn-primary pc-go" data-pccount="${i.id}">${esc(pcT('Count'))}</button>` : `<button type="button" class="btn-primary pc-go" data-pcadd="${i.id}">${esc(pcT('Add to estimate'))}</button>`}</div></article>`;
}

function pcDetail(i){
  if(!i) return;
  const svc = itemKind(i) === 'service';
  const lv = (i.levels || []).filter(l => Number(l.qty) !== 0);
  const facts = [[pcT('Category'), i.category], [pcT('Vendor'), vendorName(i.vendor_id)], [pcT('Cost'), i.cost != null ? invMoney(i.cost) : ''],
    [pcT('Minimum'), !svc && i.track_stock ? qtyFmt(i.min_qty) : ''], [pcT('Core charge'), Number(i.core_charge) > 0 ? invMoney(i.core_charge) : ''],
    [pcT('Barcode'), i.barcode], [pcT('Cross-reference'), i.cross_ref]].filter(([, v]) => v != null && String(v) !== '');
  const d = document.createElement('div');
  d.innerHTML = `<div class="pc-det"><div><div class="pc-photo">${pcImg(i)}</div>${pcPhoto(i) ? `<p class="meta pc-ex">${esc(pcT('Example photo. The real part may look different.'))}</p>` : ''}</div>
    <div>${i.brand ? `<span class="pc-brand">${esc(i.brand)}</span>` : ''}${i.part_number ? `<div class="pc-pn">${esc(pcT('Part #'))} ${esc(i.part_number)}</div>` : ''}
      <div class="pc-price">${invMoney(i.unit_price)}</div>${pcStock(i)}
      ${i.description ? `<p class="pc-desc">${esc(i.description)}</p>` : ''}
      ${lv.length ? `<table class="pc-tbl">${lv.map(l => `<tr><td>${esc(locName(l.location_id))}${l.bin ? ' · ' + esc(pcT('bin')) + ' ' + esc(l.bin) : ''}</td><td><b class="${Number(l.qty) < 0 ? 'neg' : ''}">${qtyFmt(l.qty)}</b></td></tr>`).join('')}</table>` : ''}
      ${facts.length ? `<table class="pc-tbl">${facts.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
      <div class="pc-acts"><button type="button" class="btn-primary" id="pcDAdd">${esc(pcT('Add to estimate'))}</button><button type="button" class="ghost-btn" id="pcDEdit">${esc(pcT('Edit'))}</button>
        ${i.track_stock && !svc ? `<button type="button" class="ghost-btn" id="pcDCount">${esc(pcT('Count'))}</button><button type="button" class="ghost-btn" id="pcDMove">${esc(pcT('Move'))}</button><button type="button" class="ghost-btn" id="pcDHist">${esc(pcT('History'))}</button>` : ''}
        <button type="button" class="ghost-btn" id="pcDUsage">${esc(pcT('Usage'))}</button><button type="button" class="ghost-btn danger" id="pcDDel">${esc(pcT('Remove'))}</button></div></div></div>`;
  openFormSheet(i.name, [d]);
  const on = (id, fn) => { const b = d.querySelector('#' + id); if(b) b.onclick = () => { closeFormSheet(); fn(); }; };
  on('pcDAdd', () => pcAddToEstimate(i));
  on('pcDEdit', () => openItemForm(i.id));
  on('pcDCount', () => openCountForm(i.id));
  on('pcDMove', () => openMoveForm(i.id));
  on('pcDHist', () => openHistory(i.id));
  on('pcDUsage', () => openUsage(i.id));
  on('pcDDel', async () => {
    if(!(await relayConfirm({ message: 'Remove this from your parts and price list? Its history is kept.' }))) return;
    const { error } = await sb.from('inventory_items').update({ active: false }).eq('id', i.id);
    if(error){ relayFail(error.message); return; }
    refreshInventoryV2(); if(typeof populateInventoryPicker === 'function') populateInventoryPicker();
  });
}

// Add to estimate: pick one of the shop's draft estimates, open it, and add the item as a new line (saved when the person saves).
async function pcAddToEstimate(i){
  if(!i) return;
  const { data, error } = await sb.from('invoices').select('id, doc_number, customer_name, unit_number, created_at').eq('kind', 'estimate').eq('status', 'draft').order('created_at', { ascending: false }).limit(20);
  if(error){ relayFail(error.message); return; }
  const d = document.createElement('div');
  d.innerHTML = (data || []).length ? `<p class="meta" style="margin-top:0">${esc(relayFmt('Add {part} to which estimate?', { part: i.name }))}</p>
      <div class="pc-pick">${data.map(e => `<button type="button" class="pc-pickrow" data-pcest="${e.id}"><b>${esc(e.doc_number || 'Estimate')}</b><span>${esc([e.customer_name, e.unit_number].filter(Boolean).join(' · '))}</span></button>`).join('')}</div>`
    : `<p>${esc(pcT('There are no draft estimates. Start one from Estimates & invoices (or + Estimate at the top), then add the part.'))}</p>`;
  openFormSheet(pcT('Add to estimate'), [d]);
  d.querySelectorAll('[data-pcest]').forEach(b => b.onclick = async () => {
    closeFormSheet();
    await openEstimateEditor(Number(b.dataset.pcest));
    if(typeof estAddPriceItem === 'function' && estAddPriceItem(i.id) && typeof recordsToast === 'function') recordsToast(pcT('Part added. Save the estimate to keep it.'));
  });
}
