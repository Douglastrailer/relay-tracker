// ============================================================
// RelayFleet — Admin → Overview (2026 layout) and lazy loading of admin screens.
//
// Only the screen that is open loads. Opening a tab loads that tab, the 2-minute
// refresh and live updates refresh only the open tab, and nothing else is fetched
// until someone opens it. Overview = who needs an invoice and this month's profit (admin-money.js),
// a line of numbers, "Needs your attention", Shops beside AI phone lines, then the map.
// ============================================================

function adminActiveTab(){
  const t = document.querySelector('#adminView .dash-tab.active');
  return t ? t.dataset.target : 'admin-overview';
}

// Every admin screen's loader. Shops and AI phone lines wire their own tab clicks
// (admin-console.js, voice-admin.js), so they are not listed here.
async function runAdminTabLoad(tab){
  if(!session || session.role !== 'admin') return;
  switch(tab){
    case 'admin-overview':
      await Promise.all([
        loadAdminOverview(),
        typeof renderAdminShopMap === 'function' ? renderAdminShopMap() : null,
        typeof renderShopUsage === 'function' ? renderShopUsage() : null,
        typeof renderAdminPlans === 'function' ? renderAdminPlans() : null
      ]);
      return;
    case 'admin-usage':    return renderAdminUsage();
    case 'admin-finance':  if(typeof renderAdminFinance === 'function') return renderAdminFinance(); return;   // v2.72: admin-money.js
    case 'admin-subs':     if(typeof renderSubscriptions === 'function') return renderSubscriptions(); return;
    case 'admin-settings': if(typeof renderAdminSettings === 'function') return renderAdminSettings(); return;
    case 'admin-feedback': if(typeof renderAdminFeedback === 'function') return renderAdminFeedback(); return;
    case 'admin-accounts':
    case 'admin-requests':
    case 'admin-jobs':
      return refreshAdminData();   // people screens: script.js
    default: return;
  }
}

async function loadAdminOverview(){
  const stats = document.getElementById('adminStats'); if(!stats) return;
  const [att, shops, activeRes, usageRes] = await Promise.all([
    sb.rpc('admin_attention'),
    sb.rpc('admin_shops'),
    sb.from('jobs').select('*', { count:'exact', head:true }).not('status', 'in', '(' + CLOSED_STATUSES.join(',') + ')'),
    sb.rpc('admin_usage', adminUsageRange('30'))   // v2.21 (0092): shops nobody has used for 7 days
  ]);
  const quiet = usageRes && !usageRes.error && usageRes.data && usageRes.data.shops ? usageRes.data.shops.filter(x => x.quiet) : [];
  if(shops.error){
    stats.innerHTML = `<p class="form-error">Could not load the overview: ${esc(shops.error.message)}</p>`;
    return;
  }
  // admin_attention comes from migration 0059. Until it is run, the counts below show 0 and the note says why.
  const a = att.error ? null : (att.data || {});
  const rows = shops.data || [];
  const active = rows.filter(r => !r.archived);
  const approved = active.filter(r => r.status === 'approved');
  const pending = (a && a.pending_requests) || [];
  const failed = (a && a.failed_lines) || [];
  const linesOn = (a && a.lines_on) || [];
  const busy = (a && a.lines_busy) || 0;
  const overdue = (a && a.overdue) || [];
  const overdueCount = (a && a.overdue_count) || 0;
  const overdueTotal = Number((a && a.overdue_total) || 0);
  const attentionCount = pending.length + failed.length + overdueCount + quiet.length;

  stats.innerHTML = `
    <div class="stat-box"><b>${approved.length}</b><span>Shops approved</span></div>
    <div class="stat-box"><b>${linesOn.length}</b><span>AI phone lines on</span></div>
    <div class="stat-box"><b>${activeRes.count || 0}</b><span>Active jobs</span></div>
    <div class="stat-box"><b>${attentionCount}</b><span>Needs your attention</span></div>`;
  if(att.error){
    stats.insertAdjacentHTML('afterend', `<p class="meta admin-ov-note">Run migration 0059 to see requests, failed lines and overdue invoices. (${esc(att.error.message || 'error')})</p>`);
  }

  const reqBadge = document.getElementById('requestsBadge');
  if(reqBadge){
    if(pending.length){ reqBadge.textContent = pending.length; reqBadge.classList.remove('hidden'); }
    else reqBadge.classList.add('hidden');
  }

  renderOverviewShops(active, rows.length - active.length);
  renderOverviewLines(linesOn, busy, failed);
  renderOverviewAttention({ pending, failed, overdue, overdueCount, overdueTotal, total: attentionCount, quiet });
  if(typeof renderAdminHome === 'function') await renderAdminHome(pending.length);   // v2.72: who needs an invoice, this month's profit
  wireOverviewGo();
}

