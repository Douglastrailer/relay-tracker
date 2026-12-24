// ============================================================
// RelayFleet — v2 feature 1 (migration 0071): credit notes and the sent versions of an invoice.
// Loaded after est.js. A credit note is made only by the database function create_credit_note(), which works out
// its totals (same formula as invoices, tax at the invoice's rate) and never lets credits go above the invoice.
// ============================================================

// The form, inside the invoice editor: pick lines from the invoice (or type your own), a reason and a date.
function openCreditNoteForm(cur){
  if(!cur || !cur.doc) return;
  const doc = cur.doc;
  const left = Math.round((Number(doc.total) - Number(doc.credited_amount || 0)) * 100) / 100;
  const rows = cur.lines.filter(l => l.customer_decision !== 'declined').map(l => ({ on: false, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), item_type: l.item_type || 'other', taxable: !!l.taxable }));
  const st = { rows, whole: false, reason: '', date: estToday() };
  let box = document.getElementById('creditForm');
  if(!box){ box = document.createElement('section'); box.id = 'creditForm'; box.className = 'ro-sec credit-form'; }
  const anchor = document.getElementById('estCredits') || document.getElementById('estBody');
  anchor.parentNode.insertBefore(box, anchor.nextSibling);
  const totals = () => previewTotals(st.rows.filter(r => r.on), doc.tax_rate, st.whole ? Number(doc.discount_amount || 0) : 0);
  const draw = () => {
    const t = totals();
    box.innerHTML = `<h4>New credit note for ${esc(docNo(doc))}</h4>
      <p class="meta">A credit note lowers what the customer owes${doc.status === 'paid' ? ' (this invoice is paid, so the credit is money you owe back)' : ''}. Up to <b>${money2(left)}</b> can still be credited.</p>
      <label class="credit-whole"><input type="checkbox" id="crWhole" ${st.whole ? 'checked' : ''}> Credit the whole invoice${Number(doc.credited_amount) > 0 ? ' (not possible: part of it is already credited)' : ''}</label>
      <div class="est-lines credit-lines">
        <div class="est-line est-line-head"><span></span><span>Description</span><span>Qty / hrs</span><span>Price</span><span>Tax</span><span>Amount</span><span></span></div>
        ${st.rows.map((r, i) => `<div class="est-line" data-ci="${i}">
          <input type="checkbox" class="cr-on" ${r.on ? 'checked' : ''} aria-label="Credit this line">
          <input class="cr-desc" maxlength="500" value="${esc(r.description)}" aria-label="Description" ${r.on ? '' : 'disabled'}>
          <input class="cr-qty" type="number" min="0.01" step="0.01" inputmode="decimal" value="${r.quantity}" aria-label="Quantity" ${r.on ? '' : 'disabled'}>
          <input class="cr-price" type="number" min="0" step="0.01" inputmode="decimal" value="${r.unit_price}" aria-label="Price" ${r.on ? '' : 'disabled'}>
          <span>${r.taxable ? 'Yes' : '—'}</span><span class="el-amt">${money2(r.on ? r.quantity * r.unit_price : 0)}</span><span></span></div>`).join('')}
      </div>
      <div class="est-add"><button type="button" class="ghost-btn" id="crAddLine">+ Another line</button></div>
      <div class="rec-grid">
        <div class="field rec-span"><label for="crReason">Reason (shows on the credit note)</label><input id="crReason" maxlength="500" value="${esc(st.reason)}" placeholder="e.g. Part covered by warranty"></div>
        <div class="field"><label for="crDate">Credit date</label><input id="crDate" type="date" value="${esc(st.date)}"></div>
      </div>
      <div class="est-totals">
        <div><span>Subtotal</span><b>${money2(t.subtotal)}</b></div>
        ${Number(t.discount) ? `<div><span>Discount</span><b>−${money2(t.discount)}</b></div>` : ''}
        <div><span>Tax (${Number(doc.tax_rate)}%)</span><b>${money2(t.tax)}</b></div>
        <div class="est-grand"><span>Credit</span><b id="crTotal">${money2(t.total)}</b></div>
      </div>
      <p class="form-error" id="crErr" role="alert">${t.total > left + 0.005 ? `That is more than can still be credited (${money2(left)}).` : ''}</p>
      <div class="insp-footer est-actions"><button type="button" id="crMake">Make credit note</button><button type="button" class="ghost-btn" id="crCancel">Cancel</button></div>`;
    wire();
  };
  const read = () => {
    box.querySelectorAll('[data-ci]').forEach(el => { const r = st.rows[Number(el.dataset.ci)];
      r.on = el.querySelector('.cr-on').checked; r.description = el.querySelector('.cr-desc').value;
      r.quantity = Number(el.querySelector('.cr-qty').value); r.unit_price = Number(el.querySelector('.cr-price').value); });
    const rs = document.getElementById('crReason'), dt = document.getElementById('crDate');
    if(rs) st.reason = rs.value; if(dt) st.date = dt.value;
  };
  const wire = () => {
    box.querySelectorAll('[data-ci] input').forEach(el => el.addEventListener('change', () => { read(); st.whole = false; draw(); }));
    const wh = document.getElementById('crWhole');
    wh.disabled = Number(doc.credited_amount) > 0;
    wh.onchange = () => { read(); st.whole = wh.checked;
      if(st.whole){ st.rows = cur.lines.filter(l => l.customer_decision !== 'declined').map(l => ({ on: true, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), item_type: l.item_type || 'other', taxable: !!l.taxable })); }
      draw(); };
    document.getElementById('crAddLine').onclick = () => { read(); st.whole = false; st.rows.push({ on: true, description: '', quantity: 1, unit_price: 0, item_type: 'other', taxable: false }); draw();
      const d = box.querySelectorAll('.cr-desc'); if(d.length) d[d.length - 1].focus(); };
    document.getElementById('crCancel').onclick = () => box.remove();
    document.getElementById('crMake').onclick = async () => {
      read();
      const err = document.getElementById('crErr'), on = st.rows.filter(r => r.on);
      if(!on.length){ err.textContent = 'Tick at least one line to credit (or add one).'; return; }
      if(on.some(r => !String(r.description).trim() || !(r.quantity > 0) || !(r.unit_price >= 0))){ err.textContent = 'Each line needs a description, a quantity above 0 and a price of 0 or more.'; return; }
      if(String(st.reason).trim().length < 3){ err.textContent = 'Say why you are giving this credit (it shows on the credit note).'; document.getElementById('crReason').focus(); return; }
      const t = totals();
      if(!(t.total > 0)){ err.textContent = 'The credit must be more than $0.'; return; }
      if(t.total > left + 0.005){ err.textContent = `That is more than can still be credited (${money2(left)}).`; return; }
      const btn = document.getElementById('crMake'); btn.disabled = true;
      const { data, error } = await sb.rpc('create_credit_note', { p_invoice: doc.id, p_date: st.date || null, p_reason: String(st.reason).trim(),
        p_items: on.map(r => ({ description: String(r.description).trim(), quantity: r.quantity, unit_price: r.unit_price, item_type: r.item_type, taxable: r.taxable })),
        p_discount: st.whole ? Number(doc.discount_amount || 0) : 0 });
      btn.disabled = false;
      if(error){ err.textContent = friendlyError(error).message; return; }
      box.remove();
      recordsToast('Credit note ' + ((data && data.doc_number) || '') + ' made');
      const email = doc.customer_email;
      if(email && data && data.id && await relayConfirm({ title: 'Email the credit note?', message: `Send credit note ${data.doc_number} to ${email}?`, confirmText: 'Email it', cancelText: 'Not now' })) await emailCreditNote(data.id, email);
      if(typeof afterChange === 'function') afterChange(doc.id);
    };
  };
  draw();
  if(box.scrollIntoView) box.scrollIntoView({ block: 'nearest' });
}

