// ============================================================
// Relay v2.55 — the Overview as a morning page (Douglas, 19 Dec 2026, after the Shopmonkey/Fullbay review: "remove the board from
// overview and add dashboard tiles from shopmonkey and maybe some statistics shops need everyday before starting the job";
// mock-up design-docs/mockups/overview-morning.html → "Yes, build it").
//  - The shop board is no longer shown here (it stays on Work orders; "Open the board" goes there). Its code still runs, hidden.
//  - "How the shop is doing": six Shopmonkey-style tiles for Today / This week / This month, each against the same stretch before.
//  - "Before you start today": Team today, Today's schedule, Shop floor, Waiting on someone, Parts, Money.
// Reads existing tables and functions only (no database change); the database rules decide what each person sees.
// ============================================================
const OV = { busy: false, last: 0, active: [] };
const OV_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const OV_DAY_H = 8;   // a technician's day, for the booked-hours bar
const ovCan = k => typeof can !== 'function' || can(k);
const ovMoney = n => '$' + Math.round(Number(n || 0)).toLocaleString('en-US');
const ovMoney2 = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ovIco = {
  dollar: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pct: '<path d="M19 5L5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>', alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', truck: '<path d="M2 6h12v10H2zM14 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>', box: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>'
};
const ovSvg = k => `<svg class="ov-i" viewBox="0 0 24 24" aria-hidden="true">${ovIco[k]}</svg>`;
const ovPanel = () => document.getElementById('shop-overview');
function ovGo(target, group){
  if(group){ const g = document.getElementById('woFilterGroup'); if(g) g.value = group; }
  if(typeof insOpen === 'function') insOpen(target); else if(typeof goToPanel === 'function') goToPanel(target);
  if(target === 'shop-jobs' && typeof renderWorkOrdersList === 'function') renderWorkOrdersList();
}