function overviewLineLabel(voiceLine){
  if(voiceLine === 'live') return '<span class="voice-on">On</span>';
  if(voiceLine === 'provisioning') return '<span class="meta">Setting up</span>';
  if(voiceLine === 'failed') return '<span class="voice-off">Failed</span>';
  return '<span class="meta">Off</span>';
}

function renderOverviewShops(active, archivedCount){
  const box = document.getElementById('adminOvShops'); if(!box) return;
  // The table shows approved shops only; pending and rejected ones are on the Shops and Requests screens.
  const approved = active.filter(r => r.status === 'approved');
  const other = active.length - approved.length;
  const shown = approved.slice(0, 10);
  box.innerHTML = `<div class="section-head"><h2>Shops</h2>
      <span class="meta">${approved.length} approved${other ? ' · ' + other + ' pending or rejected' : ''}${archivedCount ? ' · ' + archivedCount + ' archived' : ''}</span>
      <button type="button" class="ghost-btn" data-go="admin-shops">All shops</button></div>
    <div class="cw-wrap"><table class="cw-table"><thead><tr><th>Shop</th><th>Status</th><th>AI line</th><th>People</th></tr></thead><tbody>
      ${shown.map(r => `<tr><td><b>${esc(r.name)}</b><div class="meta">${esc(r.contact_email || 'no email on file')}</div></td>
        <td>${shopStateBadge(r)}</td><td>${overviewLineLabel(r.voice_line)}</td><td>${Number(r.people) || 0}</td></tr>`).join('')
        || '<tr><td colspan="4" class="meta">No shops yet.</td></tr>'}
    </tbody></table></div>`;
}

function renderOverviewLines(linesOn, busy, failed){
  const box = document.getElementById('adminOvLines'); if(!box) return;
  box.innerHTML = `<div class="section-head"><h2>AI phone lines</h2>
      <span class="meta">${linesOn.length} on${busy ? ' · ' + busy + ' setting up' : ''}${failed.length ? ' · ' + failed.length + ' failed' : ''}</span>
      <button type="button" class="ghost-btn" data-go="admin-lines">Manage</button></div>
    <div class="voice-admin-list">
      ${linesOn.map(l => `<div class="voice-admin-row"><div class="va-shop"><b>${esc(l.name)}</b> <span class="voice-on">on</span></div></div>`).join('')
        || '<p class="meta">No AI phone line is on right now.</p>'}
    </div>`;
}

