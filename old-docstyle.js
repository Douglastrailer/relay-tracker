// ============================================================
// RelayFleet — v2 feature 3 (migration 0078): Settings → Document style.
// How the shop's invoices and estimates look: layout (Classic = Relay's look, or Modern), colour, logo, font, paper,
// columns, grouping, what is shown, renamed words, header / footer / thank-you lines; a location's own colour and lines.
// The preview beside it is the REAL PDF (made by get-invoice-pdf from a sample document with the settings not yet
// saved), so the shop sees exactly what its customers will get. Owner and office staff (Settings). Spec: docs/DOC-STYLE-SPEC.md
// ============================================================
const DS = { saved: null, kind: 'invoice', loc: '', cur: {}, same: true, locations: [], timer: null, seq: 0, dirty: false };
const DS_COLORS = ['#0D5C6E', '#1F3A5F', '#2E7D32', '#B42318', '#C25E00', '#6B3FA0', '#37474F', '#111827'];
const DS_WORDS = [['invoice', 'Invoice'], ['estimate', 'Estimate'], ['work_order', 'Work order'], ['unit', 'Unit'], ['labor', 'Labor'], ['parts', 'Parts'], ['fees', 'Fees']];
const DS_SHOW = [['unit', 'Unit, VIN and mileage'], ['work_order', 'Work order number'], ['po', 'PO number'], ['mechanic', 'Mechanic name'], ['complaint', 'Reason for visit'],
  ['story', 'Cause and correction (repair story)'], ['warranty', 'Warranty on the repair'], ['signature', 'Signature line (estimates waiting for approval)']];
const DS_COLS = [['qty', 'Qty / hours'], ['rate', 'Rate'], ['tax', 'Tax mark (T)']];
function dsCan(){ return typeof can === 'function' ? can('settings') && !!session && session.role === 'shop' : false; }
function dsDefaults(){ return (DS.saved && DS.saved.defaults) || {}; }
// a style laid over another (one level deep for columns, show and words), as the database does
function dsMerge(a, b){ a = a || {}; b = b || {};
  return Object.assign({}, a, b, { cols: Object.assign({}, a.cols, b.cols), show: Object.assign({}, a.show, b.show), words: Object.assign({}, a.words, b.words) }); }
// only what differs from Relay's look is saved, so a shop keeps getting Relay's improvements for anything it never chose
function dsDiff(full){
  const d = dsDefaults(), out = {};
  for(const [k, v] of Object.entries(full)){
    if(['cols', 'show', 'words'].includes(k)){ const sub = {}; for(const [s, x] of Object.entries(v || {})) if(x !== (d[k] || {})[s]) sub[s] = x; if(Object.keys(sub).length) out[k] = sub; }
    else if(v !== d[k]) out[k] = v;
  }
  return out;
}
function dsLocKeys(o){ const out = {}; ['color', 'header_text', 'footer_text'].forEach(k => { if(o[k] != null && o[k] !== '') out[k] = o[k]; }); return out; }
// what the form shows right now: the defaults, then the saved style (and for a location, its own lines on top)
function dsStart(){
  const s = DS.saved, d = dsDefaults();
  if(DS.loc) return dsMerge(dsMerge(d, s.invoice), s.locations[DS.loc] || {});
  if(DS.kind === 'estimate'){ DS.same = !!s.estimate_same; return dsMerge(d, DS.same ? s.invoice : s.estimate); }
  return dsMerge(d, s.invoice);
}

async function dsInit(){
  const box = dsBox(); if(!box) return;
  if(!dsCan()){ box.innerHTML = '<p class="meta">Only the shop owner and office staff can change how documents look.</p>'; return; }
  box.innerHTML = typeof skelRows === 'function' ? skelRows(5) : 'Loading…';
  const [{ data, error }, locs] = await Promise.all([sb.rpc('doc_styles_get'),
    sb.from('shop_locations').select('id, name, display_name, active').eq('org_id', session.orgId).order('position').order('id')]);
  if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  DS.saved = Object.assign({ invoice: {}, estimate: {}, estimate_same: true, locations: {} }, data || {});
  DS.locations = ((locs && locs.data) || []).filter(l => l.active !== false);
  DS.cur = dsStart(); DS.dirty = false;
  dsRender();
}
// a small drawing of each template in the shop's colour (no PDF needed, so the four cards appear at once)
const DS_TEMPLATES = [['classic', 'Classic', 'Shop details on the left, coloured table head and total box'], ['modern', 'Modern', 'A colour band across the top, a light table, a large total'],
  ['compact', 'Compact', 'Tighter rows: more lines on one page'], ['bold', 'Bold', 'A big header and a big total, easy to read at a glance']];