// the page frame, once: greeting, the tiles' place, the morning cards' place; the old Today tiles, How it's going and the board are hidden
function ovMount(){
  const panel = ovPanel(); if(!panel) return null;
  let box = document.getElementById('ovBox');
  if(box) return box;
  panel.classList.add('ov-on');
  const board = document.getElementById('shopKanbanBoard'); const bsec = board && board.closest('.section'); if(bsec) bsec.classList.add('ov-hidden');
  ['todayTiles', 'shopStats'].forEach(id => { const e = document.getElementById(id); if(e) e.classList.add('ov-hidden'); });
  const head = panel.querySelector('.today-head'); if(head) head.classList.add('ov-hidden');
  box = document.createElement('div'); box.id = 'ovBox'; box.className = 'ov';
  const period = typeof INS === 'object' ? INS.period : 'month';
  box.innerHTML = `<div class="ov-top"><div><h2 class="ov-hello" id="ovHello"></h2><p class="ov-date" id="ovDate"></p></div>
      <button type="button" class="ov-btn" id="ovBoard">${esc(OV_T('Open the board'))} →</button></div>
    <div class="ov-h"><h3>${esc(OV_T('How the shop is doing'))}</h3><small id="ovVs"></small>
      <div class="ov-range" role="group" aria-label="${esc(OV_T('Period'))}">${[['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(([k, l]) =>
        `<button type="button" class="ov-rb${period === k ? ' on' : ''}" data-ovp="${k}" aria-pressed="${period === k}">${esc(OV_T(l))}</button>`).join('')}</div></div>
    <div class="ov-tiles" id="ovTiles"></div>
    <div class="ov-h"><h3>${esc(OV_T('Before you start today'))}</h3><small>${esc(OV_T('what the shop needs to know this morning'))}</small></div>
    <div class="ov-grid" id="ovGrid"></div>`;
  const anchor = head || document.getElementById('todayTiles');
  if(anchor) anchor.insertAdjacentElement('beforebegin', box); else panel.prepend(box);
  box.querySelector('#ovBoard').onclick = () => ovGo('shop-jobs');
  box.querySelectorAll('[data-ovp]').forEach(b => b.onclick = () => {
    if(typeof INS === 'object'){ INS.period = b.dataset.ovp; try { localStorage.setItem('relay_ins_period', INS.period); } catch(e){} }
    box.querySelectorAll('[data-ovp]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    ovLoadTiles(b.dataset.ovp);
  });
  return box;
}

function ovHello(){
  const h = new Date().getHours(), name = String((typeof session === 'object' && session && session.name) || '').trim().split(/\s+/)[0];
  const g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const el = document.getElementById('ovHello'); if(el) el.textContent = name ? OV_T(g + ', {name}', { name }) : OV_T(g);
  const d = document.getElementById('ovDate');
  if(d) d.textContent = new Date().toLocaleDateString(typeof relayLangLocale === 'function' ? relayLangLocale() : undefined, { weekday: 'long', month: 'long', day: 'numeric' })
    + ' · ' + new Date().toLocaleTimeString(typeof relayLangLocale === 'function' ? relayLangLocale() : undefined, { hour: 'numeric', minute: '2-digit' });
}

// ---------- How the shop is doing ----------
function ovChange(cur, prev, isPts){
  if(cur == null || prev == null || (!prev && !cur)) return '';
  if(isPts){ const d = Math.round(cur - prev); return d ? `<span class="${d > 0 ? 'ov-up' : 'ov-dn'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)} ${esc(OV_T('pts'))}</span>` : ''; }
  if(!prev) return `<span class="ov-up">▲ ${esc(OV_T('new'))}</span>`;
  const p = Math.round((cur - prev) / Math.abs(prev) * 100);
  return p ? `<span class="${p > 0 ? 'ov-up' : 'ov-dn'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%</span>` : `<span class="ov-flat">= 0%</span>`;
}
function ovTile(key, ico, label, value, sub, go){
  return `<button type="button" class="ov-tile" data-ovtile="${key}"${go ? ` data-ovgo="${go}"` : ''}><span class="ov-l">${ovSvg(ico)}${esc(OV_T(label))}</span><b>${esc(value)}</b><span class="ov-d">${sub}</span></button>`;
}
async function ovLoadTiles(period){
  const box = document.getElementById('ovTiles'); if(!box || typeof session !== 'object' || !session || !session.orgId) return;
  period = period || (typeof INS === 'object' ? INS.period : 'month');
  const r = typeof insRange === 'function' ? insRange(period) : null; if(!r) return;
  const vsWord = { today: 'vs yesterday', week: 'vs last week', month: 'vs last month' }[period];
  const vsEl = document.getElementById('ovVs'); if(vsEl) vsEl.textContent = OV_T('compared with the same stretch before');
  const billing = ovCan('billing'), reports = ovCan('analytics');
  const day = typeof insDay === 'function' ? insDay : (d => d.toISOString().slice(0, 10));
  const [invs, ests, unpaid, pCur, pPrev] = await Promise.all([
    billing ? sb.from('invoices').select('total, created_at').eq('org_id', session.orgId).eq('kind', 'invoice').not('status', 'in', '(draft,void)').gte('created_at', r.ps.toISOString()).limit(5000) : Promise.resolve({ data: null }),
    billing ? sb.from('invoices').select('status, created_at').eq('org_id', session.orgId).eq('kind', 'estimate').in('status', ['sent', 'approved', 'declined', 'converted', 'changes_requested']).gte('created_at', r.ps.toISOString()).limit(5000) : Promise.resolve({ data: null }),
    billing ? sb.from('invoices').select('total, amount_paid, credited_amount, written_off_amount, due_date').eq('org_id', session.orgId).eq('kind', 'invoice').in('status', ['unpaid', 'sent']).limit(5000) : Promise.resolve({ data: null }),
    reports ? sb.rpc('job_profit', { p_from: r.s.toISOString(), p_to: r.e.toISOString() }) : Promise.resolve({ data: null }),
    reports ? sb.rpc('job_profit', { p_from: r.ps.toISOString(), p_to: r.pe.toISOString() }) : Promise.resolve({ data: null })
  ]);
  if(typeof INS === 'object' && period !== INS.period) return;   // another period was clicked meanwhile
  const inCur = t => { const d = new Date(t); return d >= r.s && d <= r.e; }, inPrev = t => { const d = new Date(t); return d >= r.ps && d <= r.pe; };
  const sum = (a, k) => a.reduce((s, x) => s + Number(x[k] || 0), 0);
  const vs = ' ' + esc(OV_T(vsWord));
  let html = '';
  if(billing){
    const I = invs.data || [], iCur = I.filter(x => inCur(x.created_at)), iPrev = I.filter(x => inPrev(x.created_at));
    const sCur = sum(iCur, 'total'), sPrev = sum(iPrev, 'total');
    html += ovTile('sales', 'dollar', 'Sales', ovMoney(sCur), ovChange(sCur, sPrev) + vs, 'shop-invoices');
    const P = s => (s && s.data && s.data.summary) || null, a = P(pCur), b = P(pPrev);
    if(reports && a){
      html += ovTile('profit', 'chart', 'Gross profit', ovMoney(a.profit), [ovChange(Number(a.profit || 0), b ? Number(b.profit || 0) : null), a.margin_pct != null ? esc(OV_T('{p}% margin', { p: Math.round(a.margin_pct) })) : ''].filter(Boolean).join(' · '), 'shop-analytics');
    }
    const aCur = iCur.length ? sCur / iCur.length : 0, aPrev = iPrev.length ? sPrev / iPrev.length : 0;
    html += ovTile('avg', 'doc', 'Average invoice', ovMoney(aCur), ovChange(aCur, aPrev) + vs, 'shop-invoices');
    if(reports && a){
      const h = Number(a.billed_h || 0), pph = h ? Number(a.profit || 0) / h : null;
      html += ovTile('hours', 'clock', 'Hours billed', String(Math.round(h * 10) / 10), [ovChange(h, b ? Number(b.billed_h || 0) : null), pph != null ? esc(OV_T('{m} profit / hr', { m: ovMoney(pph) })) : ''].filter(Boolean).join(' · '), 'shop-analytics');
    }
    const E = ests.data || [], ok = e => ['approved', 'converted'].includes(e.status);
    const eCur = E.filter(x => inCur(x.created_at)), ePrev = E.filter(x => inPrev(x.created_at));
    const rCur = eCur.length ? eCur.filter(ok).length / eCur.length * 100 : null, rPrev = ePrev.length ? ePrev.filter(ok).length / ePrev.length * 100 : null;
    html += ovTile('approved', 'pct', 'Estimates approved', rCur == null ? '—' : Math.round(rCur) + '%', [rCur != null && rPrev != null ? ovChange(rCur, rPrev, true) : '', esc(OV_T('{a} of {n}', { a: eCur.filter(ok).length, n: eCur.length }))].filter(Boolean).join(' · '), 'shop-invoices');
    const today = day(new Date()), bal = x => Math.max(0, Number(x.total || 0) - Number(x.amount_paid || 0) - Number(x.credited_amount || 0) - Number(x.written_off_amount || 0));
    const U = unpaid.data || [], over = U.filter(x => x.due_date && x.due_date < today);
    html += ovTile('unpaid', 'alert', 'Unpaid', ovMoney(U.reduce((s, x) => s + bal(x), 0)), over.length ? `<span class="ov-dn">${esc(OV_T('{m} overdue', { m: ovMoney(over.reduce((s, x) => s + bal(x), 0)) }))}</span> · ${esc(OV_T(over.length === 1 ? '{n} invoice' : '{n} invoices', { n: over.length }))}` : esc(OV_T('nothing overdue')), 'shop-pastdue');
  } else {
    const A = OV.active || [];
    html += ovTile('open', 'doc', 'Open work orders', String(A.length), '', 'shop-jobs') + ovTile('inshop', 'truck', 'Vehicles in shop', String(A.filter(j => j.job_type === 'inshop').length), '', 'shop-jobs');
  }
  box.innerHTML = html;
  box.querySelectorAll('[data-ovgo]').forEach(b => b.onclick = () => ovGo(b.dataset.ovgo));
}

// ---------- Before you start today ----------
const ovRow = (main, sub, right, go) => `<${go ? `button type="button" data-ovgo="${go}"` : 'div'} class="ov-row"><span class="ov-m"><b>${main}</b>${sub ? `<small>${sub}</small>` : ''}</span>${right ? `<span class="ov-r">${right}</span>` : ''}</${go ? 'button' : 'div'}>`;
const ovPill = (t, c) => `<span class="ov-pill ov-p-${c}">${esc(OV_T(t))}</span>`;
const ovCard = (key, ico, title, extra, body) => `<section class="ov-card" data-ovcard="${key}"><h4>${ovSvg(ico)}${esc(OV_T(title))}${extra || ''}</h4>${body}</section>`;
const ovEmpty = t => `<p class="ov-empty">${esc(OV_T(t))}</p>`;
const ovInitials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const OV_COLORS = ['#6366F1', '#0EA5E9', '#F97316', '#14B8A6', '#A855F7', '#E11D48', '#64748B'];
const ovTime = d => new Date(d).toLocaleTimeString(typeof relayLangLocale === 'function' ? relayLangLocale() : undefined, { hour: 'numeric', minute: '2-digit' });

async function ovLoadCards(){
  const grid = document.getElementById('ovGrid'); if(!grid || typeof session !== 'object' || !session || !session.orgId) return;
  const org = session.orgId, A = OV.active || [], ids = A.map(j => j.id);
  const billing = ovCan('billing'), parts = ovCan('inventory');
  const mid = new Date(); mid.setHours(0, 0, 0, 0); const end = new Date(mid); end.setDate(end.getDate() + 1); const yday = new Date(mid); yday.setDate(yday.getDate() - 1);
  const day = typeof insDay === 'function' ? insDay : (d => d.toISOString().slice(0, 10)), today = day(new Date());
  const q = (p) => p.then(x => x, () => ({ data: null }));
  const [mechs, clock, appts, docs, bays, jobBays, est, reqs, low, pos, ready, yInv, yPay, over, due] = await Promise.all([
    q(sb.from('profiles').select('id, name, role, active').eq('org_id', org).eq('role', 'mechanic').eq('active', true).order('name')),
    q(sb.from('time_clock').select('profile_id, clock_in, clock_out').eq('org_id', org).gte('clock_in', yday.toISOString()).order('clock_in')),
    q(sb.from('appointments').select('id, starts_at, customer_name, unit_label, reason, status').eq('org_id', org).gte('starts_at', mid.toISOString()).lt('starts_at', end.toISOString()).neq('status', 'cancelled').order('starts_at')),
    ids.length ? q(sb.from('invoices').select('id, job_id, kind, status').in('job_id', ids).neq('status', 'void')) : Promise.resolve({ data: [] }),
    q(sb.from('shop_bays').select('id, name, position, active').eq('org_id', org).eq('active', true).order('position')),
    ids.length ? q(sb.from('jobs').select('id, bay_id').in('id', ids)) : Promise.resolve({ data: [] }),
    billing ? q(sb.from('invoices').select('total, sent_at, created_at').eq('org_id', org).eq('kind', 'estimate').eq('status', 'sent')) : Promise.resolve({ data: null }),
    q(sb.from('work_requests').select('id, company_name, customer_name, created_at, status').eq('org_id', org).eq('status', 'pending').order('created_at', { ascending: false }).limit(50)),
    parts ? q(sb.from('stock_on_hand').select('item_id, name, on_hand, min_qty, low').eq('org_id', org).eq('low', true).limit(50)) : Promise.resolve({ data: null }),
    parts ? q(sb.from('purchase_orders').select('id, po_number, status, expected_at, vendors(name)').eq('org_id', org).in('status', ['ordered', 'partial']).lte('expected_at', today).order('expected_at')) : Promise.resolve({ data: null }),
    q(sb.from('jobs').select('id, job_type', { count: 'exact' }).eq('org_id', org).eq('status', 'complete').limit(500)),
    billing ? q(sb.from('invoices').select('total').eq('org_id', org).eq('kind', 'invoice').not('status', 'in', '(draft,void)').gte('created_at', yday.toISOString()).lt('created_at', mid.toISOString())) : Promise.resolve({ data: null }),
    billing ? q(sb.from('payments').select('amount, kind').eq('kind', 'payment').eq('paid_on', day(yday))) : Promise.resolve({ data: null }),
    billing ? q(sb.from('invoices').select('id, doc_number, customer_name, total, amount_paid, credited_amount, written_off_amount, due_date').eq('org_id', org).eq('kind', 'invoice').in('status', ['unpaid', 'sent']).lt('due_date', today).order('due_date').limit(50)) : Promise.resolve({ data: null }),
    q(sb.rpc('due_list'))
  ]);
  // booked hours per technician: the labor lines not finished yet on the open work orders' documents
  const docIds = (docs.data || []).map(d => d.id);
  const items = docIds.length ? await q(sb.from('invoice_items').select('invoice_id, item_type, quantity, line_status').in('invoice_id', docIds).eq('item_type', 'labor')) : { data: [] };
  const docJob = {}; (docs.data || []).forEach(d => { docJob[d.id] = d.job_id; });
  const jobHours = {}; (items.data || []).forEach(it => { if(it.line_status === 'complete') return; const j = docJob[it.invoice_id]; if(j != null) jobHours[j] = (jobHours[j] || 0) + Number(it.quantity || 0); });
  const cards = [];

  // 1. Team today
  const M = mechs.data || [], C = clock.data || [];
  const inNow = id => C.filter(c => c.profile_id === id && !c.clock_out).pop(), inToday = id => C.find(c => c.profile_id === id && new Date(c.clock_in) >= mid);
  const nIn = M.filter(m => inNow(m.id)).length;
  cards.push(ovCard('team', 'users', 'Team today', M.length ? ovPill(OV_T('{a} of {n} clocked in', { a: nIn, n: M.length }), nIn ? 'green' : 'grey') : '',
    M.length ? M.map((m, i) => {
      const mine = A.filter(j => j.mechanic_id === m.id), h = mine.reduce((s, j) => s + (jobHours[j.id] || 0), 0), now = inNow(m.id), first = inToday(m.id);
      const road = mine.length && mine.every(j => j.job_type === 'mobile');
      const pct = Math.min(100, Math.round(h / OV_DAY_H * 100));
      const who = esc(m.name) + ' · ' + esc(now ? OV_T('in since {t}', { t: ovTime((first || now).clock_in) }) : first ? OV_T('clocked out') : OV_T('not clocked in'));
      const what = esc(OV_T(road ? (mine.length === 1 ? '{n} roadside call' : '{n} roadside calls') : (mine.length === 1 ? '{n} job' : '{n} jobs'), { n: mine.length })) + ' · ' + esc(OV_T('{h} of {d} h booked', { h: Math.round(h * 10) / 10, d: OV_DAY_H }));
      return `<div class="ov-row ov-tech"><span class="ov-av${now ? ' in' : ' off'}" style="background:${OV_COLORS[i % OV_COLORS.length]}">${esc(ovInitials(m.name))}</span><span class="ov-m"><b>${who}</b><small>${what}</small><span class="ov-load"><i class="${h > OV_DAY_H ? 'over' : ''}" style="width:${pct}%"></i></span></span></div>`;
    }).join('') : ovEmpty('No technicians on the team yet.')));

  // 2. Today's schedule
  const AP = appts.data || [], road = A.filter(j => j.job_type === 'mobile' && j.status === 'new');
  cards.push(ovCard('schedule', 'cal', "Today's schedule", `<button type="button" class="ov-link" data-ovgo="shop-schedule">${esc(OV_T('Schedule'))} →</button>`,
    (AP.map(a => `<div class="ov-row"><span class="ov-time">${esc(ovTime(a.starts_at))}</span><span class="ov-m"><b>${esc(a.customer_name)}${a.unit_label ? ' · ' + esc(a.unit_label) : ''}</b><small>${esc(a.reason || '')}</small></span><span class="ov-r">${
      a.status === 'checked_in' ? ovPill('Checked in', 'green') : a.status === 'converted' ? ovPill('Work order', 'teal') : a.status === 'no_show' ? ovPill('No show', 'red') : ovPill('Booked', 'grey')}</span></div>`).join('')
    + road.map(j => `<button type="button" class="ov-row j-open-ro" data-job="${j.id}"><span class="ov-time ov-now">${esc(OV_T('Now'))}</span><span class="ov-m"><b>${esc(OV_T('Roadside'))} · ${esc(j.vehicle || '')}</b><small>${esc(j.customer || '')}${j.complaint ? ' · ' + esc(j.complaint) : ''}</small></span><span class="ov-r">${ovPill('Waiting', 'red')}</span></button>`).join(''))
    || ovEmpty('Nothing booked for today.')));

  // 3. Shop floor
  const inShop = A.filter(j => j.job_type === 'inshop'), readyN = (ready.data || []).filter(j => j.job_type === 'inshop').length, partsN = A.filter(j => j.status === 'waiting_parts').length;
  const B = bays.data || [], bayOf = {}; (jobBays.data || []).forEach(j => { if(j.bay_id != null) bayOf[j.bay_id] = A.find(x => x.id === j.id); });
  cards.push(ovCard('floor', 'truck', 'Shop floor', `<button type="button" class="ov-link" data-ovgo="shop-jobs">${esc(OV_T('Work orders'))} →</button>`,
    `<div class="ov-big"><button type="button" class="ov-bigb" data-ovgo="shop-jobs" data-ovgroup="inshop"><b>${inShop.length}</b><small>${esc(OV_T('vehicles in shop'))}</small></button>`
    + `<button type="button" class="ov-bigb" data-ovgo="shop-jobs" data-ovgroup="toinvoice"><b>${readyN}</b><small>${esc(OV_T('ready for pickup'))}</small></button>`
    + `<button type="button" class="ov-bigb" data-ovgo="shop-jobs" data-ovgroup="waiting"><b>${partsN}</b><small>${esc(OV_T('waiting for parts'))}</small></button></div>`
    + (B.length ? `<div class="ov-bays">${B.map(b => { const j = bayOf[b.id];
        return `<span class="ov-bay${j ? (j.status === 'waiting_parts' ? ' wait' : ' use') : ''}"${j ? ` title="${esc(j.vehicle || '')}"` : ''}>${esc(b.name)}<br>${esc(j ? (j.status === 'waiting_parts' ? OV_T('parts') : (j.vehicle || '').slice(0, 10)) : OV_T('free'))}</span>`; }).join('')}</div>` : '')));

  // 4. Waiting on someone
  const E = est.data || [], unassigned = A.filter(j => !j.mechanic_id), R = reqs.data || [];
  const oldest = E.reduce((m, e) => { const t = new Date(e.sent_at || e.created_at).getTime(); return t < m ? t : m; }, Infinity);
  const POd = pos.data || [];
  const w = [];
  if(billing && E.length) w.push(ovRow(esc(OV_T(E.length === 1 ? '{n} estimate waiting for approval' : '{n} estimates waiting for approval', { n: E.length })), esc(OV_T('oldest sent {d} days ago', { d: Math.max(0, Math.floor((Date.now() - oldest) / 864e5)) })), esc(ovMoney(E.reduce((s, e) => s + Number(e.total || 0), 0))), 'shop-invoices'));
  if(partsN) w.push(ovRow(esc(OV_T(partsN === 1 ? '{n} job waiting for parts' : '{n} jobs waiting for parts', { n: partsN })), POd.filter(p => p.expected_at === today).length ? esc(OV_T('{n} order arriving today', { n: POd.filter(p => p.expected_at === today).length })) : '', ovPill('Parts', 'amber'), 'shop-jobs'));
  if(unassigned.length) w.push(ovRow(esc(OV_T(unassigned.length === 1 ? '{n} work order not assigned' : '{n} work orders not assigned', { n: unassigned.length })), esc(OV_T('give them a technician')), `<span class="ov-go">${esc(OV_T('Assign'))} →</span>`, 'shop-jobs'));
  if(R.length) w.push(ovRow(esc(OV_T(R.length === 1 ? '{n} new service request' : '{n} new service requests', { n: R.length })), esc(R.slice(0, 2).map(x => x.company_name || x.customer_name || '').filter(Boolean).join(', ')), `<span class="ov-go">${esc(OV_T('See'))} →</span>`, 'shop-jobs'));
  cards.push(ovCard('waiting', 'inbox', 'Waiting on someone', '', w.join('') || ovEmpty('Nobody is holding up the work.')));

  // 5. Parts
  if(parts){
    const L = (low.data || []).slice(0, 3), p = [];
    L.forEach(x => p.push(ovRow(esc(x.name), esc(OV_T('{q} left · keep at least {m}', { q: Number(x.on_hand || 0), m: Number(x.min_qty || 0) })), ovPill('Low', 'red'), 'shop-inventory')));
    if((low.data || []).length > 3) p.push(ovRow(esc(OV_T('and {n} more low', { n: low.data.length - 3 })), '', '', 'shop-inventory'));
    POd.slice(0, 3).forEach(o => p.push(ovRow(esc(o.po_number) + (o.vendors && o.vendors.name ? ' · ' + esc(o.vendors.name) : ''), esc(o.expected_at === today ? OV_T('arrives today') : OV_T('was due {d}', { d: typeof fmtDate === 'function' ? fmtDate(o.expected_at) : o.expected_at })), o.expected_at === today ? ovPill('Today', 'teal') : ovPill('Late', 'amber'), 'shop-inventory')));
    cards.push(ovCard('parts', 'box', 'Parts', `<button type="button" class="ov-link" data-ovgo="shop-inventory">${esc(OV_T('Parts'))} →</button>`, p.join('') || ovEmpty('Stock is fine and nothing is late.')));
  }

  // 6. Money
  if(billing){
    const YI = yInv.data || [], YP = yPay.data || [], O = over.data || [], mrows = [];
    const bal = x => Math.max(0, Number(x.total || 0) - Number(x.amount_paid || 0) - Number(x.credited_amount || 0) - Number(x.written_off_amount || 0));
    mrows.push(ovRow(esc(OV_T('Yesterday')), esc(OV_T(YI.length === 1 ? '{i} invoice' : '{i} invoices', { i: YI.length }) + ' · ' + OV_T(YP.length === 1 ? '{p} payment in' : '{p} payments in', { p: YP.length })), esc(ovMoney(YI.reduce((s, x) => s + Number(x.total || 0), 0))), 'shop-invoices'));
    const rn = ready.count != null ? ready.count : (ready.data || []).length;
    if(rn) mrows.push(ovRow(esc(OV_T('Done but not invoiced')), esc(OV_T(rn === 1 ? '{n} work order' : '{n} work orders', { n: rn })), `<span class="ov-go">${esc(OV_T('Invoice'))} →</span>`, 'shop-jobs'));
    O.slice(0, 2).forEach(x => mrows.push(ovRow(esc((x.customer_name || '') + ' · ' + (x.doc_number || '')), esc(OV_T('{d} days overdue', { d: Math.max(1, Math.round((new Date(today + 'T12:00:00') - new Date(x.due_date + 'T12:00:00')) / 864e5)) })), `<span class="ov-bad">${esc(ovMoney2(bal(x)))}</span>`, 'shop-pastdue')));
    const D = (due.data || []).filter(x => ['due', 'expired', 'soon'].includes(x.status));
    if(D.length) mrows.push(ovRow(esc(OV_T('Service due for fleet units')), esc(OV_T(D.length === 1 ? '{n} unit · call to book' : '{n} units · call to book', { n: D.length })), `<span class="ov-go">${esc(OV_T('See'))} →</span>`, 'shop-units'));
    cards.push(ovCard('money', 'dollar', 'Money', `<button type="button" class="ov-link" data-ovgo="shop-finance">${esc(OV_T('Finance'))} →</button>`, mrows.join('')));
  }
  grid.innerHTML = cards.join('');
  grid.querySelectorAll('[data-ovgo]').forEach(b => b.onclick = () => ovGo(b.dataset.ovgo, b.dataset.ovgroup || ''));
}

// called with every Dashboard refresh (shop.js renderTodayTiles); the database is asked at most once a minute
async function ovRender(active){
  if(typeof session !== 'object' || !session || session.role !== 'shop') return;
  OV.active = active || [];
  if(!ovMount()) return;
  ovHello();
  if(OV.busy || Date.now() - OV.last < 60000) return;
  OV.busy = true; OV.last = Date.now();
  try { await Promise.all([ovLoadTiles(), ovLoadCards()]); } catch(e){ console.warn('overview', e); } finally { OV.busy = false; }
}
