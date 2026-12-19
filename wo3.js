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
  const cols = document.createElement('div'); cols.className = 'wo3-cols';
  const left = document.createElement('div'); left.className = 'wo3-main';
  const right = document.createElement('aside'); right.className = 'wo3-side'; right.setAttribute('aria-label', wo3T('Money, assignment and timeline'));
  const created = (() => { try { return new Date(job.created_at).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined); } catch(_){ return ''; } })();
  const story = [job.complaint, (job.cause || job.diagnosis) ? wo3T('Cause') + ': ' + (job.cause || job.diagnosis) : '', job.correction ? wo3T('Correction') + ': ' + job.correction : ''].filter(Boolean);
  left.innerHTML = `
    <section class="wo3-card wo3-job">
      <div class="wo3-rowx"><span class="wo3-lbl">${esc(wo3T('Work order name'))}</span><button type="button" class="wo3-lnk wo3-right" data-wo3go="overview">${esc(wo3T('Edit'))}</button></div>
      <div class="wo3-box1">${esc((job.complaint || '').split('\n')[0] || wo3T('No complaint recorded'))}</div>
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
  wrap.appendChild(head); wrap.appendChild(top); wrap.appendChild(cols);
  layout.replaceWith(wrap);
  wrap.querySelectorAll('[data-wo3go]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab(b.dataset.wo3go); });
  const cl = document.getElementById('wo3CustLink'), ul = document.getElementById('wo3UnitLink');
  const viewCust = () => { if(c && typeof openCustomerProfile === 'function') openCustomerProfile(c.id); };
  const viewUnit = () => { if(u && typeof openUnitHistory === 'function') openUnitHistory(u.id); };
  if(cl) cl.onclick = viewCust; if(ul) ul.onclick = viewUnit;
  wrap.querySelectorAll('[data-view]').forEach(b => b.onclick = () => (b.dataset.view === 'cust' ? viewCust() : viewUnit()));
  wrap.querySelectorAll('[data-change]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab('overview'); const e = document.getElementById('woEditBtn'); if(e) e.click(); });
  wo3Steps(job); wo3Progress(job);
  wo3Assign(job, ctx); wo3Timeline(job, ctx.hist || []); wo3StatusCard(job); wo3Bar(job);
  wo3LoadWork(job, ctx);
  wo3LoadInspection(job, ctx);
  wo3LoadPhotos(job);
  return true;
}
let wo3Ctx = null;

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
  tb.innerHTML = `${billing && job.status !== 'cancelled' ? `<button type="button" class="wo3-send" id="wo3Send" title="${esc(wo3T(isInv ? 'Send invoice' : 'Send estimate'))}">➤ ${esc(wo3T('Send'))}</button>` : ''}
    <button type="button" class="ghost-btn" id="wo3Print">⎙ ${esc(wo3T('Print'))}</button>
    <details class="row-more wo3-more"><summary class="ghost-btn" aria-label="${esc(wo3T('More work order actions'))}">${esc(wo3T('More'))} ⋯</summary><div class="row-menu" id="wo3MoreMenu"></div></details>
    <button type="button" class="wo3-icon" id="wo3Hist" title="${esc(wo3T('History'))}" aria-label="${esc(wo3T('History'))}">⟲</button>`;
  const old = () => [...document.querySelectorAll('#roBody .wo3-old-acts button')];
  const pr = document.getElementById('wo3Print'); if(pr) pr.onclick = () => { const o = document.getElementById('woActPrint'); if(o) o.click(); };
  const sd = document.getElementById('wo3Send'); if(sd) sd.onclick = () => wo3Send();
  const hi = document.getElementById('wo3Hist'); if(hi) hi.onclick = () => { if(typeof showWoTab === 'function') showWoTab('history'); };
  const more = tb.querySelector('.wo3-more');
  more.addEventListener('toggle', () => {
    if(!more.open) return;
    const menu = document.getElementById('wo3MoreMenu'), seen = new Set();
    menu.innerHTML = '';
    old().filter(b => b.id !== 'woActPrint' && !b.closest('summary') && !b.classList.contains('hidden') && b.textContent.trim()).forEach(b => {
      const key = b.id || b.textContent.trim(); if(seen.has(key)) return; seen.add(key);
      const x = document.createElement('button'); x.type = 'button'; x.className = 'text-btn'; x.textContent = b.textContent.trim();
      x.onclick = () => { more.open = false; b.click(); };
      menu.appendChild(x);
    });
  });
}

async function wo3Flush(){ if(wo3W && wo3W.timer){ clearTimeout(wo3W.timer); wo3W.timer = null; await wo3SaveLines(); } }
async function wo3Send(){
  await wo3Flush();
  const W = wo3W;
  if(!W || !W.doc){ if(typeof relayNotice === 'function') relayNotice(wo3T('Add the work first: the estimate is made from the lines.')); return; }
  if(typeof openEstimateEditor !== 'function') return;
  await openEstimateEditor(Number(W.doc.id));
  const btn = document.getElementById(W.doc.kind === 'invoice' ? 'estEmailInv' : 'estSend');
  if(btn && !btn.disabled && !btn.closest('.hidden')) btn.click();
}
async function wo3TakePayment(){
  await wo3Flush();
  const W = wo3W; if(!W || !W.doc || typeof openEstimateEditor !== 'function') return;
  await openEstimateEditor(Number(W.doc.id));
  const draft = document.getElementById('estPayDraft');
  if(W.doc.status === 'draft' && draft) draft.click();
  else if(typeof focusPaymentForm === 'function') focusPaymentForm(true);
}
// Invoice + Pay (BigShop's one money button): no invoice yet → make it from the work, then take the payment
async function wo3InvoicePay(job){
  await wo3Flush();
  const W = wo3W; if(!W) return;
  if(W.doc && W.doc.kind === 'invoice') return wo3TakePayment();
  if(typeof generateInvoiceFromWork === 'function'){
    await generateInvoiceFromWork(job);
    if(typeof estCurrent !== 'undefined' && estCurrent && estCurrent.doc && estCurrent.doc.kind === 'invoice'){
      const draft = document.getElementById('estPayDraft');
      if(estCurrent.doc.status === 'draft' && draft) draft.click(); else if(typeof focusPaymentForm === 'function') focusPaymentForm(true);
    }
  }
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
  box.innerHTML = `<div class="wo3-lbl">${esc(wo3T('Workflow status'))}</div>
    ${locked ? `<div class="wo3-box1">${esc(wo3T(statusLabel(job.status)))}</div>` : `<select id="wo3Workflow" class="wo3-selx" aria-label="${esc(wo3T('Workflow status'))}">${opts.map(s => `<option value="${s}"${s === job.status ? ' selected' : ''}>${esc(wo3T(statusLabel(s)))}</option>`).join('')}</select>`}
    ${billing ? `<div class="wo3-lbl wo3-mt">${esc(wo3T('Order status'))}</div>
    ${doc ? `<button type="button" class="wo3-box1 wo3-doc" id="wo3OpenDoc">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} #<span class="wo3-mono">${esc(doc.doc_number || doc.id)}</span> · ${esc(wo3T(doc.status))}</button>` : `<div class="wo3-box1 wo3-ph">${esc(wo3T('No estimate yet'))}</div>`}
    ${doc && doc.kind === 'estimate' && !locked ? `<button type="button" class="wo3-box1 wo3-conv" id="wo3Convert">${esc(wo3T('Convert to invoice'))} ›</button>` : ''}` : ''}`;
  const sel = document.getElementById('wo3Workflow'); if(sel) sel.onchange = () => { if(typeof roSetStatus === 'function') roSetStatus(job, sel.value); };
  const od = document.getElementById('wo3OpenDoc'); if(od) od.onclick = async () => { await wo3Flush(); if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(doc.id)); };
  const cv = document.getElementById('wo3Convert'); if(cv) cv.onclick = async () => { await wo3Flush(); if(typeof generateInvoiceFromWork === 'function') generateInvoiceFromWork(job); };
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
let wo3W = null;   // { job, billing, doc, lines, svcs, edit, rate, parts, timer, closed }
const WO3_KIND_LABEL = { labor: 'Labor', part: 'Part', fee: 'Fee', mileage: 'Mileage', other: 'Other' };
// one small table per kind inside each service (BigShop): which line types, the name column and the columns
const WO3_TABLES = [
  { k: 'labor', types: ['labor'], name: 'Labor name', ic: '🔧', cols: [['quantity', 'Hours'], ['unit_price', 'Rate']] },
  { k: 'part', types: ['part'], name: 'Part name', ic: '⬡', pn: true, cost: true, cols: [['quantity', 'Qty'], ['unit_price', 'Price']] },
  { k: 'fee', types: ['fee', 'mileage'], name: 'Fee / mileage', ic: '▤', cols: [['quantity', 'Qty'], ['unit_price', 'Price']] },
  { k: 'other', types: ['other'], name: 'Other', ic: '•', cols: [['quantity', 'Qty'], ['unit_price', 'Price']] }];
