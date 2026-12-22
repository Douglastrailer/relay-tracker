// ============================================================
// Relay — the Work orders page laid out like BigShop's Workflow, in Relay's colors (v2.53; Douglas 19 Dec 2026:
// "Work orders list & board" → mock-up design-docs/mockups/board-bigshop-layout.html → "Yes, build it").
//  - A Board / Grouped / List switch (List = the table as before). Board opens first (remembered per browser).
//  - Count chips on top that filter: open, waiting for approval, waiting for parts, stale 5+ days, money in work.
//  - Board: Service requests › Estimate › Approved › In progress › Work completed › Invoiced; each column with its count
//    and chips for jobs, hours and $; each card: number, No auth / Stale / priority, unit, the work, customer, vehicle,
//    progress, hours, amount and what is due. Grouped: one folding section per stage with hours and $, a table inside.
// Reads only what the page already has (woCache, WO_AMT) plus pending requests and booked hours.
// ============================================================
const wo4T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);
const WO4_COLS = [['req', 'Service requests', '#7C3AED'], ['estimate', 'Estimate', '#94A3B8'], ['approved', 'Approved', '#F59E0B'],
  ['progress', 'In progress', '#14B8C8'], ['completed', 'Work completed', '#16A34A'], ['invoiced', 'Invoiced', '#0D5C6E']];
const WO4_PCT = { estimate: 10, approved: 30, progress: 60, completed: 90, invoiced: 100 };
let wo4 = { view: null, chip: '', reqs: null, reqsAt: 0, hours: {}, hoursAt: {}, time: {}, closed: {}, busy: false };
function wo4View(){
  if(!wo4.view){ try { wo4.view = localStorage.getItem('relay.woView') || 'board'; } catch(_){ wo4.view = 'board'; } }
  return wo4.view;
}
function wo4StageOf(j){
  const s = j.status;
  if(s === 'invoiced') return 'invoiced';
  if(s === 'complete') return 'completed';
  if(['repairing', 'waiting_parts', 'quality_control'].includes(s)) return 'progress';
  if(['paid', 'cancelled'].includes(s)) return null;
  return j.authorized_at && s !== 'waiting_approval' ? 'approved' : 'estimate';
}
const wo4Money0 = n => '$' + (n >= 10000 ? (n / 1000).toFixed(1) + 'k' : Math.round(n).toLocaleString('en-US'));
const wo4Money = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// the switch, the chips and the place for the board (added once, next to today's list)
function wo4Scaffold(){
  const panel = document.getElementById('shop-jobs'), list = document.getElementById('woList'), bar = panel && panel.querySelector('.wo-toolbar');
  if(!panel || !list || !bar) return false;
  if(!document.getElementById('wo4Views')){
    bar.insertAdjacentHTML('afterbegin', `<div class="wo4-views" id="wo4Views" role="group" aria-label="${esc(wo4T('View'))}">${[['board', '▦ Board'], ['grouped', '☰ Grouped'], ['list', '≡ List']]
      .map(([k, l]) => `<button type="button" class="wo4-vb" data-wo4view="${k}" aria-pressed="false">${esc(wo4T(l))}</button>`).join('')}</div>`);
    bar.insertAdjacentHTML('afterend', '<div class="wo4-chips" id="wo4Chips" role="group"></div>');
    list.insertAdjacentHTML('beforebegin', '<div class="wo4-view hidden" id="wo4Out"></div>');
    bar.querySelectorAll('[data-wo4view]').forEach(b => b.onclick = () => { wo4.view = b.dataset.wo4view; try { localStorage.setItem('relay.woView', wo4.view); } catch(_){} if(typeof renderWorkOrdersList === 'function') renderWorkOrdersList(); });
  }
  return true;
}

