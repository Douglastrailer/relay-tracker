// ============================================================
// Relay — the work order, laid out and working like BigShop's, in Relay's colors.
// v2.51 (Douglas 19 Dec 2026: "do it like how bigshop does" → "Layout only, Relay colors" → "everything should work exactly
// like bigshop" → mock-up approved → "Go step 1"). Plan: docs/WORK-ORDER-BIGSHOP-BUILD-PLAN-2026-12-19.md, mock-up
// design-docs/mockups/wo-bigshop-layout.html. Shop people only; mechanics keep their own screen.
//  - Top (stays on screen): number, customer • unit • VIN, the arrow status bar Estimate › Approved › In progress ›
//    Work completed › Invoiced, Send, Print, More.
//  - Left: the job card (name, customer and vehicle side by side with View, progress, description and comments,
//    attachments), Inspections, Services (search + templates, one card per service with a small table per kind:
//    labor / parts / fees / other, coloured + chips, a summary line, + Add service, the total), then the rest of the work
//    order in sections that fold open (no tabs).
//  - Right (stays on screen): Balance due with Invoice + Pay and the breakdown, Assignment, Timeline, Financials,
//    Workflow status and Order status.
// Lines are typed in place while the estimate/invoice can change and saved like the editor (replace_invoice_items, 0112
// keeps the service). v2.49/v2.50 pieces (status bar, Send, services, folds) are reused.
// ============================================================
const wo3T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);
const wo3Money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function wo3Dur(ms){
  const m = Math.max(0, Math.round(ms / 60000));
  if(m < 60) return relayFmt('{n} min', { n: m });
  const h = Math.floor(m / 60), r = m % 60;
  if(h < 48) return r ? relayFmt('{h} h {m} min', { h, m: r }) : relayFmt('{h} h', { h });
  return relayFmt('{n} days', { n: Math.round(h / 24) });
}

const WO3_FOLDS = [['Request and diagnosis', ['overview', 'diagnosis']], ['Labor time', ['labor']], ['Parts used', ['parts']], ['Inspection', ['inspection']],
  ['Photos', ['photos']], ['Messages', ['messages']], ['Estimates and invoices', ['billing']], ['History', ['history']]];
