// ============================================================
// RelayFleet v2.29 — Admin → Sales → Demo calendar (migration 0097, Edge Function sales-webhook).
// Douglas: "a appointments or demo schedules page on my admin account so when customer wants to schedule a demo, ai can book
// an appointment with my availability". He is available 24/7; demos are on his Google Meet link; a reminder goes the morning of.
// Here: the booked demos (upcoming by day, then past), each with the shop, who, how to reach them, the agent's note and the call;
// Done / No-show / Move / Cancel (the customer is emailed when a demo is moved or cancelled, within 5 minutes); the settings
// the agent books with (Google Meet link, length, notice, how far ahead, reminder) and days off.
// v2.32 (0101): a Google Calendar-style calendar on top (Week / Day / Month in his time zone; click an empty time to book a demo
// yourself, click a demo for its details); settings and days off fold away.
// ============================================================
const DEMO_ST = { booked: 'Booked', done: 'Done', no_show: 'No-show', cancelled: 'Cancelled' };
const demoCal = { past: false, data: null, view: null, anchor: null, settings: false, tasks: [] };

// a date and time typed in a time zone ("2026-12-11T14:00") -> ISO in UTC
function demoLocalToUtc(local, tz){
  const m = String(local || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})/); if(!m) return null;
  const off = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000; };
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ms = guess - off(guess) * 60000; ms = guess - off(ms) * 60000;
  return new Date(ms).toISOString();
}
function demoUtcToLocalInput(iso, tz){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${String(+p.hour % 24).padStart(2, '0')}:${p.minute}`;
}
const demoFmt = (iso, tz, o) => { try { return new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz }, o)).format(new Date(iso)); } catch(_){ return new Date(iso).toLocaleString(); } };
const demoDay = (iso, tz) => demoFmt(iso, tz, { weekday: 'long', month: 'long', day: 'numeric' });
const demoTime = (iso, tz) => demoFmt(iso, tz, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

async function demoLoad(){
  const [s, b, bl] = await Promise.all([
    sb.from('sales_settings').select('id, timezone, demo_minutes, demo_notice_hours, demo_days_ahead, demo_meet_link, demo_reminder').eq('id', 1).maybeSingle(),
    sb.from('demo_bookings').select('*').order('starts_at', { ascending: true }).limit(500),
    sb.from('demo_blocks').select('*').order('day', { ascending: true })]);
  const err = s.error || b.error || bl.error;
  if(err) return { error: err };
  return { settings: s.data || {}, bookings: b.data || [], blocks: bl.data || [] };
}

function demoCard(b, tz){
  const theirs = b.customer_tz && b.customer_tz !== tz ? ` · ${esc(demoTime(b.starts_at, b.customer_tz))} their time` : '';
  const mail = b.mail_error ? `<span class="form-error">Email not sent yet: ${esc(b.mail_error)}</span>`
    : b.status === 'booked' ? `<span class="meta">${b.confirm_sent_at ? 'Confirmation emailed' : 'Confirmation is being emailed'}${b.reminder_sent_at ? ' · reminder sent' : ''}</span>` : '';
  return `<article class="demo-card st-${esc(b.status)}" data-demoid="${b.id}">
    <div class="demo-when"><b>${esc(demoTime(b.starts_at, tz))}</b><span class="meta">${b.minutes} min${theirs}</span></div>
    <div class="demo-who2"><b>${esc(b.business || b.name)}</b>
      <span>${esc(b.name)}${b.mechanics ? ' · ' + esc(b.mechanics) : ''}</span>
      <span class="demo-reach2">${b.phone ? `<a href="tel:${esc(b.phone)}">${esc(typeof salesPhone === 'function' ? salesPhone(b.phone) : b.phone)}</a>` : ''}${b.email ? `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ''}</span>
      ${b.note ? `<span class="meta">${esc(b.note)}</span>` : ''}${mail}</div>
    <div class="demo-acts">
      ${b.status === 'booked' ? `${b.meet_link ? `<a class="btn-primary demo-meet" href="${esc(b.meet_link)}" target="_blank" rel="noopener">Google Meet</a>` : ''}
        <button type="button" class="ghost-btn" data-demost="done">Done</button><button type="button" class="ghost-btn" data-demost="no_show">No-show</button>
        <button type="button" class="ghost-btn" data-demomove>Move</button><button type="button" class="text-btn danger" data-demost="cancelled">Cancel</button>`
        : `<span class="sales-tag tone-${b.status === 'done' ? 'good' : b.status === 'no_show' ? 'warn' : 'muted'}">${esc(DEMO_ST[b.status] || b.status)}</span>`}
      ${b.sales_call_id ? `<button type="button" class="text-btn" data-democall="${b.sales_call_id}">The call</button>` : ''}
      ${b.lead_id ? `<button type="button" class="text-btn" data-democrm="${b.lead_id}">CRM card</button>` : ''}
    </div>
  </article>`;
}

// ---------- v2.32: the calendar (Google Calendar style, like the shops' Schedule page) ----------
// Douglas: "work like how google calendar works, like appointments page on customers accounts". Week (computer), Day (phone),
// Month. Everything is drawn in the settings' time zone (Douglas's), whatever the device's own zone is.
const DEMO_DAY = 864e5;
const demoYmd = d => d.toISOString().slice(0, 10);                         // a plain date: 'YYYY-MM-DD' (UTC midnight = that date)
const demoDate = ymd => new Date(ymd + 'T00:00:00Z');
const demoAddDays = (ymd, n) => demoYmd(new Date(demoDate(ymd).getTime() + n * DEMO_DAY));
// where a moment falls in a time zone: its date and minute of the day
function demoParts(iso, tz){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
}
const demoToday = tz => demoParts(new Date().toISOString(), tz).ymd;
function demoRange(){
  const a = demoCal.anchor;
  if(demoCal.view === 'day') return [a];
  if(demoCal.view === 'week'){ const wd = (demoDate(a).getUTCDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => demoAddDays(a, i - wd)); }   // weeks start on Monday
  const first = a.slice(0, 8) + '01', wd = (demoDate(first).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => demoAddDays(first, i - wd));
}
const demoFmtYmd = (ymd, o) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'UTC' }, o)).format(demoDate(ymd));
function demoTitle(days){
  if(demoCal.view === 'month') return demoFmtYmd(demoCal.anchor, { month: 'long', year: 'numeric' });
  if(demoCal.view === 'day') return demoFmtYmd(days[0], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const a = days[0], b = days[6];
  return a.slice(0, 7) === b.slice(0, 7) ? `${demoFmtYmd(a, { month: 'long', day: 'numeric' })} – ${demoFmtYmd(b, { day: 'numeric' })}, ${b.slice(0, 4)}`
    : `${demoFmtYmd(a, { month: 'short', day: 'numeric' })} – ${demoFmtYmd(b, { month: 'short', day: 'numeric' })}, ${b.slice(0, 4)}`;
}
// side by side when demos overlap
function demoLayout(items){
  const sorted = items.slice().sort((a, b) => a.s - b.s || b.e - a.e), out = []; let cl = [], end = -1;
  const flush = () => { const cols = []; cl.forEach(it => { let c = cols.findIndex(e => e <= it.s); if(c < 0){ c = cols.length; cols.push(0); } cols[c] = it.e; it.col = c; }); cl.forEach(it => { it.cols = cols.length; out.push(it); }); cl = []; };
  sorted.forEach(it => { if(cl.length && it.s >= end){ flush(); end = -1; } cl.push(it); end = Math.max(end, it.e); });
  if(cl.length) flush();
  return out;
}
const DEMO_PX = 72;
function demoGrid(days, data, tz){
  const s = data.settings, today = demoToday(tz), now = demoParts(new Date().toISOString(), tz);
  const shown = data.bookings.map(b => ({ b, p: demoParts(b.starts_at, tz) })).filter(x => days.includes(x.p.ymd));
  const tasks = (demoCal.tasks || []).map(t => ({ t, p: demoParts(t.due_at, tz) })).filter(x => days.includes(x.p.ymd));   // v2.33: follow-ups too
  let sh = 8, eh = 18;
  shown.forEach(x => { sh = Math.min(sh, Math.floor(x.p.min / 60)); eh = Math.max(eh, Math.ceil((x.p.min + x.b.minutes) / 60)); });
  tasks.forEach(x => { sh = Math.min(sh, Math.floor(x.p.min / 60)); eh = Math.max(eh, Math.ceil((x.p.min + 20) / 60)); });
  eh = Math.min(24, Math.max(eh, sh + 1));
  const total = (eh - sh) * DEMO_PX, blocked = new Set(data.blocks.map(x => x.day));
  const soon = demoParts(new Date(Date.now() + (Number(s.demo_notice_hours) || 0) * 3600000).toISOString(), tz);
  const cols = days.map(d => {
    const items = demoLayout(shown.filter(x => x.p.ymd === d).map(x => ({ b: x.b, s: x.p.min, e: Math.min(1440, x.p.min + x.b.minutes) })));
    const blocks = items.map(it => {
      const b = it.b, top = (it.s - sh * 60) / 60 * DEMO_PX, h = Math.max(22, (it.e - it.s) / 60 * DEMO_PX);
      return `<button type="button" class="sch-ev demo-ev st-${esc(b.status)}${it.e - it.s <= 20 ? ' short' : ''}" data-demoev="${b.id}" style="top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(${(100 / it.cols * it.col).toFixed(3)}% + 2px);width:calc(${(100 / it.cols).toFixed(3)}% - 4px)"
        aria-label="${esc(demoTime(b.starts_at, tz) + ', ' + (b.business || b.name) + ', ' + (DEMO_ST[b.status] || b.status))}">
        <span class="sch-ev-time">${esc(demoFmt(b.starts_at, tz, { hour: 'numeric', minute: '2-digit' }))}${b.status !== 'booked' ? ' · ' + esc(DEMO_ST[b.status] || b.status) : ''}</span><b>${esc(b.business || b.name)}</b>${b.business && b.name ? `<span class="sch-ev-reason">${esc(b.name)}</span>` : ''}</button>`;
    }).join('') + tasks.filter(x => x.p.ymd === d).map(x => `<button type="button" class="demo-task${Date.parse(x.t.due_at) < Date.now() ? ' late' : ''}" data-demotask="${x.t.lead_id}" style="top:${((x.p.min - sh * 60) / 60 * DEMO_PX).toFixed(1)}px" title="${esc(x.t.title + ' · ' + (x.t.business || ''))}">✓ ${esc(x.t.title)} · ${esc(x.t.business || '')}</button>`).join('');
    // greyed: the past and anything sooner than the notice (the AI never books there; Douglas still can)
    const greyTo = d < today ? total : d === soon.ymd ? (soon.min - sh * 60) / 60 * DEMO_PX : d < soon.ymd ? total : 0;
    const nowTop = d === today ? (now.min - sh * 60) / 60 * DEMO_PX : -1;
    return `<div class="sch-col demo-col${d === today ? ' is-today' : ''}${blocked.has(d) ? ' is-off' : ''}" data-demoday="${d}" style="height:${total}px">
      ${greyTo > 0 ? `<div class="demo-grey" style="height:${Math.min(total, greyTo).toFixed(1)}px"></div>` : ''}
      ${blocked.has(d) ? '<span class="demo-offlabel">Day off</span>' : ''}${blocks}
      ${nowTop >= 0 && nowTop <= total ? `<div class="sch-now" style="top:${nowTop.toFixed(1)}px" aria-hidden="true"></div>` : ''}</div>`;
  }).join('');
  const heads = days.map(d => `<div class="sch-head${d === today ? ' is-today' : ''}">${esc(demoFmtYmd(d, { weekday: 'short' }))} <b>${+d.slice(8)}</b></div>`).join('');
  const hours = Array.from({ length: eh - sh }, (_, i) => { const hh = sh + i; return `<div class="sch-hour" style="height:${DEMO_PX}px">${hh === 0 ? '12 AM' : hh < 12 ? hh + ' AM' : hh === 12 ? '12 PM' : (hh - 12) + ' PM'}</div>`; }).join('');
  return `<div class="sch-wrap demo-wrap sch-days-${days.length}" style="--sch-hour:${DEMO_PX}px" data-demosh="${sh}">
    <div class="sch-heads"><div class="sch-gutter-head"></div>${heads}</div>
    <div class="sch-body"><div class="sch-gutter">${hours}</div>${cols}</div></div>`;
}
function demoMonth(days, data, tz){
  const today = demoToday(tz), month = demoCal.anchor.slice(0, 7), blocked = new Set(data.blocks.map(x => x.day));
  const byDay = {};
  data.bookings.forEach(b => { const d = demoParts(b.starts_at, tz).ymd; (byDay[d] = byDay[d] || []).push(b); });
  const tByDay = {}; (demoCal.tasks || []).forEach(t => { const d = demoParts(t.due_at, tz).ymd; (tByDay[d] = tByDay[d] || []).push(t); });
  return `<div class="demo-month"><div class="demo-mhead">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<div>${x}</div>`).join('')}</div>
    <div class="demo-mgrid">${days.map(d => { const list = (byDay[d] || []).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
      return `<div class="demo-mday${d.slice(0, 7) !== month ? ' other' : ''}${d === today ? ' is-today' : ''}${blocked.has(d) ? ' is-off' : ''}" data-demomday="${d}" role="button" tabindex="0" aria-label="${esc(demoFmtYmd(d, { weekday: 'long', month: 'long', day: 'numeric' }) + (list.length ? ', ' + list.length + ' demos' : ''))}">
        <span class="demo-mnum">${+d.slice(8)}</span>${blocked.has(d) ? '<span class="demo-offlabel">Day off</span>' : ''}
        ${list.slice(0, 3).map(b => `<button type="button" class="demo-mev st-${esc(b.status)}" data-demoev="${b.id}">${esc(demoFmt(b.starts_at, tz, { hour: 'numeric', minute: '2-digit' }))} ${esc(b.business || b.name)}</button>`).join('')}
        ${list.length > 3 ? `<span class="meta">+ ${list.length - 3} more</span>` : ''}
        ${(tByDay[d] || []).slice(0, 2).map(t => `<button type="button" class="demo-mtask" data-demotask="${t.lead_id}">✓ ${esc(t.title)} · ${esc(t.business || '')}</button>`).join('')}${(tByDay[d] || []).length > 2 ? `<span class="meta">+ ${(tByDay[d] || []).length - 2} follow-ups</span>` : ''}</div>`; }).join('')}</div></div>`;
}

async function renderDemoCal(){
  const host = document.getElementById('adminDemoBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  if(!host.dataset.ready){ host.innerHTML = '<p class="meta">Loading…</p>'; host.dataset.ready = '1'; }
  const data = await demoLoad();
  if(data.error){ host.innerHTML = `<div class="section-head"><h2>Demo calendar</h2></div><p class="meta">Run migration 0097 to use the Demo calendar. (${esc(data.error.message || 'error')})</p>`; return; }
  demoCal.data = data;
  const s = data.settings, tz = s.timezone || 'America/Chicago';
  if(!demoCal.view) demoCal.view = (typeof window !== 'undefined' && window.innerWidth < 760) ? 'day' : 'week';
  if(!demoCal.anchor) demoCal.anchor = demoToday(tz);
  const now = Date.now();
  const upcoming = data.bookings.filter(b => b.status === 'booked' && Date.parse(b.starts_at) + b.minutes * 60000 > now);
  const past = data.bookings.filter(b => !upcoming.includes(b)).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const byDay = upcoming.reduce((a, b) => { const d = demoDay(b.starts_at, tz); (a[d] = a[d] || []).push(b); return a; }, {});
  const todayKey = demoDay(new Date().toISOString(), tz);
  const days = demoRange();
  // v2.33 (0102): open CRM follow-ups in this range show on the calendar too (before 0102: none)
  try {
    const r = await sb.rpc('crm_tasks_between', { p_from: demoLocalToUtc(days[0] + 'T00:00', tz), p_to: demoLocalToUtc(demoAddDays(days[days.length - 1], 1) + 'T00:00', tz) });
    demoCal.tasks = r && !r.error && Array.isArray(r.data) ? r.data : [];
  } catch(_){ demoCal.tasks = []; }
  host.innerHTML = `<div class="section-head"><h2>Demo calendar</h2><span class="meta">Times in ${esc(tz)}</span></div>
    ${!s.demo_meet_link ? `<p class="sales-warn">Add your Google Meet link in Settings below, so every booked demo gets it.</p>` : ''}
    <div class="stat-strip demo-stats">
      <div class="stat-box"><b>${(byDay[todayKey] || []).length}</b><span>Today</span></div>
      <div class="stat-box"><b>${upcoming.filter(b => Date.parse(b.starts_at) < now + 7 * 864e5).length}</b><span>Next 7 days</span></div>
      <div class="stat-box"><b>${past.filter(b => b.status === 'done').length}</b><span>Done</span></div>
      <div class="stat-box"><b>${past.filter(b => b.status === 'no_show').length}</b><span>No-shows</span></div>
    </div>
    <div class="sch-bar demo-bar">
      <div class="sch-nav"><button type="button" class="ghost-btn" id="demoToday">Today</button><button type="button" class="ghost-btn" id="demoPrev" aria-label="Back">‹</button><button type="button" class="ghost-btn" id="demoNext" aria-label="Forward">›</button></div>
      <h3 id="demoTitle">${esc(demoTitle(days))}</h3>
      <div class="sch-views" role="radiogroup" aria-label="View">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, n]) => `<button type="button" role="radio" data-demoview="${k}" class="${demoCal.view === k ? 'is-on' : ''}" aria-checked="${demoCal.view === k}">${n}</button>`).join('')}</div>
      <button type="button" class="btn-primary" id="demoNew">+ Book a demo</button>
    </div>
    <div id="demoGrid">${demoCal.view === 'month' ? demoMonth(days, data, tz) : demoGrid(days, data, tz)}</div>
    <p class="meta demo-hint">${demoCal.view === 'month' ? 'Click a day to open it, or a demo for its details.' : 'Click an empty time to book a demo yourself. Grey times are in the past or sooner than your notice (the AI won\'t book there; you still can).'}</p>
    <h3 class="demo-h">Coming up</h3>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<section class="demo-day"><h4>${esc(d === todayKey ? 'Today · ' + d : d)}</h4>${list.map(b => demoCard(b, tz)).join('')}</section>`).join('')
      : '<p class="meta">No demos booked yet. When a shop says yes on a sales call, the agent books it here, or click a time above to book one yourself.</p>'}
    <details class="demo-past" ${demoCal.past ? 'open' : ''}><summary>Past and cancelled (${past.length})</summary>${past.slice(0, 100).map(b => `<p class="demo-pastday meta">${esc(demoDay(b.starts_at, tz))}</p>` + demoCard(b, tz)).join('') || '<p class="meta">None yet.</p>'}</details>
    <details class="demo-settings-box" ${demoCal.settings || !s.demo_meet_link ? 'open' : ''}><summary>Settings: booking and days off</summary>
    <form class="sales-form demo-settings" id="demoSet">
      <label>Your Google Meet link<input id="dsMeet" type="url" maxlength="200" placeholder="https://meet.google.com/abc-defg-hij" value="${esc(s.demo_meet_link || '')}"></label>
      <div class="sales-two">
        <label>Demo length<select id="dsLen">${[15, 30, 45, 60].map(n => `<option value="${n}" ${Number(s.demo_minutes) === n ? 'selected' : ''}>${n} minutes</option>`).join('')}</select></label>
        <label>Not sooner than<select id="dsNotice">${[0, 1, 2, 4, 12, 24, 48].map(n => `<option value="${n}" ${Number(s.demo_notice_hours) === n ? 'selected' : ''}>${n === 0 ? 'Any time' : n + (n === 1 ? ' hour' : ' hours') + ' ahead'}</option>`).join('')}</select></label>
      </div>
      <div class="sales-two">
        <label>Book up to<select id="dsAhead">${[3, 7, 14, 21, 30, 60].map(n => `<option value="${n}" ${Number(s.demo_days_ahead) === n ? 'selected' : ''}>${n} days ahead</option>`).join('')}</select></label>
        <label class="sales-check"><input type="checkbox" id="dsRem" ${s.demo_reminder !== false ? 'checked' : ''}> Email a reminder the morning of the demo</label>
      </div>
      <p class="meta">Open for booking 24/7. Block the days you don't take demos below.</p>
      <div class="form-actions"><button type="submit" class="btn-primary">Save</button></div>
    </form>
    <h3 class="demo-h">Days off</h3>
    <form class="sales-tools" id="demoBlockForm"><input type="date" id="dbDay" aria-label="Day off"><input type="text" id="dbNote" maxlength="200" placeholder="Note (optional)" aria-label="Note"><button type="submit" class="ghost-btn">Block this day</button></form>
    <div class="sales-list">${data.blocks.filter(x => x.day >= new Date().toISOString().slice(0, 10)).map(x => `<div class="sales-dnc-row"><b>${esc(new Date(x.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}</b><span class="meta">${esc(x.note || '')}</span><button type="button" class="text-btn" data-unblock="${esc(x.day)}">Remove</button></div>`).join('') || '<p class="meta">No days off.</p>'}</div>
    </details>`;

  const step = demoCal.view === 'day' ? 1 : demoCal.view === 'week' ? 7 : 0;
  const move = dir => { if(step) demoCal.anchor = demoAddDays(demoCal.anchor, dir * step);
    else { const d = demoDate(demoCal.anchor.slice(0, 8) + '01'); d.setUTCMonth(d.getUTCMonth() + dir); demoCal.anchor = demoYmd(d); } renderDemoCal(); };
  host.querySelector('#demoPrev').onclick = () => move(-1);
  host.querySelector('#demoNext').onclick = () => move(1);
  host.querySelector('#demoToday').onclick = () => { demoCal.anchor = demoToday(tz); renderDemoCal(); };
  host.querySelectorAll('[data-demoview]').forEach(b => b.onclick = () => { demoCal.view = b.dataset.demoview; renderDemoCal(); });
  host.querySelector('#demoNew').onclick = () => { const t = new Date(Date.now() + Math.max(1, Number(s.demo_notice_hours) || 0) * 3600000); t.setUTCMinutes(Math.ceil(t.getUTCMinutes() / 15) * 15, 0, 0); demoBookDialog(demoUtcToLocalInput(t.toISOString(), tz)); };
  // a click on an empty time books there (the nearest 15 minutes above the click)
  host.querySelectorAll('[data-demoday]').forEach(col => col.addEventListener('click', e => {
    if(e.target.closest('[data-demoev], [data-demotask]')) return;
    const sh = Number(col.closest('[data-demosh]').dataset.demosh), r = col.getBoundingClientRect();
    const mins = Math.max(0, Math.min(1425, sh * 60 + Math.floor(((e.clientY - r.top) / DEMO_PX * 60) / 15) * 15));
    demoBookDialog(`${col.dataset.demoday}T${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`);
  }));
  host.querySelectorAll('[data-demomday]').forEach(c => {
    const open = e => { if(e.target.closest('[data-demoev], [data-demotask]')) return; demoCal.anchor = c.dataset.demomday; demoCal.view = 'day'; renderDemoCal(); };
    c.addEventListener('click', open); c.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(e); } });
  });
  host.querySelectorAll('[data-demoev]').forEach(b => b.onclick = e => { e.stopPropagation(); demoOpen(Number(b.dataset.demoev)); });
  host.querySelectorAll('[data-demotask]').forEach(b => b.onclick = e => { e.stopPropagation(); if(typeof crmOpen === 'function') crmOpen(Number(b.dataset.demotask)); });
  host.querySelector('.demo-past').addEventListener('toggle', e => { demoCal.past = e.target.open; });
  host.querySelector('.demo-settings-box').addEventListener('toggle', e => { demoCal.settings = e.target.open; });
  demoWire(host);
  host.querySelector('#demoSet').onsubmit = async e => {
    e.preventDefault();
    const meet = host.querySelector('#dsMeet').value.trim();
    if(meet && !/^https:\/\//.test(meet)){ relayNotice('The Google Meet link starts with https://'); return; }
    const { error } = await sb.from('sales_settings').update({ demo_meet_link: meet || null, demo_minutes: Number(host.querySelector('#dsLen').value), demo_notice_hours: Number(host.querySelector('#dsNotice').value),
      demo_days_ahead: Number(host.querySelector('#dsAhead').value), demo_reminder: host.querySelector('#dsRem').checked }).eq('id', 1);
    if(error){ relayFail(error, 'Could not save the settings'); return; }
    recordsToast('Saved'); renderDemoCal();
  };
  host.querySelector('#demoBlockForm').onsubmit = async e => {
    e.preventDefault(); const day = host.querySelector('#dbDay').value; if(!day) return;
    const { error } = await sb.from('demo_blocks').insert([{ day, note: host.querySelector('#dbNote').value.trim() || null }]);
    if(error){ relayFail(error, 'Could not block the day'); return; }
    recordsToast('Day blocked'); renderDemoCal();
  };
  host.querySelectorAll('[data-unblock]').forEach(btn => btn.onclick = async () => {
    const { error } = await sb.from('demo_blocks').delete().eq('day', btn.dataset.unblock);
    if(error){ relayFail(error, 'Could not remove it'); return; }
    renderDemoCal();
  });
}

