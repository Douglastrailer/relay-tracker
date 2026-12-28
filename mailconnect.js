// ============================================================
// RelayFleet — Settings → Company → "Your own email" (v2.35, migration 0103, Edge Function "mailbox"; v2.74 made simple).
// Douglas (28 Dec 2026): "i just enter my email address and password thats it … simplify it". The owner types the address;
// Relay finds the email company and its servers itself (function action "lookup") and asks for one thing only: the password,
// or the app password where that company takes nothing else (Google, Yahoo, AOL, AT&T, iCloud, Fastmail). It all happens on
// the page, no pop-up. Microsoft takes no passwords from other apps: its sign-in button comes later, and the screen says so.
// Relay's server tests the login before saving; the password is kept encrypted (Supabase Vault) and never shown again.
// ============================================================
// where each company makes an app password
const MC_APP = {
  google: { link: 'https://myaccount.google.com/apppasswords', steps: ['Press the button. If Google says it is not available, turn on 2-Step Verification in your Google Account first.', 'Name it "Relay" and press Create.', 'Copy the 16 letters and paste them here.'] },
  yahoo: { link: 'https://login.yahoo.com/account/security' }, aol: { link: 'https://login.aol.com/account/security' }, att: { link: 'https://www.att.com/myatt' },
  icloud: { link: 'https://account.apple.com' }, fastmail: { link: 'https://app.fastmail.com/settings/security' } };
const MC = { status: null, step: null };   // step: null = closed; { at: 'address' | 'password' | 'microsoft', email, lk, servers, err }
const mcAgo = ts => { if(!ts) return relayFmt('not yet'); const m = Math.round((Date.now() - Date.parse(ts)) / 60000); return m < 1 ? relayFmt('just now') : m < 60 ? relayFmt('{n} min ago', { n: m }) : m < 1440 ? relayFmt('{n} h ago', { n: Math.round(m / 60) }) : new Date(ts).toLocaleDateString(); };

async function mcInvoke(body){
  const { data, error } = await sb.functions.invoke('mailbox', { body });
  if(error){
    let msg = null, more = null;
    try { const r = error.context; if(r && typeof r.json === 'function'){ const j = await r.clone().json(); msg = j && (j.error || j.message); more = j; } } catch(_){}
    return { data: null, error: { message: msg || error.message || 'No answer from the server', need_servers: !!(more && more.need_servers) } };
  }
  if(!data || data.ok === false) return { data: null, error: { message: (data && data.error) || 'No answer from the server' } };
  return { data, error: null };
}