let wo3Opening = false;
// called by showWoTab (shop.js): open the section that holds that part and bring it into view
function wo3ShowFold(tab){
  if(!document.querySelector('#roBody .wo3')) return false;
  if(typeof wpShow === 'function' && wpShow(tab)) return true;   // v2.64: its tab
  if(typeof woLastTab !== 'undefined') woLastTab = 'overview';   // reopening a work order never jumps down the page
  const d = [...document.querySelectorAll('#roBody .wo3-fold')].find(f => f.dataset.tabs.split(' ').includes(tab));
  if(!d || (wo3Opening && tab === 'overview')) return true;
  d.open = true;
  if(!wo3Opening && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

// ---------------- the arrow status bar ----------------
const WO3_STEPS = [['estimate', 'Estimate'], ['approved', 'Approved'], ['progress', 'In progress'], ['completed', 'Work completed'], ['invoiced', 'Invoiced']];
const WO3_EST = ['new', 'assigned', 'en_route', 'on_site', 'diagnosing', 'waiting_approval'];
function wo3Approved(job){
  const d = wo3W && wo3W.doc;
  return !!job.authorized_at || !!(d && d.kind === 'estimate' && ['approved', 'converted'].includes(d.status)) || !!(d && d.kind === 'invoice');
}
function wo3StepOf(job){
  const s = job.status;
  if(['invoiced', 'paid'].includes(s)) return 'invoiced';
  if(s === 'complete') return 'completed';
  if(['repairing', 'waiting_parts', 'quality_control'].includes(s)) return 'progress';
  if(s === 'cancelled') return null;
  return wo3Approved(job) && s !== 'waiting_approval' ? 'approved' : 'estimate';
}
function wo3Steps(job){
  const box = document.getElementById('wo3Steps'); if(!box) return;
  const now = wo3StepOf(job), idx = WO3_STEPS.findIndex(s => s[0] === now);
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status);
  box.innerHTML = WO3_STEPS.map(([k, l], i) => {
    const follows = k === 'approved' || k === 'invoiced';   // these follow the estimate's approval and the invoice
    const cls = i < idx ? 'is-past' : i === idx ? 'is-now' : '';
    const off = locked || follows || i === idx;
    const tip = k === 'approved' ? 'Follows the customer\'s approval of the estimate' : k === 'invoiced' ? 'Follows the invoice and its payments' : '';
    return `<button type="button" class="wo3-st ${cls}" data-step="${k}"${off ? ' disabled' : ''}${tip ? ` title="${esc(wo3T(tip))}"` : ''}${i === idx ? ' aria-current="step"' : ''}>${esc(wo3T(l))}</button>`;
  }).join('') + (job.status === 'cancelled' ? `<span class="wo3-cancelled">${esc(wo3T('Cancelled'))}</span>` : '');
  box.querySelectorAll('.wo3-st:not([disabled])').forEach(b => b.onclick = async () => {
    const k = b.dataset.step;
    if(typeof roSetStatus !== 'function') return;
    if(k === 'estimate') return roSetStatus(job, 'diagnosing');
    if(k === 'progress') return roSetStatus(job, 'repairing');
    if(k === 'completed'){ if(await relayConfirm({ message: wo3T('Mark this work order complete?'), confirmText: wo3T('Work completed') })) return roSetStatus(job, 'complete'); }
  });
  if(typeof wpSteps === 'function') wpSteps(job);   // v2.64
}

// ---------------- the layout ----------------
// move today's pieces into the new layout (every id and button keeps working) and add the new cards
function wo3Arrange(job, ctx){
  const body = document.getElementById('roBody'); if(!body) return false;
  const layout = body.querySelector('.wo-layout'), main = body.querySelector('.wo-main'), head = body.querySelector('.wo-head'), side = document.getElementById('woSide');
  if(!layout || !main || !head) return false;
  wo3W = null;   // the last work order's lines are not this one's
  const sum = document.getElementById('woSummary');   // kept hidden: the place the repeat-repair warning goes (shopkit.js)
  const c = ctx.cust, u = ctx.unit;
  wo3Ctx = ctx;
  const wrap = document.createElement('div'); wrap.className = 'wo3';
  // the old header stays (hidden) so every old button and id still works; More reaches its buttons
  head.classList.add('wo3-old-head'); head.setAttribute('aria-hidden', 'true');
  const acts = head.querySelector('.wo-actions'); if(acts) acts.classList.add('wo3-old-acts');
  const unitLine = u ? [typeof UNIT_TYPE_LABELS !== 'undefined' ? UNIT_TYPE_LABELS[u.unit_type] : '', u.unit_number].filter(Boolean).join(' ') : (job.vehicle || '');
  const ymm = u ? [u.year, u.make, u.model].filter(Boolean).join(' ') : '';
  const top = document.createElement('section'); top.className = 'wo3-top';
  top.innerHTML = `<div class="wo3-ttl"><h2 class="wo3-wonum">${esc(job.ro_number || ('WO-' + job.id))}</h2>
      <div class="wo3-ttl-sub">${c ? `<button type="button" class="wo3-lnk" id="wo3CustLink">${esc(c.company_name)} ↗</button>` : esc(job.customer || '')}${unitLine ? ` • ${u ? `<button type="button" class="wo3-lnk" id="wo3UnitLink">${esc(unitLine)} ↗</button>` : esc(unitLine)}` : ''}${u && u.vin ? ` • VIN <span class="wo3-mono">${esc(u.vin)}</span>` : ''}</div></div>
    <nav class="wo3-steps" id="wo3Steps" aria-label="${esc(wo3T('Status — click to change'))}"></nav>
    <div class="wo3-bar" id="wo3Bar"></div>`;
  // v2.55: the unit strip and warning flags sit under the top bar, but scroll with the page (not stuck over it)
  const unitBar = document.createElement('section'); unitBar.className = 'wo3-unitbar';
  unitBar.innerHTML = `${wo3StripHtml(job, ctx, u, unitLine, ymm)}<div class="wo3-flags" id="wo3Flags" role="note"></div>`;
  const cols = document.createElement('div'); cols.className = 'wo3-cols';
  const left = document.createElement('div'); left.className = 'wo3-main';
  const right = document.createElement('aside'); right.className = 'wo3-side'; right.setAttribute('aria-label', wo3T('Money, assignment and timeline'));
  const created = (() => { try { return new Date(job.created_at).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined); } catch(_){ return ''; } })();
  const story = [job.complaint, (job.cause || job.diagnosis) ? wo3T('Cause') + ': ' + (job.cause || job.diagnosis) : '', job.correction ? wo3T('Correction') + ': ' + job.correction : ''].filter(Boolean);
  left.innerHTML = `
    <section class="wo3-card wo3-job">
      <div class="wo3-rowx"><label class="wo3-lbl" for="wo3Title">${esc(wo3T('Work order name'))}</label><span class="wo3-meta wo3-right" id="wo3TitleSaved" role="status" aria-live="polite"></span></div>
      <input class="wo3-box1 wo3-titlein" id="wo3Title" maxlength="200" value="${esc(job.title || '')}" placeholder="${esc((job.complaint || '').split('\n')[0] || wo3T('e.g. Annual DOT inspection, engine overhaul, brake job'))}"${['invoiced', 'paid', 'cancelled'].includes(job.status) ? ' readonly' : ''}>
      <div class="wo3-chips" id="wo3Chips">${job.priority && ['high', 'urgent'].includes(job.priority) ? `<span class="wo3-chip is-warn">${esc(wo3T(typeof PRIORITY_LABELS !== 'undefined' ? PRIORITY_LABELS[job.priority] : job.priority))}</span>` : ''}${job.safety_issue ? `<span class="wo3-chip is-bad">${esc(wo3T('Safety issue'))}</span>` : ''}</div>
      <div class="wo3-g2">
        <div><div class="wo3-rowx"><span class="wo3-lbl">${esc(wo3T('Customer'))}</span>${c ? `<button type="button" class="wo3-lnk wo3-view" data-view="cust">${esc(wo3T('View'))} ↗</button>` : ''}</div>
          <button type="button" class="wo3-box1 wo3-sel" data-change="1">${esc(c ? c.company_name : (job.customer || wo3T('No customer record linked.')))}</button>
          <div class="wo3-meta">${c && c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a> · ` : ''}${esc(relayFmt('Created {d}', { d: created }))}</div></div>
        <div><div class="wo3-rowx"><span class="wo3-lbl">${esc(wo3T('Vehicle'))}</span>${u ? `<button type="button" class="wo3-lnk wo3-view" data-view="unit">${esc(wo3T('View'))} ↗</button>` : ''}</div>
          <button type="button" class="wo3-box1 wo3-sel" data-change="1">${esc(ymm || unitLine || wo3T('No unit record linked.'))}</button>
          <div class="wo3-meta">${u && u.vin ? `VIN <span class="wo3-mono">${esc(u.vin)}</span>` : ''}${unitLine ? ` · ${esc(wo3T('Unit'))} ${esc(u ? u.unit_number || unitLine : unitLine)}` : ''}${job.odometer ? ` · ${esc(relayFmt('Mileage {n}', { n: Number(job.odometer).toLocaleString('en-US') }))}` : ''}</div></div>
      </div>
      <div class="wo3-prog" id="wo3Prog"></div>
      <div class="wo3-rowx wo3-mt"><span class="wo3-lbl">${esc(wo3T('Description and comments'))}</span>
        <button type="button" class="wo3-ai wo3-right" data-wo3go="diagnosis">✦ ${esc(wo3T('Natasha, write it up'))}</button><button type="button" class="wo3-lnk" data-wo3go="overview">${esc(wo3T('Edit'))}</button></div>
      <div class="wo3-box1 wo3-desc">${story.length ? story.map(s => `<div>• ${esc(s)}</div>`).join('') : `<span class="wo3-ph">${esc(wo3T('No complaint recorded'))}</span>`}</div>
      <button type="button" class="wo3-lnk wo3-att" data-wo3go="photos" id="wo3Photos">📎 ${esc(wo3T('Attachments & photos'))} +</button>
    </section>
    <section class="wo3-card wo3-inspc" id="wo3InspCard"><div class="wo3-rowx"><span class="wo3-h">☑ ${esc(wo3T('Inspections'))}</span><button type="button" class="wo3-lnk wo3-right" data-wo3go="inspection">+ ${esc(wo3T('Add'))}</button></div>
      <div id="wo3Insp"><button type="button" class="wo3-startinsp" data-wo3go="inspection">☑ ${esc(wo3T('Start inspection'))}</button></div></section>
    <section class="wo3-card wo3-work" id="wo3Work"><div class="wo3-sub">${esc(wo3T('Loading the work…'))}</div></section>`;
  if(sum){ sum.classList.add('hidden'); left.querySelector('.wo3-job').after(sum); }
  // the rest of the work order: sections that fold open in place (no tabs)
  const folds = document.createElement('div'); folds.className = 'wo3-folds';
  const panes = [...main.querySelectorAll('.wo-pane')];
  WO3_FOLDS.forEach(([label, keys]) => {
    const mine = panes.filter(p => p.dataset.pane.split(' ').some(k => keys.includes(k)) && !p.dataset.wo3);
    if(!mine.length) return;
    const d = document.createElement('details'); d.className = 'wo3-fold'; d.dataset.tabs = keys.join(' ');
    d.innerHTML = `<summary><span>${esc(wo3T(label))}</span><span class="wo3-fold-n"></span></summary><div class="wo3-fold-body"></div>`;
    mine.forEach(p => { p.dataset.wo3 = '1'; p.classList.remove('hidden'); d.querySelector('.wo3-fold-body').appendChild(p); });
    folds.appendChild(d);
  });
  folds.querySelectorAll('.wo3-fold[data-tabs="parts"], .wo3-fold[data-tabs="billing"]').forEach(d => d.classList.add('hidden'));   // v2.57/v2.58: parts and documents live in the Services and Order status cards   // v2.57: parts are added in the Services card only
  const tabsNav = main.querySelector('.wo-tabs'); if(tabsNav){ tabsNav.classList.add('hidden'); folds.appendChild(tabsNav); }
  [...main.children].forEach(ch => { if(ch.classList && ch.classList.contains('wo-pane')){ ch.classList.remove('hidden'); folds.appendChild(ch); } else if(ch !== head) left.appendChild(ch); });
  left.appendChild(folds);
  wo3Opening = true; setTimeout(() => { wo3Opening = false; }, 0);
  right.innerHTML = `${ctx.billing ? '<section class="wo3-card wo3-money" id="wo3Money"></section>' : ''}
    <section class="wo3-card wo3-sec s-as" id="wo3Assign"></section>
    <section class="wo3-card wo3-sec s-tl" id="wo3Time"></section>
    ${ctx.billing ? '<section class="wo3-card wo3-sec s-fi" id="wo3Fin"></section>' : ''}
    <section class="wo3-card" id="wo3Status"></section>`;
  if(side){ side.classList.add('hidden'); wrap.appendChild(side); }   // no second panel; kept hidden for the code that fills it
  cols.appendChild(left); cols.appendChild(right);
  wrap.appendChild(head); wrap.appendChild(top); wrap.appendChild(unitBar); wrap.appendChild(cols);
  layout.replaceWith(wrap);
  wrap.querySelectorAll('[data-wo3go]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab(b.dataset.wo3go); });
  const cl = document.getElementById('wo3CustLink'), ul = document.getElementById('wo3UnitLink');
  const viewCust = () => { if(c && typeof openCustomerProfile === 'function') openCustomerProfile(c.id); };
  const viewUnit = () => { if(u && typeof openUnitHistory === 'function') openUnitHistory(u.id); };
  if(cl) cl.onclick = viewCust; if(ul) ul.onclick = viewUnit;
  wrap.querySelectorAll('[data-view]').forEach(b => b.onclick = () => (b.dataset.view === 'cust' ? viewCust() : viewUnit()));
  wrap.querySelectorAll('[data-change]').forEach(b => b.onclick = () => { if(typeof wo3CustVeh === 'function') return wo3CustVeh(job);   // v2.60: pick or add the customer and the vehicle here (VIN lookup / scan)
    if(typeof showWoTab === 'function') showWoTab('overview'); const e = document.getElementById('woEditBtn'); if(e) e.click(); });
  const ti = document.getElementById('wo3Title');   // v2.52 (0113): the work order name, saved as you leave the box
  if(ti){ ti.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); ti.blur(); } });
    ti.addEventListener('change', async () => { const v = ti.value.trim().slice(0, 200) || null; const { error } = await sb.from('jobs').update({ title: v }).eq('id', job.id);
      if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the name'); return; } job.title = v; const sv = document.getElementById('wo3TitleSaved'); if(sv) sv.textContent = wo3T('Saved'); }); }
  wo3Steps(job); wo3Progress(job);
  wo3Assign(job, ctx); wo3Timeline(job, ctx.hist || []); wo3StatusCard(job); wo3Bar(job);
  wo3LoadWork(job, ctx);
  wo3LoadInspection(job, ctx);
  wo3LoadPhotos(job);
  wo3Flags(job, c);
  if(typeof wo5Enhance === 'function') wo5Enhance(job, ctx);   // v2.61: the rest of BigShop's work order (wo5.js)
  if(typeof wpArrange === 'function') wpArrange(job, ctx);   // v2.64: a page with tabs, nothing twice (wopage.js)
  return true;
}
let wo3Ctx = null;

// v2.60: Natasha drafts the work into THIS work order's estimate (a new service with her lines), instead of a separate estimate
async function wo3NatDraft(btn){
  const W = wo3W; if(!W || !W.edit) return;
  btn.disabled = true; const old = btn.textContent; btn.textContent = '✦ ' + wo3T('Natasha is drafting…');
  const reset = () => { btn.disabled = false; btn.textContent = old; };
  let data = null, msg = null;
  try {
    const r = await sb.functions.invoke('assistant', { body: { mode: 'draft_estimate', job_id: W.job.id } });
    data = r.data; msg = data && data.error;
    if(r.error){ msg = r.error.message; try { const b = r.error.context && typeof r.error.context.json === 'function' ? await r.error.context.clone().json() : null; if(b && b.error) msg = b.error; } catch(_){} }
  } catch(e){ msg = e && e.message ? e.message : String(e); }
  if(!wo3W || wo3W !== W){ return; }
  reset();
  if(msg){ if(typeof relayNotice === 'function') relayNotice(msg, { kind: 'info', title: 'Natasha' }); return; }
  if(!data || !data.lines || !data.lines.length){ if(typeof relayNotice === 'function') relayNotice(wo3T('Natasha could not suggest lines from this complaint and diagnosis.') + (data && data.note ? '\n\n' + data.note : ''), { kind: 'info', title: 'Natasha' }); return; }
  const k = 's' + (W.n++); W.svcs.push({ k, title: String(W.job.title || (W.job.complaint || '').split('\n')[0] || wo3T('Work')).slice(0, 120) });
  data.lines.forEach(l => W.lines.push({ item_type: l.item_type || 'labor', line_kind: null, description: l.description || '', quantity: Number(l.quantity) || 1, unit_price: cprNatasha(l, W.org.labor_rate, W.rate !== W.shopRate ? W.rate : null),
    taxable: !!l.taxable, item_id: l.item_id || null, _pn: '', _s: k, line_status: (l.item_type || 'labor') === 'labor' ? 'pending' : null }));
  W.closed[k] = false;
  wo3RenderWork(); wo3SaveSoon(0);
  if(typeof recordsToast === 'function') recordsToast(wo3T('Natasha added her draft as a new service. Check the prices.'));
  if(data.note && typeof relayNotice === 'function') relayNotice(data.note, { kind: 'info', title: 'Natasha' });
}

// ---------------- v2.58 (fix plan step 2): stay on the work order ----------------
// Convert to invoice: the estimate's lines (services, parts with their stock link) become the invoice, and the work order shows it.
// v2.63: one at a time. The button says it is working, so nobody presses it twice; an estimate that already became an invoice
// (pressed twice, or made on another screen) opens that invoice instead of an error; and there is one question, not two in a row.
let wo3Making = false;
function wo3Busy(on){
  ['wo3Main', 'wo3Convert'].forEach(id => { const b = document.getElementById(id); if(!b) return;
    if(on){ if(b.dataset.was == null) b.dataset.was = b.innerHTML; b.disabled = true; b.textContent = wo3T('Making the invoice…'); }
    else if(b.dataset.was != null){ b.disabled = false; b.innerHTML = b.dataset.was; delete b.dataset.was; } });
}
async function wo3Convert(job, quiet){
  if(wo3Making) return null;
  wo3Making = true;
  try { return await wo3ConvertNow(job, quiet); } finally { wo3Making = false; wo3Busy(false); }
}
async function wo3ConvertNow(job, quiet){
  await wo3Flush();
  const W = wo3W; if(!W || !W.billing) return null;
  if(typeof w5InvoiceCheck === 'function' && !w5InvoiceCheck(job)) return null;   // v2.61: BigShop's checks before Invoiced
  let doc = W.doc;
  if(doc && doc.kind === 'invoice') return Number(doc.id);
  const notDone = !['complete', 'invoiced', 'paid'].includes(job.status), notOk = !(doc && ['approved', 'converted'].includes(doc.status));
  if(notDone || notOk){
    const ok = await relayConfirm(notDone && notOk ? { title: wo3T('Make the invoice?'), message: wo3T('The customer has not approved this estimate and the work is not marked complete. Mark the work order Work completed and make the invoice?'), confirmText: wo3T('Complete and invoice') }
      : notDone ? { title: wo3T('The work is not complete'), message: wo3T('Mark the work order Work completed and make the invoice?'), confirmText: wo3T('Complete and invoice') }
      : { title: wo3T('Make the invoice?'), message: wo3T('The customer has not approved this estimate yet. Make the invoice from it anyway?'), confirmText: wo3T('Make the invoice') });
    if(!ok) return null;
  }
  wo3Busy(true);
  if(notDone){
    const { error: ce } = await sb.from('jobs').update({ status: 'complete' }).eq('id', job.id);
    if(ce){ if(typeof relayFail === 'function') relayFail(ce, 'Could not complete the work order'); return null; }
    job.status = 'complete';
  }
  if(!doc){
    const r = await sb.rpc('wo_document', { p_job: job.id, p_create: true });
    if(r.error || !r.data){ if(typeof relayFail === 'function') relayFail(r.error || {}, 'Could not make the invoice'); return null; }
    doc = { id: r.data, kind: 'estimate', status: 'draft' };
  }
  let { data, error } = await sb.rpc('convert_estimate_to_invoice', { p_estimate: Number(doc.id) });
  if(error && /already turned into an invoice/i.test(error.message || '')){
    const { data: inv } = await sb.from('invoices').select('id, status').eq('source_estimate_id', Number(doc.id)).eq('kind', 'invoice').order('id', { ascending: false });
    const live = (inv || []).find(x => x.status !== 'void'); if(live){ data = live.id; error = null; }
  }
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not make the invoice'); return null; }
  if(typeof notifyKick === 'function') notifyKick();
  if(!quiet && typeof recordsToast === 'function') recordsToast(wo3T('Invoice made. Its lines are below.'));
  if(typeof openRepairOrder === 'function') await openRepairOrder(job.id);   // the same work order, now showing the invoice
  return Number(data) || null;
}
// the payments of an invoice in a window on top of the work order (Relay's payments box, with its checks, proof and refunds)
async function wo3PayWindow(job, invId, back){   // back (v2.63): opened from the customer page, it goes back there
  const { data: d, error } = await sb.from('invoices').select('*').eq('id', invId).maybeSingle();
  if(error || !d){ if(typeof relayFail === 'function') relayFail(error || {}, 'Could not open the payments'); return; }
  let doc = d;
  if(doc.status === 'draft'){
    if(!(await relayConfirm({ title: wo3T('Finalize the invoice?'), message: wo3T('To take a payment the invoice is finalized. Nothing is emailed. You can still change it later.'), confirmText: wo3T('Finalize') }))) return;
    const u = await sb.from('invoices').update({ status: 'unpaid' }).eq('id', invId).eq('status', 'draft');
    if(u.error){ if(typeof relayFail === 'function') relayFail(u.error, 'Could not finalize the invoice'); return; }
    doc = Object.assign({}, doc, { status: 'unpaid' });
  }
  document.querySelectorAll('.wo3-paywin').forEach(x => x.remove());
  const ov = document.createElement('div'); ov.className = 'wo3-modal wo3-paywin'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', wo3T('Payments'));
  ov.innerHTML = `<div class="wo3-modal-card"><div class="wo3-modal-head"><div><h3>${esc(wo3T('Payments'))} · <span class="wo3-mono">${esc(doc.doc_number || '')}</span></h3><p class="wo3-sub">${esc(doc.customer_name || '')}</p></div><button type="button" class="wo3-icon" data-x aria-label="${esc(wo3T('Close'))}">×</button></div>
    <div class="wo3-paybody"><div id="estPayments"></div></div></div>`;
  document.body.appendChild(ov);
  const close = (reload) => { ov.remove(); window.payAfterHook = null; document.removeEventListener('keydown', onKey, true); if(reload && typeof back === 'function') back(); else if(reload && typeof openRepairOrder === 'function') openRepairOrder(job.id); };
  const onKey = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(true); } };   // v2.59: only this window, not the work order behind it
  document.addEventListener('keydown', onKey, true);
  ov.querySelector('[data-x]').onclick = () => close(true);
  window.payAfterHook = () => { close(true); return true; };   // after a payment, refund or write-off: back to the work order, refreshed
  window.wo3PayOpen = true;
  try { if(typeof loadInvoicePayments === 'function') await loadInvoicePayments(doc); } finally { window.wo3PayOpen = false; }
  const pf = ov.querySelector('#payForm'); if(pf) pf.classList.remove('pay-collapsed');
  if(typeof w6PayDecorate === 'function') w6PayDecorate(ov, doc);   // v2.62: BigShop's Record Payment (Full Balance, method cards) (wo6.js)   // v2.59: the glass design folds the form until asked; here it is what you came for
  const amt = ov.querySelector('#payAmt'); if(amt){ amt.focus(); if(amt.select) amt.select(); }
}
// the work order's other estimates and invoices (older ones, converted ones): listed under Order status, viewed as a PDF in place
async function wo3OtherDocs(job, doc){
  const box = document.getElementById('wo3Status'); if(!box) return;
  if(typeof wpOn === 'function' && wpOn()) return;   // v2.65: they are on the Estimate & invoice tab
  const { data } = await sb.from('invoices').select('id, kind, status, doc_number, total').eq('job_id', job.id).order('id');
  const others = (data || []).filter(x => !doc || x.id !== doc.id);
  if(!others.length || !document.getElementById('wo3Status')) return;
  const el = document.createElement('div'); el.className = 'wo3-otherdocs';
  el.innerHTML = `<div class="wo3-lbl wo3-mt">${esc(wo3T('Other documents'))}</div>` + others.map(x => `<button type="button" class="wo3-odoc" data-odoc="${x.id}"><span>${esc(wo3T(x.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(x.doc_number || '#' + x.id)}</span></span><span class="wo3-meta">${esc(wo3T(x.status))} · ${wo3Money(x.total)}</span></button>`).join('');
  box.appendChild(el);
  el.querySelectorAll('[data-odoc]').forEach(b => b.onclick = () => { const id = Number(b.dataset.odoc); if(typeof viewInvoicePdfInApp === 'function') viewInvoicePdfInApp(id); else if(typeof viewInvoicePdf === 'function') viewInvoicePdf(id); });
}

// ---------------- v2.57: parts in one place (the Services card) ----------------
function wo3OldPartsHtml(){
  const W = wo3W; if(!W || !W.old || !W.old.length) return '';
  const tot = W.old.reduce((t, o) => t + o.qty * o.price, 0);
  return `<section class="wo3-oldparts" id="wo3OldParts" role="note"><div class="wo3-rowx"><b>${esc(wo3T('Parts used on this work order, not on the estimate yet'))}</b><span class="wo3-right wo3-mono">${wo3Money(tot)}</span></div>
    ${W.old.map(o => `<div class="wo3-oldrow"><span>${esc(o.name)}${o.pn ? ` <span class="wo3-mono wo3-meta">${esc(o.pn)}</span>` : ''}</span><span class="wo3-mono">${esc(String(o.qty))} × ${wo3Money(o.price)}</span></div>`).join('')}
    ${W.edit ? `<button type="button" class="wo3-add-old" id="wo3OldPartsAdd">+ ${esc(wo3T('Add to the estimate'))}</button>` : `<p class="wo3-sub">${esc(wo3T('Open the estimate for changes to add them.'))}</p>`}</section>`;
}
function wo3OldPartsToEstimate(){
  const W = wo3W; if(!W || !W.edit || !W.old || !W.old.length) return;
  let k = W.svcs.length ? W.svcs[W.svcs.length - 1].k : null;
  if(!k){ k = 's' + (W.n++); W.svcs.push({ k, title: String(W.job.title || (W.job.complaint || '').split('\n')[0] || wo3T('Parts')).slice(0, 120) }); }
  W.old.forEach(o => W.lines.push({ item_type: 'part', line_kind: null, description: o.name + (o.pn ? ' (' + o.pn + ')' : ''), quantity: o.qty, unit_price: o.price, taxable: true, item_id: o.item_id, _pn: o.pn, _s: k }));
  W.old = [];
  wo3RenderWork(); wo3SaveSoon(0);
}
// the part search under a part line's box: your parts by name or part number, with price and stock; or keep what you typed
// v2.59: the list sits right under its box, on screen (fixed), and follows the box when the work order scrolls
function wo3PartPlace(inp, pop){
  if(!inp.isConnected){ wo3PartPopHide(); return; }
  const r = inp.getBoundingClientRect(), h = window.innerHeight || 800;
  if(r.bottom < 0 || r.top > h){ pop.style.visibility = 'hidden'; return; }
  pop.style.visibility = '';
  const below = h - r.bottom > 240 || r.top < 260;
  pop.style.left = Math.round(r.left) + 'px'; pop.style.minWidth = Math.max(280, Math.round(r.width)) + 'px';
  pop.style.top = below ? Math.round(r.bottom + 4) + 'px' : ''; pop.style.bottom = below ? '' : Math.round(h - r.top + 4) + 'px';
}
function wo3PartPopHide(){ const p = document.getElementById('wo3PartPop'); if(p) p.remove(); }
async function wo3PartPop(inp){
  if(!wo3W) return;
  if(!wo3W.parts) await wo3LoadParts();
  if(!wo3W || document.activeElement !== inp) return;
  const q = inp.value.trim().toLowerCase();
  const list = (wo3W.parts || []).filter(p => !q || (p.name + ' ' + (p.part_number || '')).toLowerCase().includes(q)).slice(0, 8);
  let pop = document.getElementById('wo3PartPop');
  if(!pop){ pop = document.createElement('div'); pop.id = 'wo3PartPop'; pop.className = 'wo3-pp'; pop.setAttribute('role', 'listbox'); document.body.appendChild(pop); }
  wo3PartPlace(inp, pop);
  if(!pop.dataset.wired){ pop.dataset.wired = '1'; const follow = () => { const p = document.getElementById('wo3PartPop'); if(p && p._inp) wo3PartPlace(p._inp, p); }; window.addEventListener('scroll', follow, true); window.addEventListener('resize', follow); }
  pop._inp = inp;
  pop.innerHTML = list.map(p => `<button type="button" class="wo3-pp-row" role="option" data-pp="${p.id}"><span><b>${esc(p.name)}</b>${p.part_number ? ` <span class="wo3-mono">${esc(p.part_number)}</span>` : ''}</span><span class="wo3-mono">${wo3Money(p.unit_price)}</span></button>`).join('')
    + (q ? `<div class="wo3-pp-new">${esc(relayFmt('Not in your parts: keep “{t}” as typed', { t: inp.value.trim() }))}</div>` : '')
    + (!list.length && !q ? `<div class="wo3-pp-new">${esc(wo3T('No parts in your inventory yet. Type the part name.'))}</div>` : '');
  pop.querySelectorAll('[data-pp]').forEach(b => b.onmousedown = e => {
    e.preventDefault();
    const p = wo3W.parts.find(x => String(x.id) === b.dataset.pp); if(!p) return;
    inp.value = wo3PartLabel(p); wo3PartPopHide(); wo3Typed(inp, true);
  });
}

// v2.55 look (Fullbay-style): the unit's details in one strip under the top bar, and warning flags
function wo3StripHtml(job, ctx, u, unitLine, ymm){
  const miles = job.odometer != null ? job.odometer : (u && u.odometer != null ? u.odometer : null);
  const tech = job.mechanic_id ? ((ctx.names || {})[job.mechanic_id] || wo3T('Assigned')) : wo3T('Unassigned');
  const cells = [['Unit', unitLine], ['Vehicle', ymm], ['VIN', u && u.vin ? u.vin : '', 'mono'], ['Miles', miles != null ? Number(miles).toLocaleString('en-US') : ''], ['Technician', tech]].filter(x => x[1]);
  if(!cells.length) return '';
  return `<div class="wo3-strip">${cells.map(([l, v, m]) => `<div><small>${esc(wo3T(l))}</small><b${m ? ' class="wo3-mono"' : ''}>${esc(v)}</b></div>`).join('')}</div>`;
}
async function wo3Flags(job, c){
  const box = document.getElementById('wo3Flags'); if(!box) return;
  const flags = [];
  const today = (() => { const d = new Date(); const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); })();
  const billing = typeof can !== 'function' || can('billing');
  const [over, rep] = await Promise.all([
    c && billing ? sb.from('invoices').select('due_date').eq('customer_id', c.id).eq('kind', 'invoice').in('status', ['unpaid', 'sent']).lt('due_date', today).order('due_date').limit(1) : Promise.resolve({ data: null }),
    job.unit_id ? sb.rpc('unit_repeat_repairs', { p_job: job.id }) : Promise.resolve({ data: null })
  ].map(p => p.then(x => x, () => ({ data: null }))));
  if(typeof roLastJobId !== 'undefined' && roLastJobId !== job.id) return;
  const o = (over.data || [])[0];
  if(o && o.due_date){ const days = Math.max(1, Math.round((new Date(today + 'T12:00:00') - new Date(o.due_date + 'T12:00:00')) / 864e5)); flags.push(['bad', relayFmt('Customer past due — {n} days', { n: days })]); }
  const R = rep.data || [];
  if(R.some(r => r.same_kind)){ const r = R.filter(x => x.same_kind).sort((a, b) => a.days_ago - b.days_ago)[0]; flags.push(['warn', relayFmt('Same repair {n} days ago', { n: r.days_ago })]); }
  else if(R.length) flags.push(['info', relayFmt('Here {n} days ago', { n: Math.min(...R.map(r => r.days_ago)) })]);
  if(R.some(r => r.under_warranty)) flags.push(['info', wo3T('A repair is under warranty')]);
  box.innerHTML = flags.map(([t, l]) => `<span class="wo3-flag is-${t}">${t === 'bad' ? '⚠ ' : ''}${esc(l)}</span>`).join('');
  box.classList.toggle('hidden', !flags.length);
}

function wo3Progress(job){
  const box = document.getElementById('wo3Prog'); if(!box) return;
  const k = wo3StepOf(job), i = WO3_STEPS.findIndex(s => s[0] === k);
  const pct = job.status === 'cancelled' ? 0 : [10, 30, 60, 90, 100][i] || 0;
  const label = job.status === 'cancelled' ? wo3T('Cancelled') : wo3T(typeof statusLabel === 'function' ? statusLabel(job.status) : job.status);
  box.innerHTML = `<div class="wo3-rowx"><span class="wo3-lbl">${esc(label)}</span><span class="wo3-meta wo3-right">${pct}%</span></div><div class="wo3-bar2"><i style="width:${pct}%"></i></div>`;
}

// the buttons on top: Send (the estimate or the invoice: opens it and starts the editor's own send, with its checks),
// Print, More (every other work order button), History
function wo3Bar(job){
  const tb = document.getElementById('wo3Bar'); if(!tb) return;
  const W = wo3W, doc = W && W.doc, isInv = doc && doc.kind === 'invoice';
  const billing = W ? W.billing : !!(wo3Ctx && wo3Ctx.billing);
  tb.innerHTML = `${billing && job.status !== 'cancelled' ? `<button type="button" class="wo3-send" id="wo3Send" title="${esc(wo3T(isInv ? 'Send invoice' : 'Send estimate'))}">${relayIc('send')} ${esc(wo3T('Send'))}</button>` : ''}
    <button type="button" class="ghost-btn" id="wo3Print">${relayIc('print')} ${esc(wo3T('Print'))}</button>
    <details class="row-more wo3-more"><summary class="ghost-btn" aria-label="${esc(wo3T('More work order actions'))}">${esc(wo3T('More'))} ⋯</summary><div class="row-menu" id="wo3MoreMenu"></div></details>
    <button type="button" class="wo3-icon" id="wo3Hist" title="${esc(wo3T('History'))}" aria-label="${esc(wo3T('History'))}">⟲</button>`;
  const old = () => [...document.querySelectorAll('#roBody .wo3-old-acts button')];
  const pr = document.getElementById('wo3Print'); if(pr) pr.onclick = () => { if(typeof w5Print === 'function') return w5Print(job); const o = document.getElementById('woActPrint'); if(o) o.click(); };   // v2.61: BigShop's Print window
  const sd = document.getElementById('wo3Send'); if(sd) sd.onclick = () => wo3Send();
  const hi = document.getElementById('wo3Hist'); if(hi) hi.onclick = () => { if(typeof showWoTab === 'function') showWoTab('history'); };
  const more = tb.querySelector('.wo3-more');
  more.addEventListener('toggle', () => {
    if(!more.open) return;
    const menu = document.getElementById('wo3MoreMenu'), seen = new Set();
    menu.innerHTML = '';
    old().filter(b => !['woActPrint', 'woActEstimate', 'woActInvoice', 'woActDraft'].includes(b.id) && !b.closest('summary') && !b.classList.contains('hidden') && b.textContent.trim()).forEach(b => {
      const key = b.id || b.textContent.trim(); if(seen.has(key)) return; seen.add(key);
      const x = document.createElement('button'); x.type = 'button'; x.className = 'text-btn'; x.textContent = b.textContent.trim();
      x.onclick = () => { more.open = false; b.click(); };
      menu.appendChild(x);
    });
    if(typeof wpMoreMenu === 'function') wpMoreMenu(menu, more);   // v2.64: + what the tiles did
  });
}

async function wo3Flush(){ if(wo3W && wo3W.timer){ clearTimeout(wo3W.timer); wo3W.timer = null; await wo3SaveLines(); } }
// ---------------- Send to customer (v2.52, like BigShop): what the customer sees on the left, how to send on the right ----------------
// Email goes through Relay's own email (send-invoice-email, as the editor does); a text opens your own Messages app with the
// text and the link filled in (Relay has no texting service). Copy link gives the estimate's approval link.
async function wo3Send(){
  // v2.65: the window opens at once with what is already on this page; the last typing is saved and checked behind it (Send waits for that)
  if(wo3W && wo3W.doc && wo3W.doc.id && typeof relaySendDoc === 'function'){
    const W = wo3W;
    return relaySendDoc(Number(W.doc.id), { before: wo3Flush, have: { doc: W.doc, cust: (wo3Ctx && wo3Ctx.cust) || null, unit: (wo3Ctx && wo3Ctx.unit) || null, lines: W.lines.filter(wo3Named).map(l => { const sv = W.svcs.find(s => s.k === l._s); return Object.assign({}, l, { service_title: sv ? sv.title : l.service_title }); }) },
      onDone: () => { if(typeof openRepairOrder === 'function') openRepairOrder(W.job.id); } });
  }
  await wo3Flush();
  const W = wo3W;
  if(!W || !W.doc){ if(typeof relayNotice === 'function') relayNotice(wo3T('Add the work first: the estimate is made from the lines.')); return; }
  if(typeof relaySendDoc === 'function') return relaySendDoc(Number(W.doc.id), { onDone: () => { if(typeof openRepairOrder === 'function') openRepairOrder(W.job.id); } });   // v2.60: the paper on the left
  const doc = W.doc, isInv = doc.kind === 'invoice', c = (wo3Ctx && wo3Ctx.cust) || null, u = (wo3Ctx && wo3Ctx.unit) || null;
  const live = W.lines.filter(wo3Named);
  const by = k => live.filter(l => wo3KindOf(l) === k).reduce((s, l) => s + wo3LineTotal(l), 0);
  const svcRows = W.svcs.map(sv => { const mine = live.filter(l => l._s === sv.k); if(!mine.length) return '';
    const cnt = ['labor', 'part', 'tire'].map(k => { const n = mine.filter(l => wo3KindOf(l) === k).length; return n ? relayFmt(k === 'labor' ? '{n} labor' : k === 'part' ? (n === 1 ? '{n} part' : '{n} parts') : (n === 1 ? '{n} tire' : '{n} tires'), { n }) : ''; }).filter(Boolean).join(' · ');
    return `<div class="wo3-snd-svc"><span><b>${esc(sv.title || wo3T('Work'))}</b><small>${esc(cnt)}</small></span><span class="wo3-mono">${wo3Money(mine.reduce((s, l) => s + wo3LineTotal(l), 0))}</span></div>`; }).join('');
  const row = (k, v, cls) => v ? `<div class="wo3-row${cls ? ' ' + cls : ''}"><span>${esc(wo3T(k))}</span><span class="wo3-mono">${v}</span></div>` : '';
  const email = doc.customer_email || (c && c.email) || '', phone = (c && c.phone) || '';
  const ov = document.createElement('div'); ov.className = 'wo3-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', wo3T('Send to customer'));
  ov.innerHTML = `<div class="wo3-modal-card wo3-snd">
    <div class="wo3-modal-head"><div><h3>${esc(wo3T('Send to customer'))}</h3><p class="wo3-sub">${esc(wo3T(isInv ? 'Send the invoice to the customer' : 'Send the estimate to the customer'))}</p></div><button type="button" class="wo3-icon" data-x aria-label="${esc(wo3T('Close'))}">×</button></div>
    <div class="wo3-snd-cols">
      <div class="wo3-snd-prev"><div class="wo3-lbl">👁 ${esc(wo3T('Customer preview'))}</div>
        <div class="wo3-snd-doc"><div class="wo3-rowx"><b>${esc(wo3T(isInv ? 'Invoice' : 'Estimate'))} #<span class="wo3-mono">${esc(doc.doc_number || doc.id)}</span></b><span class="wo3-chip wo3-right">${esc(wo3T(isInv ? 'Invoice' : 'Estimate'))}</span></div>
          <div class="wo3-g2"><div class="wo3-box1 wo3-col"><span class="wo3-lbl">${esc(wo3T('Customer'))}</span><b>${esc(c ? c.company_name : (W.job.customer || ''))}</b></div>
            <div class="wo3-box1 wo3-col"><span class="wo3-lbl">${esc(wo3T('Vehicle'))}</span><b>${esc(u ? [u.year, u.make, u.model].filter(Boolean).join(' ') || u.unit_number : (W.job.vehicle || ''))}</b>${u && u.vin ? `<small class="wo3-mono">VIN ${esc(u.vin.slice(-8))}</small>` : ''}</div></div>
          <div class="wo3-lbl wo3-mt">${esc(wo3T('Services'))}</div>${svcRows}
          <div class="wo3-break"><div class="wo3-lbl">$ ${esc(wo3T('Summary'))}</div>
            ${row('Labor', by('labor') ? wo3Money(by('labor')) : '')}${row('Parts', by('part') ? wo3Money(by('part')) : '')}${row('Tires', by('tire') ? wo3Money(by('tire')) : '')}${row('Materials', by('material') ? wo3Money(by('material')) : '')}
            ${row('Fees & mileage', by('fee') ? wo3Money(by('fee')) : '')}${row('Sublet', by('sub') ? wo3Money(by('sub')) : '')}${row('Other', by('other') ? wo3Money(by('other')) : '')}
            ${row(cprDiscLabel(doc), Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : '', 'is-good')}${row('Tax', Number(doc.tax_amount) > 0 ? wo3Money(doc.tax_amount) : '')}
            ${row('Total', wo3Money(doc.total), 'is-total')}</div></div></div>
      <div class="wo3-snd-how">
        <label class="wo3-lbl" for="wo3SndMsg">${esc(wo3T('Message (optional)'))}</label>
        <textarea id="wo3SndMsg" rows="3" maxlength="600" placeholder="${esc(wo3T('Add a personal message to include with the link…'))}"></textarea>
        <label class="wo3-ch"><input type="checkbox" id="wo3SndEmail"${email ? ' checked' : ''}><span><b>✉ ${esc(wo3T('Email'))}</b><small>${esc(wo3T('Send the document by email'))}</small>
          <input type="email" id="wo3SndTo" value="${esc(email)}" placeholder="${esc(wo3T('customer@example.com'))}" aria-label="${esc(wo3T('Email address'))}"></span></label>
        <label class="wo3-ch"><input type="checkbox" id="wo3SndSms"><span><b>💬 ${esc(wo3T('Text message'))}</b><small>${esc(wo3T('Opens your Messages app with the text and the link'))}</small>
          <input type="tel" id="wo3SndPhone" value="${esc(phone)}" placeholder="${esc(wo3T('Phone number'))}" aria-label="${esc(wo3T('Phone number'))}"></span></label>
        <p class="wo3-sub">${esc(wo3T(isInv ? 'The customer gets the invoice as a PDF.' : 'The customer gets a link to view and approve the work online.'))}</p>
        <p class="form-error" id="wo3SndErr" role="alert"></p></div></div>
    <div class="wo3-modal-foot">${isInv ? '' : `<button type="button" class="ghost-btn" id="wo3SndCopy">🔗 ${esc(wo3T('Copy link'))}</button>`}<span class="wo3-right"></span>
      <button type="button" class="ghost-btn" data-x>${esc(wo3T('Cancel'))}</button><button type="button" class="wo3-send" id="wo3SndGo"></button></div></div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if(e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  ov.addEventListener('click', e => { if(e.target === ov) close(); });
  const count = () => { const n = ($('wo3SndEmail').checked ? 1 : 0) + ($('wo3SndSms').checked ? 1 : 0); $('wo3SndGo').innerHTML = relayIc('send') + ' ' + esc(relayFmt('Send ({n})', { n })); $('wo3SndGo').disabled = !n; };
  ['wo3SndEmail', 'wo3SndSms'].forEach(id => $(id).onchange = count); count();
  $('wo3SndTo').oninput = () => { if($('wo3SndTo').value.trim()) $('wo3SndEmail').checked = true; count(); };
  $('wo3SndPhone').oninput = () => { if($('wo3SndPhone').value.trim()) $('wo3SndSms').checked = true; count(); };
  setTimeout(() => $('wo3SndMsg').focus(), 30);
  // the estimate's approval link (sending it marks the estimate as sent, like the editor's Send)
  const token = async () => {
    if(isInv) return null;
    if(doc.status === 'sent' && doc.approval_token) return doc.approval_token;
    const { data, error } = await sb.rpc('send_estimate_for_approval', { p_invoice: doc.id });
    if(error){ $('wo3SndErr').textContent = error.message; return null; }
    doc.status = 'sent'; doc.approval_token = data; return data;
  };
  const link = t => (typeof approvalLink === 'function' ? approvalLink(t) : location.origin + '/approve.html?t=' + t);
  if($('wo3SndCopy')) $('wo3SndCopy').onclick = async () => { const t = await token(); if(!t) return; if(typeof copyText === 'function') await copyText(link(t)); if(typeof recordsToast === 'function') recordsToast(wo3T('Link copied')); };
  $('wo3SndGo').onclick = async () => {
    const err = $('wo3SndErr'); err.textContent = '';
    const wantEmail = $('wo3SndEmail').checked, wantSms = $('wo3SndSms').checked;
    const to = $('wo3SndTo').value.trim(), ph = $('wo3SndPhone').value.trim(), msg = $('wo3SndMsg').value.trim();
    if(wantEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)){ err.textContent = wo3T('Enter the customer\'s email address.'); $('wo3SndTo').focus(); return; }
    if(wantSms && ph.replace(/\D/g, '').length < 7){ err.textContent = wo3T('Enter the customer\'s phone number.'); $('wo3SndPhone').focus(); return; }
    if(!(Number(doc.total) > 0)){ err.textContent = wo3T('The total is $0. Add the work first.'); return; }
    const go = $('wo3SndGo'); go.disabled = true; go.classList.add('d2-busy');
    const t = await token(); if(!isInv && !t){ go.disabled = false; go.classList.remove('d2-busy'); return; }
    let sent = 0;
    if(wantEmail){
      if(to !== doc.customer_email) await sb.from('invoices').update({ customer_email: to }).eq('id', doc.id);
      const { data, error } = await sb.functions.invoke('send-invoice-email', { body: { invoiceId: doc.id, recipientEmail: to } });
      if(error || (data && data.error)){ err.textContent = wo3T('The email did not go out. Try again.'); go.disabled = false; go.classList.remove('d2-busy'); return; }
      sent++;
    }
    if(wantSms){
      const body = [msg, isInv ? relayFmt('Invoice {n}: {t}', { n: doc.doc_number || '', t: wo3Money(doc.total) }) : relayFmt('Estimate {n}: {t}. View and approve: {l}', { n: doc.doc_number || '', t: wo3Money(doc.total), l: link(t) })].filter(Boolean).join('\n');
      location.href = 'sms:' + encodeURIComponent(ph) + '?&body=' + encodeURIComponent(body);
      sent++;
    }
    close();
    if(typeof recordsToast === 'function') recordsToast(relayFmt('Sent ({n})', { n: sent }));
    if(typeof openRepairOrder === 'function') await openRepairOrder(W.job.id);
  };
}
// a payment receipt to print (BigShop's "Payment receipt ready")
function wo3Receipt(p){
  const W = wo3W; if(!W || !W.doc) return;
  const doc = W.doc, c = wo3Ctx && wo3Ctx.cust, u = wo3Ctx && wo3Ctx.unit;
  const due = Math.max(0, Number(doc.total || 0) - Number(doc.amount_paid || 0) - Number(doc.credited_amount || 0) - Number(doc.written_off_amount || 0));
  const w = window.open('', '_blank', 'width=720,height=900'); if(!w){ if(typeof relayNotice === 'function') relayNotice(wo3T('Allow pop-ups to print the receipt.')); return; }
  const e = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${e(wo3T('Payment receipt'))}</title><style>body{font-family:system-ui,sans-serif;color:#14232B;max-width:640px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0 0 4px}.m{color:#53666E;font-size:13px}.g{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0}.b{border:1px solid #E1E5EA;border-radius:10px;padding:12px}.l{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#53666E}.r{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #EEF1F3;font-size:14px}.t{font-weight:700;font-size:16px;border:none}.mono{font-family:ui-monospace,Menlo,monospace}</style></head><body>
    <h1>${e(wo3T('Payment receipt'))}</h1><div class="m">${e(new Date(p.paid_on || p.created_at).toLocaleDateString())} · ${e(wo3T('Receipt'))} #RCP-${e(doc.doc_number || doc.id)}-${e(p.id)}</div>
    <div class="g"><div class="b"><div class="l">${e(wo3T('Bill to'))}</div><b>${e(c ? c.company_name : W.job.customer || '')}</b></div>
      <div class="b"><div class="l">${e(wo3T('Work order'))}</div><b>#${e(doc.doc_number || '')}</b><div class="m">${e(u ? [u.year, u.make, u.model].filter(Boolean).join(' ') : W.job.vehicle || '')}${u && u.unit_number ? ' · ' + e(wo3T('Unit')) + ' ' + e(u.unit_number) : ''}${u && u.vin ? '<br>VIN <span class="mono">' + e(u.vin) + '</span>' : ''}</div></div></div>
    <div class="l">${e(wo3T('Payment details'))}</div>
    <div class="r"><span>${e(wo3T('Payment method'))}</span><b>${e(p.method || '')}</b></div>${p.reference ? `<div class="r"><span>${e(wo3T('Reference'))}</span><span class="mono">${e(p.reference)}</span></div>` : ''}
    <div class="l" style="margin-top:18px">${e(wo3T('Invoice summary'))}</div>
    <div class="r"><span>${e(wo3T('Invoice total'))}</span><span>${wo3Money(doc.total)}</span></div><div class="r"><span>${e(wo3T('This payment'))}</span><span>−${wo3Money(p.amount)}</span></div>
    <div class="r t"><span>${e(wo3T('Balance due'))}</span><span>${wo3Money(due)}</span></div>${p.note ? `<p class="m">${e(p.note)}</p>` : ''}
    <script>window.onload=function(){window.print()}<\/script></body></html>`);
  w.document.close();
}

async function wo3TakePayment(){
  await wo3Flush();
  const W = wo3W; if(!W || !W.doc || W.doc.kind !== 'invoice') return;
  return wo3PayWindow(W.job, Number(W.doc.id));
}
// Invoice + Pay (BigShop's one money button): no invoice yet → make it from the work, then take the payment
async function wo3InvoicePay(job){
  await wo3Flush();
  const W = wo3W; if(!W) return;
  if(W.doc && W.doc.kind === 'invoice') return wo3TakePayment();
  const inv = await wo3Convert(job, true);
  if(inv) return wo3PayWindow(job, inv);
}

function wo3Assign(job, ctx){
  const box = document.getElementById('wo3Assign'); if(!box) return;
  const names = ctx.names || {};
  const tech = job.mechanic_id ? (names[job.mechanic_id] || wo3T('Assigned')) : wo3T('Unassigned');
  const pr = typeof PRIORITY_LABELS !== 'undefined' ? PRIORITY_LABELS[job.priority] : job.priority;
  const writer = job.created_by && names[job.created_by] ? names[job.created_by] : '';
  const row = (k, v, cls) => `<div class="wo3-row"><span>${esc(wo3T(k))}</span><span${cls ? ` class="${cls}"` : ''}>${v}</span></div>`;
  box.innerHTML = `<div class="wo3-lbl wo3-lbl-as">${esc(wo3T('Assignment'))}</div>
    ${pr ? row('Priority', `<span class="wo3-chip${['high', 'urgent'].includes(job.priority) ? ' is-warn' : ''}">${esc(wo3T(pr))}</span>`) : ''}
    ${writer ? row('Service writer', esc(writer)) : ''}
    ${row('Technician', esc(tech))}
    ${row('Service', esc(wo3T(job.job_type === 'inshop' ? 'In the shop' : 'Road service')))}`;
}

// how long each step took, from the status history
function wo3Timeline(job, hist){
  const box = document.getElementById('wo3Time'); if(!box) return;
  const steps = [{ at: job.created_at, label: wo3T('Created') }].concat((hist || []).filter(h => h.to_status && h.to_status !== 'new')
    .map(h => ({ at: h.changed_at, label: wo3T(statusLabel(h.to_status)) })));
  const fmt = d => { try { return new Date(d).toLocaleString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch(_){ return ''; } };
  const items = steps.slice(-7).map((s, i, a) => {
    const next = a[i + 1], last = i === a.length - 1;
    const spent = next ? relayFmt('{t} in {s}', { t: wo3Dur(new Date(next.at) - new Date(s.at)), s: s.label.toLowerCase() })
      : last && !['complete', 'invoiced', 'paid', 'cancelled'].includes(job.status) ? relayFmt('{t} so far', { t: wo3Dur(Date.now() - new Date(s.at)) }) : '';
    return `<li class="${last ? 'is-last' : ''}"><span class="wo3-dot"></span><span class="wo3-tl-t"><b>${esc(s.label)}</b>${spent ? `<small>${esc(spent)}</small>` : ''}</span><span class="wo3-tl-d">${esc(fmt(s.at))}</span></li>`;
  }).join('');
  box.innerHTML = `<div class="wo3-lbl wo3-lbl-tl">${esc(wo3T('Timeline'))}</div><ol class="wo3-tl">${items}</ol>`;
}

// Workflow status (the exact Relay status) and Order status (the document, Convert to invoice)
function wo3StatusCard(job){
  const box = document.getElementById('wo3Status'); if(!box) return;
  const W = wo3W, doc = W && W.doc;
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status);
  const opts = (typeof STATUS_ORDER !== 'undefined' ? STATUS_ORDER : []).filter(s => !['invoiced', 'paid', 'cancelled'].includes(s) && !(job.job_type === 'inshop' && ['en_route', 'on_site'].includes(s)));
  const billing = W ? W.billing : !!(wo3Ctx && wo3Ctx.billing);
  box.innerHTML = `<div class="wo3-wf"><div class="wo3-lbl">${esc(wo3T('Workflow status'))}</div>
    ${locked ? `<div class="wo3-box1">${esc(wo3T(statusLabel(job.status)))}</div>` : `<select id="wo3Workflow" class="wo3-selx" aria-label="${esc(wo3T('Workflow status'))}">${opts.map(s => `<option value="${s}"${s === job.status ? ' selected' : ''}>${esc(wo3T(statusLabel(s)))}</option>`).join('')}</select>`}</div>
    ${billing ? `<div class="wo3-lbl wo3-mt">${esc(wo3T('Order status'))}</div>
    ${doc ? `<button type="button" class="wo3-box1 wo3-doc" id="wo3OpenDoc"><span class="wo3-docl">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(doc.doc_number || '#' + doc.id)}</span></span>${typeof wdTag === 'function' ? wdTag(doc) : `<span>${esc(wo3T(doc.status))}</span>`}</button>` : `<div class="wo3-box1 wo3-ph">${esc(wo3T('No estimate yet'))}</div>`}
    ${doc && doc.kind === 'estimate' && !locked ? `<button type="button" class="wo3-box1 wo3-conv" id="wo3Convert">${esc(wo3T('Convert to invoice'))} ›</button>` : ''}` : ''}`;
  const sel = document.getElementById('wo3Workflow'); if(sel) sel.onchange = () => { if(typeof roSetStatus === 'function') roSetStatus(job, sel.value); };
  const od = document.getElementById('wo3OpenDoc'); if(od) od.onclick = () => { if(typeof wpTab === 'function' && typeof wpWrap === 'function' && wpWrap() && wpWrap().querySelector('[data-wptab="docs"]')) return wpTab('docs'); const w = document.getElementById('wo3Work'); if(w) w.scrollIntoView({ behavior: 'smooth', block: 'start' }); };   // v2.58: its lines are the Services card
  const cv = document.getElementById('wo3Convert'); if(cv) cv.onclick = () => wo3Convert(job);
  if(billing) wo3OtherDocs(job, doc);
  if(typeof w5AfterStatus === 'function') w5AfterStatus(job);   // v2.61: Convert from Invoice (wo5.js)
}

async function wo3LoadInspection(job, ctx){
  const box = document.getElementById('wo3Insp'); if(!box) return;
  const { data } = await sb.from('inspections').select('id, template_name, status, inspected_by, inspection_items(result)').eq('job_id', job.id);
  const list = data || []; if(!list.length || !document.getElementById('wo3Insp')) return;
  const names = (ctx && ctx.names) || {};
  box.innerHTML = list.map(i => {
    const items = i.inspection_items || [], bad = items.filter(x => x.result === 'repair').length, watch = items.filter(x => x.result === 'monitor').length;
    const answered = items.filter(x => x.result).length, pct = items.length ? Math.round(answered * 100 / items.length) : 0;
    const done = ['completed', 'complete'].includes(i.status);
    const words = bad ? wo3T('Issues found') : watch ? relayFmt('{n} to watch', { n: watch }) : done ? wo3T('All good') : wo3T('In progress');
    return `<div class="wo3-insp ${bad ? 'is-bad' : watch ? 'is-watch' : 'is-ok'}"><span class="wo3-insp-ic">${bad ? '⚠' : '☑'}</span>
      <div class="wo3-insp-main"><b>${esc(i.template_name || wo3T('Inspection'))}</b><span>${esc(pct + '% · ' + words)}</span><div class="wo3-insp-bar"><i style="width:${pct}%"></i></div></div>
      <button type="button" class="wo3-cont" data-wo3go="inspection">${esc(wo3T(done ? 'Open inspection' : 'Continue inspection'))}</button>
      ${i.inspected_by && names[i.inspected_by] ? `<span class="wo3-who">👤 ${esc(names[i.inspected_by])}</span>` : ''}</div>`;
  }).join('');
  box.querySelectorAll('[data-wo3go]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab('inspection'); });
  if(list.some(i => ['completed', 'complete'].includes(i.status))){ const ch = document.getElementById('wo3Chips'); if(ch && !ch.querySelector('.is-insp')) ch.insertAdjacentHTML('afterbegin', `<span class="wo3-chip is-ok is-insp">✓ ${esc(wo3T('Inspection'))}</span>`); }
}

async function wo3LoadPhotos(job){
  const b = document.getElementById('wo3Photos'); if(!b) return;
  const { count } = await sb.from('job_attachments').select('id', { count: 'exact', head: true }).eq('job_id', job.id);
  if(document.getElementById('wo3Photos') && count) b.textContent = '📎 ' + relayFmt('Attachments & photos ({n})', { n: count }) + ' +';
}

// ---------------- the services ----------------
// While the document can still change (a draft or "changes requested" estimate, a draft invoice, or none yet) the lines are
// typed right here; saved like the editor (replace_invoice_items: the database recounts tax, card fee and totals).
// v2.52 (0113): labor lines have a status, a technician and expected hours (changeable while the work goes on, also on an
// approved estimate, through wo_line_set); tires and materials (parts) and sub (other) are their own kinds; parts can be
// reserved; each service can be approved / declined / set pending, saved as a template.
let wo3W = null;   // { job, billing, doc, lines, svcs, edit, rate, parts, timer, closed, res, mechs, org }
const WO3_KIND_LABEL = { labor: 'Labor', part: 'Part', fee: 'Fee', mileage: 'Mileage', other: 'Other' };
const wo3KindOf = l => l.item_type === 'labor' ? 'labor' : l.item_type === 'part' ? (l.line_kind === 'tire' ? 'tire' : l.line_kind === 'material' ? 'material' : 'part')
  : ['fee', 'mileage'].includes(l.item_type) ? 'fee' : l.line_kind === 'sub' ? 'sub' : 'other';
// one small table per kind inside each service (BigShop): its name column, icon and columns
// v2.55 look: one line-icon style for each kind of line
const wo3Ico = p => `<svg class="wo3-kico" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const WO3_TABLES = [
  { k: 'labor', name: 'Labor name', ic: wo3Ico('<path d="M14.7 6.3a4 4 0 0 0 5 5L22 14l-8 8-2.3-2.3a4 4 0 0 0-5-5L3 11l8-8z"/>'), cols: ['status', 'tech', 'qty:Hours', 'exp', 'price:Rate'] },
  { k: 'part', name: 'Part name', ic: wo3Ico('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'), cols: ['pn', 'reserve', 'qty:Qty', 'cost', 'price:Price'] },
  { k: 'tire', name: 'Tire spec', ic: wo3Ico('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>'), cols: ['reserve', 'qty:Qty', 'cost', 'price:Price'] },
  { k: 'material', name: 'Material', ic: wo3Ico('<path d="M7 3h10l-1 18H8z"/><path d="M7 8h10"/>'), cols: ['pn', 'qty:Qty', 'cost', 'price:Price'] },
  { k: 'fee', name: 'Fee / mileage', ic: wo3Ico('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'), cols: ['qty:Qty', 'price:Price'] },
  { k: 'sub', name: 'Sublet', ic: wo3Ico('<path d="M7 7h12l-3-3M17 17H5l3 3"/>'), cols: ['qty:Qty', 'price:Price'] },
  { k: 'other', name: 'Other', ic: wo3Ico('<circle cx="12" cy="12" r="2"/>'), cols: ['qty:Qty', 'price:Price'] }];
// what "+ Labor", "+ Tire" … add
const WO3_ADD = { labor: { item_type: 'labor' }, part: { item_type: 'part', taxable: true }, tire: { item_type: 'part', line_kind: 'tire', taxable: true },
  material: { item_type: 'part', line_kind: 'material', taxable: true }, fee: { item_type: 'fee' }, sub: { item_type: 'other', line_kind: 'sub' },
  mileage: { item_type: 'mileage', description: 'Mileage' }, epa: { item_type: 'fee', description: 'EPA fee' } };
const WO3_LINE_STATUS = [['pending', 'Pending'], ['in_progress', 'In progress'], ['paused', 'Paused'], ['complete', 'Complete']];

// v2.65: the work order's document and its lines, asked for as soon as the work order is clicked (ro.js), while the rest of the page loads
let wo3Pre = null, wo3Unlock = null;
const WO3_DOC_COLS = '*';   // v2.68: also customer_rate, discount_pct (0122) when the database has them
function wo3Prefetch(jobId, billing){
  const p = !billing ? Promise.resolve(null) : (async () => {
    const { data: id } = await sb.rpc('wo_document', { p_job: jobId, p_create: false }); if(!id) return { id: null, doc: null, lines: [] };
    const [d, it] = await Promise.all([sb.from('invoices').select(WO3_DOC_COLS).eq('id', id).maybeSingle(),
      sb.from('invoice_items').select('*').eq('invoice_id', id).order('sort_order').order('id')]);   // '*': service_title (0112), line_status … (0113)
    return { id, doc: d.data, lines: it.data || [] };
  })();
  p.catch(() => {});
  return { id: jobId, p };
}
async function wo3LoadWork(job, ctx){
  const work = document.getElementById('wo3Work'); if(!work) return;
  const billing = ctx.billing;
  // v2.65: these do not wait for each other (they were seven steps one after another); the document may be on its way already (wo3Prefetch)
  const pre = wo3Pre && wo3Pre.id === job.id ? wo3Pre : wo3Prefetch(job.id, billing); wo3Pre = null;
  const orgP = !billing ? Promise.resolve({ data: {} }) : sb.from('organizations').select('labor_rate, epa_fee, waste_tire_fee').eq('id', job.org_id).maybeSingle()
    .then(r => r.error ? sb.from('organizations').select('labor_rate').eq('id', job.org_id).maybeSingle() : r);   // before migration 0113
  const resP = billing ? sb.rpc('wo_reservations', { p_job: job.id }).then(r => r) : Promise.resolve({ data: [] });
  const mechP = sb.from('profiles').select('id, name').eq('org_id', job.org_id).eq('role', 'mechanic').order('name').then(r => r);
  const usedP = billing ? sb.from('job_parts').select('id, item_id, qty, returned_qty, unit_price, invoice_id').eq('job_id', job.id).then(r => r) : Promise.resolve({ data: [] });
  const ownP = billing && job.customer_id && typeof cprLoad === 'function' ? cprLoad(job.customer_id) : Promise.resolve({ p: null });   // v2.68 (0122)
  const got = billing ? await pre.p : null, docId = got && got.id;
  let doc = null, lines = [], rate = 0, org = {}, shopRate = 0, own = null;
  if(docId){ doc = got.doc; lines = got.lines; }
  const ids = [...new Set(lines.map(l => l.item_id).filter(Boolean))], pn = {};
  if(ids.length){ const { data: inv } = await sb.from('inventory_items').select('id, part_number, cost').in('id', ids); (inv || []).forEach(p => pn[p.id] = p); }
  lines.forEach(l => { const p = l.item_id ? pn[l.item_id] : null; l._pn = p ? p.part_number || '' : ''; l._cost = p && p.cost != null ? Number(p.cost) : null; });
  const svcs = [], byT = {};
  lines.forEach(l => { if(l.card_fee_pct != null){ l._s = null; return; } const t = (l.service_title || '').trim(); if(!(t in byT)){ byT[t] = 's' + svcs.length; svcs.push({ k: byT[t], title: t }); } l._s = byT[t]; });
  const unlocked = !!doc && doc.kind === 'invoice' && ['unpaid', 'sent'].includes(doc.status) && wo3Unlock === Number(doc.id);   // v2.65: "Change the invoice" changes it right here
  const docOpen = !doc || unlocked || (doc.kind === 'estimate' ? ['draft', 'changes_requested'].includes(doc.status) : doc.status === 'draft');
  const edit = !!billing && docOpen && !(unlocked ? ['cancelled'] : ['invoiced', 'paid', 'cancelled']).includes(job.status) && !lines.some(l => l.invoice_unit_id);
  if(billing){
    org = ((await orgP) || {}).data || {};
    const lr = typeof locRate === 'function' ? locRate(job.location_id, 'labor_rate') : null;
    rate = shopRate = Number(lr != null ? lr : org.labor_rate || 0);
    own = ((await ownP) || {}).p || null;
    if(doc ? doc.customer_rate != null : own && own.labor_rate != null) rate = Number(doc ? doc.customer_rate : own.labor_rate);   // new labor lines at this customer's rate
  }
  const [rs, ms, jp] = await Promise.all([resP, mechP, usedP]);
  const res = {}; (Array.isArray(rs.data) ? rs.data : []).forEach(x => { res[x.item_id] = Number(x.qty); });
  if(!document.getElementById('wo3Work')) return;
  // v2.57: parts taken from stock on this work order (the old "Parts used", or a mechanic's phone) that are not on its estimate yet
  let old = [];
  if(billing && !(doc && doc.kind === 'invoice')){
    const J = (jp.data || []).filter(x => x.invoice_id == null && Number(x.qty) - Number(x.returned_qty || 0) > 0);
    if(J.length){
      const ids2 = [...new Set(J.map(x => x.item_id))];
      const { data: inv2 } = await sb.from('inventory_items').select('id, name, part_number, unit_price').in('id', ids2);
      const by = {}; (inv2 || []).forEach(p => { by[p.id] = p; });
      ids2.forEach(id => {
        const used = J.filter(x => x.item_id === id).reduce((t, x) => t + Number(x.qty) - Number(x.returned_qty || 0), 0);
        const onDoc = lines.filter(l => l.item_id === id).reduce((t, l) => t + Number(l.quantity || 0), 0);
        const left = Math.round((used - onDoc) * 100) / 100;
        const p = by[id] || {}, price = J.filter(x => x.item_id === id).map(x => x.unit_price).find(v => v != null);
        if(left > 0) old.push({ item_id: id, qty: left, name: p.name || wo3T('Part'), pn: p.part_number || '', price: Number(price != null ? price : p.unit_price || 0) });
      });
    }
  }
  wo3W = { job, billing, doc, lines, svcs, edit, rate, shopRate, own, org, res, mechs: (ms.data || []).filter(m => m.name), resOk: !rs.error, old,
    parts: wo3W && wo3W.job.org_id === job.org_id ? wo3W.parts : null, timer: null, n: svcs.length, closed: wo3W && wo3W.job.id === job.id ? wo3W.closed : {} };
  wo3RenderWork();
  wo3Money_(job, doc, lines, billing);
}

const wo3LineTotal = l => Number(l.quantity) * Number(l.unit_price);
const wo3Named = l => l.customer_decision !== 'declined' && l.card_fee_pct == null && (l.description || '').trim();
// can a labor line's status / technician change now (outside typing): the document is not closed
const wo3LiveDoc = () => { const d = wo3W && wo3W.doc; return !!d && !(d.kind === 'invoice' ? ['paid', 'void'].includes(d.status) : ['declined', 'converted'].includes(d.status)); };
function wo3Cell(col, l, i, T, edit){
  const [c, label] = col.split(':');
  const L = esc(wo3T(label || ''));
  if(c === 'pn') return `<td class="wo3-mono wo3-pn">${esc(l._pn || '—')}</td>`;
  if(c === 'cost') return `<td class="wo3-num wo3-cost" data-l="${esc(wo3T('Cost'))}">${l._cost != null ? wo3Money(l._cost) : '—'}</td>`;
  if(c === 'reserve'){
    if(!l.item_id || !wo3W.resOk) return `<td class="wo3-res"><span class="wo3-ph">—</span></td>`;
    const r = wo3W.res[l.item_id];
    const can = wo3W.billing && !['cancelled', 'invoiced', 'paid'].includes(wo3W.job.status);
    return `<td class="wo3-res"><button type="button" class="wo3-resbtn${r ? ' is-on' : ''}" data-res="${l.item_id}" data-qty="${Number(l.quantity)}"${can ? '' : ' disabled'}>${esc(r ? relayFmt('Reserved {n}', { n: r }) : wo3T('Reserve'))}</button></td>`;
  }
  if(c === 'status'){
    const can = edit || (l.id && wo3LiveDoc() && wo3W.billing);
    return `<td class="wo3-st2"><select class="wo3-ls is-${esc(l.line_status || 'pending')}" data-f="line_status" data-i="${i}" aria-label="${esc(wo3T('Status'))}"${can ? '' : ' disabled'}>${WO3_LINE_STATUS.map(([v, t]) => `<option value="${v}"${(l.line_status || 'pending') === v ? ' selected' : ''}>${esc(wo3T(t))}</option>`).join('')}</select></td>`;
  }
  if(c === 'tech'){
    const can = edit || (l.id && wo3LiveDoc() && wo3W.billing);
    const ms = wo3W.mechs.slice(); if(l.mechanic_id && !ms.some(m => m.id === l.mechanic_id)) ms.push({ id: l.mechanic_id, name: (wo3Ctx && wo3Ctx.names || {})[l.mechanic_id] || wo3T('Technician') });
    return `<td class="wo3-tech"><select class="wo3-ls" data-f="mechanic_id" data-i="${i}" aria-label="${esc(wo3T('Technician'))}"${can ? '' : ' disabled'}><option value="">${esc(wo3T('Unassigned'))}</option>${ms.map(m => `<option value="${esc(m.id)}"${l.mechanic_id === m.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></td>`;
  }
  if(c === 'exp'){
    if(!edit) return `<td class="wo3-num wo3-exp" data-l="${esc(wo3T('Exp'))}">${l.expected_hours != null ? esc(Number(l.expected_hours) + 'h') : '—'}</td>`;
    return `<td class="wo3-num wo3-exp" data-l="${esc(wo3T('Exp'))}"><input class="wo3-in wo3-in-n" data-f="expected_hours" type="number" inputmode="decimal" min="0" step="0.1" value="${l.expected_hours != null ? esc(String(Number(l.expected_hours))) : ''}" placeholder="—" aria-label="${esc(wo3T('Expected hours'))}"></td>`;
  }
  const f = c === 'qty' ? 'quantity' : 'unit_price';
  const v = c === 'qty' ? String(Number(l.quantity)) : Number(l.unit_price).toFixed(2);
  if(!edit) return `<td class="wo3-num" data-l="${L}">${c === 'qty' ? esc(v) : wo3Money(l.unit_price)}</td>`;
  return `<td class="wo3-num" data-l="${L}"><input class="wo3-in wo3-in-n" data-f="${f}" type="number" inputmode="decimal" min="0" step="${c === 'qty' ? 'any' : '0.01'}" value="${esc(v)}" aria-label="${L}"></td>`;
}
function wo3HeadCell(col){
  const [c, label] = col.split(':');
  const name = { pn: 'Part #', cost: 'Cost', reserve: 'Reserve', status: 'Status', tech: 'Technician', exp: 'Exp' }[c] || label;
  const num = ['qty', 'price', 'cost', 'exp'].includes(c);
  return `<th class="${num ? 'wo3-num' : ''}${c === 'pn' ? ' wo3-pn' : ''}${c === 'cost' ? ' wo3-cost' : ''}${c === 'exp' ? ' wo3-exp' : ''}">${esc(wo3T(name))}</th>`;
}

function wo3RenderWork(){
  const work = document.getElementById('wo3Work'); if(!work || !wo3W) return;
  const { doc, lines, svcs, edit, billing } = wo3W;
  const taxRate = doc ? Number(doc.tax_rate || 0) : 0;
  const estOpen = doc && doc.kind === 'estimate' && ['draft', 'sent', 'changes_requested'].includes(doc.status) && billing;
  const estSent = doc && doc.kind === 'estimate' && ['sent', 'viewed'].includes(doc.status);
  const chips = [['labor', '+ Labor'], ['part', '+ Part'], ['tire', '+ Tire'], ['material', '+ Material'], ['fee', '+ Fee'], ['sub', '+ Sub'], ['mileage', '+ Mileage']]
    .concat(Number(wo3W.org.epa_fee) > 0 ? [['epa', '+ EPA']] : []);
  const cards = svcs.map((sv, n) => {
    const rows = lines.map((l, i) => [l, i]).filter(([l]) => l._s === sv.k);
    const live = rows.filter(([l]) => wo3Named(l));
    const decs = [...new Set(rows.map(([l]) => l.customer_decision || ''))];
    const pill = rows.length && decs.length === 1 && decs[0] === 'approved' ? `<span class="wo3-auth is-ok">✓ ${esc(wo3T('Authorized'))}</span>`
      : rows.length && decs.length === 1 && decs[0] === 'declined' ? `<span class="wo3-auth is-no">✕ ${esc(wo3T('Declined'))}</span>`
      : estSent ? `<span class="wo3-auth">⧗ ${esc(wo3T('Waiting for approval'))}</span>` : doc && doc.kind === 'invoice' ? '' : `<span class="wo3-auth">⊘ ${esc(wo3T('Not authorized'))}</span>`;
    const title = edit ? `<input class="wo3-svc-title" data-svc="${sv.k}" value="${esc(sv.title)}" maxlength="120" placeholder="${esc(wo3T('Name this service, e.g. Brake job, rear axle'))}" aria-label="${esc(wo3T('Service name'))}">`
      : `<h4>${esc(sv.title || wo3T('Work'))}</h4>`;
    const tables = WO3_TABLES.map(T => {
      const tr = rows.filter(([l]) => wo3KindOf(l) === T.k); if(!tr.length) return '';
      const head = `<th class="wo3-ki"></th><th>${esc(wo3T(T.name))}${T.k === 'labor' ? ` <span class="wo3-kn">${esc(wo3T('Labor'))}</span>` : ''}</th>${T.cols.map(wo3HeadCell).join('')}<th class="wo3-num">${esc(wo3T('Subtotal'))}</th>${edit ? `<th class="wo3-c-x"><span class="skel-sr">${esc(wo3T('Remove'))}</span></th>` : ''}`;
      const body = tr.map(([l, i]) => {
        const dec = l.customer_decision === 'declined', tot = wo3Money(wo3LineTotal(l));
        const desc = edit ? `<td><input class="wo3-in" data-f="description" value="${esc(l.description || '')}" maxlength="500" placeholder="${esc(wo3T(T.k === 'part' ? 'Click to search or add a part' : T.k === 'labor' ? 'What was done' : T.k === 'tire' ? 'Tire size and type' : 'Description'))}" aria-label="${esc(wo3T(T.name))}"${['part', 'tire', 'material'].includes(T.k) ? '' : ''}></td>`
          : `<td>${esc(l.description || '')}${dec ? ` <span class="wo3-tag">${esc(wo3T('declined'))}</span>` : ''}</td>`;
        return `<tr data-i="${i}" class="${dec ? 'is-declined' : ''}"><td class="wo3-ki">${T.ic}</td>${desc}${T.cols.map(c => wo3Cell(c, l, i, T, edit)).join('')}<td class="wo3-num wo3-tot" data-l="${esc(wo3T('Subtotal'))}">${tot}</td>${edit ? `<td class="wo3-c-x"><button type="button" class="wo3-del" data-del="${i}" aria-label="${esc(wo3T('Remove this line'))}" title="${esc(wo3T('Remove this line'))}">×</button></td>` : ''}</tr>`;
      }).join('');
      return `<div class="wo3-kt k-${T.k}"><table class="wo3-t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    }).join('');
    const sub = live.reduce((t, [l]) => t + wo3LineTotal(l), 0), tax = live.filter(([l]) => l.taxable).reduce((t, [l]) => t + wo3LineTotal(l), 0) * taxRate / 100;
    const fees = live.filter(([l]) => wo3KindOf(l) === 'fee').reduce((t, [l]) => t + wo3LineTotal(l), 0);
    const adds = edit ? `<div class="wo3-chiprow">${chips.map(([k, l]) => `<button type="button" class="wo3-add k-${k}" data-wo3add="${k}" data-svc="${sv.k}">${esc(wo3T(l))}</button>`).join('')}</div>` : '';
    const sumline = rows.length ? `<div class="wo3-sumline">${fees ? `<span>▤ ${esc(wo3T('Fees'))} <span class="wo3-mono">${wo3Money(fees)}</span></span>` : ''}<span>▦ ${esc(relayFmt('Tax {r}%', { r: taxRate }))}</span><span class="wo3-right">${esc(wo3T('Sub'))}: <b class="wo3-mono" data-sub="${sv.k}">${wo3Money(sub)}</b></span><span>${esc(wo3T('Tax'))}: <span class="wo3-mono" data-tax="${sv.k}">${wo3Money(tax)}</span></span><span>${esc(wo3T('Total'))}: <b class="wo3-mono" data-tot="${sv.k}">${wo3Money(sub + tax)}</b></span></div>` : '';
    const closed = !!wo3W.closed[sv.k];
    const menu = [estOpen && rows.length ? [['approve', 'Authorize'], ['decline', 'Decline'], ['pending', 'Set pending']] : [], rows.length ? [['tpl', 'Save as template']] : [], edit ? [['del', 'Delete service']] : []].flat();
    const more = menu.length ? `<details class="row-more wo3-svc-more"><summary class="wo3-svc-del" aria-label="${esc(wo3T('Service actions'))}">⋯</summary><div class="row-menu">${menu.map(([a, t]) => `<button type="button" class="text-btn${a === 'del' ? ' is-danger' : ''}" data-svcact="${a}" data-svc="${sv.k}">${esc(wo3T(t))}</button>`).join('')}</div></details>` : '';
    return `<section class="wo3-svc${closed ? ' is-closed' : ''}" data-svc="${sv.k}"><div class="wo3-svc-head"><button type="button" class="wo3-chev" data-tog="${sv.k}" aria-expanded="${!closed}" aria-label="${esc(wo3T('Show or hide this service'))}">${closed ? '›' : '⌄'}</button><span class="wo3-n">${n + 1}</span>${title}${pill}<span class="wo3-svc-total wo3-mono">${wo3Money(sub)}</span>${more}</div>
      <div class="wo3-svc-body">${tables || `<p class="wo3-svc-empty">${esc(wo3T('Add the labor, parts and fees for this service.'))}</p>`}${adds}${sumline}</div></section>`;
  }).join('');
  const searchbar = `<div class="wo3-svbar">${edit ? `<div class="wo3-search"><input type="search" id="wo3SvcSearch" placeholder="${esc(wo3T('Search services and templates…'))}" aria-label="${esc(wo3T('Search services and templates'))}" autocomplete="off"><div class="wo3-sres hidden" id="wo3SvcRes" role="listbox"></div></div>
      <button type="button" class="wo3-plus" id="wo3AddSvcTop" aria-label="${esc(wo3T('+ Add service'))}" title="${esc(wo3T('+ Add service'))}">+</button><button type="button" class="wo3-lnk wo3-tpl" id="wo3Tpl">🔖 ${esc(wo3T('Templates'))}</button><button type="button" class="wo3-lnk wo3-nat" id="wo3Nat" title="${esc(wo3T('Natasha suggests the labor and parts from the complaint and the diagnosis'))}">✦ ${esc(wo3T('Draft with Natasha'))}</button>` : `<span class="wo3-h">${esc(wo3T('Services'))}</span>`}
      <button type="button" class="wo3-lnk wo3-right" id="wo3Act">⟲ ${esc(wo3T('Activity'))}</button></div>`;
  const allClosed = svcs.length && svcs.every(sv => wo3W.closed[sv.k]);
  const tools = svcs.length ? `<div class="wo3-rowx wo3-tools"><button type="button" class="wo3-lnk" id="wo3Collapse">${esc(wo3T(allClosed ? 'Expand all' : 'Collapse all'))}</button>${doc ? `<span class="wo3-pill">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(doc.doc_number || '')}</span> · ${esc(wo3T(doc.status))}</span>` : ''}${estOpen && lines.length ? `<button type="button" class="wo3-lnk wo3-right wo3-authall" id="wo3AuthAll">✓ ${esc(wo3T('Authorize all'))}</button>` : ''}</div>` : '';
  const foot = edit ? `<button type="button" class="wo3-add-svc" id="wo3AddSvc">+ ${esc(wo3T('Add service'))}</button>`
    : billing && doc && doc.status === 'void' && wo3W.job.status !== 'cancelled' ? `<p class="wo3-sub wo3-mt">${esc(wo3T('This invoice was voided.'))} <button type="button" class="wo3-lnk" id="wo3NewEst">+ ${esc(wo3T('Start a new estimate'))}</button></p>`
    : billing && doc && !['paid', 'void'].includes(doc.status) && !['cancelled'].includes(wo3W.job.status) ? `<p class="wo3-sub wo3-mt">${esc(wo3T(doc.kind === 'invoice' ? 'This invoice is final, so its lines are locked.' : 'The estimate is with the customer, so its lines are locked.'))} <button type="button" class="wo3-lnk" id="wo3ChangeDoc">✎ ${esc(wo3T(doc.kind === 'invoice' ? 'Change the invoice' : 'Change the estimate'))}</button></p>` : '';
  work.innerHTML = `${searchbar}${tools}
    ${!cards && edit ? `<div class="wo3-chiprow wo3-chip-empty">${chips.filter(([k]) => k !== 'epa').map(([k, l]) => `<button type="button" class="wo3-add k-${k}" data-wo3add="${k}" data-svc="">${esc(wo3T(l))}</button>`).join('')}</div>` : ''}
    ${cards || `<p class="wo3-empty">${esc(wo3T(billing ? 'No work yet. Add a service (a repair, e.g. "Brake job, rear axle") and its labor, parts and fees; they become the estimate and then the invoice.' : 'The office adds the services.'))}</p>`}
    ${foot}
    <div class="wo3-foot"><span>${esc(relayFmt(svcs.length === 1 ? '{n} service' : '{n} services', { n: svcs.length }))}</span><span class="wo3-saved" id="wo3Saved" role="status" aria-live="polite"></span><b class="wo3-right">${esc(wo3T('Total'))}: <span class="wo3-mono" id="wo3WorkTotal"></span></b></div>
    ${wo3OldPartsHtml()}`;
  if(typeof cprWork === 'function') cprWork();   // v2.68: prices for this customer
  wo3WorkTotal();
  work.querySelectorAll('[data-wo3add]').forEach(b => b.onclick = () => wo3AddLine(b.dataset.wo3add, b.dataset.svc));
  work.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { wo3W.lines.splice(Number(b.dataset.del), 1); wo3RenderWork(); wo3SaveSoon(0); });
  work.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { wo3W.closed[b.dataset.tog] = !wo3W.closed[b.dataset.tog]; wo3RenderWork(); });
  work.querySelectorAll('[data-svcact]').forEach(b => b.onclick = () => { const d = b.closest('details'); if(d) d.open = false; wo3SvcAction(b.dataset.svcact, b.dataset.svc); });
  work.querySelectorAll('[data-res]').forEach(b => b.onclick = () => wo3Reserve(Number(b.dataset.res), Number(b.dataset.qty)));
  work.querySelectorAll('select.wo3-ls').forEach(s => s.onchange = () => { s.className = 'wo3-ls is-' + s.value; wo3LineSet(s); });
  const aa = document.getElementById('wo3AuthAll'); if(aa) aa.onclick = () => wo3AuthorizeAll();
  const col = document.getElementById('wo3Collapse'); if(col) col.onclick = () => { const close = !allClosed; wo3W.svcs.forEach(sv => { wo3W.closed[sv.k] = close; }); wo3RenderWork(); };
  work.querySelectorAll('.wo3-svc-title').forEach(inp => {
    inp.addEventListener('change', () => { const sv = wo3W.svcs.find(x => x.k === inp.dataset.svc); if(sv){ sv.title = inp.value.trim(); if(wo3W.lines.some(l => l._s === sv.k)) wo3SaveSoon(300); } });
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
  });
  const as = document.getElementById('wo3AddSvc'); if(as) as.onclick = () => wo3AddService();
  { const ne = document.getElementById('wo3NewEst'); if(ne) ne.onclick = () => newEstimateForJob(wo3W.job); }
  const chg = document.getElementById('wo3ChangeDoc'); if(chg) chg.onclick = () => { if(typeof wdChange === 'function') return wdChange(wo3W.job, doc); if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(doc.id)); };   // v2.64: the text said "press Edit" and there was no such button
  const op = document.getElementById('wo3OldPartsAdd'); if(op) op.onclick = () => wo3OldPartsToEstimate();
  const at = document.getElementById('wo3AddSvcTop'); if(at) at.onclick = () => wo3AddService();
  const act = document.getElementById('wo3Act'); if(act) act.onclick = () => { if(typeof showWoTab === 'function') showWoTab('history'); };
  const tpl = document.getElementById('wo3Tpl'); if(tpl) tpl.onclick = () => wo3TplShow('');
  const nat = document.getElementById('wo3Nat'); if(nat) nat.onclick = () => wo3NatDraft(nat);
  const srch = document.getElementById('wo3SvcSearch');
  if(srch){ srch.addEventListener('input', () => wo3TplShow(srch.value.trim())); srch.addEventListener('keydown', e => { if(e.key === 'Escape'){ srch.value = ''; wo3TplHide(); } }); }
  work.querySelectorAll('tr[data-i] .wo3-in[data-f="description"]').forEach(inp => {   // v2.57: a part line searches your parts as you click or type
    const l = wo3W.lines[Number(inp.closest('tr[data-i]').dataset.i)];
    if(l && ['part', 'tire', 'material'].includes(wo3KindOf(l))){ inp.setAttribute('autocomplete', 'off'); inp.addEventListener('focus', () => wo3PartPop(inp)); inp.addEventListener('input', () => wo3PartPop(inp)); inp.addEventListener('blur', () => setTimeout(wo3PartPopHide, 180)); }
  });
  work.querySelectorAll('tr[data-i] .wo3-in').forEach(inp => {
    inp.addEventListener('input', () => wo3Typed(inp, false));
    inp.addEventListener('change', () => wo3Typed(inp, true));
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
  });
  if(edit && lines.some(l => l.item_type === 'part')) wo3LoadParts();
  if(typeof wo5AfterRender === 'function') wo5AfterRender();   // v2.61: No Duplicates, service notes, Shop supplies %, drag (wo5.js)
  if(typeof wpServices === 'function') wpServices();   // v2.64
  if(typeof wo6AfterRender === 'function') wo6AfterRender();   // v2.62: labor timers, AI hours, rate list (wo6.js)
}