// the buttons on a demo card (in the list and in the details window)
function demoWire(root){
  const data = demoCal.data;
  root.querySelectorAll('[data-demost]').forEach(btn => btn.onclick = async () => {
    const id = Number(btn.closest('[data-demoid]').dataset.demoid), st = btn.dataset.demost;
    const b = data.bookings.find(x => x.id === id);
    if(st === 'cancelled' && !(await relayConfirm({ message: `Cancel the demo with ${b.business || b.name}? They get an email saying it is cancelled.`, confirmText: 'Cancel the demo', danger: true }))) return;
    const { error } = await sb.rpc('demo_update', { p_id: id, p_status: st, p_start: null });
    if(error){ relayFail(error, 'Could not change the demo'); return; }
    if(root !== document.getElementById('adminDemoBox') && typeof closeFormSheet === 'function') closeFormSheet(true);
    recordsToast(st === 'cancelled' ? 'Cancelled. The customer is emailed within 5 minutes.' : 'Saved'); renderDemoCal();
  });
  root.querySelectorAll('[data-demomove]').forEach(btn => btn.onclick = () => demoMoveDialog(Number(btn.closest('[data-demoid]').dataset.demoid)));
  root.querySelectorAll('[data-democall]').forEach(btn => btn.onclick = () => {
    if(typeof closeFormSheet === 'function' && root !== document.getElementById('adminDemoBox')) closeFormSheet(true);
    const t = document.querySelector('.dash-tab[data-target="admin-sales"]'); if(!t) return;
    if(typeof salesState !== 'undefined') salesState.view = 'calls';
    t.click();
    const id = btn.dataset.democall, find = n => { const el = document.getElementById('salesCall' + id); if(el){ el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); } else if(n > 0) setTimeout(() => find(n - 1), 300); };
    setTimeout(() => find(10), 300);
  });
  root.querySelectorAll('[data-democrm]').forEach(btn => btn.onclick = () => { if(typeof crmOpen === 'function') crmOpen(Number(btn.dataset.democrm)); });
}

