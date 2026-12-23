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
  // v2.65 (Douglas: "send button is working very slow, once its hit, should wait seconds"): opts.have = what the page already knows,
  // shown at once; the saved document is read behind it and Send waits for that. opts.before = save the last typing first.
  const load = async () => {
    if(typeof opts.before === 'function') await opts.before();
    const [d, li] = await Promise.all([sb.from('invoices').select('*').eq('id', docId).maybeSingle(),
      sb.from('invoice_items').select('description, quantity, unit_price, item_type, service_title, line_kind, customer_decision, card_fee_pct').eq('invoice_id', docId).order('sort_order').order('id')]);
    if(d.error || !d.data) throw (d.error || { message: '' });
    const out = { doc: d.data, cust: null, unit: null, lines: (li.data || []).filter(l => l.customer_decision !== 'declined') };
    if(out.doc.job_id) try {
      const { data: j } = await sb.from('jobs').select('customer_id, unit_id').eq('id', out.doc.job_id).maybeSingle();
      const [c, u] = await Promise.all([j && j.customer_id ? sb.from('customers').select('company_name, email, billing_email, phone').eq('id', j.customer_id).maybeSingle() : { data: null },
        j && j.unit_id ? sb.from('units').select('unit_number, vin, year, make, model').eq('id', j.unit_id).maybeSingle() : { data: null }]);
      out.cust = c.data || null; out.unit = u.data || null;
    } catch(_){}
    return out;
  };
  let ready = !opts.have, fresh = load(), doc, cust, unit, lines;
  if(opts.have){ doc = Object.assign({}, opts.have.doc); cust = opts.have.cust || null; unit = opts.have.unit || null; lines = opts.have.lines || null; fresh.catch(() => {}); }
  else { try { ({ doc, cust, unit, lines } = await fresh); } catch(e){ if(typeof relayFail === 'function') relayFail(e || {}, 'Could not open the document'); return; } }
  const isInv = doc.kind === 'invoice', no = doc.doc_number || ('#' + doc.id);
  const email = doc.customer_email || (cust && (cust.billing_email || cust.email)) || '', phone = (cust && cust.phone) || '';
  const wait = `<div class="sd-wait"><span class="scan-spin"></span>${esc(SD_T('Getting the document…'))}</div>`;
  document.querySelectorAll('.sd-modal').forEach(x => x.remove());
  const ov = document.createElement('div'); ov.className = 'sd-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', SD_T('Send to customer'));
  ov.innerHTML = `<div class="sd-card">
    <div class="sd-head"><div><h3>${esc(SD_T(isInv ? 'Send the invoice' : 'Send the estimate'))} <span class="sd-mono">${esc(no)}</span></h3><p id="sdWho">${esc(doc.customer_name || (cust && cust.company_name) || '')} · ${esc(sdMoney(doc.total))}</p></div>
      <button type="button" class="sd-x" data-sdx aria-label="${esc(SD_T('Close'))}">×</button></div>
    <div class="sd-cols">
      <section class="sd-paperwrap" aria-label="${esc(SD_T('What the customer gets'))}">
        <div class="sd-ptools"><b>👁 ${esc(SD_T('Customer preview'))}</b><span class="sd-pages" id="sdPages"></span>
          <button type="button" class="sd-tool" id="sdPdfToggle">${esc(SD_T('View the PDF'))}</button><button type="button" class="sd-tool" id="sdPrint" disabled>${relayIc('print')} ${esc(SD_T('Print'))}</button><a class="sd-tool is-off" id="sdDl" aria-disabled="true">${relayIc('down')} ${esc(SD_T('Download'))}</a></div>
        <div class="sd-paper" id="sdCardWrap">${lines ? sdPreviewCard(doc, cust, unit, lines) : wait}</div>
        <div class="sd-paper hidden" id="sdPaper"><div class="sd-wait"><span class="scan-spin"></span>${esc(SD_T('Getting the document…'))}</div></div>
      </section>
      <section class="sd-how">
        <label class="sd-opt"><input type="checkbox" id="sdEmailOn"${email ? ' checked' : ''}><span><b>✉ ${esc(SD_T('Email'))}</b><small>${esc(SD_T(isInv ? 'The invoice as a PDF' : 'A link to view and approve the estimate, and the PDF'))}</small></span></label>
        <input type="email" class="sd-in" id="sdTo" value="${esc(email)}" placeholder="${esc(SD_T('customer@example.com'))}" aria-label="${esc(SD_T('Email address'))}">
        <div id="sdMore"></div><button type="button" class="sd-link" id="sdAddEmail">+ ${esc(SD_T('Add email address'))}</button>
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
  const count = () => { const n = ($('sdEmailOn').checked ? 1 : 0) + ($('sdSmsOn').checked ? 1 : 0); $('sdGo').innerHTML = relayIc('send') + ' ' + esc(SD_T(n === 2 ? 'Send both' : 'Send')); $('sdGo').disabled = !n; };
  ['sdEmailOn', 'sdSmsOn'].forEach(id => $(id).onchange = count); count();
  $('sdAddEmail').onclick = () => { if(ov.querySelectorAll('.sd-extra').length >= 4) return; $('sdMore').insertAdjacentHTML('beforeend', `<div class="sd-extra"><input type="email" class="sd-in" placeholder="${esc(SD_T('another@example.com'))}" aria-label="${esc(SD_T('Email address'))}"><button type="button" class="sd-x2" aria-label="${esc(SD_T('Remove'))}">×</button></div>`);
    const row = $('sdMore').lastElementChild; row.querySelector('button').onclick = () => row.remove(); row.querySelector('input').focus(); $('sdEmailOn').checked = true; count(); };
  $('sdPdfToggle').onclick = () => { const pdf = $('sdPaper').classList.toggle('hidden'); $('sdCardWrap').classList.toggle('hidden', !pdf); $('sdPdfToggle').textContent = SD_T(pdf ? 'View the PDF' : 'Customer preview'); };
  $('sdTo').oninput = () => { if($('sdTo').value.trim()) $('sdEmailOn').checked = true; count(); };
  $('sdPhone').oninput = () => { if($('sdPhone').value.trim()) $('sdSmsOn').checked = true; count(); };
  // the saved document arrived: the page shows it (what you typed here stays)
  if(!ready) fresh.then(f => {
    ready = true; if(!open) return;
    Object.assign(doc, f.doc); cust = f.cust || cust; unit = f.unit || unit; lines = f.lines;
    $('sdCardWrap').innerHTML = sdPreviewCard(doc, cust, unit, lines);
    $('sdWho').textContent = `${doc.customer_name || (cust && cust.company_name) || ''} · ${sdMoney(doc.total)}`;
    const em = doc.customer_email || (cust && (cust.billing_email || cust.email)) || '';
    if(em && $('sdTo').value === email && em !== email){ $('sdTo').value = em; $('sdEmailOn').checked = true; count(); }
    if(!$('sdPhone').value && cust && cust.phone) $('sdPhone').value = cust.phone;
  }, e => { if(open) $('sdErr').textContent = SD_T('Could not open the document') + (e && e.message ? ': ' + e.message : ''); });
  // the paper (the PDF), behind View the PDF
  let pdfLoaded = false;
  const loadPdf = async () => { if(pdfLoaded) return; pdfLoaded = true; await (async () => {
    const box = $('sdPaper');
    try {
      await fresh;   // the last typing is saved first, so the paper is the current one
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
  })(); };
  { const t = $('sdPdfToggle'), old = t.onclick; t.onclick = () => { old(); if(!$('sdPaper').classList.contains('hidden')) loadPdf(); }; }
  $('sdPrint').disabled = false; $('sdPrint').onclick = async () => { await loadPdf(); if(url && typeof printPdfBlob === 'function'){ const b = await fetch(url).then(r => r.blob()); printPdfBlob(b, (doc.doc_number || 'document') + '.pdf'); } };
  // an estimate's approval link (sending it marks the estimate as sent, as before)
  const token = async () => {
    if(isInv) return null;
    try { await fresh; } catch(e){ $('sdErr').textContent = SD_T('Could not open the document'); return null; }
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
    const extra = [...ov.querySelectorAll('.sd-extra input')].map(i => i.value.trim()).filter(Boolean);
    const badX = extra.find(x => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)); if(wantEmail && badX){ err.textContent = SD_T('Check this email address: {e}', { e: badX }); return; }
    if(wantSms && ph.replace(/\D/g, '').length < 7){ err.textContent = SD_T('Enter the customer’s phone number.'); $('sdPhone').focus(); return; }
    { const g0 = $('sdGo'); g0.disabled = true; g0.classList.add('d2-busy');
      try { await fresh; } catch(e){ err.textContent = SD_T('Could not open the document'); return; } finally { g0.disabled = false; g0.classList.remove('d2-busy'); } }
    if(!open) return;
    if(!(Number(doc.total) > 0)){ err.textContent = SD_T('The total is $0. Add the work first.'); return; }
    const go = $('sdGo'); go.disabled = true; go.classList.add('d2-busy');
    const done = () => { go.disabled = false; go.classList.remove('d2-busy'); };
    const t = await token(); if(!isInv && !t){ done(); return; }
    let sent = 0;
    if(wantEmail){
      if(to !== doc.customer_email) await sb.from('invoices').update({ customer_email: to }).eq('id', doc.id);
      for(const addr of [to].concat(extra)){
        const { data, error: e } = await sb.functions.invoke('send-invoice-email', { body: { invoiceId: doc.id, recipientEmail: addr } });
        if(e || (data && data.error)){ err.textContent = SD_T('The email to {e} did not go out. Try again.', { e: addr }); done(); return; }
        sent++;
      }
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

// BigShop's customer preview card: the document as the customer will read it (estimate #, customer, vehicle, services, summary, total)
function sdPreviewCard(doc, cust, unit, lines){
  const isInv = doc.kind === 'invoice', by = {}, svc = [];
  lines.forEach(l => { const t = (l.service_title || '').trim() || SD_T('Work'); if(!(t in by)){ by[t] = []; svc.push(t); } by[t].push(l); });
  const amt = l => Number(l.quantity || 0) * Number(l.unit_price || 0);
  const kind = l => l.line_kind === 'tire' ? 'tire' : l.item_type === 'part' ? 'part' : l.item_type === 'labor' ? 'labor' : 'fee';
  const sum = k => lines.filter(l => kind(l) === k).reduce((t, l) => t + amt(l), 0);
  const row = (k, v, cls) => v ? `<div class="sd-c-r${cls ? ' ' + cls : ''}"><span>${esc(SD_T(k))}</span><span>${v}</span></div>` : '';
  return `<div class="sd-card-doc"><div class="sd-c-top"><span class="sd-c-ic">▤</span><div><b>${esc(SD_T(isInv ? 'Invoice' : 'Estimate'))} #${esc(doc.doc_number || doc.id)}</b><small>${esc(unit ? [unit.year, unit.make, unit.model].filter(Boolean).join(' ') : (doc.unit_number || ''))}</small></div><span class="sd-c-tag">${esc(SD_T(isInv ? 'Invoice' : 'Estimate'))}</span></div>
    <div class="sd-c-two"><div><small>${esc(SD_T('Customer'))}</small><b>${esc(cust ? cust.company_name : (doc.customer_name || ''))}</b></div><div><small>${esc(SD_T('Vehicle'))}</small><b>${esc(unit ? [unit.year, unit.make, unit.model].filter(Boolean).join(' ') || unit.unit_number : (doc.unit_number || ''))}</b>${unit && unit.vin ? `<small class="sd-mono">VIN: ${esc(unit.vin)}</small>` : ''}</div></div>
    <div class="sd-c-h">${esc(SD_T('Services'))}</div>${svc.map(t => `<div class="sd-c-svc"><span>🔧 ${esc(t)}<small>${esc(['labor', 'part', 'tire'].map(k => { const n = by[t].filter(l => kind(l) === k).length; return n ? SD_T(k === 'labor' ? '{n} labor' : k === 'part' ? (n === 1 ? '{n} part' : '{n} parts') : (n === 1 ? '{n} tire' : '{n} tires'), { n }) : ''; }).filter(Boolean).join(' · '))}</small></span><b>${sdMoney(by[t].reduce((x, l) => x + amt(l), 0))}</b></div>`).join('') || `<p class="sd-c-none">${esc(SD_T('No services yet.'))}</p>`}
    <div class="sd-c-sum"><div class="sd-c-h">$ ${esc(SD_T('Summary'))}</div>${row('Labor', sum('labor') ? sdMoney(sum('labor')) : '')}${row('Parts', sum('part') ? sdMoney(sum('part')) : '')}${row('Tires', sum('tire') ? sdMoney(sum('tire')) : '')}${row('Fees', sum('fee') ? sdMoney(sum('fee')) : '')}
      ${row(cprDiscLabel(doc), Number(doc.discount_amount) > 0 ? '−' + sdMoney(doc.discount_amount) : '', 'is-good')}${row('Tax', Number(doc.tax_amount) > 0 ? sdMoney(doc.tax_amount) : '')}${row('Total', sdMoney(doc.total), 'is-total')}</div></div>`;
}
