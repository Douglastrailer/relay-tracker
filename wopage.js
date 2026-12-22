// ============================================================
// Relay v2.64 — the work order as a simple page, and fewer pop-ups (Douglas 22 Dec 2026: "work on work order forms again … working
// really confusing, and i want less pop up pages with blur background, we can implement bigshops page view style"; "Yes, build it").
// Plan docs/WORK-ORDER-PAGE-PLAN-2026-12-22.md, pictures design-docs/wo-page/. Shop office only; the mechanic's screen is not touched.
//  - the work order fills the space beside the menu: ← back, one status line, tabs Work · Inspection · Photos & files · Messages ·
//    History. wo3.js / wo5.js / wo6.js still draw every piece with its own buttons and checks; this file puts each piece in ONE place
//    and hides what was there twice;
//  - Send, Print, Record payment, Receipt, Statement … open as a page with ← back instead of a window on a dimmed screen;
//  - questions and messages show next to the button that was pressed. Only permanent deletes and the like still use a window.
// ============================================================
const WP = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
let wp = { job: null, tab: 'work', full: false, search: false, near: null };
const wpOn = () => typeof pgShopSide === 'function' && pgShopSide();
const wpWrap = () => document.querySelector('#roBody .wo3.wp');

const WP_ALLTABS = [['work', 'Work'], ['docs', 'Estimate & invoice'], ['insp', 'Inspection'], ['photos', 'Photos & files'], ['msgs', 'Messages'], ['history', 'History']];
let WP_TABS = WP_ALLTABS;   // without Estimate & invoice for people who do not see money (wpArrange)
const WP_OF = { overview: 'work', diagnosis: 'work', labor: 'work', inspection: 'insp', photos: 'photos', messages: 'msgs', history: 'history' };