async function emailCreditNote(id, email){
  const { data, error } = await sb.functions.invoke('send-invoice-email', { body: { creditNoteId: id, recipientEmail: email } });
  if(error || (data && data.error)){ relayNotice('The credit note is saved, but the email did not go out. Try sending it again.', { kind: 'error', detail: error ? error.message : data.error }); return false; }
  recordsToast('Emailed to ' + email);
  return true;
}

async function viewCreditNotePdf(id, label){
  if(typeof showPdfInApp !== 'function') return;
  try {
    const { data: { session: s } } = await sb.auth.getSession();
    if(!s){ relayNotice('Your session expired. Refresh and sign in again.', { kind: 'error' }); return; }
    const res = await fetch(`${SUPABASE_URL}/functions/v1/get-invoice-pdf?creditNoteId=${id}`, { headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_KEY } });
    if(!res.ok){ const b = await res.json().catch(() => ({})); relayNotice('Could not open the credit note: ' + (b.error || res.statusText), { kind: 'error' }); return; }
    await showPdfInApp(await res.blob(), 'Credit note ' + (label || ''), (label || 'credit-note-' + id) + '.pdf');
  } catch(e){ relayNotice('Could not open the credit note: ' + (e.message || String(e)), { kind: 'error' }); }
}

// The credit notes of an invoice, in its editor
async function loadInvoiceCredits(doc){
  const box = document.getElementById('estCredits');
  if(!box || doc.kind !== 'invoice' || doc.status === 'draft') return;
  const { data, error } = await sb.from('credit_notes').select('id, doc_number, credit_date, reason, status, total, sent_at, void_reason').eq('invoice_id', doc.id).order('id');
  if(!estCurrent || estCurrent.doc.id !== doc.id) return;   // the editor moved on
  if(error || !data || !data.length){ box.innerHTML = ''; return; }
  const billing = typeof can !== 'function' || can('billing');
  box.innerHTML = `<section class="ro-sec"><h4>Credit notes</h4>
    ${data.map(c => `<div class="ro-inv credit-row${c.status === 'void' ? ' is-void' : ''}"><span><b class="mono">${esc(c.doc_number)}</b></span><span>${fmtDate(c.credit_date)}</span>
      <span class="meta">${esc(c.reason)}${c.status === 'void' ? ' · <b>Void</b>' + (c.void_reason ? ': ' + esc(c.void_reason) : '') : ''}${c.sent_at ? ' · emailed' : ''}</span><b>−${money2(c.total)}</b>
      <span class="credit-acts"><button type="button" class="text-btn" data-cpdf="${c.id}" data-cno="${esc(c.doc_number)}">PDF</button>
      ${c.status === 'issued' && billing ? `<button type="button" class="text-btn" data-cmail="${c.id}">Email</button><button type="button" class="text-btn danger" data-cvoid="${c.id}" data-cno="${esc(c.doc_number)}">Void…</button>` : ''}</span></div>`).join('')}
  </section>`;
  box.querySelectorAll('[data-cpdf]').forEach(b => b.onclick = () => viewCreditNotePdf(Number(b.dataset.cpdf), b.dataset.cno));
  box.querySelectorAll('[data-cmail]').forEach(b => b.onclick = async () => {
    const typed = ((document.getElementById('estEmail') || {}).value || doc.customer_email || '').trim();
    if(!typed){ showEstError('Add the customer\'s email first.'); return; }
    await emailCreditNote(Number(b.dataset.cmail), typed);
    loadInvoiceCredits(doc);
  });
  box.querySelectorAll('[data-cvoid]').forEach(b => b.onclick = async () => {
    const reason = await relayAsk({ title: 'Void ' + b.dataset.cno + '?', message: 'The credit is taken back off the invoice, so the customer owes it again. The credit note stays in your records, stamped VOID.',
      label: 'Why is it being voided?', confirmText: 'Void credit note', danger: true, minLength: 3 });
    if(!reason) return;
    const { error: e } = await sb.rpc('void_credit_note', { p_credit_note: Number(b.dataset.cvoid), p_reason: reason });
    if(e){ showEstError(friendlyError(e).message); return; }
    recordsToast('Credit note voided');
    if(typeof afterChange === 'function') afterChange(doc.id);
  });
}

