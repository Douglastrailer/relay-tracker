// ============================================================
// Relay — the work order in the new look (new look, phase 2; Douglas 18 Dec 2026: "Yes, whole screen", from the approved
// mock-up). v2.50 (Douglas 19 Dec: "too complicated, bigshops work orders … operational and easy" → "Yes, build v2.50"): the
// work order on ONE page — no tabs and no second panel (each part folds open in place), lines typed right in the work table
// (saved as you go, money updates), and only the next step, Print and More on top.
// (Originally
// mock-up "Relay work order — Relay version": laid out like BigShop's, in Relay's look). Shop people only; mechanics keep
// their own screen.
//  - Top: number, status, customer, unit, the clickable status bar (ro.js roStageBarHtml) and the actions.
//  - Left: the job (customer, unit, complaint · cause · correction, photos), the inspection bar, and the WORK CARD: the
//    lines of the job's estimate / invoice grouped by kind — Labor, Parts, Fees & mileage, Other — with "+ Labor / + Part …".
//    Under it, the detail tabs as before (nothing shops use today goes away).
//  - Right: Balance due with ONE main button (create estimate → create invoice → record payment, by where the job is), the
//    breakdown, Assignment, Timeline (how long each step took), then the Customer / Vehicle panel as before.
// The lines are read only here; "+ Labor" etc. open the document editor (est.js) exactly like "Labor, parts and fees" did.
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

