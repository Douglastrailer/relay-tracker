// ============================================================
// RelayFleet — v2 feature 2 (migrations 0072, 0073): the Payments box of an invoice.
// Record a payment (with proof photos/PDFs), write off the rest, record a refund, customer credit, installments.
// No card payments through Relay: everything is recorded by hand. The database checks every rule and works out
// what is paid, owed and overdue; this screen only shows it and sends what was typed.
// Loaded after ops.js (it replaces the older loadInvoicePayments there).
// ============================================================
const PAY_KIND = { payment: 'Payment', refund: 'Refund', write_off: 'Written off', credit_used: 'Customer credit' };
const PAY_MAX_FILES = 5, PAY_MAX_BYTES = 10 * 1024 * 1024;
const INST_EVERY = { week: 'Every week', '2weeks': 'Every 2 weeks', month: 'Every month' };
function payToday(){ const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function payRefLabel(m){ return ({ check: 'Check number', money_code: 'Money code', zelle: 'Zelle confirmation', ach: 'Bank reference', card: 'Card receipt / last 4' })[m] || 'Reference'; }
// what is still owed (negative: owed back to the customer)
function payBalance(doc){ return Math.round((Number(doc.total || 0) - Number(doc.amount_paid || 0) - Number(doc.credited_amount || 0) - Number(doc.written_off_amount || 0)) * 100) / 100; }
// how an invoice stands, in words: Partly paid ($X owed), Paid, Paid with $X written off…
function payStanding(doc){
  if(doc.status === 'void') return 'Void';
  const bal = payBalance(doc), wo = Number(doc.written_off_amount || 0), paid = Number(doc.amount_paid || 0);
  if(doc.status === 'paid' || bal <= 0.004){
    if(wo > 0.004) return 'Paid, ' + money2(wo) + ' written off';
    if(paid <= 0.004 && Number(doc.credited_amount) > 0.004) return 'Settled by credit notes';
    return bal < -0.004 ? 'Paid, ' + money2(-bal) + ' owed back' : 'Paid in full';
  }
  return paid > 0.004 || Number(doc.credited_amount) > 0.004 ? 'Partly paid, ' + money2(bal) + ' owed' : 'Unpaid';
}

async function loadInvoicePayments(doc){
  const box = document.getElementById('estPayments');
  if(!box || doc.kind !== 'invoice' || doc.status === 'draft' || doc.status === 'void' || !canBill()) return;
  const cust = doc.job_id ? ((await sb.from('jobs').select('customer_id').eq('id', doc.job_id).maybeSingle()).data || {}).customer_id || null : null;
  const [payRes, instRes, credRes] = await Promise.all([
    sb.from('payments').select('id, amount, method, kind, reference, paid_on, note, to_credit, payment_files(id, path, file_name, content_type)').eq('invoice_id', doc.id).order('paid_on').order('id'),
    sb.from('installments').select('id, seq, due_date, amount').eq('invoice_id', doc.id).order('seq'),
    cust ? sb.from('customer_credits').select('amount').eq('customer_id', cust) : Promise.resolve({ data: [] })]);
  if(!window.wo3PayOpen && typeof estCurrent !== 'undefined' && estCurrent && estCurrent.doc.id !== doc.id) return;   // the editor moved on to another invoice (not when the work order's payments window asked)
  const pays = payRes.data || [], inst = instRes.data || [];
  // the database keeps amount_paid up to date; an invoice read without it is worked out from its payments
  if(doc.amount_paid == null) doc = Object.assign({}, doc, { amount_paid: pays.reduce((t, p) => t + (p.kind === 'refund' ? -1 : (!p.kind || p.kind === 'payment' || p.kind === 'credit_used') ? 1 : 0) * (Number(p.amount) - Number(p.to_credit || 0)), 0),
    written_off_amount: pays.filter(p => p.kind === 'write_off').reduce((t, p) => t + Number(p.amount), 0) });
  const credit = Math.round((credRes.data || []).reduce((s, x) => s + Number(x.amount), 0) * 100) / 100;
  const bal = payBalance(doc), open = ['unpaid', 'sent'].includes(doc.status);
  const owedBack = Math.round(Math.min(Number(doc.amount_paid || 0), -bal) * 100) / 100;
  const refunded = pays.filter(p => p.kind === 'refund').reduce((s, p) => s + Number(p.amount), 0);
  const sum = (label, v, cls) => `<span>${label} <b${cls ? ` class="${cls}"` : ''}>${opsMoney(v)}</b></span>`;
  box.innerHTML = `<section class="ro-sec pay-sec"><h4>Payments</h4>
    <div class="pay-sum">${sum('Total', doc.total)}${Number(doc.credited_amount) > 0.004 ? sum('Credited', doc.credited_amount) : ''}${sum('Paid', doc.amount_paid, 'pos')}
      ${Number(doc.written_off_amount) > 0.004 ? sum('Written off', doc.written_off_amount) : ''}${refunded > 0.004 ? sum('Refunded', refunded) : ''}
      ${bal < -0.004 ? sum('Owed back', -bal, 'neg') : sum('Balance', Math.max(0, bal), bal > 0.004 ? 'neg' : 'pos')}</div>
    <p class="pay-standing"><b>${esc(payStanding(doc))}</b></p>
    ${credit > 0.004 && open ? `<p class="meta pay-credit-note">This customer has <b>${money2(credit)}</b> credit. It is used automatically on their next invoice when it is sent.</p>` : ''}
    <div class="pay-list">${pays.map(payRowHtml).join('') || '<p class="meta">No payments yet.</p>'}</div>
    ${open && bal > 0.004 ? payFormHtml(bal, cust) : ''}
    ${owedBack > 0.004 ? refundFormHtml(owedBack) : ''}
    ${open && bal > 0.004 ? `<div class="pay-more"><button type="button" class="ghost-btn" id="payWriteOff">Write off the rest (${money2(bal)})…</button></div>` : ''}
    ${(open && bal > 0.004) || inst.length ? installmentsHtml(doc, inst, open) : ''}
    <p class="form-error" id="payErr" role="alert"></p>
  </section>`;
  wirePayments(doc, { bal, cust, owedBack, pays, inst });
}

function payRowHtml(p){
  const neg = p.kind === 'refund', files = p.payment_files || [];
  return `<div class="ro-inv pay-row pay-${p.kind}" data-pid="${p.id}"><span>${fmtDate(p.paid_on)}</span>
    <span>${p.kind === 'payment' ? esc(PAY_METHODS[p.method] || p.method) : `<b>${esc(PAY_KIND[p.kind] || p.kind)}</b>${p.kind === 'refund' ? ' · ' + esc(PAY_METHODS[p.method] || p.method) : ''}`}${p.reference ? ' ' + esc(p.reference) : ''}</span>
    <span class="meta">${esc(p.note || '')}${Number(p.to_credit) > 0.004 ? `${p.note ? ' · ' : ''}${money2(p.to_credit)} kept as customer credit` : ''}
      ${files.length ? `<span class="pay-files">${files.map(f => `<button type="button" class="text-btn pay-file" data-path="${esc(f.path)}" title="${esc(f.file_name)}">${/pdf/.test(f.content_type || '') ? 'PDF' : 'Photo'}: ${esc(f.file_name.slice(0, 24))}</button>`).join('')}</span>` : ''}</span>
    <b class="${neg ? 'neg' : ''}">${neg ? '−' : ''}${opsMoney(p.amount)}</b>
    <span class="pay-acts">${p.kind === 'payment' && files.length < PAY_MAX_FILES ? `<label class="text-btn pay-add-proof">Add proof<input type="file" accept="image/*,application/pdf" multiple hidden data-proof="${p.id}"></label>` : ''}
      <button type="button" class="text-btn danger" data-pdel="${p.id}">Delete</button></span></div>`;
}

function payMethodOptions(){ return Object.entries(PAY_METHODS).filter(([k]) => k !== 'credit').map(([k, l]) => `<option value="${k}">${l}</option>`).join(''); }
function payFormHtml(bal, cust){
  return `<div class="pay-form${window.relayDesign && window.relayDesign.on ? ' pay-collapsed' : ''}" id="payForm">
    <div class="field"><label for="payAmt">Amount</label><input type="number" id="payAmt" min="0.01" step="0.01" inputmode="decimal" value="${bal.toFixed(2)}">
      <span class="meta" id="payExtra" data-bal="${bal}" data-cust="${cust ? 1 : 0}"></span></div>
    <div class="field"><label for="payMethod">Method</label><select id="payMethod">${payMethodOptions()}</select></div>
    <div class="field"><label for="payRef" id="payRefLabel">Reference</label><input id="payRef" maxlength="80"></div>
    <div class="field"><label for="payDate">Date received</label><input type="date" id="payDate" value="${payToday()}"></div>
    <div class="field rec-span"><label for="payNote">Note</label><textarea id="payNote" rows="2" maxlength="500" placeholder="Optional"></textarea></div>
    <div class="field rec-span pay-proof"><span class="lbl">Proof (photos or PDFs, up to ${PAY_MAX_FILES})</span>
      <label class="ghost-btn">Take a photo<input type="file" id="payCam" accept="image/*" capture="environment" hidden></label>
      <label class="ghost-btn">Choose files<input type="file" id="payFiles" accept="image/*,application/pdf" multiple hidden></label>
      <span class="meta" id="payFileList"></span></div>
    <button type="button" id="payAdd">Record payment</button></div>`;
}
function refundFormHtml(owed){
  return `<div class="pay-form pay-refund" id="refundForm"><p class="pay-refund-head"><b>${money2(owed)} is owed back to the customer</b> (credit notes on a paid invoice). When you pay it back, record it here.</p>
    <div class="field"><label for="rfAmt">Amount paid back</label><input type="number" id="rfAmt" min="0.01" step="0.01" inputmode="decimal" value="${owed.toFixed(2)}"></div>
    <div class="field"><label for="rfMethod">How</label><select id="rfMethod">${payMethodOptions()}</select></div>
    <div class="field"><label for="rfRef">Reference</label><input id="rfRef" maxlength="80"></div>
    <div class="field"><label for="rfDate">Date</label><input type="date" id="rfDate" value="${payToday()}"></div>
    <div class="field rec-span"><label for="rfNote">Note</label><input id="rfNote" maxlength="500"></div>
    <button type="button" id="rfAdd">Record refund</button></div>`;
}

// each installment's state: payments count against them in order (what was paid before the plan does not)
function installmentStates(doc, inst){
  let covered = Number(doc.amount_paid || 0) + Number(doc.credited_amount || 0) + Number(doc.written_off_amount || 0) - Number(doc.installment_base || 0);
  const today = payToday();
  return inst.map(x => { const a = Number(x.amount), got = Math.max(0, Math.min(a, covered)); covered -= a;
    const state = got >= a - 0.005 ? 'Paid' : got > 0.004 ? 'Partly paid' : x.due_date < today ? 'Overdue' : 'Due';
    return Object.assign({}, x, { got, state: state === 'Partly paid' && x.due_date < today ? 'Overdue' : state }); });
}
function installmentsHtml(doc, inst, open){
  if(!inst.length) return `<div class="pay-inst"><button type="button" class="ghost-btn" id="instOpen">Split into installments…</button>
    <div class="pay-form hidden" id="instForm">
      <div class="field"><label for="instCount">Installments</label><input type="number" id="instCount" min="2" max="24" step="1" value="3"></div>
      <div class="field"><label for="instEvery">How often</label><select id="instEvery">${Object.entries(INST_EVERY).map(([k, l]) => `<option value="${k}"${k === 'month' ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="instFirst">First one due</label><input type="date" id="instFirst" value="${payToday()}"></div>
      <button type="button" id="instMake">Make the plan</button></div></div>`;
  const rows = installmentStates(doc, inst);
  return `<div class="pay-inst"><h5>Installments</h5>
    ${rows.map(x => `<div class="ro-inv inst-row inst-${x.state.toLowerCase().replace(' ', '-')}" data-iid="${x.id}"><span>${x.seq}.</span>
      <span class="inst-date">${fmtDate(x.due_date)}</span><b class="inst-amt">${money2(x.amount)}</b>
      <span class="badge ${x.state === 'Paid' ? 'arrived' : x.state === 'Overdue' ? 'overdue' : 'waiting'}"><span class="bd"></span>${x.state}${x.state === 'Partly paid' || (x.state === 'Overdue' && x.got > 0.004) ? ' (' + money2(x.got) + ')' : ''}</span>
      ${open && x.state !== 'Paid' ? `<button type="button" class="text-btn" data-iedit="${x.id}">Change</button>` : '<span></span>'}</div>`).join('')}
    ${open ? '<button type="button" class="text-btn danger" id="instClear">Remove installments</button>' : ''}</div>`;
}

function wirePayments(doc, st){
  const err = document.getElementById('payErr');
  const reopen = () => { if(typeof notifyKick === 'function') notifyKick(); if(typeof window.payAfterHook === 'function' && window.payAfterHook(doc.id)) return; if(typeof afterChange === 'function') afterChange(doc.id); else openEstimateEditor(doc.id); };   // v2.58: on a work order, back to it
  const fail = (e) => { err.textContent = typeof friendlyError === 'function' ? friendlyError(e).message : (e.message || String(e)); };
  // --- record a payment ---
  let files = [];
  const amt = document.getElementById('payAmt'), method = document.getElementById('payMethod');
  const showFiles = () => { const l = document.getElementById('payFileList'); if(l) l.textContent = files.length ? files.map(f => f.name).join(', ') : ''; };
  const takeFiles = (list) => {
    for(const f of list){
      if(files.length >= PAY_MAX_FILES){ err.textContent = `${PAY_MAX_FILES} proof files at most.`; break; }
      if(f.size > PAY_MAX_BYTES){ err.textContent = `"${f.name}" is over 10 MB.`; continue; }
      if(!/^image\//.test(f.type) && f.type !== 'application/pdf'){ err.textContent = `"${f.name}" is not a photo or a PDF.`; continue; }
      files.push(f);
    }
    showFiles();
  };
  if(amt){
    const extraNote = () => { const x = document.getElementById('payExtra'), over = Math.round((Number(amt.value) - st.bal) * 100) / 100;
      x.textContent = over > 0.004 ? (st.cust ? `${money2(over)} more than the balance: kept as credit for this customer.` : `That is ${money2(over)} more than the balance. The invoice has no customer to keep it as credit for.`) : '';
      x.classList.toggle('neg', over > 0.004 && !st.cust); };
    amt.addEventListener('input', extraNote);
    const refLabel = () => { document.getElementById('payRefLabel').textContent = payRefLabel(method.value) + (['check', 'money_code'].includes(method.value) ? ' (required)' : ''); };
    method.addEventListener('change', refLabel); refLabel();
    // v2.8: paying by card and the shop has a card fee (Settings): offer to add it to the invoice first (the customer sees it as a line).
    // v2.19: the shop's own fees (0090): each fee tied to the chosen way of paying is offered, ticked (e.g. Money code: the EFS fee).
    const cur = typeof estCurrent !== 'undefined' && estCurrent && estCurrent.doc && estCurrent.doc.id === doc.id ? estCurrent : null;
    const onInv = cur ? cur.lines.filter(l => l.card_fee_pct != null) : [];
    const base = Math.max(0, (Number(doc.total) || 0) - onInv.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0));
    const feePct = cur ? Number((cur.org || {}).card_fee_percent) || 0 : 0;
    const offers = !cur ? [] : cur.fees ? cur.fees.filter(f => f.pay_method && !onInv.some(l => l.fee_id === f.id))
      : (feePct > 0 && !onInv.length ? [{ id: null, name: 'card fee', percent: feePct, pay_method: 'card', legacy: true }] : []);
    offers.forEach((f, i) => { f.amt = Math.round(base * f.percent) / 100; f.key = 'k' + i; });
    let feeBox = null;
    const feeAmt = () => feeBox ? offers.filter(f => f.pay_method === method.value && f.amt > 0 && feeBox.querySelector(`[data-fee="${f.key}"]`).checked).reduce((s, f) => s + f.amt, 0) : 0;
    if(offers.some(f => f.amt > 0)){
      feeBox = document.createElement('div'); feeBox.className = 'pay-fees'; feeBox.id = 'payCardFeeBox';
      feeBox.innerHTML = offers.filter(f => f.amt > 0).map(f => `<label class="pay-cardfee hidden" data-for="${f.pay_method}"><input type="checkbox" data-fee="${f.key}"${f.legacy ? ' id="payCardFee"' : ''} checked> <span>${esc(f.legacy
        ? relayFmt('Add the card fee ({p}%): {m}', { p: f.percent, m: money2(f.amt) }) : relayFmt('Add {f}: {m}', { f: feeLabel(f), m: money2(f.amt) }))}</span></label>`).join('');
      const mf = method.closest('.field'); (mf || method).insertAdjacentElement('afterend', feeBox);
      let last = 0;   // the amount follows the fees while it is still the full balance
      const syncAmt = () => {
        const a = Math.round(parseFloat(amt.value) * 100) / 100, now = Math.round(feeAmt() * 100) / 100;
        if(Math.abs(a - Math.round((st.bal + last) * 100) / 100) < 0.005) amt.value = (Math.round((st.bal + now) * 100) / 100).toFixed(2);
        last = now; amt.dispatchEvent(new Event('input'));
      };
      const showFee = () => { feeBox.querySelectorAll('label').forEach(l => l.classList.toggle('hidden', l.dataset.for !== method.value));
        feeBox.classList.toggle('hidden', !feeBox.querySelector(`label[data-for="${method.value}"]`)); syncAmt(); };
      method.addEventListener('change', showFee); feeBox.querySelectorAll('input').forEach(i => i.addEventListener('change', syncAmt)); showFee();
    }
    document.getElementById('payCam').addEventListener('change', (e) => takeFiles(e.target.files));
    document.getElementById('payFiles').addEventListener('change', (e) => takeFiles(e.target.files));
    document.getElementById('payAdd').onclick = async () => {
      err.textContent = '';
      const amount = Math.round(parseFloat(amt.value) * 100) / 100, m = method.value, ref = document.getElementById('payRef').value.trim();
      if(!(amount > 0)){ err.textContent = 'Enter an amount above 0.'; return; }
      if(amount > st.bal + 0.005 && !st.cust){ err.textContent = `That is more than the balance of ${opsMoney(st.bal)}. To keep the extra as credit, the invoice needs a customer (on its work order).`; return; }
      if(m === 'check' && !ref){ err.textContent = 'Enter the check number.'; document.getElementById('payRef').focus(); return; }
      if(m === 'money_code' && !ref){ err.textContent = 'Enter the money code.'; document.getElementById('payRef').focus(); return; }
      if(m === 'money_code'){   // the same money code twice is almost always a mistake
        const { data: dup } = await sb.from('payments').select('id, invoice_id, invoices(doc_number)').eq('method', 'money_code').ilike('reference', ref).limit(1);
        if(dup && dup.length && !(await relayConfirm({ title: 'Money code already used', message: `Money code ${ref} was already recorded${dup[0].invoices && dup[0].invoices.doc_number ? ' on ' + dup[0].invoices.doc_number : ''}. Record it again anyway?`, confirmText: 'Record it again' }))) return;
      }
      const btn = document.getElementById('payAdd'); btn.disabled = true;
      for(const f of (feeBox ? offers : [])){   // the ticked fees go on the invoice first
        if(f.pay_method !== m || !(f.amt > 0) || !feeBox.querySelector(`[data-fee="${f.key}"]`).checked) continue;
        const { error: fe } = f.legacy ? await sb.rpc('invoice_card_fee', { p_invoice: doc.id, p_on: true }) : await sb.rpc('invoice_add_fee', { p_invoice: doc.id, p_fee: f.id });
        if(fe){ btn.disabled = false; err.textContent = fe.message || friendlyError(fe).message; return; }
        st.bal = Math.round((st.bal + f.amt) * 100) / 100;
      }
      const { data, error } = await sb.from('payments').insert([{ invoice_id: doc.id, amount, method: m, reference: ref || null,
        paid_on: document.getElementById('payDate').value || null, note: document.getElementById('payNote').value.trim() || null }]).select('id').single();
      if(error){ btn.disabled = false; err.textContent = error.message || friendlyError(error).message; return; }   // the database's own words (e.g. "Enter the check number.")
      const bad = await uploadProof(doc, data.id, files);
      btn.disabled = false;
      recordsToast(amount >= st.bal - 0.005 ? 'Paid in full' : 'Payment recorded');
      if(bad) relayNotice(bad, { kind: 'error' });
      reopen();
    };
  }
  // proof on an existing payment
  document.querySelectorAll('#estPayments [data-proof]').forEach(inp => inp.addEventListener('change', async () => {
    const pid = Number(inp.dataset.proof), have = ((st.pays.find(p => p.id === pid) || {}).payment_files || []).length;
    const list = [...inp.files].slice(0, PAY_MAX_FILES - have);
    const bad = await uploadProof(doc, pid, list);
    if(bad) relayNotice(bad, { kind: 'error' }); else recordsToast('Proof added');
    reopen();
  }));
  document.querySelectorAll('#estPayments .pay-file').forEach(b => b.onclick = async () => {
    const { data, error } = await sb.storage.from('payment-proof').createSignedUrls([b.dataset.path], 300);
    if(error || !data || !data[0] || !data[0].signedUrl){ relayNotice('Could not open the proof file.', { kind: 'error' }); return; }
    window.open(data[0].signedUrl, '_blank', 'noopener');
  });
  document.querySelectorAll('#estPayments [data-pdel]').forEach(b => b.onclick = async () => {
    const p = st.pays.find(x => x.id === Number(b.dataset.pdel)); if(!p) return;
    const what = p.kind === 'write_off' ? 'Delete this write-off? The invoice is owed again.' : p.kind === 'refund' ? 'Delete this refund? It shows as owed back again.'
      : p.kind === 'credit_used' ? 'Delete this use of customer credit? The credit goes back to the customer and the invoice is owed again.'
      : 'Delete this payment? The invoice balance goes back up. It goes to the Trash, where you can put it back.';
    if(!(await relayConfirm({ message: what, danger: true, confirmText: 'Delete' }))) return;
    const { error } = await sb.from('payments').delete().eq('id', p.id);
    if(error){ fail(error); return; }
    // the proof files stay in the bucket: a payment put back from the Trash needs its photos (migration 0082)
    reopen();
  });
  // --- write off the rest ---
  const wo = document.getElementById('payWriteOff');
  if(wo) wo.onclick = async () => {
    const reason = await relayAsk({ title: 'Write off ' + money2(st.bal) + '?', message: 'The rest of this invoice is written off: it closes as paid, and Reports show it as written off, not collected. You can undo it by deleting the write-off.',
      label: 'Why is it written off?', placeholder: 'e.g. Customer went out of business', confirmText: 'Write it off', danger: true, minLength: 3 });
    if(!reason) return;
    const { error } = await sb.rpc('write_off_invoice', { p_invoice: doc.id, p_reason: reason });
    if(error){ fail(error); return; }
    recordsToast('Written off'); reopen();
  };
  // --- refund ---
  const rf = document.getElementById('rfAdd');
  if(rf) rf.onclick = async () => {
    err.textContent = '';
    const amount = Math.round(parseFloat(document.getElementById('rfAmt').value) * 100) / 100;
    if(!(amount > 0)){ err.textContent = 'Enter the amount paid back.'; return; }
    if(amount > st.owedBack + 0.005){ err.textContent = `That is more than is owed back (${money2(st.owedBack)}).`; return; }
    rf.disabled = true;
    const { error } = await sb.rpc('record_refund', { p_invoice: doc.id, p_amount: amount, p_method: document.getElementById('rfMethod').value,
      p_reference: document.getElementById('rfRef').value.trim() || null, p_paid_on: document.getElementById('rfDate').value || null, p_note: document.getElementById('rfNote').value.trim() || null });
    rf.disabled = false;
    if(error){ fail(error); return; }
    recordsToast('Refund recorded'); reopen();
  };
  // --- installments ---
  const io = document.getElementById('instOpen');
  if(io) io.onclick = () => { document.getElementById('instForm').classList.toggle('hidden'); };
  const im = document.getElementById('instMake');
  if(im) im.onclick = async () => {
    err.textContent = '';
    const n = parseInt(document.getElementById('instCount').value, 10), first = document.getElementById('instFirst').value;
    if(!(n >= 2 && n <= 24)){ err.textContent = 'Choose between 2 and 24 installments.'; return; }
    if(!first){ err.textContent = 'Choose the date of the first installment.'; return; }
    const { error } = await sb.rpc('set_installments', { p_invoice: doc.id, p_count: n, p_every: document.getElementById('instEvery').value, p_first: first });
    if(error){ fail(error); return; }
    recordsToast('Installments set'); reopen();
  };
  document.querySelectorAll('#estPayments [data-iedit]').forEach(b => b.onclick = () => {
    const x = st.inst.find(i => i.id === Number(b.dataset.iedit)); if(!x) return;
    const row = b.closest('.inst-row');
    row.querySelector('.inst-date').innerHTML = `<input type="date" class="inst-d" value="${esc(x.due_date)}" aria-label="Due date">`;
    row.querySelector('.inst-amt').innerHTML = `<input type="number" class="inst-a" min="0.01" step="0.01" inputmode="decimal" value="${Number(x.amount).toFixed(2)}" aria-label="Amount">`;
    b.textContent = 'Save';
    b.onclick = async () => {
      const { error } = await sb.rpc('update_installment', { p_installment: x.id, p_amount: Number(row.querySelector('.inst-a').value), p_due_date: row.querySelector('.inst-d').value || null });
      if(error){ fail(error); return; }
      recordsToast('Installments updated'); reopen();
    };
  });
  const ic = document.getElementById('instClear');
  if(ic) ic.onclick = async () => {
    if(!(await relayConfirm({ message: 'Remove the installment plan? The invoice is then due by its terms again. Payments are kept.', confirmText: 'Remove plan' }))) return;
    const { error } = await sb.rpc('clear_installments', { p_invoice: doc.id });
    if(error){ fail(error); return; }
    reopen();
  };
}

// Uploads proof files for a payment: the file, then its record. Returns a message if any could not be saved.
async function uploadProof(doc, paymentId, files){
  const bad = [];
  for(const f of files || []){
    const safeName = String(f.name || 'proof').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `${doc.org_id}/${paymentId}/${Date.now()}-${safeName}`;
    const up = await sb.storage.from('payment-proof').upload(path, f, { contentType: f.type });
    if(up && up.error){ bad.push(f.name); continue; }
    const { error } = await sb.from('payment_files').insert([{ org_id: doc.org_id, payment_id: paymentId, path, file_name: String(f.name || 'proof').slice(0, 200), content_type: f.type || null, size_bytes: f.size || null }]);
    if(error){ bad.push(f.name); try { await sb.storage.from('payment-proof').remove([path]); } catch(_){} }
  }
  return bad.length ? `The payment is saved, but ${bad.length === 1 ? 'this proof file' : 'these proof files'} could not be added: ${bad.join(', ')}. Use "Add proof" to try again.` : '';
}

// "Record payment" from the action bar or the invoice list: the form, ready to type in.
// v2.40 (GK, 14 Dec 2026: "when they hit record payment button it is not doing anything, dead button"): the Payments box sits in
// the folded "Office only" section (it opens by itself only when the invoice is overdue), and a field inside a folded section
// cannot be shown or focused. Now the section is unfolded first, a box that is still loading (just opened, or right after a
// draft was finalized) is waited for, up to 4 seconds, and when there is still no form the person is told why.
async function focusPaymentForm(wait){
  const tries = wait === false ? 1 : 40;
  for(let i = 0; i < tries; i++){
    const a = document.getElementById('payAmt');
    if(a){
      const sec = a.closest('.est-office-sec'); if(sec) sec.classList.remove('hidden');
      const fold = a.closest('details');
      if(fold && !fold.open){ fold.open = true; if(typeof estUi === 'function' && fold.dataset.box) estUi().open[fold.dataset.box] = true; }   // stays open while this invoice is open
      const pf = document.getElementById('payForm'); if(pf) pf.classList.remove('pay-collapsed');   // the new design keeps the form folded until someone asks to record a payment
      if(a.scrollIntoView) a.scrollIntoView({ block: 'center' }); a.focus(); if(a.select) a.select();
      return true;
    }
    if(i < tries - 1) await new Promise(r => setTimeout(r, 100));
  }
  const doc = typeof estCurrent !== 'undefined' && estCurrent ? estCurrent.doc : null;
  const msg = doc && doc.status === 'paid' ? 'This invoice is already paid in full.'
    : doc && doc.status === 'draft' ? 'Finalize the invoice first: press Record payment on it again.'
    : typeof canBill === 'function' && !canBill() ? 'Only people who handle billing can record payments.'
    : 'The payment form could not open. Refresh the page and try again.';
  if(typeof relayNotice === 'function') relayNotice(relayFmt(msg), { kind: 'info' });
  return false;
}