// What was sent, and what it looked like before each edit (kept by the database, read-only)
const VERSION_EVENT = { sent: 'Sent', edited: 'Before an edit', voided: 'When voided' };
async function loadInvoiceVersions(doc){
  const box = document.getElementById('estVersions');
  if(!box || doc.kind !== 'invoice' || doc.status === 'draft') return;
  let { data, error } = await sb.from('invoice_versions').select('id, version, event, snapshot, total, created_at, actor_name, actor_is_accountant').eq('invoice_id', doc.id).order('version', { ascending: false }).limit(50);
  if(error && /actor_/.test(error.message || '')) ({ data, error } = await sb.from('invoice_versions').select('id, version, event, snapshot, total, created_at').eq('invoice_id', doc.id).order('version', { ascending: false }).limit(50));   // before migration 0077
  if(!estCurrent || estCurrent.doc.id !== doc.id) return;
  if(error || !data || !data.length){ box.innerHTML = ''; return; }
  box.innerHTML = `<details class="est-versions"><summary>History: what was sent (${data.filter(v => v.event === 'sent').length}) and changes (${data.filter(v => v.event === 'edited').length})</summary>
    ${data.map(v => { const s = v.snapshot || {};
      return `<details class="est-version"><summary><b>${esc(VERSION_EVENT[v.event] || v.event)}</b> · ${fmtDateTime(v.created_at)} · ${money2(v.total)}${v.actor_name ? ' · ' + esc(relayFmt(v.event === 'sent' ? (v.actor_is_accountant ? 'sent by {name} (accountant)' : 'sent by {name}') : (v.actor_is_accountant ? 'by {name} (accountant)' : 'by {name}'), { name: v.actor_name })) : ''}</summary>
        <div class="meta">${esc(s.customer_name || '')}${s.unit_number ? ' · Unit ' + esc(s.unit_number) : ''} · dated ${s.invoice_date ? fmtDate(s.invoice_date) : '—'}${s.po_number ? ' · PO ' + esc(s.po_number) : ''}</div>
        ${(s.lines || []).map(l => `<div class="ro-inv"><span>${esc(l.description)}</span><span>${Number(l.quantity)} × ${money2(l.unit_price)}</span><b>${money2(Number(l.quantity) * Number(l.unit_price))}</b></div>`).join('')}
        ${s.notes ? `<div class="meta">Notes: ${esc(s.notes)}</div>` : ''}</details>`; }).join('')}
  </details>`;
}