// a labor line's status or technician: while typing it saves with the lines; otherwise straight away (wo_line_set)
async function wo3LineSet(sel){
  const W = wo3W; if(!W) return;
  if(typeof w6StatusChange === 'function' && await w6StatusChange(sel)) return;   // v2.62: In progress / Paused / Complete run the labor timer (wo6.js)
  const l = W.lines[Number(sel.dataset.i)]; if(!l) return;
  const f = sel.dataset.f, v = sel.value || null;
  if(W.edit){ l[f] = v; wo3SaveSoon(200); return; }
  if(!l.id) return;
  sel.disabled = true;
  const { error } = await sb.rpc('wo_line_set', f === 'line_status' ? { p_item: l.id, p_status: v } : { p_item: l.id, p_mechanic: v, p_set_mechanic: true });
  sel.disabled = false;
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the line'); sel.value = (f === 'line_status' ? l.line_status || 'pending' : l.mechanic_id || ''); return; }
  l[f] = v;
  if(typeof recordsToast === 'function') recordsToast(wo3T('Saved'));
}

async function wo3Reserve(itemId, qty){
  const W = wo3W; if(!W) return;
  const on = !!W.res[itemId];
  const { data, error } = await sb.rpc('wo_reserve', { p_job: W.job.id, p_item: itemId, p_qty: on ? 0 : qty || 1 });
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not reserve the part'); return; }
  if(on) delete W.res[itemId]; else W.res[itemId] = Number(data) || qty || 1;
  wo3RenderWork();
  if(typeof recordsToast === 'function') recordsToast(wo3T(on ? 'Released' : 'Reserved'));
}

