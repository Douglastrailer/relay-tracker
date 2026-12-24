// ============================================================
// Relay v2.10 — the Dashboard's "How it's going" and "Needs attention" (ideas from Douglas's review of BigShop, 2 Dec 2026).
//  - How it's going: Today / This week / This month, each number with its change against the same stretch of the period
//    before ("+12% vs last week"). Money only for people with billing; everyone sees work orders finished.
//  - Needs attention: work orders with no activity for 7+ days, finished work not invoiced, draft invoices not sent,
//    overdue invoices, estimates waiting 3+ days for the customer, parts at or below their minimum. Each opens the list.
// Reads existing tables only (no database change); the database rules decide what each person sees.
// ============================================================
const INS = { period: 'week', busy: false, last: 0, active: [] };
try { const p = localStorage.getItem('relay_ins_period'); if(['today', 'week', 'month'].includes(p)) INS.period = p; } catch(e){}
const INS_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const INS_STALE_DAYS = 7, INS_EST_DAYS = 3;

// the period and the same stretch of the one before (so Tuesday 10:00 compares with last Tuesday 10:00)
function insRange(p, now){
  now = now || new Date();
  const s = new Date(now); s.setHours(0, 0, 0, 0);
  let ps, pe;
  if(p === 'today'){ ps = new Date(s); ps.setDate(ps.getDate() - 1); pe = new Date(now); pe.setDate(pe.getDate() - 1); }
  else if(p === 'month'){
    s.setDate(1);
    ps = new Date(s); ps.setMonth(ps.getMonth() - 1);
    pe = new Date(now); pe.setDate(1); pe.setMonth(pe.getMonth() - 1);
    pe.setDate(Math.min(now.getDate(), new Date(pe.getFullYear(), pe.getMonth() + 1, 0).getDate()));
    pe.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0);
  } else {   // week: Monday to now
    s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
    ps = new Date(s); ps.setDate(ps.getDate() - 7); pe = new Date(now); pe.setDate(pe.getDate() - 7);
  }
  return { s, e: now, ps, pe };
}
const insDay = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
function insChange(cur, prev){
  if(!prev && !cur) return { txt: '', cls: '' };
  if(!prev) return { txt: INS_T('new'), cls: 'up' };
  const pct = Math.round((cur - prev) / Math.abs(prev) * 100);
  return { txt: (pct > 0 ? '+' : '') + pct + '%', cls: pct > 0 ? 'up' : pct < 0 ? 'down' : '' };
}

