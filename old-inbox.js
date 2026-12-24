// ============================================================
// RelayFleet — v2 feature 11 (migration 0079): Email (called Messages until v2.34).
// Every shop has its own Relay address (summit@mail.relayfleet.us since v2.38; summit@relayfleet.us before, still received). Invoices, estimates, receipts, reminders and updates go out
// from it in the shop's name; when a customer answers, the answer comes HERE: one conversation per customer, with what the
// shop sent and what the customer wrote, oldest first. Answer from here (it goes from the shop's address, in the same
// email thread), archive, mark unread, search, start a new message. Work order messages (shop, mechanics, fleets) are the
// second tab. Who: owner and office staff; the shop's accountant reads everything and answers about invoices.
// v2.34 (Douglas, 11 Dec 2026): "improve the email section, for better visibility and more phone friendly and user friendly, maybe we
// can make it work like how outlook works ... rename it to email not messages on both admin and customer accounts".
// Computer: 3 panes like Outlook (folders · list · the email). Phone: the list, then the email full screen with a back arrow,
// swipe a row left to archive, "New email" at the top (not a floating button: Natasha's button already sits in that corner). Same database functions as before (no database change).
// v2.36 (Douglas, 12 Dec 2026: "they also need to type the subject, and support pictures within email thread", "support files within
// the relay itself work like a normal outlook"; migration 0104): New email opens in the reading pane with To, Subject, the words and
// files; answers have a subject too ("Re: ..." until you change it). Attach up to 5 files (10 MB) from the phone or computer, or
// from Relay (an invoice or estimate PDF, work order photos). Pictures show inside the email (tap = big), other files as tiles.
// The open email on a phone is a solid screen above everything (it was see-through and under the top bar).
// v2.37 (Douglas, 12 Dec 2026: "so tiny place for reading the chats ... we still have enough space to stretch it out, and also cant
// send email to multiple people"; migration 0105): the email and the answer scroll together (writing no longer squeezes the
// email to a sliver), a "wide" button hides the folders and the list, the big page title is gone from Email; To takes several
// people (chips, with suggestions from your customers and past emails) and there is Cc; answers can add people too.
// ============================================================
const IB = { box: 'open', q: '', rows: [], open: null, thread: null, tab: 'customers', address: '', unread: 0, seq: 0, sending: false, att: { files: [] }, org: null, picUrls: {},
  ppl: { to: [], cc: [] }, wide: false };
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
  const tabs = !(ibAccountant() || ibAdmin());   // v2.36: one slim row of tabs, only where there is a second tab
  root.innerHTML = `<div class="ib-head${tabs ? '' : ' hidden'}">
      <div class="fleet-tabs ib-tabs" role="tablist"><button type="button" class="fleet-tab${IB.tab === 'customers' ? ' active' : ''}" data-ibtab="customers">${ibAdmin() ? 'Email' : 'Customers'} <span class="nav-sub-badge${IB.unread ? '' : ' hidden'}" id="ibUnread">${IB.unread || ''}</span></button>${tabs ? `<button type="button" class="fleet-tab${IB.tab === 'workorders' ? ' active' : ''}" data-ibtab="workorders">Work orders</button>` : ''}</div></div>
    <div id="ibBody"></div>`;
  root.querySelectorAll('[data-ibtab]').forEach(b => b.onclick = () => { IB.tab = b.dataset.ibtab; ibInit(); });
  if(IB.tab === 'workorders' && !ibAdmin()) return ibWorkOrders();
  const body = document.getElementById('ibBody');
  const newBtn = ibAccountant() ? '' : `<button type="button" class="btn-primary ib-new" id="ibNew">${ibSvg('<path d="M12 5v14M5 12h14"/>')} New email</button>`;
  body.innerHTML = `<div class="ib-wrap ib-ol${IB.open ? ' has-open' : ''}${IB.wide ? ' is-wide' : ''}">
    <nav class="ib-folders" aria-label="Folders">${newBtn}
      <div class="ib-boxes" role="list">${IB_BOXES.map(([k, l]) => `<button type="button" class="ib-box${IB.box === k ? ' on' : ''}" data-ibbox="${k}" aria-pressed="${IB.box === k}" role="listitem">${ibSvg(IB_ICON[k])}<span>${esc(ibT(l))}</span>${k === 'unread' ? `<b class="ib-count${IB.unread ? '' : ' hidden'}" id="ibFolderUnread">${IB.unread || ''}</b>` : ''}</button>`).join('')}</div></nav>
    <div class="ib-list-col">
      <div class="ib-list-head"><h3 id="ibBoxName">${esc(ibBoxName(IB.box))}</h3><span class="meta" id="ibListCount"></span></div>
      <p class="meta ib-address" id="ibAddress"></p>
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
  ibFit();
  await ibLoadList();
  if(IB.open) ibOpen(IB.open, true);
}

// v2.36: on a computer the 3 panes fill the screen from where they start down to the bottom (the email scrolls inside)
function ibFit(){
  const w = document.querySelector('.ib-ol'); if(!w || !w.getBoundingClientRect) return;
  const top = w.getBoundingClientRect().top + (window.scrollY || 0);
  if(top > 0) w.style.setProperty('--ib-top', Math.round(top) + 'px');
}
if(typeof window !== 'undefined') window.addEventListener('resize', () => ibFit());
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
    : `<div class="empty-note">${IB.q ? 'Nothing matches.' : IB.box === 'archived' ? 'Nothing archived.' : IB.box === 'open' && ibAdmin() ? 'No email yet. Email sent to ' + esc(IB.address || 'douglas@mail.relayfleet.us') + ' shows here, and you answer from here.' : IB.box === 'open' ? 'No email yet. When customers answer your invoices, estimates and updates, their emails show here.' : 'Nothing here.'}</div>`;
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
  if(IB.open !== id || !quiet){ IB.att = { files: [] }; IB.ppl = { to: [], cc: [] }; }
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
  IB.open = null; IB.thread = null; IB.wide = false; document.body.classList.remove('ib-reading');
  const col = document.getElementById('ibThread'); if(!col) return;
  const w = col.closest('.ib-wrap'); if(w) w.classList.remove('has-open', 'is-wide'); col.innerHTML = ibEmptyPane();
  document.querySelectorAll('[data-ibconv].is-open').forEach(b => b.classList.remove('is-open'));
}
function ibDrawThread(){
  const col = document.getElementById('ibThread'); if(!col || !IB.thread) return;
  const c = IB.thread.conversation, msgs = IB.thread.messages || [];
  const last = msgs[msgs.length - 1] || {};
  const subject = [...msgs].reverse().map(m => m.subject).find(Boolean) || c.doc_number || (c.name || c.email);
  IB.headSubj = ibBareSubj(subject);
  const lastSubj = [...msgs].reverse().filter(m => m.dir === 'in').map(m => m.subject).find(Boolean) || subject;
  const replySubj = /^re:/i.test(lastSubj) ? lastSubj : 'Re: ' + lastSubj;
  col.innerHTML = `<div class="ib-thread-head">
      <div class="ib-read-bar">
        <button type="button" class="ghost-btn ib-back" id="ibBack" aria-label="Back to the list">${ibSvg('<path d="m15 18-6-6 6-6"/>')}<span>${esc(ibBoxName(IB.box))}</span></button>
        <div class="ib-acts">${c.can_reply ? `<button type="button" class="ghost-btn" id="ibReplyBtn">${ibSvg('<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>')}<span>Reply</span></button>` : ''}
          ${c.invoice_id ? `<button type="button" class="ghost-btn" data-ibdoc="${c.invoice_id}">${esc(c.doc_number || 'Invoice')}</button>` : ''}
          <button type="button" class="ghost-btn" id="ibUnreadBtn">${ibSvg(IB_ICON.unread)}<span>Mark unread</span></button>
          <button type="button" class="ghost-btn" id="ibArchive">${ibSvg(IB_ICON.archived)}<span>${c.archived ? 'Move back to Inbox' : 'Archive'}</span></button>
          ${ibWideBtn()}</div></div>
      <h2 class="ib-subject">${esc(subject)}</h2>
      <div class="ib-who">${ibAvatar(c.name || c.email, true)}<span><b>${esc(c.name || c.email)}</b><span class="meta">${esc(c.email)}${c.customer ? ' · customer: ' + esc(c.customer) : ''}</span></span></div></div>
    <div class="ib-scroll" id="ibScroll"><div class="ib-msgs" id="ibMsgs">${msgs.map((m, i) => ibMsgHtml(m, i < msgs.length - 2 && msgs.length > 3)).join('') || '<div class="ib-empty">No email yet. Write the first one below.</div>'}</div>
    ${c.can_reply ? `<div class="ib-compose" id="ibCompose">
        <div class="ib-compose-more"><div class="ib-compose-to meta">To <b>${esc(c.name || c.email)}</b> · from ${esc(IB.thread.address || IB.address || 'your shop\'s address')}
            <button type="button" class="link ib-addppl" id="ibAddPpl">${esc(ibT('+ Add people'))}</button></div>
          <div class="ib-more-ppl hidden" id="ibMorePpl">${ibPeopleRow('to', 'To')}${ibPeopleRow('cc', 'Cc')}</div>
          <div class="ib-subj-row"><label for="ibSubj" class="meta">Subject</label><input id="ibSubj" maxlength="300" value="${esc(replySubj)}"></div></div>
        <textarea id="ibText" rows="2" maxlength="10000" placeholder="Write your answer…" aria-label="Your answer"></textarea>
        <div class="ib-chips" id="ibChips"></div>
        <div class="ib-compose-row"><button type="button" class="btn-primary ib-send" id="ibSend">${IB_SEND}</button><div class="ib-att-row">${ibAttachBtns()}</div></div>
        <p class="form-error" id="ibErr" role="alert"></p></div>`
      : `<p class="meta ib-noreply">As the accountant you answer customers about invoices. This conversation is not about one: the shop answers it.</p>`}</div>`;
  const scr = document.getElementById('ibScroll'), msgsEnd = document.getElementById('ibMsgs');
  if(scr && msgsEnd) scr.scrollTop = Math.max(0, msgsEnd.offsetTop + msgsEnd.offsetHeight - scr.clientHeight);   // the newest email, the answer box just below
  document.getElementById('ibBack').onclick = () => { ibClose(); ibLoadList(); };
  const cmp = document.getElementById('ibCompose'), openCompose = () => { if(cmp) cmp.classList.add('is-open'); };
  const rb = document.getElementById('ibReplyBtn'); if(rb) rb.onclick = () => { openCompose(); const ta = document.getElementById('ibText'); if(ta){ ta.scrollIntoView({ block: 'center' }); ta.focus(); } };
  if(cmp){ cmp.addEventListener('focusin', openCompose); ibWireAttach(cmp); ibWirePeople(cmp); }
  const ap = document.getElementById('ibAddPpl'); if(ap) ap.onclick = () => { const mp = document.getElementById('ibMorePpl'); if(mp) mp.classList.remove('hidden'); ap.remove(); const i = document.getElementById('ibPplIn-to'); if(i) i.focus(); };
  ibWireWide(col);
  col.querySelectorAll('[data-ibdoc]').forEach(b => b.onclick = () => { if(typeof openEstimateEditor === 'function') openEstimateEditor(Number(b.dataset.ibdoc)); });
  document.getElementById('ibUnreadBtn').onclick = async () => { const { error } = await sb.rpc(ibFn('inbox_set'), { p_conversation: c.id, p_archived: null, p_unread: true }); if(error){ relayFail(error, 'Could not mark it unread'); return; } ibClose(); ibInit(); };
  document.getElementById('ibArchive').onclick = async () => { const { error } = await sb.rpc(ibFn('inbox_set'), { p_conversation: c.id, p_archived: !c.archived, p_unread: null }); if(error){ relayFail(error, 'Could not do that'); return; }
    if(typeof recordsToast === 'function') recordsToast(c.archived ? 'Moved back to Inbox' : 'Archived'); ibClose(); ibInit(); };
  const send = document.getElementById('ibSend'); if(send) send.onclick = ibSend;
  const ta = document.getElementById('ibText'); if(ta) ta.onkeydown = (e) => { if(e.key === 'Enter' && (e.metaKey || e.ctrlKey)) ibSend(); };
  col.querySelectorAll('[data-ibfile]').forEach(b => b.onclick = () => ibOpenFile(b.dataset.ibfile, b.dataset.ibname));
  col.querySelectorAll('[data-ibpic]').forEach(b => b.onclick = (e) => { e.stopPropagation(); ibViewPic(b.dataset.ibpic, b.dataset.ibname); });
  ibLoadPics(col);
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
  const att = m.attachments || [], pics = att.filter(a => a.path && ibIsPic(a));
  const files = att.filter(a => !a.path || !ibIsPic(a)).map(a => a.path ? `<button type="button" class="ib-file" data-ibfile="${esc(a.path)}" data-ibname="${esc(a.name || 'file')}"><span class="ib-file-ic">${esc(ibExt(a.name))}</span><span class="ib-file-txt"><b>${esc(a.name || 'file')}</b>${a.size ? `<span class="meta">${esc(ibSize(a.size))}</span>` : ''}</span></button>`
    : `<span class="ib-file is-lost meta">📎 ${esc(a.name || 'file')} (${esc(a.skipped || 'not kept')})</span>`).join('');
  const picsHtml = pics.length ? `<div class="ib-pics${pics.length === 1 ? ' one' : ''}">${pics.map(a => `<button type="button" class="ib-pic" data-ibpic="${esc(a.path)}" data-ibname="${esc(a.name || 'picture')}" aria-label="${esc(ibT('Open the picture'))}: ${esc(a.name || '')}"><img alt="${esc(a.name || '')}" data-ibsrc="${esc(a.path)}" loading="lazy"></button>`).join('')}</div>` : '';
  const showSubj = m.subject && !label && ibBareSubj(m.subject) !== IB.headSubj;
  const rc = m.recipients || {}, more = [].concat(rc.to || []), ccs = [].concat(rc.cc || []);
  const whoTo = out && (more.length || ccs.length) ? `<div class="ib-rcpt meta">${esc(ibT('To'))}: ${esc([m.to_email || (IB.thread && IB.thread.conversation.email)].concat(more).filter(Boolean).join(', '))}${ccs.length ? ` · Cc: ${esc(ccs.join(', '))}` : ''}</div>` : '';
  return `<div class="ib-msg ${out ? 'out' : 'in'}${label ? ' is-doc' : ''}${long ? ' is-long' : ''}${folded ? ' is-folded' : ''}"${folded ? ' role="button" tabindex="0" aria-label="Show this email"' : ''}>
    <div class="ib-meta"><b>${esc(who)}</b> · ${esc(new Date(m.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${m.doc_number ? ' · ' + esc(m.doc_number) : ''}${status}</div>
    ${whoTo}${m.suspicious ? '<div class="ib-warn">Relay could not confirm this email really comes from this address. Be careful with links and payment details.</div>' : ''}
    ${label ? `<div class="ib-doc">${esc(label)}</div>` : ''}
    ${showSubj ? `<div class="ib-subj">${esc(m.subject)}</div>` : ''}
    ${m.body ? `<div class="ib-text">${esc(m.body)}</div>` : ''}${long ? '<button type="button" class="link" data-ibmore="1">Show all</button>' : ''}
    ${picsHtml}${files ? `<div class="ib-files">${files}</div>` : ''}</div>`;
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
  const subjEl = document.getElementById('ibSubj'), subject = (subjEl && subjEl.value.trim()) || null;
  if(IB.att.files.some(f => f.uploading)){ if(err) err.textContent = ibT('Wait until the files finish uploading.'); return; }
  const files = ibFilesToSend();
  if(!text && !files.length){ if(err) err.textContent = 'Write your answer first.'; return; }
  IB.sending = true; if(btn){ btn.disabled = true; btn.textContent = ibT('Sending…'); }
  const id = IB.thread.conversation.id;
  const ppl = ibPeopleToSend(); if(ppl.bad){ IB.sending = false; if(btn){ btn.disabled = false; btn.innerHTML = IB_SEND; } if(err) err.textContent = relayFmt('Check this address: {a}', { a: ppl.bad }); return; }
  const { data, error } = await sb.functions.invoke('inbox-send', { body: { conversationId: id, body: text, subject, files, to: ppl.to, cc: ppl.cc } });
  IB.sending = false; if(btn){ btn.disabled = false; btn.innerHTML = IB_SEND; }
  const msg = (error && (error.message || String(error))) || (data && data.error);
  if(msg && !(data && data.message)){ if(err) err.textContent = friendlyError({ message: msg }).message; return; }   // nothing was written: keep the text
  if(ta) ta.value = ''; IB.att = { files: [] }; IB.ppl = { to: [], cc: [] };
  if(msg && typeof relayNotice === 'function') relayNotice('Your answer is in the conversation but the email was not sent: ' + msg, { kind: 'error' });
  else if(typeof recordsToast === 'function') recordsToast('Sent');
  await ibOpen(id, true); ibLoadList();
}
// v2.36: a new email opens in the reading pane (full screen on a phone), like Outlook: To, name, Subject, the words, files
function ibNewMessage(){
  const col = document.getElementById('ibThread'); if(!col) return;
  IB.open = null; IB.thread = null; IB.att = { files: [] }; IB.ppl = { to: [], cc: [] };
  const wrap = col.closest('.ib-wrap'); if(wrap) wrap.classList.add('has-open');
  document.body.classList.add('ib-reading');
  document.querySelectorAll('[data-ibconv].is-open').forEach(b => b.classList.remove('is-open'));
  col.innerHTML = `<div class="ib-thread-head">
      <div class="ib-read-bar">
        <button type="button" class="ghost-btn ib-back" id="ibBack" aria-label="Back to the list">${ibSvg('<path d="m15 18-6-6 6-6"/>')}<span>${esc(ibBoxName(IB.box))}</span></button>
        <div class="ib-acts"><button type="button" class="ghost-btn" id="ibDiscard">${ibSvg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>')}<span>Discard</span></button>${ibWideBtn()}</div></div>
      <h2 class="ib-subject">New email</h2></div>
    <div class="ib-new-form" id="ibCompose">
      ${ibPeopleRow('to', 'To', true)}
      <div class="ib-cc-wrap hidden" id="ibCcWrap">${ibPeopleRow('cc', 'Cc')}</div>
      <div class="ib-nf-row"><label for="ibSubj">Subject</label><input id="ibSubj" maxlength="300"></div>
      <textarea id="ibText" rows="8" maxlength="10000" placeholder="Write your email…" aria-label="Your email"></textarea>
      <div class="ib-chips" id="ibChips"></div>
      <div class="ib-compose-row"><button type="button" class="btn-primary ib-send" id="ibSend">${IB_SEND}</button><div class="ib-att-row">${ibAttachBtns()}</div></div>
      <p class="form-error" id="ibErr" role="alert"></p>
      ${IB.address ? `<p class="meta">${esc(ibT('From'))} ${esc(IB.address)}</p>` : ''}</div>`;
  const leave = async () => {
    const dirty = ['ibPplIn-to', 'ibSubj', 'ibText'].some(k => { const e = document.getElementById(k); return e && e.value.trim(); }) || IB.att.files.length || IB.ppl.to.length || IB.ppl.cc.length;
    if(dirty && typeof relayConfirm === 'function' && !(await relayConfirm({ message: ibT('Throw away this email?'), confirmText: ibT('Discard') }))) return;
    IB.att = { files: [] }; IB.ppl = { to: [], cc: [] }; ibClose();
  };
  document.getElementById('ibBack').onclick = leave;
  document.getElementById('ibDiscard').onclick = leave;
  document.getElementById('ibSend').onclick = ibSendNew;
  ibWireAttach(document.getElementById('ibCompose'));
  ibWirePeople(document.getElementById('ibCompose'));
  const ccb = document.getElementById('ibShowCc'); if(ccb) ccb.onclick = () => { document.getElementById('ibCcWrap').classList.remove('hidden'); ccb.remove(); const i = document.getElementById('ibPplIn-cc'); if(i) i.focus(); };
  ibWireWide(col);
  const to = document.getElementById('ibPplIn-to'); if(to) to.focus();
}
async function ibSendNew(){
  if(IB.sending) return;
  const v = id => (document.getElementById(id) || {}).value || '';
  ['to', 'cc'].forEach(k => ibPeopleCommit(k));
  const subject = v('ibSubj').trim(), text = v('ibText').trim();
  const err = document.getElementById('ibErr'), btn = document.getElementById('ibSend'), say = t => { if(err) err.textContent = ibT(t); };
  say('');
  const bad = IB.ppl.to.concat(IB.ppl.cc).find(p => !ibIsEmail(p.email));
  if(bad){ if(err) err.textContent = relayFmt('Check this address: {a}', { a: bad.email }); return; }
  if(!IB.ppl.to.length) return say('Write the email address first.');
  if(IB.ppl.to.length + IB.ppl.cc.length > 10) return say('One email can go to 10 people at most.');
  const first = IB.ppl.to[0], email = first.email, name = first.name || '';
  if(!subject) return say('Write a subject first.');
  if(IB.att.files.some(f => f.uploading)) return say('Wait until the files finish uploading.');
  const files = ibFilesToSend();
  if(!text && !files.length) return say('Write your email first.');
  IB.sending = true; if(btn){ btn.disabled = true; btn.textContent = ibT('Sending…'); }
  const done = () => { IB.sending = false; if(btn){ btn.disabled = false; btn.innerHTML = IB_SEND; } };
  const { data: conv, error } = await sb.rpc(ibFn('inbox_start'), { p_email: email, p_name: name || null });
  if(error){ done(); if(err) err.textContent = friendlyError(error).message; return; }
  const id = Number(conv);
  const { data, error: e2 } = await sb.functions.invoke('inbox-send', { body: { conversationId: id, body: text, subject, files,
    to: IB.ppl.to.slice(1).map(p => p.email), cc: IB.ppl.cc.map(p => p.email) } });
  done();
  const msg = (e2 && (e2.message || String(e2))) || (data && data.error);
  if(msg && !(data && data.message)){ if(err) err.textContent = friendlyError({ message: msg }).message; return; }
  IB.att = { files: [] }; IB.ppl = { to: [], cc: [] };
  if(msg && typeof relayNotice === 'function') relayNotice('Your email is in the conversation but it was not sent: ' + msg, { kind: 'error' });
  else if(typeof recordsToast === 'function') recordsToast('Sent');
  IB.box = 'open'; IB.open = id; await ibInit();
}

// ---------- v2.37: several people on one email (To and Cc, migration 0105) ----------
function ibIsEmail(x){ return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(String(x || '').trim()); }
// one row of people: chips, then a box to type more (Enter, comma or a space adds one), suggestions below
function ibPeopleRow(kind, label, withCc){
  return `<div class="ib-nf-row ib-ppl" data-ppl="${kind}"><label for="ibPplIn-${kind}">${esc(ibT(label))}</label>
    <div class="ib-ppl-box"><span class="ib-ppl-chips" id="ibPplChips-${kind}"></span><input type="text" id="ibPplIn-${kind}" class="ib-ppl-in" autocomplete="off" inputmode="email" maxlength="400"
      placeholder="${esc(ibT(kind === 'to' ? 'Name or email' : 'Add people'))}" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="ibSugg-${kind}"></div>
    ${withCc ? `<button type="button" class="link ib-showcc" id="ibShowCc">Cc</button>` : ''}
    <div class="ib-sugg hidden" id="ibSugg-${kind}" role="listbox"></div></div>`;
}
function ibPeopleDraw(kind){
  const box = document.getElementById('ibPplChips-' + kind); if(!box) return;
  box.innerHTML = IB.ppl[kind].map((p, i) => `<span class="ib-pchip${ibIsEmail(p.email) ? '' : ' bad'}" title="${esc(p.email)}">${esc(p.name || p.email)}<button type="button" class="ib-pchip-x" data-pplrm="${kind}:${i}" aria-label="${esc(ibT('Remove'))} ${esc(p.email)}">×</button></span>`).join('');
  box.querySelectorAll('[data-pplrm]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const [k, i] = b.dataset.pplrm.split(':'); IB.ppl[k].splice(Number(i), 1); ibPeopleDraw(k); });
}
// typed text becomes people (several at once when pasted with commas or semicolons)
function ibPeopleAdd(kind, text, name){
  const parts = String(text || '').split(/[,;\s]+/).map(x => x.trim().replace(/^<|>$/g, '')).filter(Boolean);
  const all = () => IB.ppl.to.concat(IB.ppl.cc).map(p => p.email.toLowerCase());
  parts.forEach(x => { if(!all().includes(x.toLowerCase())) IB.ppl[kind].push({ email: x.toLowerCase(), name: parts.length === 1 ? (name || '') : '' }); });
  ibPeopleDraw(kind);
}
function ibPeopleCommit(kind){ const i = document.getElementById('ibPplIn-' + kind); if(i && i.value.trim()){ ibPeopleAdd(kind, i.value); i.value = ''; } ibSuggHide(kind); }
function ibSuggHide(kind){ const s = document.getElementById('ibSugg-' + kind); if(s){ s.classList.add('hidden'); s.innerHTML = ''; } const i = document.getElementById('ibPplIn-' + kind); if(i) i.setAttribute('aria-expanded', 'false'); }
// suggestions: the shop's customers with an email, and people it has emailed (Relay's admin: its own email)
async function ibSuggest(q){
  const s = String(q || '').replace(/[,()%*\\]/g, ' ').trim(); if(s.length < 2) return [];
  const out = [], seen = new Set(IB.ppl.to.concat(IB.ppl.cc).map(p => p.email));
  const add = (email, name) => { email = String(email || '').trim().toLowerCase(); if(ibIsEmail(email) && !seen.has(email)){ seen.add(email); out.push({ email, name: name || '' }); } };
  const jobs = [sb.from('inbox_conversations').select('email, name').or(`email.ilike.%${s}%,name.ilike.%${s}%`).order('last_at', { ascending: false }).limit(8)];
  if(!ibAdmin() && session && session.orgId) jobs.push(sb.from('customers').select('company_name, contact_name, email, billing_email').eq('org_id', session.orgId).or(`email.ilike.%${s}%,billing_email.ilike.%${s}%,company_name.ilike.%${s}%,contact_name.ilike.%${s}%`).limit(8));
  const [conv, cust] = await Promise.all(jobs.map(j => j.then(r => (r && r.data) || [], () => [])));
  (cust || []).forEach(c => { add(c.email, c.contact_name ? c.contact_name + ' · ' + c.company_name : c.company_name); if(c.billing_email && c.billing_email !== c.email) add(c.billing_email, c.company_name + ' (billing)'); });
  (conv || []).forEach(c => add(c.email, c.name));
  return out.slice(0, 8);
}
function ibWirePeople(root){
  if(!root) return;
  root.querySelectorAll('.ib-ppl').forEach(row => {
    const kind = row.dataset.ppl, inp = row.querySelector('.ib-ppl-in'), sug = row.querySelector('.ib-sugg'); if(!inp) return;
    let t = null, seq = 0, list = [], pick = -1;
    const show = () => { sug.innerHTML = list.map((p, i) => `<button type="button" role="option" class="ib-sugg-row${i === pick ? ' on' : ''}" data-sugg="${i}" aria-selected="${i === pick}">${ibAvatar(p.name || p.email)}<span><b>${esc(p.name || p.email)}</b>${p.name ? `<span class="meta">${esc(p.email)}</span>` : ''}</span></button>`).join('');
      sug.classList.toggle('hidden', !list.length); inp.setAttribute('aria-expanded', String(!!list.length));
      sug.querySelectorAll('[data-sugg]').forEach(b => b.onmousedown = (e) => { e.preventDefault(); choose(Number(b.dataset.sugg)); }); };
    const choose = (i) => { const p = list[i]; if(!p) return; inp.value = ''; ibPeopleAdd(kind, p.email, p.name); list = []; pick = -1; show(); inp.focus(); };
    row.querySelector('.ib-ppl-box').onclick = () => inp.focus();
    inp.oninput = () => {
      if(/[,;]\s*$/.test(inp.value) || (/\s$/.test(inp.value) && ibIsEmail(inp.value))){ ibPeopleCommit(kind); return; }
      clearTimeout(t); const q = inp.value, mine = ++seq;
      t = setTimeout(async () => { const r = await ibSuggest(q); if(mine !== seq) return; list = r; pick = r.length ? 0 : -1; show(); }, 200);
    };
    inp.onkeydown = (e) => {
      if(e.key === 'ArrowDown' && list.length){ e.preventDefault(); pick = (pick + 1) % list.length; show(); }
      else if(e.key === 'ArrowUp' && list.length){ e.preventDefault(); pick = (pick - 1 + list.length) % list.length; show(); }
      else if(e.key === 'Enter' || (e.key === 'Tab' && inp.value.trim())){
        const typed = inp.value.trim().toLowerCase();
        if(ibIsEmail(typed) && !list.some(p => p.email === typed)){ e.preventDefault(); ibPeopleCommit(kind); return; }   // a whole address typed: that one, not a suggestion
        if(pick >= 0 && list.length){ e.preventDefault(); choose(pick); } else if(inp.value.trim()){ e.preventDefault(); ibPeopleCommit(kind); } }
      else if(e.key === ' ' && ibIsEmail(inp.value)){ e.preventDefault(); ibPeopleCommit(kind); }
      else if(e.key === 'Escape'){ list = []; show(); }
      else if(e.key === 'Backspace' && !inp.value && IB.ppl[kind].length){ IB.ppl[kind].pop(); ibPeopleDraw(kind); }
    };
    inp.onblur = () => setTimeout(() => { if(document.activeElement !== inp) ibPeopleCommit(kind); }, 150);
    inp.onpaste = () => setTimeout(() => { if(/[,;\s]/.test(inp.value.trim())) ibPeopleCommit(kind); }, 0);
    ibPeopleDraw(kind);
  });
}
// the extra people on an answer (the conversation's own person is always on it)
function ibPeopleToSend(){
  ['to', 'cc'].forEach(k => ibPeopleCommit(k));
  const bad = IB.ppl.to.concat(IB.ppl.cc).find(p => !ibIsEmail(p.email));
  return { to: IB.ppl.to.map(p => p.email), cc: IB.ppl.cc.map(p => p.email), bad: bad ? bad.email : null };
}
// computer: "wide" hides the folders and the list, so the email gets the whole box
function ibWideBtn(){ return `<button type="button" class="ghost-btn ib-widebtn" id="ibWide" aria-pressed="${IB.wide}" title="${esc(ibT(IB.wide ? 'Show the list' : 'Make the email wider'))}">${ibSvg(IB.wide ? '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>' : '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>')}<span>${esc(ibT(IB.wide ? 'Show the list' : 'Wider'))}</span></button>`; }
function ibWireWide(col){
  const b = col && col.querySelector('#ibWide'); if(!b) return;
  b.onclick = () => { IB.wide = !IB.wide; const w = col.closest('.ib-ol'); if(w) w.classList.toggle('is-wide', IB.wide); b.outerHTML = ibWideBtn(); ibWireWide(col); };
}

// ---------- v2.36: files on an email (migration 0104) ----------
const IB_SEND = ibSvg('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>') + '<span>Send</span>';
const IB_MAX_FILES = 5, IB_MAX_BYTES = 10 * 1024 * 1024;
function ibIsPic(a){ return /^image\//.test((a && a.type) || '') || /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test((a && a.name) || ''); }
function ibExt(n){ const m = String(n || '').match(/\.([a-z0-9]{1,4})$/i); return m ? m[1].toUpperCase() : 'FILE'; }
function ibSize(n){ n = Number(n || 0); return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function ibBareSubj(x){ return String(x || '').replace(/^\s*((re|fwd?)\s*:\s*)+/i, '').trim().toLowerCase(); }
function ibSafeName(n){ return String(n || 'file').replace(/[^\w.\- ]+/g, '_').replace(/^[.\s]+/, '').slice(-120) || 'file'; }
function ibFilesToSend(){ return IB.att.files.filter(f => f.path).map(f => ({ path: f.path, name: f.name, type: f.type, size: f.size })); }
// the shop's folder for files it sends (the accountant's: the shop they keep the books for; Relay's own mailbox: "relay")
async function ibPrefix(){
  if(ibAdmin()) return 'relay';
  if(IB.org) return IB.org;
  const { data, error } = await sb.rpc('inbox_org');
  if(error || !data) throw new Error('no folder');
  IB.org = String(data); return IB.org;
}
function ibAttachBtns(){
  return `<input type="file" id="ibFileIn" multiple hidden aria-hidden="true">
    <button type="button" class="ghost-btn ib-att" id="ibAttach">${ibSvg('<path d="m21.4 11-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8l8.5-8.5a3.7 3.7 0 0 1 5.2 5.2l-8.5 8.5a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8"/>')}<span>${esc(ibT('Attach'))}</span></button>
    ${session && session.role === 'shop' ? `<button type="button" class="ghost-btn ib-att" id="ibFromRelay">${ibSvg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>')}<span>${esc(ibT('From Relay'))}</span></button>` : ''}`;
}
function ibWireAttach(root){
  if(!root) return;
  const inp = root.querySelector('#ibFileIn'), a = root.querySelector('#ibAttach'), r = root.querySelector('#ibFromRelay');
  if(a && inp){ a.onclick = () => inp.click(); inp.onchange = async () => { const fs = [...(inp.files || [])]; inp.value = ''; for(const f of fs) await ibAddBlob(f, f.name, f.type); }; }
  if(r) r.onclick = ibFromRelay;
  ibDrawChips();
}
function ibAttErr(t){ const e = document.getElementById('ibErr'); if(e) e.textContent = t; else if(typeof relayNotice === 'function') relayNotice(t, { kind: 'error' }); }
// one file onto the email: phone photos shrunk first, then put in the shop's "out" folder (only there: migration 0104)
async function ibAddBlob(blob, name, type){
  ibAttErr('');
  if(IB.att.files.length >= IB_MAX_FILES){ ibAttErr(relayFmt('You can attach {n} files at most to one email.', { n: IB_MAX_FILES })); return false; }
  type = type || blob.type || 'application/octet-stream';
  if(/^image\/(jpeg|png|webp|heic|heif)/i.test(type) && blob.size > 1500000 && typeof compressImage === 'function'){
    try { const c = await compressImage(blob instanceof File ? blob : new File([blob], name || 'photo.jpg', { type })); if(c && c.size < blob.size){ blob = c; type = c.type || type; name = c.name || name; } } catch(_){ /* keep the original */ }
  }
  const used = IB.att.files.reduce((n, f) => n + (f.size || 0), 0);
  if(used + blob.size > IB_MAX_BYTES){ ibAttErr(ibT('The files would be larger than 10 MB together. Send fewer or smaller files.')); return false; }
  const f = { name: name || 'file', type, size: blob.size, uploading: true, key: Math.random().toString(36).slice(2, 10) };
  if(/^image\//.test(type) && typeof URL !== 'undefined' && URL.createObjectURL){ try { f.preview = URL.createObjectURL(blob); } catch(_){ } }
  const st = IB.att; st.files.push(f); ibDrawChips();
  try {
    const pth = `${await ibPrefix()}/out/${Date.now().toString(36)}${f.key}/${ibSafeName(f.name)}`;
    const { error } = await sb.storage.from('inbox-files').upload(pth, blob, { contentType: type, upsert: false });
    if(error) throw error;
    f.path = pth; f.uploading = false;
  } catch(e){
    st.files = st.files.filter(x => x !== f);
    ibAttErr(relayFmt('{name} could not be attached. Try again.', { name: f.name }));
  }
  ibDrawChips();
  return !!f.path;
}
function ibDrawChips(){
  const box = document.getElementById('ibChips'); if(!box) return;
  box.innerHTML = IB.att.files.map(f => `<span class="ib-chip${f.uploading ? ' is-up' : ''}">${f.preview ? `<img src="${esc(f.preview)}" alt="">` : `<span class="ib-file-ic">${esc(ibExt(f.name))}</span>`}
    <span class="ib-chip-txt"><b>${esc(f.name)}</b><span class="meta">${f.uploading ? esc(ibT('Uploading…')) : esc(ibSize(f.size))}</span></span>
    <button type="button" class="ib-chip-x" data-ibrm="${f.key}" aria-label="${esc(ibT('Remove'))} ${esc(f.name)}">×</button></span>`).join('');
  box.querySelectorAll('[data-ibrm]').forEach(b => b.onclick = () => { IB.att.files = IB.att.files.filter(f => f.key !== b.dataset.ibrm); ibDrawChips(); });
  const c = document.getElementById('ibCompose'); if(c && IB.att.files.length) c.classList.add('is-open');
}
// pictures in the email: one signed link for all of them (an hour), then tap one to see it big
async function ibLoadPics(root){
  const imgs = [...root.querySelectorAll('img[data-ibsrc]')]; if(!imgs.length) return;
  const paths = [...new Set(imgs.map(i => i.dataset.ibsrc))];
  const { data } = await sb.storage.from('inbox-files').createSignedUrls(paths, 3600);
  (data || []).forEach((d, i) => { if(d && d.signedUrl) IB.picUrls[paths[i]] = d.signedUrl; });
  imgs.forEach(i => { const u = IB.picUrls[i.dataset.ibsrc]; if(u) i.src = u; else { const b = i.closest('.ib-pic'); if(b) b.classList.add('is-broken'); } });
}
async function ibViewPic(pathName, name){
  let url = IB.picUrls[pathName];
  if(!url){ const { data } = await sb.storage.from('inbox-files').createSignedUrls([pathName], 3600); url = data && data[0] && data[0].signedUrl; }
  if(!url){ relayNotice('The file could not be opened.', { kind: 'error' }); return; }
  const d = document.createElement('div'); d.className = 'ib-lightbox'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', name || 'Picture');
  d.innerHTML = `<div class="ib-lb-bar"><b>${esc(name || '')}</b><a class="ghost-btn" href="${esc(url)}" target="_blank" rel="noopener" download="${esc(name || '')}">${esc(ibT('Download'))}</a>
    <button type="button" class="ghost-btn" data-lbclose aria-label="${esc(ibT('Close'))}">${ibSvg('<path d="M18 6 6 18M6 6l12 12"/>')}</button></div><img src="${esc(url)}" alt="${esc(name || '')}">`;
  const key = e => { if(e.key === 'Escape') close(); };
  const close = () => { d.remove(); document.removeEventListener('keydown', key); };
  d.onclick = e => { if(e.target === d || e.target.closest('[data-lbclose]')) close(); };
  document.addEventListener('keydown', key); document.body.appendChild(d);
  const x = d.querySelector('[data-lbclose]'); if(x) x.focus();
}
// "From Relay": an invoice or estimate as its PDF, or photos from a work order, without downloading them first
async function ibFromRelay(){
  const wrap = document.createElement('div'); wrap.className = 'ib-fr';
  wrap.innerHTML = `<div class="fleet-tabs ib-fr-tabs" role="tablist"><button type="button" class="fleet-tab active" data-frtab="docs">${esc(ibT('Invoices and estimates'))}</button><button type="button" class="fleet-tab" data-frtab="photos">${esc(ibT('Work order photos'))}</button></div>
    <input type="search" id="ibFrQ" placeholder="${esc(ibT('Search number or customer'))}" aria-label="${esc(ibT('Search number or customer'))}">
    <div class="ib-fr-list" id="ibFrList"></div><p class="form-error" id="ibFrErr" role="alert"></p>`;
  if(typeof openFormSheet === 'function') openFormSheet(ibT('Attach from Relay'), [wrap]); else document.body.appendChild(wrap);
  let tab = 'docs', t = null, seq = 0;
  const q = wrap.querySelector('#ibFrQ'), list = wrap.querySelector('#ibFrList'), ferr = wrap.querySelector('#ibFrErr');
  const clean = () => (q.value || '').replace(/[,()%*\\]/g, ' ').trim();
  const finish = () => { if(typeof closeFormSheet === 'function') closeFormSheet(); else wrap.remove(); };
  const load = async () => {
    const mine = ++seq, s = clean(); ferr.textContent = '';
    list.innerHTML = typeof skelRows === 'function' ? skelRows(3) : '';
    if(tab === 'docs'){
      let qq = sb.from('invoices').select('id, kind, doc_number, customer_name, created_at').eq('org_id', session.orgId).order('created_at', { ascending: false }).limit(25);
      if(s) qq = qq.or(`doc_number.ilike.%${s}%,customer_name.ilike.%${s}%`);
      const { data, error } = await qq; if(mine !== seq) return;
      if(error){ list.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
      list.innerHTML = (data || []).length ? data.map(r => `<button type="button" class="ib-fr-row" data-frdoc="${r.id}" data-frname="${esc(r.doc_number || (r.kind || 'invoice') + '-' + r.id)}">
          <span class="ib-file-ic">PDF</span><span class="ib-fr-txt"><b>${esc(r.doc_number || '#' + r.id)}</b><span class="meta">${esc(ibT(r.kind === 'estimate' ? 'Estimate' : 'Invoice'))} · ${esc(r.customer_name || '')} · ${esc(new Date(r.created_at).toLocaleDateString())}</span></span></button>`).join('')
        : `<p class="meta">${esc(ibT('Nothing matches.'))}</p>`;
      list.querySelectorAll('[data-frdoc]').forEach(b => b.onclick = async () => {
        ferr.textContent = ''; b.disabled = true; b.classList.add('is-busy');
        try {
          const { data: { session: ss } } = await sb.auth.getSession();
          const res = await fetch(`${SUPABASE_URL}/functions/v1/get-invoice-pdf?invoiceId=${Number(b.dataset.frdoc)}`, { headers: { Authorization: `Bearer ${ss.access_token}`, apikey: SUPABASE_KEY } });
          if(!res.ok) throw new Error('pdf');
          const blob = await res.blob(); finish();
          await ibAddBlob(blob, b.dataset.frname + '.pdf', 'application/pdf');
        } catch(_){ b.disabled = false; b.classList.remove('is-busy'); ferr.textContent = ibT('The PDF could not be made. Try again.'); }
      });
    } else {
      let qq = sb.from('jobs').select('id, ro_number, customer, vehicle, created_at').eq('org_id', session.orgId).order('created_at', { ascending: false }).limit(25);
      if(s) qq = qq.or(`ro_number.ilike.%${s}%,customer.ilike.%${s}%,vehicle.ilike.%${s}%`);
      const { data, error } = await qq; if(mine !== seq) return;
      if(error){ list.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
      list.innerHTML = (data || []).length ? data.map(r => `<button type="button" class="ib-fr-row" data-frjob="${r.id}"><span class="ib-file-ic">WO</span><span class="ib-fr-txt"><b>${esc(r.ro_number || '#' + r.id)}</b><span class="meta">${esc(r.customer || '')}${r.vehicle ? ' · ' + esc(r.vehicle) : ''}</span></span></button>`).join('')
        : `<p class="meta">${esc(ibT('Nothing matches.'))}</p>`;
      list.querySelectorAll('[data-frjob]').forEach(b => b.onclick = () => photos(Number(b.dataset.frjob), b.querySelector('b').textContent));
    }
  };
  const photos = async (jobId, label) => {
    const mine = ++seq;
    list.innerHTML = typeof skelRows === 'function' ? skelRows(2) : '';
    const { data, error } = await sb.from('job_attachments').select('id, file_path, file_name, file_type').eq('job_id', jobId).order('created_at', { ascending: true });
    if(mine !== seq) return;
    const pics = (data || []).filter(f => /^image\//.test(f.file_type || '') || /\.(jpe?g|png|gif|webp|heic)$/i.test(f.file_name || ''));
    const back = `<button type="button" class="link ib-fr-back" id="ibFrBack">‹ ${esc(ibT('Work orders'))}</button>`;
    if(error || !pics.length){ list.innerHTML = back + `<p class="meta">${esc(ibT(error ? 'The photos could not be loaded.' : 'This work order has no photos.'))}</p>`; list.querySelector('#ibFrBack').onclick = load; return; }
    const { data: urls } = await sb.storage.from('job-attachments').createSignedUrls(pics.map(p => p.file_path), 3600);
    if(mine !== seq) return;
    list.innerHTML = `${back}<p class="meta">${esc(label)} · ${esc(ibT('Tap the photos to attach'))}</p>
      <div class="ib-fr-pics">${pics.map((p, i) => `<label class="ib-fr-pic"><input type="checkbox" data-frpic="${i}"><img alt="${esc(p.file_name || '')}" src="${esc((urls && urls[i] && urls[i].signedUrl) || '')}"></label>`).join('')}</div>
      <button type="button" class="btn-primary" id="ibFrAdd" disabled>${esc(ibT('Attach'))}</button>`;
    list.querySelector('#ibFrBack').onclick = load;
    const add = list.querySelector('#ibFrAdd'), boxes = [...list.querySelectorAll('[data-frpic]')];
    const count = () => { const n = boxes.filter(x => x.checked).length; add.disabled = !n; add.textContent = n ? relayFmt(n === 1 ? 'Attach {n} photo' : 'Attach {n} photos', { n }) : ibT('Attach'); };
    boxes.forEach(x => x.onchange = count);
    add.onclick = async () => {
      const chosen = boxes.filter(x => x.checked).map(x => Number(x.dataset.frpic));
      if(chosen.length + IB.att.files.length > IB_MAX_FILES){ ferr.textContent = relayFmt('You can attach {n} files at most to one email.', { n: IB_MAX_FILES }); return; }
      add.disabled = true; add.textContent = ibT('Getting the photos…');
      const blobs = [];
      for(const i of chosen){ try { const r = await fetch(urls[i].signedUrl); if(r.ok) blobs.push([await r.blob(), pics[i]]); } catch(_){ } }
      if(!blobs.length){ ferr.textContent = ibT('The photos could not be loaded.'); count(); return; }
      finish();
      for(const [bl, p] of blobs) await ibAddBlob(bl, p.file_name || 'photo.jpg', p.file_type || bl.type);
    };
  };
  wrap.querySelectorAll('[data-frtab]').forEach(b => b.onclick = () => { tab = b.dataset.frtab; wrap.querySelectorAll('[data-frtab]').forEach(x => x.classList.toggle('active', x === b)); load(); });
  q.oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
  load();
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
    <p class="meta">Invoices, estimates and updates go out in your shop's name from this address. Customers' answers come into Email.</p>
    ${domain === 'mail.relayfleet.us' ? `<p class="meta ib-oldaddr">${esc(relayFmt('Answers to your old address ({a}) still arrive here.', { a: data.mail_slug + '@relayfleet.us' }))}</p>` : ''}</div>`;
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
