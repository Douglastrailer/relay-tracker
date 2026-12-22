// ============================================================
// Relay v2.65 — one work order, one estimate, one invoice (Douglas 22 Dec 2026: "cant even see the invoice or estimate … dosens of
// estimates for a single work order … one work order , one estimate , one invoice , if something has to be changed during work ,
// they should be edit and should be able to see estimate pdf version same for invoice"; "status automation"; "Run 0119 and build").
// Plan docs/V265-PLAN-2026-12-22.md, pictures design-docs/v265-plan/. Database: 0120.
//  1. the work order's tab "Estimate & invoice": both papers, the real PDF, Change it / PDF / Print / Send;
//  2. the page Estimates & invoices: one row per work order, the paper on the right;
//  3. the work order's status moves by itself (timer, all labor done), with Undo; the switches are in Settings.
// ============================================================
const WD = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const wdMoney = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wdDay = d => { if(!d) return ''; try { return new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'short', day: 'numeric' }); } catch(_){ return ''; } };
const wdOwes = d => Math.max(0, Number(d.total || 0) - Number(d.amount_paid || 0) - Number(d.credited_amount || 0) - Number(d.written_off_amount || 0));
// the one that counts when an old work order has several: with money on it before an empty one, then the newest (as wo_document, 0120)
function wdPick(docs, kind){
  return (docs || []).filter(d => d.kind === kind && d.status !== 'void').sort((a, b) => (Number(b.total) > 0) - (Number(a.total) > 0) || (kind === 'estimate' ? (a.status === 'converted') - (b.status === 'converted') : 0) || b.id - a.id)[0]
    || (kind === 'invoice' ? (docs || []).filter(d => d.kind === kind).sort((a, b) => b.id - a.id)[0] : null) || null;
}
function wdStatus(d, withInvoice){   // [colour, words]
  if(d.kind === 'estimate'){
    if(d.status === 'approved' || (d.status === 'converted' && d.approved_by_name)) return ['ok', 'Approved'];
    if(d.status === 'converted') return withInvoice === false ? ['', 'Not sent'] : ['ok', 'Invoiced'];
    return ({ draft: ['', 'Draft'], sent: ['te', 'Sent'], declined: ['bad', 'Declined'], changes_requested: ['bad', 'Changes asked'] })[d.status] || ['', d.status];
  }
  const s = typeof docStatus === 'function' ? docStatus(d) : ['', d.status];
  return [({ arrived: 'ok', waiting: 'am', overdue: 'bad', cancelled: 'bad' })[s[0]] || '', s[1]];
}
const wdTag = (d) => { const [c, l] = wdStatus(d); return `<span class="wd-t${c ? ' is-' + c : ''}">${esc(WD(l))}</span>`; };

// ---------------- the paper: the PDF the customer gets, drawn in any box ----------------
const wdPdfs = new Map();   // a paper looked at a moment ago shows at once
function wdPdfForget(id){ if(id == null) wdPdfs.clear(); else wdPdfs.delete(Number(id)); }
async function wdBlob(id){
  const c = wdPdfs.get(Number(id)); if(c && Date.now() - c.at < 90000) return c.blob;
  const blob = await fetchInvoicePdfBlob(id);
  if(wdPdfs.size > 15) wdPdfs.delete(wdPdfs.keys().next().value);
  wdPdfs.set(Number(id), { blob, at: Date.now() }); return blob;
}
async function wdPaper(box, id){
  const mine = box.dataset.paper = id + '-' + (wdPaper.n = (wdPaper.n || 0) + 1), on = () => box.isConnected && box.dataset.paper === mine;
  if(!wdPdfs.has(Number(id))) box.innerHTML = `<div class="wd-wait" role="status"><span class="scan-spin"></span>${esc(WD('Getting the document…'))}</div>`;
  try { const blob = await wdBlob(id); if(on()) await renderPdfInto(box, blob, on); }
  catch(e){ if(on()){ box.innerHTML = `<div class="wd-wait"><b>${esc(WD('The document could not be shown here.'))}</b><span class="meta">${esc(e && e.message ? e.message : '')}</span><button type="button" class="ghost-btn" data-again>${esc(WD('Try again'))}</button></div>`; box.querySelector('[data-again]').onclick = () => wdPaper(box, id); } }
}
async function wdFile(btn, d, print){   // PDF = download, or print
  btn.disabled = true;
  try {
    const blob = await wdBlob(d.id), name = (d.doc_number || d.kind + '-' + d.id) + '.pdf';
    if(print) await printPdfBlob(blob, name);
    else { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); }
  } catch(e){ if(typeof relayFail === 'function') relayFail(e, 'The document could not be opened'); }
  btn.disabled = false;
}