function renderOverviewAttention({ pending, failed, overdue, overdueCount, overdueTotal, total, quiet }){
  quiet = quiet || [];
  const box = document.getElementById('adminOvAttention'); if(!box) return;
  const items = [
    ...pending.map(p => ({ tone:'warn', text:`${p.name} asked to join Relay`, action:'Review', go:'admin-requests' })),
    ...failed.map(f => ({ tone:'danger', text:`${f.name}: the AI phone line failed to set up`, action:'Open AI phone lines', go:'admin-lines' })),
    // A few overdue invoices are listed one by one; a long list becomes one summary row.
    ...(overdue.length && overdueCount <= 3 ? overdue.map(o => ({ tone:'warn',
      text:`${o.shop}: ${o.customer} owes $${Number(o.total).toFixed(2)} on ${o.doc_number || 'an invoice'}, ${o.days_late} day${o.days_late === 1 ? '' : 's'} late` })) : []),
    // v2.21: a shop nobody has used for 7 days (a few one by one; more become one row)
    ...(quiet.length && quiet.length <= 3 ? quiet.map(q => ({ tone:'warn', text: relayFmt('{s}: nobody has used Relay {w}', { s: q.name, w: q.last_any ? relayFmt('for {n} days', { n: adminDaysAgo(q.last_any) }) : relayFmt('yet') }),
      action: relayFmt('Open usage'), go:'admin-usage' })) : []),
    ...(quiet.length > 3 ? [{ tone:'warn', text: relayFmt('{n} shops: nobody has used Relay for 7 days or more', { n: quiet.length }), action: relayFmt('Open usage'), go:'admin-usage' }] : [])
  ];
  const summaryRow = overdueCount > 3
    ? `<div class="att-row"><span class="att-dot"></span><div class="att-text">${overdueCount} overdue invoices across shops · $${overdueTotal.toFixed(2)} unpaid</div><button type="button" class="ghost-btn" data-go="admin-invoices">Review</button></div>`
    : '';
  const more = summaryRow;
  box.innerHTML = `<div class="section-head"><h2>Needs your attention</h2><span class="meta">${total} item${total === 1 ? '' : 's'}</span></div>
    <div class="att-box">
      ${items.map(i => `<div class="att-row"><span class="att-dot ${i.tone}"></span><div class="att-text">${esc(i.text)}</div>
        ${i.action ? `<button type="button" class="ghost-btn" data-go="${i.go}">${esc(i.action)}</button>` : ''}</div>`).join('')}
      ${more}
      ${items.length || more ? '' : '<div class="att-row"><span class="att-dot ok"></span><div class="att-text meta">Nothing needs you right now.</div></div>'}
    </div>`;
}

// "All shops", "Manage", "Review" buttons open the matching admin tab.
function wireOverviewGo(){
  document.querySelectorAll('#admin-overview [data-go]').forEach(b => b.onclick = () => {
    const tab = document.querySelector(`#adminView .dash-tab[data-target="${b.dataset.go}"]`);
    if(tab) tab.click();
  });
}

// Opening any admin tab loads only that screen.
document.addEventListener('click', e => {
  const tab = e.target.closest && e.target.closest('#adminView .dash-tab');
  if(!tab) return;
  setTimeout(() => runAdminTabLoad(tab.dataset.target), 0);
});


// ============================================================
// v2.21 (Douglas, 7 Dec 2026): Admin → Usage. "more statistics, like usage by shops and are they using all features or not, how much of
// it is being used, how much shops are earning, last seen as well". Migration 0092: admin_usage, admin_shop_usage.
// Earnings = sales before tax and collected (the same rules as Reports), totals only.
// ============================================================
const ADMIN_FEATURES = [['work_orders', 'Work orders'], ['mechanic_app', 'Mechanic app (status updates)'], ['timers', 'Mechanic timers'], ['inspections', 'Inspections'],
  ['estimates', 'Estimates'], ['approvals', 'Estimates sent for approval'], ['invoices', 'Invoices'], ['payments', 'Payments recorded'], ['parts_stock', 'Parts & stock'],
  ['counter_sale', 'Counter sale'], ['pct_fees', 'Percent fees (card, EFS)'], ['request_link', 'Customer request link'], ['fleet_portal', 'Fleet portal'], ['phone_line', 'AI phone line'],
  ['natasha', 'Natasha (assistant)'], ['reminders', 'Payment reminders'], ['customer_updates', 'Customer updates sent'], ['locations', 'More than one location']];
