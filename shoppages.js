// ============================================================
// Relay v2.63 — customers, units, purchase orders and vendors like BigShop (Douglas 22 Dec 2026: "Yes, build it"; plan
// docs/CUSTOMERS-PARTS-BIGSHOP-PLAN-2026-12-22.md, pictures design-docs/phase-customers-parts/). Database: migration 0118.
//  - Customers and Units are tables with quick views (Active · Owes money · … / Trucks · Trailers · Due for service · …);
//  - a customer and a unit open as a page next to the menu (not a pop-up): tiles on top, everything else in tabs. ops.js and
//    unit.js still draw every section with its own buttons; this file only puts them in their tab;
//  - new on the customer page: Take payment (then the receipt), Statement (print, email, text); Export on the list;
//  - Purchase orders: status chips, tabs, search, Receive on the row; Receive everything and Email vendor in the window;
//  - Vendors: a page per vendor with its bills (paid / unpaid), purchase orders, parts and cores.
// ============================================================
const PG = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const pgM = n => (Number(n) < 0 ? '−' : '') + '$' + Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pgD = d => (d && typeof fmtDate === 'function' ? fmtDate(d) : '—');
const pgToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const pgDays = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
let pg = { custView: 'active', custSum: {}, unitView: 'all', due: {}, last: {}, openUnits: {}, tab: {}, ordView: 'all', ordQ: '', poView: 'all', poQ: '', vend: null, cores: null };