// ---------------- 1. the work order's tab ----------------
let wdSel = { job: null, kind: null };
async function wdTab(job){
  const pane = document.querySelector('#roBody [data-wppane="docs"]'); if(!pane || !job) return;
  if(!pane.firstChild) pane.innerHTML = `<div class="wd-wait"><span class="scan-spin"></span>${esc(WD('Loading…'))}</div>`;
  if(typeof wo3Flush === 'function') await wo3Flush();   // what was typed on Work is on the paper
  const { data, error } = await sb.from('invoices').select('id, kind, status, doc_number, total, amount_paid, credited_amount, written_off_amount, due_date, paid_at, sent_at, responded_at, approved_by_name, created_at').eq('job_id', job.id).order('id');
  if(!pane.isConnected) return;
  if(error){ pane.innerHTML = `<div class="form-error">${esc(WD('Could not load the estimate and the invoice.'))} ${esc(error.message || '')}</div>`; return; }
  const est = wdPick(data, 'estimate'), inv = wdPick(data, 'invoice'), liveInv = inv && inv.status !== 'void' ? inv : null, rest = (data || []).filter(d => d !== est && d !== inv);
  if(wdSel.job !== job.id) wdSel = { job: job.id, kind: null };
  const kind = wdSel.kind === 'estimate' && est ? 'estimate' : wdSel.kind === 'invoice' && inv ? 'invoice' : inv ? 'invoice' : est ? 'estimate' : null;
  const d = kind === 'invoice' ? inv : est;
  const closed = job.status === 'cancelled';
  const info = x => x.kind === 'estimate' ? ((x.status === 'approved' || x.status === 'converted') && x.approved_by_name ? WD('Approved by {n} · {d}', { n: x.approved_by_name, d: wdDay(x.responded_at) }) : x.status === 'sent' ? WD('Sent {d}', { d: wdDay(x.sent_at) }) : '')
    : x.status === 'paid' ? WD('Paid {d}', { d: wdDay(x.paid_at) }) : ['unpaid', 'sent'].includes(x.status) ? WD('Owes {m}', { m: wdMoney(wdOwes(x)) }) + (x.due_date ? ' · ' + WD('due {d}', { d: wdDay(x.due_date) }) : '') : '';
  const card = (x, k, label, none) => x ? `<button type="button" class="wd-card${k === kind ? ' is-on' : ''}" data-wdkind="${k}" aria-pressed="${k === kind}"><span class="wd-l">${esc(WD(label))}</span><b class="wd-no">${esc(x.doc_number || '#' + x.id)}</b>${wdTag(x)}<span class="wd-i">${esc(info(x))}</span><b class="wd-sum">${wdMoney(x.total)}</b></button>` : none;
  const make = est && !liveInv && !closed && est.status !== 'declined';
  pane.innerHTML = `<div class="wd-two">
      ${card(est, 'estimate', 'Estimate', `<div class="wd-card is-none"><span class="wd-l">${esc(WD('Estimate'))}</span><b class="wd-no">${esc(WD('Not made yet'))}</b>${closed || liveInv ? '' : `<button type="button" class="ghost-btn" id="wdAddWork">${esc(WD('Add the work'))}</button>`}</div>`)}
      ${inv && !(inv.status === 'void' && make) ? card(inv, 'invoice', 'Invoice') : `<div class="wd-card is-none"><span class="wd-l">${esc(WD('Invoice'))}</span><b class="wd-no">${esc(WD('Not made yet'))}</b>${make ? `<button type="button" class="wd-pri" id="wdMake">${esc(WD('Make the invoice'))}</button>` : ''}</div>`}</div>
    ${d ? `<div class="wd-gray"><div class="wd-bar"><b>${esc(WD('What the customer sees'))}</b><span class="wd-sp"></span>
        ${wdCanChange(d, liveInv, closed) ? `<button type="button" class="ghost-btn" id="wdChange">✎ ${esc(WD('Change it'))}</button>` : ''}
        <button type="button" class="ghost-btn" id="wdPdf">⤓ ${esc(WD('PDF'))}</button><button type="button" class="ghost-btn" id="wdPrint">⎙ ${esc(WD('Print'))}</button>
        ${d.kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) ? `<button type="button" class="ghost-btn" id="wdPay">${esc(WD('Record payment'))}</button>` : ''}
        ${wdCanSend(d) && !closed ? `<button type="button" class="wd-pri" id="wdSend">➤ ${esc(WD('Send'))}</button>` : ''}</div>
      ${wdWhy(d, liveInv) ? `<p class="wd-note">${esc(wdWhy(d, liveInv))}</p>` : ''}<div class="wd-paper" id="wdPaper"></div></div>`
      : `<div class="wd-gray wd-empty">${esc(WD('Add labor and parts on the Work tab: the estimate is made from them.'))}</div>`}
    ${rest.length ? `<details class="wd-rest"><summary>${esc(WD('Older documents on this work order: {n}', { n: rest.length }))}</summary>${rest.map(x => `<div class="wd-r"><span class="wd-no">${esc(x.doc_number || '#' + x.id)}</span>${wdTag(x)}<b>${wdMoney(x.total)}</b><span class="wd-sp"></span><button type="button" class="wo3-lnk" data-wdold="${x.id}">${esc(WD('View the PDF'))}</button>${x.status === 'draft' ? `<button type="button" class="wo3-lnk is-del" data-wddel="${x.id}">${esc(WD('Move to Trash'))}</button>` : ''}</div>`).join('')}</details>` : ''}`;
  const on = (id, f) => { const b = pane.querySelector('#' + id); if(b) b.onclick = () => f(b); };
  pane.querySelectorAll('[data-wdkind]').forEach(b => b.onclick = () => { if(b.dataset.wdkind === kind) return; wdSel.kind = b.dataset.wdkind; wdTab(job); });
  on('wdAddWork', () => inv ? newEstimateForJob(job) : wpTab('work'));
  on('wdMake', async () => { wdSel.kind = null; wdPdfForget(); await wo3Convert(job); });
  on('wdChange', () => wdChange(job, d)); on('wdPdf', b => wdFile(b, d)); on('wdPrint', b => wdFile(b, d, true));
  on('wdPay', () => wo3PayWindow(job, Number(d.id)));
  on('wdSend', () => wdSend(d, job, () => openRepairOrder(job.id)));
  pane.querySelectorAll('[data-wdold]').forEach(b => b.onclick = () => viewInvoicePdfInApp(Number(b.dataset.wdold)));
  pane.querySelectorAll('[data-wddel]').forEach(b => b.onclick = async () => { const x = rest.find(r => r.id === Number(b.dataset.wddel)); if(await deleteDocument(x.id, x) !== false) openRepairOrder(job.id); });
  if(d){ const key = [d.id, d.status, d.total].join(); if(wdTab.key !== key){ wdPdfForget(d.id); wdTab.key = key; } wdPaper(pane.querySelector('#wdPaper'), d.id); }
}
const wdCanSend = d => d.kind === 'invoice' ? !['void', 'paid'].includes(d.status) : !['converted', 'approved', 'declined'].includes(d.status);
const wdCanChange = (d, liveInv, closed) => !closed && (d.kind === 'invoice' ? !['paid', 'void'].includes(d.status) : !liveInv);
function wdWhy(d, liveInv){
  if(d.kind === 'estimate' && liveInv) return WD('This estimate became the invoice. Changes are made on the invoice.');
  if(d.kind === 'invoice' && d.status === 'paid') return WD('This invoice is paid and closed. To correct it, make a credit note.');
  if(d.kind === 'estimate' && d.status === 'declined') return WD('The customer declined it. Press Change it, then send it again.');
  return '';
}
// the last typing is saved first; the window itself opens at once
function wdSend(d, job, done){
  const live = typeof wo3W === 'object' && wo3W && wo3W.doc && Number(wo3W.doc.id) === Number(d.id);
  if(live) return wo3Send();
  return relaySendDoc(Number(d.id), { have: { doc: Object.assign({}, d) }, onDone: done });
}
// "Change it": always the same paper, never a second one
async function wdChange(job, d){
  if(!d) return wpTab('work');
  if(!job || !job.id) return openEstimateEditor(Number(d.id));   // a counter sale has no work order
  if(d.kind === 'invoice' && d.status === 'paid'){ relayNotice(WD('This invoice is paid and closed. To correct it, make a credit note.'), { kind: 'info' }); return; }
  wdPdfForget(d.id); wdTab.key = null;
  if(d.kind === 'estimate' && ['sent', 'approved', 'declined'].includes(d.status)){
    if(!(await relayConfirm({ title: WD('Change the estimate?'), message: WD(d.status === 'approved' ? 'The same estimate opens for changes. The customer approves it again after you send it.' : 'The same estimate opens for changes. The link the customer has stops working until you send it again.'), confirmText: WD('Change it') }))) return;
    const { error } = await sb.rpc('revise_estimate', { p_invoice: Number(d.id) });
    if(error){ relayFail(error, 'Could not open it for changes'); return; }
    if(typeof notifyKick === 'function') notifyKick();
  }
  if(d.kind === 'invoice' && d.status !== 'draft'){
    const { data: many } = await sb.from('invoice_items').select('id, invoice_unit_id').eq('invoice_id', d.id);
    if((many || []).some(l => l.invoice_unit_id)) return openEstimateEditor(Number(d.id));   // several trailers on one invoice: its own editor
    wo3Unlock = Number(d.id);
  }
  await openRepairOrder(job.id); if(typeof wpWrap === 'function' && wpWrap()) wpTab('work');
  if(d.status !== 'draft') recordsToast(WD(d.kind === 'invoice' ? 'Change the lines here. It stays the same invoice.' : 'Change the lines here, then send it again.'));
}

