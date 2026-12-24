// ============================================================
// RelayFleet — QuickBooks Online, step 2: Settings → Integrations → "QuickBooks Online" connect card
// (migration 0107, Edge Function "qbo-auth"; plan docs/QUICKBOOKS-AUDIT-AND-PLAN-2026-12-18.md, approved by Douglas 18 Dec 2026).
// Each shop connects ITS OWN QuickBooks company. Only the OWNER connects or disconnects; office staff and the accountant
// see the status. The keys never reach the browser: the page only gets a status. Nothing is sent to QuickBooks yet —
// customers, estimates and invoices come in the next steps. The CSV download files stay below as before.
// ============================================================
const QBO = { status: null, busy: false };
// Intuit sends the browser back to relayfleet.us/?qbo=<word>; read it once and take it out of the address straight away
const QBO_RETURN = (() => {
  try {
    const u = new URL(window.location.href), w = u.searchParams.get('qbo');
    if(!w) return null;
    u.searchParams.delete('qbo'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    return /^(connected|denied|expired|taken|notready|failed)$/.test(w) ? w : 'failed';
  } catch(_){ return null; }
})();
const QBO_RETURN_TEXT = {
  denied: 'You pressed Cancel in QuickBooks, so nothing was connected.',
  expired: 'That QuickBooks sign-in took too long or was already used. Press Connect to QuickBooks again.',
  taken: 'That QuickBooks company is already connected to another shop in Relay. Nothing was connected.',
  notready: 'QuickBooks is not set up on Relay\'s side yet. Nothing was connected.',
  failed: 'QuickBooks could not be connected. Try again; if it keeps happening, tell Relay support.' };
let qboReturnShown = false;

async function qboInvoke(body){
  const { data, error } = await sb.functions.invoke('qbo-auth', { body });
  if(error){
    let msg = null;
    try { const r = error.context; if(r && typeof r.json === 'function'){ const j = await r.clone().json(); msg = j && (j.error || j.message); } } catch(_){}
    return { data: null, error: { message: msg || error.message || 'No answer from the server' } };
  }
  if(!data || data.ok === false) return { data, error: { message: (data && data.error) || 'No answer from the server' } };
  return { data, error: null };
}
function qboGo(url){ window.location.assign(url); }
const qboWhen = ts => { if(!ts) return ''; try { return new Date(ts).toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' }); } catch(_){ return ''; } };

async function qboLiveBox(force){
  const box = document.getElementById('qboLiveBox');
  if(!box || typeof session === 'undefined' || !session) return;
  // only when Integrations is open (or the person just came back from Intuit): no extra server call on every sign-in
  const panel = document.getElementById('shop-integrations');
  if(!force && !(QBO_RETURN && !qboReturnShown) && panel && panel.classList.contains('hidden')) return;
  // the person just came back from Intuit: open Integrations and say what happened (once)
  if(QBO_RETURN && !qboReturnShown){
    qboReturnShown = true;
    const t = document.querySelector('.dash-tab[data-target="shop-integrations"]'); if(t && !t.classList.contains('hidden')) t.click();
    if(QBO_RETURN === 'connected') recordsToast(relayFmt('QuickBooks is connected.'));
    else relayNotice(relayFmt(QBO_RETURN_TEXT[QBO_RETURN]), { kind: 'info', title: relayFmt('QuickBooks') });
  }
  const { data, error } = await qboInvoke({ action: 'status' });
  if(error || !data){ box.innerHTML = ''; return; }        // before migration 0107 / the function, or someone who does not use it
  QBO.status = data;
  const c = data.connection, sandbox = data.environment === 'sandbox';
  const test = sandbox ? `<span class="qbo-tag">${esc(relayFmt('Test company (sandbox)'))}</span>` : '';
  let body;
  if(!data.ready){
    body = `<p class="meta">${esc(relayFmt('A live connection to QuickBooks Online is being set up. Until it is ready, use the download files below.'))}</p>`;
  } else if(!c){
    const last = data.last_company;
    body = `<p class="meta">${esc(relayFmt('Connect your shop\'s own QuickBooks Online company. You sign in at QuickBooks (Intuit) — Relay never sees your QuickBooks password.'))}</p>
      <p class="meta">${esc(relayFmt('This first step only makes the connection. Sending customers, estimates and invoices comes next.'))}</p>
      ${last && last.company_name ? `<p class="meta">${esc(relayFmt('Was connected to {c} until {d}.', { c: last.company_name, d: qboWhen(last.disconnected_at) }))}</p>` : ''}
      ${data.can_manage ? `<div class="mc-acts"><button type="button" class="qbo-connect" id="qboConnect">${esc(relayFmt('Connect to QuickBooks'))}</button>${test}</div>`
        : `<p class="meta">${esc(relayFmt('The shop owner can connect it.'))}</p>`}`;
  } else {
    const bad = c.status === 'reconnect_needed';
    body = `<div class="mc-card${bad ? ' bad' : ''}">
      <div class="mc-line"><b>${esc(c.company_name || relayFmt('QuickBooks company {id}', { id: c.realm_id }))}</b>${test}</div>
      <div class="meta">${esc(relayFmt('Connected {d}', { d: qboWhen(c.connected_at) }))}${c.connected_by_name ? ' · ' + esc(relayFmt('by {n}', { n: c.connected_by_name })) : ''}</div>
      ${bad ? `<p class="form-error">${esc(relayFmt('QuickBooks needs to be reconnected: {e}', { e: c.last_error || relayFmt('the connection ended.') }))}</p>`
        : c.last_error ? `<p class="form-error">${esc(c.last_error)}</p>` : ''}
      <div class="mc-acts">
        ${bad && data.can_manage ? `<button type="button" class="qbo-connect" id="qboConnect">${esc(relayFmt('Reconnect QuickBooks'))}</button>` : ''}
        ${bad ? '' : `<button type="button" class="ghost-btn" id="qboCheck">${esc(relayFmt('Check connection'))}</button>`}
        ${data.can_manage ? `<button type="button" class="text-btn danger" id="qboDisconnect">${esc(relayFmt('Disconnect'))}</button>` : ''}
      </div></div>${bad ? '' : '<div id="qboMore" class="qbo-more"></div>'}`;
  }
  box.innerHTML = `<div class="card qbo-card qbo-live"><div class="qbo-head"><div><h3>${esc(relayFmt('QuickBooks Online'))}</h3></div></div>${body}<p class="form-error" id="qboLiveErr" role="alert"></p></div>`;

  const err = m => { const e = document.getElementById('qboLiveErr'); if(e) e.textContent = m || ''; };
  if(document.getElementById('qboMore')) qboMore();   // step 3: accounts, customers, history
  const go = document.getElementById('qboConnect'); if(go) go.onclick = async () => {
    if(QBO.busy) return; QBO.busy = true; go.disabled = true; err('');
    const { data: d2, error: e2 } = await qboInvoke({ action: 'start' });
    QBO.busy = false;
    if(e2 || !d2 || !/^https:\/\/appcenter\.intuit\.com\//.test(d2.url || '')){ go.disabled = false; err(e2 ? e2.message : relayFmt('No answer from the server')); return; }
    setTimeout(() => { go.disabled = false; }, 5000);   // the person may come Back from QuickBooks to this same page
    qboGo(d2.url);          // QuickBooks' own sign-in page; it sends you back here
  };
  const ck = document.getElementById('qboCheck'); if(ck) ck.onclick = async () => {
    ck.disabled = true; err('');
    const { data: d2, error: e2 } = await qboInvoke({ action: 'check' });
    ck.disabled = false;
    if(e2){ err(e2.message); if(d2 && d2.reconnect) qboLiveBox(true); return; }
    recordsToast(relayFmt('QuickBooks answered: {c}', { c: d2.company_name || relayFmt('connected') }));
    qboLiveBox(true);
  };
  const dc = document.getElementById('qboDisconnect'); if(dc) dc.onclick = async () => {
    if(!(await relayConfirm({ message: relayFmt('Disconnect QuickBooks ({c})? Relay stops talking to it and deletes its keys. Nothing in QuickBooks or in Relay is deleted.', { c: (c && c.company_name) || '' }),
      confirmText: relayFmt('Disconnect'), danger: true }))) return;
    const { error: e2 } = await qboInvoke({ action: 'disconnect' });
    if(e2){ relayFail(e2, 'Could not disconnect'); return; }
    recordsToast(relayFmt('QuickBooks disconnected'));
    qboLiveBox(true);
  };
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="shop-integrations"], [data-navfly="tab:shop-integrations"]')) setTimeout(() => qboLiveBox(true), 80);
});

// ============================================================
// QuickBooks step 3 (migration 0108, Edge Function "qbo-sync"; Douglas 18 Dec 2026 "Go step 3"):
// "Match your accounts" (the owner picks from the shop's own QuickBooks lists; never guessed), "Customers" (a preview of
// both lists side by side; only what the owner ticks is linked, brought into Relay or added to QuickBooks), and the history.
// Office staff and the accountant see the summary and the history only.
// ============================================================
const QBO_PAY_METHODS = [['cash', 'Cash'], ['check', 'Check'], ['card', 'Card'], ['ach', 'ACH / bank transfer'], ['zelle', 'Zelle'], ['money_code', 'Money code'], ['other', 'Other']];
const QBO_KINDS = [['labor', 'Labor'], ['part', 'Parts'], ['fee', 'Fees'], ['mileage', 'Mileage / travel'], ['other', 'Other charges'], ['card_fee', 'Card fee']];
async function qboSync(body){
  const { data, error } = await sb.functions.invoke('qbo-sync', { body });
  if(error){
    let msg = null;
    try { const r = error.context; if(r && typeof r.json === 'function'){ const j = await r.clone().json(); msg = j && (j.error || j.message); } } catch(_){}
    return { data: null, error: { message: msg || error.message || relayFmt('No answer from the server') } };
  }
  if(!data || data.ok === false) return { data, error: { message: (data && data.error) || relayFmt('No answer from the server') } };
  return { data, error: null };
}
const qboStamp = ts => { try { return new Date(ts).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }); } catch(_){ return ''; } };

