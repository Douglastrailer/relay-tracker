// ============================================================
// Relay v2.60 — one Send window for every estimate and invoice (work order fix plan step 3; Douglas 19 Dec: "when sharing button
// pressed it should show the paper version on left side as well like the bigshop does. that should apply for every invoice and/or
// estimate"). Left: the real document as the customer gets it (the PDF, drawn with PDF.js), with Print and Download. Right: email,
// text message, copy the approval link. Used by the work order's Send and the estimate/invoice editor's Send buttons.
// Sending works as before: an estimate gets its approval link (send_estimate_for_approval) and the email goes through
// send-invoice-email; a text opens the phone's Messages app with the link.
// ============================================================
const SD_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const sdMoney = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function relaySendDoc(docId, opts){
  opts = opts || {};
  const { data: doc, error } = await sb.from('invoices').select('*').eq('id', docId).maybeSingle();
  if(error || !doc){ if(typeof relayFail === 'function') relayFail(error || {}, 'Could not open the document'); return; }
  let cust = null;
  if(doc.job_id){
    const { data: j } = await sb.from('jobs').select('customer_id').eq('id', doc.job_id).maybeSingle();
    if(j && j.customer_id){ const { data: c } = await sb.from('customers').select('company_name, email, billing_email, phone').eq('id', j.customer_id).maybeSingle(); cust = c || null; }
  }
  const isInv = doc.kind === 'invoice', no = doc.doc_number || ('#' + doc.id);
  const email = doc.customer_email || (cust && (cust.billing_email || cust.email)) || '', phone = (cust && cust.phone) || '';
  document.querySelectorAll('.sd-modal').forEach(x => x.remove());
  const ov = document.createElement('div'); ov.className = 'sd-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', SD_T('Send to customer'));
  ov.innerHTML = `<div class="sd-card">
    <div class="sd-head"><div><h3>${esc(SD_T(isInv ? 'Send the invoice' : 'Send the estimate'))} <span class="sd-mono">${esc(no)}</span></h3><p>${esc(doc.customer_name || '')} · ${esc(sdMoney(doc.total))}</p></div>
      <button type="button" class="sd-x" data-sdx aria-label="${esc(SD_T('Close'))}">×</button></div>
    <div class="sd-cols">
      <section class="sd-paperwrap" aria-label="${esc(SD_T('What the customer gets'))}">
        <div class="sd-ptools"><b>${esc(SD_T('What the customer gets'))}</b><span class="sd-pages" id="sdPages"></span>
          <button type="button" class="sd-tool" id="sdPrint" disabled>⎙ ${esc(SD_T('Print'))}</button><a class="sd-tool is-off" id="sdDl" aria-disabled="true">⤓ ${esc(SD_T('Download'))}</a></div>
        <div class="sd-paper" id="sdPaper"><div class="sd-wait"><span class="scan-spin"></span>${esc(SD_T('Getting the document…'))}</div></div>
      </section>
      <section class="sd-how">
        <label class="sd-opt"><input type="checkbox" id="sdEmailOn"${email ? ' checked' : ''}><span><b>✉ ${esc(SD_T('Email'))}</b><small>${esc(SD_T(isInv ? 'The invoice as a PDF' : 'A link to view and approve the estimate, and the PDF'))}</small></span></label>
        <input type="email" class="sd-in" id="sdTo" value="${esc(email)}" placeholder="${esc(SD_T('customer@example.com'))}" aria-label="${esc(SD_T('Email address'))}">
        <label class="sd-opt"><input type="checkbox" id="sdSmsOn"><span><b>💬 ${esc(SD_T('Text message'))}</b><small>${esc(SD_T('Opens your Messages app with the text and the link'))}</small></span></label>
        <input type="tel" class="sd-in" id="sdPhone" value="${esc(phone)}" placeholder="${esc(SD_T('Phone number'))}" aria-label="${esc(SD_T('Phone number'))}">
        <textarea class="sd-in" id="sdMsg" rows="3" maxlength="600" placeholder="${esc(SD_T('A short note for the text (optional)'))}" aria-label="${esc(SD_T('A short note for the text (optional)'))}"></textarea>
        ${isInv ? '' : `<button type="button" class="sd-link" id="sdCopy">🔗 ${esc(SD_T('Copy the approval link'))}</button>`}
        <p class="form-error" id="sdErr" role="alert"></p>
        <div class="sd-foot"><button type="button" class="ghost-btn" data-sdx>${esc(SD_T('Cancel'))}</button><button type="button" class="sd-go" id="sdGo"></button></div>
      </section></div></div>`;
  document.body.appendChild(ov);
  const $ = id => ov.querySelector('#' + id);
  let open = true, url = null;
  const close = () => { open = false; ov.remove(); document.removeEventListener('keydown', onKey, true); if(url) URL.revokeObjectURL(url); };
  const onKey = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };   // only this window
  document.addEventListener('keydown', onKey, true);
  ov.querySelectorAll('[data-sdx]').forEach(b => b.onclick = close);
  ov.addEventListener('click', e => { if(e.target === ov) close(); });
  const count = () => { const n = ($('sdEmailOn').checked ? 1 : 0) + ($('sdSmsOn').checked ? 1 : 0); $('sdGo').textContent = '➤ ' + SD_T(n === 2 ? 'Send both' : 'Send'); $('sdGo').disabled = !n; };
  ['sdEmailOn', 'sdSmsOn'].forEach(id => $(id).onchange = count); count();
  $('sdTo').oninput = () => { if($('sdTo').value.trim()) $('sdEmailOn').checked = true; count(); };
  $('sdPhone').oninput = () => { if($('sdPhone').value.trim()) $('sdSmsOn').checked = true; count(); };
  // the paper on the left
  (async () => {
    const box = $('sdPaper');
    try {
      const blob = typeof fetchInvoicePdfBlob === 'function' ? await fetchInvoicePdfBlob(doc.id) : null;
      if(!open || !blob) return;
      url = URL.createObjectURL(blob);
      const fn = (doc.doc_number || ((doc.kind || 'invoice') + '-' + doc.id)) + '.pdf';
      const dl = $('sdDl'); dl.href = url; dl.download = fn; dl.classList.remove('is-off'); dl.removeAttribute('aria-disabled');
      const pr = $('sdPrint'); pr.disabled = typeof printPdfBlob !== 'function'; pr.onclick = () => printPdfBlob(blob, fn);
      const n = typeof renderPdfInto === 'function' ? await renderPdfInto(box, blob, () => open) : 0;
      if(open && n) $('sdPages').textContent = SD_T(n === 1 ? '{n} page' : '{n} pages', { n });
    } catch(e){
      if(open) box.innerHTML = `<div class="sd-wait"><b>${esc(SD_T('The document could not be shown here.'))}</b><span class="meta">${esc(e && e.message ? e.message : '')}</span></div>`;
    }
  })();
  // an estimate's approval link (sending it marks the estimate as sent, as before)
  const token = async () => {
    if(isInv) return null;
    if(doc.status === 'sent' && doc.approval_token) return doc.approval_token;
    const { data, error: e } = await sb.rpc('send_estimate_for_approval', { p_invoice: doc.id });
    if(e){ $('sdErr').textContent = e.message; return null; }
    doc.status = 'sent'; doc.approval_token = data; return data;
  };
  const link = t => (typeof approvalLink === 'function' ? approvalLink(t) : location.origin + '/approve.html?t=' + t);
  if($('sdCopy')) $('sdCopy').onclick = async () => { const t = await token(); if(!t) return; if(typeof copyText === 'function') await copyText(link(t)); if(typeof recordsToast === 'function') recordsToast(SD_T('Link copied')); };
  $('sdGo').onclick = async () => {
    const err = $('sdErr'); err.textContent = '';
    const wantEmail = $('sdEmailOn').checked, wantSms = $('sdSmsOn').checked;
    const to = $('sdTo').value.trim(), ph = $('sdPhone').value.trim(), msg = $('sdMsg').value.trim();
    if(wantEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)){ err.textContent = SD_T('Enter the customer’s email address.'); $('sdTo').focus(); return; }
    if(wantSms && ph.replace(/\D/g, '').length < 7){ err.textContent = SD_T('Enter the customer’s phone number.'); $('sdPhone').focus(); return; }
    if(!(Number(doc.total) > 0)){ err.textContent = SD_T('The total is $0. Add the work first.'); return; }
    const go = $('sdGo'); go.disabled = true; go.classList.add('d2-busy');
    const done = () => { go.disabled = false; go.classList.remove('d2-busy'); };
    const t = await token(); if(!isInv && !t){ done(); return; }
    let sent = 0;
    if(wantEmail){
      if(to !== doc.customer_email) await sb.from('invoices').update({ customer_email: to }).eq('id', doc.id);
      const { data, error: e } = await sb.functions.invoke('send-invoice-email', { body: { invoiceId: doc.id, recipientEmail: to } });
      if(e || (data && data.error)){ err.textContent = SD_T('The email did not go out. Try again.'); done(); return; }
      sent++;
    }
    if(wantSms){
      const body = [msg, isInv ? SD_T('Invoice {n}: {t}', { n: no, t: sdMoney(doc.total) }) : SD_T('Estimate {n}: {t}. View and approve: {l}', { n: no, t: sdMoney(doc.total), l: link(t) })].filter(Boolean).join('\n');
      location.href = 'sms:' + encodeURIComponent(ph) + '?&body=' + encodeURIComponent(body);
      sent++;
    }
    close();
    if(typeof recordsToast === 'function') recordsToast(wantEmail ? SD_T('Emailed to {e}', { e: to }) : SD_T('Text ready in Messages'));
    if(typeof notifyKick === 'function') notifyKick();
    if(typeof opts.onDone === 'function') opts.onDone(sent);
  };
  setTimeout(() => { const f = email ? $('sdGo') : $('sdTo'); if(f && open) f.focus(); }, 40);
}
