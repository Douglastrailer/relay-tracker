// ============================================================
// RelayFleet — the header tools: New · Scan · Share · Messages · (Notifications) · Account avatar. Recently opened is inside the search box.
// New, Scan, Share and Messages are for shop staff; the avatar (initials + account menu) is for everyone.
// ============================================================
const HDR_ICONS = {
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 6v12M8 6v12M11 6v12M15 6v12M20 6v12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/></svg>'
};
const RECENT_MAX = 10;
let hdrOpen = null;

function hdrKey(k){ return 'relay.' + k + '.' + (session && session.id); }
function initials(name){ const p = String(name || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }

// ---- Recent: what this person opened last ----
function rememberRecent(kind, id){
  if(!id) return;
  let list = []; try { list = JSON.parse(localStorage.getItem(hdrKey('recent')) || '[]'); } catch(_){}
  list = [{ kind, id: Number(id), at: Date.now() }].concat(list.filter(x => !(x.kind === kind && x.id === Number(id)))).slice(0, RECENT_MAX);
  try { localStorage.setItem(hdrKey('recent'), JSON.stringify(list)); } catch(_){}
}
function wrapForRecent(fnName, kind){
  const f = window[fnName]; if(typeof f !== 'function' || f.__recent) return;
  const w = function(id){ rememberRecent(kind, id); return f.apply(this, arguments); };
  w.__recent = true; window[fnName] = w;
}
async function renderRecent(panel){
  let list = []; try { list = JSON.parse(localStorage.getItem(hdrKey('recent')) || '[]'); } catch(_){}
  if(!list.length){ panel.innerHTML = '<div class="hdr-empty">Work orders, customers and units you open will show here.</div>'; return; }
  const ids = k => list.filter(x => x.kind === k).map(x => x.id);
  const [jobs, custs, units] = await Promise.all([
    ids('job').length ? sb.from('jobs').select('id, ro_number, customer, vehicle').in('id', ids('job')) : Promise.resolve({ data: [] }),
    ids('customer').length ? sb.from('customers').select('id, company_name').in('id', ids('customer')) : Promise.resolve({ data: [] }),
    ids('unit').length ? sb.from('units').select('id, unit_number, make, model').in('id', ids('unit')) : Promise.resolve({ data: [] })]);
  const find = (arr, id) => (arr.data || []).find(r => r.id === id);
  const rows = list.map(x => {
    const r = find(x.kind === 'job' ? jobs : x.kind === 'customer' ? custs : units, x.id); if(!r) return '';   // gone, or in another location
    const [kindLabel, title, sub] = x.kind === 'job' ? ['Work order', r.ro_number || '#' + r.id, [r.customer, r.vehicle].filter(Boolean).join(' · ')]
      : x.kind === 'customer' ? ['Customer', r.company_name, ''] : ['Unit', r.unit_number, [r.make, r.model].filter(Boolean).join(' ')];
    return `<button type="button" class="hdr-row gs-item" data-rk="${x.kind}" data-rid="${x.id}"><span class="hdr-kind">${kindLabel}</span><b>${esc(title || '')}</b>${sub ? `<span class="meta">${esc(sub)}</span>` : ''}</button>`;
  }).join('');
  panel.innerHTML = `<div class="hdr-head">Recently opened</div>${rows || '<div class="hdr-empty">Nothing recent in this location.</div>'}`;
  panel.querySelectorAll('[data-rk]').forEach(b => b.onclick = () => {
    closeHdr(); if(typeof closeGlobalSearch === 'function') closeGlobalSearch(); const id = Number(b.dataset.rid);
    if(b.dataset.rk === 'job') openRepairOrder(id); else if(b.dataset.rk === 'customer') openCustomerProfile(id); else openUnitHistory(id);
  });
}

// ---- New: start something from anywhere (one button, v2.77) ----
const HDR_NEW = [   // [label, permission, what]
  ['Work order', 'jobs', 'wo'], ['Estimate or invoice', 'billing', 'doc'], ['Counter sale (parts, no repair)', 'billing', 'sale'],
  ['Appointment', 'jobs', 'appt'], ['Customer', '', 'addCustomerBtn'], ['Unit (truck or trailer)', '', 'addUnitBtn'],
  ['Part or service', 'inventory', 'part'], ['Receive parts (scan a vendor invoice)', 'inventory', 'receive']];
function renderNew(panel){
  panel.innerHTML = '<div class="hdr-head">Create new</div>' + HDR_NEW.filter(([, perm, what]) => (!perm || typeof can !== 'function' || can(perm)) && (what !== 'sale' || typeof saleCan !== 'function' || saleCan()))
    .map(([label, , what]) => `<button type="button" class="hdr-row hdr-new" data-nb="${what}">${HDR_ICONS.plus}<b>${label}</b></button>`).join('');
  panel.querySelectorAll('[data-nb]').forEach(b => b.onclick = () => { closeHdr(); hdrQuick(b.dataset.nb); });
}
async function hdrWait(id){ for(let i = 0; i < 60; i++){ const e = document.getElementById(id); if(e) return e; await new Promise(r => setTimeout(r, 50)); } return null; }   // a page that still loads
async function hdrQuick(what){
  if(what === 'sale'){ if(typeof openCounterSale === 'function') openCounterSale(); return; }
  if(what === 'scan'){ if(typeof openScanPart === 'function') openScanPart(); return; }
  if(what === 'receive'){ if(typeof startInvoiceScan === 'function') startInvoiceScan(); return; }
  const go = p => { if(typeof goToPanel === 'function') goToPanel(p); };
  if(what === 'appt'){   // on the schedule, once the technicians are there to choose from
    go('shop-schedule'); const b = await hdrWait('schNew'); for(let i = 0; i < 40 && typeof SCH !== 'undefined' && !SCH.mechs.length; i++) await new Promise(r => setTimeout(r, 50));
    if(b) b.click(); return;
  }
  if(what === 'wo'){
    go('shop-jobs');
    setTimeout(() => { const nb = document.getElementById('woNewBtn'), box = document.getElementById('woCreateBox');
      if(nb && !(box && !box.classList.contains('hidden') && box.offsetParent)) nb.click(); else { const t = document.getElementById('createJobBtn'); if(!nb && t) t.scrollIntoView({ block: 'center' }); } }, 80);
    return;
  }
  if(what === 'part'){
    if(typeof invState !== 'undefined') invState.tab = 'parts';
    go('shop-inventory'); if(typeof refreshInventoryV2 === 'function') await refreshInventoryV2();
    const b = await hdrWait('invAdd'); if(b) b.click(); return;
  }
  go(what === 'doc' ? 'shop-invoices' : what === 'addUnitBtn' ? 'shop-units' : 'shop-customers');
  setTimeout(() => { const b = document.getElementById(what === 'doc' ? 'docNewBtn' : what); if(!b) return;
    if(what === 'doc' && !b.onclick && typeof initDocsTable === 'function') initDocsTable();   // the page sets its buttons up when it first loads: not yet on a first visit
    b.click(); }, 80);
}

// ---- Messages: work order messages from other people ----
async function loadMessages(){
  const { data } = await sb.from('job_comments').select('id, job_id, body, created_at, author_id, profiles:author_id(name), jobs(ro_number, customer, vehicle)').neq('author_id', session.id).order('created_at', { ascending: false }).limit(25);
  return data || [];
}
async function refreshMsgBadge(){
  const b = document.getElementById('hdrMsgCount'); if(!b || !session) return;
  let seen = 0; try { seen = Number(localStorage.getItem(hdrKey('msgseen')) || 0); } catch(_){}
  const [list, customers] = await Promise.all([loadMessages(), typeof ibRefreshCount === 'function' ? ibRefreshCount() : 0]);   // v2 feature 11: customers' unread replies count too
  const n = list.filter(m => new Date(m.created_at).getTime() > seen).length + Number(customers || 0);
  b.textContent = n > 9 ? '9+' : String(n); b.classList.toggle('hidden', n === 0);
  const btn = document.getElementById('hdrBtn-msg'); if(btn) btn.setAttribute('aria-label', n ? relayFmt('Messages, {n} new', { n }) : relayFmt('Messages'));
}
async function renderMessages(panel){
  panel.innerHTML = skelRows(3);
  const list = await loadMessages();
  let seen = 0; try { seen = Number(localStorage.getItem(hdrKey('msgseen')) || 0); } catch(_){}
  try { localStorage.setItem(hdrKey('msgseen'), String(Date.now())); } catch(_){}
  refreshMsgBadge();
  // v2 feature 11: customers' email replies are in Messages; the list below is work order messages
  const cust = typeof IB !== 'undefined' && typeof ibCan === 'function' && ibCan()
    ? `<button type="button" class="hdr-row hdr-msg hdr-inbox${IB.unread ? ' is-new' : ''}" id="hdrOpenInbox"><span class="hdr-kind">Customers</span><b>${IB.unread ? relayFmt(IB.unread === 1 ? '{n} unread customer message' : '{n} unread customer messages', { n: IB.unread }) : 'Customer messages'}</b><span class="hdr-msg-body">${relayFmt('Open Email')}</span></button>` : '';
  const wire = () => { const o = document.getElementById('hdrOpenInbox'); if(o) o.onclick = () => { closeHdr(); if(typeof ibGoTo === 'function') ibGoTo(); }; };
  if(!list.length){ panel.innerHTML = '<div class="hdr-head">Messages</div>' + cust + '<div class="hdr-empty">No work order messages yet.</div>'; wire(); return; }
  const ago = ts => { const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000); return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; };
  panel.innerHTML = '<div class="hdr-head">Messages</div>' + cust + list.map(m => `<button type="button" class="hdr-row hdr-msg${new Date(m.created_at).getTime() > seen ? ' is-new' : ''}" data-mj="${m.job_id}">
      <span class="hdr-kind">${esc((m.jobs && m.jobs.ro_number) || 'Work order')} · ${esc(ago(m.created_at))}</span>
      <b>${esc((m.profiles && m.profiles.name) || 'Someone')}</b><span class="hdr-msg-body">${esc(m.body.length > 110 ? m.body.slice(0, 108) + '…' : m.body)}</span></button>`).join('');
  panel.querySelectorAll('[data-mj]').forEach(b => b.onclick = () => { closeHdr(); openRepairOrder(Number(b.dataset.mj)); });
  wire();
}