function dsThumb(k, color){
  const raw = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#0D5C6E', col = 'var(--tc)', bar = (w, h, c, x) => `<i style="width:${w}%;height:${h}px;background:${c || '#cfd6da'}${x ? ';' + x : ''}"></i>`;
  const rows = (n, gap) => Array.from({ length: n }, () => `<span class="th-row" style="margin-top:${gap}px">${bar(52, 3)}${bar(14, 3)}</span>`).join('');
  const head = k === 'modern' ? `<div class="th-band" style="background:${col}">${bar(36, 5, '#fff')}${bar(22, 5, '#fff')}</div>` : k === 'bold' ? `<div class="th-band big" style="background:${col}">${bar(34, 6, '#fff')}${bar(30, 11, '#fff')}</div>`
    : `<div class="th-top"><span>${bar(40, 5, '#2b3a40')}${bar(28, 3)}</span>${bar(26, 8, col)}</div><div class="th-rule" style="background:${col}"></div>`;
  const tHead = k === 'modern' ? `<div class="th-line" style="background:${col}"></div>` : `<div class="th-thead" style="background:${col}"></div>`;
  const total = k === 'modern' ? `<div class="th-tot"><div class="th-line" style="background:${col}"></div>${bar(40, 9, col, 'margin-left:auto')}</div>` : k === 'bold' ? `<div class="th-tot box big" style="background:${col}"></div>` : `<div class="th-tot box" style="background:${col}"></div>`;
  return `<span class="ds-thumb th-${k}" style="--tc:${raw}" aria-hidden="true">${head}<div class="th-bill">${bar(30, 3)}${bar(24, 3)}</div>${tHead}${rows(k === 'compact' ? 9 : 5, k === 'compact' ? 3 : 6)}${total}</span>`;
}
// the sample drawings follow the colour as it is picked
function dsTint(color){ const box = document.getElementById('docStyleBox'); if(!box) return; box.querySelectorAll('.ds-thumb').forEach(t => t.style.setProperty('--tc', color)); }
function dsBox(){ return document.getElementById('docStyleBox'); }