async function wo3LoadWork(job, ctx){
  const work = document.getElementById('wo3Work'); if(!work) return;
  const billing = ctx.billing;
  const { data: docId } = billing ? await sb.rpc('wo_document', { p_job: job.id, p_create: false }) : { data: null };
  let doc = null, lines = [], rate = 0;
  if(docId){
    const [d, it] = await Promise.all([
      sb.from('invoices').select('id, kind, status, doc_number, subtotal, tax_amount, tax_rate, discount_amount, total, amount_paid, credited_amount, written_off_amount').eq('id', docId).maybeSingle(),
      sb.from('invoice_items').select('*').eq('invoice_id', docId).order('sort_order').order('id')]);   // '*': service_title (0112)
    doc = d.data; lines = it.data || [];
  }
  const ids = [...new Set(lines.map(l => l.item_id).filter(Boolean))], pn = {};
  if(ids.length){ const { data: inv } = await sb.from('inventory_items').select('id, part_number, cost').in('id', ids); (inv || []).forEach(p => pn[p.id] = p); }
  lines.forEach(l => { const p = l.item_id ? pn[l.item_id] : null; l._pn = p ? p.part_number || '' : ''; l._cost = p && p.cost != null ? Number(p.cost) : null; });
  const svcs = [], byT = {};
  lines.forEach(l => { if(l.card_fee_pct != null){ l._s = null; return; } const t = (l.service_title || '').trim(); if(!(t in byT)){ byT[t] = 's' + svcs.length; svcs.push({ k: byT[t], title: t }); } l._s = byT[t]; });
  const docOpen = !doc || (doc.kind === 'estimate' ? ['draft', 'changes_requested'].includes(doc.status) : doc.status === 'draft');
  const edit = !!billing && docOpen && !['invoiced', 'paid', 'cancelled'].includes(job.status) && !lines.some(l => l.invoice_unit_id);
  if(edit){
    const { data: org } = await sb.from('organizations').select('labor_rate').eq('id', job.org_id).maybeSingle();
    const lr = typeof locRate === 'function' ? locRate(job.location_id, 'labor_rate') : null;
    rate = Number(lr != null ? lr : (org && org.labor_rate) || 0);
  }
  if(!document.getElementById('wo3Work')) return;
  wo3W = { job, billing, doc, lines, svcs, edit, rate, parts: wo3W && wo3W.job.org_id === job.org_id ? wo3W.parts : null, timer: null, n: svcs.length, closed: {} };
  wo3RenderWork();
  wo3Money_(job, doc, lines, billing);
}