// called at the end of wo3Arrange: the pieces go to their tab
function wpArrange(job, ctx){
  if(!wpOn()) return;
  const wrap = document.querySelector('#roBody .wo3'); if(!wrap || wrap.classList.contains('wp')) return;
  if(wp.job !== job.id) wp = Object.assign(wp, { job: job.id, tab: 'work', full: false, search: false });
  wrap.classList.add('wp');
  WP_TABS = WP_ALLTABS.filter(([k]) => k !== 'docs' || (ctx && ctx.billing && typeof wdTab === 'function'));
  const $ = s => wrap.querySelector(s), top = $('.wo3-top'), left = $('.wo3-main'), right = $('.wo3-side'), ttl = $('.wo3-ttl');
  // the top: ← number · name ✎, customer · unit · VIN · labels · warnings
  top.insertAdjacentHTML('afterbegin', `<button type="button" class="pg-back" id="wpBack" aria-label="${esc(WP('Back'))}" title="${esc(WP('Back'))}">←</button>`);
  $('#wpBack').onclick = () => closeRepairOrder();
  const nm = document.createElement('button'); nm.type = 'button'; nm.id = 'wpName'; nm.className = 'wp-name'; $('.wo3-wonum').insertAdjacentElement('afterend', nm);
  const ti = $('#wo3Title'), name = () => { const t = (ti.value || ti.placeholder || '').trim(); nm.innerHTML = `· ${esc(ti.value.trim() || (job.complaint ? t : '') || WP('Name this work order'))}${ti.readOnly ? '' : ' <span aria-hidden="true">✎</span>'}`; };
  name(); ti.addEventListener('change', name);
  nm.disabled = ti.readOnly; nm.onclick = () => { wrap.classList.add('wp-naming'); ti.focus(); if(ti.select) ti.select(); };
  ti.addEventListener('blur', () => setTimeout(() => { if(document.activeElement !== ti) wrap.classList.remove('wp-naming'); }, 200));
  const line = document.createElement('div'); line.className = 'wp-line'; ttl.appendChild(line);
  ['#wo3Chips', '#wo3Flags'].forEach(s => { const e = $(s); if(e) line.appendChild(e); });
  // the tabs
  const nav = document.createElement('div'); nav.className = 'pg-tabs wp-tabs'; nav.setAttribute('role', 'tablist');
  nav.innerHTML = WP_TABS.map(([k, l]) => `<button type="button" role="tab" data-wptab="${k}">${esc(WP(l))}<i class="hidden"></i></button>`).join('');
  $('.wo3-cols').insertAdjacentElement('beforebegin', nav);
  nav.querySelectorAll('[data-wptab]').forEach(b => b.onclick = () => wpTab(b.dataset.wptab));
  const panes = {}; WP_TABS.forEach(([k]) => { const p = document.createElement('div'); p.className = 'wp-pane'; p.dataset.wppane = k; p.setAttribute('role', 'tabpanel'); panes[k] = p; });
  const fold = k => [...wrap.querySelectorAll('.wo3-fold')].find(f => f.dataset.tabs.split(' ').includes(k));
  const flat = (f, pane) => { if(!f) return; f.open = true; f.classList.add('wp-flat'); pane.appendChild(f); };
  const inspCard = $('#wo3InspCard'), sum = $('#woSummary'), time = $('#wo3Time'), folds = $('.wo3-folds');
  if(inspCard) panes.insp.appendChild(inspCard); flat(fold('inspection'), panes.insp);
  flat(fold('photos'), panes.photos); flat(fold('messages'), panes.msgs);
  if(sum) panes.history.appendChild(sum);   // the "this unit was here recently" card is put next to it (shopkit.js)
  if(time) panes.history.appendChild(time); flat(fold('history'), panes.history);
  const more = document.createElement('details'); more.className = 'wo3-fold wp-more'; more.dataset.tabs = ''; more.innerHTML = `<summary><span>${esc(WP('More details'))}</span><small>${esc(WP('diagnosis, cause and correction, warranty, labor time'))}</small></summary><div class="wo3-fold-body"></div>`;
  [fold('overview'), fold('labor')].filter(Boolean).forEach(f => { f.open = true; more.lastElementChild.appendChild(f); });
  if(folds) folds.insertAdjacentElement('beforebegin', more);
  ['#roComplaint', '#roPriority'].forEach(s => { const f = $(s) && $(s).closest('.field'); if(f) f.classList.add('hidden'); });   // the description and the priority are changed at the top; these copies follow them
  [...left.children].forEach(ch => panes.work.appendChild(ch));
  WP_TABS.forEach(([k]) => left.appendChild(panes[k]));
  // the right side: the money card, then ONE card with who, when and which documents
  const det = document.createElement('section'); det.className = 'wo3-card wp-details'; det.setAttribute('aria-label', WP('Details'));
  ['#wo3Assign', '#wo3Status'].forEach(s => { const e = $(s); if(e) det.appendChild(e); });
  right.appendChild(det);
  wpAiMenu(wrap, job); wpSide(job); wpSteps(job); wpTab(wp.tab); wpCounts(job);
  wrap.querySelector('#wo3Flags').addEventListener('click', e => { if(e.target.closest('.wo3-flag:not(.is-bad)')) wpTab('history'); });
}
function wpTab(k){
  const w = wpWrap(); if(!w) return;
  if(!WP_TABS.some(t => t[0] === k)) k = 'work';
  wp.tab = k;
  w.querySelectorAll('[data-wptab]').forEach(b => { const on = b.dataset.wptab === k; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
  w.querySelectorAll('[data-wppane]').forEach(p => p.classList.toggle('hidden', p.dataset.wppane !== k));
  w.classList.toggle('wp-wide', k === 'docs');   // the paper gets the whole width
  if(k === 'docs' && typeof wdTab === 'function') wdTab(roCurrentJob);
}
// showWoTab / wo3ShowFold: "open that part" = its tab
function wpShow(tab){
  const w = wpWrap(); if(!w) return false;
  if(tab === 'billing' && WP_TABS.some(t => t[0] === 'docs')){ if(!(typeof wo3Opening !== 'undefined' && wo3Opening)) wpTab('docs'); return true; }
  if(tab === 'billing' || tab === 'parts'){ wpTab('work'); return true; }
  if(!WP_OF[tab]) return false;
  if(typeof wo3Opening !== 'undefined' && wo3Opening) return true;
  wpTab(WP_OF[tab]);
  if(WP_OF[tab] === 'work'){ const m = w.querySelector('.wp-more'); if(m) m.open = true; const f = [...w.querySelectorAll('.wp-more .wo3-fold')].find(x => x.dataset.tabs.split(' ').includes(tab)); if(f && f.scrollIntoView) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  return true;
}
async function wpCounts(job){
  const n = async (t) => { try { const { count } = await sb.from(t).select('id', { count: 'exact', head: true }).eq('job_id', job.id); return Number(count) || 0; } catch(_){ return 0; } };
  const [p, i] = await Promise.all([n('job_attachments'), n('inspections')]), w = wpWrap(); if(!w || wp.job !== job.id) return;
  [['photos', p], ['insp', i]].forEach(([k, c]) => { const b = w.querySelector(`[data-wptab="${k}"] i`); if(b){ b.textContent = c; b.classList.toggle('hidden', !c); } });
}
// the description's buttons behind one "✦ AI help"; it saves by itself when you leave the box
function wpAiMenu(wrap, job){
  const tools = wrap.querySelector('.w5-dtools'); if(!tools) return;
  const d = document.createElement('details'); d.className = 'row-more wp-ai'; d.innerHTML = `<summary>✦ ${esc(WP('AI help'))}</summary><div class="row-menu"></div>`;
  const m = d.querySelector('.row-menu'); ['#w5DRw', '#w5DSvc', '#w5Suggest', '#w5DInv'].forEach(s => { const b = wrap.querySelector(s); if(b){ b.classList.add('text-btn'); m.appendChild(b); } });
  m.addEventListener('click', e => { if(e.target.closest('button')) setTimeout(() => { d.open = false; }, 0); });
  tools.appendChild(d);
}
// after wo3Steps: the step you are on opens Relay's exact statuses (they had their own list and a progress bar before)
function wpSteps(job){
  if(!wpWrap()) return;
  const now = document.querySelector('#wo3Steps .wo3-st.is-now'); if(!now) return;
  const locked = ['invoiced', 'paid', 'cancelled'].includes(job.status), exact = WP(statusLabel(job.status));
  const same = exact.toLowerCase() === now.textContent.trim().toLowerCase();
  if(!now.querySelector('small')) now.insertAdjacentHTML('beforeend', `${same ? '' : `<small>${esc(exact)}</small>`}${locked ? '' : ' <span aria-hidden="true">▾</span>'}`);
  if(locked) return;
  now.disabled = false; now.title = WP('Change the exact status'); now.dataset.w5open = '1';
  now.onclick = () => {
    const opts = STATUS_ORDER.filter(s => !['invoiced', 'paid', 'cancelled'].includes(s) && !(job.job_type === 'inshop' && ['en_route', 'on_site'].includes(s)));
    const pop = w5Pop(document.getElementById('wo3Steps'), `<div class="w5-pop-h">${esc(WP('Exact status'))}</div><div class="w5-list">${opts.map(s => `<button type="button" class="w5-row${s === job.status ? ' on' : ''}" data-wpst="${s}"><b>${esc(WP(statusLabel(s)))}</b></button>`).join('')}</div>`, 'is-list wp-stpop');
    pop.style.left = Math.max(0, now.offsetLeft) + 'px';
    pop.querySelectorAll('[data-wpst]').forEach(b => b.onclick = () => { w5Close(); if(b.dataset.wpst !== job.status) roSetStatus(job, b.dataset.wpst); });
  };
}
// the details card: technician and priority are changed right there; the due date comes next to them
async function wpSide(job){
  const w = wpWrap(), as = document.getElementById('wo3Assign'); if(!w || !as) return;
  const due = document.getElementById('w5Due'), dr = due && due.closest('.wo3-row, .w5-due, div'); if(dr && !as.contains(dr)) as.appendChild(dr);
  if(as.dataset.wp || ['invoiced', 'paid', 'cancelled'].includes(job.status)) return;
  as.dataset.wp = '1';
  const rows = [...as.querySelectorAll('.wo3-row')], find = t => rows.find(r => r.firstElementChild && r.firstElementChild.textContent.trim() === WP(t));
  const save = async (sel, row, ok) => { sel.disabled = true; const { error } = await sb.from('jobs').update(Object.assign({ updated_at: new Date().toISOString() }, row)).eq('id', job.id); sel.disabled = false;
    if(error){ relayFail(error, 'Could not save'); return false; } Object.assign(job, row); { const p = document.getElementById('roPriority'); if(p && row.priority) p.value = row.priority; } if(typeof notifyKick === 'function') notifyKick(); recordsToast(WP(ok)); if(typeof refreshCurrentView === 'function') refreshCurrentView(); return true; };
  let pr = find('Priority');
  if(!pr){ as.insertAdjacentHTML('beforeend', `<div class="wo3-row"><span>${esc(WP('Priority'))}</span><span></span></div>`); pr = as.lastElementChild; }
  pr.lastElementChild.innerHTML = `<select class="wp-sel" id="wpPrio" aria-label="${esc(WP('Priority'))}">${Object.keys(PRIORITY_LABELS).map(k => `<option value="${k}"${(job.priority || 'normal') === k ? ' selected' : ''}>${esc(WP(PRIORITY_LABELS[k]))}</option>`).join('')}</select>`;
  pr.querySelector('select').onchange = async e => { const was = job.priority; if(!(await save(e.target, { priority: e.target.value }, 'Priority changed'))) e.target.value = was || 'normal'; };
  const tr = find('Technician'); if(!tr) return;
  const team = (await w5Team(job)).filter(p => p.role === 'mechanic'); if(!tr.isConnected) return;
  tr.lastElementChild.innerHTML = `<select class="wp-sel" id="wpTech" aria-label="${esc(WP('Technician'))}"><option value="">${esc(WP('Choose'))}</option>${team.map(p => `<option value="${esc(p.id)}"${job.mechanic_id === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
  tr.querySelector('select').onchange = async e => { if(!e.target.value){ e.target.value = job.mechanic_id || ''; return; } const row = { mechanic_id: e.target.value }; if(job.status === 'new') row.status = 'assigned';
    if(await save(e.target, row, 'Technician changed')) openRepairOrder(job.id); else e.target.value = job.mechanic_id || ''; };
}
// after the money card is drawn: only what counts is shown; "✎ Discount, tax, supplies, EPA" opens the rest
function wpMoney(){
  const w = wpWrap(), brk = document.querySelector('#wo3Money .wo3-break'); if(!w || !brk) return;
  brk.querySelectorAll('.wo3-row').forEach(r => { const v = r.lastElementChild ? r.lastElementChild.textContent.replace(/[^\d.]/g, '') : ''; r.classList.toggle('wp-zero', Number(v) === 0 && !r.classList.contains('is-total')); });
  const old = document.getElementById('wpMoneyEdit'); if(old) old.remove();
  brk.classList.toggle('wp-full', wp.full);
  if(!brk.querySelector('.w6-pen, #w6Tax')) return;
  brk.insertAdjacentHTML('afterend', `<button type="button" class="wo3-lnk wp-medit${brk.classList.contains('hidden') ? ' hidden' : ''}" id="wpMoneyEdit">${esc(WP(wp.full ? 'Done' : '✎ Discount, tax, supplies, EPA'))}</button>`);
  document.getElementById('wpMoneyEdit').onclick = () => { wp.full = !wp.full; wpMoney(); };
}
// after the services are drawn: + Labor, + Part, the rest behind + More; the search opens with Templates
function wpServices(){
  const w = wpWrap(), work = document.getElementById('wo3Work'); if(!w || !work) return;
  work.querySelectorAll('.wo3-chiprow').forEach(row => {
    if(row.querySelector('.wp-addmore')) return;
    const rest = [...row.querySelectorAll('[data-wo3add]')].filter(b => !['labor', 'part'].includes(b.dataset.wo3add)); if(!rest.length) return;
    const d = document.createElement('details'); d.className = 'row-more wp-addmore'; d.innerHTML = `<summary class="wo3-add">+ ${esc(WP('More'))}</summary><div class="row-menu"></div>`;
    rest.forEach(b => d.lastElementChild.appendChild(b)); row.appendChild(d);
  });
  work.classList.toggle('wp-few', (wo3W && wo3W.svcs.length || 0) < 3); work.classList.toggle('wp-one', (wo3W && wo3W.svcs.length || 0) < 2);
  work.classList.toggle('wp-search', wp.search);
  const sv = work.querySelector('.wo3-svbar'); if(sv && !sv.querySelector('.wo3-h')) sv.insertAdjacentHTML('afterbegin', `<span class="wo3-h">${esc(WP('Services'))}</span>`);
  const tpl = document.getElementById('wo3Tpl'), s = document.getElementById('wo3SvcSearch');
  if(tpl && !tpl.dataset.wp){ tpl.dataset.wp = '1'; const open = tpl.onclick; tpl.onclick = e => { wp.search = !wp.search; work.classList.toggle('wp-search', wp.search); if(wp.search){ if(open) open.call(tpl, e); if(s) s.focus(); } else if(typeof wo3TplHide === 'function') wo3TplHide(); }; }
}
// the ⋯ menu also has what the tiles at the bottom did
function wpMoreMenu(menu, more){
  if(!wpWrap() || !menu) return;
  [['edit', 'Change customer, unit or technician'], ['pos', 'Purchase orders'], ['inv', 'Parts & inventory'], ['profit', 'Profit'], ['audit', 'History']].reverse().forEach(([k, l]) => { const t = document.querySelector(`#w6Tiles [data-w6tile="${k}"]`); if(!t) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.dataset.wpmenu = k; b.textContent = WP(l); b.onclick = () => { more.open = false; t.click(); }; menu.prepend(b); });
}
// one menu open at a time; a click elsewhere closes it
document.addEventListener('click', e => { if(!wpWrap()) return; document.querySelectorAll('.wp details.row-more[open]').forEach(d => { if(!d.contains(e.target)) d.open = false; }); });

// ---------------- windows become pages ----------------
const WP_SMALL = '.w6-why, .pg-mark, .w5-tpl, .w6-profit';   // small ones sit next to the button instead
function wpView(ov){
  if(!wpOn() || !ov.matches || !ov.matches('.wo3-modal, .sd-modal') || ov.classList.contains('wp-view') || ov.classList.contains('wp-near')) return;
  pgGeometry();
  const card = ov.firstElementChild; if(!card) return;
  if(ov.matches(WP_SMALL) || ov.querySelector(WP_SMALL)){ ov.classList.add('wp-near'); wpNearPlace(card); return; }
  ov.classList.add('wp-view'); ov.removeAttribute('aria-modal');
  const fs = document.getElementById('formSheet'), insp = document.getElementById('inspModal');
  ov.style.zIndex = fs && !fs.classList.contains('hidden') ? 2950 : insp && !insp.classList.contains('hidden') ? 1210 : 899;
  const x = ov.querySelector('[data-x], [data-sdx]'), head = x && x.parentElement;
  if(x && head && !head.querySelector('.pg-back')){ const b = document.createElement('button'); b.type = 'button'; b.className = 'pg-back'; b.innerHTML = '←'; b.setAttribute('aria-label', WP('Back')); b.title = WP('Back'); b.onclick = () => x.click(); head.prepend(b); x.classList.add('wp-x'); }
  ov.addEventListener('click', e => { if(e.target === ov) e.stopImmediatePropagation(); }, true);   // an empty spot on a page does not close it
}
if(typeof MutationObserver !== 'undefined') new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => { if(n.nodeType === 1) wpView(n); }))).observe(document.body, { childList: true });

// ---------------- questions and messages next to the button ----------------
document.addEventListener('click', e => { const t = e.target && e.target.closest ? e.target.closest('button, a, summary, select, input, tr, [role="button"], .wo3-st') : null;
  if(t && !t.closest('.relay-dlg-backdrop')) wp.near = { el: t, r: t.getBoundingClientRect(), at: Date.now() }; }, true);
function wpNearRect(){ const n = wp.near; if(!n || Date.now() - n.at > 60000) return null; const r = n.el.isConnected ? n.el.getBoundingClientRect() : n.r; return r.width && r.bottom > 0 && r.top < innerHeight ? r : (n.r.width ? n.r : null); }
function wpNearPlace(card){
  const r = wpNearRect(), W = innerWidth, H = innerHeight, w = Math.min(card.offsetWidth || 380, W - 24), h = card.offsetHeight || 200;
  let left = (W - w) / 2, top = Math.max(70, H * .16);
  if(r && W > 760){ left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), W - w - 12); top = r.bottom + 8 + h <= H - 8 ? r.bottom + 8 : r.top - h - 8 >= 8 ? r.top - h - 8 : Math.max(8, Math.min(H - h - 8, r.top)); }
  card.style.position = 'fixed'; card.style.left = Math.round(left) + 'px'; card.style.top = Math.round(top) + 'px'; card.style.margin = '0';
}
// ui-dialogs.js calls it for a question / message it has just shown; danger ones keep the window in the middle
function wpDialog(wrap, opts){
  if(!wpOn() || (opts && opts.danger)) return;
  const card = wrap.querySelector('.relay-dlg'); if(!card) return;
  wrap.classList.add('wp-near'); wpNearPlace(card);
  const no = wrap.querySelector('.relay-dlg-no, .relay-dlg-ok');
  setTimeout(() => { const out = e => { if(!wrap.isConnected){ document.removeEventListener('mousedown', out, true); return; } if(!card.contains(e.target)){ document.removeEventListener('mousedown', out, true); no.click(); } }; document.addEventListener('mousedown', out, true); }, 0);   // a click elsewhere = Cancel
}