// ---- panels ----
function closeHdr(){ document.querySelectorAll('.hdr-panel').forEach(p => p.classList.add('hidden')); document.querySelectorAll('.hdr-btn').forEach(b => b.setAttribute('aria-expanded', 'false')); hdrOpen = null; }
function toggleHdr(which, render){
  const panel = document.getElementById('hdrPanel-' + which), btn = document.getElementById('hdrBtn-' + which);
  if(hdrOpen === which){ closeHdr(); return; }
  closeHdr(); hdrOpen = which;
  panel.classList.remove('hidden'); btn.setAttribute('aria-expanded', 'true');
  render(panel);
}
document.addEventListener('click', e => { if(hdrOpen && !e.target.closest('.hdr-tool')) closeHdr(); });
document.addEventListener('keydown', e => { if(e.key === 'Escape' && hdrOpen){ const b = document.getElementById('hdrBtn-' + hdrOpen); closeHdr(); if(b) b.focus(); } });

function hdrTool(id, icon, label, extra, cls){
  return `<div class="hdr-tool${cls ? ' ' + cls : ''}"><button type="button" class="hdr-btn" id="hdrBtn-${id}" aria-haspopup="true" aria-expanded="false" aria-label="${label}" title="${label}">${icon}${extra || ''}</button><div class="hdr-panel hidden" id="hdrPanel-${id}" role="dialog" aria-label="${label}"></div></div>`;
}