// move today's pieces into the new layout (every id and button keeps working) and add the new cards
function wo3Arrange(job, ctx){
  const body = document.getElementById('roBody'); if(!body) return false;
  const layout = body.querySelector('.wo-layout'), main = body.querySelector('.wo-main'), head = body.querySelector('.wo-head'), side = document.getElementById('woSide');
  if(!layout || !main || !head) return false;
  wo3W = null;   // the last work order's lines are not this one's
  const sum = document.getElementById('woSummary');   // its numbers are in the money card now; kept hidden under the job card as the place the repeat-repair warning goes (shopkit.js)
  const wrap = document.createElement('div'); wrap.className = 'wo3';
  const top = document.createElement('section'); top.className = 'wo3-head'; top.appendChild(head);
  // v2.50 (Shopmonkey-like): Send · Print · Take payment · More on top; the old buttons stay (hidden) and More reaches them
  const acts = head.querySelector('.wo-actions');
  if(acts){ acts.classList.add('wo3-old-acts'); acts.setAttribute('aria-hidden', 'true'); }
  const tb = document.createElement('div'); tb.className = 'wo3-bar'; tb.id = 'wo3Bar';
  head.insertBefore(tb, acts || null);
  // customer and vehicle, side by side under the name (like Shopmonkey)
  const cv = document.createElement('div'); cv.className = 'wo3-cv';
  top.appendChild(cv);
  const bar = head.querySelector('.wo-stagebar'); if(bar) top.appendChild(bar);   // the status bar runs the full width under the name and buttons
  const cols = document.createElement('div'); cols.className = 'wo3-cols';
  const left = document.createElement('div'); left.className = 'wo3-main';
  const right = document.createElement('aside'); right.className = 'wo3-side'; right.setAttribute('aria-label', wo3T('Money, assignment and timeline'));
  const c = ctx.cust, u = ctx.unit;
  const unitLine = u ? [typeof UNIT_TYPE_LABELS !== 'undefined' ? UNIT_TYPE_LABELS[u.unit_type] : '', u.unit_number].filter(Boolean).join(' ') : (job.vehicle || '');
  const cause = job.cause || job.diagnosis || '', correction = job.correction || '';
  const ymm = u ? [u.year, u.make, u.model].filter(Boolean).join(' ') : '';
  cv.innerHTML = `
    <div class="wo3-cvc"><div class="wo3-lbl">${esc(wo3T('Customer'))}</div><div class="wo3-val"><b>${esc(c ? c.company_name : (job.customer || ''))}</b></div>
      ${c ? `${c.contact_name ? `<div class="wo3-sub">${esc(c.contact_name)}</div>` : ''}${c.phone ? `<a class="wo3-sub wo3-link" href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ''}${c.email ? `<a class="wo3-sub wo3-link" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}${!c.contact_name && !c.phone && !c.email ? `<div class="wo3-sub">${esc(wo3T('No contact details on file'))}</div>` : ''}`
        : `<div class="wo3-sub">${esc(wo3T('No customer record linked.'))}</div>`}</div>
    <div class="wo3-cvc"><div class="wo3-lbl">${esc(wo3T('Vehicle'))}</div><div class="wo3-val"><b>${esc(unitLine)}</b>${ymm ? ` <span class="wo3-sub" style="display:inline">${esc(ymm)}</span>` : ''}</div>
      ${u && u.vin ? `<div class="wo3-sub wo3-mono">VIN ${esc(u.vin)}</div>` : ''}${job.odometer ? `<div class="wo3-sub">${esc(relayFmt('{n} mi', { n: Number(job.odometer).toLocaleString('en-US') }))}</div>` : ''}${!u ? `<div class="wo3-sub">${esc(wo3T('No unit record linked.'))}</div>` : ''}</div>`;
  left.innerHTML = `
    <section class="wo3-card wo3-job">
      <div class="wo3-story wo3-story-first">
        <div class="wo3-story-head"><div class="wo3-lbl">${esc(wo3T('Complaint · cause · correction'))}</div>
          <button type="button" class="wo3-nat" data-wo3go="diagnosis">${esc(wo3T('Natasha, write it up'))}</button></div>
        <div class="wo3-grid3">
          <div class="wo3-box"><div class="wo3-lbl2">${esc(wo3T('Complaint'))}</div><p>${job.complaint ? esc(job.complaint) : `<span class="wo3-sub">${esc(wo3T('No complaint recorded'))}</span>`}</p></div>
          <div class="wo3-box"><div class="wo3-lbl2">${esc(wo3T('Cause'))}</div><p>${cause ? esc(cause) : `<span class="wo3-sub">${esc(wo3T('Not found yet'))}</span>`}</p></div>
          <div class="wo3-box"><div class="wo3-lbl2">${esc(wo3T('Correction'))}</div><p>${correction ? esc(correction) : `<span class="wo3-sub">${esc(wo3T('Written when the work is done'))}</span>`}</p></div>
        </div>
        <div class="wo3-links"><button type="button" class="text-btn" data-wo3go="overview">${esc(wo3T('Edit the request'))}</button>
          <button type="button" class="text-btn" data-wo3go="diagnosis">${esc(wo3T('Edit the diagnosis'))}</button>
          <button type="button" class="text-btn" data-wo3go="photos" id="wo3Photos">${esc(wo3T('Photos'))}</button></div>
      </div>
    </section>
    <section class="wo3-insp hidden" id="wo3Insp"></section>
    <section class="wo3-card wo3-work" id="wo3Work"><div class="wo3-sub">${esc(wo3T('Loading the work…'))}</div></section>`;
  if(sum){ sum.classList.add('hidden'); left.querySelector('.wo3-job').after(sum); }
  // v2.50: no tabs — every part of the old tabs becomes a section that folds open in place, under the work card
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
  [...main.children].forEach(ch => { if(ch.classList && ch.classList.contains('wo-pane')){ ch.classList.remove('hidden'); folds.appendChild(ch); } else left.appendChild(ch); });
  left.appendChild(folds);
  wo3Opening = true; setTimeout(() => { wo3Opening = false; }, 0);
  right.innerHTML = `${ctx.billing ? '<section class="wo3-card wo3-money" id="wo3Money"></section>' : ''}
    <section class="wo3-card" id="wo3Assign"></section>
    <section class="wo3-card" id="wo3Time"></section>`;
  if(side){ side.classList.add('hidden'); wrap.appendChild(side); }   // v2.50: no second panel (the same facts are on the page); kept hidden for the code that fills it
  cols.appendChild(left); cols.appendChild(right);
  wrap.appendChild(top); wrap.appendChild(cols);
  layout.replaceWith(wrap);
  wrap.querySelectorAll('[data-wo3go]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab(b.dataset.wo3go); });
  wo3Assign(job, ctx); wo3Timeline(job, ctx.hist || []); wo3Bar(job, ctx);
  wo3LoadWork(job, ctx);
  wo3LoadInspection(job);
  wo3LoadPhotos(job);
  return true;
}

// the buttons on top (Shopmonkey-like): Send (the estimate or the invoice: opens it and starts the same send as in the
// editor, with its checks), Print, More (every other work order button). Taking a payment is in the money card.
function wo3Bar(job){
  const tb = document.getElementById('wo3Bar'); if(!tb) return;
  const W = wo3W, doc = W && W.doc, isInv = doc && doc.kind === 'invoice';
  const billing = W ? W.billing : false;
  const sendLabel = isInv ? 'Send invoice' : 'Send estimate';
  tb.innerHTML = `${billing && job.status !== 'cancelled' ? `<button type="button" class="wo3-send" id="wo3Send">${esc(wo3T(sendLabel))}</button>` : ''}
    <button type="button" class="ghost-btn" id="wo3Print">${esc(wo3T('Print'))}</button>
    <details class="row-more wo3-more"><summary class="ghost-btn" aria-label="${esc(wo3T('More work order actions'))}">${esc(wo3T('More'))} ⋯</summary><div class="row-menu" id="wo3MoreMenu"></div></details>`;
  const old = () => [...document.querySelectorAll('#roBody .wo3-old-acts button')];
  const pr = document.getElementById('wo3Print'); if(pr) pr.onclick = () => { const o = document.getElementById('woActPrint'); if(o) o.click(); };
  const sd = document.getElementById('wo3Send'); if(sd) sd.onclick = () => wo3Send();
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

function wo3Assign(job, ctx){
  const box = document.getElementById('wo3Assign'); if(!box) return;
  const tech = job.mechanic_id ? ((ctx.names || {})[job.mechanic_id] || wo3T('Assigned')) : wo3T('Unassigned');
  const pr = typeof PRIORITY_LABELS !== 'undefined' ? PRIORITY_LABELS[job.priority] : job.priority;
  const row = (k, v, cls) => `<div class="wo3-row"><span>${esc(wo3T(k))}</span><span${cls ? ` class="${cls}"` : ''}>${v}</span></div>`;
  box.innerHTML = `<div class="wo3-lbl">${esc(wo3T('Assignment'))}</div>
    ${row('Technician', esc(tech))}
    ${row('Service', esc(wo3T(job.job_type === 'inshop' ? 'In the shop' : 'Road service')))}
    ${pr ? row('Priority', esc(wo3T(pr)), ['high', 'urgent'].includes(job.priority) ? 'wo3-warn' : '') : ''}
    ${job.drivable != null ? row('Drivable', esc(wo3T(job.drivable ? 'Yes' : 'No'))) : ''}
    ${job.safety_issue ? row('Safety', esc(wo3T('Safety issue')), 'wo3-bad') : ''}`;
}

// how long each step took, from the status history
function wo3Timeline(job, hist){
  const box = document.getElementById('wo3Time'); if(!box) return;
  const steps = [{ at: job.created_at, label: wo3T('Created') }].concat((hist || []).filter(h => h.to_status && h.to_status !== 'new')
    .map(h => ({ at: h.changed_at, label: wo3T(statusLabel(h.to_status)) })));
  const fmt = d => { try { return new Date(d).toLocaleString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch(_){ return ''; } };
  const items = steps.slice(-6).map((s, i, a) => {
    const prev = i > 0 ? a[i - 1] : null, last = i === a.length - 1;
    const took = prev ? ' · ' + relayFmt('{t} after the step before', { t: wo3Dur(new Date(s.at) - new Date(prev.at)) }) : '';
    const now = last && !['complete', 'invoiced', 'paid', 'cancelled'].includes(job.status) ? ' · ' + relayFmt('{t} so far', { t: wo3Dur(Date.now() - new Date(s.at)) }) : '';
    return `<li class="${last ? 'is-last' : ''}"><span class="wo3-dot"></span><span><b>${esc(s.label)}</b><span class="wo3-sub">${esc(fmt(s.at) + took + now)}</span></span></li>`;
  }).join('');
  box.innerHTML = `<div class="wo3-lbl">${esc(wo3T('Timeline'))}</div><ol class="wo3-tl">${items}</ol>`;
}

async function wo3LoadInspection(job){
  const box = document.getElementById('wo3Insp'); if(!box) return;
  const { data } = await sb.from('inspections').select('id, template_name, status, inspection_items(result)').eq('job_id', job.id);
  const list = data || []; if(!list.length || !document.getElementById('wo3Insp')) return;
  const items = list.flatMap(i => i.inspection_items || []), bad = items.filter(x => x.result === 'repair').length, watch = items.filter(x => x.result === 'monitor').length;
  const done = list.every(i => i.status === 'completed' || i.status === 'complete');
  const name = list.length === 1 ? (list[0].template_name || wo3T('Inspection')) : relayFmt('{n} inspections', { n: list.length });
  const words = bad ? relayFmt('{n} to repair', { n: bad }) + (watch ? ' · ' + relayFmt('{n} to watch', { n: watch }) : '') : watch ? relayFmt('{n} to watch', { n: watch }) : wo3T('All good');
  box.className = 'wo3-insp ' + (bad ? 'is-bad' : watch ? 'is-watch' : 'is-ok');
  box.innerHTML = `<div class="wo3-insp-main"><b>${esc(name)}</b><span>${esc((done ? wo3T('Done') : wo3T('In progress')) + ' · ' + words)}</span></div>
    <button type="button" class="ghost-btn" id="wo3InspOpen">${esc(wo3T('Open inspection'))}</button>`;
  document.getElementById('wo3InspOpen').onclick = () => { if(typeof showWoTab === 'function') showWoTab('inspection'); };
}

async function wo3LoadPhotos(job){
  const b = document.getElementById('wo3Photos'); if(!b) return;
  const { count } = await sb.from('job_attachments').select('id', { count: 'exact', head: true }).eq('job_id', job.id);
  if(document.getElementById('wo3Photos') && count) b.textContent = relayFmt('Photos ({n})', { n: count });
}

// the work card and the money card, from the job's estimate or invoice. v2.50: while the document can still be changed
// (a draft or "changes requested" estimate, a draft invoice, or none yet) the lines are typed right here, BigShop-style:
// "+ Part" adds a row, type the name (or pick from your parts), qty and price; it saves as you go and the money follows.
// The same save as the editor (replace_invoice_items: the database recounts tax, card fee and totals).
let wo3W = null;   // { job, billing, doc, lines, svcs, edit, rate, parts, timer }
const WO3_KIND_LABEL = { labor: 'Labor', part: 'Part', fee: 'Fee', mileage: 'Mileage', other: 'Other' };
async function wo3LoadWork(job, ctx){
  const work = document.getElementById('wo3Work'); if(!work) return;
  const billing = ctx.billing;
  const { data: docId } = billing ? await sb.rpc('wo_document', { p_job: job.id, p_create: false }) : { data: null };
  let doc = null, lines = [], rate = 0;
  if(docId){
    const [d, it] = await Promise.all([
      sb.from('invoices').select('id, kind, status, doc_number, subtotal, tax_amount, tax_rate, discount_amount, total, amount_paid, credited_amount, written_off_amount').eq('id', docId).maybeSingle(),
      sb.from('invoice_items').select('*').eq('invoice_id', docId).order('sort_order').order('id')]);   // '*': service_title (0112) when the database has it
    doc = d.data; lines = it.data || [];
  }
  const ids = [...new Set(lines.map(l => l.item_id).filter(Boolean))], pn = {};
  if(ids.length){ const { data: inv } = await sb.from('inventory_items').select('id, part_number').in('id', ids); (inv || []).forEach(p => pn[p.id] = p.part_number); }
  lines.forEach(l => { l._pn = l.item_id ? pn[l.item_id] || '' : ''; });
  // the services: one per service name, in the order they first appear (lines without a name together)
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
  wo3W = { job, billing, doc, lines, svcs, edit, rate, parts: wo3W && wo3W.job.org_id === job.org_id ? wo3W.parts : null, timer: null, n: svcs.length };
  wo3RenderWork();
  wo3Money_(job, doc, lines, billing);
}

const wo3LineTotal = l => Number(l.quantity) * Number(l.unit_price);
function wo3RenderWork(){
  const work = document.getElementById('wo3Work'); if(!work || !wo3W) return;
  const { doc, lines, svcs, edit, billing } = wo3W;
  const docBadge = doc ? `<span class="wo3-pill">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(doc.doc_number || '')}</span> · ${esc(wo3T(doc.status))}</span>` : '';
  const kindCls = k => k === 'mileage' ? 'fee' : k;
  const cards = svcs.map(sv => {
    const rows = lines.map((l, i) => [l, i]).filter(([l]) => l._s === sv.k);
    const live = rows.filter(([l]) => l.customer_decision !== 'declined');
    const decs = [...new Set(rows.map(([l]) => l.customer_decision || ''))];
    const tag = rows.length && decs.length === 1 && decs[0] === 'approved' ? `<span class="wo3-ok">${esc(wo3T('Approved'))}</span>` : rows.length && decs.length === 1 && decs[0] === 'declined' ? `<span class="wo3-tag">${esc(wo3T('Declined'))}</span>` : '';
    const title = edit ? `<input class="wo3-svc-title" data-svc="${sv.k}" value="${esc(sv.title)}" maxlength="120" placeholder="${esc(wo3T('Name this service, e.g. Brake job, rear axle'))}" aria-label="${esc(wo3T('Service name'))}">`
      : `<h4>${esc(sv.title || wo3T('Work'))}</h4>`;
    const body = rows.map(([l, i]) => {
      const k = l.item_type, dec = l.customer_decision === 'declined', tot = wo3Money(wo3LineTotal(l));
      const pill = `<span class="wo3-kpill k-${kindCls(k)}">${esc(wo3T(WO3_KIND_LABEL[k] || 'Other'))}</span>`;
      const qL = wo3T(k === 'labor' ? 'Hours' : 'Qty'), pL = wo3T(k === 'labor' ? 'Rate' : 'Price');
      if(!edit) return `<tr class="${dec ? 'is-declined' : ''}"><td class="wo3-c-k">${pill}</td><td>${esc(l.description || '')}${dec ? ` <span class="wo3-tag">${esc(wo3T('declined'))}</span>` : ''}</td><td class="wo3-mono wo3-pn">${esc(k === 'part' ? (l._pn || '—') : '')}</td>
        <td class="wo3-num" data-l="${esc(qL)}">${esc(String(Number(l.quantity)))}</td><td class="wo3-num" data-l="${esc(pL)}">${wo3Money(l.unit_price)}</td><td class="wo3-num" data-l="${esc(wo3T('Total'))}">${tot}</td></tr>`;
      return `<tr data-i="${i}"><td class="wo3-c-k">${pill}</td><td><input class="wo3-in" data-f="description" value="${esc(l.description || '')}" maxlength="500" placeholder="${esc(wo3T(k === 'part' ? 'Part name or number' : k === 'labor' ? 'What was done' : 'Description'))}" aria-label="${esc(wo3T(WO3_KIND_LABEL[k] || 'Other'))}"${k === 'part' ? ' list="wo3PartList"' : ''}></td>
        <td class="wo3-mono wo3-pn">${esc(k === 'part' ? (l._pn || '—') : '')}</td>
        <td class="wo3-num" data-l="${esc(qL)}"><input class="wo3-in wo3-in-n" data-f="quantity" type="number" inputmode="decimal" min="0" step="any" value="${esc(String(Number(l.quantity)))}" aria-label="${esc(qL)}"></td>
        <td class="wo3-num" data-l="${esc(pL)}"><input class="wo3-in wo3-in-n" data-f="unit_price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(Number(l.unit_price).toFixed(2))}" aria-label="${esc(pL)}"></td>
        <td class="wo3-num wo3-tot" data-l="${esc(wo3T('Total'))}">${tot}</td><td class="wo3-c-x"><button type="button" class="wo3-del" data-del="${i}" aria-label="${esc(wo3T('Remove this line'))}" title="${esc(wo3T('Remove this line'))}">×</button></td></tr>`;
    }).join('');
    const table = rows.length ? `<table class="wo3-t"><thead><tr><th scope="col" class="wo3-c-k">${esc(wo3T('Type'))}</th><th scope="col" class="wo3-c-desc">${esc(wo3T('Description'))}</th><th scope="col" class="wo3-pn wo3-c-pn">${esc(wo3T('Part #'))}</th>
      <th scope="col" class="wo3-num wo3-c-n">${esc(wo3T('Qty / hrs'))}</th><th scope="col" class="wo3-num wo3-c-n">${esc(wo3T('Price'))}</th><th scope="col" class="wo3-num wo3-c-n">${esc(wo3T('Total'))}</th>${edit ? `<th scope="col" class="wo3-c-x"><span class="skel-sr">${esc(wo3T('Remove'))}</span></th>` : ''}</tr></thead><tbody>${body}</tbody></table>`
      : `<p class="wo3-svc-empty">${esc(wo3T('Add the labor, parts and fees for this service.'))}</p>`;
    const adds = edit ? `<div class="wo3-svc-adds">${[['labor', '+ Labor'], ['part', '+ Part'], ['fee', '+ Fee']].map(([k, l]) => `<button type="button" class="wo3-add k-${k}" data-wo3add="${k}" data-svc="${sv.k}">${esc(wo3T(l))}</button>`).join('')}</div>` : '';
    return `<section class="wo3-svc" data-svc="${sv.k}"><div class="wo3-svc-head">${title}${tag}<span class="wo3-svc-total wo3-mono">${wo3Money(live.reduce((t, [l]) => t + wo3LineTotal(l), 0))}</span></div>${table}${adds}</section>`;
  }).join('');
  const foot = edit ? `<div class="wo3-adds"><button type="button" class="wo3-add-svc" id="wo3AddSvc">${esc(wo3T('+ Add service'))}</button><span class="wo3-saved" id="wo3Saved" role="status" aria-live="polite"></span></div>`
    : billing && doc && !['paid', 'void'].includes(doc.status) && !['cancelled'].includes(wo3W.job.status) ? `<div class="wo3-adds"><span class="wo3-sub">${esc(wo3T(doc.kind === 'invoice' ? 'The invoice is sent. To change it, open it and press Edit.' : 'The estimate is with the customer. To change it, open it and revise it.'))}</span></div>` : '';
  work.innerHTML = `<div class="wo3-work-head"><h3>${esc(wo3T('Services'))}</h3>${docBadge}<span class="wo3-total wo3-mono" id="wo3WorkTotal"></span></div>
    ${cards || `<p class="wo3-empty">${esc(wo3T(billing ? 'No work yet. Add a service (a repair, e.g. "Brake job, rear axle") and its labor, parts and fees; they become the estimate and then the invoice.' : 'The office adds the services.'))}</p>`}
    ${foot}${edit ? '<datalist id="wo3PartList"></datalist>' : ''}`;
  wo3WorkTotal();
  work.querySelectorAll('[data-wo3add]').forEach(b => b.onclick = () => wo3AddLine(b.dataset.wo3add, b.dataset.svc));
  work.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { wo3W.lines.splice(Number(b.dataset.del), 1); wo3RenderWork(); wo3SaveSoon(0); });
  work.querySelectorAll('.wo3-svc-title').forEach(inp => {
    inp.addEventListener('change', () => { const sv = wo3W.svcs.find(x => x.k === inp.dataset.svc); if(sv){ sv.title = inp.value.trim(); if(wo3W.lines.some(l => l._s === sv.k)) wo3SaveSoon(300); } });
    inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); inp.blur(); } });
  });
  const as = document.getElementById('wo3AddSvc'); if(as) as.onclick = () => wo3AddService();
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
  const named = l => l.customer_decision !== 'declined' && l.card_fee_pct == null && (l.description || '').trim();
  if(t) t.textContent = wo3W.lines.some(named) || wo3W.doc ? wo3Money(wo3W.lines.filter(named).reduce((s, l) => s + wo3LineTotal(l), 0)) : '';
  wo3W.svcs.forEach(sv => { const el = document.querySelector(`#wo3Work .wo3-svc[data-svc="${sv.k}"] .wo3-svc-total`);
    if(el) el.textContent = wo3Money(wo3W.lines.filter(l => l._s === sv.k && named(l)).reduce((s, l) => s + wo3LineTotal(l), 0)); });
}