// the ⋯ menu of a service: Authorize / Decline / Set pending (on an estimate not answered yet), Save as template, Delete
async function wo3SvcAction(a, k){
  const W = wo3W; if(!W) return;
  const sv = W.svcs.find(x => x.k === k); if(!sv) return;
  if(a === 'del'){
    const has = W.lines.some(l => l._s === sv.k);
    if(has && !(await relayConfirm({ message: relayFmt('Delete the service "{n}" and its lines?', { n: sv.title || wo3T('Work') }), confirmText: wo3T('Delete service'), danger: true }))) return;
    W.lines = W.lines.filter(l => l._s !== sv.k); W.svcs = W.svcs.filter(x => x.k !== sv.k);
    wo3RenderWork(); if(has) wo3SaveSoon(0); return;
  }
  if(a === 'tpl' && typeof w5SaveTemplate === 'function') return w5SaveTemplate(k);   // v2.61: BigShop's Save Service as Template window
  if(a === 'tpl'){
    const lines = W.lines.filter(l => l._s === sv.k && (l.description || '').trim()).map(l => ({ item_type: l.item_type, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), taxable: !!l.taxable }));
    const name = (sv.title || '').trim() || wo3T('Saved service');
    const { error } = await sb.rpc('save_standard_job', { p_id: null, p: { name, description: null, target_margin_pct: null, lines } });
    if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not save the template'); return; }
    W.tpls = null;
    if(typeof recordsToast === 'function') recordsToast(relayFmt('Saved as a template: {n}', { n: name }));
    return;
  }
  await wo3Flush();
  if(!W.doc) return;
  const decision = a === 'approve' ? 'approved' : a === 'decline' ? 'declined' : null;
  const { error } = await sb.rpc('wo_service_decision', { p_invoice: W.doc.id, p_service: sv.title || '', p_decision: decision });
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not change the service'); return; }
  W.lines.filter(l => l._s === sv.k && l.card_fee_pct == null).forEach(l => { l.customer_decision = decision; });
  wo3RenderWork(); wo3Money_(W.job, W.doc, W.lines.filter(l => (l.description || '').trim()), W.billing);
}

