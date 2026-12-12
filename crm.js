// ============================================================
// RelayFleet v2.31 — Admin → Sales → CRM (migration 0100, Edge Function sales-webhook for the 8 AM alert).
// Douglas (11 Dec 2026): "next we are creating a CRM system within my admin pannel" … "do some research on CRMs and do it properly
// maybe you can check HubSpot how it does it and go". His answers: one card per shop from first call to paying customer; a board
// with columns; a timeline, follow-ups, notes and tags, deal value and stats. Plan + research: drafts/crm-plan.md.
// From HubSpot/Pipedrive: columns with totals weighted by the chance of closing; Lost needs a reason; every open card should have
// a next step ("No next step" / "Quiet" flags, late follow-ups in red); a side panel with quick "log a call / email / meeting".
// ============================================================
const CRM_STAGES = [
  { k: 'new', name: 'New', p: 0.1 }, { k: 'contacted', name: 'Contacted', p: 0.2 }, { k: 'demo', name: 'Demo booked', p: 0.5 },
  { k: 'trial', name: 'Trial', p: 0.7 }, { k: 'customer', name: 'Customer', p: 1 }, { k: 'lost', name: 'Lost', p: 0 }];
const CRM_OPEN = ['new', 'contacted', 'demo', 'trial'];
const CRM_LOST = ['Not interested', 'Price', 'Went with other software', 'Too small for now', 'Never reached them', 'Asked not to be called', 'Cancelled Relay', 'Other'];
const CRM_QUIET_DAYS = 14;
const CRM_KIND = { note: 'Note', call: 'Logged call', email: 'Email', meeting: 'Meeting' };
const CRM_CALL = { talked: 'Talked', call_back: 'Call back', not_interested: 'Not interested', wants_demo: 'Wants a demo', do_not_call: 'Do not call', wrong_number: 'Wrong number', no_answer: 'No answer', voicemail: 'Voicemail' };
const crm = { view: 'board', q: '', tag: '', data: null, open: null, live: null, timer: null };

const crmStage = k => CRM_STAGES.find(s => s.k === k) || CRM_STAGES[0];
const crmMoney = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
const crmTz = () => (crm.data && crm.data.timezone) || 'America/Chicago';
const crmPhone = p => typeof salesPhone === 'function' ? salesPhone(p) : String(p || '');
function crmWhen(iso, o){ try { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: crmTz() }, o || { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })).format(new Date(iso)); } catch(_){ return new Date(iso).toLocaleString(); } }
function crmAgo(iso){
  const d = (Date.now() - Date.parse(iso)) / 864e5;
  if(d < 1) return 'today'; if(d < 2) return 'yesterday'; return Math.floor(d) + ' days ago';
}
// end of today in Douglas's time zone
function crmEndOfToday(){
  const tz = crmTz(), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const local = `${p.year}-${p.month}-${p.day}T23:59`;
  const iso = typeof demoLocalToUtc === 'function' ? demoLocalToUtc(local, tz) : null;
  return iso ? Date.parse(iso) + 59999 : new Date().setHours(23, 59, 59, 999);
}
function crmLocalToIso(v){ return typeof demoLocalToUtc === 'function' ? demoLocalToUtc(v, crmTz()) : (v ? new Date(v).toISOString() : null); }
function crmIsoToLocal(iso){ return typeof demoUtcToLocalInput === 'function' ? demoUtcToLocalInput(iso, crmTz()) : String(iso || '').slice(0, 16); }
// a quick time: tomorrow 9 AM, in 3 days 9 AM, next Monday 9 AM (Douglas's time zone)
function crmQuick(days, monday){
  const tz = crmTz(), now = new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(now).map(x => [x.type, x.value]));
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  if(monday){ const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday); d.setUTCDate(d.getUTCDate() + ((8 - wd) % 7 || 7)); }
  else d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) + 'T09:00';
}

// flags a card can carry (HubSpot/Pipedrive: every open deal needs a next step; idle deals go stale)
function crmFlags(c){
  const f = [], open = CRM_OPEN.includes(c.stage);
  if(c.next_task && Date.parse(c.next_task.due_at) < Date.now() - 60000) f.push({ k: 'late', t: 'Follow-up late' });
  if(open && !c.next_task) f.push({ k: 'nostep', t: 'No next step' });
  if(open && c.last_activity && (Date.now() - Date.parse(c.last_activity)) / 864e5 >= CRM_QUIET_DAYS) f.push({ k: 'quiet', t: 'Quiet ' + Math.floor((Date.now() - Date.parse(c.last_activity)) / 864e5) + ' days' });
  return f;
}