// what the board shows: the open work plus work completed and invoiced (not yet paid), filtered by the search, the
// technician and the chip
function wo4Jobs(){
  const A = (woCache.active || []), H = (woCache.history || []).filter(j => ['complete', 'invoiced'].includes(j.status));
  const tech = (document.getElementById('woFilterTech') || {}).value || '';
  const q = ((document.getElementById('woFilterText') || {}).value || '').trim().toLowerCase();
  let rows = A.concat(H.filter(h => !A.some(a => a.id === h.id)));
  if(tech) rows = rows.filter(j => j.mechanic_id === tech);
  if(q) rows = rows.filter(j => [j.ro_number, j.ro_number && j.ro_number.replace(/^WO-0*/, ''), j.customer, j.vehicle, j.complaint, j.title].some(v => v && String(v).toLowerCase().includes(q)));
  if(wo4.chip === 'approval') rows = rows.filter(j => j.status === 'waiting_approval');
  if(wo4.chip === 'parts') rows = rows.filter(j => j.status === 'waiting_parts');
  if(wo4.chip === 'stale') rows = rows.filter(j => wo4StageOf(j) && !['invoiced'].includes(wo4StageOf(j)) && woIdleDays(j) >= 5);
  return rows;
}

// v2.65 (Douglas: "shop board should show how many hours the job taking on in progress jobs"): worked of planned, counting while someone works
function wo4Secs(id){ const t = wo4.time[id]; return t ? t.s + t.run * Math.max(0, (Date.now() - t.at) / 1000) : 0; }
const wo4Clock = s => { s = Math.floor(s); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const wo4Hm = s => { const m = Math.floor(s / 60); return m >= 60 ? relayFmt('{h}h {m}m', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') }) : relayFmt('{m}m', { m }); };
const wo4H1 = x => (Math.round(x * 10) / 10).toFixed(1);
function wo4Over(id){ const t = wo4.time[id]; return t && t.x > 0 ? Math.max(0, wo4Secs(id) - t.x * 3600) : 0; }
function wo4TimeHtml(j, k){
  const t = wo4.time[j.id], s = wo4Secs(j.id); if(!t || !['progress', 'completed'].includes(k) || (!s && !t.x && !t.run)) return '';
  const over = wo4Over(j.id) >= 60, cls = over ? 'is-over' : k === 'completed' ? 'is-done' : t.run ? 'is-run' : 'is-stop';
  return `<div class="wo4-time ${cls}" data-wo4time="${j.id}"><b><span aria-hidden="true">${k === 'completed' ? '' : t.run ? '●' : '❚❚'}</span> <span data-wo4clock>${k === 'completed' ? wo4Hm(s) : wo4Clock(s)}</span>${t.x > 0 ? ' ' + esc(relayFmt('of {h} h', { h: wo4H1(t.x) })) : ''}</b>
    ${t.x > 0 ? `<div class="wo4-pb"><i style="width:${Math.min(100, Math.round(s / (t.x * 36)))}%"></i></div>` : ''}</div>`;
}
function wo4TimePill(j, k){
  const t = wo4.time[j.id]; if(!t || !['progress', 'completed'].includes(k)) return '';
  const over = wo4Over(j.id);
  if(over >= 60) return ` <span class="wo4-b is-bad" data-wo4over="${j.id}">${esc(relayFmt('{t} over', { t: wo4Hm(over) }))}</span>`;
  return t.run && k === 'progress' ? ` <span class="wo4-b is-good">${esc(wo4T(t.run > 1 ? relayFmt('{n} working now', { n: t.run }) : 'Working now'))}</span>` : '';
}
setInterval(() => {   // counts on by itself; every half minute the real numbers are asked again
  const out = document.getElementById('wo4Out'); if(!out || out.classList.contains('hidden') || !out.offsetParent) return;
  let run = false;
  out.querySelectorAll('.wo4-time.is-run, .wo4-time.is-over').forEach(el => { const id = Number(el.dataset.wo4time), t = wo4.time[id]; if(!t || !t.run) return; run = true;
    const s = wo4Secs(id), c = el.querySelector('[data-wo4clock]'), i = el.querySelector('.wo4-pb i'); if(c) c.textContent = wo4Clock(s); if(i && t.x > 0) i.style.width = Math.min(100, Math.round(s / (t.x * 36))) + '%'; });
  const sum = out.querySelector('[data-wo4sum]'); if(sum && run) sum.textContent = wo4SumText(sum.dataset.wo4sum.split(',').map(Number));
  const old = Object.values(wo4.hoursAt); if(!document.hidden && run && old.length && Date.now() - Math.min(...old) > 60000) wo4LoadExtras(wo4Jobs());
}, 1000);
const wo4SumText = ids => relayFmt('{t} worked', { t: wo4Hm(ids.reduce((a, id) => a + wo4Secs(id), 0)) });

async function wo4LoadExtras(jobs){
  if(wo4.busy) return; wo4.busy = true;
  const now = Date.now(), tasks = [];
  if(!wo4.reqs || now - wo4.reqsAt > 60000) tasks.push(sb.from('work_requests').select('id, customer_name, company_name, customer_phone, vehicle, issue_description, urgency, created_at, job_type')
    .eq('org_id', session.orgId).eq('status', 'pending').order('created_at', { ascending: false }).limit(50).then(r => { wo4.reqs = r.error ? [] : (r.data || []); wo4.reqsAt = now; }));
  const need = jobs.map(j => j.id).filter(id => !wo4.hoursAt[id] || now - wo4.hoursAt[id] > 30000).slice(0, 300);
  // v2.65 (0120 wo_hours): the mechanic's clock and the labor line timers, who works now, and the hours planned
  if(need.length) tasks.push(sb.rpc('wo_hours', { p_jobs: need }).then(async r => {
    let rows = !r.error && Array.isArray(r.data) && r.data.length ? r.data : null;
    if(!rows){ const o = await sb.from('job_time_summary').select('job_id, labor_minutes').in('job_id', need); rows = (o.data || []).map(x => ({ job_id: x.job_id, seconds: Number(x.labor_minutes || 0) * 60 })); }
    const at = Date.now(); need.forEach(id => { wo4.hoursAt[id] = at; wo4.hours[id] = 0; delete wo4.time[id]; });
    rows.forEach(x => { wo4.time[x.job_id] = { s: Number(x.seconds || 0), run: Number(x.running || 0), x: Number(x.expected_hours || 0), at }; wo4.hours[x.job_id] = Number(x.seconds || 0) / 3600; }); }));
  const changed = tasks.length > 0;
  await Promise.all(tasks);
  wo4.busy = false;
  if(changed) wo4Render();
}

// called at the end of renderWorkOrdersList (shop.js)
function wo4Render(){
  if(!wo4Scaffold()) return;
  const view = wo4View(), out = document.getElementById('wo4Out'), list = document.getElementById('woList');
  const sum = document.getElementById('woSum'), hist = (document.getElementById('shopHistoryList') || {}).closest ? document.getElementById('shopHistoryList').closest('.section') : null;
  const gsel = document.getElementById('woFilterGroup');
  document.querySelectorAll('#wo4Views [data-wo4view]').forEach(b => { const on = b.dataset.wo4view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const isList = view === 'list';
  [list, sum, hist].forEach(el => { if(el) el.classList.toggle('hidden', !isList); });
  if(gsel) gsel.classList.toggle('hidden', !isList);
  out.classList.toggle('hidden', isList);
  wo4Chips();
  if(isList) return;
  const jobs = wo4Jobs();
  const money = typeof can !== 'function' || can('billing');
  if(money && typeof woLoadAmounts === 'function') woLoadAmounts(jobs);
  wo4LoadExtras(jobs);
  const by = {}; WO4_COLS.forEach(([k]) => { by[k] = []; });
  jobs.forEach(j => { const s = wo4StageOf(j); if(s && by[s]) by[s].push(j); });
  Object.keys(by).forEach(k => by[k].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)));
  const reqs = wo4.chip ? [] : (wo4.reqs || []);
  const amt = j => { const a = WO_AMT.byJob[j.id]; return a ? Number(a.total || 0) : 0; };
  const hrs = list => list.reduce((s, j) => s + (wo4.hours[j.id] || 0), 0);
  const names = {}; (woCache.mechanics || []).forEach(m => { names[m.id] = m.name; });
  if(view === 'board'){
    out.innerHTML = `<div class="wo4-board">${WO4_COLS.map(([k, label, color]) => {
      const list = k === 'req' ? reqs : by[k];
      const total = k === 'req' ? 0 : list.reduce((s, j) => s + amt(j), 0);
      const cards = k === 'req' ? list.map(wo4ReqCard).join('') : list.map(j => wo4Card(j, k, names, money)).join('');
      return `<section class="wo4-col" style="--c:${color}" aria-label="${esc(wo4T(label))}"><h3>${esc(wo4T(label))} <span class="wo4-n">${list.length}</span>${k === 'progress' && list.some(j => wo4Secs(j.id) >= 60) ? `<span class="wo4-sum" data-wo4sum="${list.map(j => j.id).join()}">${esc(wo4SumText(list.map(j => j.id)))}</span>` : ''}${['req', 'estimate'].includes(k) ? `<button type="button" class="wo4-add" data-wo4add="${k}" aria-label="${esc(wo4T(k === 'req' ? 'See requests' : '+ New work order'))}">+</button>` : ''}</h3>
        <div class="wo4-stats"><span># <b>${list.length}</b></span><span>⏱ <b>${k === 'req' ? '0' : Math.round(hrs(list) * 10) / 10}h</b></span>${money ? `<span>$ <b>${k === 'req' ? '0' : wo4Money0(total)}</b></span>` : ''}</div>
        <div class="wo4-cards">${cards || `<p class="wo4-empty">${esc(wo4T('Nothing here'))}</p>`}</div></section>`;
    }).join('')}</div>`;
  } else {
    out.innerHTML = WO4_COLS.map(([k, label, color]) => {
      const list = k === 'req' ? reqs : by[k]; if(!list.length) return '';
      const closed = !!wo4.closed[k];
      const rows = k === 'req' ? list.map(r => `<tr class="wo4-tr" data-req="${r.id}" tabindex="0"><td class="wo4-mono"><b>SR-${r.id}</b>${r.urgency && ['high', 'urgent'].includes(r.urgency) ? ` <span class="wo4-b is-bad">${esc(wo4T(r.urgency))}</span>` : ''}</td><td><b>${esc(r.company_name || r.customer_name || '')}</b><small>${esc(r.vehicle || '')}</small></td><td>${esc(r.issue_description || '')}</td><td></td><td><span class="wo4-b">${esc(wo4T('New'))}</span></td>${money ? '<td></td>' : ''}<td class="wo4-r">${esc(fmtDateTime(r.created_at))}</td></tr>`).join('')
        : list.map(j => `<tr class="wo4-tr" data-job="${j.id}" tabindex="0"><td class="wo4-mono"><b>${esc(j.ro_number || '#' + j.id)}</b>${wo4Badges(j, k)}</td><td><b>${esc(j.customer || '')}</b><small class="wo4-mono">${esc(j.vehicle || '')}</small></td>
            <td>${esc(j.title || j.complaint || '—')}</td><td>${esc(j.mechanic_id ? names[j.mechanic_id] || '' : wo4T('Unassigned'))}</td><td>${typeof jobStatusBadge === 'function' ? jobStatusBadge(j.status) : esc(j.status)}</td>
            ${money ? `<td class="wo4-r"><b>${amt(j) ? wo4Money(amt(j)) : '—'}</b></td>` : ''}<td class="wo4-r">${esc(fmtDateTime(j.updated_at || j.created_at))}</td></tr>`).join('');
      const total = k === 'req' ? 0 : list.reduce((s, j) => s + amt(j), 0);
      return `<section class="wo4-grp" style="--c:${color}"><button type="button" class="wo4-grp-h" data-wo4tog="${k}" aria-expanded="${!closed}">${closed ? '›' : '⌄'} ${esc(wo4T(label))} <span class="wo4-n">${list.length}</span>
          <span class="wo4-grp-s"><span>⏱ <b>${k === 'req' ? 0 : Math.round(hrs(list) * 10) / 10}h</b></span>${money ? `<span>$ <b>${wo4Money0(total)}</b></span>` : ''}</span></button>
        ${closed ? '' : `<div class="wo4-tw"><table class="wo4-t"><thead><tr><th>${esc(wo4T('Order'))}</th><th>${esc(wo4T('Customer · unit'))}</th><th>${esc(wo4T('Work'))}</th><th>${esc(wo4T('Technician'))}</th><th>${esc(wo4T('Status'))}</th>${money ? `<th class="wo4-r">${esc(wo4T('Amount'))}</th>` : ''}<th class="wo4-r">${esc(wo4T('Updated'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`}</section>`;
    }).join('') || `<p class="empty-note">${esc(wo4T((woCache.active || []).length ? 'No work orders match these filters.' : 'No work orders yet. Click "+ New work order" to create the first one.'))}</p>`;
  }
  out.querySelectorAll('[data-job]').forEach(el => { el.onclick = e => { if(e.target.closest('button')) return; openRepairOrder(Number(el.dataset.job)); }; el.onkeydown = e => { if(e.key === 'Enter') openRepairOrder(Number(el.dataset.job)); }; });
  out.querySelectorAll('[data-req]').forEach(el => { const go = () => { if(typeof goToPanel === 'function') goToPanel('shop-requests'); }; el.onclick = go; el.onkeydown = e => { if(e.key === 'Enter') go(); }; });
  out.querySelectorAll('[data-wo4add]').forEach(b => b.onclick = () => { if(b.dataset.wo4add === 'req'){ if(typeof goToPanel === 'function') goToPanel('shop-requests'); return; } const nb = document.getElementById('woNewBtn'); if(nb) nb.click(); });
  out.querySelectorAll('[data-wo4tog]').forEach(b => b.onclick = () => { wo4.closed[b.dataset.wo4tog] = !wo4.closed[b.dataset.wo4tog]; wo4Render(); });
}

function wo4Badges(j, k){
  const d = typeof woIdleDays === 'function' ? woIdleDays(j) : 0;
  return `${k === 'estimate' && !j.authorized_at ? ` <span class="wo4-b is-bad">${esc(wo4T('No auth'))}</span>` : ''}${d >= 5 && k !== 'invoiced' ? ` <span class="wo4-b is-warn">${esc(relayFmt('Stale {n}d', { n: d }))}</span>` : ''}${['high', 'urgent'].includes(j.priority) ? ` <span class="wo4-b is-bad">${esc(wo4T(typeof PRIORITY_LABELS !== 'undefined' ? PRIORITY_LABELS[j.priority] : j.priority))}</span>` : ''}`;
}
// v2.55 look (Shopmonkey-style cards): a truck or trailer icon, the technician's initials in a circle, the stage colour down the left edge
const WO4_AV = ['#6366F1', '#0EA5E9', '#F97316', '#14B8A6', '#A855F7', '#E11D48', '#64748B'];
function wo4AvColor(id){ let h = 0; String(id).split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return WO4_AV[h % WO4_AV.length]; }
function wo4Initials(n){ return String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase(); }
function wo4VehIco(v){
  return /trailer|reefer|dry ?van|flatbed|tanker|chassis/i.test(String(v || ''))
    ? '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="16" height="11" rx="1"/><path d="M18 13h4"/><circle cx="7" cy="18" r="2"/><circle cx="12" cy="18" r="2"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M2 6h12v10H2zM14 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>';
}
function wo4Card(j, k, names, money){
  const a = WO_AMT.byJob[j.id], h = wo4.hours[j.id] || 0, pct = WO4_PCT[k] || 0;
  return `<article class="wo4-card" data-job="${j.id}" tabindex="0" role="button" aria-label="${esc(relayFmt('Open {wo}', { wo: j.ro_number || '#' + j.id }))}">
    <div class="wo4-top"><span class="wo4-num">${esc(j.ro_number || '#' + j.id)}</span><span class="wo4-pills">${wo4TimePill(j, k)}${wo4Badges(j, k)}</span></div>
    ${j.vehicle ? `<div class="wo4-veh"><span class="wo4-vi" aria-hidden="true">${wo4VehIco(j.vehicle)}</span><span class="wo4-unit">${esc(j.vehicle)}</span></div>` : ''}
    <div class="wo4-ttl">${esc(j.title || j.complaint || wo4T('No name'))}</div>
    <div class="wo4-meta">${esc(j.customer || '')}</div>
    <div class="wo4-tech">${j.mechanic_id ? `<span class="wo4-av" style="background:${wo4AvColor(j.mechanic_id)}" aria-hidden="true">${esc(wo4Initials(names[j.mechanic_id] || '?'))}</span><span>${esc(names[j.mechanic_id] || '')}</span>` : `<span class="wo4-av is-none" aria-hidden="true">–</span><span class="wo4-none">${esc(wo4T('Unassigned'))}</span>`}</div>
    ${wo4TimeHtml(j, k)}<div class="wo4-prog${wo4TimeHtml(j, k) ? ' is-slim' : ''}"><div class="wo4-pr"><span>${esc(typeof statusLabel === 'function' ? wo4T(statusLabel(j.status)) : j.status)}</span><span>${pct}%</span></div><div class="wo4-pb"><i style="width:${pct}%"></i></div></div>
    <div class="wo4-foot">${wo4TimeHtml(j, k) ? '' : h ? `<span>⏱ ${wo4Hm(h * 3600)}</span>` : (wo4.time[j.id] || {}).x > 0 && ['estimate', 'approved'].includes(k) ? `<span>⏱ ${esc(relayFmt('{h} h planned', { h: wo4H1(wo4.time[j.id].x) }))}</span>` : ''}${money && a && Number(a.total) > 0 ? `<span class="wo4-amt">${wo4Money(a.total)}</span>${a.kind === 'invoice' ? `<span class="wo4-due">${esc(relayFmt('Due {m}', { m: wo4Money(a.total) }))}</span>` : `<span class="wo4-est">${esc(wo4T('Estimate'))}</span>`}` : ''}${k === 'completed' ? `<span class="wo4-due is-go">${esc(wo4T('Ready to invoice'))} ›</span>` : ''}</div>
  </article>`;
}
function wo4ReqCard(r){
  const when = (() => { try { return new Date(r.created_at).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'short', day: 'numeric' }); } catch(_){ return ''; } })();
  return `<article class="wo4-card is-req" data-req="${r.id}" tabindex="0" role="button">
    <div class="wo4-top"><span class="wo4-num">SR-${r.id}</span>${r.urgency && ['high', 'urgent'].includes(r.urgency) ? `<span class="wo4-b is-bad">${esc(wo4T(r.urgency === 'urgent' ? 'Urgent' : 'High'))}</span>` : ''}</div>
    <div class="wo4-ttl">${esc(r.company_name || r.customer_name || wo4T('Customer'))}</div>
    ${r.vehicle ? `<div class="wo4-meta">🚚 ${esc(r.vehicle)}</div>` : ''}<div class="wo4-meta">${esc((r.issue_description || '').slice(0, 90))}</div>
    <div class="wo4-foot"><span>● ${esc(wo4T('New'))}</span>${r.customer_phone ? `<span>📞 ${esc(r.customer_phone)}</span>` : ''}<span class="wo4-when">${esc(when)}</span></div></article>`;
}

// the count chips on top; each one filters (press again to clear)
function wo4Chips(){
  const box = document.getElementById('wo4Chips'); if(!box) return;
  const A = woCache.active || [];
  const open = A.filter(j => wo4StageOf(j) && !['completed', 'invoiced'].includes(wo4StageOf(j)));
  const money = typeof can !== 'function' || can('billing');
  const inWork = open.reduce((s, j) => s + ((WO_AMT.byJob[j.id] || {}).total || 0), 0);
  const chip = (k, n, label, cls) => `<button type="button" class="wo4-chip${cls ? ' ' + cls : ''}${wo4.chip === k ? ' on' : ''}" data-wo4chip="${k}" aria-pressed="${wo4.chip === k}"><b>${n}</b> ${esc(wo4T(label))}</button>`;
  box.innerHTML = chip('', open.length, 'open') + chip('approval', A.filter(j => j.status === 'waiting_approval').length, 'waiting for approval', 'is-warn')
    + chip('parts', A.filter(j => j.status === 'waiting_parts').length, 'waiting for parts', 'is-warn') + chip('stale', open.filter(j => woIdleDays(j) >= 5).length, 'stale 5+ days', 'is-bad')
    + (money ? `<span class="wo4-chip is-info"><b>${wo4Money0(inWork)}</b> ${esc(wo4T('in work'))}</span>` : '');
  box.querySelectorAll('[data-wo4chip]').forEach(b => b.onclick = () => { wo4.chip = wo4.chip === b.dataset.wo4chip ? '' : b.dataset.wo4chip; if(wo4View() === 'list'){ wo4.view = 'grouped'; } renderWorkOrdersList(); });
}
