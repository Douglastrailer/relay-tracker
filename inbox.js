// ============================================================
// RelayFleet — v2 feature 11 (migration 0079): Email (called Messages until v2.34).
// Every shop has its own Relay address (summit@relayfleet.us). Invoices, estimates, receipts, reminders and updates go out
// from it in the shop's name; when a customer answers, the answer comes HERE: one conversation per customer, with what the
// shop sent and what the customer wrote, oldest first. Answer from here (it goes from the shop's address, in the same
// email thread), archive, mark unread, search, start a new message. Work order messages (shop, mechanics, fleets) are the
// second tab. Who: owner and office staff; the shop's accountant reads everything and answers about invoices.
// v2.34 (Douglas, 11 Dec 2026): "improve the email section, for better visibility and more phone friendly and user friendly, maybe we
// can make it work like how outlook works ... rename it to email not messages on both admin and customer accounts".
// Computer: 3 panes like Outlook (folders · list · the email). Phone: the list, then the email full screen with a back arrow,
// swipe a row left to archive, "New email" at the top (not a floating button: Natasha's button already sits in that corner). Same database functions as before (no database change).
// ============================================================
const IB = { box: 'open', q: '', rows: [], open: null, thread: null, tab: 'customers', address: '', unread: 0, seq: 0, sending: false };
const IB_BOXES = [['open', 'Inbox'], ['unread', 'Unread'], ['waiting', 'Waiting for an answer'], ['archived', 'Archived']];
const IB_ICON = { open: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  unread: '<circle cx="12" cy="12" r="4"/><rect x="3" y="3" width="18" height="18" rx="4"/>', waiting: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  archived: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>' };
const ibSvg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
function ibInitials(n){ const w = String(n || '?').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase(); }
function ibHue(n){ let h = 0; for(const c of String(n || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const ibAvatar = (n, big) => `<span class="ib-av${big ? ' big' : ''}" style="--h:${ibHue(n)}" aria-hidden="true">${esc(ibInitials(n))}</span>`;
const ibBoxName = k => ibT((IB_BOXES.find(b => b[0] === k) || IB_BOXES[0])[1]);
function ibT(x){ return typeof relayFmt === 'function' ? relayFmt(x) : x; }
const IB_KIND = { invoice: 'Invoice sent', estimate: 'Estimate sent', receipt: 'Paid receipt sent', reminder: 'Reminder sent', credit_note: 'Credit note sent', review: 'Review request sent', update: 'Update sent' };
function ibCan(){ return !!session && (session.role === 'admin' || session.role === 'accountant' || (session.role === 'shop' && (typeof can !== 'function' || can('billing')))); }
function ibAccountant(){ return !!session && session.role === 'accountant'; }
// v2.8: the Relay admin's Messages = Relay's own mailbox (douglas@relayfleet.us), same screen, its own database functions
function ibAdmin(){ return !!session && session.role === 'admin'; }
function ibFn(n){ return ibAdmin() ? 'relay_' + n : n; }
function ibTab(){ return ibAdmin() ? 'admin-messages' : 'shop-messages'; }
function ibRoot(){ return document.getElementById(ibAdmin() ? 'adminInboxRoot' : 'inboxRoot'); }
function ibAgo(ts){
  const d = new Date(ts), m = Math.round((Date.now() - d.getTime()) / 60000);
  if(m < 1) return 'now'; if(m < 60) return m + ' min'; if(m < 1440) return Math.round(m / 60) + ' h';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

async function ibInit(){
  const root = ibRoot(); if(!root) return;
  if(!ibCan()){ root.innerHTML = '<p class="meta">Email is for the shop owner, office staff and the shop\'s accountant.</p>'; return; }
  root.innerHTML = `<div class="ib-head">
      <div class="fleet-tabs ib-tabs" role="tablist"><button type="button" class="fleet-tab${IB.tab === 'customers' ? ' active' : ''}" data-ibtab="customers">${ibAdmin() ? 'Email' : 'Customers'} <span class="nav-sub-badge${IB.unread ? '' : ' hidden'}" id="ibUnread">${IB.unread || ''}</span></button>${ibAccountant() || ibAdmin() ? '' : `<button type="button" class="fleet-tab${IB.tab === 'workorders' ? ' active' : ''}" data-ibtab="workorders">Work orders</button>`}</div>
      <span class="meta ib-address" id="ibAddress"></span></div>
    <div id="ibBody"></div>`;
  root.querySelectorAll('[data-ibtab]').forEach(b => b.onclick = () => { IB.tab = b.dataset.ibtab; ibInit(); });
  if(IB.tab === 'workorders' && !ibAdmin()) return ibWorkOrders();
  const body = document.getElementById('ibBody');
  const newBtn = ibAccountant() ? '' : `<button type="button" class="btn-primary ib-new" id="ibNew">${ibSvg('<path d="M12 5v14M5 12h14"/>')} New email</button>`;
  body.innerHTML = `<div class="ib-wrap ib-ol${IB.open ? ' has-open' : ''}">
    <nav class="ib-folders" aria-label="Folders">${newBtn}
      <div class="ib-boxes" role="list">${IB_BOXES.map(([k, l]) => `<button type="button" class="ib-box${IB.box === k ? ' on' : ''}" data-ibbox="${k}" aria-pressed="${IB.box === k}" role="listitem">${ibSvg(IB_ICON[k])}<span>${esc(ibT(l))}</span>${k === 'unread' ? `<b class="ib-count${IB.unread ? '' : ' hidden'}" id="ibFolderUnread">${IB.unread || ''}</b>` : ''}</button>`).join('')}</div></nav>
    <div class="ib-list-col">
      <div class="ib-list-head"><h3 id="ibBoxName">${esc(ibBoxName(IB.box))}</h3><span class="meta" id="ibListCount"></span></div>
      <div class="ib-tools"><input type="search" id="ibSearch" placeholder="Search names, emails, invoices, words" value="${esc(IB.q)}" aria-label="Search email"></div>
      <div class="ib-list" id="ibList" role="list">${typeof skelRows === 'function' ? skelRows(4) : ''}</div>
    </div>
    <div class="ib-thread-col" id="ibThread">${IB.open ? '' : ibEmptyPane()}</div></div>
`;
  let t = null;
  document.getElementById('ibSearch').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { IB.q = e.target.value.trim(); ibLoadList(); }, 300); };
  body.querySelectorAll('[data-ibbox]').forEach(b => b.onclick = () => { IB.box = b.dataset.ibbox; body.querySelectorAll('[data-ibbox]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    const nm = document.getElementById('ibBoxName'); if(nm) nm.textContent = ibBoxName(IB.box); ibLoadList(); });
  const nb = document.getElementById('ibNew'); if(nb) nb.onclick = ibNewMessage;
  await ibLoadList();
  if(IB.open) ibOpen(IB.open, true);
}

async function ibLoadList(){
  const list = document.getElementById('ibList'); if(!list) return;
  const mine = ++IB.seq;
  const { data, error } = await sb.rpc(ibFn('inbox_list'), { p_box: IB.box, p_q: IB.q || null, p_limit: 100, p_offset: 0 });
  if(mine !== IB.seq) return;
  if(error){ list.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  const d = data || {}; IB.rows = d.rows || []; IB.address = d.address || IB.address; ibSetUnread(Number(d.unread || 0));
  const a = document.getElementById('ibAddress');
  if(a && IB.address) a.innerHTML = ibAdmin() ? `Email sent to <b>${esc(IB.address)}</b> comes here`
    : d.mailbox ? `${relayFmt('Your email')} <b>${esc(d.mailbox)}</b> · ${relayFmt('also')} <b>${esc(IB.address)}</b>`   // v2.35: a connected mailbox
    : `Customers reply to <b>${esc(IB.address)}</b>`;
  const cnt = document.getElementById('ibListCount'); if(cnt) cnt.textContent = IB.rows.length ? relayFmt(IB.rows.length === 1 ? '{n} conversation' : '{n} conversations', { n: IB.rows.length }) : '';
  list.innerHTML = IB.rows.length ? IB.rows.map(r => `<div class="ib-row-wrap" data-ibswipe="${r.id}"><div class="ib-swipe-under" aria-hidden="true">${IB.box === 'archived' ? 'Move back' : 'Archive'}</div>
    <button type="button" class="ib-row${r.unread ? ' is-unread' : ''}${IB.open === r.id ? ' is-open' : ''}" data-ibconv="${r.id}" role="listitem">
      ${ibAvatar(r.name || r.email)}
      <span class="ib-row-main">
        <span class="ib-row-top"><b>${esc(r.name || r.email)}</b><span class="meta ib-row-time">${esc(ibAgo(r.last_at))}</span></span>
        ${r.subject ? `<span class="ib-row-subj">${esc(r.subject)}</span>` : (r.name ? `<span class="meta ib-row-mail">${esc(r.email)}</span>` : '')}
        <span class="ib-row-prev">${r.last_dir === 'out' ? '<span class="meta">You: </span>' : ''}${esc(r.preview || '')}</span>
        <span class="ib-row-tags">${r.unread ? '<span class="ib-dot" aria-label="Unread"></span>' : ''}${r.doc_number ? `<span class="doc-kind-tag">${esc(r.doc_number)}</span>` : ''}${r.last_dir === 'in' && !r.unread ? '<span class="ib-wait">Waiting for an answer</span>' : ''}</span>
      </span></button></div>`).join('')
    : `<div class="empty-note">${IB.q ? 'Nothing matches.' : IB.box === 'archived' ? 'Nothing archived.' : IB.box === 'open' && ibAdmin() ? 'No email yet. Email sent to ' + esc(IB.address || 'douglas@relayfleet.us') + ' shows here, and you answer from here.' : IB.box === 'open' ? 'No email yet. When customers answer your invoices, estimates and updates, their emails show here.' : 'Nothing here.'}</div>`;
  ibSwipe(list);
  list.querySelectorAll('[data-ibconv]').forEach(b => b.onclick = () => ibOpen(Number(b.dataset.ibconv)));
}
function ibSetUnread(n){
  IB.unread = n;
  const u = document.getElementById('ibUnread'); if(u){ u.textContent = n ? String(n) : ''; u.classList.toggle('hidden', !n); }
  const f = document.getElementById('ibFolderUnread'); if(f){ f.textContent = n ? String(n) : ''; f.classList.toggle('hidden', !n); }
  if(typeof refreshMsgBadge === 'function') refreshMsgBadge();
}

async function ibOpen(id, quiet){
  IB.open = id;
  const col = document.getElementById('ibThread'); if(!col) return;
  const wrap = col.closest('.ib-wrap'); if(wrap) wrap.classList.add('has-open');
  document.body.classList.add('ib-reading');
  document.querySelectorAll('[data-ibconv]').forEach(b => b.classList.toggle('is-open', Number(b.dataset.ibconv) === id));
  if(!quiet) col.innerHTML = typeof skelRows === 'function' ? skelRows(3) : '';
  const { data, error } = await sb.rpc(ibFn('inbox_thread'), { p_conversation: id });
  if(IB.open !== id) return;
  if(error){ col.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  IB.thread = data; ibDrawThread();
  const row = document.querySelector(`[data-ibconv="${id}"]`); if(row && row.classList.contains('is-unread')){ row.classList.remove('is-unread'); const dot = row.querySelector('.ib-dot'); if(dot) dot.remove(); ibSetUnread(Math.max(0, IB.unread - 1)); }
}
function ibEmptyPane(){ return `<div class="ib-empty">${ibSvg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>')}<b>Choose an email to read it</b><span class="meta">It opens here.</span></div>`; }
function ibClose(){
  IB.open = null; IB.thread = null; document.body.classList.remove('ib-reading');
  const col = document.getElementById('ibThread'); if(!col) return;
  const w = col.closest('.ib-wrap'); if(w) w.classList.remove('has-open'); col.innerHTML = ibEmptyPane();
  document.querySelectorAll('[data-ibconv].is-open').forEach(b => b.classList.remove('is-open'));
}
function ibDrawThread(){
  const col = document.getElementById('ibThread'); if(!col || !IB.thread) return;
  const c = IB.thread.conversation, msgs = IB.thread.messages || [];
  const last = msgs[msgs.length - 1] || {};
  const subject = [...msgs].reverse().map(m => m.subject).find(Boolean) || c.doc_number || (c.name || c.email);
  col.innerHTML = `<div class="ib-thread-head">
      <div class="ib-read-bar">
        <button type="button" class="ghost-btn ib-back" id="ibBack" aria-label="Back to the list">${ibSvg('<path d="m15 18-6-6 6-6"/>')}<span>${esc(ibBoxName(IB.box))}</span></button>
        <div class="ib-acts">${c.can_reply ? `<button type="button" class="ghost-btn" id="ibReplyBtn">${ibSvg('<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>')}<span>Reply</span></button>` : ''}
          ${c.invoice_id ? `<button type="button" class="ghost-btn" data-ibdoc="${c.invoice_id}">${esc(c.doc_number || 'Invoice')}</button>` : ''}
          <button type="button" class="ghost-btn" id="ibUnreadBtn">${ibSvg(IB_ICON.unread)}<span>Mark unread</span></button>
          <button type="button" class="ghost-btn" id="ibArchive">${ibSvg(IB_ICON.archived)}<span>${c.archived ? 'Move back to Inbox' : 'Archive'}</span></button></div></div>
      <h2 class="ib-subject">${esc(subject)}</h2>
      <div class="ib-who">${ibAvatar(c.name || c.email, true)}<span><b>${esc(c.name || c.email)}</b><span class="meta">${esc(c.email)}${c.customer ? ' · customer: ' + esc(c.customer) : ''}</span></span></div></div>
    <div class="ib-msgs" id="ibMsgs">${msgs.map((m, i) => ibMsgHtml(m, i < msgs.length - 2 && msgs.length > 3)).join('') || '<div class="ib-empty">No email yet. Write the first one below.</div>'}</div>
    ${c.can_reply ? `<div class="ib-compose"><label for="ibText" class="meta">To ${esc(c.name || c.email)} · from ${esc(IB.thread.address || IB.address || 'your shop\'s address')}</label>
        <textarea id="ibText" rows="3" maxlength="10000" placeholder="Write your answer…"></textarea>
        <div class="ib-compose-row"><span class="meta">${ibAdmin() ? 'Goes by email from Relay (douglas@relayfleet.us). Their answer comes back here.' : 'Goes by email, from your shop\'s name. Their answer comes back here.'}</span><button type="button" class="btn-primary" id="ibSend">${ibSvg('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>')}<span>Send</span></button></div>
        <p class="form-error" id="ibErr" role="alert"></p></div>`
      : `<p class="meta ib-noreply">As the accountant you answer customers about invoices. This conversation is not about one: the shop answers it.</p>`}`;
  const msgsBox = document.getElementById('ibMsgs'); if(msgsBox) msgsBox.scrollTop = msgsBox.scrollHeight;
  document.getElementById('ibBack').onclick = () => { ibClose(); ibLoadList(); };
  const rb = document.getElementById('ibReplyBtn'); if(rb) rb.onclick = () => { const ta = document.getElementById('ibText'); if(ta){ ta.scrollIntoView({ block: 'center' }); ta.focus(); } };
  col.querySelectorAll('[data-ibdoc]').forEach(b => b.onclick = () => { if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(b.dataset.ibdoc)); });
  document.getElementById('ibUnreadBtn').onclick = async () => { const { error } = await sb.rpc(ibFn('inbox_set'), { p_conversation: c.id, p_archived: null, p_unread: true }); if(error){ relayFail(error, 'Could not mark it unread'); return; } ibClose(); ibInit(); };
  document.getElementById('ibArchive').onclick = async () => { const { error } = await sb.rpc(ibFn('inbox_set'), { p_conversation: c.id, p_archived: !c.archived, p_unread: null }); if(error){ relayFail(error, 'Could not do that'); return; }
    if(typeof recordsToast === 'function') recordsToast(c.archived ? 'Moved back to Inbox' : 'Archived'); ibClose(); ibInit(); };
  const send = document.getElementById('ibSend'); if(send) send.onclick = ibSend;
  const ta = document.getElementById('ibText'); if(ta) ta.onkeydown = (e) => { if(e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ibSend(); };
  col.querySelectorAll('[data-ibfile]').forEach(b => b.onclick = () => ibOpenFile(b.dataset.ibfile, b.dataset.ibname));
  col.querySelectorAll('[data-ibmore]').forEach(b => b.onclick = () => { const m = b.closest('.ib-msg'); m.classList.add('is-full'); b.remove(); });
  col.querySelectorAll('.ib-msg.is-folded').forEach(m => m.onclick = () => m.classList.remove('is-folded'));
}
// phone: swipe a row left to archive it (or move it back from Archived)
function ibSwipe(list){
  list.querySelectorAll('[data-ibswipe]').forEach(w => {
    const row = w.querySelector('.ib-row'); let x0 = null, y0 = 0, dx = 0;
    w.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; row.style.transition = 'none'; }, { passive: true });
    w.addEventListener('touchmove', e => { if(x0 === null) return; const t = e.touches[0]; const ddx = t.clientX - x0;
      if(Math.abs(t.clientY - y0) > Math.abs(ddx)){ x0 = null; row.style.transform = ''; return; }
      dx = Math.min(0, ddx); row.style.transform = `translateX(${dx}px)`; w.classList.toggle('swiping', dx < -20); }, { passive: true });
    w.addEventListener('touchend', () => { if(x0 === null) return; x0 = null; row.style.transition = ''; w.classList.remove('swiping');
      if(dx < -90) ibSwipeArchive(Number(w.dataset.ibswipe), w); else row.style.transform = ''; });
  });
}
async function ibSwipeArchive(id, w){
  const back = IB.box === 'archived';
  const { error } = await sb.rpc(ibFn('inbox_set'), { p_conversation: id, p_archived: !back, p_unread: null });
  if(error){ relayFail(error, 'Could not do that'); const r = w.querySelector('.ib-row'); if(r) r.style.transform = ''; return; }
  w.classList.add('gone'); if(typeof recordsToast === 'function') recordsToast(back ? 'Moved back to Inbox' : 'Archived');
  if(IB.open === id) ibClose();
  setTimeout(ibLoadList, 250);
}
function ibMsgHtml(m, folded){
  const out = m.dir === 'out', label = out && m.kind !== 'message' ? IB_KIND[m.kind] || 'Sent' : '';
  const who = out ? (m.sent_by_name ? m.sent_by_name + (m.sent_by_accountant ? ' (accountant)' : '') : 'Your shop') : (m.from_name || m.from_email);
  const long = String(m.body || '').length > 900;
  const status = m.status === 'sending' ? '<span class="ib-status">Sending…</span>' : m.status === 'failed' ? `<span class="ib-status bad">Not sent: ${esc(m.error || 'the email provider refused it')}</span>` : '';
  const files = (m.attachments || []).map(a => a.path ? `<button type="button" class="ib-file" data-ibfile="${esc(a.path)}" data-ibname="${esc(a.name || 'file')}">📎 ${esc(a.name || 'file')}</button>`
    : `<span class="ib-file meta">📎 ${esc(a.name || 'file')} (${esc(a.skipped || 'not kept')})</span>`).join('');
  return `<div class="ib-msg ${out ? 'out' : 'in'}${label ? ' is-doc' : ''}${long ? ' is-long' : ''}${folded ? ' is-folded' : ''}"${folded ? ' role="button" tabindex="0" aria-label="Show this email"' : ''}>
    <div class="ib-meta"><b>${esc(who)}</b> · ${esc(new Date(m.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${m.doc_number ? ' · ' + esc(m.doc_number) : ''}${status}</div>
    ${m.suspicious ? '<div class="ib-warn">Relay could not confirm this email really comes from this address. Be careful with links and payment details.</div>' : ''}
    ${label ? `<div class="ib-doc">${esc(label)}</div>` : ''}
    ${m.subject && !label && !out ? `<div class="ib-subj">${esc(m.subject)}</div>` : ''}
    <div class="ib-text">${esc(m.body || '')}</div>${long ? '<button type="button" class="link" data-ibmore="1">Show all</button>' : ''}
    ${files ? `<div class="ib-files">${files}</div>` : ''}</div>`;
}
async function ibOpenFile(pathName, name){
  const { data, error } = await sb.storage.from('inbox-files').createSignedUrls([pathName], 600);
  const url = !error && data && data[0] && data[0].signedUrl;
  if(!url){ relayNotice('The file could not be opened.', { kind: 'error' }); return; }
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.download = name || ''; document.body.appendChild(a); a.click(); a.remove();
}
async function ibSend(){
  if(IB.sending || !IB.thread) return;
  const ta = document.getElementById('ibText'), err = document.getElementById('ibErr'), btn = document.getElementById('ibSend');
  const text = (ta && ta.value || '').trim(); if(err) err.textContent = '';
  if(!text){ if(err) err.textContent = 'Write your answer first.'; return; }
  IB.sending = true; if(btn){ btn.disabled = true; btn.textContent = 'Sending…'; }
  const id = IB.thread.conversation.id;
  const { data, error } = await sb.functions.invoke('inbox-send', { body: { conversationId: id, body: text } });
  IB.sending = false; if(btn){ btn.disabled = false; btn.textContent = 'Send'; }
  const msg = (error && (error.message || String(error))) || (data && data.error);
  if(msg && !(data && data.message)){ if(err) err.textContent = friendlyError({ message: msg }).message; return; }   // nothing was written: keep the text
  if(ta) ta.value = '';
  if(msg && typeof relayNotice === 'function') relayNotice('Your answer is in the conversation but the email was not sent: ' + msg, { kind: 'error' });
  else if(typeof recordsToast === 'function') recordsToast('Sent');
  await ibOpen(id, true); ibLoadList();
}
async function ibNewMessage(){
  const wrap = document.createElement('div'); wrap.className = 'fin-form';
  wrap.innerHTML = `<div class="field"><label for="ibNewEmail">Customer's email</label><input type="email" id="ibNewEmail" maxlength="254" autocomplete="off"></div>
    <div class="field"><label for="ibNewName">Name (optional)</label><input id="ibNewName" maxlength="160"></div>
    <p class="form-error" id="ibNewErr" role="alert"></p><button type="button" class="btn-primary" id="ibNewGo">Write the email</button>`;
  if(typeof openFormSheet === 'function') openFormSheet('New email', [wrap]); else (ibRoot() || document.body).appendChild(wrap);
  wrap.querySelector('#ibNewGo').onclick = async () => {
    const { data, error } = await sb.rpc(ibFn('inbox_start'), { p_email: wrap.querySelector('#ibNewEmail').value.trim(), p_name: wrap.querySelector('#ibNewName').value.trim() || null });
    if(error){ wrap.querySelector('#ibNewErr').textContent = friendlyError(error).message; return; }
    if(typeof closeFormSheet === 'function') closeFormSheet();
    IB.box = 'open'; IB.open = Number(data); await ibInit();
    const ta = document.getElementById('ibText'); if(ta) ta.focus();
  };
}

// the second tab: messages on work orders (shop, mechanics, fleets), as the header list has them
async function ibWorkOrders(){
  const body = document.getElementById('ibBody'); if(!body) return;
  body.innerHTML = typeof skelRows === 'function' ? skelRows(4) : '';
  const list = typeof loadMessages === 'function' ? await loadMessages() : [];
  body.innerHTML = list.length ? `<div class="ib-list">${list.map(m => `<button type="button" class="ib-row" data-ibjob="${m.job_id}"><span class="ib-row-top"><b>${esc((m.profiles && m.profiles.name) || 'Someone')}</b><span class="meta">${esc(ibAgo(m.created_at))}</span></span>
      <span class="meta">${esc((m.jobs && m.jobs.ro_number) || 'Work order')}${m.jobs && m.jobs.customer ? ' · ' + esc(m.jobs.customer) : ''}</span><span class="ib-row-prev">${esc(m.body)}</span></button>`).join('')}</div>`
    : '<div class="empty-note">No work order messages yet. Messages written on a work order (by the shop, mechanics or the fleet) show here.</div>';
  body.querySelectorAll('[data-ibjob]').forEach(b => b.onclick = () => { if(typeof openRepairOrder === 'function') openRepairOrder(Number(b.dataset.ibjob)); });
}

// the unread count for the menu and the header, kept fresh while the app is open
async function ibRefreshCount(){
  if(!ibCan()) return 0;
  const { data, error } = await sb.rpc(ibFn('inbox_unread_count'));
  if(!error){ IB.unread = Number(data || 0); const u = document.getElementById('ibUnread'); if(u){ u.textContent = IB.unread ? String(IB.unread) : ''; u.classList.toggle('hidden', !IB.unread); }
    const g = document.querySelector(`.dash-tab[data-target="${ibTab()}"] .nav-badge`); if(g){ g.textContent = IB.unread ? String(IB.unread) : ''; g.classList.toggle('hidden', !IB.unread); } }
  return IB.unread;
}

// Settings → Company: the shop's address, chosen once by the owner
async function ibAddressBox(){
  const box = document.getElementById('mailAddressBox'); if(!box || !session || session.role !== 'shop') return;
  const [{ data }, { data: addr }] = await Promise.all([sb.from('organizations').select('mail_slug, mail_slug_chosen').eq('id', session.orgId).maybeSingle(),
    sb.rpc('shop_mail_address', { p_org: session.orgId })]);
  if(!data || !data.mail_slug || !addr){ box.innerHTML = ''; return; }
  const owner = (session.staffRole || 'owner') === 'owner', domain = String(addr).split('@')[1];
  box.innerHTML = `<div class="field"><label>Your shop's email address</label><div class="ib-addr"><b>${esc(addr)}</b>
      ${owner && !data.mail_slug_chosen ? '<button type="button" class="text-btn" id="mailAddrChange">Change (once)</button>' : ''}</div>
    <p class="meta">Invoices, estimates and updates go out in your shop's name from this address. Customers' answers come into Email.</p></div>`;
  const ch = document.getElementById('mailAddrChange'); if(!ch) return;
  ch.onclick = () => {
    box.querySelector('.ib-addr').innerHTML = `<input type="text" id="mailAddrNew" maxlength="40" value="${esc(data.mail_slug)}" aria-label="New address"> <span>@${esc(domain)}</span>
      <button type="button" class="btn-primary" id="mailAddrSave">Save</button><button type="button" class="text-btn" id="mailAddrCancel">Cancel</button><p class="form-error" id="mailAddrErr"></p>`;
    document.getElementById('mailAddrCancel').onclick = ibAddressBox;
    document.getElementById('mailAddrSave').onclick = async () => {
      const v = document.getElementById('mailAddrNew').value.trim().toLowerCase();
      if(!(await relayConfirm({ message: relayFmt('Use {a}? You can choose it only once. Answers to emails you sent before from {old} will not reach Relay any more.', { a: v + '@' + domain, old: addr }), confirmText: 'Use it' }))) return;
      const { error } = await sb.rpc('set_mail_slug', { p_slug: v });
      if(error){ document.getElementById('mailAddrErr').textContent = friendlyError(error).message; return; }
      if(typeof recordsToast === 'function') recordsToast('Saved'); ibAddressBox();
    };
  };
}

document.addEventListener('click', (e) => {
  if(!e.target.closest) return;
  if(e.target.closest('.dash-tab[data-target="shop-messages"], .dash-tab[data-target="admin-messages"]')) setTimeout(() => ibInit(), 0);
  else if(e.target.closest('.dash-tab')) document.body.classList.remove('ib-reading');   // the phone's full-screen email closes when you go elsewhere
  if(e.target.closest('.dash-tab[data-target="shop-billing"], [data-settab="company"]')) setTimeout(ibAddressBox, 40);
});
// opening Email from the header list
function ibGoTo(){
  const g = typeof navGroupFor === 'function' ? navGroupFor('shop-messages') : null;
  if(g && typeof navOpen === 'function') navOpen(g.id, 'shop-messages'); else { const t = document.querySelector('.dash-tab[data-target="shop-messages"]'); if(t) t.click(); }
}
// the unread count in the menu, refreshed every minute while the app is on screen (owner, office staff, accountant)
setInterval(() => { if(typeof session !== 'undefined' && session && ibCan() && !document.hidden) ibRefreshCount(); }, 60000);
setTimeout(() => { if(typeof session !== 'undefined' && session && ibAdmin()) ibRefreshCount(); }, 4000);   // the admin's menu badge soon after sign-in