function crmFiltered(){
  const q = crm.q.trim().toLowerCase(), cards = (crm.data && crm.data.cards) || [];
  return cards.filter(c => (!crm.tag || (c.tags || []).includes(crm.tag))
    && (!q || [c.business, c.contact, c.phone, c.email, c.city, c.state, c.shop_name, (c.tags || []).join(' ')].some(x => String(x || '').toLowerCase().includes(q))
        || String(c.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§')));
}

function crmCardHtml(c){
  const place = [c.city, c.state].filter(Boolean).join(', ');
  const nt = c.next_task, late = nt && Date.parse(nt.due_at) < Date.now() - 60000;
  const src = c.source === 'website' ? 'Website' : c.source === 'shop' ? 'Signed up' : c.source === 'manual' ? '' : '';
  const flags = crmFlags(c).filter(x => x.k !== 'late');
  return `<article class="crm-card${late ? ' is-late' : ''}" draggable="true" data-crmid="${c.id}" tabindex="0" role="button" aria-label="${esc(c.business)}">
    <div class="crm-card-top"><b>${esc(c.business)}</b>${c.value != null ? `<span class="crm-val">${crmMoney(c.value)}/mo</span>` : ''}</div>
    ${place || c.contact ? `<div class="meta">${esc([c.contact, place].filter(Boolean).join(' · '))}</div>` : ''}
    ${(c.tags || []).length || src ? `<div class="crm-tags">${src ? `<span class="crm-chip src">${esc(src)}</span>` : ''}${(c.tags || []).map(t => `<span class="crm-chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${nt ? `<div class="crm-next${late ? ' late' : ''}">${late ? 'Late: ' : 'Next: '}${esc(nt.title)} · ${esc(crmWhen(nt.due_at, { month: 'short', day: 'numeric' }))}</div>` : ''}
    ${c.stage === 'lost' && c.lost_reason ? `<div class="meta">Lost: ${esc(c.lost_reason)}</div>` : ''}
    ${c.billing_status && ['trial', 'customer'].includes(c.stage) ? `<div class="meta">Relay: ${esc(c.billing_status === 'past_due' ? 'payment late' : c.billing_status)}</div>` : ''}
    ${flags.length ? `<div class="crm-flags">${flags.map(x => `<span class="crm-flag f-${x.k}">${esc(x.t)}</span>`).join('')}</div>` : ''}
  </article>`;
}

function crmBoardHtml(list){
  return `<div class="crm-board" role="list">${CRM_STAGES.map(s => {
    const cs = list.filter(c => c.stage === s.k), sum = cs.reduce((a, c) => a + (Number(c.value) || 0), 0);
    return `<section class="crm-col st-${s.k}" data-crmstage="${s.k}" role="listitem" aria-label="${esc(s.name)}">
      <header><div><b>${esc(s.name)}</b> <span class="crm-count">${cs.length}</span></div>
        <span class="meta">${sum ? crmMoney(sum) + '/mo' + (s.p > 0 && s.p < 1 ? ` · ${crmMoney(sum * s.p)} weighted (${Math.round(s.p * 100)}%)` : '') : '&nbsp;'}</span></header>
      <div class="crm-col-body">${cs.map(crmCardHtml).join('') || '<p class="meta crm-empty">No shops here</p>'}</div>
    </section>`; }).join('')}</div>`;
}

function crmListHtml(list){
  if(!list.length) return '<p class="meta">No shops match.</p>';
  return `<div class="crm-list"><table><thead><tr><th>Shop</th><th>Stage</th><th>Value</th><th>Next follow-up</th><th>Last activity</th></tr></thead><tbody>
    ${list.slice().sort((a, b) => crmStage(a.stage) === crmStage(b.stage) ? String(a.business).localeCompare(b.business) : CRM_STAGES.indexOf(crmStage(a.stage)) - CRM_STAGES.indexOf(crmStage(b.stage))).map(c => {
      const nt = c.next_task, late = nt && Date.parse(nt.due_at) < Date.now() - 60000;
      return `<tr data-crmid="${c.id}" tabindex="0"><td><b>${esc(c.business)}</b><div class="meta">${esc([c.city, c.state].filter(Boolean).join(', '))}</div></td>
        <td><span class="crm-chip st-${esc(c.stage)}">${esc(crmStage(c.stage).name)}</span></td><td>${c.value != null ? crmMoney(c.value) + '/mo' : '—'}</td>
        <td class="${late ? 'crm-late' : ''}">${nt ? esc(nt.title) + ' · ' + esc(crmWhen(nt.due_at, { month: 'short', day: 'numeric' })) : CRM_OPEN.includes(c.stage) ? '<span class="crm-flag f-nostep">No next step</span>' : '—'}</td>
        <td>${c.last_activity ? esc(crmAgo(c.last_activity)) : '—'}</td></tr>`; }).join('')}</tbody></table></div>`;
}

async function renderCrm(){
  const host = document.getElementById('adminCrmBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  if(!host.dataset.ready){ host.innerHTML = '<p class="meta">Loading…</p>'; host.dataset.ready = '1'; }
  const [{ data, error }, st] = await Promise.all([sb.rpc('crm_board'), sb.from('sales_settings').select('id, crm_alert_hour').eq('id', 1).maybeSingle()]);
  if(error){ host.innerHTML = `<div class="section-head"><h2>CRM</h2></div><p class="meta">Run migration 0100 to use the CRM. (${esc(error.message || 'error')})</p>`; return; }
  crm.data = data || { cards: [] };
  const cards = crm.data.cards || [], list = crmFiltered();
  const open = cards.filter(c => CRM_OPEN.includes(c.stage));
  const weighted = open.reduce((a, c) => a + (Number(c.value) || 0) * crmStage(c.stage).p, 0);
  const cust = cards.filter(c => c.stage === 'customer'), mrr = cust.reduce((a, c) => a + (Number(c.value) || 0), 0);
  const end = crmEndOfToday();
  const due = cards.filter(c => c.next_task && Date.parse(c.next_task.due_at) <= end).sort((a, b) => Date.parse(a.next_task.due_at) - Date.parse(b.next_task.due_at));
  const tags = [...new Set(cards.flatMap(c => c.tags || []))].sort();
  if(crm.tag && !tags.includes(crm.tag)) crm.tag = '';
  const hour = st && st.data ? st.data.crm_alert_hour : 8;
  // v2.36: the numbers are one slim line in the header (they were 4 big cards); "Due today" shows only when something is due
  const stat = (n, label, extra) => `<span class="crm-stat"><b>${n}</b> ${esc(label)}${extra ? ` <span class="meta">${esc(extra)}</span>` : ''}</span>`;
  host.innerHTML = `<div class="section-head crm-head"><h2>CRM</h2>
      <div class="crm-stats" role="group" aria-label="Numbers">${stat(open.length, 'open', crmMoney(weighted) + '/mo weighted')}${stat(cust.length, cust.length === 1 ? 'customer' : 'customers', crmMoney(mrr) + '/mo')}${stat(Number(crm.data.won_month) || 0, 'won this month')}${stat(Number(crm.data.lost_month) || 0, 'lost this month')}</div>
      <div class="crm-head-acts"><div class="crm-seg" role="group" aria-label="View"><button type="button" class="${crm.view === 'board' ? 'on' : ''}" data-crmview="board" aria-pressed="${crm.view === 'board'}">Board</button><button type="button" class="${crm.view === 'list' ? 'on' : ''}" data-crmview="list" aria-pressed="${crm.view === 'list'}">List</button></div>
      <button type="button" class="btn-primary crm-add" id="crmAdd">+ Add a shop</button></div></div>
    ${due.length ? `<section class="crm-due"><h3>Due today <span class="crm-count">${due.length}</span></h3>
      ${due.map(c => { const late = Date.parse(c.next_task.due_at) < Date.now() - 60000;
        return `<div class="crm-due-row${late ? ' late' : ''}"><button type="button" class="text-btn crm-due-open" data-crmopen="${c.id}">${esc(c.business)}</button>
          <span>${esc(c.next_task.title)}</span><span class="meta">${late ? 'late · ' : ''}${esc(crmWhen(c.next_task.due_at))}</span>
          <button type="button" class="ghost-btn" data-crmdone="${c.next_task.id}">Done</button></div>`; }).join('')}</section>` : ''}
    <div class="sales-tools crm-tools"><input type="search" id="crmQ" placeholder="Search shop, person, phone, city or tag" value="${esc(crm.q)}" aria-label="Search">
      ${tags.length ? `<select id="crmTag" aria-label="Tag"><option value="">All tags</option>${tags.map(t => `<option value="${esc(t)}" ${t === crm.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</div>
    <div id="crmMain">${crm.view === 'list' ? crmListHtml(list) : crmBoardHtml(list)}</div>
    <p class="meta crm-foot">Cards move by themselves when a call is answered, a demo is booked, a shop starts a trial or pays. You can always drag them yourself.
      <label class="crm-alert">Morning phone alert with today's follow-ups <select id="crmAlertHour">${[-1, 6, 7, 8, 9, 10].map(h => `<option value="${h}" ${Number(hour) === h ? 'selected' : ''}>${h < 0 ? 'Off' : h + ':00 AM'}</option>`).join('')}</select></label></p>`;

  host.querySelectorAll('[data-crmview]').forEach(b => b.onclick = () => { crm.view = b.dataset.crmview; renderCrm(); });
  host.querySelector('#crmAdd').onclick = () => crmEdit(null);
  const q = host.querySelector('#crmQ');
  q.oninput = () => { crm.q = q.value; host.querySelector('#crmMain').innerHTML = crm.view === 'list' ? crmListHtml(crmFiltered()) : crmBoardHtml(crmFiltered()); crmWire(host); };
  const tg = host.querySelector('#crmTag'); if(tg) tg.onchange = () => { crm.tag = tg.value; renderCrm(); };
  host.querySelector('#crmAlertHour').onchange = async e => {
    const { error: e2 } = await sb.from('sales_settings').update({ crm_alert_hour: Number(e.target.value) }).eq('id', 1);
    if(e2){ relayFail(e2, 'Could not save the alert time'); return; }
    recordsToast(Number(e.target.value) < 0 ? 'Morning alert off' : 'Saved. Turn on phone alerts on this device if you have not yet.');
  };
  host.querySelectorAll('[data-crmopen]').forEach(b => b.onclick = () => crmOpen(Number(b.dataset.crmopen)));
  host.querySelectorAll('[data-crmdone]').forEach(b => b.onclick = async () => {
    const { error: e2 } = await sb.rpc('crm_task_set', { p_task: Number(b.dataset.crmdone), p_done: true, p_due: null });
    if(e2){ relayFail(e2, 'Could not mark it done'); return; }
    recordsToast('Done'); renderCrm();
  });
  crmWire(host);
  crmLive();
}

// clicks, keys and drag-and-drop on the board / list
function crmWire(host){
  host.querySelectorAll('#crmMain [data-crmid]').forEach(el => {
    el.onclick = () => crmOpen(Number(el.dataset.crmid));
    el.onkeydown = e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); crmOpen(Number(el.dataset.crmid)); } };
    el.ondragstart = e => { e.dataTransfer.setData('text/plain', el.dataset.crmid); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); };
    el.ondragend = () => el.classList.remove('dragging');
  });
  host.querySelectorAll('[data-crmstage]').forEach(col => {
    col.ondragover = e => { e.preventDefault(); col.classList.add('drop'); };
    col.ondragleave = () => col.classList.remove('drop');
    col.ondrop = e => { e.preventDefault(); col.classList.remove('drop'); const id = Number(e.dataTransfer.getData('text/plain')); if(id) crmMove(id, col.dataset.crmstage); };
  });
}

// move a card; Lost asks why (HubSpot keeps Won/Lost for reports; a reason makes the "lost" numbers useful)
async function crmMove(id, stage, after){
  const c = ((crm.data && crm.data.cards) || []).find(x => x.id === id);
  if(c && c.stage === stage) return;
  if(stage === 'lost'){ crmLostDialog(id, after); return; }
  const { error } = await sb.rpc('crm_move', { p_id: id, p_stage: stage, p_reason: null });
  if(error){ relayFail(error, 'Could not move the card'); return; }
  recordsToast('Moved to ' + crmStage(stage).name);
  await renderCrm(); if(after) after();
}
function crmLostDialog(id, after){
  const c = ((crm.data && crm.data.cards) || []).find(x => x.id === id) || { business: 'this shop' };
  const f = document.createElement('form'); f.className = 'sales-form';
  f.innerHTML = `<p>Why was ${esc(c.business)} lost?</p>
    <div class="crm-reasons">${CRM_LOST.map((r, i) => `<label class="sales-check"><input type="radio" name="crmLost" value="${esc(r)}" ${i === 0 ? 'checked' : ''}> ${esc(r)}</label>`).join('')}</div>
    <label>More (optional)<input type="text" id="crmLostMore" maxlength="150" placeholder="e.g. uses Fullbay, try again in spring"></label>
    <div class="form-actions"><button type="submit" class="btn-primary">Move to Lost</button></div>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const pick = (f.querySelector('input[name="crmLost"]:checked') || {}).value || 'Other', more = f.querySelector('#crmLostMore').value.trim();
    const { error } = await sb.rpc('crm_move', { p_id: id, p_stage: 'lost', p_reason: more ? `${pick}: ${more}` : pick });
    if(error){ relayFail(error, 'Could not move the card'); return; }
    closeFormSheet(); recordsToast('Moved to Lost'); await renderCrm(); if(after) after();
  };
  openFormSheet('Lost', [f]);
}

// add or edit a shop's details
function crmEdit(id){
  const c = id ? ((crm.data && crm.data.cards) || []).find(x => x.id === id) || {} : {};
  const f = document.createElement('form'); f.className = 'sales-form';
  const v = k => esc(c[k] == null ? '' : c[k]);
  f.innerHTML = `<label>Business name<input type="text" id="ceBiz" maxlength="160" required value="${v('business')}"></label>
    <div class="sales-two"><label>Contact person<input type="text" id="ceContact" maxlength="120" value="${v('contact')}"></label>
      <label>Phone<input type="tel" id="cePhone" maxlength="20" value="${esc(c.phone ? crmPhone(c.phone) : '')}"></label></div>
    <div class="sales-two"><label>Email<input type="email" id="ceEmail" maxlength="200" value="${v('email')}"></label>
      <label>Website<input type="text" id="ceWeb" maxlength="200" value="${v('website')}"></label></div>
    <div class="sales-two"><label>City<input type="text" id="ceCity" maxlength="80" value="${v('city')}"></label><label>State<input type="text" id="ceState" maxlength="40" value="${v('state')}"></label></div>
    <div class="sales-two"><label>Monthly value ($)<input type="number" id="ceValue" min="0" max="100000" step="1" inputmode="decimal" value="${v('value')}" placeholder="What they could pay a month"></label>
      <label>Tags<input type="text" id="ceTags" maxlength="200" value="${esc((c.tags || []).join(', '))}" placeholder="hot, fleet, mobile"></label></div>
    <label>Note<textarea id="ceNote" maxlength="1000" rows="3">${v('note')}</textarea></label>
    ${c.source === 'list' ? '<p class="meta">This shop is on the AI calling list, so it needs a phone number.</p>' : ''}
    <div class="form-actions"><button type="submit" class="btn-primary">${id ? 'Save' : 'Add the shop'}</button></div>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const g = s => f.querySelector(s).value.trim();
    const p = { business: g('#ceBiz'), contact: g('#ceContact'), phone: g('#cePhone'), email: g('#ceEmail'), website: g('#ceWeb'), city: g('#ceCity'), state: g('#ceState'),
      value: g('#ceValue'), note: g('#ceNote'), tags: g('#ceTags').split(',').map(t => t.trim()).filter(Boolean) };
    if(!p.business){ relayNotice('Add the business name.'); return; }
    const { data, error } = await sb.rpc('crm_save', { p_id: id || null, p });
    if(error){ relayFail(error, 'Could not save the shop'); return; }
    closeFormSheet(); recordsToast(id ? 'Saved' : 'Shop added'); await renderCrm(); crmOpen(Number(data) || id);
  };
  openFormSheet(id ? 'Edit ' + (c.business || 'shop') : 'Add a shop', [f]);
}

function crmTimelineItem(e){
  const when = `<time class="meta">${esc(crmWhen(e.at))}</time>`, x = e.extra || {};
  let ico = '•', head = '', body = e.body ? `<p>${esc(e.body)}</p>` : '', acts = '';
  if(e.kind === 'call'){ ico = '☎'; const dur = x.duration ? ` · ${Math.floor(x.duration / 60)}m ${Math.round(x.duration % 60)}s` : '';
    head = `AI call${e.title ? ' · ' + esc(CRM_CALL[e.title] || e.title) : x.status && x.status !== 'ended' ? ' · ' + esc(x.status) : ''}${dur}`;
    acts = `<button type="button" class="text-btn" data-crmcall="${e.ref}">${x.recording ? 'Listen / transcript' : 'Open the call'}</button>`; }
  else if(e.kind === 'demo'){ ico = '▣'; head = `Demo ${e.title === 'booked' ? 'booked for' : esc(e.title === 'no_show' ? 'no-show,' : e.title) + ','} ${esc(crmWhen(x.starts_at, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}`;
    acts = `<button type="button" class="text-btn" data-crmgo="admin-demos">Demo calendar</button>`; }
  else if(e.kind === 'request'){ ico = '✉'; head = `Asked for a demo${x.source === 'sales_call' ? ' on a call' : ' on the website'}${x.best_time ? ' · best time: ' + esc(x.best_time) : ''}`; }
  else if(e.kind.startsWith('note:')){ const k = e.kind.slice(5); ico = { note: '✎', call: '☎', email: '✉', meeting: '◷' }[k] || '✎'; head = esc(CRM_KIND[k] || 'Note');
    acts = `<button type="button" class="text-btn danger" data-crmnotedel="${e.ref}" aria-label="Delete this note">Delete</button>`; }
  else if(e.kind === 'stage'){ ico = '➜'; head = `Moved to ${esc(crmStage(e.title).name)}${x.auto ? ' (automatically)' : ''}`; body = e.body ? `<p class="meta">${esc(e.body)}</p>` : ''; }
  else if(e.kind === 'task'){ ico = '✓'; head = 'Follow-up done'; }
  else if(e.kind === 'bill'){ ico = '$'; head = `Relay bill ${esc(e.body)} · ${crmMoney(x.amount)} · ${esc(e.title)}`; body = ''; }
  return `<li class="crm-tl k-${esc(e.kind.split(':')[0])}"><span class="crm-tl-ico" aria-hidden="true">${ico}</span><div><div class="crm-tl-head"><b>${head}</b>${when}</div>${body}${acts}</div></li>`;
}

// one shop: details, stage, quick log, follow-ups and the timeline (a side panel, like HubSpot's record preview)
async function crmOpen(id){
  if(!id) return;
  const { data, error } = await sb.rpc('crm_card', { p_id: id });
  if(error){ relayFail(error, 'Could not open the shop'); return; }
  crm.open = id;
  const c = data.card, tasks = data.tasks || [], tl = data.timeline || [];
  const openT = tasks.filter(t => !t.done_at);
  const el = document.createElement('div'); el.className = 'crm-panel';
  el.innerHTML = `<div class="crm-p-top">
      <label class="crm-p-stage">Stage<select id="cpStage">${CRM_STAGES.map(s => `<option value="${s.k}" ${s.k === c.stage ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <div class="crm-p-val"><span class="meta">Monthly value</span><b>${c.value != null ? crmMoney(c.value) : '—'}</b></div>
      <button type="button" class="ghost-btn" id="cpEdit">Edit details</button></div>
    ${c.stage === 'lost' && c.lost_reason ? `<p class="crm-lostnote">Lost: ${esc(c.lost_reason)}</p>` : ''}
    <div class="crm-p-acts">${c.source === 'list' && c.phone && !['do_not_call', 'calling'].includes(c.status) && !['trial', 'customer'].includes(c.stage) && !c.org_id ? `<button type="button" class="btn-primary" id="cpCallAi">Call with AI now</button>` : ''}
      <button type="button" class="ghost-btn" id="cpBook">Book a demo</button>
      <button type="button" class="ghost-btn" id="cpFocusTask">Add follow-up</button>
      <button type="button" class="ghost-btn" id="cpFocusLog">Log</button></div>
    <div class="crm-p-contact">
      ${c.contact ? `<span>${esc(c.contact)}</span>` : ''}
      ${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(crmPhone(c.phone))}</a>` : ''}
      ${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''}
      ${c.website ? `<a href="${esc(/^https?:\/\//.test(c.website) ? c.website : 'https://' + c.website)}" target="_blank" rel="noopener">${esc(c.website)}</a>` : ''}
      ${[c.city, c.state].filter(Boolean).length ? `<span>${esc([c.city, c.state].filter(Boolean).join(', '))}</span>` : ''}
      ${c.shop_name ? `<span class="crm-chip src">Relay shop: ${esc(c.shop_name)}${c.billing_status ? ' · ' + esc(c.billing_status) : ''}</span>` : ''}
      ${(c.tags || []).map(t => `<span class="crm-chip">${esc(t)}</span>`).join('')}
    </div>
    ${c.note ? `<p class="meta crm-p-note">${esc(c.note)}</p>` : ''}
    ${c.source === 'list' && c.status && c.status !== 'new' ? `<p class="meta">AI calling: ${esc(CRM_CALL[c.status] || c.status)}${c.attempts ? ` · ${c.attempts} ${c.attempts === 1 ? 'try' : 'tries'}` : ''}</p>` : ''}

    <h4>Follow-ups</h4>
    <div class="crm-tasks">${openT.length ? openT.map(t => { const late = Date.parse(t.due_at) < Date.now() - 60000;
      return `<div class="crm-task${late ? ' late' : ''}" data-taskid="${t.id}"><label class="sales-check"><input type="checkbox" data-taskdone aria-label="Done: ${esc(t.title)}"> <span>${esc(t.title)}</span></label>
        <span class="meta">${late ? 'Late · ' : ''}${esc(crmWhen(t.due_at))}</span>
        <button type="button" class="text-btn" data-tasksnooze>+1 day</button><button type="button" class="text-btn danger" data-taskdel aria-label="Delete this follow-up">Delete</button></div>`; }).join('')
      : `<p class="meta">${CRM_OPEN.includes(c.stage) ? 'No next step yet. Add one so this shop does not go quiet.' : 'None.'}</p>`}</div>
    <form class="crm-addtask" id="cpTask"><input type="text" id="cpTaskTitle" maxlength="200" placeholder="e.g. Call back about pricing" aria-label="What to do">
      <input type="datetime-local" id="cpTaskWhen" step="900" value="${esc(crmQuick(1))}" aria-label="When (${esc(crmTz())})">
      <div class="crm-quick"><button type="button" class="text-btn" data-q="1">Tomorrow 9 AM</button><button type="button" class="text-btn" data-q="3">In 3 days</button><button type="button" class="text-btn" data-q="mon">Next Monday</button></div>
      <button type="submit" class="ghost-btn">Add follow-up</button></form>

    <h4>Log</h4>
    <form class="crm-log" id="cpLog"><div class="crm-seg" role="group" aria-label="What happened">${Object.entries(CRM_KIND).map(([k, n], i) => `<button type="button" data-logkind="${k}" class="${i === 0 ? 'on' : ''}" aria-pressed="${i === 0}">${esc(n === 'Logged call' ? 'Call' : n)}</button>`).join('')}</div>
      <textarea id="cpLogBody" rows="3" maxlength="4000" placeholder="What happened? e.g. Talked to the owner, 4 techs, uses paper. Wants pricing." aria-label="Note"></textarea>
      <div class="form-actions"><button type="submit" class="btn-primary">Save</button></div></form>

    <h4>Timeline</h4>
    <ul class="crm-timeline">${tl.length ? tl.map(crmTimelineItem).join('') : '<li class="meta">Nothing yet.</li>'}</ul>
    ${!c.org_id ? `<div class="crm-p-foot"><button type="button" class="text-btn danger" id="cpDelete">Delete this card</button></div>` : ''}`;

  const again = () => crmOpen(id);
  el.querySelector('#cpStage').onchange = e => { const s = e.target.value; e.target.value = c.stage; crmMove(id, s, again); };
  el.querySelector('#cpEdit').onclick = () => crmEdit(id);
  // v2.33: the same panel from every Sales tab, with the next steps one tap away
  const callAi = el.querySelector('#cpCallAi');
  if(callAi) callAi.onclick = async () => {
    if(!(await relayConfirm({ message: `Call ${c.business} with the AI now?`, confirmText: 'Call now' }))) return;
    callAi.disabled = true;
    if(typeof salesPlace === 'function') await salesPlace({ action: 'call', lead_ids: [id] });
    again();
  };
  el.querySelector('#cpBook').onclick = () => crmBookDemo(c);
  el.querySelector('#cpFocusTask').onclick = () => { const i = el.querySelector('#cpTaskTitle'); i.scrollIntoView({ block: 'center' }); i.focus(); };
  el.querySelector('#cpFocusLog').onclick = () => { const i = el.querySelector('#cpLogBody'); i.scrollIntoView({ block: 'center' }); i.focus(); };
  el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { el.querySelector('#cpTaskWhen').value = b.dataset.q === 'mon' ? crmQuick(0, true) : crmQuick(Number(b.dataset.q)); });
  el.querySelector('#cpTask').onsubmit = async e => {
    e.preventDefault();
    const title = el.querySelector('#cpTaskTitle').value.trim(), iso = crmLocalToIso(el.querySelector('#cpTaskWhen').value);
    if(!title){ relayNotice('Say what to do.'); return; } if(!iso){ relayNotice('Pick when.'); return; }
    const { error: e2 } = await sb.rpc('crm_task_add', { p_id: id, p_title: title, p_due: iso });
    if(e2){ relayFail(e2, 'Could not add the follow-up'); return; }
    recordsToast('Follow-up added'); renderCrm(); again();
  };
  el.querySelectorAll('[data-taskid]').forEach(row => {
    const tid = Number(row.dataset.taskid), t = tasks.find(x => x.id === tid);
    row.querySelector('[data-taskdone]').onchange = async () => {
      const { error: e2 } = await sb.rpc('crm_task_set', { p_task: tid, p_done: true, p_due: null });
      if(e2){ relayFail(e2, 'Could not mark it done'); return; }
      recordsToast('Done'); renderCrm(); again();
    };
    row.querySelector('[data-tasksnooze]').onclick = async () => {
      const base = Math.max(Date.parse(t.due_at), Date.now());
      const { error: e2 } = await sb.rpc('crm_task_set', { p_task: tid, p_done: null, p_due: new Date(base + 864e5).toISOString() });
      if(e2){ relayFail(e2, 'Could not move it'); return; }
      renderCrm(); again();
    };
    row.querySelector('[data-taskdel]').onclick = async () => {
      if(!(await relayConfirm({ message: `Delete the follow-up "${t.title}"?`, confirmText: 'Delete', danger: true }))) return;
      const { error: e2 } = await sb.rpc('crm_task_delete', { p_task: tid });
      if(e2){ relayFail(e2, 'Could not delete it'); return; }
      renderCrm(); again();
    };
  });
  let kind = 'note';
  el.querySelectorAll('[data-logkind]').forEach(b => b.onclick = () => { kind = b.dataset.logkind; el.querySelectorAll('[data-logkind]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });
  el.querySelector('#cpLog').onsubmit = async e => {
    e.preventDefault();
    const body = el.querySelector('#cpLogBody').value.trim(); if(!body){ relayNotice('Write something first.'); return; }
    const { error: e2 } = await sb.rpc('crm_note', { p_id: id, p_kind: kind, p_body: body });
    if(e2){ relayFail(e2, 'Could not save it'); return; }
    recordsToast('Saved'); renderCrm(); again();
  };
  el.querySelectorAll('[data-crmnotedel]').forEach(b => b.onclick = async () => {
    if(!(await relayConfirm({ message: 'Delete this note?', confirmText: 'Delete', danger: true }))) return;
    const { error: e2 } = await sb.rpc('crm_note_delete', { p_note: Number(b.dataset.crmnotedel) });
    if(e2){ relayFail(e2, 'Could not delete it'); return; }
    again();
  });
  el.querySelectorAll('[data-crmcall]').forEach(b => b.onclick = () => crmGoCall(b.dataset.crmcall));
  el.querySelectorAll('[data-crmgo]').forEach(b => b.onclick = () => { closeFormSheet(); const t = document.querySelector(`.dash-tab[data-target="${b.dataset.crmgo}"]`); if(t) t.click(); });
  const del = el.querySelector('#cpDelete');
  if(del) del.onclick = async () => {
    if(!(await relayConfirm({ message: `Delete ${c.business}? Its notes and follow-ups are deleted too. This cannot be undone.`, confirmText: 'Delete', danger: true }))) return;
    const { error: e2 } = await sb.from('sales_leads').delete().eq('id', id);
    if(e2){ relayFail(e2, 'Could not delete it'); return; }
    closeFormSheet(); recordsToast('Deleted'); renderCrm();
  };
  openFormSheet(c.business, [el], () => { crm.open = null; });
}

// Book a demo from the shop panel: the calendar's booking form, filled in with this shop
async function crmBookDemo(c){
  if(typeof demoBookDialog !== 'function') return;
  if(typeof demoCal !== 'undefined' && !demoCal.data && typeof demoLoad === 'function'){
    const d = await demoLoad(); if(d.error){ relayFail(d.error, 'Could not open the calendar'); return; } demoCal.data = d;
  }
  const tz = (demoCal.data.settings && demoCal.data.settings.timezone) || crmTz();
  const t = new Date(Date.now() + Math.max(1, Number(demoCal.data.settings.demo_notice_hours) || 0) * 3600000); t.setUTCMinutes(Math.ceil(t.getUTCMinutes() / 15) * 15, 0, 0);
  demoBookDialog(demoUtcToLocalInput(t.toISOString(), tz), { business: c.business, name: c.contact, email: c.email, phone: c.phone ? crmPhone(c.phone) : '' });
}

// a call on the timeline: open it on Sales calls (recording, transcript)
function crmGoCall(callId){
  closeFormSheet();
  const t = document.querySelector('.dash-tab[data-target="admin-sales"]'); if(!t) return;
  if(typeof salesState !== 'undefined') salesState.view = 'calls';
  t.click();
  const find = n => { const el = document.getElementById('salesCall' + callId); if(el){ el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); } else if(n > 0) setTimeout(() => find(n - 1), 300); };
  setTimeout(() => find(10), 300);
}

// live: another device (or the AI caller) changes something -> the board refreshes while it is on screen
function crmLive(){
  if(crm.live || typeof sb === 'undefined' || !sb.channel) return;
  const again = () => { clearTimeout(crm.timer); crm.timer = setTimeout(() => { const p = document.getElementById('admin-crm'); if(p && !p.classList.contains('hidden')) renderCrm(); }, 1200); };
  try {
    crm.live = sb.channel('relay-crm')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales_leads' }, again)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_tasks' }, again)
      .subscribe();
  } catch(_){ crm.live = null; }
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="admin-crm"]')) setTimeout(renderCrm, 0);
});
// the morning phone alert opens /?open=crm
(function crmFromLink(){
  let q; try { q = new URLSearchParams(location.search); } catch(_){ return; }
  if(q.get('open') !== 'crm') return;
  let n = 40;
  const tryOpen = () => { const t = document.querySelector('.dash-tab[data-target="admin-crm"]');
    if(t && typeof session !== 'undefined' && session && session.role === 'admin'){ history.replaceState(null, '', location.pathname); t.click(); }
    else if(--n > 0) setTimeout(tryOpen, 500); };
  setTimeout(tryOpen, 500);
})();
