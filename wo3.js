// ============================================================
// Relay — the work order in the new look (new look, phase 2; Douglas 18 Dec 2026: "Yes, whole screen", from the approved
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

// move today's pieces into the new layout (every id and button keeps working) and add the new cards
function wo3Arrange(job, ctx){
  const body = document.getElementById('roBody'); if(!body) return false;
  const layout = body.querySelector('.wo-layout'), main = body.querySelector('.wo-main'), head = body.querySelector('.wo-head'), side = document.getElementById('woSide');
  if(!layout || !main || !head) return false;
  const sum = document.getElementById('woSummary');   // its numbers are in the money card now; kept hidden under the job card as the place the repeat-repair warning goes (shopkit.js)
  const wrap = document.createElement('div'); wrap.className = 'wo3';
  const top = document.createElement('section'); top.className = 'wo3-head'; top.appendChild(head);
  const bar = head.querySelector('.wo-stagebar'); if(bar) top.appendChild(bar);   // the status bar runs the full width under the name and buttons
  const cols = document.createElement('div'); cols.className = 'wo3-cols';
  const left = document.createElement('div'); left.className = 'wo3-main';
  const right = document.createElement('aside'); right.className = 'wo3-side'; right.setAttribute('aria-label', wo3T('Money, assignment and timeline'));
  const c = ctx.cust, u = ctx.unit;
  const unitLine = u ? [typeof UNIT_TYPE_LABELS !== 'undefined' ? UNIT_TYPE_LABELS[u.unit_type] : '', u.unit_number].filter(Boolean).join(' ') : (job.vehicle || '');
  const unitDetail = u ? [[u.year, u.make, u.model].filter(Boolean).join(' '), u.vin ? 'VIN ' + u.vin : ''].filter(Boolean).join(' · ') : '';
  const cause = job.cause || job.diagnosis || '', correction = job.correction || '';
  left.innerHTML = `
    <section class="wo3-card wo3-job">
      <div class="wo3-grid2">
        <div><div class="wo3-lbl">${esc(wo3T('Customer'))}</div><div class="wo3-val"><b>${esc(c ? c.company_name : (job.customer || ''))}</b></div>
          <div class="wo3-sub">${c ? esc([c.contact_name, c.phone, c.email].filter(Boolean).join(' · ') || wo3T('No contact details on file')) : esc(wo3T('No customer record linked.'))}</div></div>
        <div><div class="wo3-lbl">${esc(wo3T('Unit'))}</div><div class="wo3-val"><b>${esc(unitLine)}</b></div><div class="wo3-sub wo3-mono">${esc(unitDetail)}</div></div>
      </div>
      <div class="wo3-story">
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
  // the detail tabs and panes stay, under the work card
  [...main.children].forEach(ch => left.appendChild(ch));
  right.innerHTML = `${ctx.billing ? '<section class="wo3-card wo3-money" id="wo3Money"></section>' : ''}
    <section class="wo3-card" id="wo3Assign"></section>
    <section class="wo3-card" id="wo3Time"></section>`;
  if(side){ side.classList.add('wo3-sidepanel'); right.appendChild(side); }
  cols.appendChild(left); cols.appendChild(right);
  wrap.appendChild(top); wrap.appendChild(cols);
  layout.replaceWith(wrap);
  wrap.querySelectorAll('[data-wo3go]').forEach(b => b.onclick = () => { if(typeof showWoTab === 'function') showWoTab(b.dataset.wo3go);
    const t = document.querySelector('#roBody .wo-tabs'); if(t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  wo3Assign(job, ctx); wo3Timeline(job, ctx.hist || []);
  wo3LoadWork(job, ctx);
  wo3LoadInspection(job);
  wo3LoadPhotos(job);
  return true;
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

// the work card and the money card, from the job's estimate or invoice
const WO3_KINDS = [['labor', 'Labor', ['labor']], ['part', 'Parts', ['part']], ['fee', 'Fees & mileage', ['fee', 'mileage']], ['other', 'Other', ['other']]];
async function wo3LoadWork(job, ctx){
  const work = document.getElementById('wo3Work'); if(!work) return;
  const billing = ctx.billing;
  const { data: docId } = billing ? await sb.rpc('wo_document', { p_job: job.id, p_create: false }) : { data: null };
  let doc = null, lines = [], parts = {};
  if(docId){
    const [d, it] = await Promise.all([
      sb.from('invoices').select('id, kind, status, doc_number, subtotal, tax_amount, tax_rate, discount_amount, total, amount_paid, credited_amount, written_off_amount').eq('id', docId).maybeSingle(),
      sb.from('invoice_items').select('id, description, quantity, unit_price, item_type, taxable, item_id, customer_decision, card_fee_pct, sort_order').eq('invoice_id', docId).order('sort_order')]);
    doc = d.data; lines = it.data || [];
    const ids = [...new Set(lines.map(l => l.item_id).filter(Boolean))];
    if(ids.length){ const { data: inv } = await sb.from('inventory_items').select('id, part_number').in('id', ids); (inv || []).forEach(p => parts[p.id] = p.part_number); }
  }
  if(!document.getElementById('wo3Work')) return;
  const docBadge = doc ? `<span class="wo3-pill">${esc(wo3T(doc.kind === 'invoice' ? 'Invoice' : 'Estimate'))} <span class="wo3-mono">${esc(doc.doc_number || '')}</span> · ${esc(wo3T(doc.status))}</span>` : '';
  const live = lines.filter(l => l.customer_decision !== 'declined' && l.card_fee_pct == null);
  const tables = WO3_KINDS.map(([k, label, types]) => {
    const rows = lines.filter(l => types.includes(l.item_type) && l.card_fee_pct == null);
    if(!rows.length) return '';
    const head = k === 'part' ? `<th scope="col" style="width:44%">${esc(wo3T(label))}</th><th scope="col" class="wo3-pn" style="width:20%">${esc(wo3T('Part #'))}</th>` : `<th scope="col" style="width:64%">${esc(wo3T(label))}</th>`;
    const body = rows.map(l => {
      const dec = l.customer_decision === 'declined';
      return `<tr class="${dec ? 'is-declined' : ''}"><td>${esc(l.description || '')}${dec ? ` <span class="wo3-tag">${esc(wo3T('declined'))}</span>` : ''}</td>${k === 'part' ? `<td class="wo3-mono wo3-pn">${esc(parts[l.item_id] || '—')}</td>` : ''}
        <td class="wo3-num">${esc(String(Number(l.quantity)))}</td><td class="wo3-num">${wo3Money(l.unit_price)}</td><td class="wo3-num">${wo3Money(Number(l.quantity) * Number(l.unit_price))}</td></tr>`;
    }).join('');
    return `<div class="wo3-kind k-${k}"><table class="wo3-t"><thead><tr>${head}<th scope="col" class="wo3-num" style="width:10%">${esc(wo3T(k === 'labor' ? 'Hours' : 'Qty'))}</th>
      <th scope="col" class="wo3-num" style="width:13%">${esc(wo3T(k === 'labor' ? 'Rate' : 'Price'))}</th><th scope="col" class="wo3-num" style="width:13%">${esc(wo3T('Total'))}</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }).join('');
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status) || (doc && doc.kind === 'invoice' && doc.status !== 'draft');
  const adds = billing && !locked ? `<div class="wo3-adds">${[['labor', '+ Labor'], ['part', '+ Part'], ['fee', '+ Fee'], ['mileage', '+ Mileage'], ['other', '+ Other']]
    .map(([k, l]) => `<button type="button" class="wo3-add k-${k === 'mileage' ? 'fee' : k}" data-wo3add="${k}">${esc(wo3T(l))}</button>`).join('')}</div>` : '';
  const sub = live.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  work.innerHTML = `<div class="wo3-work-head"><h3>${esc(wo3T('The work'))}</h3>${docBadge}<span class="wo3-total wo3-mono">${doc ? wo3Money(sub) : ''}</span></div>
    ${tables || `<p class="wo3-empty">${esc(wo3T(billing ? 'No labor, parts or fees yet. Add them here; they become the estimate and then the invoice.' : 'The office adds labor, parts and fees.'))}</p>`}
    ${adds}`;
  work.querySelectorAll('[data-wo3add]').forEach(b => b.onclick = () => wo3OpenDoc(job));
  wo3Money_(job, doc, lines, billing);
}