// a demo clicked on the calendar: its card in a window
function demoOpen(id){
  const data = demoCal.data, b = data && data.bookings.find(x => x.id === id); if(!b) return;
  const tz = data.settings.timezone || 'America/Chicago';
  const el = document.createElement('div'); el.className = 'demo-open';
  el.innerHTML = `<p class="demo-open-when"><b>${esc(demoDay(b.starts_at, tz))}</b>, ${esc(demoTime(b.starts_at, tz))}</p>${demoCard(b, tz)}`;
  demoWire(el);
  openFormSheet(b.business || b.name, [el]);
}

// book a demo by hand (0101): the customer gets the same email and calendar invite as an AI booking
const DEMO_TZS = [['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']];
function demoBookDialog(local, pre){
  pre = pre || {};
  const data = demoCal.data; if(!data) return;
  const s = data.settings, tz = s.timezone || 'America/Chicago';
  const f = document.createElement('form'); f.className = 'sales-form';
  f.innerHTML = `<div class="sales-two"><label>Day and time (${esc(tz)})<input type="datetime-local" id="dbkWhen" step="900" value="${esc(local)}" required></label>
      <label>Length<select id="dbkLen">${[15, 30, 45, 60].map(n => `<option value="${n}" ${Number(s.demo_minutes) === n ? 'selected' : ''}>${n} minutes</option>`).join('')}</select></label></div>
    <div class="sales-two"><label>Shop<input type="text" id="dbkBiz" maxlength="160" placeholder="Business name" value="${esc(pre.business || '')}"></label><label>Person<input type="text" id="dbkName" maxlength="120" placeholder="Who you meet" value="${esc(pre.name || '')}"></label></div>
    <div class="sales-two"><label>Email (for the Google Meet invite)<input type="email" id="dbkEmail" maxlength="200" value="${esc(pre.email || '')}"></label><label>Phone<input type="tel" id="dbkPhone" maxlength="20" value="${esc(pre.phone || '')}"></label></div>
    <label>Their time zone<select id="dbkTz">${DEMO_TZS.map(([z, n]) => `<option value="${z}" ${z === tz ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Note<textarea id="dbkNote" rows="2" maxlength="1000"></textarea></label>
    <p class="meta">With an email, they get the Google Meet link and a calendar invite within 5 minutes. The demo also goes on their CRM card.</p>
    <div class="form-actions"><button type="submit" class="btn-primary">Book the demo</button></div>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const g = id => f.querySelector(id).value.trim();
    const iso = demoLocalToUtc(g('#dbkWhen'), tz);
    if(!iso){ relayNotice('Pick a day and time.'); return; }
    if(!g('#dbkBiz') && !g('#dbkName')){ relayNotice('Add the shop or the person.'); return; }
    const { error } = await sb.rpc('demo_admin_book', { p_start: iso, p: { business: g('#dbkBiz'), name: g('#dbkName'), email: g('#dbkEmail'), phone: g('#dbkPhone'),
      minutes: Number(g('#dbkLen')), time_zone: g('#dbkTz'), note: g('#dbkNote') } });
    if(error){ relayFail(error, 'Could not book the demo'); return; }
    closeFormSheet(true); recordsToast(g('#dbkEmail') ? 'Booked. The invite is emailed within 5 minutes.' : 'Booked. No email, so no invite was sent.');
    demoCal.anchor = demoParts(iso, tz).ymd; renderDemoCal();
  };
  openFormSheet('Book a demo', [f]);
}