// Authorize all: the shop records the customer's approval of the estimate (declined services stay declined)
async function wo3AuthorizeAll(){
  const W = wo3W; if(!W || !W.doc) return;
  await wo3Flush();
  const declined = W.lines.filter(l => l.customer_decision === 'declined' && l.id).map(l => l.id);
  if(!(await relayConfirm({ title: wo3T('Authorize all?'), message: wo3T('Record that the customer approved this estimate (declined services stay declined). The approved parts are reserved.'), confirmText: wo3T('Authorize all') }))) return;
  const { error } = await sb.rpc('record_shop_approval', { p_invoice: W.doc.id, p_name: (session && session.name) || 'Shop', p_note: 'Approved in the shop', p_declined_items: declined });
  if(error){ if(typeof relayFail === 'function') relayFail(error, 'Could not authorize'); return; }
  if(typeof recordsToast === 'function') recordsToast(wo3T('Authorized'));
  if(typeof openRepairOrder === 'function') await openRepairOrder(W.job.id);
}

function wo3WorkTotal(){
  if(!wo3W) return;
  const t = document.getElementById('wo3WorkTotal');
  const rate = wo3W.doc ? Number(wo3W.doc.tax_rate || 0) : 0;
  const all = wo3W.lines.filter(wo3Named);
  if(t) t.textContent = wo3Money(all.reduce((s, l) => s + wo3LineTotal(l), 0) + all.filter(l => l.taxable).reduce((s, l) => s + wo3LineTotal(l), 0) * rate / 100);
  wo3W.svcs.forEach(sv => {
    const mine = wo3W.lines.filter(l => l._s === sv.k && wo3Named(l)), sub = mine.reduce((s, l) => s + wo3LineTotal(l), 0), tax = mine.filter(l => l.taxable).reduce((s, l) => s + wo3LineTotal(l), 0) * rate / 100;
    const put = (sel, v) => { const el = document.querySelector(`#wo3Work ${sel}`); if(el) el.textContent = wo3Money(v); };
    put(`.wo3-svc[data-svc="${sv.k}"] .wo3-svc-total`, sub); put(`[data-sub="${sv.k}"]`, sub); put(`[data-tax="${sv.k}"]`, tax); put(`[data-tot="${sv.k}"]`, sub + tax);
  });
}