async function wo3OpenDoc(job){
  const { data: id, error } = await sb.rpc('wo_document', { p_job: job.id, p_create: true });
  if(error || !id){ if(typeof relayFail === 'function') relayFail(error || { message: 'Could not open the lines.' }, 'Could not open the lines'); return; }
  if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(id));
}

function wo3Money_(job, doc, lines, billing){
  const box = document.getElementById('wo3Money'); if(!box || !billing) return;
  const live = lines.filter(l => l.customer_decision !== 'declined');
  const sumOf = types => live.filter(l => types.includes(l.item_type) && l.card_fee_pct == null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const fees = live.filter(l => l.card_fee_pct != null).reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const isInv = doc && doc.kind === 'invoice';
  const paid = isInv ? Number(doc.amount_paid || 0) + Number(doc.credited_amount || 0) + Number(doc.written_off_amount || 0) : 0;
  const total = doc ? Number(doc.total || 0) : 0, due = isInv ? Math.max(0, total - paid) : total;
  const row = (k, v, cls) => v ? `<div class="wo3-row${cls ? ' ' + cls : ''}"><span>${esc(wo3T(k))}</span><span class="wo3-mono">${v}</span></div>` : '';
  // one main button, by where the job is
  let main = null;
  if(!doc) main = ['estimate', 'Create estimate'];
  else if(isInv && doc.status === 'draft') main = ['open', 'Check and send the invoice'];
  else if(isInv && due > 0.005 && !['void'].includes(doc.status)) main = ['pay', 'Record payment'];
  else if(isInv) main = ['open', 'Open invoice'];
  else if(['complete'].includes(job.status)) main = ['invoice', 'Create invoice'];
  else main = ['open', doc.status === 'draft' ? 'Check and send the estimate' : 'Open estimate'];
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
    if(typeof openEstimateEditor === 'function') await openEstimateEditor(Number(doc.id));
    if(act === 'pay' && typeof focusPaymentForm === 'function') focusPaymentForm(true);
  };
}