const wo3LineTotal = l => Number(l.quantity) * Number(l.unit_price);
const wo3Named = l => l.customer_decision !== 'declined' && l.card_fee_pct == null && (l.description || '').trim();
function wo3RenderWork(){
  const work = document.getElementById('wo3Work'); if(!work || !wo3W) return;
  const { doc, lines, svcs, edit, billing } = wo3W;
  const taxRate = doc ? Number(doc.tax_rate || 0) : 0;
  const estSent = doc && doc.kind === 'estimate' && ['sent', 'viewed'].includes(doc.status);
  const cards = svcs.map((sv, n) => {
    const rows = lines.map((l, i) => [l, i]).filter(([l]) => l._s === sv.k);
    const live = rows.filter(([l]) => wo3Named(l));
    const decs = [...new Set(rows.map(([l]) => l.customer_decision || ''))];
    const pill = rows.length && decs.length === 1 && decs[0] === 'approved' ? `<span class="wo3-auth is-ok">✓ ${esc(wo3T('Approved'))}</span>`
      : rows.length && decs.length === 1 && decs[0] === 'declined' ? `<span class="wo3-auth is-no">✕ ${esc(wo3T('Declined'))}</span>`
      : estSent ? `<span class="wo3-auth">⧗ ${esc(wo3T('Waiting for approval'))}</span>` : doc && doc.kind === 'invoice' ? '' : `<span class="wo3-auth">⊘ ${esc(wo3T('Not approved yet'))}</span>`;
    const title = edit ? `<input class="wo3-svc-title" data-svc="${sv.k}" value="${esc(sv.title)}" maxlength="120" placeholder="${esc(wo3T('Name this service, e.g. Brake job, rear axle'))}" aria-label="${esc(wo3T('Service name'))}">`
      : `<h4>${esc(sv.title || wo3T('Work'))}</h4>`;
    const tables = WO3_TABLES.map(T => {
      const tr = rows.filter(([l]) => T.types.includes(l.item_type)); if(!tr.length) return '';
      const head = `<th class="wo3-ki"></th><th>${esc(wo3T(T.name))}${T.k === 'labor' ? ` <span class="wo3-kn">${esc(wo3T('Labor'))}</span>` : ''}</th>${T.pn ? `<th class="wo3-pn">${esc(wo3T('Part #'))}</th>` : ''}
        <th class="wo3-num">${esc(wo3T(T.cols[0][1]))}</th>${T.cost ? `<th class="wo3-num wo3-cost">${esc(wo3T('Cost'))}</th>` : ''}<th class="wo3-num">${esc(wo3T(T.cols[1][1]))}</th><th class="wo3-num">${esc(wo3T('Subtotal'))}</th>${edit ? `<th class="wo3-c-x"><span class="skel-sr">${esc(wo3T('Remove'))}</span></th>` : ''}`;
      const body = tr.map(([l, i]) => {
        const dec = l.customer_decision === 'declined', tot = wo3Money(wo3LineTotal(l));
        const qL = wo3T(T.cols[0][1]), pL = wo3T(T.cols[1][1]);
        const cost = T.cost ? `<td class="wo3-num wo3-cost" data-l="${esc(wo3T('Cost'))}">${l._cost != null ? wo3Money(l._cost) : '—'}</td>` : '';
        const pnc = T.pn ? `<td class="wo3-mono wo3-pn">${esc(l._pn || '—')}</td>` : '';
        if(!edit) return `<tr class="${dec ? 'is-declined' : ''}"><td class="wo3-ki">${T.ic}</td><td>${esc(l.description || '')}${dec ? ` <span class="wo3-tag">${esc(wo3T('declined'))}</span>` : ''}</td>${pnc}
          <td class="wo3-num" data-l="${esc(qL)}">${esc(String(Number(l.quantity)))}</td>${cost}<td class="wo3-num" data-l="${esc(pL)}">${wo3Money(l.unit_price)}</td><td class="wo3-num" data-l="${esc(wo3T('Subtotal'))}">${tot}</td></tr>`;
        return `<tr data-i="${i}"><td class="wo3-ki">${T.ic}</td><td><input class="wo3-in" data-f="description" value="${esc(l.description || '')}" maxlength="500" placeholder="${esc(wo3T(T.k === 'part' ? 'Click to search or add a part' : T.k === 'labor' ? 'What was done' : 'Description'))}" aria-label="${esc(wo3T(T.name))}"${T.k === 'part' ? ' list="wo3PartList"' : ''}></td>${pnc}
          <td class="wo3-num" data-l="${esc(qL)}"><input class="wo3-in wo3-in-n" data-f="quantity" type="number" inputmode="decimal" min="0" step="any" value="${esc(String(Number(l.quantity)))}" aria-label="${esc(qL)}"></td>${cost}
          <td class="wo3-num" data-l="${esc(pL)}"><input class="wo3-in wo3-in-n" data-f="unit_price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(Number(l.unit_price).toFixed(2))}" aria-label="${esc(pL)}"></td>
          <td class="wo3-num wo3-tot" data-l="${esc(wo3T('Subtotal'))}">${tot}</td><td class="wo3-c-x"><button type="button" class="wo3-del" data-del="${i}" aria-label="${esc(wo3T('Remove this line'))}" title="${esc(wo3T('Remove this line'))}">×</button></td></tr>`;
      }).join('');
      return `<div class="wo3-kt k-${T.k}"><table class="wo3-t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    }).join('');
    const sub = live.reduce((t, [l]) => t + wo3LineTotal(l), 0), tax = live.filter(([l]) => l.taxable).reduce((t, [l]) => t + wo3LineTotal(l), 0) * taxRate / 100;
    const adds = edit ? `<div class="wo3-chiprow">${[['labor', '+ Labor'], ['part', '+ Part'], ['fee', '+ Fee'], ['mileage', '+ Mileage'], ['other', '+ Other']]
      .map(([k, l]) => `<button type="button" class="wo3-add k-${k}" data-wo3add="${k}" data-svc="${sv.k}">${esc(wo3T(l))}</button>`).join('')}</div>` : '';
    const sumline = rows.length ? `<div class="wo3-sumline"><span>▦ ${esc(relayFmt('Tax {r}%', { r: taxRate }))}</span><span class="wo3-right">${esc(wo3T('Sub'))}: <b class="wo3-mono" data-sub="${sv.k}">${wo3Money(sub)}</b></span><span>${esc(wo3T('Tax'))}: <span class="wo3-mono" data-tax="${sv.k}">${wo3Money(tax)}</span></span><span>${esc(wo3T('Total'))}: <b class="wo3-mono" data-tot="${sv.k}">${wo3Money(sub + tax)}</b></span></div>` : '';
    const closed = !!wo3W.closed[sv.k];
    return `<section class="wo3-svc${closed ? ' is-closed' : ''}" data-svc="${sv.k}"><div class="wo3-svc-head"><button type="button" class="wo3-chev" data-tog="${sv.k}" aria-expanded="${!closed}" aria-label="${esc(wo3T('Show or hide this service'))}">${closed ? '›' : '⌄'}</button><span class="wo3-n">${n + 1}</span>${title}${pill}<span class="wo3-svc-total wo3-mono">${wo3Money(sub)}</span>${edit ? `<button type="button" class="wo3-svc-del" data-delsvc="${sv.k}" title="${esc(wo3T('Delete this service'))}" aria-label="${esc(wo3T('Delete this service'))}">⋯</button>` : ''}</div>
      <div class="wo3-svc-body">${tables || `<p class="wo3-svc-empty">${esc(wo3T('Add the labor, parts and fees for this service.'))}</p>`}${adds}${sumline}</div></section>`;
  }).join('');
  const searchbar = `<div class="wo3-svbar">${edit ? `<div class="wo3-search"><input type="search" id="wo3SvcSearch" placeholder="${esc(wo3T('Search services and templates…'))}" aria-label="${esc(wo3T('Search services and templates'))}" autocomplete="off"><div class="wo3-sres hidden" id="wo3SvcRes" role="listbox"></div></div>
      <button type="button" class="wo3-plus" id="wo3AddSvcTop" aria-label="${esc(wo3T('+ Add service'))}" title="${esc(wo3T('+ Add service'))}">+</button><button type="button" class="wo3-lnk wo3-tpl" id="wo3Tpl">🔖 ${esc(wo3T('Templates'))}</button>` : `<span class="wo3-h">${esc(wo3T('Services'))}</span>`}
      <button type="button" class="wo3-lnk wo3-right" id="wo3Act">⟲ ${esc(wo3T('Activity'))}</button></div>`;
  const allClosed = svcs.length && svcs.every(sv => wo3W.closed[sv.k]);
  const tools = svcs.length ? `<div class="wo3-rowx wo3-tools"><button type="button" class="wo3-lnk" id="wo3Collapse">${esc(wo3T(allClosed ? 'Expand all' : 'Collapse all'))}</button>${doc ? `<span class="wo3-pill wo3-right">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(doc.doc_number || '')}</span> · ${esc(wo3T(doc.status))}</span>` : ''}</div>` : '';
  const foot = edit ? `<button type="button" class="wo3-add-svc" id="wo3AddSvc">+ ${esc(wo3T('Add service'))}</button>`
    : billing && doc && !['paid', 'void'].includes(doc.status) && !['cancelled'].includes(wo3W.job.status) ? `<p class="wo3-sub wo3-mt">${esc(wo3T(doc.kind === 'invoice' ? 'The invoice is sent. To change it, open it and press Edit.' : 'The estimate is with the customer. To change it, open it and revise it.'))}</p>` : '';
  work.innerHTML = `${searchbar}${tools}
    ${cards || `<p class="wo3-empty">${esc(wo3T(billing ? 'No work yet. Add a service (a repair, e.g. "Brake job, rear axle") and its labor, parts and fees; they become the estimate and then the invoice.' : 'The office adds the services.'))}</p>`}
    ${foot}
    <div class="wo3-foot"><span>${esc(relayFmt(svcs.length === 1 ? '{n} service' : '{n} services', { n: svcs.length }))}</span><span class="wo3-saved" id="wo3Saved" role="status" aria-live="polite"></span><b class="wo3-right">${esc(wo3T('Total'))}: <span class="wo3-mono" id="wo3WorkTotal"></span></b></div>
    ${edit ? '<datalist id="wo3PartList"></datalist>' : ''}`;
  wo3WorkTotal();
  work.querySelectorAll('[data-wo3add]').forEach(b => b.onclick = () => wo3AddLine(b.dataset.wo3add, b.dataset.svc));
  work.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { wo3W.lines.splice(Number(b.dataset.del), 1); wo3RenderWork(); wo3SaveSoon(0); });
  work.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { wo3W.closed[b.dataset.tog] = !wo3W.closed[b.dataset.tog]; wo3RenderWork(); });
  work.querySelectorAll('[data-delsvc]').forEach(b => b.onclick = async () => {
    const sv = wo3W.svcs.find(x => x.k === b.dataset.delsvc); if(!sv) return;
    const has = wo3W.lines.some(l => l._s === sv.k);
    if(has && !(await relayConfirm({ message: relayFmt('Delete the service "{n}" and its lines?', { n: sv.title || wo3T('Work') }), confirmText: wo3T('Delete service'), danger: true }))) return;
    wo3W.lines = wo3W.lines.filter(l => l._s !== sv.k); wo3W.svcs = wo3W.svcs.filter(x => x.k !== sv.k);
    wo3RenderWork(); if(has) wo3SaveSoon(0);
  });
  const col = document.getElementById('wo3Collapse'); if(col) col.onclick = () => { const close = !allClosed; wo3W.svcs.forEach(sv => { wo3W.closed[sv.k] = close; }); wo3RenderWork(); };
  work.querySelectorAll('.wo3-svc-title').forEach(inp => {
    inp.addEventListener('change', () => { const sv = wo3W.svcs.find(x => x.k === inp.dataset.svc); if(sv){ sv.title = inp.value.trim(); if(wo3W.lines.some(l => l._s === sv.k)) wo3SaveSoon(300); } });
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
  });
  const as = document.getElementById('wo3AddSvc'); if(as) as.onclick = () => wo3AddService();
  const at = document.getElementById('wo3AddSvcTop'); if(at) at.onclick = () => wo3AddService();
  const act = document.getElementById('wo3Act'); if(act) act.onclick = () => { if(typeof showWoTab === 'function') showWoTab('history'); };
  const tpl = document.getElementById('wo3Tpl'); if(tpl) tpl.onclick = () => wo3TplShow('');
  const srch = document.getElementById('wo3SvcSearch');
  if(srch){ srch.addEventListener('input', () => wo3TplShow(srch.value.trim())); srch.addEventListener('keydown', e => { if(e.key === 'Escape'){ srch.value = ''; wo3TplHide(); } }); }
  work.querySelectorAll('tr[data-i] .wo3-in').forEach(inp => {
    inp.addEventListener('input', () => wo3Typed(inp, false));
    inp.addEventListener('change', () => wo3Typed(inp, true));
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
  });
  if(edit && lines.some(l => l.item_type === 'part')) wo3LoadParts();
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
  if(!k || !wo3W.svcs.some(x => x.k === k)){ k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: '' }); }
  wo3W.closed[k] = false;
  wo3W.lines.push({ item_type: kind, description: kind === 'mileage' ? wo3T('Mileage') : '', quantity: 1, unit_price: kind === 'labor' ? wo3W.rate : 0, taxable: kind === 'part', item_id: null, _pn: '', _s: k });
  wo3RenderWork();
  const last = document.querySelector(`#wo3Work tr[data-i="${wo3W.lines.length - 1}"]`);
  const f = last && last.querySelector(kind === 'mileage' ? 'input[data-f="quantity"]' : 'input[data-f="description"]');
  if(f){ f.focus(); if(f.select) f.select(); }
  if(kind === 'part') wo3LoadParts();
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
    }
  } else {
    const v = Number(inp.value); l[f] = isFinite(v) && v >= 0 ? v : 0;
  }
  const tot = tr.querySelector('.wo3-tot'); if(tot) tot.textContent = wo3Money(Number(l.quantity) * Number(l.unit_price));
  wo3WorkTotal();
  if(added) wo3RenderWork();   // the core charge row appears under Fees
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
    taxable: !!l.taxable, recommended_repair_id: l.recommended_repair_id || null, ...(l.card_fee_pct != null ? { card_fee_pct: l.card_fee_pct, ...(l.fee_id ? { fee_id: l.fee_id } : {}) } : {}),
    ...(l.item_id ? { item_id: l.item_id } : {}) }));
  const { error } = await sb.rpc('replace_invoice_items', { p_invoice: docId, p_items: items });
  if(wo3W !== W) return;
  if(error){ say(''); if(typeof relayFail === 'function') relayFail(error, 'Could not save the line'); return; }
  const { data: doc } = await sb.from('invoices').select('id, kind, status, doc_number, subtotal, tax_amount, tax_rate, discount_amount, total, amount_paid, credited_amount, written_off_amount').eq('id', docId).maybeSingle();
  if(wo3W !== W) return;
  const first = !W.doc; W.doc = doc || W.doc;
  if(first) wo3RenderWork();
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
      ${row('Discount', Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : '', 'is-good')}
      ${row('Subtotal', wo3Money(Number(doc.subtotal || 0) || (sumOf(['labor', 'part', 'fee', 'mileage', 'other']) - Number(doc.discount_amount || 0))), 'is-sub')}
      ${row(relayFmt('Tax {r}%', { r: Number(doc.tax_rate || 0) }), Number(doc.tax_amount) > 0 ? wo3Money(doc.tax_amount) : '')}
      ${row('Card fee', fees ? wo3Money(fees) : '')}
      ${row('Grand total', wo3Money(total), 'is-total')}
      ${isInv && paid > 0.005 ? row('Paid', '−' + wo3Money(paid), 'is-good') : ''}
      ${isInv && paid > 0.005 ? row('Balance due', wo3Money(due), 'is-total') : ''}</div>` : `<p class="wo3-sub">${esc(wo3T('Add labor, parts and fees to see the money here.'))}</p>`}`;
  const tg = document.getElementById('wo3MoneyTog'); if(tg) tg.onclick = () => { if(wo3W) wo3W.moneyOpen = !open; wo3Money_(job, doc, lines, billing); };
  const b = document.getElementById('wo3Main');
  if(b) b.onclick = async () => { if(b.dataset.act === 'pay') return wo3TakePayment(); if(b.dataset.act === 'invpay') return wo3InvoicePay(job); };
  const fin = document.getElementById('wo3Fin');
  if(fin) fin.innerHTML = `<div class="wo3-lbl wo3-lbl-fi">${esc(wo3T('Financials'))}</div>
    <div class="wo3-row"><span>${esc(wo3T('Card surcharge'))}</span><span>${esc(wo3T(fees ? 'On' : 'Off'))}</span></div>
    <div class="wo3-row"><span>${esc(wo3T('Discount'))}</span><span class="wo3-mono">${doc && Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : esc(wo3T('Off'))}</span></div>
    <div class="wo3-row"><span>${esc(wo3T('Tax'))}</span><span>${doc ? esc(Number(doc.tax_rate || 0) + '%') : '—'}</span></div>`;
}