async function qboMore(){
  const box = document.getElementById('qboMore'); if(!box) return;
  const [{ data: ov, error }, qr] = await Promise.all([sb.rpc('qbo_overview'), sb.rpc('qbo_queue')]);
  if(error || !ov || !ov.connected){ box.innerHTML = ''; return; }        // before migration 0108
  QBO.overview = ov;
  const qu = (qr && !qr.error && qr.data) || null;                       // null before migration 0109
  const m = ov.mapping || {}, cu = ov.customers || { relay: 0, linked: 0 };
  const mapLine = ov.mapping_complete
    ? `<span class="qbo-ok">✓ ${esc(relayFmt('Accounts matched'))}</span> <span class="meta">${esc(QBO_KINDS.map(([k, l]) => relayFmt(l) + ' → ' + ((m[k] && m[k].name) || '?')).join(' · '))}</span>`
    : `<span class="qbo-warn">${esc(relayFmt('Accounts not matched yet. Nothing will be sent to QuickBooks until they are.'))}</span>`;
  const log = (ov.log || []).slice(0, 8);
  box.innerHTML = `<div class="qbo-sec"><h4>${esc(relayFmt('1. Match your accounts'))}</h4><div>${mapLine}</div>
      ${ov.can_manage ? `<button type="button" class="ghost-btn" id="qboMapBtn">${esc(relayFmt(ov.mapping_complete ? 'Change' : 'Match accounts'))}</button>` : ''}</div>
    <div class="qbo-sec"><h4>${esc(relayFmt('2. Customers'))}</h4>
      <div class="meta">${esc(relayFmt('{n} of {m} Relay customers are linked to QuickBooks.', { n: cu.linked, m: cu.relay }))}</div>
      ${ov.can_manage ? `<button type="button" class="ghost-btn" id="qboCustBtn">${esc(relayFmt('Match customers'))}</button>` : ''}</div>
    ${qu ? qboDocsHtml(ov, qu) : ''}
    ${log.length ? `<details class="qbo-sec qbo-hist"><summary>${esc(relayFmt('History'))}</summary><ul>${log.map(l => `<li class="${l.status === 'ok' ? '' : 'bad'}"><span class="meta">${esc(qboStamp(l.at))}</span> ${esc(l.message || l.action)}${l.by ? ` <span class="meta">· ${esc(l.by)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}`;
  const mb = document.getElementById('qboMapBtn'); if(mb) mb.onclick = () => qboMapDialog();
  const cb = document.getElementById('qboCustBtn'); if(cb) cb.onclick = () => qboCustDialog();
  if(qu) qboDocsWire(ov, qu);
}

// ---------- step 4 (migration 0109): invoices and estimates ----------
function qboDocsHtml(ov, qu){
  const c = qu.counts || {}, n = k => Number(c[k] || 0);
  const canAct = typeof session !== 'undefined' && session && session.role === 'shop';      // owner and office staff (not the accountant)
  const state = qu.auto
    ? `<span class="qbo-ok">✓ ${esc(relayFmt('Sending automatically'))}</span> <span class="meta">${esc(relayFmt('invoices and estimates from {d} on, when they are no longer drafts', { d: qboWhen(qu.start_date) }))}</span>`
    : `<span class="meta">${esc(relayFmt('Not sending yet.'))}</span>`;
  const counts = [['synced', 'In QuickBooks'], ['pending', 'Waiting'], ['processing', 'Sending'], ['needs_attention', 'Needs attention'], ['failed', 'Failed']]
    .filter(([k]) => n(k) || k === 'synced').map(([k, l]) => `<span class="qbo-count ${k}">${esc(relayFmt(l))}: <b>${n(k)}</b></span>`).join(' ');
  const probs = (qu.problems || []).slice(0, 20);
  return `<div class="qbo-sec"><h4>${esc(relayFmt('3. Invoices and estimates'))}</h4><div>${state}</div>
    ${qu.auto || n('synced') ? `<div class="qbo-counts">${counts}</div>` : ''}
    ${qu.last_synced_at ? `<div class="meta">${esc(relayFmt('Last sent {t}', { t: qboStamp(qu.last_synced_at) }))}</div>` : ''}
    ${qu.payments ? `<div class="meta qbo-paycount">${esc(relayFmt('Payments: {a} sent to QuickBooks, {b} brought in from QuickBooks', { a: qu.payments.sent || 0, b: qu.payments.received || 0 }))}${qu.payments.last_check ? ' · ' + esc(relayFmt('last checked {t}', { t: qboStamp(qu.payments.last_check) })) : ''}</div>
      ${qu.payments.last_error ? `<p class="form-error">${esc(relayFmt('Checking QuickBooks for payments failed: {e}', { e: qu.payments.last_error }))}</p>` : ''}` : ''}
    <div class="mc-acts">
      ${ov.can_manage ? (qu.auto ? `<button type="button" class="text-btn danger" id="qboAutoOff">${esc(relayFmt('Stop sending'))}</button>`
        : `<button type="button" class="ghost-btn" id="qboAutoOn"${ov.mapping_complete ? '' : ' disabled'}>${esc(relayFmt('Start sending'))}</button>`) : ''}
      ${canAct && (qu.auto || n('pending') || n('failed')) ? `<button type="button" class="ghost-btn" id="qboSyncNow">${esc(relayFmt('Sync now'))}</button>` : ''}
      ${canAct && qu.auto && (n('needs_attention') + n('failed')) > 1 ? `<button type="button" class="ghost-btn" id="qboRetryAll">${esc(relayFmt('Retry all ({n})', { n: n('needs_attention') + n('failed') }))}</button>` : ''}
    </div>
    ${ov.can_manage && !qu.auto && !ov.mapping_complete ? `<p class="meta">${esc(relayFmt('Match your accounts first.'))}</p>` : ''}
    ${qu.auto && !qu.payments ? `<p class="meta">${esc(relayFmt('Payments are not sent yet: an invoice paid in Relay still shows as unpaid in QuickBooks until the payments step.'))}</p>` : ''}
    ${probs.length ? `<ul class="qbo-probs">${probs.map(p => `<li class="${p.status}"><div>${p.entity === 'payment' ? `<span class="qbo-tag2 pay">${esc(relayFmt('Payment'))}</span> ` : ''}<b>${esc(p.doc_number || (p.relay_id > 0 ? '#' + p.relay_id : relayFmt('QuickBooks payment')))}</b> ${esc(p.customer || '')}
        <span class="qbo-tag2">${esc(relayFmt(p.status === 'failed' ? 'Failed' : 'Needs attention'))}</span><div class="meta">${esc(p.error || '')}</div></div>
        ${canAct ? `<button type="button" class="ghost-btn" data-qboretry="${esc(p.entity)}:${p.relay_id}">${esc(relayFmt(p.entity === 'payment' && p.relay_id < 0 ? 'Mark handled' : 'Retry'))}</button>` : ''}</li>`).join('')}</ul>` : ''}
  </div>`;
}
function qboDocsWire(ov, qu){
  const err = m => { const e = document.getElementById('qboLiveErr'); if(e) e.textContent = m || ''; };
  const on = document.getElementById('qboAutoOn'); if(on) on.onclick = () => qboAutoDialog();
  const off = document.getElementById('qboAutoOff'); if(off) off.onclick = async () => {
    if(!(await relayConfirm({ message: relayFmt('Stop sending invoices and estimates to QuickBooks? Whatever is still waiting is not sent. What is already there stays there.'), confirmText: relayFmt('Stop sending') }))) return;
    const { data: st, error } = await sb.rpc('qbo_settings_save', { p_auto: false, p_start: null });
    if(error){ err(error.message); return; }
    recordsToast(st && st.dropped ? relayFmt('Sending to QuickBooks stopped ({n} waiting not sent)', { n: st.dropped }) : relayFmt('Sending to QuickBooks stopped')); qboMore();
  };
  const ra = document.getElementById('qboRetryAll'); if(ra) ra.onclick = async () => {
    if(!(await relayConfirm({ message: relayFmt('Send every document that failed or needs attention again? Each one is checked again against QuickBooks first; nothing paid, voided or changed there is overwritten.'), confirmText: relayFmt('Retry all') }))) return;
    ra.disabled = true; err('');
    const { data: n2, error } = await sb.rpc('qbo_job_retry_all');
    if(error){ err(error.message); ra.disabled = false; return; }
    recordsToast(relayFmt('{n} back in the queue', { n: n2 || 0 }));
    await qboSync({ action: 'sync_now' });
    qboMore();
  };
  const sn = document.getElementById('qboSyncNow'); if(sn) sn.onclick = async () => {
    sn.disabled = true; err('');
    const { data, error } = await qboSync({ action: 'sync_now' });
    sn.disabled = false;
    if(error){ err(error.message); return; }
    const pin = data.payments_in ? ' · ' + relayFmt('{n} payments from QuickBooks', { n: data.payments_in }) : '';
    recordsToast((data.done ? relayFmt('{a} sent, {b} need attention, {c} will be tried again', { a: data.synced, b: data.attention, c: data.failed }) : relayFmt('Nothing waiting')) + pin);
    qboMore();
  };
  document.querySelectorAll('[data-qboretry]').forEach(b => b.onclick = async () => {
    const [ent, id] = b.dataset.qboretry.split(':');
    b.disabled = true;
    const { error } = await sb.rpc('qbo_job_retry', { p_entity: ent, p_relay: Number(id) });
    if(error){ err(error.message); b.disabled = false; return; }
    const { error: e2 } = await qboSync({ action: 'sync_now' });
    if(e2) err(e2.message);
    qboMore();
  });
}
async function qboAutoDialog(){
  const f = document.createElement('form'); f.className = 'sales-form qbo-form'; f.autocomplete = 'off';
  const today = new Date(); const ymd = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  f.innerHTML = `<p class="meta">${esc(relayFmt('From now on, each invoice is sent to QuickBooks when it is no longer a draft, and each estimate once it is sent. Changes are sent too, but never over an invoice that is paid, voided or changed in QuickBooks: those show as "Needs attention".'))}</p>
    <label>${esc(relayFmt('Send documents dated from'))}<input type="date" id="qboStart" value="${ymd(today)}" max="${ymd(today)}"></label>
    <p class="meta" id="qboStartCount"></p>
    <p class="form-error" id="qboAutoErr" role="alert"></p>
    <div class="form-actions"><button type="submit" class="btn-primary" id="qboAutoGo">${esc(relayFmt('Start sending'))}</button></div>`;
  openFormSheet(relayFmt('Send invoices and estimates to QuickBooks'), [f]);
  const inp = f.querySelector('#qboStart'), cnt = f.querySelector('#qboStartCount');
  const count = async () => {
    const { data } = await sb.rpc('qbo_auto_preview', { p_start: inp.value || null });
    cnt.textContent = data ? relayFmt('{a} invoices and {b} estimates from that date will be sent.', { a: data.invoices, b: data.estimates }) : '';
  };
  inp.onchange = count; count();
  f.onsubmit = async e => {
    e.preventDefault();
    const go = f.querySelector('#qboAutoGo'), er = f.querySelector('#qboAutoErr'); er.textContent = '';
    const older = inp.value && inp.value < ymd(today);
    if(older && !(await relayConfirm({ message: relayFmt('Send the older documents too? Check that they are not already in QuickBooks (Relay skips any with the same number and shows it as "Needs attention").'), confirmText: relayFmt('Start sending') }))) return;
    go.disabled = true;
    const { data, error } = await sb.rpc('qbo_settings_save', { p_auto: true, p_start: inp.value || null });
    go.disabled = false;
    if(error){ er.textContent = error.message; return; }
    closeFormSheet(true);
    recordsToast(relayFmt('Sending to QuickBooks: {n} waiting', { n: data.queued }));
    if(data.queued) await qboSync({ action: 'sync_now' });
    qboMore();
  };
}

async function qboMapDialog(){
  const f = document.createElement('form'); f.className = 'sales-form qbo-form'; f.autocomplete = 'off';
  f.innerHTML = `<p class="meta">${esc(relayFmt('Reading your QuickBooks lists…'))}</p>`;
  openFormSheet(relayFmt('Match your accounts'), [f]);
  const { data: L, error } = await qboSync({ action: 'lists' });
  if(error){ f.innerHTML = `<p class="form-error">${esc(error.message)}</p>`; return; }
  const cur = (QBO.overview && QBO.overview.mapping) || {};
  const pick = k => (cur[k] && cur[k].id) || (L.suggest && L.suggest[k]) || '';
  const opts = (list, sel) => `<option value="">${esc(relayFmt('— choose —'))}</option>` + list.map(i => `<option value="${esc(i.id)}"${i.id === sel ? ' selected' : ''}>${esc(i.name)}</option>`).join('');
  const mode = (cur.tax_mode === 'automatic' && !L.prefs.automated_tax ? '' : cur.tax_mode) || (L.prefs.automated_tax ? 'line' : L.prefs.using_sales_tax ? 'code' : 'none');
  const warn = [];
  if(!L.prefs.custom_numbers) warn.push(relayFmt('In QuickBooks, turn on "Custom transaction numbers" (Settings ⚙ → Account and settings → Sales) so your invoices keep Relay\'s numbers.'));
  if(!L.items.length) warn.push(relayFmt('Your QuickBooks has no products or services yet. Add Labor, Parts, Fees, Mileage, Other and Card fee in QuickBooks (Sales → Products and services), then come back.'));
  f.innerHTML = `<p class="meta">${esc(relayFmt('For each kind of line on a Relay invoice, pick the product or service in your QuickBooks. Each one already carries its income account in QuickBooks. Relay never guesses: until all are picked, nothing is sent.'))}</p>
    ${warn.map(w => `<p class="qbo-warn">${esc(w)}</p>`).join('')}
    ${QBO_KINDS.map(([k, l]) => `<label>${esc(relayFmt(l))}<select data-qbomap="${k}">${opts(L.items, pick(k))}</select></label>`).join('')}
    <fieldset class="qbo-tax"><legend>${esc(relayFmt('Sales tax'))}</legend>
      <label class="rec-check"><input type="radio" name="qboTax" value="line"${mode === 'line' ? ' checked' : ''}> ${esc(relayFmt('Relay\'s sales tax as its own line on the invoice, to this product/service:'))}</label>
      <select id="qboTaxItem">${opts(L.items, (cur.tax_item && cur.tax_item.id) || '')}</select>
      <p class="meta">${esc(relayFmt('Recommended with Automated Sales Tax: QuickBooks then shows exactly Relay\'s total. Point that product/service at your sales tax account in QuickBooks.'))}</p>
      ${L.prefs.automated_tax || cur.tax_mode === 'automatic' ? `<label class="rec-check"><input type="radio" name="qboTax" value="automatic"${mode === 'automatic' ? ' checked' : ''}${L.prefs.automated_tax ? '' : ' disabled'}> ${esc(relayFmt('QuickBooks works out sales tax (Automated Sales Tax)'))}</label>
      <p class="meta">${esc(relayFmt(L.prefs.automated_tax ? 'QuickBooks may come to a different amount than Relay; Relay shows every difference as "Needs attention".' : 'Your QuickBooks does not have Automated Sales Tax turned on, so this would send no tax at all. Pick another choice.'))}</p>` : ''}
      <label class="rec-check"><input type="radio" name="qboTax" value="code"${mode === 'code' ? ' checked' : ''}> ${esc(relayFmt('Use this sales tax code:'))}</label>
      <select id="qboTaxCode">${opts(L.tax_codes, (cur.tax_code && cur.tax_code.id) || '')}</select>
      <label class="rec-check"><input type="radio" name="qboTax" value="none"${mode === 'none' ? ' checked' : ''}> ${esc(relayFmt('No sales tax in QuickBooks'))}</label>
      <p class="meta">${esc(relayFmt('Your QuickBooks says: sales tax {a}, automated {b}.', { a: relayFmt(L.prefs.using_sales_tax ? 'on' : 'off'), b: relayFmt(L.prefs.automated_tax ? 'yes' : 'no') }))}</p></fieldset>
    <label>${esc(relayFmt('Discount account (optional)'))}<select id="qboDisc">${opts(L.accounts, (cur.discount_account && cur.discount_account.id) || '')}</select></label>
    ${L.pay_methods ? `<fieldset class="qbo-tax"><legend>${esc(relayFmt('Payments'))}</legend>
      <p class="meta">${esc(relayFmt('Payments recorded in Relay go to QuickBooks against their invoice. Pick where they are deposited and, if you like, the QuickBooks payment method for each Relay method (optional).'))}</p>
      <label>${esc(relayFmt('Deposit to'))}<select id="qboDeposit">${opts(L.deposit_accounts || [], (cur.deposit_account && cur.deposit_account.id) || '').replace(relayFmt('— choose —'), relayFmt('QuickBooks\' usual (Undeposited Funds)'))}</select></label>
      ${QBO_PAY_METHODS.map(([k, l]) => `<label>${esc(relayFmt(l))}<select data-qbopm="${k}">${opts(L.pay_methods, (cur.pay_methods && cur.pay_methods[k] && cur.pay_methods[k].id) || '').replace(relayFmt('— choose —'), relayFmt('— none —'))}</select></label>`).join('')}
    </fieldset>` : ''}
    <p class="form-error" id="qboMapErr" role="alert"></p>
    <div class="form-actions"><button type="submit" class="btn-primary" id="qboMapGo">${esc(relayFmt('Save'))}</button></div>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector('#qboMapErr'), go = f.querySelector('#qboMapGo'); err.textContent = '';
    const map = {}; f.querySelectorAll('[data-qbomap]').forEach(s => { if(s.value) map[s.dataset.qbomap] = s.value; });
    const t = f.querySelector('input[name="qboTax"]:checked'); map.tax_mode = t ? t.value : '';
    if(map.tax_mode === 'code') map.tax_code = f.querySelector('#qboTaxCode').value;
    if(map.tax_mode === 'line') map.tax_item = f.querySelector('#qboTaxItem').value;
    if(map.tax_mode === 'line' && !map.tax_item){ err.textContent = relayFmt('Pick the product/service for the sales tax line.'); return; }
    if(f.querySelector('#qboDisc').value) map.discount_account = f.querySelector('#qboDisc').value;
    const dep = f.querySelector('#qboDeposit'); if(dep && dep.value) map.deposit_account = dep.value;
    const pms = {}; f.querySelectorAll('[data-qbopm]').forEach(x => { if(x.value) pms[x.dataset.qbopm] = x.value; }); if(Object.keys(pms).length) map.pay_methods = pms;
    if(map.tax_mode === 'code' && !map.tax_code){ err.textContent = relayFmt('Pick the sales tax code.'); return; }
    go.disabled = true;
    const { data, error: e2 } = await qboSync({ action: 'save_mapping', map });
    go.disabled = false;
    if(e2){ err.textContent = e2.message; return; }
    closeFormSheet(true);
    recordsToast(relayFmt(data.complete ? 'Accounts matched' : 'Saved — some are still missing'));
    qboMore();
  };
}

async function qboCustDialog(){
  const f = document.createElement('form'); f.className = 'sales-form qbo-form qbo-cust'; f.autocomplete = 'off';
  f.innerHTML = `<p class="meta">${esc(relayFmt('Reading your QuickBooks customers…'))}</p>`;
  openFormSheet(relayFmt('Match customers'), [f]);
  const { data: P, error } = await qboSync({ action: 'customers_preview' });
  if(error){ f.innerHTML = `<p class="form-error">${esc(error.message)}</p>`; return; }
  const rowHtml = x => {
    const r = x.relay, sub = [r.email || r.billing_email, r.phone].filter(Boolean).join(' · ');
    const right = x.linked ? `<span class="qbo-ok">✓ ${esc(relayFmt('Linked to {n}', { n: x.linked.name }))}</span>`
      : x.suggest ? `<label class="rec-check"><input type="checkbox" data-qbop="link" data-relay="${r.id}" data-qbo="${esc(x.suggest.qbo_id)}"> ${esc(relayFmt('Link to {n}', { n: x.suggest.name }))} <span class="meta">(${esc(relayFmt(x.why))})</span></label>`
      : `<label class="rec-check"><input type="checkbox" data-qbop="create" data-relay="${r.id}"> ${esc(relayFmt('Add to QuickBooks'))}</label>`;
    return `<li><div><b>${esc(r.name)}</b>${sub ? `<div class="meta">${esc(sub)}</div>` : ''}</div><div>${right}</div></li>`;
  };
  const sugg = P.rows.filter(x => x.suggest).length;
  f.innerHTML = `<p class="meta">${esc(relayFmt('Your Relay customers next to your QuickBooks customers ({n} in QuickBooks). Nothing changes until you tick it and press the button below.', { n: P.qbo_total }))}</p>
    ${sugg ? `<button type="button" class="ghost-btn" id="qboTickSugg">${esc(relayFmt('Tick all {n} suggested links', { n: sugg }))}</button>` : ''}
    <h4>${esc(relayFmt('Relay customers'))}</h4><ul class="qbo-list">${P.rows.map(rowHtml).join('') || `<li class="meta">${esc(relayFmt('No customers in Relay yet.'))}</li>`}</ul>
    <h4>${esc(relayFmt('Only in QuickBooks'))}</h4><ul class="qbo-list">${P.qbo_only.map(q => `<li><div><b>${esc(q.name)}</b>${q.email ? `<div class="meta">${esc(q.email)}</div>` : ''}</div>
      <div><label class="rec-check"><input type="checkbox" data-qbop="import" data-qbo="${esc(q.qbo_id)}"> ${esc(relayFmt('Bring into Relay'))}</label></div></li>`).join('') || `<li class="meta">${esc(relayFmt('None.'))}</li>`}</ul>
    <p class="form-error" id="qboCustErr" role="alert"></p><div id="qboCustDone"></div>
    <div class="form-actions"><button type="submit" class="btn-primary" id="qboCustGo" disabled>${esc(relayFmt('Do the ticked ones ({n})', { n: 0 }))}</button></div>`;
  const go = f.querySelector('#qboCustGo');
  const count = () => { const n = f.querySelectorAll('[data-qbop]:checked').length; go.disabled = !n || n > 100; go.textContent = relayFmt(n > 100 ? 'At most 100 at a time' : 'Do the ticked ones ({n})', { n }); };
  f.addEventListener('change', count);
  const ts = f.querySelector('#qboTickSugg'); if(ts) ts.onclick = () => { f.querySelectorAll('[data-qbop="link"]').forEach(c => { c.checked = true; }); count(); };
  f.onsubmit = async e => {
    e.preventDefault();
    const ops = [...f.querySelectorAll('[data-qbop]:checked')].map(c => ({ op: c.dataset.qbop, relay_id: c.dataset.relay ? Number(c.dataset.relay) : undefined, qbo_id: c.dataset.qbo }));
    if(!ops.length) return;
    go.disabled = true; f.querySelector('#qboCustErr').textContent = '';
    const { data, error: e2 } = await qboSync({ action: 'customers_apply', ops });
    if(e2){ f.querySelector('#qboCustErr').textContent = e2.message; count(); return; }
    const bad = (data.results || []).filter(x => !x.ok);
    f.querySelector('#qboCustDone').innerHTML = `<p class="qbo-ok">${esc(relayFmt('{n} done.', { n: data.done }))}${bad.length ? ' ' + esc(relayFmt('{n} could not be done:', { n: bad.length })) : ''}</p>
      ${bad.length ? `<ul class="qbo-errs">${bad.map(b => `<li>${esc(b.error)}</li>`).join('')}</ul>` : ''}`;
    recordsToast(relayFmt('{n} done.', { n: data.done }));
    qboMore();
    if(!bad.length) setTimeout(() => closeFormSheet(true), 900); else count();
  };
}
