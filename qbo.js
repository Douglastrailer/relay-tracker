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
      <div class="meta">${esc(relayFmt('Nothing is sent to QuickBooks yet. Customers, estimates and invoices come in the next update.'))}</div>
      <div class="mc-acts">
        ${bad && data.can_manage ? `<button type="button" class="qbo-connect" id="qboConnect">${esc(relayFmt('Reconnect QuickBooks'))}</button>` : ''}
        ${bad ? '' : `<button type="button" class="ghost-btn" id="qboCheck">${esc(relayFmt('Check connection'))}</button>`}
        ${data.can_manage ? `<button type="button" class="text-btn danger" id="qboDisconnect">${esc(relayFmt('Disconnect'))}</button>` : ''}
      </div></div>`;
  }
  box.innerHTML = `<div class="card qbo-card qbo-live"><div class="qbo-head"><div><h3>${esc(relayFmt('QuickBooks Online'))}</h3></div></div>${body}<p class="form-error" id="qboLiveErr" role="alert"></p></div>`;

  const err = m => { const e = document.getElementById('qboLiveErr'); if(e) e.textContent = m || ''; };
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