// the search box and Templates: your standard jobs; picking one adds it as a service with all its lines
async function wo3TplShow(q){
  const box = document.getElementById('wo3SvcRes'); if(!box || !wo3W || !wo3W.edit) return;
  if(!wo3W.tpls){
    try { if(typeof sjLoad === 'function'){ const r = await sjLoad(); wo3W.tpls = (r && r.jobs) || []; } else wo3W.tpls = []; } catch(_){ wo3W.tpls = []; }
  }
  const words = q.toLowerCase();
  const list = wo3W.tpls.filter(j => !words || (j.name + ' ' + (j.description || '') + ' ' + (j.lines || []).map(l => l.description).join(' ')).toLowerCase().includes(words)).slice(0, 12);
  box.innerHTML = (list.map(j => `<button type="button" class="wo3-sres-row" data-tpl="${j.id}" role="option"><span><b>${esc(j.name)}</b><small>${esc((j.lines || []).map(l => l.description).join(', ').slice(0, 110))}</small></span><span class="wo3-mono">${wo3Money(j.numbers && j.numbers.price)}</span></button>`).join('')
    || `<p class="wo3-sub">${esc(wo3T(wo3W.tpls.length ? 'Nothing matches.' : 'No templates yet. Add standard jobs in Settings → Standard jobs.'))}</p>`)
    + (q ? `<button type="button" class="wo3-sres-row wo3-sres-new" id="wo3NewNamed">+ ${esc(relayFmt('Add service "{n}"', { n: q }))}</button>` : '');
  box.classList.remove('hidden');
  box.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => wo3UseTpl(wo3W.tpls.find(j => String(j.id) === b.dataset.tpl)));
  const nn = document.getElementById('wo3NewNamed'); if(nn) nn.onclick = () => { wo3TplHide(); wo3AddService(q); };
  if(!wo3W.tplWired){ wo3W.tplWired = true; document.addEventListener('click', e => { const b = document.getElementById('wo3SvcRes'); if(b && !e.target.closest('.wo3-search') && !e.target.closest('#wo3Tpl')) wo3TplHide(); }); }
}
function wo3TplHide(){ const b = document.getElementById('wo3SvcRes'); if(b) b.classList.add('hidden'); }
function wo3UseTpl(j){
  if(!j || !wo3W) return;
  wo3TplHide();
  const k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: String(j.name || '').slice(0, 120) });
  (j.lines || []).forEach(l => wo3W.lines.push({ item_type: l.item_type || 'other', description: l.description, quantity: Number(l.quantity) || 1, unit_price: Number(l.unit_price) || 0, taxable: !!l.taxable, item_id: l.item_id || null, _pn: '', _s: k }));
  wo3RenderWork(); wo3SaveSoon(0);
  if(typeof recordsToast === 'function') recordsToast(relayFmt('Added: {n}', { n: j.name }));
}

