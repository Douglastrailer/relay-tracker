// ============================================================
// RelayFleet v2.33 — Admin → Sales: one page, 3 tabs (migration 0102).
// Douglas (11 Dec 2026): "i want these 3 to work together and be more efficient and be more cooperative, CRM Sales Calls and
// Demo Calendar". His answer: one Sales page with 3 tabs. The menu shows one "Sales" item; the three pages (CRM board,
// Sales calls, Demo calendar) stay as they are underneath and become the tabs Pipeline / Calls / Calendar, with a shared
// "Today" bar on top: live calls, today's demos, follow-ups due, AI call-backs due. Every shop opens the same CRM panel.
// Old links still work (?open=crm, ?open=salescall, the phone alerts): they open the right tab.
// v2.36 (Douglas, 12 Dec 2026: "everything is disorganized and a waste of space"): the Today numbers are one slim line next to
// the tabs (it scrolls sideways on a phone), not four big boxes; the board and the calendar start right under it.
// ============================================================
const SALES_HUB_TABS = [['admin-crm', 'Pipeline'], ['admin-sales', 'Calls'], ['admin-demos', 'Calendar']];
const SALESHUB = { today: null, timer: null, loading: false };
function salesHubLast(){ try { const t = localStorage.getItem('relaySalesTab'); return SALES_HUB_TABS.some(x => x[0] === t) ? t : 'admin-crm'; } catch(_){ return 'admin-crm'; } }
function salesHubActive(){ const p = SALES_HUB_TABS.find(([id]) => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); }); return p ? p[0] : null; }
const salesHubTab = id => document.querySelector(`.dash-tab[data-target="${id}"]`);

function salesHubTodayHtml(){
  const t = SALESHUB.today; if(!t) return '';
  const tz = t.timezone || 'America/Chicago';
  const time = iso => { try { return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso)); } catch(_){ return ''; } };
  const demos = (t.demos || []), next = demos.find(d => d.status === 'booked' && Date.parse(d.starts_at) + (d.minutes || 15) * 60000 > Date.now());
  const item = (go, n, label, extra, tone) => `<button type="button" class="hub-today-item${n ? ' has' : ''}${tone ? ' ' + tone : ''}" data-hubgo="${go}"><b>${n}</b><span>${esc(label)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</button>`;
  return `<div class="hub-today" role="group" aria-label="Today">
    ${item('calls', Number(t.live_calls) || 0, Number(t.live_calls) === 1 ? 'live call' : 'live calls', '', Number(t.live_calls) ? 'live' : '')}
    ${item('calendar', demos.length, demos.length === 1 ? 'demo today' : 'demos today', next ? `next ${time(next.starts_at)} · ${next.business || ''}` : '')}
    ${item('due', Number(t.tasks_due) || 0, Number(t.tasks_due) === 1 ? 'follow-up due' : 'follow-ups due', Number(t.tasks_late) ? `${t.tasks_late} late` : '', Number(t.tasks_late) ? 'late' : '')}
    ${item('callbacks', Number(t.callbacks_due) || 0, Number(t.callbacks_due) === 1 ? 'AI call-back due' : 'AI call-backs due', '')}
  </div>`;
}

function salesHubRender(){
  const active = salesHubActive();
  document.querySelectorAll('.sales-hubbar').forEach(bar => {
    bar.innerHTML = `<div class="hub-tabs" role="tablist" aria-label="Sales">${SALES_HUB_TABS.map(([id, name]) =>
      `<button type="button" role="tab" class="hub-tab${id === active ? ' on' : ''}" aria-selected="${id === active}" data-hubtab="${id}">${esc(name)}</button>`).join('')}</div>${salesHubTodayHtml()}`;
    bar.querySelectorAll('[data-hubtab]').forEach(b => b.onclick = () => salesHubOpen(b.dataset.hubtab));
    bar.querySelectorAll('[data-hubgo]').forEach(b => b.onclick = () => salesHubGo(b.dataset.hubgo));
  });
}

async function salesHubLoad(){
  if(SALESHUB.loading || typeof sb === 'undefined') return;
  SALESHUB.loading = true;
  try { const { data, error } = await sb.rpc('sales_today'); SALESHUB.today = error ? null : data; } catch(_){ SALESHUB.today = null; }
  SALESHUB.loading = false;
  salesHubRender();
}

function salesHubOpen(id){ const t = salesHubTab(id); if(t) t.click(); }

// the Today numbers take you where the work is
function salesHubGo(what){
  if(what === 'calls'){ if(typeof salesState !== 'undefined') salesState.view = 'calls'; salesHubOpen('admin-sales'); }
  else if(what === 'callbacks'){ if(typeof salesState !== 'undefined'){ salesState.view = 'numbers'; salesState.tab = 'call_back'; } salesHubOpen('admin-sales'); }
  else if(what === 'calendar'){ if(typeof demoCal !== 'undefined'){ demoCal.view = 'day'; demoCal.anchor = null; } salesHubOpen('admin-demos'); }
  else if(what === 'due'){ salesHubOpen('admin-crm'); setTimeout(() => { const d = document.querySelector('.crm-due'); if(d) d.scrollIntoView({ block: 'start' }); }, 400); }
}

// the menu: one "Sales" item; the three pages underneath are its tabs
function salesHubMark(){
  const main = document.querySelector('.dash-tab[data-saleshub]'); if(!main) return;
  const on = !!salesHubActive();
  main.classList.toggle('active', on);
  if(on) main.setAttribute('aria-current', 'page'); else main.removeAttribute('aria-current');
}
document.addEventListener('click', e => {
  const t = e.target.closest && e.target.closest('.dash-tab'); if(!t) return;
  if(t.hasAttribute('data-saleshub')){ setTimeout(() => salesHubOpen(salesHubLast()), 0); return; }
  const id = t.dataset.target;
  if(SALES_HUB_TABS.some(x => x[0] === id)){
    try { localStorage.setItem('relaySalesTab', id); } catch(_){}
    setTimeout(() => { salesHubMark(); salesHubRender(); salesHubLoad(); }, 0);
  }
});
// the Today bar stays fresh while a Sales tab is on screen
(function salesHubTick(){
  const tick = () => { if(salesHubActive() && typeof session !== 'undefined' && session && session.role === 'admin') salesHubLoad(); };
  if(typeof everyWhileVisible === 'function') everyWhileVisible(tick, 30000); else setInterval(tick, 30000);
})();