// ---- the account avatar (all roles): initials, and the account menu with who/where at the top ----
function initAvatar(){
  const btn = document.getElementById('moreMenuBtn'), who = document.getElementById('whoBox'), menu = document.getElementById('moreMenu');
  if(!btn || !who || !menu || !session) return;
  who.classList.add('who-compact');
  btn.classList.add('hdr-avatar'); btn.textContent = initials(session.name);
  let head = document.getElementById('acctHead');
  if(!head){ head = document.createElement('div'); head.id = 'acctHead'; head.className = 'acct-head'; menu.prepend(head); }
  // v2.77: light / dark is in this menu, no longer a switch in the top bar (Appearance has the rest of the look)
  let dark = document.getElementById('acctDark');
  if(!dark && window.relayLook){ dark = document.createElement('button'); dark.type = 'button'; dark.id = 'acctDark'; menu.insertBefore(dark, document.getElementById('lookMenuItem'));
    const name = () => { dark.textContent = document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'; };
    dark.onclick = e => { e.stopPropagation(); relayLook.setMode(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); name(); }; name(); btn.addEventListener('click', name); }
  const roleLabel = session.role === 'shop' ? ({ owner: 'Shop owner', office: 'Office', service_writer: 'Service writer' }[session.staffRole] || 'Shop staff') : session.role === 'mechanic' ? 'Mechanic' : session.role === 'fleet' ? 'Fleet manager' : session.role === 'admin' ? 'Relay admin' : '';
  const org = (document.getElementById('whoOrg') || {}).textContent || session.company || '';
  const loc = typeof chosenLocation === 'function' && chosenLocation() && (window.relayAllLocations || []).length > 1 ? (chosenLocation().display_name || chosenLocation().name) : '';
  const fmt = typeof relayFmt === 'function' ? relayFmt : (p, v) => p.replace(/\{(\w+)\}/g, (_, k) => v[k] == null ? '' : v[k]);   // the language file loads after this one
  btn.setAttribute('aria-label', loc ? fmt('Account and location: {name}, {loc}', { name: session.name || '', loc }) : fmt('Account: {name}', { name: session.name || '' }));
  head.innerHTML = `<span class="acct-avatar" aria-hidden="true">${esc(initials(session.name))}</span><div><b>${esc(session.name || '')}</b><span>${esc([roleLabel, org].filter(Boolean).join(' · '))}</span>${loc ? `<span>${esc(loc)}</span>` : ''}</div>`;
}

function initHeaderTools(){
  if(!session) return;
  initAvatar(); renderAvatarLocations();
  if(session.role !== 'shop' || document.getElementById('hdrTools')) return;
  const notif = document.getElementById('notifWrap'); if(!notif) return;
  const box = document.createElement('div'); box.id = 'hdrTools'; box.className = 'hdr-tools';
  const T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s), word = s => `<span class="hdr-word">${esc(T(s))}</span>`;
  const scan = typeof openScanPart === 'function' && (typeof can !== 'function' || can('inventory'));
  box.innerHTML = hdrTool('new', HDR_ICONS.plus, 'Create new', word('New'), 'is-main')
    + (scan ? `<div class="hdr-tool is-word is-scan"><button type="button" class="hdr-btn" id="hdrBtn-scan" aria-label="Scan a part" title="Scan a part">${HDR_ICONS.scan}${word('Scan')}</button></div>` : '')
    + (typeof renderShare === 'function' ? hdrTool('share', SH_ICO.qr, 'Share your request page', word('Share'), 'is-word is-share') : '')
    + hdrTool('msg', HDR_ICONS.chat, 'Messages', '<span class="notif-count hidden" id="hdrMsgCount"></span>');
  notif.parentElement.insertBefore(box, notif);
  document.getElementById('hdrBtn-new').onclick = e => { e.stopPropagation(); toggleHdr('new', renderNew); };
  { const b = document.getElementById('hdrBtn-scan'); if(b) b.onclick = e => { e.stopPropagation(); closeHdr(); hdrQuick('scan'); }; }
  { const b = document.getElementById('hdrBtn-share'); if(b) b.onclick = e => { e.stopPropagation(); toggleHdr('share', renderShare); }; }
  const mb = document.getElementById('hdrBtn-msg'); mb.onclick = e => { e.stopPropagation(); toggleHdr('msg', renderMessages); };
  wrapForRecent('openRepairOrder', 'job'); wrapForRecent('openCustomerProfile', 'customer'); wrapForRecent('openUnitHistory', 'unit');
  refreshMsgBadge();
  if(typeof everyWhileVisible === 'function') everyWhileVisible(refreshMsgBadge, 60000);
}