function dsRender(){
  const box = dsBox(); if(!box || !DS.saved) return;
  const c = DS.cur, d = dsDefaults(), est = DS.kind === 'estimate' && !DS.loc, follow = est && DS.same, locMode = !!DS.loc;
  const sel = (id, val, opts) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}"${v === val ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const chk = (grp, key, label) => `<label class="check-row"><input type="checkbox" data-ds="${grp}.${key}"${(c[grp] || {})[key] ? ' checked' : ''}> ${esc(label)}</label>`;
  box.innerHTML = `<div class="section-head"><h2>Document style</h2><span class="meta">How your invoices and estimates look, in every email, download, print and the fleet portal.</span></div>
    <div class="ds-top">
      <div class="ds-row">
        <div class="fleet-tabs ds-kind" role="tablist">${[['invoice', 'Invoices'], ['estimate', 'Estimates']].map(([k, l]) => `<button type="button" class="fleet-tab${DS.kind === k && !locMode ? ' active' : ''}" data-dskind="${k}" aria-pressed="${DS.kind === k && !locMode}">${l}</button>`).join('')}</div>
        ${DS.locations.length > 1 ? `<label class="ds-loc">For ${sel('dsLoc', DS.loc, [['', 'the whole company']].concat(DS.locations.map(l => [String(l.id), esc(l.display_name || l.name)])))}</label>` : ''}
      </div>
      ${est ? `<label class="check-row ds-same"><input type="checkbox" id="dsSame"${DS.same ? ' checked' : ''}> Estimates look the same as invoices</label>` : ''}
      ${locMode ? `<p class="meta">This location's own colour and lines. Everything else follows the company style. Its logo, address and payment details are on the location (Settings → Locations).</p>` : ''}
      <fieldset class="ds-set ds-tpl"${follow ? ' disabled' : ''}>
      ${locMode ? '' : `<div class="ds-group"><h4>Choose a template</h4><div class="ds-layouts ds-templates">${DS_TEMPLATES.map(([k, l, t]) => `<label class="ds-layout${c.layout === k ? ' on' : ''}"><input type="radio" name="dsLayout" value="${k}"${c.layout === k ? ' checked' : ''}>${dsThumb(k, c.color || d.color)}<b>${l}${(c.layout === k) ? ' <span class="ds-current">Selected</span>' : ''}</b><span class="meta">${t}</span></label>`).join('')}</div></div>`}
      </fieldset>
    </div>
    <div class="ds-wrap">
    <div class="ds-form">
      <fieldset class="ds-set"${follow ? ' disabled' : ''}>
      <div class="ds-group"><h4>Colour</h4><div class="ds-swatches">${DS_COLORS.map(x => `<button type="button" class="ds-swatch${String(c.color).toUpperCase() === x ? ' on' : ''}" data-dscolor="${x}" style="background:${x}" aria-label="Colour ${x}" aria-pressed="${String(c.color).toUpperCase() === x}"></button>`).join('')}
        <label class="ds-pick">Any colour <input type="color" id="dsColor" value="${esc(String(c.color || d.color || '#0D5C6E').toLowerCase())}"></label></div></div>
      ${locMode ? '' : `<div class="ds-group ds-grid"><label>Logo ${sel('dsLogoPos', c.logo_pos, [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])}</label>
        <label>Logo size ${sel('dsLogoSize', c.logo_size, [['small', 'Small'], ['large', 'Large']])}</label></div>`}
      <div class="ds-group"><h4>Lines of text</h4>
        <label class="ds-wide">Header line <input type="text" id="dsHeader" maxlength="200" placeholder="e.g. USDOT 1234567 · Licensed and insured" value="${esc(c.header_text || '')}"></label>
        <label class="ds-wide">Footer line (every page) <input type="text" id="dsFooter" maxlength="200" placeholder="e.g. Open 24/7 for road calls · 215-555-0100" value="${esc(c.footer_text || '')}"></label>
        ${locMode ? '' : `<label class="ds-wide">Thank-you line <input type="text" id="dsThanks" maxlength="200" placeholder="e.g. Thank you for your business!" value="${esc(c.thanks_text || '')}"></label>`}</div>
      ${locMode ? '' : `<details class="ds-more"><summary>More options <span class="meta">font, paper, columns, what to show, your own words</span></summary>
        <div class="ds-group ds-grid"><label>Font ${sel('dsFont', c.font, [['sans', 'Sans (clean)'], ['serif', 'Serif (traditional)']])}</label>
        <label>Paper ${sel('dsPaper', c.paper, [['letter', 'Letter (US)'], ['a4', 'A4']])}</label></div>
      <div class="ds-group"><h4>Lines</h4>
        <label class="check-row"><input type="radio" name="dsGrouped" value="1"${c.grouped !== false ? ' checked' : ''}> Grouped: Labor, Parts, Fees with subtotals</label>
        <label class="check-row"><input type="radio" name="dsGrouped" value="0"${c.grouped === false ? ' checked' : ''}> One list, in the order of the invoice</label>
        <div class="ds-checks">${DS_COLS.map(([k, l]) => chk('cols', k, l)).join('')}</div></div>
      <div class="ds-group"><h4>Show</h4><div class="ds-checks">${DS_SHOW.filter(([k]) => k !== 'signature' || DS.kind === 'estimate').map(([k, l]) => chk('show', k, l)).join('')}</div>
        <p class="meta">Always shown: your shop, the customer, the lines, the totals and the balance.</p></div>
      <div class="ds-group"><h4>Words</h4><div class="ds-grid">${DS_WORDS.map(([k, l]) => `<label>${esc(l)} <input type="text" data-dsword="${k}" maxlength="30" placeholder="${esc(l)}" value="${esc((c.words || {})[k] || '')}"></label>`).join('')}</div>
        <p class="meta">Leave empty to keep Relay's word. Example: Invoice → Bill, Work order → Repair order.</p></div></details>`}
      </fieldset>
      <p class="form-error" id="dsErr" role="alert"></p>
      <div class="ds-actions"><button type="button" class="btn-primary" id="dsSave">Save</button><button type="button" class="ghost-btn" id="dsReset">Back to Relay's look</button>
        <button type="button" class="ghost-btn ds-preview-open" id="dsPreviewOpen">Preview</button><span class="meta" id="dsState">${DS.dirty ? 'Not saved yet' : ''}</span></div>
      <p class="meta">Changes apply to documents made from now on. Invoices already sent keep how they looked.</p>
    </div>
    <div class="ds-preview" id="dsPreview" aria-live="polite"><div class="pdf-wait">Preview…</div></div>
    </div>`;
  dsWire(); dsPreviewSoon(50);
}
function dsSet(path, v){ const [g, k] = path.split('.'); if(k){ DS.cur[g] = Object.assign({}, DS.cur[g], { [k]: v }); } else DS.cur[g] = v; DS.dirty = true;
  const s = document.getElementById('dsState'); if(s) s.textContent = 'Not saved yet'; dsPreviewSoon(); }
function dsWire(){
  const box = dsBox(), q = (s) => box.querySelector(s);
  box.querySelectorAll('[data-dskind]').forEach(b => b.onclick = async () => { if(!(await dsLeaveOk())) return; DS.kind = b.dataset.dskind; DS.loc = ''; DS.cur = dsStart(); DS.dirty = false; dsRender(); });
  if(q('#dsLoc')) q('#dsLoc').onchange = async (e) => { if(!(await dsLeaveOk())){ e.target.value = DS.loc; return; } DS.loc = e.target.value; DS.cur = dsStart(); DS.dirty = false; dsRender(); };
  if(q('#dsSame')) q('#dsSame').onchange = (e) => { DS.same = e.target.checked; DS.cur = DS.same ? dsMerge(dsDefaults(), DS.saved.invoice) : dsMerge(dsDefaults(), DS.saved.estimate); DS.dirty = true; dsRender(); };
  box.querySelectorAll('input[name="dsLayout"]').forEach(r => r.onchange = () => { dsSet('layout', r.value); box.querySelectorAll('.ds-layout').forEach(l => { const on = l.querySelector('input').checked; l.classList.toggle('on', on); const t = l.querySelector('b'); const cur = t.querySelector('.ds-current'); if(on && !cur) t.insertAdjacentHTML('beforeend', ' <span class="ds-current">Selected</span>'); if(!on && cur) cur.remove(); }); });
  box.querySelectorAll('[data-dscolor]').forEach(b => b.onclick = () => { dsSet('color', b.dataset.dscolor); dsTint(b.dataset.dscolor); q('#dsColor').value = b.dataset.dscolor.toLowerCase();
    box.querySelectorAll('[data-dscolor]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });
  if(q('#dsColor')) q('#dsColor').oninput = (e) => { dsSet('color', String(e.target.value).toUpperCase()); dsTint(e.target.value); box.querySelectorAll('[data-dscolor]').forEach(x => x.classList.toggle('on', x.dataset.dscolor === String(e.target.value).toUpperCase())); };
  [['#dsLogoPos', 'logo_pos'], ['#dsLogoSize', 'logo_size'], ['#dsFont', 'font'], ['#dsPaper', 'paper']].forEach(([id, k]) => { if(q(id)) q(id).onchange = (e) => dsSet(k, e.target.value); });
  box.querySelectorAll('input[name="dsGrouped"]').forEach(r => r.onchange = () => dsSet('grouped', r.value === '1'));
  box.querySelectorAll('[data-ds]').forEach(i => i.onchange = () => dsSet(i.dataset.ds, i.checked));
  box.querySelectorAll('[data-dsword]').forEach(i => i.oninput = () => dsSet('words.' + i.dataset.dsword, i.value.trim()));
  [['#dsHeader', 'header_text'], ['#dsFooter', 'footer_text'], ['#dsThanks', 'thanks_text']].forEach(([id, k]) => { if(q(id)) q(id).oninput = (e) => dsSet(k, e.target.value); });
  q('#dsSave').onclick = dsSave;
  q('#dsReset').onclick = async () => {
    if(!(await relayConfirm({ message: DS.loc ? 'Use the company style for this location again?' : DS.kind === 'estimate' ? 'Make estimates look like invoices again?' : 'Go back to Relay\'s look for invoices? Your saved style for invoices is removed.', confirmText: 'Yes' }))) return;
    await dsSaveStyle({}, DS.kind === 'estimate' && !DS.loc);
  };
  q('#dsPreviewOpen').onclick = () => { const p = q('#dsPreview'); if(p){ p.classList.add('open'); p.scrollIntoView({ behavior: 'smooth', block: 'start' }); } dsPreviewSoon(0); };
}
async function dsLeaveOk(){ return !DS.dirty || relayConfirm({ message: 'Leave without saving these changes?', confirmText: 'Leave', danger: true }); }
async function dsSave(){
  const style = DS.loc ? dsLocKeys(dsDiffLoc()) : dsDiff(DS.cur);
  if(DS.kind === 'estimate' && !DS.loc && DS.same) return dsSaveStyle({}, true);
  return dsSaveStyle(style, false);
}
// a location saves only where it differs from the company style
function dsDiffLoc(){ const base = dsMerge(dsDefaults(), DS.saved.invoice), out = {}; ['color', 'header_text', 'footer_text'].forEach(k => { if((DS.cur[k] || '') !== (base[k] || '')) out[k] = DS.cur[k]; }); return out; }
async function dsSaveStyle(style, same){
  const err = document.getElementById('dsErr'); if(err) err.textContent = '';
  const btn = document.getElementById('dsSave'); if(btn) btn.disabled = true;
  const { error } = await sb.rpc('save_doc_style', { p_kind: DS.loc ? 'location' : DS.kind, p_location: DS.loc ? Number(DS.loc) : null, p_style: style, p_same_as_invoice: !!same });
  if(btn) btn.disabled = false;
  if(error){ if(err) err.textContent = friendlyError(error).message; return false; }
  if(typeof recordsToast === 'function') recordsToast('Saved');
  const keep = { kind: DS.kind, loc: DS.loc };
  await dsInit(); Object.assign(DS, keep); DS.cur = dsStart(); DS.dirty = false; dsRender();
  return true;
}

// ---------- the preview: the real PDF, from a sample document, with the settings on screen ----------
function dsPreviewSoon(ms){ clearTimeout(DS.timer); DS.timer = setTimeout(dsPreview, ms == null ? 600 : ms); }
async function dsPreview(){
  const box = document.getElementById('dsPreview'); if(!box || !DS.saved) return;
  const mine = ++DS.seq;
  const style = DS.loc ? DS.cur : (DS.kind === 'estimate' && DS.same ? dsMerge(dsDefaults(), DS.saved.invoice) : DS.cur);
  let blob = null, msg = '';
  try {
    const { data: { session: s } } = await sb.auth.getSession();
    if(!s) throw new Error('Your session expired. Refresh and sign in again.');
    const res = await fetch(`${SUPABASE_URL}/functions/v1/get-invoice-pdf`, { method: 'POST',
      headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ preview: DS.loc ? 'invoice' : DS.kind, style, location_id: DS.loc ? Number(DS.loc) : null }) });
    if(!res.ok){ const b = await res.json().catch(() => ({})); throw new Error(b.error || 'The preview could not be made.'); }
    blob = await res.blob();
  } catch(e){ msg = e && e.message ? e.message : String(e); }
  if(mine !== DS.seq) return;   // a newer change is already being drawn
  if(!blob){ box.innerHTML = `<p class="form-error">${esc(msg)}</p>`; return; }
  DS.lastBlob = blob;
  try {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    if(mine !== DS.seq) return;
    const width = Math.max(240, Math.min(box.clientWidth || 420, 620) - 8), ratio = Math.min(window.devicePixelRatio || 1, 2);
    const frag = document.createDocumentFragment();
    for(let n = 1; n <= Math.min(doc.numPages, 2); n++){
      const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (width / base.width) * ratio });
      const cv = document.createElement('canvas'); cv.className = 'pdf-page ds-page'; cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      cv.style.width = Math.floor(vp.width / ratio) + 'px'; cv.setAttribute('aria-label', 'Preview page ' + n);
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      frag.appendChild(cv);
    }
    if(mine !== DS.seq) return;
    box.innerHTML = '<p class="meta ds-sample">A sample document with your shop\'s details.</p>'; box.appendChild(frag);
  } catch(_){
    const url = URL.createObjectURL(blob);
    box.innerHTML = `<p class="meta ds-sample">A sample document with your shop's details.</p><iframe class="pdf-frame ds-frame" src="${url}" title="Preview"></iframe>`;
  }
}

// open the page when its Settings tab is chosen, or when Settings opens on it
document.addEventListener('click', (e) => {
  if(!e.target.closest) return;
  if(e.target.closest('[data-settab="style"], [data-navfly="set:style"]')){ setTimeout(() => dsInit(), 0); return; }
  if(e.target.closest('.dash-tab[data-target="shop-billing"]')) setTimeout(() => { const b = dsBox(); if(b && !b.classList.contains('hidden') && !DS.saved) dsInit(); }, 30);
});