function wo3AddService(name){
  if(!wo3W || !wo3W.edit) return;
  const k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: typeof name === 'string' ? name.slice(0, 120) : '' });
  wo3RenderWork();
  const t = document.querySelector(`#wo3Work .wo3-svc-title[data-svc="${k}"]`); if(t){ if(t.value) document.querySelector(`#wo3Work [data-wo3add="labor"][data-svc="${k}"]`).focus(); else t.focus(); }
}

function wo3AddLine(kind, k){
  if(!wo3W || !wo3W.edit) return;
  if(!k || !wo3W.svcs.some(x => x.k === k)){ k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: !wo3W.svcs.length ? String(wo3W.job.title || (wo3W.job.complaint || '').split('\n')[0] || '').slice(0, 120) : '' }); }
  wo3W.closed[k] = false;
  const a = WO3_ADD[kind] || WO3_ADD.labor;
  const price = kind === 'labor' ? wo3W.rate : kind === 'epa' ? Number(wo3W.org.epa_fee || 0) : 0;
  wo3W.lines.push({ item_type: a.item_type, line_kind: a.line_kind || null, description: a.description ? wo3T(a.description) : '', quantity: 1, unit_price: price, taxable: !!a.taxable,
    item_id: null, _pn: '', _s: k, line_status: kind === 'labor' ? 'pending' : null });
  const at = wo3W.lines.length - 1;
  if(kind === 'tire' && Number(wo3W.org.waste_tire_fee) > 0)   // BigShop adds the waste tire fee with each tire
    wo3W.lines.push({ item_type: 'fee', description: wo3T('Waste tire fee'), quantity: 1, unit_price: Number(wo3W.org.waste_tire_fee), taxable: false, item_id: null, _pn: '', _s: k });
  wo3RenderWork();
  const row = document.querySelector(`#wo3Work tr[data-i="${at}"]`);
  const f = row && row.querySelector(['mileage', 'epa'].includes(kind) ? 'input[data-f="quantity"]' : 'input[data-f="description"]');
  if(f){ f.focus(); if(f.select) f.select(); }
  if(['part', 'tire', 'material'].includes(kind)) wo3LoadParts();
  if(kind === 'epa') wo3SaveSoon(300);
}