// ---- the location switch, inside the account menu ----
// The owner picks the location here; office staff see their own. A small label next to the
// avatar always says which location is open, and opens the same menu.
function renderAvatarLocations(){
  const menu = document.getElementById('moreMenu'), btn = document.getElementById('moreMenuBtn');
  if(!menu || !session) return;
  let sec = document.getElementById('acctLoc'), pill = document.getElementById('locPill');
  const locs = (typeof relayLocations !== 'undefined' ? relayLocations : []) || [];
  const cur = typeof chosenLocation === 'function' ? chosenLocation() : null;
  if(session.role !== 'shop' || locs.length < 2 || !cur){ if(sec) sec.remove(); if(pill) pill.remove(); return; }
  const name = l => l.display_name || l.name;
  if(!sec){ sec = document.createElement('div'); sec.id = 'acctLoc'; sec.className = 'acct-loc'; const head = document.getElementById('acctHead'); if(head) head.after(sec); else menu.prepend(sec); }
  const owner = session.staffRole === 'owner';
  sec.innerHTML = `<div class="acct-loc-h">Location</div>` + (owner
    ? locs.map(l => `<button type="button" role="menuitemradio" aria-checked="${l.id === cur.id}" class="acct-loc-opt${l.id === cur.id ? ' is-on' : ''}" data-acctloc="${l.id}"><span class="acct-tick" aria-hidden="true">${l.id === cur.id ? '✓' : ''}</span>${esc(name(l))}</button>`).join('')
    : `<div class="acct-loc-fixed">${esc(name(cur))}<span class="meta">Your location</span></div>`);
  sec.querySelectorAll('[data-acctloc]').forEach(b => b.onclick = () => { const id = Number(b.dataset.acctloc); if(id !== cur.id && typeof switchLocation === 'function') switchLocation(id); else menu.classList.add('hidden'); });
  if(pill) pill.remove();   // the switch lives only inside the avatar menu
  initAvatar();   // refresh the location line at the top of the menu
}
