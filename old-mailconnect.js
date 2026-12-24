// ============================================================
// RelayFleet v2.35 phase A — Settings → Company → "Connect your email" (migration 0103, Edge Function "mailbox").
// Douglas (11 Dec 2026): shops "should also be able to connect their email address too": everything in the Inbox except spam,
// and Relay sends from the shop's own address once connected (the Relay address stays the backup).
// The OWNER connects Gmail, Yahoo, iCloud (read only), Zoho, GoDaddy or any other mailbox with an APP PASSWORD (made in that
// email account's own security settings). Relay's server tests the login before saving; the password is kept encrypted
// (Supabase Vault) and is never shown again. Office staff see the status; only the owner connects or disconnects.
// ============================================================
const MC_PROVIDERS = [
  { k: 'gmail', name: 'Gmail', note: 'Also Google Workspace (your own domain on Gmail).', link: 'https://myaccount.google.com/apppasswords',
    steps: ['Turn on 2-Step Verification in your Google Account (Security).', 'Open Google\'s App passwords page (button below), name it "Relay" and press Create.', 'Copy the 16 letters Google shows and paste them here.'] },
  { k: 'yahoo', name: 'Yahoo', link: 'https://login.yahoo.com/account/security',
    steps: ['Open Yahoo Account Security (button below).', 'Choose "Generate app password", name it "Relay".', 'Copy the password Yahoo shows and paste it here.'] },
  { k: 'icloud', name: 'iCloud', note: 'Read only: iCloud lets apps send only on a port Relay\'s server cannot use, so emails go out from your Relay address.', link: 'https://account.apple.com',
    steps: ['Sign in at account.apple.com (button below).', 'Sign-In and Security → App-Specific Passwords → add one named "Relay".', 'Copy it and paste it here.'] },
  { k: 'zoho', name: 'Zoho Mail', link: 'https://accounts.zoho.com/home#security/app_password',
    steps: ['In Zoho Mail settings, turn on IMAP access.', 'In your Zoho account (button below): Security → App Passwords → generate one for "Relay".', 'Paste it here.'] },
  { k: 'godaddy', name: 'GoDaddy email', note: 'For GoDaddy Workspace Email. Microsoft 365 from GoDaddy connects with "Sign in with Microsoft" (coming next).',
    steps: ['Use the email address and its password (the one you use at email.secureserver.net).'] },
  { k: 'other', name: 'Other', note: 'Any email that offers IMAP (port 993) and SMTP over SSL (port 465). Your email provider\'s help pages list the server names.',
    steps: ['Find your incoming (IMAP) and outgoing (SMTP) server names in your email provider\'s help.', 'Use an app password if your provider offers one.'] }];
const MC = { status: null };
const mcAgo = ts => { if(!ts) return relayFmt('not yet'); const m = Math.round((Date.now() - Date.parse(ts)) / 60000); return m < 1 ? relayFmt('just now') : m < 60 ? relayFmt('{n} min ago', { n: m }) : m < 1440 ? relayFmt('{n} h ago', { n: Math.round(m / 60) }) : new Date(ts).toLocaleDateString(); };

async function mcInvoke(body){
  const { data, error } = await sb.functions.invoke('mailbox', { body });
  if(error){
    let msg = null;
    try { const r = error.context; if(r && typeof r.json === 'function'){ const j = await r.clone().json(); msg = j && (j.error || j.message); } } catch(_){}
    return { data: null, error: { message: msg || error.message || 'No answer from the server' } };
  }
  if(!data || data.ok === false) return { data: null, error: { message: (data && data.error) || 'No answer from the server' } };
  return { data, error: null };
}

