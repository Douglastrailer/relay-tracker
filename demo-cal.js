// ============================================================
// RelayFleet v2.29 — Admin → Sales → Demo calendar (migration 0097, Edge Function sales-webhook).
// Douglas: "a appointments or demo schedules page on my admin account so when customer wants to schedule a demo, ai can book
// an appointment with my availability". He is available 24/7; demos are on his Google Meet link; a reminder goes the morning of.
// Here: the booked demos (upcoming by day, then past), each with the shop, who, how to reach them, the agent's note and the call;
// Done / No-show / Move / Cancel (the customer is emailed when a demo is moved or cancelled, within 5 minutes); the settings
// the agent books with (Google Meet link, length, notice, how far ahead, reminder) and days off.
// ============================================================
const DEMO_ST = { booked: 'Booked', done: 'Done', no_show: 'No-show', cancelled: 'Cancelled' };
const demoCal = { past: false, data: null };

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
    </div>
  </article>`;
}

async function renderDemoCal(){
  const host = document.getElementById('adminDemoBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  if(!host.dataset.ready){ host.innerHTML = '<p class="meta">Loading…</p>'; host.dataset.ready = '1'; }
  const data = await demoLoad();
  if(data.error){ host.innerHTML = `<div class="section-head"><h2>Demo calendar</h2></div><p class="meta">Run migration 0097 to use the Demo calendar. (${esc(data.error.message || 'error')})</p>`; return; }
  demoCal.data = data;
  const s = data.settings, tz = s.timezone || 'America/Chicago';
  const now = Date.now();
  const upcoming = data.bookings.filter(b => b.status === 'booked' && Date.parse(b.starts_at) + b.minutes * 60000 > now);
  const past = data.bookings.filter(b => !upcoming.includes(b)).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const byDay = upcoming.reduce((a, b) => { const d = demoDay(b.starts_at, tz); (a[d] = a[d] || []).push(b); return a; }, {});
  const todayKey = demoDay(new Date().toISOString(), tz);
  host.innerHTML = `<div class="section-head"><h2>Demo calendar</h2><span class="meta">Times in ${esc(tz)}</span></div>
    ${!s.demo_meet_link ? `<p class="sales-warn">Add your Google Meet link below, so every booked demo gets it.</p>` : ''}
    <div class="stat-strip demo-stats">
      <div class="stat-box"><b>${(byDay[todayKey] || []).length}</b><span>Today</span></div>
      <div class="stat-box"><b>${upcoming.filter(b => Date.parse(b.starts_at) < now + 7 * 864e5).length}</b><span>Next 7 days</span></div>
      <div class="stat-box"><b>${past.filter(b => b.status === 'done').length}</b><span>Done</span></div>
      <div class="stat-box"><b>${past.filter(b => b.status === 'no_show').length}</b><span>No-shows</span></div>
    </div>
    <h3 class="demo-h">Coming up</h3>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `<section class="demo-day"><h4>${esc(d === todayKey ? 'Today · ' + d : d)}</h4>${list.map(b => demoCard(b, tz)).join('')}</section>`).join('')
      : '<p class="meta">No demos booked yet. When a shop says yes on a sales call, the agent books it here.</p>'}
    <details class="demo-past" ${demoCal.past ? 'open' : ''}><summary>Past and cancelled (${past.length})</summary>${past.slice(0, 100).map(b => `<p class="demo-pastday meta">${esc(demoDay(b.starts_at, tz))}</p>` + demoCard(b, tz)).join('') || '<p class="meta">None yet.</p>'}</details>
    <h3 class="demo-h">Booking settings</h3>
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
    <div class="sales-list">${data.blocks.filter(x => x.day >= new Date().toISOString().slice(0, 10)).map(x => `<div class="sales-dnc-row"><b>${esc(new Date(x.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }))}</b><span class="meta">${esc(x.note || '')}</span><button type="button" class="text-btn" data-unblock="${esc(x.day)}">Remove</button></div>`).join('') || '<p class="meta">No days off.</p>'}</div>`;

  host.querySelector('.demo-past').addEventListener('toggle', e => { demoCal.past = e.target.open; });
  host.querySelectorAll('[data-demost]').forEach(btn => btn.onclick = async () => {
    const id = Number(btn.closest('[data-demoid]').dataset.demoid), st = btn.dataset.demost;
    const b = data.bookings.find(x => x.id === id);
    if(st === 'cancelled' && !(await relayConfirm({ message: `Cancel the demo with ${b.business || b.name}? They get an email saying it is cancelled.`, confirmText: 'Cancel the demo', danger: true }))) return;
    const { error } = await sb.rpc('demo_update', { p_id: id, p_status: st, p_start: null });
    if(error){ relayFail(error, 'Could not change the demo'); return; }
    recordsToast(st === 'cancelled' ? 'Cancelled. The customer is emailed within 5 minutes.' : 'Saved'); renderDemoCal();
  });
  host.querySelectorAll('[data-demomove]').forEach(btn => btn.onclick = () => demoMoveDialog(Number(btn.closest('[data-demoid]').dataset.demoid)));
  host.querySelectorAll('[data-democall]').forEach(btn => btn.onclick = () => {
    const t = document.querySelector('.dash-tab[data-target="admin-sales"]'); if(!t) return;
    if(typeof salesState !== 'undefined') salesState.view = 'calls';
    t.click();
    const id = btn.dataset.democall, find = n => { const el = document.getElementById('salesCall' + id); if(el){ el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); } else if(n > 0) setTimeout(() => find(n - 1), 300); };
    setTimeout(() => find(10), 300);
  });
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
