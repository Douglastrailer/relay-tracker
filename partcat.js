// ============================================================
// RelayFleet — Parts & prices as a catalog (v2.41).
// Parts & prices opens on 5 catalogs with a photo (Brakes, Suspension, Tires & wheels, Engine, Body).
// Tap one: that catalog's parts as cards (photo, brand, name, part #, price, stock, Add to estimate).
// Tap a card: the part's details (photo, stock by location, Edit / Count / History).
// Photos: Relay's own library of example photos by part type (pp-*.jpg, made with Higgsfield), matched
// from the part's name. Shops do nothing; the detail window says it is an example photo.
// The old list stays one tap away ("List view"); services stay in the list only. No database change.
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
const pcState = { items: [], loaded: false, cat: null, q: '', inStock: false, sort: 'name', loading: null };

function pcType(i){
  const n = ' ' + String(i.name || '').toLowerCase() + ' ';
  return PC_TYPES.find(([words]) => words.some(w => n.includes(w))) || null;
}
function pcPhoto(i){ const t = pcType(i); return t ? 'pp-' + t[1] + '.jpg' : null; }
function pcCatalog(i){
  const c = String(i.category || '').toLowerCase();
  const byCat = c && PC_CATWORDS.find(([, words]) => words.some(w => c.includes(w)));
  if(byCat) return byCat[0];
  const t = pcType(i); return t ? t[2] : 'other';
}
function partsView(){ try { return localStorage.getItem('relay.partsView') || 'catalog'; } catch(_){ return 'catalog'; } }
function setPartsView(v){ try { localStorage.setItem('relay.partsView', v); } catch(_){} }

async function pcLoad(force){
  if(pcState.loaded && !force) return pcState.items;
  if(pcState.loading) return pcState.loading;
  pcState.loading = (async () => {
    let all = [], off = 0;
    for(let page = 0; page < 10; page++){   // up to 2,000 parts; one call per 200
      const { data, error } = await sb.rpc('parts_page', { p_search: null, p_filter: 'part', p_vendor: null, p_category: null, p_offset: off, p_limit: 200 });
      if(error || !data) throw new Error(error ? error.message : 'Parts could not be loaded.');
      const rows = data.rows || []; all = all.concat(rows); off += rows.length;
      if(!rows.length || all.length >= Number(data.count || 0)) break;
    }
    pcState.items = all.filter(i => itemKind(i) !== 'service'); pcState.loaded = true;
    return pcState.items;
  })();
  try { return await pcState.loading; } finally { pcState.loading = null; }
}

const pcCam = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
function pcImg(i){ const p = pcPhoto(i); return p ? `<img src="${p}" alt="" loading="lazy" decoding="async">` : `<span class="pc-nophoto">${pcCam}${esc(pcT('No photo yet'))}</span>`; }
function pcStock(i){
  if(!i.track_stock) return `<span class="pc-stock nc">${esc(pcT('Stock not counted'))}</span>`;
  const n = Number(i.on_hand || 0);
  return n <= 0 ? `<span class="pc-stock out"><i></i>${esc(pcT('Out of stock'))}</span>`
    : i.low ? `<span class="pc-stock low"><i></i>${esc(relayFmt('Only {n} left', { n: qtyFmt(n) }))}</span>`
    : `<span class="pc-stock"><i></i>${esc(relayFmt('{n} in stock', { n: qtyFmt(n) }))}</span>`;
}
function pcT(s){ return relayFmt(s); }   // plain words in the chosen language

// The catalog screen, drawn into the Parts & prices panel.
async function renderPartsCatalog(panel){
  panel.innerHTML = `<div class="pc-top">
      <div class="pc-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input type="search" id="pcQ" placeholder="Search parts: name, part #, brand" aria-label="Search parts" value="${esc(pcState.q)}"></div>
      <button type="button" class="ghost-btn" id="pcList">List view</button>
      <button type="button" class="ghost-btn" id="pcScan">Scan part</button>
      <button type="button" id="pcAdd">Add part or service</button></div>
    <div id="pcBody"><div class="skel-wrap" role="status" aria-busy="true"><span class="skel-sr">Loading</span><div class="skel-row"><span class="skel w60"></span></div><div class="skel-row"><span class="skel w40"></span></div></div></div>`;
  document.getElementById('pcList').onclick = () => { setPartsView('list'); refreshInventoryV2(); };
  document.getElementById('pcAdd').onclick = () => openItemForm(null);
  const sc = document.getElementById('pcScan'); if(typeof inventoryScan === 'function') sc.onclick = () => inventoryScan(); else sc.remove();
  let tm = null;
  document.getElementById('pcQ').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { pcState.q = e.target.value.trim(); pcDraw(); }, 200); };
  try { await pcLoad(true); } catch(err){ const b = document.getElementById('pcBody'); if(b) b.innerHTML = `<div class="form-error">${esc(err.message)}</div>`; return; }
  pcDraw();
}

