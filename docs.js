// ============================================================
// RelayFleet — Estimates & invoices: tabs, search and the date finder, as a table (25 at a time)
// instead of one long list. "+ New invoice" opens the old form in the blurred sheet.
// ============================================================
const DOC_TABS = [['all', 'All'], ['estimates', 'Estimates'], ['invoices', 'Invoices'], ['unpaid', 'Unpaid'], ['paid', 'Paid']];
const docState = { tab: 'all', from: null, to: null, q: '', offset: 0, seq: 0, fromSearch: false, byId: {} };
let docWired = false, docMark = () => {};
function docStatus(d){
  if(d.status === 'void') return ['cancelled', 'Void'];
  if(d.kind === 'estimate') return ({ draft: ['pending', 'Draft'], sent: ['waiting', 'Sent'], approved: ['arrived', 'Approved'], declined: ['cancelled', 'Declined'], changes_requested: ['waiting', 'Changes requested'], converted: ['arrived', 'Invoiced'] })[d.status] || ['pending', d.status];
  if(d.status === 'paid') return ['arrived', Number(d.written_off_amount) > 0 ? 'Written off' : Number(d.amount_paid) > 0 || !(Number(d.credited_amount) > 0) ? 'Paid' : 'Credited'];
  const partly = Number(d.amount_paid) > 0 || Number(d.credited_amount) > 0;
  if(d.status === 'draft') return ['pending', 'Draft'];
  return d.due_date && new Date(d.due_date + 'T23:59:59') < new Date() ? ['overdue', 'Overdue'] : ['waiting', partly ? 'Partly paid' : 'Unpaid'];
}
// a local day as YYYY-MM-DD (the date finder gives local midnights)
function docYmd(dt){ return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function docDateLabel(d){
  const ymd = d.invoice_date || String(d.created_at || '').slice(0, 10);
  return new Date(ymd + 'T12:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function docRowHtml(d){
  const [cls, label] = docStatus(d);
  docState.byId[d.id] = d;
  const billing = typeof can !== 'function' || can('billing');
  const menu = (d.kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) ? `<button type="button" class="text-btn doc-pay" data-id="${d.id}">Record payment</button><button type="button" class="text-btn doc-paid" data-id="${d.id}">Mark paid</button>` : '')
    + (d.kind === 'invoice' && d.status === 'draft' && billing ? `<button type="button" class="text-btn doc-pay" data-id="${d.id}" data-draft="1">Record payment</button>` : '')   // v2.39: a draft can take a payment (it is finalized, not emailed)
    + `<button type="button" class="text-btn doc-print" data-id="${d.id}">Print</button>`
    + (billing && (typeof canDeleteDocs !== 'function' || canDeleteDocs()) && !(Number(d.credited_amount) > 0) ? `<button type="button" class="text-btn danger doc-del" data-id="${d.id}">${d.status === 'draft' ? 'Delete draft' : 'Delete…'}</button>` : '');
  const d2 = !!(window.relayDesign && window.relayDesign.on);
  const menuAll = d2 ? `<button type="button" class="text-btn doc-pdf" data-id="${d.id}">PDF</button>` + menu : menu;
  return `<tr class="cw-row doc-row" data-id="${d.id}" tabindex="0" title="Open">
    <td><span class="doc-kind-tag">${d.kind === 'estimate' ? 'EST' : 'INV'}</span> <b class="mono">${cwEsc(d.doc_number || '#' + d.id)}</b>${d.counter_sale ? ` <span class="doc-sale-tag">${cwEsc(relayFmt('Counter sale'))}</span>` : ''}</td>
    <td><b>${cwEsc(d.customer_name)}</b>${d.unit_number ? `<div class="meta">Unit ${cwEsc(d.unit_number)}</div>` : ''}</td>
    <td>${cwEsc(docDateLabel(d))}${d.kind === 'invoice' && d.status === 'paid' && d.paid_at ? `<div class="meta">paid ${cwEsc(new Date(d.paid_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</div>` : ''}</td>
    <td><span class="badge ${cls}"><span class="bd"></span>${cwEsc(label)}</span></td>
    <td class="num"><b${d.status === 'void' ? ' class="is-void-amt"' : ''}>${fdMoney(d.total)}</b>${d.kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) && (Number(d.amount_paid) > 0 || Number(d.credited_amount) > 0) ? `<div class="meta doc-owes">Owes ${fdMoney(Math.max(0, Number(d.total) - Number(d.amount_paid || 0) - Number(d.credited_amount || 0) - Number(d.written_off_amount || 0)))}</div>` : ''}</td>
    <td class="cw-acts">${d2 ? '' : `<button type="button" class="text-btn doc-pdf" data-id="${d.id}">PDF</button>`}${menuAll ? `<details class="row-more"><summary aria-label="More actions">${d2 ? '⋯' : 'More'}</summary><div class="row-menu">${menuAll}</div></details>` : ''}</td></tr>`;
}
function docTabsHtml(){ return DOC_TABS.map(([k, l]) => `<button type="button" class="fleet-tab${docState.tab === k ? ' active' : ''}" data-doctab="${k}" aria-pressed="${docState.tab === k}">${l}</button>`).join(''); }
// mode: true = a fresh search (shows "Loading…"), false = add the next page, 'quiet' = a background refresh that keeps
// the same tab, search and number of rows, never flashes, and never replaces a good table with an error
async function refreshDocsTable(mode){
  const body = document.getElementById('invoiceList'); if(!body) return;
  if(!docWired && document.getElementById('docTabs')) return initDocsTable();   // however the table is first drawn, connect its tabs, search, buttons and row clicks first
  if(mode === undefined) mode = true;
  if(typeof wdPage === 'function' && await wdPage(mode)) return;   // v2.65: one row per work order, the paper on the right (wodocs.js); false = the old table
  const quiet = mode === 'quiet', reset = mode === true || quiet;
  const startAt = reset ? 0 : docState.offset, size = quiet ? Math.max(FIND_PAGE, docState.offset) : FIND_PAGE;
  const mySeq = ++docState.seq;
  if(mode === true){ docState.offset = 0; body.innerHTML = skelTableRows(6, 6); }
  let q = sb.from('invoices').select('id, doc_number, job_id, kind, status, counter_sale, customer_name, unit_number, created_at, invoice_date, paid_at, due_date, total, amount_paid, credited_amount, written_off_amount', { count: 'exact' }).eq('org_id', session.orgId);
  if(docState.tab === 'estimates') q = q.eq('kind', 'estimate');
  else if(docState.tab === 'invoices') q = q.eq('kind', 'invoice');
  else if(docState.tab === 'unpaid') q = q.eq('kind', 'invoice').in('status', ['unpaid', 'sent']);
  else if(docState.tab === 'paid') q = q.eq('kind', 'invoice').eq('status', 'paid');
  else if(docState.tab === 'overdue') q = q.eq('kind', 'invoice').in('status', ['unpaid', 'sent']).lt('due_date', docYmd(new Date()));
  else if(docState.tab === 'paidmonth') q = q.eq('kind', 'invoice').eq('status', 'paid').gte('paid_at', docYmd(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  // the date finder works on the date printed on the document (v2 feature 1), not the day it was typed in
  if(docState.from) q = q.gte('invoice_date', docYmd(docState.from));
  if(docState.to) q = q.lt('invoice_date', docYmd(docState.to));
  const s = docState.q.replace(/[,()%*\\]/g, ' ').trim();
  if(s) q = q.or(`doc_number.ilike.%${s}%,customer_name.ilike.%${s}%,unit_number.ilike.%${s}%`);
  const { data, error, count } = await q.order('invoice_date', { ascending: false }).order('created_at', { ascending: false }).range(startAt, startAt + size - 1);
  if(mySeq !== docState.seq) return;
  const more = document.getElementById('docLoadMore'), sum = document.getElementById('docSummary');
  if(error && quiet && body.querySelector('.doc-row')){ console.error('refreshDocsTable', error); return; }   // a failed background refresh keeps a good table on screen (with nothing on screen, the error is shown)
  if(error){ body.innerHTML = `<tr><td colspan="6"><div class="form-error">Estimates and invoices couldn't be loaded: ${cwEsc(error.message)}</div></td></tr>`; if(more) more.classList.add('hidden'); return; }   // an error never looks like an empty list
  const rows = data || [];
  if(reset) body.innerHTML = '';
  if(!rows.length && reset) body.innerHTML = `<tr><td colspan="6"><div class="empty-note">${docState.q || docState.from || docState.to || docState.tab !== 'all' ? 'Nothing matches. <button type="button" class="link" data-docclear>Clear the filters</button>' : 'No estimates or invoices yet. Create one from a work order, or use + New invoice.'}</div></td></tr>`;
  else body.insertAdjacentHTML('beforeend', rows.map(docRowHtml).join(''));
  docState.offset = startAt + rows.length;
  const total = count == null ? docState.offset : count, left = Math.max(0, total - docState.offset);
  if(more){ more.classList.toggle('hidden', left === 0); more.textContent = `Load more (${left} left)`; }
  if(sum) sum.textContent = total ? `${total} document${total === 1 ? '' : 's'}${fdLabel(docState) ? ' · ' + fdLabel(docState) : ''}` : '';
  if(window.relayDesign && window.relayDesign.on) docCards();
  const act = document.getElementById('docActive'); if(act && window.relayDesign && window.relayDesign.on){
    const tag = (k, l) => `<button type="button" class="fd-active-chip" data-${k}="1">${l} <span aria-hidden="true">✕</span></button>`;
    const tl = DOC_TAB_LABEL[docState.tab];
    act.innerHTML = (tl ? tag('doctag', cwEsc(tl)) : '') + (fdLabel(docState) ? tag('docdate', 'Date: ' + cwEsc(fdLabel(docState))) : '');
  } else if(act) act.innerHTML = fdLabel(docState) ? `<button type="button" class="fd-active-chip" data-docdate="1">Date: ${cwEsc(fdLabel(docState))} <span aria-hidden="true">✕</span></button>` : '';
}
const DOC_TAB_LABEL = { estimates: 'Estimates', invoices: 'Invoices', unpaid: 'Unpaid', paid: 'Paid', overdue: 'Overdue', paidmonth: 'Paid this month' };
// Design 2: three summary cards (Unpaid, Overdue, Paid this month) that filter the table when clicked
async function docCards(){
  const box = document.getElementById('docCards'); if(!box) return;
  const today = docYmd(new Date()), mStart = docYmd(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [u, p] = await Promise.all([
    sb.from('invoices').select('total, amount_paid, credited_amount, written_off_amount, due_date').eq('org_id', session.orgId).eq('kind', 'invoice').in('status', ['unpaid', 'sent']).limit(2000),
    sb.from('invoices').select('total').eq('org_id', session.orgId).eq('kind', 'invoice').eq('status', 'paid').gte('paid_at', mStart).limit(2000)]);
  const owes = r => Math.max(0, Number(r.total) - Number(r.amount_paid || 0) - Number(r.credited_amount || 0) - Number(r.written_off_amount || 0));
  const un = u.data || [], od = un.filter(r => r.due_date && r.due_date < today), pd = p.data || [];
  const sum = (a, f) => a.reduce((t, r) => t + f(r), 0);
  const card = (k, label, n, amt, cls) => `<button type="button" class="doc-card ${cls}${docState.tab === k ? ' on' : ''}" data-doccard="${k}"><span class="dc-l">${label}</span><b class="dc-v">${fdMoney(amt)}</b><span class="dc-n">${n} invoice${n === 1 ? '' : 's'}</span></button>`;
  box.innerHTML = card('unpaid', 'Unpaid', un.length, sum(un, owes), '') + card('overdue', 'Overdue', od.length, sum(od, owes), 'bad') + card('paidmonth', 'Paid this month', pd.length, sum(pd, r => Number(r.total)), 'good');
}
function docNewClose(){ const b = document.getElementById('docNewBox'); if(b) b.classList.add('hidden'); }
// Design 2: cards on top, one search, ONE Filters menu (type + date) with removable tags below
function docLayout2(tabs){
  if(document.getElementById('docCards')) return;
  const bar = document.querySelector('#shop-invoices .fd-bar'), dates = document.getElementById('docDates'), act = document.getElementById('docActive');
  const cards = document.createElement('div'); cards.id = 'docCards'; cards.className = 'doc-cards'; bar.parentNode.insertBefore(cards, bar);
  const det = document.createElement('details'); det.className = 'doc-filters';
  det.innerHTML = '<summary>Filters</summary><div class="doc-filters-pop"><div class="df-h">Show</div></div>';
  const pop = det.querySelector('.doc-filters-pop'); pop.appendChild(tabs); const h = document.createElement('div'); h.className = 'df-h'; h.textContent = 'Date'; pop.appendChild(h); pop.appendChild(dates);
  bar.appendChild(det);
  bar.parentNode.insertBefore(act, bar.nextSibling);
  document.getElementById('shop-invoices').addEventListener('click', (e) => {
    const c = e.target.closest('[data-doccard]'); if(c){ docState.tab = docState.tab === c.dataset.doccard ? 'all' : c.dataset.doccard; tabs.innerHTML = docTabsHtml(); refreshDocsTable(true); return; }
    if(e.target.closest('[data-doctag]')){ docState.tab = 'all'; tabs.innerHTML = docTabsHtml(); refreshDocsTable(true); return; }
    if(!e.target.closest('.doc-filters')) det.open = false;
  });
  tabs.addEventListener('click', () => { det.open = false; });
}
function initDocsTable(){
  const tabs = document.getElementById('docTabs'); if(!tabs) return;
  if(!docWired){
    docWired = true;
    docMark = fdRenderDates(document.getElementById('docDates'), docState, () => { docState.fromSearch = false; refreshDocsTable(true); });
    const search = document.getElementById('docSearch'); let t = null;
    search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => {
      const text = search.value.trim(), r = fdParseRange(text);
      if(r){ docState.from = r.from; docState.to = r.to; docState.q = ''; docState.fromSearch = true; }
      else { if(docState.fromSearch){ docState.from = null; docState.to = null; docState.fromSearch = false; } docState.q = text; }
      docMark(); refreshDocsTable(true); }, 300); });
    tabs.addEventListener('click', (e) => { const b = e.target.closest('[data-doctab]'); if(!b) return; docState.tab = b.dataset.doctab; tabs.innerHTML = docTabsHtml(); refreshDocsTable(true); });
    document.getElementById('docNewBtn').onclick = async () => { if(typeof wo2NewInvoice === 'function' && await wo2NewInvoice()) return; const b = document.getElementById('docNewBox'); if(b) b.classList.remove('hidden'); };   // Work orders 2.0: the work order is made behind it
    document.getElementById('docLoadMore').onclick = () => refreshDocsTable(false);
    document.getElementById('shop-invoices').addEventListener('click', async (e) => {
      if(e.target.closest('[data-docclear]')){ Object.assign(docState, { tab: 'all', from: null, to: null, q: '', fromSearch: false }); search.value = ''; tabs.innerHTML = docTabsHtml(); docMark(); refreshDocsTable(true); return; }
      if(e.target.closest('[data-docdate]')){ docState.from = null; docState.to = null; docState.fromSearch = false; if(fdParseRange(search.value.trim())) search.value = ''; docMark(); refreshDocsTable(true); return; }
      const pdf = e.target.closest('.doc-pdf'); if(pdf){ e.stopPropagation(); if(typeof viewInvoicePdf === 'function') viewInvoicePdf(Number(pdf.dataset.id)); return; }
      const pay = e.target.closest('.doc-pay'); if(pay){ e.stopPropagation(); const m = pay.closest('details'); if(m) m.open = false;
        if(typeof openEstimateEditor === 'function'){ await openEstimateEditor(Number(pay.dataset.id));
          if(pay.dataset.draft && typeof finalizeDraftInvoice === 'function' && !(await finalizeDraftInvoice())) return;
          if(typeof focusPaymentForm === 'function') await focusPaymentForm(true); } return; }   // v2.40: unfolds Payments, waits for it
      const paid = e.target.closest('.doc-paid'); if(paid){ e.stopPropagation(); if(typeof markInvoicePaid === 'function') await markInvoicePaid(Number(paid.dataset.id)); refreshDocsTable(true); return; }
      const prn = e.target.closest('.doc-print'); if(prn){ e.stopPropagation(); const m = prn.closest('details'); if(m) m.open = false; if(typeof printDocument === 'function') printDocument(Number(prn.dataset.id)); return; }
      const del = e.target.closest('.doc-del'); if(del){ e.stopPropagation(); const m = del.closest('details'); if(m) m.open = false; const id = Number(del.dataset.id);
        const ok = typeof deleteDocument === 'function' ? await deleteDocument(id, docState.byId[id]) : (typeof deleteInvoiceDraft === 'function' ? await deleteInvoiceDraft(id) : false);
        if(ok !== false) refreshDocsTable(true); return; }
      if(e.target.closest('summary, .row-menu, button, a, input, label')) return;
      const row = e.target.closest('.doc-row'); if(row && typeof openEstimateEditor === 'function') openEstimateEditor(Number(row.dataset.id));
    });
    document.getElementById('shop-invoices').addEventListener('keydown', (e) => { if(e.key === 'Enter' && e.target.classList && e.target.classList.contains('doc-row')) e.target.click(); });
  }
  if(window.relayDesign && window.relayDesign.on) docLayout2(tabs);
  tabs.innerHTML = docTabsHtml();
  return refreshDocsTable(true);
}