// ---------------- the menu leaves a page (and asks once when a form has something typed in it) ----------------
document.addEventListener('input', e => { const f = e.target.closest && e.target.closest('#formSheet, #estModal'); if(f) f.dataset.wpDirty = '1'; }, true);
// the forms on screen that the menu would leave: an edit form, or the invoice editor with something typed in it
const wpTyping = () => [['formSheet', () => closeFormSheet()], ['estModal', () => closeEstimateEditor()]].filter(([id]) => { const o = document.getElementById(id); return o && !o.classList.contains('hidden') && (id === 'formSheet' || o.dataset.wpDirty === '1'); });
async function wpLeave(link){
  const open = wpTyping();
  if(open.some(([id]) => document.getElementById(id).dataset.wpDirty === '1') && !(await relayConfirm({ title: WP('Leave this form?'), message: WP('What you typed is not saved.'), confirmText: WP('Leave'), cancelText: WP('Stay') }))) return;
  window.__pgLeaving = true; open.forEach(([id, close]) => { delete document.getElementById(id).dataset.wpDirty; close(); }); window.__pgLeaving = false;
  link.dataset.wpGo = '1'; link.click(); delete link.dataset.wpGo;
}
document.addEventListener('click', e => {
  const l = wpOn() && e.target.closest ? e.target.closest('#shopView .dash-tab, .nav-sub, .nav-fly-item, [data-navgroup]') : null; if(!l || l.dataset.wpGo || !wpTyping().length) return;
  e.preventDefault(); e.stopImmediatePropagation(); wpLeave(l);
}, true);
// the invoice editor closed on top of a work order: show what changed
function wpAfterEditor(){ const ro = document.getElementById('roModal'); if(!window.__pgLeaving && wpOn() && ro && !ro.classList.contains('hidden') && roCurrentJob) openRepairOrder(roCurrentJob.id); }