const adminFeatureLabel = k => relayFmt((ADMIN_FEATURES.find(f => f[0] === k) || [k, k])[1]);
let adminUsage = { range: '30', data: null, q: '', sort: 'sales' };
function adminUsageRange(r){
  const end = new Date(); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + 1);
  const from = r === 'year' ? new Date(new Date().getFullYear(), 0, 1) : new Date(end.getTime() - Number(r) * 86400000);
  return { p_from: from.toISOString(), p_to: end.toISOString() };
}
function adminDaysAgo(t){ return Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 86400000)); }
function adminWhen(t){
  if(!t) return relayFmt('never');
  const d = adminDaysAgo(t), mins = Math.floor((Date.now() - new Date(t).getTime()) / 60000);
  if(mins < 60) return relayFmt('just now');
  if(d === 0) return relayFmt('today');
  if(d === 1) return relayFmt('yesterday');
  return relayFmt('{n} days ago', { n: d });
}
const adminMoney = n => '$' + Math.round(Number(n || 0)).toLocaleString();
function adminDelta(cur, prev){
  if(prev == null || Number(prev) === 0 || cur == null) return '';
  const r = Math.round((Number(cur) - Number(prev)) / Math.abs(Number(prev)) * 100);
  if(!isFinite(r) || r === 0) return '';
  return ` <small class="an-delta ${r > 0 ? 'is-up' : 'is-down'}">${r > 0 ? '▲' : '▼'} ${Math.abs(r)}%</small>`;
}
async function renderAdminUsage(){
  const box = document.getElementById('adminUsageMain'); if(!box || !session || session.role !== 'admin') return;
  if(!adminUsage.data) box.innerHTML = (typeof skelTiles === 'function' ? skelTiles(8) : '') + (typeof skelRows === 'function' ? skelRows(6) : '');
  const { data, error } = await sb.rpc('admin_usage', adminUsageRange(adminUsage.range));
  if(error || !data){ box.innerHTML = `<div class="section-head"><h2>${esc(relayFmt('Usage'))}</h2></div><p class="form-error">${esc(relayFmt('Usage could not be loaded'))}${error ? ': ' + esc(error.message) : ''}</p>`; return; }
  adminUsage.data = data; drawAdminUsage();
}
function drawAdminUsage(){
  const box = document.getElementById('adminUsageMain'), d = adminUsage.data; if(!box || !d) return;
  const t = d.tiles || {}, total = Number(d.features_total) || ADMIN_FEATURES.length;
  const q = adminUsage.q.trim().toLowerCase();
  const sorters = { sales: (a, b) => Number(b.sales) - Number(a.sales), seen: (a, b) => (b.last_any ? new Date(b.last_any) : 0) - (a.last_any ? new Date(a.last_any) : 0),
    features: (a, b) => Number(b.features_used) - Number(a.features_used), name: (a, b) => String(a.name).localeCompare(String(b.name)) };
  const shops = d.shops.filter(x => !q || String(x.name).toLowerCase().includes(q)).sort((a, b) => (a.archived - b.archived) || sorters[adminUsage.sort](a, b));
  const tile = (label, value, sub, cls) => `<div class="an-tile${cls ? ' ' + cls : ''}"><span>${esc(relayFmt(label))}</span><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const ranges = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['year', 'This year']];
  box.innerHTML = `<div class="section-head"><h2>${esc(relayFmt('Usage'))}</h2>
      <div class="adm-use-ranges" role="group" aria-label="${esc(relayFmt('Period'))}">${ranges.map(([k, l]) => `<button type="button" class="ghost-btn${adminUsage.range === k ? ' active' : ''}" data-urange="${k}">${esc(relayFmt(l))}</button>`).join('')}</div></div>
    <div class="an-tiles adm-use-tiles">
      ${tile('Shops active this week', `${t.active_7 || 0} <small>/ ${t.shops || 0}</small>`, esc(relayFmt('{n} in the last 30 days', { n: t.active_30 || 0 })))}
      ${tile('People active this week', t.people_7 || 0, esc(relayFmt('signed in or used Relay')))}
      ${tile('Work orders', Number(t.work_orders || 0).toLocaleString() + adminDelta(t.work_orders, t.p_work_orders), esc(relayFmt('all shops, this period')))}
      ${tile('Invoices', Number(t.invoices || 0).toLocaleString() + adminDelta(t.invoices, t.p_invoices), esc(relayFmt('sent or paid')))}
      ${tile('Shops\' sales (before tax)', adminMoney(t.sales) + adminDelta(t.sales, t.p_sales), esc(relayFmt('all shops, this period')))}
      ${tile('Collected by shops', adminMoney(t.collected) + adminDelta(t.collected, t.p_collected), esc(relayFmt('payments received, less refunds')))}
      ${tile('Gone quiet', t.quiet || 0, esc(relayFmt('nobody used Relay for 7 days')), Number(t.quiet) ? 'warn' : '')}
    </div>
    <div class="adm-use-bar"><input type="search" id="admUseSearch" placeholder="${esc(relayFmt('Search shops'))}" value="${esc(adminUsage.q)}" aria-label="${esc(relayFmt('Search shops'))}">
      <label>${esc(relayFmt('Sort'))} <select id="admUseSort">${[['sales', 'Sales'], ['seen', 'Last seen'], ['features', 'Features used'], ['name', 'Name']].map(([k, l]) => `<option value="${k}"${adminUsage.sort === k ? ' selected' : ''}>${esc(relayFmt(l))}</option>`).join('')}</select></label>
      <button type="button" class="ghost-btn" id="admUseCsv">${esc(relayFmt('Download CSV'))}</button></div>
    <div class="an-scroll"><table class="an-table adm-use-table"><thead><tr>${['Shop', 'People', 'Last seen', 'Work orders', 'Invoices', 'Sales (before tax)', 'Collected', 'Features used'].map(h => `<th>${esc(relayFmt(h))}</th>`).join('')}</tr></thead>
      <tbody>${shops.map(x => `<tr class="${x.quiet ? 'adm-quiet' : ''}${x.archived ? ' adm-archived' : ''}"><td><button type="button" class="text-btn an-drill" data-ushop="${esc(x.id)}">${esc(x.name)}</button>
          <div class="meta">${esc(relayFmt(({ trial: 'Trial', active: 'Active', comp: 'Free (comp)', past_due: 'Past due', cancelled: 'Cancelled' })[x.billing_status] || x.billing_status || ''))}${x.archived ? ' · ' + esc(relayFmt('archived')) : ''}</div></td>
        <td>${esc(relayFmt('{o} owner · {f} office · {m} mechanics', { o: x.owners, f: x.office, m: x.mechanics }))}</td>
        <td>${x.quiet ? `<b class="neg">${esc(adminWhen(x.last_any))}</b>` : esc(adminWhen(x.last_any))}${x.last_seen_by ? `<div class="meta">${esc(x.last_seen_by)}</div>` : ''}</td>
        <td>${Number(x.work_orders)}${adminDelta(x.work_orders, x.p_work_orders)}</td><td>${Number(x.invoices)}${adminDelta(x.invoices, x.p_invoices)}</td>
        <td>${adminMoney(x.sales)}${adminDelta(x.sales, x.p_sales)}</td><td>${adminMoney(x.collected)}</td>
        <td><span class="adm-feat-meter" role="img" aria-label="${esc(relayFmt('{k} of {n} features', { k: x.features_used, n: total }))}"><i style="width:${Math.round(Number(x.features_used) / total * 100)}%"></i></span> ${esc(relayFmt('{k} of {n}', { k: x.features_used, n: total }))}</td></tr>`).join('')
        || `<tr><td colspan="8" class="meta">${esc(relayFmt('No shops.'))}</td></tr>`}</tbody></table></div>
    <div class="section-head adm-feat-head"><h3>${esc(relayFmt('Feature use across shops'))}</h3><span class="meta">${esc(relayFmt('this period · click a feature to see which shops use it'))}</span></div>
    <div class="adm-feats">${ADMIN_FEATURES.map(([k]) => { const a = (d.adoption || []).find(x => x.feature === k) || { shops: [], not_using: [] }; const n = a.shops.length, all = n + a.not_using.length;
      return `<details class="adm-feat"><summary><span class="adm-feat-name">${esc(adminFeatureLabel(k))}</span><span class="adm-feat-meter"><i style="width:${all ? Math.round(n / all * 100) : 0}%"></i></span><b>${esc(relayFmt('{k} of {n} shops', { k: n, n: all }))}</b></summary>
        <div class="adm-feat-body"><div><h4>${esc(relayFmt('Using it'))}</h4>${n ? a.shops.map(x => `<div>${esc(x.name)} <span class="meta">${Number(x.n).toLocaleString()}</span></div>`).join('') : `<p class="meta">${esc(relayFmt('Nobody yet.'))}</p>`}</div>
          <div><h4>${esc(relayFmt('Not using it'))}</h4>${a.not_using.length ? a.not_using.map(x => `<div>${esc(x.name)}</div>`).join('') : `<p class="meta">${esc(relayFmt('Every shop uses it.'))}</p>`}</div></div></details>`; }).join('')}</div>
    <p class="meta adm-seen-note">${esc(relayFmt('"Last seen" is recorded from 7 Dec 2026 (v2.21). Before that, the last sign-in or the last thing done in Relay is shown.'))}</p>`;
  box.querySelectorAll('[data-urange]').forEach(b => b.onclick = () => { adminUsage.range = b.dataset.urange; renderAdminUsage(); });
  const s = box.querySelector('#admUseSearch'); s.oninput = () => { adminUsage.q = s.value; const pos = s.selectionStart; drawAdminUsage(); const n = document.getElementById('admUseSearch'); if(n){ n.focus(); try { n.setSelectionRange(pos, pos); } catch(_){} } };
  box.querySelector('#admUseSort').onchange = (e) => { adminUsage.sort = e.target.value; drawAdminUsage(); };
  box.querySelectorAll('[data-ushop]').forEach(b => b.onclick = () => openAdminShopUsage(b.dataset.ushop, b.textContent));
  box.querySelector('#admUseCsv').onclick = () => {
    const head = ['Shop', 'Plan', 'Archived', 'Owners', 'Office', 'Mechanics', 'Last seen', 'Last seen by', 'Last sign-in', 'Last activity', 'Work orders', 'Work orders (period before)', 'Invoices', 'Invoices (period before)',
      'Sales before tax', 'Sales (period before)', 'Collected', 'Features used', ...ADMIN_FEATURES.map(f => f[1])];
    const rows = d.shops.map(x => [x.name, x.billing_status, x.archived ? 'yes' : '', x.owners, x.office, x.mechanics, x.last_seen || '', x.last_seen_by || '', x.last_sign_in || '', x.last_activity || '',
      x.work_orders, x.p_work_orders, x.invoices, x.p_invoices, x.sales, x.p_sales, x.collected, x.features_used, ...ADMIN_FEATURES.map(f => (x.features || {})[f[0]] || 0)]);
    const qv = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([[head, ...rows].map(r => r.map(qv).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = `relay-usage-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove();
  };
}
// one shop: people, features, 12 months
async function openAdminShopUsage(id, name){
  const wrap = document.createElement('div'); wrap.className = 'relay-dlg-backdrop';
  wrap.innerHTML = `<div class="relay-dlg an-drill-dlg" role="dialog" aria-modal="true" aria-labelledby="admShopT"><div class="an-drill-top"><h2 id="admShopT">${esc(name)}</h2>
    <button type="button" class="ghost-btn" id="admShopClose">${esc(relayFmt('Close'))}</button></div><div id="admShopBody">${typeof skelRows === 'function' ? skelRows(6) : '…'}</div></div>`;
  document.body.appendChild(wrap);
  const close = () => { document.removeEventListener('keydown', onKey); wrap.remove(); };
  const onKey = (e) => { if(e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey); wrap.querySelector('#admShopClose').onclick = close;
  wrap.addEventListener('click', (e) => { if(e.target === wrap) close(); });
  const { data, error } = await sb.rpc('admin_shop_usage', Object.assign({ p_org: id }, adminUsageRange(adminUsage.range)));
  const body = wrap.querySelector('#admShopBody'); if(!body) return;
  if(error || !data){ body.innerHTML = `<p class="form-error">${esc(relayFmt('Usage could not be loaded'))}${error ? ': ' + esc(error.message) : ''}</p>`; return; }
  const role = p => p.role === 'mechanic' ? relayFmt('Mechanic') : p.role === 'shop' ? (p.staff_role === 'owner' ? relayFmt('Owner') : relayFmt('Office')) : relayFmt(p.role);
  const feats = ADMIN_FEATURES.map(([k]) => (data.features || []).find(f => f.feature === k) || { feature: k, n: 0, ever: 0 });
  const used = feats.filter(f => Number(f.n) > 0).length;
  body.innerHTML = `<h3>${esc(relayFmt('People'))}</h3><div class="an-scroll"><table class="an-table"><thead><tr>${['Name', 'Role', 'Last seen', 'Last sign-in'].map(h => `<th>${esc(relayFmt(h))}</th>`).join('')}</tr></thead>
      <tbody>${data.people.map(p => `<tr${p.active ? '' : ' class="adm-archived"'}><td>${esc(p.name || '—')}${p.active ? '' : ` <span class="meta">(${esc(relayFmt('inactive'))})</span>`}</td><td>${esc(role(p))}${p.no_login ? ` <span class="meta">(${esc(relayFmt('no login'))})</span>` : ''}</td>
        <td>${esc(adminWhen(p.last_seen))}</td><td>${p.last_sign_in ? esc(new Date(p.last_sign_in).toLocaleDateString()) : '—'}</td></tr>`).join('') || `<tr><td colspan="4" class="meta">${esc(relayFmt('No people.'))}</td></tr>`}</tbody></table></div>
    <h3>${esc(relayFmt('Features'))} <span class="meta">${esc(relayFmt('{k} of {n} used this period', { k: used, n: feats.length }))}</span></h3>
    <div class="an-scroll"><table class="an-table"><thead><tr>${['Feature', 'This period', 'Last used', 'Ever'].map(h => `<th>${esc(relayFmt(h))}</th>`).join('')}</tr></thead>
      <tbody>${feats.map(f => `<tr class="${Number(f.ever) ? '' : 'adm-unused'}"><td>${esc(adminFeatureLabel(f.feature))}</td><td>${Number(f.n) ? Number(f.n).toLocaleString() : '—'}</td>
        <td>${f.last_ever ? esc(adminWhen(f.last_ever)) : `<span class="meta">${esc(relayFmt('never'))}</span>`}</td><td>${Number(f.ever) ? Number(f.ever).toLocaleString() : '—'}</td></tr>`).join('')}</tbody></table></div>
    <h3>${esc(relayFmt('Sales month by month (before tax)'))}</h3>
    <div class="an-scroll"><table class="an-table"><thead><tr>${['Month', 'Invoices', 'Sales (before tax)', 'Collected'].map(h => `<th>${esc(relayFmt(h))}</th>`).join('')}</tr></thead>
      <tbody>${data.months.slice().reverse().map(m => { const [y, mo] = m.month.split('-').map(Number);
        return `<tr><td>${esc(new Date(y, mo - 1, 1).toLocaleDateString(typeof relayLocale === 'function' ? relayLocale() : undefined, { month: 'long', year: 'numeric' }))}</td><td>${Number(m.invoices)}</td><td>${adminMoney(m.sales)}</td><td>${adminMoney(m.collected)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
