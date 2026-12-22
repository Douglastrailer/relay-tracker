// ============================================================
// Relay — Work orders 2.0 (v2 feature 15; spec docs/WO2-SPEC.md; database migration 0069).
// Only for shops Relay has switched on (organizations.wo2_enabled). Everyone else keeps today's screens.
//  - The board: six stages that move by themselves (New, In progress, Waiting, Done, Invoiced, Paid).
//    Drag a card, or use its Move menu (keyboard and phone). Click a card to open the work order.
//  - The work order page gets its stages, its lines (one document) and "Invoice it" at the top.
//  - "+ New invoice" makes the work order behind the invoice.
//  - The shop's setting "Draft invoice when finished" (owner and office).
// ============================================================
// v2.8 (Douglas, 2 Dec): the Work orders page is the LIST again. The board is kept in the code but switched off
// (board: false); the page keeps only the "Draft invoice when finished" setting above the list.
const relayWo2 = { on: false, board: false, autoInvoice: true, view: 'list', rows: [], loaded: false, busy: false };
const WO2_STAGES = [
  ['new', 'New', 'Calls, requests and the AI phone line'],
  ['progress', 'In progress', 'A mechanic is assigned or the timer runs'],
  ['waiting', 'Waiting', 'On the customer\'s approval or on parts'],
  ['done', 'Done', 'Finished: check the draft invoice and send it'],
  ['invoiced', 'Invoiced', 'Sent, waiting for payment'],
  ['paid', 'Paid', 'The last 30 days']
];
const WO2_LEVEL = { new: 8, progress: 35, waiting: 50, done: 80, invoiced: 92, paid: 100 };
const wo2Money = n => n == null ? '' : '$' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wo2T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);

// read the shop's switch once, at sign-in (a missing column before migration 0069 simply means "off")
async function wo2Init(){
  if(typeof session === 'undefined' || !session || !session.orgId || !['shop', 'mechanic'].includes(session.role)) return;
  const { data, error } = await sb.from('organizations').select('wo2_enabled, wo2_auto_invoice').eq('id', session.orgId).maybeSingle();
  relayWo2.on = !error && !!(data && data.wo2_enabled);
  relayWo2.autoInvoice = !data || data.wo2_auto_invoice !== false;
  document.body.classList.toggle('wo2', relayWo2.on);
  if(relayWo2.on && session.role === 'shop') wo2MountBoard();
}