const PG_COL = ['#0E9AAA', '#7C3AED', '#16A34A', '#EA7A12', '#2563EB', '#DB2777', '#0D5C6E'];
function pgAv(name, big){ const s = String(name || '?').trim() || '?'; let h = 0; for(const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0; return `<span class="pg-av${big ? ' is-big' : ''}" style="background:${PG_COL[h % PG_COL.length]}" aria-hidden="true">${esc([...s][0].toUpperCase())}</span>`; }
const pgTag = (cls, text) => `<span class="pg-tag ${cls}">${esc(text)}</span>`;
// heads: 'Name' or '>Name' (right aligned); rows: { attrs, cells: [html] }
function pgTable(heads, rows, empty){
  if(!rows.length) return `<div class="empty-note">${empty || esc(PG('Nothing here yet.'))}</div>`;
  const H = heads.map(h => [/^>/.test(h), h.replace(/^>/, '')]);
  return `<div class="pg-card"><table class="pg-t"><thead><tr>${H.map(([r, t]) => `<th${r ? ' class="r"' : ''}>${esc(t ? PG(t) : '')}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr${r.attrs ? ' ' + r.attrs : ''}>${r.cells.map((c, i) => `<td class="${H[i][0] ? 'r' : ''}${c === '—' || c === '' ? ' is-none' : ''}" data-l="${esc(H[i][1] ? PG(H[i][1]) : '')}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const pgSeg = (items, on, attr) => items.map(([k, label, n]) => `<button type="button" class="${k === on ? 'is-on' : ''}" ${attr}="${k}" aria-pressed="${k === on}">${esc(PG(label))}${n != null ? ` <i>${n}</i>` : ''}</button>`).join('');
// a table row works like a button: click, Enter or Space
function pgRows(box, sel, fn){ box.querySelectorAll(sel).forEach(r => { r.tabIndex = 0; r.onclick = e => { if(!e.target.closest('a, button, input, label')) fn(r); }; r.onkeydown = e => { if(e.target === r && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); fn(r); } }; }); }

// ---------------- the customers list ----------------
async function pgCustLoad(){
  const { data, error } = await sb.from('customer_summary').select('customer_id, open_work_orders, balance, last_visit').eq('org_id', session.orgId).limit(2000);
  if(error) return;
  pg.custSum = {}; (data || []).forEach(r => { pg.custSum[r.customer_id] = r; });
  pgCustomers();
}
// "City, ST" out of a billing address (nothing is guessed: no match, no place)
function pgPlace(a){ const m = String(a || '').replace(/\n/g, ', ').match(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .'-]{1,40}),?\s+([A-Z]{2})\b(?:\s+\d{5})?/); return m ? m[1].trim() + ', ' + m[2] : ''; }
function pgCustRows(){
  const q = (document.getElementById('customersSearch').value || '').trim().toLowerCase(), v = pg.custView;
  return recordsCustomers.filter(c => (v === 'all' || (v === 'inactive' ? !c.active : v === 'owes' ? Number((pg.custSum[c.id] || {}).balance) > 0.005 : c.active))
    && (!q || [c.company_name, c.contact_name, c.phone, c.email, c.billing_email, c.dot_number].some(x => x && String(x).toLowerCase().includes(q))));
}
function pgCustomers(){
  const box = document.getElementById('customersList'); if(!box) return;
  const money = canBill(), owe = recordsCustomers.filter(c => Number((pg.custSum[c.id] || {}).balance) > 0.005).length;
  const seg = document.getElementById('custSeg');
  if(seg){ seg.innerHTML = pgSeg([['active', 'Active']].concat(money ? [['owes', 'Owes money', owe]] : [], [['inactive', 'Inactive'], ['all', 'All']]), pg.custView, 'data-cview');
    seg.querySelectorAll('[data-cview]').forEach(b => b.onclick = () => { pg.custView = b.dataset.cview; pgCustomers(); }); }
  const rows = pgCustRows();
  document.getElementById('customersCount').textContent = PG(rows.length === 1 ? '{n} customer' : '{n} customers', { n: rows.length });
  const none = recordsCustomers.length ? esc(PG('No customers match your search.')) : `<b>${esc(PG('No customers yet.'))}</b> <span class="empty-acts"><button type="button" class="ghost-btn" data-click="addCustomerBtn">${esc(PG('Add customer'))}</button><button type="button" class="ghost-btn" data-import>${esc(PG('Import'))}</button></span>`;
  box.innerHTML = pgTable(['Customer', 'Contact', 'Location', 'DOT #', '>Units', '>Open work'].concat(money ? ['>Balance'] : [], ['Last visit']), rows.map(c => {
    const s = pg.custSum[c.id] || {}, n = recordsUnits.filter(u => u.customer_id === c.id && u.active).length, open = Number(s.open_work_orders || 0);
    return { attrs: `data-customer="${c.id}"${c.active ? '' : ' class="is-inactive"'}`, cells: [
      `<span class="pg-nm">${pgAv(c.company_name)}<span><b>${esc(c.company_name)}</b>${c.active ? '' : ` ${pgTag('', PG('Inactive'))}`}${c.fleet_profile_id ? ` ${pgTag('te', PG('Fleet portal'))}` : ''}${c.tax_exempt ? ` ${pgTag('', PG('Tax exempt'))}` : ''}</span></span>`,
      `${esc([c.contact_name, c.phone].filter(Boolean).join(' · ') || '—')}${c.email ? `<small>${esc(c.email)}</small>` : ''}`,
      esc(pgPlace(c.billing_address) || '—'), c.dot_number ? `<span class="pg-mono">${esc(c.dot_number)}</span>` : '—', String(n), open ? pgTag('te', PG('{n} open', { n: open })) : '—']
      .concat(money ? [Number(s.balance) > 0.005 ? `<b class="pg-neg">${pgM(s.balance)}</b>` : pgM(0)] : [], [s.last_visit ? esc(pgD(s.last_visit)) : '—']) };
  }), none);
  pgRows(box, 'tr[data-customer]', r => openCustomerProfile(Number(r.dataset.customer)));
}
// a CSV cell: quoted; text that a spreadsheet would run as a formula stays text
const pgCell = v => { let s = String(v == null ? '' : v); if(/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function pgCsv(name, rows){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(pgCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function pgCustExport(){
  const money = canBill(), rows = pgCustRows();
  if(!rows.length){ relayNotice(PG('There is nothing to export in this view.'), { kind: 'info' }); return; }
  pgCsv('relay-customers-' + pgToday() + '.csv', [['Customer', 'Contact', 'Phone', 'Email', 'Billing email', 'Billing address', 'DOT #', 'Payment terms', 'Tax exempt', 'Units', 'Open work orders'].concat(money ? ['Balance'] : [], ['Last visit', 'Active'])]
    .concat(rows.map(c => { const s = pg.custSum[c.id] || {}; return [c.company_name, c.contact_name, c.phone, c.email, c.billing_email, c.billing_address, c.dot_number, c.payment_terms, c.tax_exempt ? 'yes' : 'no',
      recordsUnits.filter(u => u.customer_id === c.id && u.active).length, Number(s.open_work_orders || 0)].concat(money ? [Number(s.balance || 0).toFixed(2)] : [], [s.last_visit ? String(s.last_visit).slice(0, 10) : '', c.active ? 'yes' : 'no']); })));
  recordsToast(PG(rows.length === 1 ? '{n} customer exported' : '{n} customers exported', { n: rows.length }));
}

// ---------------- the units list ----------------
async function pgUnitLoad(){
  const [d, j] = await Promise.all([sb.rpc('due_list'), sb.from('jobs').select('unit_id, status, created_at').eq('org_id', session.orgId).order('created_at', { ascending: false }).limit(3000)]);
  pg.due = {}; (!d.error && Array.isArray(d.data) ? d.data : []).forEach(r => { if(r.unit_id == null) return; const cur = pg.due[r.unit_id]; const bad = ['due', 'expired'].includes(r.status); if(!cur || (bad && !cur.bad)) pg.due[r.unit_id] = { bad, name: r.name || '' }; });
  pg.last = {}; pg.openUnits = {};
  (j.data || []).forEach(x => { if(!x.unit_id) return; if(!pg.last[x.unit_id]) pg.last[x.unit_id] = x.created_at; if(typeof isClosedStatus === 'function' ? !isClosedStatus(x.status) : false) pg.openUnits[x.unit_id] = true; });
  pgUnits();
}
function pgUnits(){
  const box = document.getElementById('unitsList'); if(!box) return;
  const q = (document.getElementById('unitsSearch').value || '').trim().toLowerCase(), v = pg.unitView;
  const nDue = recordsUnits.filter(u => u.active && pg.due[u.id]).length;
  const seg = document.getElementById('unitSeg');
  if(seg){ seg.innerHTML = pgSeg([['all', 'All'], ['truck', 'Trucks'], ['trailer', 'Trailers'], ['due', 'Due for service', nDue], ['inactive', 'Inactive']], v, 'data-uview');
    seg.querySelectorAll('[data-uview]').forEach(b => b.onclick = () => { pg.unitView = b.dataset.uview; pgUnits(); }); }
  const dueBox = document.getElementById('dueBox'); if(dueBox) dueBox.classList.toggle('hidden', v !== 'due');   // its "Make the work order" buttons, in the Due for service view
  const rows = recordsUnits.filter(u => (v === 'inactive' ? !u.active : u.active && (v === 'all' || (v === 'due' ? !!pg.due[u.id] : u.unit_type === v)))
    && (!q || [u.unit_number, u.vin, u.plate, u.make, u.model, u.trailer_type, customerName(u.customer_id)].some(x => x && String(x).toLowerCase().includes(q)) || (typeof unitSearchExtraIds !== 'undefined' && unitSearchExtraIds.includes(u.id))));
  document.getElementById('unitsCount').textContent = PG(rows.length === 1 ? '{n} unit' : '{n} units', { n: rows.length });
  const none = recordsUnits.length ? esc(PG('No units match your search.')) : `<b>${esc(PG('No units yet.'))}</b> <span class="empty-acts"><button type="button" class="ghost-btn" data-click="addUnitBtn">${esc(PG('Add unit'))}</button><button type="button" class="ghost-btn" data-import>${esc(PG('Import'))}</button></span>`;
  box.innerHTML = pgTable(['Unit #', 'Vehicle', 'Customer', 'VIN', '>Mileage', 'Last visit', 'Service'], rows.map(u => {
    const d = pg.due[u.id], st = [];
    if(pg.openUnits[u.id]) st.push(pgTag('te', PG('Open work order')));
    if(d) st.push(pgTag(d.bad ? 'rd' : 'am', PG(d.bad ? 'Due now' : 'Due soon')));
    return { attrs: `data-unit="${u.id}"${u.active ? '' : ' class="is-inactive"'}`, cells: [`<b class="pg-lk">${esc(u.unit_number)}</b>${u.active ? '' : ` ${pgTag('', PG('Inactive'))}`}`,
      `<b>${esc([u.year, u.make, u.model].filter(Boolean).join(' ') || PG(UNIT_TYPE_LABELS[u.unit_type] || 'Unit'))}</b><small>${esc([PG(UNIT_TYPE_LABELS[u.unit_type] || 'Unit'), u.trailer_type].filter(Boolean).join(' · '))}</small>`,
      esc(customerName(u.customer_id) || PG('No customer')), u.vin ? `<span class="pg-mono">${esc(u.vin)}</span>` : `<span class="meta">${esc(PG('No VIN'))}</span>`,
      u.odometer != null ? Number(u.odometer).toLocaleString() : '—', pg.last[u.id] ? esc(pgD(pg.last[u.id])) : '—', st.join(' ') || '—'] };
  }), none);
  pgRows(box, 'tr[data-unit]', r => openUnitHistory(Number(r.dataset.unit)));
}

// ---------------- a customer / a unit as a page (not a pop-up) ----------------
// The window fills the space beside the menu and under the top bar. The page opened last lies on top; ← goes back to the one under it.
// The menu (900) and the top bar (1000) stay above every page.
let pgZ = 800;
function pgGeometry(){
  const tb = document.querySelector('.topbar'), nav = document.querySelector('#shopView .dash-tabs'), sv = document.getElementById('shopView'); if(!sv) return;
  const top = tb ? Math.max(0, tb.getBoundingClientRect().bottom) : 0, nr = nav ? nav.getBoundingClientRect() : null, s = sv.getBoundingClientRect();
  const left = nr && nr.right > 40 && nr.left >= 0 && nr.right <= s.left + 2 ? Math.round(nr.right) : 0;   // a phone's menu slides over the page: no room kept for it
  document.documentElement.style.setProperty('--pg-top', Math.round(top) + 'px'); document.documentElement.style.setProperty('--pg-left', left + 'px');
}
const PG_PAGES = ['roModal', 'custModal', 'unitModal', 'estModal'];
const pgOpenPages = () => PG_PAGES.map(id => document.getElementById(id)).filter(o => o && o.classList.contains('pg-page') && !o.classList.contains('hidden'));
function pgPlacePage(id){
  const o = document.getElementById(id); if(!o) return;
  pgGeometry(); o.classList.add('pg-page');
  const others = pgOpenPages().filter(x => x !== o); if(!others.length) pgZ = 800;
  if(!others.length || others.some(x => Number(x.style.zIndex) >= Number(o.style.zIndex || 0))) o.style.zIndex = String(Math.min(890, ++pgZ));   // drawn again in place: it keeps its place
}
// the window or the menu changed size (also folding the menu, which slides): measure now and when the slide is over
let pgGeoT = null;
function pgGeoSoon(){ if(!pgOpenPages().length && !document.querySelector('.wp-view') && !document.body.classList.contains('sheet-open')) return; pgGeometry(); clearTimeout(pgGeoT); pgGeoT = setTimeout(pgGeometry, 380); }
window.addEventListener('resize', pgGeoSoon);
document.addEventListener('DOMContentLoaded', () => { const v = document.getElementById('shopView'); if(v && typeof ResizeObserver !== 'undefined') new ResizeObserver(pgGeoSoon).observe(v); });
const pgShopSide = () => typeof session !== 'undefined' && session && session.role === 'shop' && !!document.getElementById('shopView');
// the menu leaves the page
document.addEventListener('click', e => {
  if(!e.target.closest) return;
  const l = e.target.closest('#shopView .dash-tab, .nav-sub, .nav-fly-item, [data-navgroup]');
  if(l && (l.dataset.wpGo || typeof wpTyping !== 'function' || !wpTyping().length)){   // an open form is asked about first (wopage.js)
    document.querySelectorAll('.wp-view [data-x], .wp-view [data-sdx]').forEach(x => x.click());
    if(pgOpenPages().length){ window.__pgLeaving = true; if(!document.getElementById('estModal').classList.contains('hidden')) closeEstimateEditor(); closeUnitHistory(); closeCustomerProfile(); closeRepairOrder(); window.__pgLeaving = false; }
  }
  if(e.target.closest('[data-itab]')) pg.vend = null;
  if(e.target.closest('[data-cset]')) pg.cores = null;   // cores marked: count them again
}, true);
// head + tiles + tabs around the sections already in the body; sections: { tab: [elements] }
function pgPage(body, key, head, tiles, tabs){
  const wrap = document.createElement('div'); wrap.className = 'pg';
  wrap.innerHTML = `<div class="pg-hd"><button type="button" class="pg-back" data-pgback aria-label="${esc(PG('Back'))}" title="${esc(PG('Back'))}">←</button>${head}</div>
    <div class="pg-tiles">${tiles.map(t => `<div class="pg-tile ${t.cls || ''}"><span>${esc(PG(t.k))}</span><b class="${t.neg ? 'pg-neg' : ''}">${t.v}</b><small>${t.s || '&nbsp;'}</small></div>`).join('')}</div>
    <div class="pg-tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" data-pgtab="${t.k}">${esc(PG(t.label))}${t.n != null ? `<i>${t.n}</i>` : ''}</button>`).join('')}</div>
    ${tabs.map(t => `<div class="pg-pane" role="tabpanel" data-pgpane="${t.k}"></div>`).join('')}`;
  tabs.forEach(t => { const pane = wrap.querySelector(`[data-pgpane="${t.k}"]`); if(t.html) pane.innerHTML = t.html; (t.els || []).filter(Boolean).forEach(el => pane.appendChild(el)); });
  const show = k => { if(!tabs.some(t => t.k === k)) k = tabs[0].k; pg.tab[key] = k;
    wrap.querySelectorAll('[data-pgtab]').forEach(b => { const on = b.dataset.pgtab === k; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
    wrap.querySelectorAll('[data-pgpane]').forEach(p => p.classList.toggle('hidden', p.dataset.pgpane !== k)); };
  wrap.querySelectorAll('[data-pgtab]').forEach(b => b.onclick = () => show(b.dataset.pgtab));
  show(pg.tab[key]);
  return { wrap, show };
}

const pgBal = d => Math.round((Number(d.total || 0) - Number(d.amount_paid || 0) - Number(d.credited_amount || 0) - Number(d.written_off_amount || 0)) * 100) / 100;
function pgDocStatus(d){
  const bal = pgBal(d), today = pgToday();
  if(d.kind === 'estimate') return { sent: ['vi', 'Waiting for approval'], viewed: ['vi', 'Waiting for approval'], approved: ['gr', 'Approved'], partially_approved: ['gr', 'Partly approved'], declined: ['rd', 'Declined'], changes_requested: ['am', 'Changes requested'], converted: ['', 'Turned into an invoice'] }[d.status] || ['', String(d.status || '').replace(/_/g, ' ')];
  if(d.status === 'void') return ['', 'Void'];
  if(d.status === 'paid' || bal <= 0.005) return ['gr', 'Paid'];
  if(d.due_date && String(d.due_date) < today){ const n = pgDays(String(d.due_date), today); return ['rd', n === 1 ? 'Past due {n} day' : 'Past due {n} days', { n }]; }
  return Number(d.amount_paid) > 0.005 ? ['am', 'Partly paid'] : ['te', 'Invoiced'];
}
// one row per estimate / invoice, and one per work order that has neither yet
function pgOrders(X){
  const byJob = {}; X.jobs.forEach(j => { byJob[j.id] = j; });
  const docs = X.docs.filter(d => d.status !== 'converted'), has = new Set(docs.map(d => d.job_id));
  const list = docs.map(d => { const j = byJob[d.job_id] || {}, inv = d.kind === 'invoice', paid = inv && (d.status === 'paid' || (d.status !== 'void' && pgBal(d) <= 0.005)), [cls, t, v] = pgDocStatus(d);
    return { job: d.job_id, doc: d.id, kind: d.status === 'void' ? 'void' : inv ? (paid ? 'paid' : 'inv') : 'est', no: docNo(d), work: j.title || j.complaint || '', unit: j.vehicle || '', wo: j.ro_number || '', paid: inv ? Number(d.amount_paid || 0) : 0, due: inv && !paid && d.status !== 'void' ? pgBal(d) : 0, tag: pgTag(cls, PG(t, v)), at: d.created_at }; })
    .concat(X.jobs.filter(j => !has.has(j.id)).map(j => ({ job: j.id, kind: isClosedStatus(j.status) ? 'done' : 'wo', no: j.ro_number || '#' + j.id, work: j.title || j.complaint || '', unit: j.vehicle || '', wo: '', paid: 0, due: 0, tag: jobStatusBadge(j.status), at: j.created_at })));
  return list.sort((a, b) => new Date(b.at) - new Date(a.at));
}
function pgDrawOrders(X){
  const box = document.getElementById('pgOrders'); if(!box) return;
  const all = pgOrders(X), n = k => all.filter(r => r.kind === k).length, q = pg.ordQ.toLowerCase();
  const seg = document.getElementById('pgOrdSeg');
  seg.innerHTML = pgSeg([['all', 'All']].concat(X.billing ? [['est', 'Estimates', n('est')]] : [], [['wo', 'Work orders', n('wo')]], X.billing ? [['inv', 'Invoices', n('inv')], ['paid', 'Paid', n('paid')]] : []), pg.ordView, 'data-oview');
  seg.querySelectorAll('[data-oview]').forEach(b => b.onclick = () => { pg.ordView = b.dataset.oview; pgDrawOrders(X); });
  const rows = all.filter(r => (pg.ordView === 'all' || r.kind === pg.ordView) && (!q || [r.no, r.work, r.unit, r.wo].some(x => String(x).toLowerCase().includes(q))));
  box.innerHTML = pgTable(['Order #', 'Work', 'Unit'].concat(X.billing ? ['>Paid', '>Amount due'] : [], ['Status', 'Created']), rows.map(r => ({ attrs: `class="cp-wo" data-job="${r.job || ''}" data-doc="${r.doc || ''}"`,
    cells: [`<span class="pg-lk pg-mono">${esc(r.no)}</span>${r.wo ? `<small>${esc(r.wo)}</small>` : ''}`, `<b>${esc(String(r.work).slice(0, 90) || '—')}</b>`, esc(r.unit || '—')]
      .concat(X.billing ? [r.paid > 0.005 ? `<span class="pg-pos">${pgM(r.paid)}</span>` : '—', r.due > 0.005 ? `<b class="pg-neg">${pgM(r.due)}</b>` : '—'] : [], [r.tag, esc(pgD(r.at))]) })), esc(PG(all.length ? 'Nothing matches.' : 'No work orders yet.')));
  pgRows(box, 'tr.cp-wo', r => pgOpenOrder(Number(r.dataset.job) || null, Number(r.dataset.doc) || null));
}
function pgOpenOrder(job, doc){
  if(job) openRepairOrder(job); else if(doc && typeof openEstimateEditor === 'function') relayOpenDoc(doc);
}
function pgCustomer(X){
  if(!pgShopSide()) return;
  const { c, s, billing } = X, body = document.getElementById('custBody'), sec = k => body.querySelector(`[data-pg="${k}"]`);
  pgPlacePage('custModal');
  pg.ordQ = ''; if(pg.ordFor !== c.id){ pg.ordFor = c.id; pg.ordView = 'all'; }
  const today = pgToday(), due = X.docs.filter(d => d.kind === 'invoice' && ['unpaid', 'sent'].includes(d.status) && pgBal(d) > 0.005), late = due.filter(d => d.due_date && String(d.due_date) < today).reduce((t, d) => t + pgBal(d), 0);
  const k = X.contacts.find(x => x.is_primary) || {}, open = X.jobs.filter(j => !isClosedStatus(j.status)), wait = open.filter(j => j.status === 'waiting_parts').length;
  const sub = [k.name || c.contact_name, k.phone || c.phone, k.email || c.email, PG(TERMS_LABELS[c.payment_terms] || c.payment_terms || ''), c.dot_number ? 'DOT ' + c.dot_number : ''].filter(Boolean).map(esc).join(' · ');
  const head = `${pgAv(c.company_name, 1)}<div class="pg-hd-t"><h1>${esc(c.company_name)} ${c.active ? '' : pgTag('', PG('Inactive'))} ${c.fleet_profile_id ? pgTag('te', PG('Fleet portal linked')) : ''} ${c.tax_exempt ? pgTag('', PG('Tax exempt')) : ''}</h1><div class="pg-sub">${sub}</div></div>
    <div class="pg-acts"><span data-slot="edit"></span><button type="button" class="pg-b" id="pgMerge">⇄ ${esc(PG('Merge'))}</button>${billing ? `<button type="button" class="pg-b" id="pgStatement">${esc(PG('Statement'))}</button><button type="button" class="pg-b is-g" id="pgTakePay">$ ${esc(PG('Take payment'))}</button>` : ''}<span data-slot="new"></span></div>`;
  const tiles = (billing ? [{ k: 'Balance owed', v: pgM(s.balance), neg: Number(s.balance) > 0.005, s: late > 0.005 ? esc(PG('{m} past due', { m: pgM(late) })) : Number(s.credit) > 0.004 ? esc(PG('{m} customer credit', { m: pgM(s.credit) })) : esc(PG('Nothing past due')) },
      { k: 'Spent this year', v: pgM(s.year_spend), cls: 'c-gr' }, { k: 'Lifetime', v: pgM(s.lifetime_spend), cls: 'c-vi', s: c.created_at ? esc(PG('since {d}', { d: pgD(c.created_at) })) : '' }] : [])
    .concat([{ k: 'Open work orders', v: String(s.open_work_orders ?? open.length), cls: 'c-or', s: wait ? esc(PG('{n} waiting for parts', { n: wait })) : '' }, { k: 'Units', v: String(s.units ?? X.units.length), cls: 'c-bl', s: s.last_visit ? esc(PG('last visit {d}', { d: pgD(s.last_visit) })) : '' }]);
  const units = `<div id="pgCustUnits">${pgTable(['Unit #', 'Type', 'VIN'], X.units.map(u => ({ attrs: `class="cp-unit" data-unit="${u.id}"`, cells: [`<b class="pg-lk">${esc(u.unit_number)}</b>`, esc(PG(UNIT_TYPE_LABELS[u.unit_type] || 'Unit')), u.vin ? `<span class="pg-mono">${esc(u.vin)}</span>` : '—'] })), esc(PG('No units yet.')))}</div>`;
  const { wrap } = pgPage(body, 'c' + c.id, head, tiles, [
    { k: 'orders', label: 'Orders', n: pgOrders(X).length, html: `<div class="pg-bar"><input type="search" class="pg-search" id="pgOrdQ" placeholder="${esc(PG('Search orders…'))}" aria-label="${esc(PG('Search orders'))}"><span class="pg-seg" id="pgOrdSeg"></span></div><div id="pgOrders"></div>` },
    { k: 'units', label: 'Units', n: X.units.length, html: units }].concat(
    billing ? [{ k: 'pays', label: 'Payments', n: X.pays.length, els: [sec('pays')] }] : [], [
    { k: 'contacts', label: 'Contacts', n: X.contacts.length, els: [sec('contacts')] }, { k: 'notes', label: 'Notes', els: [sec('notes')] }, { k: 'msgs', label: 'Messages', n: X.msgs.length, els: [sec('msgs')] }]));
  const edit = document.getElementById('cpEdit'), nw = document.getElementById('cpNewWo');
  edit.className = 'pg-b'; nw.className = 'pg-b is-p'; wrap.querySelector('[data-slot="edit"]').replaceWith(edit); wrap.querySelector('[data-slot="new"]').replaceWith(nw);
  body.innerHTML = ''; body.appendChild(wrap);
  wrap.querySelector('[data-pgback]').onclick = () => { closeCustomerProfile(); if(!document.getElementById('shop-customers').classList.contains('hidden')) refreshCustomersPage(); };
  document.getElementById('pgOrdQ').oninput = e => { pg.ordQ = e.target.value.trim(); pgDrawOrders(X); };
  pgDrawOrders(X);
  pgRows(wrap, 'tr.cp-unit', r => openUnitHistory(Number(r.dataset.unit)));
  document.getElementById('pgMerge').onclick = async () => { closeCustomerProfile(); if(!recordsCustomers.length) await refreshCustomersPage(); openMergeCustomers(c.id); };
  const st = document.getElementById('pgStatement'); if(st) st.onclick = () => pgStatement(c, k);
  const tp = document.getElementById('pgTakePay'); if(tp) tp.onclick = () => pgTakePayment(c);
}

// every open invoice of a customer (all of their work orders, not only the ones on screen)
async function pgOpenInvoices(custId){
  const jobs = [];
  for(let from = 0; from < 10000; from += 1000){ const { data, error } = await sb.from('jobs').select('id, ro_number, vehicle').eq('customer_id', custId).order('id').range(from, from + 999); if(error) throw error; jobs.push(...(data || [])); if(!data || data.length < 1000) break; }
  const by = {}; jobs.forEach(j => { by[j.id] = j; });
  const out = [];
  for(let i = 0; i < jobs.length; i += 200){
    const { data, error } = await sb.from('invoices').select('id, job_id, doc_number, kind, status, total, amount_paid, credited_amount, written_off_amount, invoice_date, created_at, due_date').in('job_id', jobs.slice(i, i + 200).map(j => j.id)).eq('kind', 'invoice').in('status', ['unpaid', 'sent']);
    if(error) throw error;
    (data || []).forEach(d => { if(pgBal(d) > 0.005) out.push(Object.assign({ job: by[d.job_id] || {} }, d)); });
  }
  return out.sort((a, b) => String(a.invoice_date || a.created_at).localeCompare(String(b.invoice_date || b.created_at)));
}
function pgWin(cls, title, sub, inner, foot){
  const ov = document.createElement('div'); ov.className = 'wo3-modal w6-modal pg-win ' + cls; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
  ov.innerHTML = `<div class="wo3-modal-card"><div class="wo3-modal-head"><div><h3>${esc(title)}</h3><p class="wo3-sub">${esc(sub || '')}</p></div><button type="button" class="wo3-icon" data-x aria-label="${esc(PG('Close'))}">×</button></div><div class="pg-win-body">${inner}</div>${foot ? `<div class="wo3-modal-foot">${foot}</div>` : ''}</div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); } };   // only this window, not the page under it
  document.addEventListener('keydown', key, true); ov.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  return { ov, close };
}
// Take payment: which invoice → Record Payment (the same window and rules as on the work order) → the receipt
async function pgTakePayment(c){
  let list; try { list = await pgOpenInvoices(c.id); } catch(e){ relayFail(e, 'Could not load the open invoices'); return; }
  if(!list.length){ relayNotice(PG('This customer has no open invoices.'), { kind: 'info' }); return; }
  if(list.length === 1) return pgPay(c, list[0]);
  const today = pgToday();
  const { ov, close } = pgWin('pg-pick', PG('Take payment'), c.company_name, `<p class="wo3-sub">${esc(PG('Which invoice is being paid?'))}</p>` + pgTable(['Invoice', 'Unit', 'Due', '>Balance'], list.map(d => ({ attrs: `data-inv="${d.id}"`,
    cells: [`<span class="pg-lk pg-mono">${esc(docNo(d))}</span><small>${esc(d.job.ro_number || '')}</small>`, esc(d.job.vehicle || '—'), d.due_date ? `${esc(pgD(d.due_date))}${String(d.due_date) < today ? ' ' + pgTag('rd', PG('Past due')) : ''}` : '—', `<b>${pgM(pgBal(d))}</b>`] }))));
  pgRows(ov, 'tr[data-inv]', r => { close(); pgPay(c, list.find(d => d.id === Number(r.dataset.inv))); });
}
function pgPay(c, d){
  return wo3PayWindow({ id: d.job_id }, d.id, async () => {
    openCustomerProfile(c.id);
    if(window.__w6Rcpt !== Number(d.id)) return;
    window.__w6Rcpt = null;
    const [i, p, j] = await Promise.all([sb.from('invoices').select('*').eq('id', d.id).maybeSingle(), sb.from('payments').select('id, amount, method, reference, paid_on, note, kind, created_at').eq('invoice_id', d.id).order('id', { ascending: false }).limit(5),
      sb.from('jobs').select('id, org_id, ro_number, customer, vehicle, unit_id').eq('id', d.job_id).maybeSingle()]);
    const pay = (p.data || []).filter(x => !x.kind || x.kind === 'payment').sort((a, b) => b.id - a.id)[0]; if(!pay || !i.data) return;
    const u = j.data && j.data.unit_id ? (await sb.from('units').select('unit_number, year, make, model, vin').eq('id', j.data.unit_id).maybeSingle()).data : null;
    if(typeof w6Receipt === 'function') w6Receipt(pay, { doc: i.data, job: j.data || { org_id: session.orgId }, cust: c, unit: u });
  });
}

// a sheet of paper with Print · Email · Text (statement, purchase order)
function pgPaper(o){
  const { ov } = pgWin('w6-rcpt pg-paper', o.title, o.sub, `<div class="w6-rcpt-body"><iframe class="w6-paper" title="${esc(o.title)}"></iframe><div class="w6-rcpt-side"><button type="button" class="w5-btn is-ok" id="pgPrint">⎙ ${esc(PG('Print'))}</button>
    <label class="w5-f">${esc(PG('Email'))}<input class="w5-in" id="pgMailTo" type="email" value="${esc(o.email || '')}" placeholder="name@example.com"></label><button type="button" class="w5-btn" id="pgMail">✉ ${esc(PG('Send email'))}</button>
    ${o.noText ? '' : `<label class="w5-f">${esc(PG('Text message'))}<input class="w5-in" id="pgSmsTo" type="tel" value="${esc(o.phone || '')}" placeholder="+1 555 000 0000"></label><button type="button" class="w5-btn" id="pgSms">💬 ${esc(PG('Send text'))}</button>`}
    <p class="form-error" id="pgPErr" role="alert"></p><p class="wo3-sub" id="pgPOk" role="status"></p></div></div>`);
  const $ = x => ov.querySelector(x), fr = $('.w6-paper'); fr.setAttribute('srcdoc', o.html);
  $('#pgPrint').onclick = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch(_){} };
  $('#pgMail').onclick = async () => {
    $('#pgPErr').textContent = ''; $('#pgPOk').textContent = '';
    const to = $('#pgMailTo').value.trim(); if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){ $('#pgPErr').textContent = PG('Enter an email address.'); return; }
    const b = $('#pgMail'); b.disabled = true;
    const { data: conv, error } = await sb.rpc('inbox_start', { p_email: to, p_name: o.name || null });
    let m = error ? friendlyError(error).message : '';
    if(!m){ const { data, error: e2 } = await sb.functions.invoke('inbox-send', { body: { conversationId: Number(conv), body: o.text, subject: o.subject, files: [] } }); m = (e2 && (e2.message || String(e2))) || (data && data.error && !data.message ? data.error : ''); }
    b.disabled = false; if(m){ $('#pgPErr').textContent = m; return; }
    $('#pgPOk').textContent = PG('Emailed to {e}', { e: to });
  };
  const sms = $('#pgSms'); if(sms) sms.onclick = () => { const ph = $('#pgSmsTo').value.trim(); if(ph.replace(/\D/g, '').length < 7){ $('#pgPErr').textContent = PG('Enter a phone number.'); return; } location.href = 'sms:' + encodeURIComponent(ph) + '?&body=' + encodeURIComponent(o.text); };
  return ov;
}
const PG_PAPER_CSS = 'body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#14232B;max-width:680px;margin:24px auto;padding:0 22px;font-size:13px}h1{font-size:21px;margin:0 0 2px}.m{color:#53666E}.b{font-size:28px;font-weight:800;color:#0D5C6E;margin:12px 0}table{width:100%;border-collapse:collapse;margin-top:14px}th{text-align:left;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:#53666E;border-bottom:1px solid #CBD5DA;padding:6px 4px}td{padding:7px 4px;border-bottom:1px solid #EEF1F3}.r{text-align:right}.late{color:#B42318;font-weight:700}.ag{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:16px}.ag div{border:1px solid #E1E5EA;border-radius:9px;padding:8px}.ag b{display:block;font-size:15px}';
async function pgOrg(){ if(pg.org) return pg.org; const { data } = await sb.from('organizations').select('name, billing_address, billing_phone, billing_email, payment_instructions').eq('id', session.orgId).maybeSingle(); return (pg.org = data || {}); }
async function pgStatement(c, k){
  let list; try { list = await pgOpenInvoices(c.id); } catch(e){ relayFail(e, 'Could not load the open invoices'); return; }
  if(!list.length){ relayNotice(PG('This customer has no open invoices, so there is nothing to put on a statement.'), { kind: 'info' }); return; }
  const org = await pgOrg(), today = pgToday(), e = esc, tot = list.reduce((t, d) => t + pgBal(d), 0), ag = [0, 0, 0, 0];
  list.forEach(d => { const n = d.due_date ? pgDays(String(d.due_date), today) : 0; ag[n <= 0 ? 0 : n <= 30 ? 1 : n <= 60 ? 2 : 3] += pgBal(d); });
  const day = d => String(d.invoice_date || d.created_at || '').slice(0, 10), late = d => d.due_date && String(d.due_date) < today;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${e(PG('Statement'))}</title><style>${PG_PAPER_CSS}</style></head><body><h1>${e(PG('Statement of account'))}</h1><div class="m">${e([org.name, org.billing_address, org.billing_phone, org.billing_email].filter(Boolean).join(' · '))}</div>
    <p><b>${e(c.company_name)}</b><br><span class="m">${e(c.billing_address || '')}</span></p><div class="m">${e(PG('As of {d}', { d: pgD(today) }))}</div><div class="b">${pgM(tot)}</div>
    <table><thead><tr><th>${e(PG('Invoice'))}</th><th>${e(PG('Date'))}</th><th>${e(PG('Due'))}</th><th>${e(PG('Unit'))}</th><th class="r">${e(PG('Total'))}</th><th class="r">${e(PG('Paid'))}</th><th class="r">${e(PG('Balance'))}</th></tr></thead><tbody>
    ${list.map(d => `<tr><td>${e(docNo(d))}</td><td>${e(pgD(day(d)))}</td><td class="${late(d) ? 'late' : ''}">${e(d.due_date ? pgD(d.due_date) : '—')}</td><td>${e(d.job.vehicle || '')}</td><td class="r">${pgM(d.total)}</td><td class="r">${pgM(Number(d.total || 0) - pgBal(d))}</td><td class="r"><b>${pgM(pgBal(d))}</b></td></tr>`).join('')}</tbody></table>
    <div class="ag">${[['Not due yet', 0], ['1–30 days late', 1], ['31–60 days late', 2], ['Over 60 days late', 3]].map(([l, i]) => `<div><span class="m">${e(PG(l))}</span><b>${pgM(ag[i])}</b></div>`).join('')}</div>${org.payment_instructions ? `<p class="m">${e(org.payment_instructions)}</p>` : ''}</body></html>`;
  const text = [PG('Statement of account') + ' — ' + (org.name || ''), c.company_name, PG('As of {d}', { d: pgD(today) }), ''].concat(list.map(d => `${docNo(d)} · ${pgD(day(d))}${d.job.vehicle ? ' · ' + d.job.vehicle : ''} · ${PG('balance {m}', { m: pgM(pgBal(d)) })}${late(d) ? ' · ' + PG('past due') : ''}`),
    ['', PG('Total owed') + ': ' + pgM(tot)], org.payment_instructions ? ['', org.payment_instructions] : [], ['', PG('Thank you for your business.')]).join('\n');
  pgPaper({ title: PG('Statement'), sub: c.company_name + ' · ' + pgM(tot), html, text, subject: PG('Statement of account') + ' · ' + (org.name || ''), email: c.billing_email || c.email || (k && k.email) || '', phone: (k && k.phone) || c.phone || '', name: c.company_name });
}

// ---------------- the unit page ----------------
function pgUnit(){
  if(!pgShopSide() || !unitHistCurrent) return;
  const { u, sum, jobs, insps, docs, photos, customer } = unitHistCurrent, body = document.getElementById('unitBody'), sec = k => body.querySelector(`[data-pg="${k}"]`);
  pgPlacePage('unitModal');
  const open = jobs.filter(j => !isClosedStatus(j.status)), done = jobs.filter(j => j.completed_at && DONE_STATUSES.includes(j.status)).sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at)), last = done[0];
  const inv = {}; docs.filter(d => d.kind === 'invoice' && d.status !== 'void').forEach(d => { inv[d.job_id] = (inv[d.job_id] || 0) + Number(d.total || 0); });
  const ymm = [u.year, u.make, u.model].filter(Boolean).join(' '), tmp = document.createElement('div'); tmp.innerHTML = serviceDueHtml(u, last);
  const svc = tmp.textContent.replace(/^Next service\s*/, '').trim(), over = !!tmp.querySelector('.svc-overdue');
  const head = `<span class="pg-av is-big" style="background:#0E9AAA" aria-hidden="true">${u.unit_type === 'trailer' ? '🚚' : '🚛'}</span><div class="pg-hd-t"><h1>${esc(PG('Unit'))} ${esc(u.unit_number)}${ymm ? ' · ' + esc(ymm) : ''} ${open[0] ? jobStatusBadge(open[0].status) : ''}</h1><div class="pg-sub">${[u.vin ? `VIN <button type="button" class="pg-copy pg-mono" id="pgVin" title="${esc(PG('Copy the VIN'))}">${esc(u.vin)} ⧉</button>` : '', u.plate ? esc(PG('Plate') + ' ' + u.plate + (u.plate_state ? ' ' + u.plate_state : '')) : '', customer ? `<button type="button" class="pg-copy" id="pgUCust">${esc(customer)} ↗</button>` : esc(PG('No customer'))].filter(Boolean).join(' · ')}</div></div>
    <div class="pg-acts"><span data-slot="vin"></span><span data-slot="edit"></span><button type="button" class="pg-b is-p" id="pgUNew">+ ${esc(PG('New work order'))}</button></div>`;
  const tiles = [{ k: 'Total spent', v: pgM(sum.lifetime_cost), cls: 'c-gr', s: esc(PG('{m} this year', { m: pgM(sum.year_cost) })) }, { k: 'Work orders', v: String(jobs.length), s: open.length ? esc(PG('{n} open', { n: open.length })) : esc(PG('No open repair')) },
    { k: 'Mileage', v: u.odometer != null ? Number(u.odometer).toLocaleString() : '—', cls: 'c-bl', s: u.engine_hours != null ? esc(PG('{n} engine hours', { n: Number(u.engine_hours).toLocaleString() })) : '' },
    { k: 'Last visit', v: jobs[0] ? esc(pgD(jobs[0].created_at)) : '—', cls: 'c-vi', s: jobs[0] ? esc(String(jobs[0].complaint || '').slice(0, 40)) : '' }, { k: 'Next service', v: esc(PG(!u.service_interval_days && !u.service_interval_miles ? 'Not set' : over ? 'Overdue' : !last ? 'Due now' : 'Planned')), neg: over, cls: 'c-or', s: esc(u.service_interval_days || u.service_interval_miles ? svc : PG('Set it under Vehicle info')) }];
  let fc = document.getElementById('fcUnit'); if(!fc){ fc = document.createElement('section'); fc.id = 'fcUnit'; fc.className = 'ro-sec fc-unit'; }   // fleetcare.js fills it (schedules, documents, QR sticker)
  const row = (k, v) => (v ? `<div class="pg-kv"><span>${esc(PG(k))}</span><b>${esc(String(v))}</b></div>` : '');
  const info = document.createElement('section'); info.className = 'ro-sec'; info.innerHTML = `<h4>${esc(PG('Vehicle'))}</h4><div class="pg-kvs">${row('Type', PG(UNIT_TYPE_NAME[u.unit_type] || 'Unit') + (u.trailer_type ? ' · ' + u.trailer_type : ''))}${row('Year', u.year)}${row('Make', u.make)}${row('Model', u.model)}${row('Engine', u.engine)}${row('VIN', u.vin)}${row('Plate', [u.plate, u.plate_state].filter(Boolean).join(' '))}${row('Nickname', u.nickname)}${row('Color', u.color)}</div>${u.notes ? `<p>${esc(u.notes)}</p>` : ''}`;
  const orders = pgTable(['Work order', 'Work', '>Mileage', '>Invoiced', 'Status', 'Date'], jobs.map(j => ({ attrs: `class="pg-ujob" data-ujob="${j.id}"`, cells: [`<span class="pg-lk pg-mono">${esc(j.ro_number || '#' + j.id)}</span>`,
    `<b>${esc(String(j.title || j.complaint || j.vehicle || '').slice(0, 90))}</b>${j.warranty_claim_status === 'pending_review' ? ' ' + pgTag('am', PG('Warranty?')) : j.warranty_claim_status === 'warranty' ? ' ' + pgTag('gr', PG('Warranty')) : ''}`, j.odometer != null ? Number(j.odometer).toLocaleString() : '—', inv[j.id] ? pgM(inv[j.id]) : '—', jobStatusBadge(j.status), esc(pgD(j.completed_at || j.created_at))] })), esc(PG('No repairs yet.')));
  const vinBox = document.getElementById('uhVinBox'), bVin = document.getElementById('uhVin'), bEdit = document.getElementById('uhEdit');
  const { wrap } = pgPage(body, 'u' + u.id, head, tiles, [{ k: 'jobs', label: 'Work orders', n: jobs.length, html: orders }, { k: 'info', label: 'Vehicle info', els: [info, sec('service'), sec('warranty'), fc] }, { k: 'insp', label: 'Inspections', n: insps.length, els: [sec('insp')] },
    { k: 'docs', label: 'Invoices & estimates', n: docs.length, els: [sec('docs')] }, { k: 'lines', label: 'Parts & labor', els: [sec('lines')] }, { k: 'photos', label: 'Photos', n: photos.length, els: [sec('photos')] }]);
  bVin.className = 'pg-b'; bEdit.className = 'pg-b'; wrap.querySelector('[data-slot="vin"]').replaceWith(bVin); wrap.querySelector('[data-slot="edit"]').replaceWith(bEdit);
  if(vinBox) wrap.querySelector('.pg-hd').after(vinBox);
  body.innerHTML = ''; body.appendChild(wrap);
  wrap.querySelector('[data-pgback]').onclick = () => closeUnitHistory();
  pgRows(wrap, 'tr.pg-ujob', r => openRepairOrder(Number(r.dataset.ujob)));
  const cv = document.getElementById('pgVin'); if(cv) cv.onclick = async () => { try { await navigator.clipboard.writeText(u.vin); recordsToast(PG('VIN copied')); } catch(_){} };
  const uc = document.getElementById('pgUCust'); if(uc) uc.onclick = () => { closeUnitHistory(); openCustomerProfile(u.customer_id); };
  document.getElementById('pgUNew').onclick = () => { closeUnitHistory(); goToPanel('shop-jobs');
    setTimeout(() => { const bx = document.getElementById('woCreateBox'), nb = document.getElementById('woNewBtn'); if(bx && bx.classList.contains('hidden') && nb) nb.click();
      const f = document.getElementById('njCustomer'); if(f && customer){ f.value = customer; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change')); } const v = document.getElementById('njVehicle') || document.getElementById('njUnit'); if(v && v.tagName === 'INPUT'){ v.value = u.unit_number; v.dispatchEvent(new Event('input')); } }, 80); };
}

// ---------------- purchase orders ----------------
const pgPoLate = p => ['ordered', 'partial'].includes(p.status) && !!p.expected_at && String(p.expected_at) < pgToday();
const pgPoTotal = p => (p.purchase_order_lines || []).reduce((t, l) => t + Number(l.qty_ordered) * Number(l.unit_cost || 0), 0);
function pgPoTag(p){
  const ls = p.purchase_order_lines || [], full = ls.filter(l => Number(l.qty_received) >= Number(l.qty_ordered)).length;
  const t = p.status === 'partial' ? pgTag('am', PG('{a} of {b} received', { a: full, b: ls.length })) : pgTag({ ordered: 'te', received: 'gr' }[p.status] || '', PG(PO_STATUS[p.status] || p.status));
  return t + (pgPoLate(p) ? ' ' + pgTag('rd', PG(pgDays(String(p.expected_at), pgToday()) === 1 ? 'Late {n} day' : 'Late {n} days', { n: pgDays(String(p.expected_at), pgToday()) })) : '');
}
const PG_PO = { ordered: p => p.status === 'ordered', partial: p => p.status === 'partial', late: pgPoLate, draft: p => p.status === 'draft', month: p => p.status === 'received' && String(p.received_at || '').slice(0, 7) === pgToday().slice(0, 7),
  all: () => true, open: p => ['draft', 'ordered', 'partial'].includes(p.status), received: p => p.status === 'received', cancelled: p => p.status === 'cancelled' };
function pgPoTable(list){
  return pgTable(['PO #', 'Created', 'Vendor', 'Notes', '>Items', '>Total', 'Expected', 'Status', ''], list.map(p => ({ attrs: `data-po="${p.id}"`, cells: [`<span class="pg-lk pg-mono">${esc(p.po_number)}</span>`, esc(pgD(p.created_at)),
    `<b>${esc(vendorName(p.vendor_id) || PG('No vendor'))}</b>`, esc(String(p.notes || '').slice(0, 60) || '—'), String((p.purchase_order_lines || []).length), pgM(pgPoTotal(p)), p.expected_at ? esc(pgD(p.expected_at)) : '—', pgPoTag(p),
    ['ordered', 'partial'].includes(p.status) ? `<button type="button" class="pg-b is-s" data-poopen="${p.id}">${esc(PG('Receive'))}</button>` : p.status === 'draft' ? `<button type="button" class="pg-b is-s" data-poopen="${p.id}">${esc(PG('Finish'))}</button>` : ''] })), esc(PG(invState.pos.length ? 'No purchase order matches.' : 'No purchase orders yet.')));
}
function pgWirePos(box){ pgRows(box, 'tr[data-po]', r => openPO(Number(r.dataset.po))); box.querySelectorAll('[data-poopen]').forEach(b => b.onclick = () => openPO(Number(b.dataset.poopen))); }
function pgPOs(){
  const panel = document.getElementById('invPanel'), n = k => invState.pos.filter(PG_PO[k]).length;
  panel.innerHTML = `<div class="pg"><div class="pg-bar"><span class="meta">${esc(PG('Receiving a purchase order adds the parts to stock and updates their cost.'))}</span><span class="pg-sp"></span>${typeof startInvoiceScan === 'function' ? `<button type="button" class="pg-b" id="poScan">${esc(PG('Scan a vendor bill'))}</button>` : ''}<button type="button" class="pg-b is-p" id="poNew">+ ${esc(PG('New purchase order'))}</button></div>
    <div class="pg-chips">${[['ordered', 'Ordered', 'te'], ['partial', 'Partly received', 'am'], ['late', 'Late', 'rd'], ['draft', 'Draft', ''], ['month', 'Received this month', 'gr']].map(([k, l, c]) => `<button type="button" class="pg-ch ${c}${pg.poView === k ? ' is-on' : ''}" data-poview="${k}">${esc(PG(l))} <b>${n(k)}</b></button>`).join('')}</div>
    <div class="pg-tabs">${[['all', 'All'], ['open', 'Open'], ['received', 'Received'], ['cancelled', 'Cancelled']].map(([k, l]) => `<button type="button" data-poview="${k}" class="${pg.poView === k ? 'is-on' : ''}">${esc(PG(l))}</button>`).join('')}</div>
    <input type="search" class="pg-search is-wide" id="poSearch" placeholder="${esc(PG('Search PO number, vendor or part…'))}" aria-label="${esc(PG('Search purchase orders'))}" value="${esc(pg.poQ)}"><div id="poList"></div></div>`;
  const draw = () => { const q = pg.poQ.toLowerCase(), box = document.getElementById('poList'); if(!box) return;
    box.innerHTML = pgPoTable(invState.pos.filter(p => PG_PO[pg.poView](p) && (!q || [p.po_number, vendorName(p.vendor_id), p.notes].concat((p.purchase_order_lines || []).map(l => itemName(l.item_id))).some(x => x && String(x).toLowerCase().includes(q))))); pgWirePos(box); };
  document.getElementById('poNew').onclick = () => openPO(null);
  { const b = document.getElementById('poScan'); if(b) b.onclick = () => startInvoiceScan(); }
  panel.querySelectorAll('[data-poview]').forEach(b => b.onclick = () => { pg.poView = pg.poView === b.dataset.poview ? 'all' : b.dataset.poview; pgPOs(); });
  document.getElementById('poSearch').oninput = e => { pg.poQ = e.target.value.trim(); draw(); };
  draw();
}
// the parts list is loaded by Parts & prices; a purchase order opened first needs the names too
async function pgItems(){ if(!invState.items.length && typeof pcLoad === 'function'){ try { await pcLoad(); } catch(_){} } }
async function pgPoEmail(po){
  const org = await pgOrg(), v = invState.vendors.find(x => x.id === po.vendor_id) || {}, ls = po.purchase_order_lines || [], e = esc;
  if(!ls.length){ relayNotice(PG('Add at least one line first.'), { kind: 'info' }); return; }
  const it = id => invState.items.find(x => x.id === id) || {};
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${e(po.po_number)}</title><style>${PG_PAPER_CSS}</style></head><body><h1>${e(PG('Purchase order'))} ${e(po.po_number)}</h1><div class="m">${e([org.name, org.billing_address, org.billing_phone, org.billing_email].filter(Boolean).join(' · '))}</div><p><b>${e(v.name || '')}</b></p>${po.expected_at ? `<p>${e(PG('Needed by {d}', { d: pgD(po.expected_at) }))}</p>` : ''}
    <table><thead><tr><th>${e(PG('Part #'))}</th><th>${e(PG('Part'))}</th><th class="r">${e(PG('Qty'))}</th></tr></thead><tbody>${ls.map(l => `<tr><td>${e(it(l.item_id).part_number || '')}</td><td>${e(it(l.item_id).name || PG('Part'))}</td><td class="r">${e(qtyFmt(l.qty_ordered))}</td></tr>`).join('')}</tbody></table></body></html>`;
  const text = [PG('Purchase order') + ' ' + po.po_number + ' — ' + (org.name || ''), po.expected_at ? PG('Needed by {d}', { d: pgD(po.expected_at) }) : '', ''].concat(ls.map(l => `${qtyFmt(l.qty_ordered)} × ${it(l.item_id).part_number ? it(l.item_id).part_number + ' · ' : ''}${it(l.item_id).name || PG('Part')}`), ['', PG('Please confirm the price and when we can expect it. Thank you.')]).join('\n');
  pgPaper({ title: PG('Email vendor'), sub: po.po_number + (v.name ? ' · ' + v.name : ''), html, text, subject: PG('Purchase order') + ' ' + po.po_number + ' · ' + (org.name || ''), email: v.email || '', name: v.name || null, noText: true });
}
async function pgReceiveAll(po, box, reopen){
  const open = (po.purchase_order_lines || []).filter(l => Number(l.qty_received) < Number(l.qty_ordered));
  if(!(await relayConfirm({ title: PG('Receive everything?'), message: PG(open.length === 1 ? 'The rest of {n} part goes into stock.' : 'The rest of {n} parts goes into stock.', { n: open.length }), confirmText: PG('Receive everything') }))) return;
  const b = box.querySelector('#poRecvAll'); if(b) b.disabled = true;
  for(const l of open){
    const c = box.querySelector(`[data-rc="${l.id}"]`), cost = c && c.value !== '' ? parseFloat(c.value) : null;
    const { error } = await sb.rpc('receive_po_line', { p_line: l.id, p_qty: Number(l.qty_ordered) - Number(l.qty_received), p_unit_cost: cost });
    if(error){ relayFail(error, 'Could not receive a part'); await reopen(); return; }   // what came in before stays received; the window shows it
  }
  recordsToast(PG('All received — purchase order closed')); reopen();
}

// ---------------- vendors ----------------
async function pgBills(){
  const { data, error } = await sb.from('vendor_bills').select('id, vendor_id, vendor_name, bill_number, bill_date, total, line_count, created_at, photo_path, pay_state, paid_on, paid_method').eq('org_id', session.orgId).order('created_at', { ascending: false }).limit(1000);
  if(error){ pg.bills = null; return; }
  pg.bills = data || [];
}
const pgBillsOf = v => (pg.bills || []).filter(b => b.vendor_id === v.id || (b.vendor_id == null && String(b.vendor_name || '').trim().toLowerCase() === String(v.name).trim().toLowerCase()));
async function pgVendors(){
  const panel = document.getElementById('invPanel');
  if(pg.vend && invState.vendors.some(v => v.id === pg.vend)) return pgVendor(pg.vend);
  panel.innerHTML = `<div class="pg"><div class="pg-bar"><span class="meta">${esc(PG('Where you buy parts.'))}</span><span class="pg-sp"></span><button type="button" class="pg-b is-p" id="vNew">+ ${esc(PG('Add vendor'))}</button></div><div id="vList"></div></div>`;
  document.getElementById('vNew').onclick = () => openVendor(null);
  const draw = () => { const box = document.getElementById('vList'); if(!box) return;
    box.innerHTML = pgTable(['Vendor', 'Contact', '>Open orders', 'Last order', '>Unpaid bills'], invState.vendors.map(v => { const ps = invState.pos.filter(p => p.vendor_id === v.id), op = ps.filter(p => ['ordered', 'partial'].includes(p.status)).length, un = pgBillsOf(v).filter(b => b.pay_state === 'unpaid').reduce((t, b) => t + Number(b.total || 0), 0);
      return { attrs: `data-v="${v.id}"${v.active ? '' : ' class="is-inactive"'}`, cells: [`<span class="pg-nm">${pgAv(v.name)}<b>${esc(v.name)}</b>${v.active ? '' : ' ' + pgTag('', PG('Inactive'))}</span>`, `${esc([v.contact_name, v.phone].filter(Boolean).join(' · ') || '—')}${v.email ? `<small>${esc(v.email)}</small>` : ''}`, op ? pgTag('te', PG('{n} open', { n: op })) : '—', ps[0] ? esc(pgD(ps[0].created_at)) : '—', un > 0.005 ? `<b class="pg-neg">${pgM(un)}</b>` : '—'] }; }), esc(PG('No vendors yet.')));
    pgRows(box, 'tr[data-v]', r => { pg.vend = Number(r.dataset.v); pgVendor(pg.vend); }); };
  draw(); await pgBills(); if(panel.isConnected && !pg.vend) draw();
}
async function pgVendor(id){
  const panel = document.getElementById('invPanel'), v = invState.vendors.find(x => x.id === id); if(!panel || !v) return;
  if(!panel.querySelector('.pg-hd')) panel.innerHTML = typeof skelRows === 'function' ? skelRows(4) : '';
  const [, co] = await Promise.all([pgBills(), sb.rpc('core_list', { p_status: 'owed', p_limit: 500 }), pgItems()]);
  if(!panel.isConnected || pg.vend !== id) return;
  const bills = pgBillsOf(v), paid = bills.filter(b => b.pay_state === 'paid' && String(b.paid_on || '').slice(0, 4) === pgToday().slice(0, 4)), un = bills.filter(b => b.pay_state === 'unpaid'), unk = bills.filter(b => b.pay_state === 'unknown').length;
  const pos = invState.pos.filter(p => p.vendor_id === v.id), cores = (co.data && co.data.rows || []).filter(c => c.vendor_id === v.id), parts = invState.items.filter(i => i.vendor_id === v.id), sum = (l, f) => l.reduce((t, x) => t + Number(x[f] || 0), 0);
  const head = `${pgAv(v.name, 1)}<div class="pg-hd-t"><h1>${esc(v.name)} ${v.active ? '' : pgTag('', PG('Inactive'))}</h1><div class="pg-sub">${esc([v.contact_name, v.phone, v.email].filter(Boolean).join(' · ') || PG('No contact details'))}</div></div>
    <div class="pg-acts"><button type="button" class="pg-b" id="pvEdit">✎ ${esc(PG('Edit'))}</button>${un.length + unk ? `<button type="button" class="pg-b" id="pvPay">$ ${esc(PG('Mark bills paid'))}</button>` : ''}<button type="button" class="pg-b is-p" id="pvNew">+ ${esc(PG('New purchase order'))}</button></div>`;
  const nb = n => esc(PG(n === 1 ? '{n} bill' : '{n} bills', { n }));
  const tiles = [{ k: 'Paid bills this year', v: pgM(sum(paid, 'total')), cls: 'c-gr', s: nb(paid.length) }, { k: 'Unpaid bills', v: pgM(sum(un, 'total')), neg: un.length > 0, cls: 'c-rd', s: nb(un.length) + (unk ? ' · ' + esc(PG('{n} not marked', { n: unk })) : '') },
    { k: 'Last order', v: pos[0] ? esc(pgD(pos[0].created_at)) : '—', cls: 'c-vi', s: pos[0] ? esc(pos[0].po_number) : '' }, { k: 'Cores to return', v: String(cores.length), cls: 'c-or', s: cores.length ? esc(PG('{m} back', { m: pgM(sum(cores, 'amount')) })) : '' }];
  const tag = b => (b.pay_state === 'paid' ? pgTag('gr', PG('Paid')) + `<small>${esc(pgD(b.paid_on))}${b.paid_method ? ' · ' + esc(b.paid_method) : ''}</small>` : b.pay_state === 'unpaid' ? pgTag('rd', PG('Unpaid')) : pgTag('', PG('Not marked')));
  const billsHtml = pg.bills === null ? `<div class="form-error">${esc(PG('The bills could not be loaded.'))}</div>` : pgTable(['', 'Bill #', 'Date', 'Photo', '>Items', '>Total', 'Status', ''], bills.map(b => ({ cells: [b.pay_state === 'paid' ? '' : `<input type="checkbox" class="pv-pick" value="${b.id}" aria-label="${esc(PG('Select bill {n}', { n: b.bill_number || b.id }))}">`,
    `<b class="pg-mono">${esc(b.bill_number || '—')}</b>`, esc(pgD(b.bill_date || b.created_at)), b.photo_path ? `<button type="button" class="pg-copy" data-bphoto="${esc(b.photo_path)}">${esc(PG('Bill photo'))}</button>` : '—', String(b.line_count || 0), b.total != null ? pgM(b.total) : '—', tag(b),
    b.pay_state === 'paid' ? `<button type="button" class="pg-b is-s" data-bun="${b.id}">${esc(PG('Mark unpaid'))}</button>` : `<button type="button" class="pg-b is-s" data-bpay="${b.id}">${esc(PG('Mark paid'))}</button>`] })), esc(PG('No bills yet. Use “Scan a vendor bill” in Purchase orders to receive parts from a photo.')));
  const { wrap } = pgPage(panel, 'v' + v.id, head, tiles, [{ k: 'bills', label: 'Bills', n: bills.length, html: billsHtml }, { k: 'pos', label: 'Purchase orders', n: pos.length, html: pgPoTable(pos) },
    { k: 'parts', label: 'Parts you buy here', n: parts.length, html: pgTable(['Part #', 'Part', '>In stock', '>Cost', '>Price'], parts.slice(0, 300).map(i => ({ attrs: `data-part="${i.id}"`, cells: [`<span class="pg-mono">${esc(i.part_number || '—')}</span>`, `<b>${esc(i.name)}</b>`, i.track_stock ? qtyFmt(i.on_hand) : '—', i.cost != null ? pgM(i.cost) : '—', pgM(i.unit_price)] })), esc(PG('No parts have this vendor yet.'))) },
    { k: 'cores', label: 'Cores', n: cores.length, html: pgTable(['Part', 'Work order', '>Qty', '>Amount'], cores.map(c => ({ cells: [`<b>${esc(c.name)}</b>${c.part_number ? `<small>${esc(c.part_number)}</small>` : ''}`, esc(c.ro_number || '—'), qtyFmt(c.qty), pgM(c.amount)] })), esc(PG('No cores to return.'))) + (cores.length ? `<p><button type="button" class="pg-b" id="pvCores">${esc(PG('Open Cores to mark them returned'))}</button></p>` : '') },
    { k: 'notes', label: 'Notes', html: `<section class="ro-sec"><p>${v.notes ? esc(v.notes) : `<span class="meta">${esc(PG('No notes. Add them with Edit.'))}</span>`}</p></section>` }]);
  panel.innerHTML = ''; panel.appendChild(wrap);
  const $ = x => wrap.querySelector(x);
  $('[data-pgback]').onclick = () => { pg.vend = null; pgVendors(); };
  $('#pvEdit').onclick = () => openVendor(v.id);
  $('#pvNew').onclick = async () => { await pgItems(); openPO(null); const s = document.getElementById('poVendor'); if(s) s.value = String(v.id); };
  pgWirePos(wrap); pgRows(wrap, 'tr[data-part]', r => pcDetail(invState.items.find(i => i.id === Number(r.dataset.part))));
  { const b = $('#pvCores'); if(b) b.onclick = () => { pg.vend = null; invState.tab = 'cores'; refreshInventoryV2(); }; }
  const mark = ids => pgMarkPaid(bills.filter(b => ids.includes(b.id)), v);
  { const b = $('#pvPay'); if(b) b.onclick = () => { const ids = [...wrap.querySelectorAll('.pv-pick:checked')].map(x => Number(x.value)); if(!ids.length){ wrap.querySelector('[data-pgtab="bills"]').click(); relayNotice(PG('Tick the bills you paid first.'), { kind: 'info' }); return; } mark(ids); }; }
  wrap.querySelectorAll('[data-bpay]').forEach(b => b.onclick = () => mark([Number(b.dataset.bpay)]));
  wrap.querySelectorAll('[data-bun]').forEach(b => b.onclick = async () => { if(!(await relayConfirm({ message: PG('Mark this bill as unpaid again?'), confirmText: PG('Mark unpaid') }))) return; const { error } = await sb.rpc('vendor_bills_mark', { p_ids: [Number(b.dataset.bun)], p_state: 'unpaid' }); if(error){ relayFail(error, 'Could not change the bill'); return; } pgVendor(v.id); });
  wrap.querySelectorAll('[data-bphoto]').forEach(b => b.onclick = async () => { const { data, error } = await sb.storage.from('vendor-bills').createSignedUrls([b.dataset.bphoto], 600); const url = !error && data && data[0] && data[0].signedUrl; if(!url){ relayNotice(PG('The photo could not be opened.'), { kind: 'error' }); return; } const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); });
}
function pgMarkPaid(list, v){
  if(!list.length) return;
  const { ov, close } = pgWin('pg-mark', PG('Mark bills paid'), v.name + ' · ' + pgM(list.reduce((t, b) => t + Number(b.total || 0), 0)), `<p class="wo3-sub">${esc(list.map(b => b.bill_number || '#' + b.id).join(', '))}</p><label class="w5-f">${esc(PG('Paid on'))}<input class="w5-in" id="pgPaidOn" type="date" value="${pgToday()}" max="${pgToday()}"></label>
    <label class="w5-f">${esc(PG('How (optional)'))}<input class="w5-in" id="pgPaidHow" maxlength="40" placeholder="${esc(PG('e.g. Check 1042, card'))}"></label><p class="wo3-sub">${esc(PG('This only marks the bill in Relay. It does not send money.'))}</p><p class="form-error" id="pgMarkErr" role="alert"></p>`,
    `<span class="wo3-right"></span><button type="button" class="ghost-btn" data-x>${esc(PG('Cancel'))}</button><button type="button" class="w5-btn is-ok" id="pgMarkGo">✓ ${esc(PG('Mark paid'))}</button>`);
  ov.querySelector('#pgMarkGo').onclick = async () => {
    const b = ov.querySelector('#pgMarkGo'); b.disabled = true;
    const { error } = await sb.rpc('vendor_bills_mark', { p_ids: list.map(x => x.id), p_state: 'paid', p_paid_on: ov.querySelector('#pgPaidOn').value || null, p_method: ov.querySelector('#pgPaidHow').value.trim() || null });
    if(error){ b.disabled = false; ov.querySelector('#pgMarkErr').textContent = friendlyError(error).message; return; }
    close(); recordsToast(PG('Marked paid')); pgVendor(v.id);
  };
}

// ---------------- the chips above the photo parts catalog ----------------
const pgOnWay = () => new Set(invState.pos.filter(p => ['ordered', 'partial'].includes(p.status)).flatMap(p => (p.purchase_order_lines || []).filter(l => Number(l.qty_received) < Number(l.qty_ordered)).map(l => l.item_id)));
const pgHasShelf = i => invState.levels.some(l => l.item_id === i.id && String(l.bin || '').trim());
function pgPartChips(count){
  return PC_FILTERS.map(([k, l]) => { const n = count(k); return k === 'all' || k === pcState.filter || n > 0 ? `<button type="button" class="fd-chip pg-ch${pcState.filter === k ? ' active is-on' : ''}" data-pfilter="${k}">${esc(PG(l))} <b>${n}</b></button>` : ''; }).join('');
}
// v2.77 "Needs you": the jobs that wait in the parts room, each with the button that starts it
function pgNeeds(count){
  if(!pg.cores){ pg.cores = { n: 0 }; sb.rpc('core_list', { p_status: 'owed', p_limit: 1 }).then(({ data }) => { pg.cores = { n: Number(data && data.owed_count || 0) }; if(pg.cores.n && document.getElementById('invFilters')) pcHeader(); }).catch(() => {}); }
  const low = count('low'), neg = count('negative'), co = pg.cores.n, ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const card = (n, c, i, t, s, a, b) => n ? `<div class="pc-need ${c}"><i>${ico(i)}</i><p><b>${esc(PG(t, { n }))}</b><span>${esc(PG(s))}</span></p><button type="button" class="ghost-btn" ${a}>${esc(PG(b))}</button></div>` : '';
  const h = card(low, 'am', '<path d="M3 4h2l2.4 11h10.2L20 7H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>', low === 1 ? '{n} part to order' : '{n} parts to order', 'At or under their minimum', 'data-goinv="reorder"', 'Order now')
    + card(neg, 'rd', '<path d="M8 4h8v3H8zM8 5H5v16h14V5h-3"/><path d="M9 14l2 2 4-4"/>', neg === 1 ? '{n} count looks wrong' : '{n} counts look wrong', 'More was used than you had', 'data-pfilter="negative"', 'Count')
    + card(co, 'vi', '<path d="M9 7L4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-2" transform="translate(0 -3)"/>', co === 1 ? '{n} core to return' : '{n} cores to return', 'Send it back and get your money', 'data-goinv="cores"', 'Return');
  return h ? `<h3 class="pc-h">${esc(PG('Needs you'))}</h3><div class="pc-needs">${h}</div>` : '';
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-goinv]'); if(b){ invState.tab = b.dataset.goinv; refreshInventoryV2(); if(typeof renderNavSubs === 'function') setTimeout(renderNavSubs, 30); } });