function pcDraw(){
  const body = document.getElementById('pcBody'); if(!body) return;
  const q = pcState.q.toLowerCase();
  if(!pcState.cat && !q){
    const others = pcState.items.filter(i => pcCatalog(i) === 'other').length;
    body.innerHTML = pcState.items.length ? `<h3 class="pc-h">${esc(pcT('Shop by catalog'))} <small>${esc(relayFmt(pcState.items.length === 1 ? '{n} part' : '{n} parts', { n: pcState.items.length }))}</small></h3>
      <div class="pc-cats">${PC_CATS.map(([k, l, img]) => { const n = pcState.items.filter(i => pcCatalog(i) === k).length;
        return `<button type="button" class="pc-cat" data-pccat="${k}"><img src="${img}" alt="" loading="lazy" decoding="async"><span><b>${esc(pcT(l))}</b><em>${esc(relayFmt(n === 1 ? '{n} part' : '{n} parts', { n }))}</em></span></button>`; }).join('')}</div>
      ${others ? `<p class="meta pc-other"><button type="button" class="link" data-pccat="other">${esc(relayFmt('Other parts ({n})', { n: others }))}</button></p>` : ''}
      <p class="meta pc-note">${esc(pcT('Photos are example photos chosen by Relay from the part name. The real part may look different.'))}</p>`
      : `<div class="empty-note"><b>${esc(pcT('No parts yet.'))}</b> <span class="empty-acts"><button type="button" class="ghost-btn" data-click="invAdd">${esc(pcT('Add a part or service'))}</button><button type="button" class="ghost-btn" data-click="openMigrate">${esc(pcT('Import a list'))}</button></span></div>`;
  } else {
    let list = pcState.items.filter(i => (!pcState.cat || pcCatalog(i) === pcState.cat)
      && (!q || [i.name, i.part_number, i.brand, i.cross_ref, i.barcode].filter(Boolean).join(' ').toLowerCase().includes(q))
      && (!pcState.inStock || !i.track_stock || Number(i.on_hand) > 0));
    const by = { name: (a, b) => String(a.name).localeCompare(String(b.name)), low: (a, b) => Number(a.unit_price) - Number(b.unit_price),
      high: (a, b) => Number(b.unit_price) - Number(a.unit_price), stock: (a, b) => Number(b.on_hand || 0) - Number(a.on_hand || 0) };
    list = list.sort(by[pcState.sort] || by.name);
    const c = PC_CATS.find(x => x[0] === pcState.cat), title = c ? pcT(c[1]) : pcState.cat === 'other' ? pcT('Other parts') : relayFmt('Results for “{q}”', { q: pcState.q });
    body.innerHTML = `<div class="pc-crumb"><button type="button" class="link" id="pcHome">${esc(pcT('All catalogs'))}</button> › ${esc(title)}</div>
      <div class="pc-chips">${PC_CATS.map(([k, l, img]) => `<button type="button" class="pc-chip${pcState.cat === k ? ' on' : ''}" data-pccat="${k}"><img src="${img}" alt="">${esc(pcT(l))}</button>`).join('')}</div>
      <div class="pc-bar"><h3 class="pc-h">${esc(title)} <small>${esc(relayFmt(list.length === 1 ? '{n} part' : '{n} parts', { n: list.length }))}</small></h3>
        <div class="pc-bar-r"><label><input type="checkbox" id="pcIn" ${pcState.inStock ? 'checked' : ''}> ${esc(pcT('In stock only'))}</label>
          <select id="pcSort" aria-label="Sort"><option value="name">${esc(pcT('Name A–Z'))}</option><option value="low">${esc(pcT('Price: low to high'))}</option><option value="high">${esc(pcT('Price: high to low'))}</option><option value="stock">${esc(pcT('Most in stock'))}</option></select></div></div>
      <div class="pc-grid">${list.map(pcCard).join('') || `<p class="meta">${esc(pcT('No parts found.'))}</p>`}</div>`;
    document.getElementById('pcSort').value = pcState.sort;
    document.getElementById('pcSort').onchange = (e) => { pcState.sort = e.target.value; pcDraw(); };
    document.getElementById('pcIn').onchange = (e) => { pcState.inStock = e.target.checked; pcDraw(); };
    document.getElementById('pcHome').onclick = () => { pcState.cat = null; pcState.q = ''; const qi = document.getElementById('pcQ'); if(qi) qi.value = ''; pcDraw(); };
  }
  body.querySelectorAll('[data-pccat]').forEach(b => b.onclick = () => { pcState.cat = b.dataset.pccat; pcDraw(); });
  body.querySelectorAll('[data-pcopen]').forEach(x => x.onclick = (e) => { if(e.target.closest('[data-pcadd]')) return; pcDetail(pcState.items.find(i => i.id === Number(x.dataset.pcopen))); });
  body.querySelectorAll('[data-pcadd]').forEach(x => x.onclick = () => pcAddToEstimate(pcState.items.find(i => i.id === Number(x.dataset.pcadd))));
}