function demoMoveDialog(id){
  const data = demoCal.data, b = data.bookings.find(x => x.id === id); if(!b) return;
  const tz = data.settings.timezone || 'America/Chicago';
  const f = document.createElement('form'); f.className = 'sales-form';
  f.innerHTML = `<p>${esc(b.business || b.name)} · now ${esc(demoDay(b.starts_at, tz))}, ${esc(demoTime(b.starts_at, tz))}</p>
    <label>New day and time (${esc(tz)})<input type="datetime-local" id="dmWhen" step="900" value="${esc(demoUtcToLocalInput(b.starts_at, tz))}"></label>
    <p class="meta">The customer gets an email with the new time and an updated calendar invite.</p>
    <div class="form-actions"><button type="submit" class="btn-primary">Move the demo</button></div>`;
  f.onsubmit = async e => {
    e.preventDefault();
    const iso = demoLocalToUtc(f.querySelector('#dmWhen').value, tz);
    if(!iso){ relayNotice('Pick a day and time.'); return; }
    const { error } = await sb.rpc('demo_update', { p_id: id, p_status: null, p_start: iso });
    if(error){ relayFail(error, 'Could not move the demo'); return; }
    closeFormSheet(); recordsToast('Moved. The customer is emailed within 5 minutes.'); renderDemoCal();
  };
  openFormSheet('Move the demo', [f]);
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="admin-demos"]')) setTimeout(renderDemoCal, 0);
});