function insMount(){
  const tiles = document.getElementById('todayTiles'); if(!tiles) return null;
  let box = document.getElementById('insBox');
  if(!box){
    box = document.createElement('div'); box.id = 'insBox'; box.className = 'ins-box';
    box.innerHTML = `<div class="ins-attn hidden" id="insAttn" role="region" aria-label="${esc(INS_T('Needs attention'))}"></div>
      <section class="ins-period" id="insPeriod" aria-label="${esc(INS_T("How it's going"))}">
        <div class="ins-head"><h3>${esc(INS_T("How it's going"))}</h3>
          <div class="ins-chips" role="group" aria-label="${esc(INS_T('Period'))}">${[['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(([k, l]) =>
            `<button type="button" class="ins-chip${INS.period === k ? ' on' : ''}" data-insp="${k}" aria-pressed="${INS.period === k}">${esc(INS_T(l))}</button>`).join('')}</div></div>
        <div class="ins-cards" id="insCards"></div></section>`;
    tiles.insertAdjacentElement('afterend', box);
    box.querySelectorAll('[data-insp]').forEach(b => b.onclick = () => {
      INS.period = b.dataset.insp; try { localStorage.setItem('relay_ins_period', INS.period); } catch(e){}
      box.querySelectorAll('[data-insp]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      insLoadPeriod();
    });
  }
  return box;
}

// ---------- How it's going ----------
async function insLoadPeriod(){
  const cards = document.getElementById('insCards'); if(!cards || typeof session === 'undefined' || !session || !session.orgId) return;
  const billing = typeof can !== 'function' || can('billing');
  const r = insRange(INS.period), from = r.ps.toISOString();
  const want = INS.period;
  const [jobs, invs, pays] = await Promise.all([
    sb.from('jobs').select('completed_at').eq('org_id', session.orgId).gte('completed_at', from).in('status', ['complete', 'invoiced', 'paid']).limit(5000),
    billing ? sb.from('invoices').select('total, created_at').eq('org_id', session.orgId).eq('kind', 'invoice').not('status', 'in', '(draft,void)').gte('created_at', from).limit(5000) : Promise.resolve({ data: null }),
    billing ? sb.from('payments').select('amount, paid_on, kind').eq('kind', 'payment').gte('paid_on', insDay(r.ps)).limit(5000) : Promise.resolve({ data: null })
  ]);
  if(want !== INS.period) return;   // the person clicked another period meanwhile
  const inCur = t => { const d = new Date(t); return d >= r.s && d <= r.e; }, inPrev = t => { const d = new Date(t); return d >= r.ps && d <= r.pe; };
  const dayCur = d => d >= insDay(r.s) && d <= insDay(r.e), dayPrev = d => d >= insDay(r.ps) && d <= insDay(r.pe);
  const vs = { today: 'vs yesterday', week: 'vs last week', month: 'vs last month' }[INS.period];
  const card = (label, cur, prev, fmt, key) => { const c = insChange(cur, prev);
    return `<div class="ins-card" data-inscard="${key}"><span class="ins-label">${esc(INS_T(label))}</span><b>${esc(fmt(cur))}</b>`
      + `<span class="ins-vs">${c.txt ? `<i class="${c.cls}">${esc(c.txt)}</i> ` : ''}${esc(INS_T(vs))}: ${esc(fmt(prev))}</span></div>`; };
  const count = n => String(n), money = n => (typeof shopMoney0 === 'function' ? shopMoney0(n) : '$' + Math.round(n));
  const J = (jobs.data || []).map(x => x.completed_at);
  let html = '';
  if(billing){
    const I = invs.data || [], P = pays.data || [];
    const iCur = I.filter(x => inCur(x.created_at)), iPrev = I.filter(x => inPrev(x.created_at));
    const sum = (a, k) => a.reduce((s, x) => s + Number(x[k] || 0), 0);
    html += card('Invoiced', sum(iCur, 'total'), sum(iPrev, 'total'), money, 'invoiced')
      + card('Payments in', sum(P.filter(x => dayCur(x.paid_on)), 'amount'), sum(P.filter(x => dayPrev(x.paid_on)), 'amount'), money, 'paid')
      + card('Average invoice', iCur.length ? sum(iCur, 'total') / iCur.length : 0, iPrev.length ? sum(iPrev, 'total') / iPrev.length : 0, money, 'avg');
  }
  html += card('Work orders finished', J.filter(inCur).length, J.filter(inPrev).length, count, 'done');
  cards.innerHTML = html;
}

// ---------- Needs attention ----------
async function insLoadAttention(active){
  const box = document.getElementById('insAttn'); if(!box || typeof session === 'undefined' || !session || !session.orgId) return;
  const billing = typeof can !== 'function' || can('billing'), parts = typeof can !== 'function' || can('inventory');
  const now = Date.now(), staleCut = now - INS_STALE_DAYS * 86400000, today = insDay(new Date());
  const stale = (active || []).filter(j => new Date(j.updated_at || j.created_at).getTime() < staleCut)
    .sort((a, b) => new Date(a.updated_at || a.created_at) - new Date(b.updated_at || b.created_at));
  const [ready, drafts, overdue, est, low] = await Promise.all([
    sb.from('jobs').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('status', 'complete'),
    billing ? sb.from('invoices').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('kind', 'invoice').eq('status', 'draft') : Promise.resolve({}),
    billing ? sb.from('invoices').select('total, amount_paid, credited_amount, written_off_amount').eq('org_id', session.orgId).eq('kind', 'invoice').in('status', ['unpaid', 'sent']).lt('due_date', today).limit(5000) : Promise.resolve({}),
    billing ? sb.from('invoices').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('kind', 'estimate').eq('status', 'sent').lt('sent_at', new Date(now - INS_EST_DAYS * 86400000).toISOString()) : Promise.resolve({}),
    parts ? sb.from('stock_on_hand').select('item_id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('low', true) : Promise.resolve({})
  ]);
  const owed = (overdue.data || []).reduce((s, x) => s + Math.max(0, Number(x.total || 0) - Number(x.amount_paid || 0) - Number(x.credited_amount || 0) - Number(x.written_off_amount || 0)), 0);
  const nOver = (overdue.data || []).length;
  const items = [];
  if(stale.length) items.push(['stale', 'warn', INS_T(stale.length === 1 ? '{n} work order with no activity for 7+ days' : '{n} work orders with no activity for 7+ days', { n: stale.length }),
    stale.slice(0, 3).map(j => (j.ro_number || '#' + j.id) + ' (' + Math.floor((now - new Date(j.updated_at || j.created_at).getTime()) / 86400000) + 'd)').join(', ') + (stale.length > 3 ? ' ' + INS_T('and {n} more', { n: stale.length - 3 }) : ''), INS_T('Review')]);
  if(ready.count) items.push(['toinvoice', 'good', INS_T(ready.count === 1 ? '{n} finished work order not invoiced yet' : '{n} finished work orders not invoiced yet', { n: ready.count }), INS_T('The work is done: invoice it to get paid.'), INS_T('Invoice them')]);
  if(drafts.count) items.push(['drafts', 'info', INS_T(drafts.count === 1 ? '{n} draft invoice not sent' : '{n} draft invoices not sent', { n: drafts.count }), INS_T('Check and send them.'), INS_T('Open')]);
  if(nOver) items.push(['overdue', 'bad', INS_T(nOver === 1 ? '{n} overdue invoice' : '{n} overdue invoices', { n: nOver }), INS_T('{m} past the due date', { m: typeof shopMoney === 'function' ? shopMoney(owed) : '$' + owed.toFixed(2) }), INS_T('Past due')]);
  if(est.count) items.push(['estimates', 'warn', INS_T(est.count === 1 ? '{n} estimate waiting 3+ days for the customer' : '{n} estimates waiting 3+ days for the customer', { n: est.count }), INS_T('A short reminder often gets the answer.'), INS_T('Open')]);
  if(low.count) items.push(['lowstock', 'warn', INS_T(low.count === 1 ? '{n} part at or below its minimum' : '{n} parts at or below their minimum', { n: low.count }), INS_T('Order before the next job needs it.'), INS_T('Parts')]);
  box.classList.toggle('hidden', !items.length);
  box.innerHTML = items.length ? `<div class="ins-head"><h3>${esc(INS_T('Needs attention'))}</h3><span class="ins-count">${items.length}</span></div>`
    + items.map(([k, tone, title, sub, act]) => `<button type="button" class="ins-alert ins-${tone}" data-insgo="${k}"><span class="ins-dot" aria-hidden="true"></span>`
      + `<span class="ins-text"><b>${esc(title)}</b><span>${esc(sub)}</span></span><span class="ins-act">${esc(act)} ›</span></button>`).join('') : '';
  box.querySelectorAll('[data-insgo]').forEach(b => b.onclick = () => insGo(b.dataset.insgo));
}
function insOpen(target){
  const g = typeof navGroupFor === 'function' ? navGroupFor(target) : null;
  if(g && typeof navOpen === 'function') navOpen(g.id, target); else if(typeof goToPanel === 'function') goToPanel(target);
}
function insGo(k){
  if(k === 'stale' || k === 'toinvoice'){
    const sel = document.getElementById('woFilterGroup'); if(sel) sel.value = k;
    insOpen('shop-jobs'); if(typeof renderWorkOrdersList === 'function') renderWorkOrdersList();
  } else if(k === 'drafts' || k === 'estimates') insOpen('shop-invoices');
  else if(k === 'overdue') insOpen('shop-pastdue');
  else if(k === 'lowstock') insOpen('shop-inventory');
}

// runs with every Dashboard refresh; the database is asked at most once a minute (a period click always asks)
function insRefresh(active){
  if(typeof session === 'undefined' || !session || session.role !== 'shop') return;
  if(!insMount()) return;
  INS.active = active || INS.active;
  if(INS.busy || Date.now() - INS.last < 60000) return;
  INS.busy = true; INS.last = Date.now();
  Promise.all([insLoadPeriod(), insLoadAttention(INS.active)]).catch(() => {}).finally(() => { INS.busy = false; });
}
if(typeof renderTodayTiles === 'function'){
  const insBase = renderTodayTiles;
  renderTodayTiles = async function(active, mechanics, liveCount){ const out = insBase.apply(this, arguments); insRefresh(active); return out; };
}