// your parts, to pick from while typing (name and part number); picking one fills the price, cost and part number
async function wo3LoadParts(){
  if(!wo3W) return;
  if(!wo3W.parts){
    const { data } = await sb.from('inventory_items').select('id, name, part_number, unit_price, cost, core_charge, item_kind').eq('org_id', wo3W.job.org_id).eq('active', true).order('name').limit(1500);
    if(!wo3W) return;
    wo3W.parts = (data || []).filter(p => p.item_kind !== 'service');
  }
  const dl = document.getElementById('wo3PartList'); if(!dl || dl.childElementCount) return;
  dl.innerHTML = wo3W.parts.map(p => `<option value="${esc(wo3PartLabel(p))}"></option>`).join('');
}
const wo3PartLabel = p => p.name + (p.part_number ? ' (' + p.part_number + ')' : '');

function wo3Typed(inp, done){
  if(!wo3W) return;
  const tr = inp.closest('tr[data-i]'), l = wo3W.lines[Number(tr.dataset.i)]; if(!l) return;
  const f = inp.dataset.f; let added = false;
  if(f === 'description'){
    l.description = inp.value;
    const p = l.item_type === 'part' && wo3W.parts ? wo3W.parts.find(x => wo3PartLabel(x) === inp.value.trim()) : null;
    if(p && l.item_id !== p.id){
      l.item_id = p.id; l._pn = p.part_number || ''; l._cost = p.cost != null ? Number(p.cost) : null;
      if(!(Number(l.unit_price) > 0)){ l.unit_price = Number(p.unit_price || 0); const pr = tr.querySelector('input[data-f="unit_price"]'); if(pr) pr.value = l.unit_price.toFixed(2); }
      const pnc = tr.querySelector('.wo3-pn'); if(pnc) pnc.textContent = l._pn || '—';
      const cc = tr.querySelector('.wo3-cost'); if(cc) cc.textContent = l._cost != null ? wo3Money(l._cost) : '—';
      if(Number(p.core_charge) > 0){ wo3W.lines.push({ item_type: 'fee', description: wo3T('Core charge') + ' — ' + p.name, quantity: l.quantity, unit_price: Number(p.core_charge), taxable: false, item_id: null, _pn: '', _s: l._s }); added = true; }
      else added = !!wo3W.resOk;   // shows the Reserve button for the part
    }
  } else if(f === 'expected_hours'){
    const v = inp.value === '' ? null : Number(inp.value); l.expected_hours = v != null && isFinite(v) && v >= 0 ? Math.min(999, v) : null;
  } else {
    const v = Number(inp.value); l[f] = isFinite(v) && v >= 0 ? v : 0;
  }
  const tot = tr.querySelector('.wo3-tot'); if(tot) tot.textContent = wo3Money(Number(l.quantity) * Number(l.unit_price));
  wo3WorkTotal();
  if(added) wo3RenderWork();
  if(done || added) wo3SaveSoon(400);
}

function wo3SaveSoon(ms){
  if(!wo3W) return;
  clearTimeout(wo3W.timer);
  const s = document.getElementById('wo3Saved'); if(s) s.textContent = wo3T('Saving…');
  wo3W.timer = setTimeout(wo3SaveLines, ms);
}

async function wo3SaveLines(){
  const W = wo3W; if(!W || !W.edit) return;
  W.timer = null;
  const bad = W.lines.find(l => (l.description || '').trim() && !(Number(l.quantity) > 0));
  const say = t => { const s = document.getElementById('wo3Saved'); if(s) s.textContent = t; };
  if(bad){ say(wo3T('Each line needs a quantity above 0.')); return; }
  const n0 = W.lines.length, sup0 = W.lines.filter(l => /^Shop supplies \(/.test(l.description || '')).map(l => l.unit_price + '/' + l._s).join();
  if(typeof wo5BeforeSave === 'function') await wo5BeforeSave(W);   // v2.61: each service's Shop supplies % line
  const supChanged = W.lines.length !== n0 || W.lines.filter(l => /^Shop supplies \(/.test(l.description || '')).map(l => l.unit_price + '/' + l._s).join() !== sup0;
  let docId = W.doc && W.doc.id;
  if(!docId){
    if(!W.lines.some(l => (l.description || '').trim())){ say(''); return; }
    const { data: id, error } = await sb.rpc('wo_document', { p_job: W.job.id, p_create: true });
    if(error || !id){ say(''); if(typeof relayFail === 'function') relayFail(error || { message: 'Could not start the estimate.' }, 'Could not save the line'); return; }
    docId = Number(id);
  }
  const title = k => { const sv = W.svcs.find(x => x.k === k); return sv && sv.title.trim() ? sv.title.trim().slice(0, 120) : null; };
  const ordered = W.svcs.flatMap(sv => W.lines.filter(l => l._s === sv.k)).concat(W.lines.filter(l => !W.svcs.some(sv => sv.k === l._s)));
  const items = ordered.filter(l => (l.description || '').trim()).map(l => ({ description: l.description.trim(), quantity: Number(l.quantity), unit_price: Number(l.unit_price), item_type: l.item_type,
    ...(l.card_fee_pct == null && title(l._s) ? { service_title: title(l._s) } : {}),
    ...(l.line_kind ? { line_kind: l.line_kind } : {}), ...(l.item_type === 'labor' && l.line_status ? { line_status: l.line_status } : {}),
    ...(l.item_type === 'labor' && l.mechanic_id ? { mechanic_id: l.mechanic_id } : {}), ...(l.item_type === 'labor' && l.expected_hours != null ? { expected_hours: l.expected_hours } : {}),
    ...(l.item_type === 'labor' ? { timer_started_at: l.timer_started_at || null, timer_seconds: Number(l.timer_seconds || 0), pause_reason: l.pause_reason || null } : {}),   // v2.62 (0117)
    taxable: !!l.taxable, recommended_repair_id: l.recommended_repair_id || null, ...(l.card_fee_pct != null ? { card_fee_pct: l.card_fee_pct, ...(l.fee_id ? { fee_id: l.fee_id } : {}) } : {}),
    ...(l.item_id ? { item_id: l.item_id } : {}) }));
  const { error } = await sb.rpc('replace_invoice_items', { p_invoice: docId, p_items: items });
  if(wo3W !== W) return;
  if(error){ say(''); if(typeof relayFail === 'function') relayFail(error, 'Could not save the line'); return; }
  {   // v2.62: the saved lines get new ids; the page's lines take them (same order, same text), so a timer can start right away
    const kept = ordered.filter(l => (l.description || '').trim());
    const { data: rows } = await sb.from('invoice_items').select('id, description').eq('invoice_id', docId).order('sort_order').order('id');
    if(wo3W !== W) return;
    if(Array.isArray(rows) && rows.length === kept.length && rows.every((r, n) => (r.description || '').trim() === kept[n].description.trim().slice(0, 500))) kept.forEach((l, n) => { l.id = rows[n].id; });
  }
  const { data: doc } = await sb.from('invoices').select(WO3_DOC_COLS).eq('id', docId).maybeSingle();
  if(wo3W !== W) return;
  const first = !W.doc; W.doc = doc || W.doc;
  if(first || supChanged) wo3RenderWork();
  say(wo3T('Saved'));
  wo3Money_(W.job, W.doc, W.lines.filter(l => (l.description || '').trim()), W.billing);
}

// ---------------- the right side: Balance due, Financials ----------------
function wo3Money_(job, doc, lines, billing){
  wo3Bar(job); wo3Steps(job); wo3Progress(job); wo3StatusCard(job);
  const box = document.getElementById('wo3Money'); if(!box || !billing) return;
  const live = lines.filter(l => l.customer_decision !== 'declined');
  const sumOf = types => live.filter(l => types.includes(l.item_type) && l.card_fee_pct == null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const fees = live.filter(l => l.card_fee_pct != null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const isInv = doc && doc.kind === 'invoice';
  const paid = isInv ? Number(doc.amount_paid || 0) + Number(doc.credited_amount || 0) + Number(doc.written_off_amount || 0) : 0;
  const total = doc ? Number(doc.total || 0) : 0, due = isInv ? Math.max(0, total - paid) : total;
  const paidUp = isInv && due <= 0.005 && total > 0;
  const row = (k, v, cls) => v ? `<div class="wo3-row${cls ? ' ' + cls : ''}"><span>${esc(wo3T(k))}</span><span class="wo3-mono">${v}</span></div>` : '';
  let main = null;
  if(job.status === 'cancelled') main = null;
  else if(paidUp) main = ['paid', 'Paid in full'];
  else if(isInv) main = ['pay', 'New payment'];
  else if(doc) main = ['invpay', 'Invoice + Pay'];
  const open = wo3W ? wo3W.moneyOpen !== false : true;
  box.className = 'wo3-card wo3-money' + (paidUp ? ' is-paid' : '');
  box.innerHTML = `<div class="wo3-rowx"><span class="wo3-lbl">${esc(wo3T(paidUp ? 'Paid in full' : isInv || !doc ? 'Balance due' : 'Estimate total'))}</span>${doc ? `<button type="button" class="wo3-lnk wo3-right" id="wo3MoneyTog" aria-expanded="${open}" aria-label="${esc(wo3T('Show or hide the breakdown'))}">${open ? '⌃' : '⌄'}</button>` : ''}</div>
    <div class="wo3-big wo3-mono">${wo3Money(isInv ? due : total)}</div>
    ${main ? `<button type="button" class="wo3-main-btn${main[0] === 'paid' ? ' is-paid' : ''}" id="wo3Main" data-act="${main[0]}"${main[0] === 'paid' ? ' disabled' : ''}>${main[0] === 'paid' ? '✓' : '▭'} ${esc(wo3T(main[1]))}</button>` : ''}
    ${doc ? `<div class="wo3-break${open ? '' : ' hidden'}">
      ${row('Labor', sumOf(['labor']) ? wo3Money(sumOf(['labor'])) : '')}
      ${row('Parts', sumOf(['part']) ? wo3Money(sumOf(['part'])) : '')}
      ${row('Fees & mileage', sumOf(['fee', 'mileage']) ? wo3Money(sumOf(['fee', 'mileage'])) : '')}
      ${row('Other', sumOf(['other']) ? wo3Money(sumOf(['other'])) : '')}
      ${row(cprDiscLabel(doc), Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : '', 'is-good')}
      ${row('Subtotal', wo3Money(Number(doc.subtotal || 0) || (sumOf(['labor', 'part', 'fee', 'mileage', 'other']) - Number(doc.discount_amount || 0))), 'is-sub')}
      ${row(relayFmt('Tax {r}%', { r: Number(doc.tax_rate || 0) }), Number(doc.tax_amount) > 0 ? wo3Money(doc.tax_amount) : '')}
      ${row('Card fee', fees ? wo3Money(fees) : '')}
      ${row('Grand total', wo3Money(total), 'is-total')}
      ${isInv && paid > 0.005 ? row('Paid', '−' + wo3Money(paid), 'is-good') : ''}
      ${isInv && paid > 0.005 ? row('Balance due', wo3Money(due), 'is-total') : ''}</div>` : `<p class="wo3-sub">${esc(wo3T('Add labor, parts and fees to see the money here.'))}</p>`}
    ${isInv ? '<div id="wo3Pays"></div>' : ''}`;
  if(isInv) wo3LoadPays(doc);
  const tg = document.getElementById('wo3MoneyTog'); if(tg) tg.onclick = () => { if(wo3W) wo3W.moneyOpen = !open; wo3Money_(job, doc, lines, billing); };
  const b = document.getElementById('wo3Main');
  if(b) b.onclick = async () => { if(b.dataset.act === 'pay') return wo3TakePayment(); if(b.dataset.act === 'invpay') return wo3InvoicePay(job); };
  const fin = document.getElementById('wo3Fin');
  if(fin) fin.innerHTML = `<div class="wo3-lbl wo3-lbl-fi">${esc(wo3T('Financials'))}</div>
    <div class="wo3-row"><span>${esc(wo3T('Card surcharge'))}</span><span>${esc(wo3T(fees ? 'On' : 'Off'))}</span></div>
    <div class="wo3-row"><span>${esc(wo3T('Discount'))}</span><span class="wo3-mono">${doc && Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : esc(wo3T('Off'))}</span></div>
    <div class="wo3-row"><span>${esc(wo3T('Tax'))}</span><span>${doc ? esc(Number(doc.tax_rate || 0) + '%') : '—'}</span></div>`;
  if(typeof wo6Money === 'function') wo6Money(job, doc, lines, billing);   // v2.62: BigShop's breakdown with ✎, Tax On/Off, dates, QuickBooks box, tiles (wo6.js)
}

// the payments of the invoice, inside the Balance due card (BigShop's "Transaction history"): print a receipt, or open the
// invoice to edit, void or refund (the editor does that, with its checks)
async function wo3LoadPays(doc){
  const box = document.getElementById('wo3Pays'); if(!box || !doc) return;
  const { data } = await sb.from('payments').select('id, amount, method, reference, paid_on, note, kind, created_at').eq('invoice_id', doc.id).order('paid_on').order('id');
  const list = (data || []).filter(p => !p.kind || p.kind === 'payment');
  if(wo3W) wo3W.pays = list;
  if(!document.getElementById('wo3Pays') || !list.length) return;
  const fmt = d => { try { return new Date(d).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined); } catch(_){ return ''; } };
  box.innerHTML = `<div class="wo3-lbl wo3-mt">${esc(wo3T('Transaction history'))}</div>` + list.map(p => `<div class="wo3-pay"><div class="wo3-rowx"><b class="wo3-mono">${wo3Money(p.amount)}</b><span class="wo3-chip wo3-right">${esc(p.method || '')}</span></div>
    <div class="wo3-meta">${esc(fmt(p.paid_on || p.created_at))}${p.reference ? ' · ' + esc(wo3T('Ref')) + ': ' + esc(p.reference) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div>
    <div class="wo3-rowx wo3-pay-acts"><button type="button" class="wo3-lnk" data-rcpt="${p.id}">${relayIc('print')} ${esc(wo3T('Receipt'))}</button><button type="button" class="wo3-lnk" data-payopen="1">✎ ${esc(wo3T('Edit, void or refund'))}</button></div></div>`).join('');
  box.querySelectorAll('[data-rcpt]').forEach(b => b.onclick = () => wo3Receipt(list.find(p => String(p.id) === b.dataset.rcpt)));
  box.querySelectorAll('[data-payopen]').forEach(b => b.onclick = () => wo3PayWindow(wo3W ? wo3W.job : { id: doc.job_id }, Number(doc.id)));
  if(typeof w6AfterPays === 'function') w6AfterPays(list);   // v2.62: change a payment's date; BigShop's receipt window (wo6.js)
}