function pcCard(i){
  const tag = i.track_stock && Number(i.on_hand) <= 0 ? `<span class="pc-tag out">${esc(pcT('Out of stock'))}</span>` : i.track_stock && i.low ? `<span class="pc-tag low">${esc(pcT('Low stock'))}</span>` : '';
  return `<article class="pc-card" data-pcopen="${i.id}" tabindex="0"><div class="pc-photo">${pcImg(i)}${tag}</div>
    <div class="pc-body">${i.brand ? `<span class="pc-brand">${esc(i.brand)}</span>` : ''}<span class="pc-name">${esc(i.name)}</span>
      ${i.part_number ? `<span class="pc-pn">${esc(pcT('Part #'))} ${esc(i.part_number)}</span>` : ''}
      <span class="pc-price">${invMoney(i.unit_price)}</span>${pcStock(i)}
      <button type="button" class="btn-primary pc-go" data-pcadd="${i.id}">${esc(pcT('Add to estimate'))}</button></div></article>`;
}

function pcDetail(i){
  if(!i) return;
  const lv = (i.levels || []).filter(l => Number(l.qty) !== 0);
  const d = document.createElement('div');
  d.innerHTML = `<div class="pc-det"><div><div class="pc-photo">${pcImg(i)}</div>${pcPhoto(i) ? `<p class="meta pc-ex">${esc(pcT('Example photo. The real part may look different.'))}</p>` : ''}</div>
    <div>${i.brand ? `<span class="pc-brand">${esc(i.brand)}</span>` : ''}${i.part_number ? `<div class="pc-pn">${esc(pcT('Part #'))} ${esc(i.part_number)}</div>` : ''}
      <div class="pc-price">${invMoney(i.unit_price)}</div>${pcStock(i)}
      ${i.description ? `<p class="pc-desc">${esc(i.description)}</p>` : ''}
      ${lv.length ? `<table class="pc-tbl">${lv.map(l => `<tr><td>${esc(locName(l.location_id))}${l.bin ? ' · ' + esc(pcT('bin')) + ' ' + esc(l.bin) : ''}</td><td><b>${qtyFmt(l.qty)}</b></td></tr>`).join('')}</table>` : ''}
      <div class="pc-acts"><button type="button" class="btn-primary" id="pcDAdd">${esc(pcT('Add to estimate'))}</button><button type="button" class="ghost-btn" id="pcDEdit">${esc(pcT('Edit'))}</button>
        ${i.track_stock ? `<button type="button" class="ghost-btn" id="pcDCount">${esc(pcT('Count'))}</button><button type="button" class="ghost-btn" id="pcDHist">${esc(pcT('History'))}</button>` : ''}</div></div></div>`;
  openFormSheet(i.name, [d]);
  d.querySelector('#pcDAdd').onclick = () => { closeFormSheet(); pcAddToEstimate(i); };
  d.querySelector('#pcDEdit').onclick = () => { closeFormSheet(); openItemForm(i.id); };
  const c = d.querySelector('#pcDCount'); if(c) c.onclick = () => { closeFormSheet(); openCountForm(i.id); };
  const h = d.querySelector('#pcDHist'); if(h) h.onclick = () => { closeFormSheet(); openHistory(i.id); };
}

// Add to estimate: pick one of the shop's draft estimates, open it, and add the part as a new line (saved when the person saves).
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