async function mcBox(){
  const host = document.getElementById('mailAddressBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'shop') return;
  let box = document.getElementById('mailConnectBox');
  if(!box){ box = document.createElement('div'); box.id = 'mailConnectBox'; box.className = 'mc-box'; host.after(box); }
  if(MC.step && box.querySelector('form')) return;   // someone is typing in it
  const { data, error } = await sb.rpc('mail_account_status');
  if(error || !data){ box.innerHTML = ''; return; }   // before migration 0103, or not someone who uses Email
  MC.status = data; mcDraw();
}
const mcGo = step => { MC.step = step; mcDraw(); const f = document.querySelector('#mailConnectBox form input:not([type="hidden"])'); if(f) f.focus(); };

function mcDraw(){
  const box = document.getElementById('mailConnectBox'), data = MC.status, st = MC.step; if(!box || !data) return;
  if(st && data.can_manage){ mcDrawStep(box, st); return; }
  const a = data.account;
  if(!a){
    box.innerHTML = `<div class="field"><label>Your own email</label>
      <p class="meta">Connect your shop's own email. Invoices, estimates and answers go out from it, and its Inbox comes into Relay → Email (never spam).</p>
      ${data.can_manage ? '<button type="button" class="btn-primary" id="mcConnect">Connect your email</button>' : '<p class="meta">The shop owner can connect it.</p>'}</div>`;
  } else {
    const bad = a.status === 'error' || !!a.send_error;
    box.innerHTML = `<div class="field"><label>Your own email</label>
      <div class="mc-on"><b class="mc-mail"><i class="mc-dot${bad ? ' bad' : ''}"></i>${esc(a.email)}</b>
        ${bad ? '' : `<p class="meta">${a.can_send ? 'Invoices, estimates and answers go out from this address.' : esc(relayFmt('Read only: emails go out from {a}.', { a: data.relay_address || 'your Relay address' }))}</p>`}
        <p class="meta">${a.status === 'error' ? '' : esc(relayFmt(a.first_done ? 'Reading your Inbox every 5 minutes' : 'Bringing in the last 30 days…')) + ' · '}${esc(relayFmt('last checked {t}', { t: mcAgo(a.last_sync_at) }))}</p>
        ${a.status === 'error' && a.last_error ? `<p class="form-error">${esc(relayFmt('Relay cannot read it: {e}', { e: a.last_error }))}</p>` : ''}
        ${a.send_error ? `<p class="form-error">${esc(relayFmt('The last email could not go from it (it went from your Relay address instead): {e}', { e: a.send_error }))}</p>` : ''}
        ${bad ? `<p class="meta">Until it is fixed, emails go out from your Relay address.</p>` : ''}
        ${MC.note ? `<p class="mc-note" role="status">${esc(MC.note)}</p>` : ''}
        ${data.can_manage ? `<div class="mc-acts">${bad ? '<button type="button" class="btn-primary" id="mcConnect">Connect again</button>' : a.can_send ? '<button type="button" class="ghost-btn" id="mcTest">Send me a test</button>' : ''}
          ${bad ? '' : '<button type="button" class="text-btn" id="mcConnect">Use another email</button>'}<button type="button" class="text-btn danger" id="mcDisconnect">Disconnect</button></div>` : ''}
      </div></div>`;
    const t = document.getElementById('mcTest'); if(t) t.onclick = async () => {
      t.disabled = true; t.textContent = 'Sending…';
      const r = await mcInvoke({ action: 'test' });
      MC.note = r.error ? null : relayFmt('Sent. Look in {e}.', { e: r.data.to });
      if(r.error) relayFail(r.error, 'Could not send the test');
      mcBox();
    };
    const dc = document.getElementById('mcDisconnect'); if(dc) dc.onclick = async () => {
      if(!(await relayConfirm({ message: relayFmt('Disconnect {e}? Relay stops reading it and forgets its password. The emails already in Email stay.', { e: a.email }), confirmText: 'Disconnect', danger: true }))) return;
      const { error: e2 } = await mcInvoke({ action: 'disconnect' });
      if(e2){ relayFail(e2, 'Could not disconnect'); return; }
      MC.note = null; recordsToast('Disconnected'); mcBox();
    };
    if(bad){ document.querySelectorAll('#mcConnect').forEach(b => b.onclick = () => { mcGo({ at: 'address', email: a.email }); mcFind(); }); return; }
  }
  const c = document.getElementById('mcConnect'); if(c) c.onclick = () => { MC.note = null; mcGo({ at: 'address', email: '' }); };
}

function mcDrawStep(box, st){
  const lk = st.lk || {}, name = lk.name || '', app = MC_APP[lk.company], err = `<p class="form-error" id="mcErr" role="alert">${esc(st.err || '')}</p>`;
  const who = `<div class="mc-who"><b>${esc(st.email)}</b><button type="button" class="text-btn" id="mcBack">Change</button></div>`;
  const cancel = '<button type="button" class="text-btn" id="mcCancel">Cancel</button>';
  const servers = st.servers ? `<label>Incoming mail server<input type="text" id="mcImap" maxlength="120" placeholder="mail.yourshop.com" autocapitalize="none" spellcheck="false"></label>
      <label>Outgoing mail server<input type="text" id="mcSmtp" maxlength="120" placeholder="mail.yourshop.com" autocapitalize="none" spellcheck="false"></label>` : '';
  box.innerHTML = st.at === 'address' ? `<form class="mc-form" autocomplete="off" novalidate><h4>What is your shop's email?</h4>
      <p class="meta">Your invoices and estimates will go out from it.</p>
      <label>Email address<input type="email" id="mcEmail" maxlength="254" autocomplete="off" value="${esc(st.email || '')}"></label>${err}
      <div class="mc-acts"><button type="submit" class="btn-primary" id="mcGo">Continue</button>${cancel}</div></form>`
    : st.at === 'microsoft' ? `<form class="mc-form">${who}<h4>This email is with Microsoft</h4>
      <p class="meta">Microsoft does not accept passwords from other apps. Sign in with Microsoft is coming to Relay soon. Until then your emails go out from your Relay address.</p>
      <div class="mc-acts">${cancel}</div></form>`
    : `<form class="mc-form" autocomplete="off" novalidate>${who}<h4>${lk.app_password ? esc(relayFmt('{p} needs an app password', { p: name })) : 'Type your email password'}</h4>
      <p class="meta">${lk.app_password ? esc(relayFmt('{p} does not let other apps use your normal password. It makes a special one for Relay.', { p: name })) : 'The one you use to open this mailbox.'}</p>
      ${lk.company === 'icloud' ? '<p class="meta">Relay can read iCloud but not send from it: emails keep going out from your Relay address.</p>' : ''}
      ${app ? `<a class="ghost-btn mc-link" href="${esc(app.link)}" target="_blank" rel="noopener">${esc(relayFmt('Get it from {p}', { p: name }))}</a>${app.steps ? `<ol class="mc-steps">${app.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}` : ''}
      <label>${lk.app_password ? 'Paste it here' : 'Password'}<input type="password" id="mcPass" maxlength="200" autocomplete="new-password"></label>${servers}${err}
      <div class="mc-acts"><button type="submit" class="btn-primary" id="mcGo">Connect</button>${cancel}</div>
      <p class="meta">Relay tests it before saving. The password is kept encrypted and never shown again.</p></form>`;
  const on = (id, fn) => { const e = document.getElementById(id); if(e) e.onclick = fn; };
  on('mcBack', () => mcGo({ at: 'address', email: st.email }));
  on('mcCancel', () => { MC.step = null; mcDraw(); });
  box.querySelector('form').onsubmit = e => { e.preventDefault(); if(st.at === 'address') mcFind(); else if(st.at === 'password') mcSave(); };
}
const mcBusy = t => { const b = document.getElementById('mcGo'); if(b){ b.disabled = true; b.textContent = t; } };

async function mcFind(){
  const st = MC.step, email = (document.getElementById('mcEmail').value || '').trim().toLowerCase();
  st.email = email;
  if(!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)){ mcGo({ ...st, err: 'Type your email address, e.g. office@yourshop.com.' }); return; }
  mcBusy('Looking…');
  const { data, error } = await mcInvoke({ action: 'lookup', email });
  if(MC.step !== st) return;   // cancelled meanwhile
  if(error){ mcGo({ ...st, err: error.message }); return; }
  mcGo({ at: data.company === 'microsoft' ? 'microsoft' : 'password', email, lk: data, servers: !data.found });
}

async function mcSave(){
  const st = MC.step, g = id => ((document.getElementById(id) || {}).value || ''), password = g('mcPass'), imap = g('mcImap').trim(), smtp = g('mcSmtp').trim();
  const say = m => { const e = document.getElementById('mcErr'); if(e) e.textContent = m; };
  if(!password.trim()){ say(st.lk.app_password ? 'Paste the app password.' : 'Type the password.'); return; }
  if(st.servers && !imap){ say('Type the incoming mail server.'); return; }
  mcBusy('Testing the login…');
  const { data, error } = await mcInvoke(st.servers ? { action: 'connect', provider: 'other', email: st.email, password, imap_host: imap, smtp_host: smtp } : { action: 'connect', auto: true, email: st.email, password });
  if(MC.step !== st){ if(!error) mcBox(); return; }
  if(error){                                                 // the password never stays on screen; typed server names do
    mcGo({ ...st, err: error.message, servers: st.servers || error.need_servers });
    if(imap){ document.getElementById('mcImap').value = imap; document.getElementById('mcSmtp').value = smtp; }
    return;
  }
  MC.step = null; MC.note = data.note || null;
  const box = document.getElementById('mailConnectBox'); if(box) box.innerHTML = '';
  recordsToast('Connected. Your Inbox is coming into Email.');
  mcBox();
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="shop-billing"], [data-settab="company"]')) setTimeout(mcBox, 80);
});