function wo3AddService(){
  if(!wo3W || !wo3W.edit) return;
  const k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: '' });
  wo3RenderWork();
  const t = document.querySelector(`#wo3Work .wo3-svc-title[data-svc="${k}"]`); if(t) t.focus();
}

function wo3AddLine(kind, k){
  if(!wo3W || !wo3W.edit) return;
  if(!k || !wo3W.svcs.some(x => x.k === k)){ k = 's' + (wo3W.n++); wo3W.svcs.push({ k, title: '' }); }
  wo3W.lines.push({ item_type: kind, description: kind === 'mileage' ? wo3T('Mileage') : '', quantity: 1, unit_price: kind === 'labor' ? wo3W.rate : 0, taxable: kind === 'part', item_id: null, _pn: '', _s: k });
  wo3RenderWork();
  const last = document.querySelector(`#wo3Work tr[data-i="${wo3W.lines.length - 1}"]`);
  const f = last && last.querySelector(kind === 'mileage' ? 'input[data-f="quantity"]' : 'input[data-f="description"]');
  if(f){ f.focus(); if(f.select) f.select(); }
  if(kind === 'part') wo3LoadParts();
}

// your parts, to pick from while typing (name and part number); picking one fills the price and the part number
async function wo3LoadParts(){
  if(!wo3W) return;
  if(!wo3W.parts){
    const { data } = await sb.from('inventory_items').select('id, name, part_number, unit_price, core_charge, item_kind').eq('org_id', wo3W.job.org_id).eq('active', true).order('name').limit(1500);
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
      l.item_id = p.id; l._pn = p.part_number || '';
      if(!(Number(l.unit_price) > 0)){ l.unit_price = Number(p.unit_price || 0); const pr = tr.querySelector('input[data-f="unit_price"]'); if(pr) pr.value = l.unit_price.toFixed(2); }
      const pnc = tr.querySelector('.wo3-pn'); if(pnc) pnc.textContent = l._pn || '—';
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

async function wo3OpenDoc(job){
  const { data: id, error } = await sb.rpc('wo_document', { p_job: job.id, p_create: true });
  if(error || !id){ if(typeof relayFail === 'function') relayFail(error || { message: 'Could not open the lines.' }, 'Could not open the lines'); return; }
  if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(id));
}

function wo3Money_(job, doc, lines, billing){
  wo3Bar(job);
  const box = document.getElementById('wo3Money'); if(!box || !billing) return;
  const live = lines.filter(l => l.customer_decision !== 'declined');
  const sumOf = types => live.filter(l => types.includes(l.item_type) && l.card_fee_pct == null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const fees = live.filter(l => l.card_fee_pct != null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const isInv = doc && doc.kind === 'invoice';
  const paid = isInv ? Number(doc.amount_paid || 0) + Number(doc.credited_amount || 0) + Number(doc.written_off_amount || 0) : 0;
  const total = doc ? Number(doc.total || 0) : 0, due = isInv ? Math.max(0, total - paid) : total;
  const row = (k, v, cls) => v ? `<div class="wo3-row${cls ? ' ' + cls : ''}"><span>${esc(wo3T(k))}</span><span class="wo3-mono">${v}</span></div>` : '';
  // one main button, by where the job is
  // v2.50: sending is on top (Send); the money card takes the payment, or makes the invoice when the work is done
  let main = null;
  if(!doc) main = null;
  else if(isInv && due > 0.005 && !['void'].includes(doc.status)) main = ['pay', 'Take payment'];
  else if(isInv) main = ['open', 'Open invoice'];
  else if(['complete'].includes(job.status)) main = ['invoice', 'Create invoice'];
  else main = ['open', 'Open estimate'];
  if(job.status === 'cancelled') main = doc ? ['open', isInv ? 'Open invoice' : 'Open estimate'] : null;
  box.innerHTML = `<div class="wo3-lbl">${esc(wo3T(isInv ? (due > 0.005 ? 'Balance due' : 'Paid in full') : doc ? 'Estimate total' : 'Balance due'))}</div>
    <div class="wo3-big wo3-mono">${wo3Money(isInv ? due : total)}</div>
    ${main ? `<button type="button" class="wo3-main-btn" id="wo3Main" data-act="${main[0]}">${esc(wo3T(main[1]))}</button>` : ''}
    ${doc ? `<div class="wo3-break">
      ${row('Labor', sumOf(['labor']) ? wo3Money(sumOf(['labor'])) : '')}
      ${row('Parts', sumOf(['part']) ? wo3Money(sumOf(['part'])) : '')}
      ${row('Fees & mileage', sumOf(['fee', 'mileage']) ? wo3Money(sumOf(['fee', 'mileage'])) : '')}
      ${row('Other', sumOf(['other']) ? wo3Money(sumOf(['other'])) : '')}
      ${row('Discount', Number(doc.discount_amount) > 0 ? '−' + wo3Money(doc.discount_amount) : '')}
      ${row(relayFmt('Tax {r}%', { r: Number(doc.tax_rate || 0) }), Number(doc.tax_amount) > 0 ? wo3Money(doc.tax_amount) : '')}
      ${row('Card fee', fees ? wo3Money(fees) : '')}
      ${row('Total', wo3Money(total), 'is-total')}
      ${isInv && paid > 0.005 ? row('Paid', '−' + wo3Money(paid)) : ''}</div>` : `<p class="wo3-sub">${esc(wo3T('Add labor, parts and fees to see the money here.'))}</p>`}`;
  const b = document.getElementById('wo3Main');
  if(b) b.onclick = async () => {
    const act = b.dataset.act;
    if(act === 'estimate'){ if(typeof showWoTab === 'function') showWoTab('billing'); if(typeof newEstimateForJob === 'function') newEstimateForJob(job); return; }
    if(act === 'invoice'){ if(typeof generateInvoiceFromWork === 'function') generateInvoiceFromWork(job); return; }
    if(act === 'pay'){ await wo3TakePayment(); return; }
    await wo3Flush();
    if(typeof openEstimateEditor === 'function') await openEstimateEditor(Number(doc.id));
  };
}