async function mcBox(){
  const host = document.getElementById('mailAddressBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'shop') return;
  let box = document.getElementById('mailConnectBox');
  if(!box){ box = document.createElement('div'); box.id = 'mailConnectBox'; box.className = 'mc-box'; host.after(box); }
  const { data, error } = await sb.rpc('mail_account_status');
  if(error || !data){ box.innerHTML = ''; return; }   // before migration 0103, or not someone who uses Email
  MC.status = data;
  const a = data.account;
  if(!a){
    box.innerHTML = `<div class="field"><label>Your own email</label>
      <p class="meta">Connect your shop's own email (Gmail, Yahoo, iCloud and others). Its Inbox comes into Relay → Email (never spam), and invoices, estimates and answers go out from it, so customers see the address they know.</p>
      ${data.can_manage ? '<button type="button" class="ghost-btn" id="mcConnect">Connect your email</button>' : '<p class="meta">The shop owner can connect it.</p>'}</div>`;
  } else {
    const prov = (MC_PROVIDERS.find(p => p.k === a.provider) || MC_PROVIDERS[5]).name;
    box.innerHTML = `<div class="field"><label>Your own email</label>
      <div class="mc-card${a.status === 'error' ? ' bad' : ''}">
        <div class="mc-line"><b>${esc(a.email)}</b><span class="meta">${esc(prov)}</span></div>
        <div class="meta">${a.status === 'error' ? '' : esc(relayFmt(a.first_done ? 'Reading your Inbox every 5 minutes' : 'Bringing in the last 30 days…')) + ' · '}${esc(relayFmt('last checked {t}', { t: mcAgo(a.last_sync_at) }))}</div>
        <div class="meta">${a.can_send ? 'Invoices, estimates and answers go out from this address.' : esc(relayFmt('Read only: emails go out from {a}.', { a: data.relay_address || 'your Relay address' }))}</div>
        ${a.status === 'error' && a.last_error ? `<p class="form-error">${esc(relayFmt('Relay cannot read it: {e}', { e: a.last_error }))}</p>` : ''}
        ${a.send_error ? `<p class="form-error">${esc(relayFmt('The last email could not go from it (it went from your Relay address instead): {e}', { e: a.send_error }))}</p>` : ''}
        ${data.can_manage ? `<div class="mc-acts"><button type="button" class="ghost-btn" id="mcConnect">${a.status === 'error' || a.send_error ? 'Fix the connection' : 'Change'}</button>
          <button type="button" class="text-btn danger" id="mcDisconnect">Disconnect</button></div>` : ''}
      </div></div>`;
  }
  const c = document.getElementById('mcConnect'); if(c) c.onclick = () => mcDialog(a);
  const dc = document.getElementById('mcDisconnect'); if(dc) dc.onclick = async () => {
    if(!(await relayConfirm({ message: relayFmt('Disconnect {e}? Relay stops reading it and forgets its password. The emails already in Email stay.', { e: a.email }), confirmText: 'Disconnect', danger: true }))) return;
    const { error: e2 } = await mcInvoke({ action: 'disconnect' });
    if(e2){ relayFail(e2, 'Could not disconnect'); return; }
    recordsToast('Disconnected'); mcBox();
  };
}

function mcDialog(cur){
  let k = cur ? cur.provider : 'gmail';
  const f = document.createElement('form'); f.className = 'sales-form mc-form'; f.autocomplete = 'off';
  const draw = () => {
    const p = MC_PROVIDERS.find(x => x.k === k);
    f.innerHTML = `<div class="mc-provs" role="radiogroup" aria-label="Your email">${MC_PROVIDERS.map(x => `<button type="button" role="radio" class="mc-prov${x.k === k ? ' on' : ''}" aria-checked="${x.k === k}" data-mcprov="${x.k}">${esc(x.name)}</button>`).join('')}</div>
      ${p.note ? `<p class="meta">${esc(p.note)}</p>` : ''}
      <ol class="mc-steps">${p.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${p.link ? `<a class="ghost-btn mc-link" href="${esc(p.link)}" target="_blank" rel="noopener">${esc(relayFmt('Open {p}\'s page', { p: p.name }))}</a>` : ''}
      <label>Email address<input type="email" id="mcEmail" maxlength="254" autocomplete="off" value="${esc(cur && cur.provider === k ? cur.email : '')}" required></label>
      <label>${k === 'godaddy' ? 'Password' : 'App password'}<input type="password" id="mcPass" maxlength="200" autocomplete="new-password" required></label>
      ${k === 'other' ? `<div class="sales-two"><label>Incoming server (IMAP)<input type="text" id="mcImap" maxlength="120" placeholder="mail.yourshop.com"></label>
        <label>Outgoing server (SMTP, port 465)<input type="text" id="mcSmtp" maxlength="120" placeholder="mail.yourshop.com"></label></div>` : ''}
      <p class="meta">Relay tests it before saving. The password is kept encrypted and never shown again. Only your Inbox is read, never spam.</p>
      <p class="form-error" id="mcErr" role="alert"></p>
      <div class="form-actions"><button type="submit" class="btn-primary" id="mcGo">Connect</button></div>`;
    f.querySelectorAll('[data-mcprov]').forEach(b => b.onclick = () => { k = b.dataset.mcprov; draw(); });
  };
  draw();
  f.onsubmit = async e => {
    e.preventDefault();
    const g = id => (f.querySelector(id) || {}).value || '';
    const err = f.querySelector('#mcErr'), go = f.querySelector('#mcGo'); err.textContent = '';
    if(!g('#mcEmail').trim() || !g('#mcPass')){ err.textContent = 'Fill in the email address and the password.'; return; }
    if(k === 'other' && !g('#mcImap').trim()){ err.textContent = 'Type the incoming (IMAP) server.'; return; }
    go.disabled = true; go.textContent = 'Testing the login…';
    const { data, error } = await mcInvoke({ action: 'connect', provider: k, email: g('#mcEmail').trim(), password: g('#mcPass'), imap_host: g('#mcImap').trim(), smtp_host: g('#mcSmtp').trim() });
    go.disabled = false; go.textContent = 'Connect';
    const pass = f.querySelector('#mcPass'); if(pass) pass.value = '';      // never left on screen
    if(error){ err.textContent = error.message; return; }
    closeFormSheet(true);
    if(data.note) relayNotice(data.note, { kind: 'info', title: 'Connected' }); else recordsToast('Connected. Your Inbox is coming into Email.');
    mcBox();
  };
  openFormSheet(cur ? 'Your email' : 'Connect your email', [f]);
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="shop-billing"], [data-settab="company"]')) setTimeout(mcBox, 80);
});