// ---------- the board ----------
function wo2MountBoard(){
  const panel = document.getElementById('shop-jobs'), list = document.getElementById('woList');
  if(!panel || !list || document.getElementById('wo2Wrap')) return;
  const wrap = document.createElement('div'); wrap.id = 'wo2Wrap'; wrap.className = 'wo2-wrap';
  const canSettings = typeof can !== 'function' || can('settings');
  if(!relayWo2.board){
    relayWo2.view = 'list';
    if(!canSettings) return;
    wrap.innerHTML = `<div class="wo2-head wo2-head-list"><label class="wo2-auto"><input type="checkbox" id="wo2AutoInv" ${relayWo2.autoInvoice ? 'checked' : ''}> ${esc(wo2T('Draft invoice when finished'))}</label></div>`;
    list.parentNode.insertBefore(wrap, list);
    wo2BindAuto(wrap);
    return;
  }
  wrap.innerHTML = `<div class="wo2-head">
      <div class="wo2-views" role="group" aria-label="${esc(wo2T('Show work orders as'))}">
        <button type="button" class="wo2-view is-on" data-wo2view="board" aria-pressed="true">${esc(wo2T('Board'))}</button>
        <button type="button" class="wo2-view" data-wo2view="list" aria-pressed="false">${esc(wo2T('List'))}</button>
      </div>
      <p class="meta wo2-how">${esc(wo2T('Cards move by themselves as the work happens. Drag a card, or use Move, to move it by hand.'))}</p>
      ${canSettings ? `<label class="wo2-auto"><input type="checkbox" id="wo2AutoInv" ${relayWo2.autoInvoice ? 'checked' : ''}> ${esc(wo2T('Draft invoice when finished'))}</label>` : ''}
    </div>
    <div class="wo2-scroll"><div class="wo2-board" id="wo2Board" aria-busy="true">${typeof skelRows === 'function' ? skelRows(3) : ''}</div></div>`;
  list.parentNode.insertBefore(wrap, list);
  wrap.querySelectorAll('[data-wo2view]').forEach(b => b.onclick = () => wo2SetView(b.dataset.wo2view));
  wo2BindAuto(wrap);
  ['woFilterText', 'woFilterTech'].forEach(id => { const el = document.getElementById(id); if(el) el.addEventListener(id === 'woFilterText' ? 'input' : 'change', () => { if(relayWo2.view === 'board') wo2Render(); }); });
  wo2SetView('board');
  if(typeof everyWhileVisible === 'function') everyWhileVisible(() => { if(relayWo2.view === 'board' && wo2Visible()) wo2Load(); }, 30000);
  document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-target="shop-jobs"], [data-navfly="shop-jobs"]'); if(t) setTimeout(() => { if(relayWo2.view === 'board') wo2Load(); }, 60); });
}
// the shop setting "Draft invoice when finished" (owner and office)
function wo2BindAuto(wrap){
  const auto = wrap.querySelector('#wo2AutoInv');
  if(auto) auto.onchange = async () => {
    const want = auto.checked;
    const { error } = await sb.from('organizations').update({ wo2_auto_invoice: want }).eq('id', session.orgId);
    if(error){ auto.checked = !want; if(typeof relayFail === 'function') relayFail(error, 'Could not save'); return; }
    relayWo2.autoInvoice = want;
    if(typeof recordsToast === 'function') recordsToast(want ? 'A draft invoice is made when a job is finished' : 'No draft invoice when a job is finished');
  };
}
function wo2Visible(){ return typeof panelVisible === 'function' ? panelVisible('shop-jobs') : true; }
function wo2SetView(v){
  relayWo2.view = v === 'list' ? 'list' : 'board';
  document.querySelectorAll('[data-wo2view]').forEach(b => { const on = b.dataset.wo2view === relayWo2.view; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const board = document.querySelector('#wo2Wrap .wo2-scroll'), list = document.getElementById('woList'), group = document.getElementById('woFilterGroup');
  if(board) board.classList.toggle('hidden', relayWo2.view !== 'board');
  if(list) list.classList.toggle('hidden', relayWo2.view === 'board');
  if(group) group.classList.toggle('hidden', relayWo2.view === 'board');   // the board already shows every stage
  const hist = document.getElementById('shopHistoryList'), histSec = hist && hist.closest('.section');
  if(histSec) histSec.classList.toggle('hidden', relayWo2.view === 'board');   // "Recently completed" = the Done and Paid columns
  if(relayWo2.view === 'board') wo2Load();
}
async function wo2Load(){
  if(relayWo2.busy) return; relayWo2.busy = true;
  const loc = typeof currentLocationId === 'function' ? currentLocationId() : null;
  const { data, error } = await sb.rpc('wo_board', loc ? { p_location: loc } : {});
  relayWo2.busy = false;
  const box = document.getElementById('wo2Board'); if(!box) return;
  box.removeAttribute('aria-busy');
  if(error){ box.innerHTML = `<p class="form-error">${esc(wo2T('The board could not be loaded.'))} ${esc(error.message || '')}</p>`; return; }
  relayWo2.rows = Array.isArray(data) ? data : []; relayWo2.loaded = true;
  wo2Render();
}
function wo2Age(since){
  if(!since) return '';
  const m = Math.max(0, Math.round((Date.now() - new Date(since).getTime()) / 60000));
  return m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' m' : Math.floor(m / 1440) + ' d';
}
function wo2DocTag(r){
  if(r.stage === 'done' && r.doc_kind === 'invoice' && r.doc_status === 'draft') return ['good', wo2T('Draft invoice ready')];
  if(r.waiting_for === 'approval') return ['warn', wo2T('Waiting on approval')];
  if(r.waiting_for === 'parts') return ['warn', wo2T('Waiting on parts')];
  if(r.stage === 'done' && r.doc_kind !== 'invoice') return ['warn', wo2T('No invoice yet')];
  return null;
}
function wo2Filtered(){
  const q = ((document.getElementById('woFilterText') || {}).value || '').trim().toLowerCase();
  const tech = (document.getElementById('woFilterTech') || {}).value || '';
  return relayWo2.rows.filter(r => (!tech || r.mechanic_id === tech)
    && (!q || [r.ro_number, r.customer, r.vehicle, r.complaint].some(v => String(v || '').toLowerCase().includes(q))));
}
function wo2Render(){
  const box = document.getElementById('wo2Board'); if(!box) return;
  const rows = wo2Filtered();
  box.innerHTML = WO2_STAGES.map(([key, label, how]) => {
    const cards = rows.filter(r => r.stage === key);
    const total = cards.reduce((s, r) => s + Number(r.total || 0), 0);
    return `<section class="wo2-col" data-stage="${key}" aria-label="${esc(wo2T(label))}">
      <div class="wo2-col-head"><span class="wo2-dot st-${key}"></span><h3>${esc(wo2T(label))}</h3><span class="wo2-count">${cards.length}</span>${total ? `<span class="wo2-sum">${wo2Money(total)}</span>` : ''}</div>
      <p class="wo2-col-how">${esc(wo2T(how))}</p>
      <div class="wo2-cards">${cards.map(wo2Card).join('') || `<p class="wo2-empty">${esc(wo2T('Nothing here'))}</p>`}</div>
    </section>`;
  }).join('');
  box.querySelectorAll('.wo2-card').forEach(c => {
    c.addEventListener('click', (e) => { if(e.target.closest('.wo2-move, .wo2-menu')) return; if(typeof openRepairOrder === 'function') openRepairOrder(Number(c.dataset.id)); });
    c.addEventListener('keydown', (e) => { if((e.key === 'Enter' || e.key === ' ') && e.target === c){ e.preventDefault(); if(typeof openRepairOrder === 'function') openRepairOrder(Number(c.dataset.id)); } });
    c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('is-drag'); });
    c.addEventListener('dragend', () => c.classList.remove('is-drag'));
  });
  box.querySelectorAll('.wo2-col').forEach(col => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('is-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('is-over'));
    col.addEventListener('drop', (e) => { e.preventDefault(); col.classList.remove('is-over'); const id = Number(e.dataTransfer.getData('text/plain')); if(id) wo2Move(id, col.dataset.stage); });
  });
  box.querySelectorAll('.wo2-move').forEach(b => b.onclick = (e) => { e.stopPropagation(); wo2OpenMenu(b); });
}
function wo2Card(r){
  const tag = wo2DocTag(r);
  const lvl = WO2_LEVEL[r.stage] || 0;
  const initials = String(r.mechanic_name || '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return `<article class="wo2-card" tabindex="0" draggable="true" data-id="${Number(r.id)}" aria-label="${esc((r.ro_number || '') + ' ' + (r.vehicle || '') + ', ' + (r.customer || ''))}">
    <div class="wo2-card-top"><span class="wo2-no">${esc(r.ro_number || '#' + r.id)}</span>
      ${r.job_type === 'mobile' ? `<span class="wo2-tag road">${esc(wo2T('Road call'))}</span>` : ''}
      ${r.priority === 'urgent' || r.priority === 'high' ? `<span class="wo2-tag hot">${esc(wo2T(r.priority === 'urgent' ? 'Urgent' : 'High'))}</span>` : ''}
      <span class="wo2-age" title="${esc(wo2T('Time in this stage'))}">${esc(wo2Age(r.since))}</span></div>
    <div class="wo2-unit">${esc(r.vehicle || '')}</div>
    <div class="wo2-problem">${esc(r.complaint || '')}</div>
    ${tag ? `<span class="wo2-tag ${tag[0]}">${esc(tag[1])}</span>` : ''}
    <div class="wo2-pipe d2-pipe still" style="--level:${lvl}%" role="img" aria-label="${esc(wo2T('How far along') + ': ' + lvl + '%')}"><i></i></div>
    <div class="wo2-card-foot">
      <span class="wo2-av" aria-hidden="true">${esc(initials || '—')}</span>
      <span class="wo2-cust">${esc(r.customer || '')}${r.mechanic_name ? ' · ' + esc(r.mechanic_name) : ''}</span>
      <span class="wo2-money">${wo2Money(r.total)}</span>
      <button type="button" class="wo2-move" aria-haspopup="menu" aria-label="${esc(wo2T('Move') + ' ' + (r.ro_number || ''))}">${esc(wo2T('Move'))}</button>
    </div>
  </article>`;
}
function wo2OpenMenu(btn){
  document.querySelectorAll('.wo2-menu').forEach(m => m.remove());
  const card = btn.closest('.wo2-card'); const id = Number(card.dataset.id);
  const cur = (relayWo2.rows.find(r => r.id === id) || {}).stage;
  const m = document.createElement('div'); m.className = 'wo2-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = WO2_STAGES.filter(s => s[0] !== cur).map(([k, l]) => `<button type="button" role="menuitem" data-to="${k}">${esc(wo2T('Move to') + ' ' + wo2T(l))}</button>`).join('');
  btn.parentNode.appendChild(m);
  const first = m.querySelector('button'); if(first) first.focus();
  m.querySelectorAll('[data-to]').forEach(b => b.onclick = (e) => { e.stopPropagation(); m.remove(); wo2Move(id, b.dataset.to); });
  const close = (e) => { if(!m.contains(e.target) && e.target !== btn){ m.remove(); document.removeEventListener('click', close, true); } };
  setTimeout(() => document.addEventListener('click', close, true), 0);
  m.addEventListener('keydown', (e) => { if(e.key === 'Escape'){ m.remove(); btn.focus(); } });
}
async function wo2Move(id, stage){
  const r = relayWo2.rows.find(x => x.id === id);
  if(!r || r.stage === stage) return;
  const { error } = await sb.rpc('wo_move', { p_job: id, p_stage: stage });
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not move the work order'); return; }
  const label = (WO2_STAGES.find(s => s[0] === stage) || [])[1] || stage;
  if(typeof recordsToast === 'function') recordsToast(typeof relayFmt === 'function' ? relayFmt('{wo} moved to {stage}', { wo: r.ro_number || '#' + id, stage: wo2T(label) }) : ((r.ro_number || '#' + id) + ' moved to ' + label));
  await wo2Load();
}

// ---------- the work order page: stages, lines and "Invoice it" at the top ----------
async function wo2DecorateOrder(job, opts){
  if(!relayWo2.on || !opts || !opts.isShop || !job) return;
  const body = document.getElementById('roBody'); if(!body) return;
  const old = document.getElementById('wo2Order'); if(old) old.remove();
  const stage = wo2StageOf(job.status);
  const idx = WO2_STAGES.findIndex(s => s[0] === stage);
  const box = document.createElement('section'); box.id = 'wo2Order'; box.className = 'wo2-order';
  box.innerHTML = `<ol class="wo2-steps" aria-label="${esc(wo2T('Stage'))}">${WO2_STAGES.map(([k, l], i) =>
      `<li class="${i < idx ? 'is-past' : i === idx ? 'is-now' : ''}" ${i === idx ? 'aria-current="step"' : ''}><span class="d2-pipe still" style="--level:${i < idx ? 100 : i === idx ? 60 : 0}%"><i></i></span><b>${esc(wo2T(l))}</b></li>`).join('')}</ol>
    <div class="wo2-order-row">
      <div class="wo2-lines" id="wo2Lines">${esc(wo2T('Loading the lines…'))}</div>
      ${opts.billing ? `<div class="wo2-order-acts">
        <button type="button" class="ghost-btn" id="wo2EditLines">${esc(wo2T('Labor, parts and fees'))}</button>
        <button type="button" class="btn-primary" id="wo2InvoiceIt">${esc(wo2T('Invoice it'))}</button></div>` : ''}
    </div>`;
  body.insertBefore(box, body.firstChild);
  if(!opts.billing){ document.getElementById('wo2Lines').textContent = ''; return; }
  const { data: docId } = await sb.rpc('wo_document', { p_job: job.id, p_create: false });
  const linesBox = document.getElementById('wo2Lines'); if(!linesBox) return;
  if(docId){
    const [{ data: doc }, { data: items }] = await Promise.all([
      sb.from('invoices').select('id, kind, status, total, doc_number').eq('id', docId).maybeSingle(),
      sb.from('invoice_items').select('id').eq('invoice_id', docId)]);
    const n = (items || []).length;
    linesBox.innerHTML = doc ? `<b>${esc(doc.doc_number || '')}</b> · ${esc(wo2T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} ${esc(wo2T(doc.status))} · ${n} ${esc(wo2T(n === 1 ? 'line' : 'lines'))} · <b>${wo2Money(doc.total)}</b>` : '';
  } else linesBox.textContent = wo2T('No lines yet. Add labor, parts and fees.');
  const edit = document.getElementById('wo2EditLines');
  if(edit) edit.onclick = async () => {
    const { data: id, error } = await sb.rpc('wo_document', { p_job: job.id, p_create: true });
    if(error || !id){ if(typeof relayFail === 'function') relayFail(error || { message: 'Could not open the lines.' }, 'Could not open the lines'); return; }
    if(typeof openEstimateEditor === 'function') relayOpenDoc(Number(id));
  };
  const inv = document.getElementById('wo2InvoiceIt');
  if(inv){
    if(['invoiced', 'paid', 'cancelled'].includes(job.status)) inv.classList.add('hidden');
    inv.onclick = async () => {
      inv.disabled = true; inv.classList.add('d2-busy'); inv.textContent = wo2T('Making the invoice…');
      const { data: id, error } = await sb.rpc('wo_invoice_it', { p_job: job.id });
      inv.disabled = false; inv.classList.remove('d2-busy'); inv.textContent = wo2T('Invoice it');
      if(error || !id){ if(typeof relayFail === 'function') relayFail(error || { message: 'No invoice was made.' }, 'Could not make the invoice'); return; }
      if(typeof relayDone === 'function') await relayDone(box, wo2T('Invoice ready to check and send'));
      if(typeof openEstimateEditor === 'function') relayOpenDoc(Number(id));
      if(relayWo2.view === 'board') wo2Load();
    };
  }
}
function wo2StageOf(status){
  return status === 'new' ? 'new'
    : ['assigned', 'en_route', 'on_site', 'diagnosing', 'repairing', 'quality_control'].includes(status) ? 'progress'
    : ['waiting_approval', 'waiting_parts'].includes(status) ? 'waiting'
    : status === 'complete' ? 'done' : status === 'invoiced' ? 'invoiced' : status === 'paid' ? 'paid' : null;
}

// ---------- "+ New invoice": the work order is made behind it ----------
// v2.8: the person first chooses Estimate or Invoice (an estimate makes a NEW work order, an invoice a finished one).
async function wo2NewInvoice(){
  if(!relayWo2.on) return false;
  let kind = 'invoice';
  const custs = typeof relayCustomers === 'function' ? await relayCustomers() : [];   // v2.12: any name can be typed (custpick.js)
  const f = document.createElement('div'); f.className = 'rec-form wo2-newinv';
  f.innerHTML = `<div class="field"><label>${esc(wo2T('What do you want to make?'))}</label>
      <div class="kind-toggle wo2-kind nj-type-pick" role="group" aria-label="${esc(wo2T('Estimate or invoice'))}">
        <button type="button" class="kind-toggle-btn" data-wo2kind="estimate" aria-pressed="false"><b>${esc(wo2T('Estimate'))}</b><span>${esc(wo2T('The customer approves the price first'))}</span></button>
        <button type="button" class="kind-toggle-btn active" data-wo2kind="invoice" aria-pressed="true"><b>${esc(wo2T('Invoice'))}</b><span>${esc(wo2T('The work is done, send the bill'))}</span></button>
      </div></div>
    <p class="meta" id="wo2NiHelp">${esc(wo2T('Relay keeps a work order behind every invoice, so the unit\'s history and your reports stay complete.'))}</p>
    <div class="wo2-ni2"><div>${relayCustomerFieldHtml('wo2NiCust', wo2T('Customer'), '')}</div>
    <div class="field"><label for="wo2NiUnit">${esc(wo2T('Unit (optional)'))}</label><input id="wo2NiUnit" list="wo2NiUnitList" autocomplete="off" maxlength="60" placeholder="${esc(wo2T('Unit number: pick one or type a new one'))}"><datalist id="wo2NiUnitList"></datalist></div></div>
    <div class="field"><label for="wo2NiNote">${esc(wo2T('What was done (optional)'))}</label><input id="wo2NiNote" maxlength="500" placeholder="${esc(wo2T('e.g. Tire repair at the yard'))}"></div>
    <p class="form-error" id="wo2NiErr" role="alert"></p>
    <div class="job-actions"><button type="button" class="btn-primary" id="wo2NiGo">${esc(wo2T('Make the invoice'))}</button></div>`;
  if(typeof openFormSheet === 'function') openFormSheet(wo2T('New estimate or invoice'), [f]);
  const setKind = (k) => {
    kind = k === 'estimate' ? 'estimate' : 'invoice';
    f.querySelectorAll('[data-wo2kind]').forEach(b => { const on = b.dataset.wo2kind === kind; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    f.querySelector('#wo2NiGo').textContent = wo2T(kind === 'estimate' ? 'Make the estimate' : 'Make the invoice');
    f.querySelector('#wo2NiHelp').textContent = wo2T(kind === 'estimate'
      ? 'The estimate gets a new work order, so you can send it for approval and start the job from it.'
      : 'Relay keeps a work order behind every invoice, so the unit\'s history and your reports stay complete.');
    const note = f.querySelector('#wo2NiNote'); note.placeholder = wo2T(kind === 'estimate' ? 'e.g. Brakes, both axles' : 'e.g. Tire repair at the yard');
    const lab = f.querySelector('label[for="wo2NiNote"]'); if(lab) lab.textContent = wo2T(kind === 'estimate' ? 'What needs doing (optional)' : 'What was done (optional)');
  };
  f.querySelectorAll('[data-wo2kind]').forEach(b => b.onclick = () => setKind(b.dataset.wo2kind));
  const cust = f.querySelector('#wo2NiCust'), unit = f.querySelector('#wo2NiUnit'), ulist = f.querySelector('#wo2NiUnitList');
  let unitFor = null;
  relayCustomerFieldWire(cust, custs, async (m) => {   // the units of a customer on the list are suggested
    const id = m ? m.id : null; if(id === unitFor) return; unitFor = id;
    const units = await relayUnitsOf(id);
    ulist.innerHTML = units.map(u => `<option value="${esc(u.unit_number)}">${esc([u.make, u.model].filter(Boolean).join(' '))}</option>`).join('');
  });
  f.querySelector('#wo2NiGo').onclick = async () => {
    const err = f.querySelector('#wo2NiErr'); err.textContent = '';
    if(!cust.value.trim()){ err.textContent = wo2T('Type the customer\'s name.'); cust.focus(); return; }
    const go = f.querySelector('#wo2NiGo'); go.disabled = true; go.classList.add('d2-busy');
    const c = await relayFindOrMakeCustomer(cust.value);   // on the list, or added now
    const u = c.error ? {} : await relayFindOrMakeUnit(c.customerId, unit.value);
    if(c.error || u.error){ go.disabled = false; go.classList.remove('d2-busy'); err.textContent = c.error || u.error; return; }
    const args = { p_customer: c.customerId, p_unit: u.unitId || null, p_note: f.querySelector('#wo2NiNote').value.trim() || null };
    const { data, error } = await sb.rpc(kind === 'estimate' ? 'wo_new_estimate' : 'wo_new_invoice', args);
    go.disabled = false; go.classList.remove('d2-busy');
    if(error || !data){ err.textContent = (error && error.message) || wo2T(kind === 'estimate' ? 'The estimate could not be made.' : 'The invoice could not be made.'); return; }
    if(typeof closeFormSheet === 'function') closeFormSheet();
    if(typeof wdFresh === 'function' && data.job_id && wpOn()) await wdFresh(Number(data.job_id));   // v2.66: the work order itself, ready to type in
    else if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(data.invoice_id));
    if(kind === 'estimate' && typeof refreshDocsTable === 'function') refreshDocsTable(true);
  };
  return true;
}

// ---------- Relay admin: switch a shop on or off ----------
async function wo2AdminSection(container, org){
  if(!container || !org) return;
  const sec = document.createElement('section'); sec.className = 'as-p-sec';
  sec.innerHTML = `<h4>${esc(wo2T('New work orders (v2)'))}</h4><p class="as-p-help" id="wo2AdmState">${esc(wo2T('Checking…'))}</p><div class="as-p-actions"><button type="button" class="ghost-btn" id="wo2AdmBtn" disabled>…</button></div>`;
  container.appendChild(sec);
  const { data } = await sb.from('organizations').select('wo2_enabled').eq('id', org).maybeSingle();
  let on = !!(data && data.wo2_enabled);
  const draw = () => {
    sec.querySelector('#wo2AdmState').textContent = on ? wo2T('On: this shop uses the board, the automatic stages and the draft invoice when finished.') : wo2T('Off: this shop sees the work orders as before.');
    const b = sec.querySelector('#wo2AdmBtn'); b.disabled = false; b.textContent = on ? wo2T('Switch off') : wo2T('Switch on');
  };
  draw();
  sec.querySelector('#wo2AdmBtn').onclick = async () => {
    const { error } = await sb.rpc('admin_set_wo2', { p_org: org, p_on: !on });
    if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change it'); return; }
    on = !on; draw(); if(typeof recordsToast === 'function') recordsToast(on ? 'New work orders switched on' : 'New work orders switched off');
  };
}