// ---------------- 2. the page Estimates & invoices ----------------
const WD_TABS = [['all', 'All'], ['approval', 'Waiting for approval'], ['approved', 'Approved, not invoiced'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue'], ['paid', 'Paid']];
const WD_OLD = { estimates: 'approval', invoices: 'all', paidmonth: 'paid' };   // buttons elsewhere that open the page on an older tab
const wdL = { rows: [], sel: null, kind: null, off: false, seq: 0, count: 0 };
const wdWide = () => typeof innerWidth === 'number' && innerWidth >= 1200;
// false = this database (or this person) does not have the new list: docs.js draws the old table
async function wdPage(mode){
  const old = document.querySelector('#shop-invoices .cw-wrap'); if(!old || wdL.off) return false;
  if(WD_OLD[docState.tab]) docState.tab = WD_OLD[docState.tab];
  const quiet = mode === 'quiet', more = mode === false, my = ++wdL.seq, size = quiet ? Math.max(25, wdL.rows.length) : 25;
  const root = document.getElementById('wdPage');
  if(root && mode === true) root.classList.add('is-busy');
  const { data, error } = await sb.rpc('wo_docs_page', { p_tab: docState.tab, p_search: docState.q || null, p_from: docState.from ? docYmd(docState.from) : null, p_to: docState.to ? docYmd(docState.to) : null, p_offset: more ? wdL.rows.length : 0, p_limit: size });
  if(my !== wdL.seq) return true;
  if(!root && (error || !data || !Array.isArray(data.rows))){ wdL.off = true; return false; }
  if(root) root.classList.remove('is-busy');
  if(error || !data){ if(!quiet) root.querySelector('tbody').innerHTML = `<tr><td colspan="5"><div class="form-error">${esc(WD('Estimates and invoices couldn\'t be loaded.'))} ${esc((error && error.message) || '')}</div></td></tr>`; return true; }
  wdL.rows = more ? wdL.rows.concat(data.rows) : data.rows; wdL.count = Number(data.count || 0); wdL.tabs = data.tabs || {};
  wdBuild(old); wdDraw(quiet);
  return true;
}
function wdBuild(old){
  if(document.getElementById('wdPage')) return;
  const panel = document.getElementById('shop-invoices'); panel.classList.add('wd-on');
  ['docCards', 'docLoadMore'].forEach(id => { const e = document.getElementById(id); if(e) e.classList.add('wd-hide'); }); old.classList.add('wd-hide');
  const tabs = document.getElementById('docTabs'); if(tabs){ tabs.classList.add('wd-hide'); const h = tabs.previousElementSibling; if(h && h.classList.contains('df-h')) h.classList.add('wd-hide'); }
  old.insertAdjacentHTML('beforebegin', `<div id="wdPage" class="wd-page"><div class="wd-list"><div class="wd-tablebox"><table class="wd-table"><thead><tr>${['Work order', 'Customer', 'Estimate', 'Invoice'].map(h => `<th>${esc(WD(h))}</th>`).join('')}<th class="num">${esc(WD('Total'))}</th></tr></thead><tbody></tbody></table></div><button type="button" class="ghost-btn hidden" id="wdMoreBtn"></button></div><aside class="wd-side" id="wdSide" aria-label="${esc(WD('What the customer sees'))}"></aside></div>`);
  const nav = document.createElement('div'); nav.id = 'wdTabs'; nav.className = 'pg-tabs wd-tabs'; nav.setAttribute('role', 'tablist');
  panel.querySelector('.fd-bar').insertAdjacentElement('beforebegin', nav);
  nav.onclick = e => { const b = e.target.closest('[data-wdtab]'); if(!b) return; docState.tab = b.dataset.wdtab; wdL.sel = null; refreshDocsTable(true); };
  const root = document.getElementById('wdPage'), body = root.querySelector('tbody');
  root.querySelector('#wdMoreBtn').onclick = () => refreshDocsTable(false);
  body.onclick = e => { const tr = e.target.closest('[data-wdrow]'); if(!tr) return; const r = wdL.rows.find(x => x.key === tr.dataset.wdrow); if(!r) return;
    if(e.target.closest('[data-wdwo]')) return wdOpen(r, 'work');
    const c = e.target.closest('[data-wdk]'); wdL.sel = r.key; wdL.kind = c ? c.dataset.wdk : null;
    if(!wdWide()) return r.job_id ? wdOpen(r, 'docs', wdL.kind) : viewInvoicePdfInApp(Number((r.inv || r.est).id));
    wdDraw(); };
  body.onkeydown = e => { if(e.key === 'Enter' && e.target.dataset.wdrow) e.target.click(); };
}
async function wdOpen(r, tab, kind){
  if(!r.job_id) return openEstimateEditor(Number((r.inv || r.est).id));
  wdSel = { job: r.job_id, kind: kind || null };
  await openRepairOrder(r.job_id); if(typeof wpWrap === 'function' && wpWrap()) wpTab(tab);
}
function wdDraw(quiet){
  const root = document.getElementById('wdPage'); if(!root) return;
  const t = wdL.tabs || {};
  document.getElementById('wdTabs').innerHTML = WD_TABS.map(([k, l]) => `<button type="button" role="tab" data-wdtab="${k}" class="${docState.tab === k ? 'is-on' : ''}" aria-selected="${docState.tab === k}">${esc(WD(l))}<i>${Number(t[k] || 0)}</i></button>`).join('');
  const sum = document.getElementById('docSummary'); if(sum) sum.textContent = Number(t.unpaid_sum) > 0 ? WD('Owed to you: {m}', { m: wdMoney(t.unpaid_sum) }) + (Number(t.overdue_sum) > 0 ? ' · ' + WD('overdue: {m}', { m: wdMoney(t.overdue_sum) }) : '') : '';
  const act = document.getElementById('docActive'), dl = typeof fdLabel === 'function' ? fdLabel(docState) : ''; if(act) act.innerHTML = dl ? `<button type="button" class="fd-active-chip" data-docdate="1">${esc(WD('Date'))}: ${esc(dl)} <span aria-hidden="true">✕</span></button>` : '';
  if(!wdL.rows.some(r => r.key === wdL.sel)){ wdL.sel = wdL.rows.length ? wdL.rows[0].key : null; wdL.kind = null; }
  const cell = (d, k, none) => d ? `<td data-wdk="${k}"><span class="wd-no">${esc(d.doc_number || '#' + d.id)}</span>${wdTag(Object.assign({ approved_by_name: d.by }, d))}</td>` : `<td class="wd-none">${esc(none)}</td>`;
  root.querySelector('tbody').innerHTML = wdL.rows.map(r => { const total = r.inv && r.inv.status !== 'void' ? r.inv.total : r.est ? r.est.total : r.inv.total;
    return `<tr data-wdrow="${esc(r.key)}" tabindex="0" class="${r.key === wdL.sel && wdWide() ? 'is-on' : ''}"><td>${r.job_id ? `<button type="button" class="wo3-lnk wd-no" data-wdwo="1" title="${esc(WD('Open the work order'))}">${esc(r.ro_number || '#' + r.job_id)}</button>` : `<b>${esc(WD(r.counter_sale ? 'Counter sale' : 'No work order'))}</b>`}<small>${esc(wdDay(r.day))}</small></td>
      <td><b>${esc(r.customer || '')}</b><small>${esc(r.unit || '')}</small></td>${cell(r.est, 'estimate', '—')}${cell(r.inv, 'invoice', WD('Not made yet'))}
      <td class="num"><b>${wdMoney(total)}</b>${Number(r.owes) > 0 && Number(r.owes) < Number(total) ? `<small class="is-owes">${esc(WD('Owes {m}', { m: wdMoney(r.owes) }))}</small>` : ''}${Number(r.more) > 0 ? `<small>${esc(WD('+ {n} older', { n: r.more }))}</small>` : ''}</td></tr>`; }).join('')
    || `<tr><td colspan="5"><div class="empty-note">${docState.q || docState.from || docState.to || docState.tab !== 'all' ? `${esc(WD('Nothing here.'))} <button type="button" class="link" data-docclear>${esc(WD('Clear the filters'))}</button>` : esc(WD('No estimates or invoices yet. They are made from a work order.'))}</div></td></tr>`;
  const b = document.getElementById('wdMoreBtn'), left = Math.max(0, wdL.count - wdL.rows.length); b.classList.toggle('hidden', !left); b.textContent = WD('Load more ({n} left)', { n: left });
  if(wdWide()) wdSide(quiet);
}
function wdSide(quiet){
  const box = document.getElementById('wdSide'), r = wdL.rows.find(x => x.key === wdL.sel); if(!box) return;
  if(!r){ box.innerHTML = ''; box.dataset.key = ''; return; }
  const kind = wdL.kind && (wdL.kind === 'invoice' ? r.inv : r.est) ? wdL.kind : r.inv && r.inv.status !== 'void' ? 'invoice' : r.est ? 'estimate' : 'invoice', d = kind === 'invoice' ? r.inv : r.est;
  const key = [d.id, d.status, d.total, d.amount_paid, !!r.est, !!r.inv].join(); if(quiet && box.dataset.key === key) return; box.dataset.key = key;   // a background refresh does not redraw the same paper
  const live = r.inv && r.inv.status !== 'void', seg = (k, l, x) => `<button type="button" data-wdseg="${k}" class="${k === kind ? 'is-on' : ''}" aria-pressed="${k === kind}"${x ? '' : ' disabled'}>${esc(WD(l))}</button>`;
  const del = (typeof canDeleteDocs !== 'function' || canDeleteDocs()) && !(Number(d.credited_amount) > 0);
  box.innerHTML = `<div class="wd-bar"><div class="wd-seg">${seg('estimate', 'Estimate', r.est)}${seg('invoice', 'Invoice', r.inv)}</div><span class="wd-sp"></span>
      <button type="button" class="ghost-btn" id="wdlPdf" title="${esc(WD('PDF'))}" aria-label="${esc(WD('PDF'))}">⤓</button><button type="button" class="ghost-btn" id="wdlPrint" title="${esc(WD('Print'))}" aria-label="${esc(WD('Print'))}">⎙</button>
      ${wdCanSend(d) ? `<button type="button" class="wd-pri" id="wdlSend">➤ ${esc(WD('Send'))}</button>` : ''}</div>
    <div class="wd-foot">${r.job_id ? `<button type="button" class="ghost-btn" id="wdlOpen">${esc(WD('Open {n}', { n: r.ro_number || '#' + r.job_id }))}</button>` : `<button type="button" class="ghost-btn" id="wdlOpen">${esc(WD('Open'))}</button>`}<span class="wd-sp"></span>
      ${kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) ? `<button type="button" class="wd-pri" id="wdlPay">${esc(WD('Record payment'))}</button>` : ''}${r.job_id && r.est && !live && r.est.status === 'approved' ? `<button type="button" class="wd-pri" id="wdlMake">${esc(WD('Make the invoice'))}</button>` : ''}
      <details class="row-more"><summary class="ghost-btn" aria-label="${esc(WD('More actions'))}">⋯</summary><div class="row-menu">${r.job_id && !(kind === 'estimate' && live) && !['paid', 'void'].includes(d.status) || !r.job_id ? `<button type="button" class="text-btn" id="wdlChange">${esc(WD('Change it'))}</button>` : ''}${kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) ? `<button type="button" class="text-btn" id="wdlPaid">${esc(WD('Mark paid'))}</button>` : ''}${del ? `<button type="button" class="text-btn danger" id="wdlDel">${esc(WD('Move to Trash'))}</button>` : ''}</div></details></div>
    <div class="wd-paper" id="wdlPaper"></div>`;
  const on = (id, f) => { const b = box.querySelector('#' + id); if(b) b.onclick = () => { const m = b.closest('details'); if(m) m.open = false; f(b); }; }, again = () => { wdPdfForget(d.id); box.dataset.key = ''; refreshDocsTable('quiet'); };
  const doc = Object.assign({ customer_name: r.customer, unit_number: r.unit }, d), job = r.job_id ? { id: r.job_id } : null;
  box.querySelectorAll('[data-wdseg]').forEach(b => b.onclick = () => { wdL.kind = b.dataset.wdseg; wdSide(); });
  on('wdlPdf', b => wdFile(b, d)); on('wdlPrint', b => wdFile(b, d, true)); on('wdlSend', () => relaySendDoc(Number(d.id), { have: { doc }, onDone: again }));
  on('wdlChange', () => wdChange(job, d)); on('wdlOpen', () => wdOpen(r, 'docs', kind));
  on('wdlPay', () => wo3PayWindow(job || {}, Number(d.id), again)); on('wdlMake', () => wdOpen(r, 'docs', 'estimate'));
  on('wdlPaid', async () => { await markInvoicePaid(Number(d.id)); again(); });
  on('wdlDel', async () => { if(await deleteDocument(d.id, doc) !== false){ wdL.sel = null; again(); } });
  wdPaper(box.querySelector('#wdlPaper'), d.id);
}

// ---------------- 3. the status moves by itself ----------------
// after a labor timer or a line's status changed (wo6.js): the database moved it (timer), or is asked to (all labor done)
async function wdAuto(job, action){
  if(!job || !['start', 'complete'].includes(action)) return;
  const was = job.status, W = typeof wo3W === 'object' ? wo3W : null, hadInv = !!(W && W.doc && W.doc.kind === 'invoice');
  let to = null;
  if(action === 'start'){
    const { data } = await sb.from('jobs').select('status').eq('id', job.id).maybeSingle(); if(!data || data.status === was || data.status !== 'repairing') return; to = 'repairing';
  } else {
    if(W && W.lines.some(l => l.item_type === 'labor' && l.customer_decision !== 'declined' && (l.description || '').trim() && l.line_status !== 'complete')) return;
    if(typeof wo3Flush === 'function') await wo3Flush();
    const { data, error } = await sb.rpc('wo_auto_done', { p_job: job.id }); if(error || !data) return;
    if(!data.moved){ if(data.why && typeof recordsToast === 'function') recordsToast(WD('All labor is done, but the status stayed: {w}', { w: data.why })); return; }
    to = 'complete';
  }
  if(typeof notifyKick === 'function') notifyKick();
  const no = job.ro_number || '#' + job.id;
  undoToast('✓ ' + (to === 'complete' ? WD('{n} moved to Work completed: all labor is done', { n: no }) : WD('{n} moved to In progress: the timer started', { n: no })), async () => {
    const { error } = await sb.from('jobs').update({ status: was, updated_at: new Date().toISOString() }).eq('id', job.id); if(error) return error.message;
    if(to === 'complete' && !hadInv){   // the draft invoice Relay made a moment ago goes back into the estimate
      const { data: id } = await sb.rpc('wo_document', { p_job: job.id, p_create: false });
      const { data: d } = id ? await sb.from('invoices').select('id, kind, status').eq('id', id).maybeSingle() : { data: null };
      if(d && d.kind === 'invoice' && d.status === 'draft'){ await sb.rpc('wo_unconvert', { p_invoice: Number(d.id), p_reason: null }); await sb.from('jobs').update({ status: was }).eq('id', job.id); }
    }
    wdShown(job.id);
  });
  wdShown(job.id);
}
function wdShown(id){
  const ro = document.getElementById('roModal'); if(ro && !ro.classList.contains('hidden') && typeof roCurrentJob === 'object' && roCurrentJob && roCurrentJob.id === id) openRepairOrder(id);
  if(typeof refreshCurrentView === 'function') refreshCurrentView();
}
const WD_RULES = [['sent', 'The estimate is sent', 'Estimate · waiting for approval'], ['approved', 'The customer approves', 'Approved'], ['timer', 'A technician starts the timer', 'In progress'],
  ['done', 'Every labor line is marked Complete', 'Work completed'], ['invoiced', 'The invoice is sent', 'Invoiced'], ['paid', 'The invoice is fully paid', 'Paid · closed']];
async function wdSettings(){
  const box = document.getElementById('woStatusBox'); if(!box || !session || !session.orgId) return;
  const { data, error } = await sb.rpc('wo_auto_get');
  if(error || !data || typeof data !== 'object'){ box.innerHTML = `<div class="section-head"><h2>${esc(WD('Work order status'))}</h2></div><p class="meta">${esc(WD('This could not be loaded. Try again in a moment.'))}</p>`; return; }
  box.innerHTML = `<div class="section-head"><h2>${esc(WD('Work order status'))}</h2></div><p class="meta wd-setp">${esc(WD('Relay moves the work order by itself. You can always change the status by hand.'))}</p>
    <div class="card wd-rules">${WD_RULES.map(([k, a, b]) => `<label class="wd-rule"><b>${esc(WD(a))}</b><span aria-hidden="true">→</span><span><span class="wd-t is-te">${esc(WD(b))}</span></span><input type="checkbox" role="switch" class="wd-sw" data-wdrule="${k}"${data[k] === false ? '' : ' checked'} aria-label="${esc(WD(a) + ' → ' + WD(b))}"></label>`).join('')}</div>
    <p class="meta">${esc(WD('When a timer or finished labor moves a work order, a message says so, with Undo.'))}</p>`;
  box.querySelectorAll('[data-wdrule]').forEach(i => i.onchange = async () => { i.disabled = true; const { error: e } = await sb.rpc('wo_auto_set', { p_key: i.dataset.wdrule, p_on: i.checked }); i.disabled = false;
    if(e){ i.checked = !i.checked; relayFail(e, 'Could not save'); return; } recordsToast(WD('Saved')); });
}
document.querySelectorAll('.dash-tab[data-target="shop-billing"]').forEach(t => t.addEventListener('click', wdSettings));
document.addEventListener('click', e => { if(e.target.closest && e.target.closest('[data-settab="status"]')) wdSettings(); });
