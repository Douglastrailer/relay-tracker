// ============================================================
// RelayFleet — v2.68: the Time page as weekly time cards (Douglas 23 Dec: "Yes, build it"; pictures design-docs/v268-plan/).
// One row per technician for the week; a click opens that technician's time card (print it for payroll).
// Shifts (time_clock) and job time (time_entries) are the same records as before; only the page is new.
// ============================================================
const TC = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
let tc = { from: null, to: null, who: '', seg: 'cards', card: null, shifts: [], now: [], seq: 0, edit: null };
const tcDay = (d, n) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + (n || 0)); return x; };
const tcMonday = d => { const x = tcDay(d); return tcDay(x, -((x.getDay() + 6) % 7)); };
const tcYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tcHrs = (a, b) => Math.max(0, ((b ? new Date(b) : new Date()) - new Date(a)) / 3600e3);
const tcN = h => (Math.round(Number(h || 0) * 10) / 10).toFixed(1);
const tcTime = d => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const tcAdmin = () => typeof can !== 'function' || can('time_admin');
function tcLabel(){
  const a = tc.from, b = tcDay(tc.to, -1), md = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if(+a === +b) return md(a) + ', ' + a.getFullYear();
  return md(a) + ' – ' + (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? b.getDate() : md(b)) + ', ' + b.getFullYear();
}
const tcDays = () => { const out = []; for(let d = tc.from; d < tc.to; d = tcDay(d, 1)) out.push(d); return out; };
const tcSpan = () => Math.round((tc.to - tc.from) / 864e5);

// every row of the period, also when there are more than 1,000
async function tcAll(make){
  const out = [];
  for(let p = 0; p < 20; p++){
    const { data, error } = await make().range(p * 1000, p * 1000 + 999); if(error) throw error;
    out.push(...(data || [])); if((data || []).length < 1000) break;
  }
  return out;
}
async function refreshTimePage(){
  const out = document.getElementById('timeOut'); if(!out) return;
  if(!tc.from){ tc.from = tcMonday(new Date()); tc.to = tcDay(tc.from, 7); }
  const seq = ++tc.seq, a = tc.from.toISOString(), b = tc.to.toISOString();
  let ppl, ents, shifts, now;
  try {
    const p = sb.from('profiles').select('id, name, availability, active').eq('role', 'mechanic').eq('org_id', session.orgId).order('name');
    [ppl, ents, shifts, now] = await Promise.all([p,
      tcAll(() => sb.from('time_entries').select('id, job_id, mechanic_id, kind, started_at, ended_at, source, note, edited_at, jobs(ro_number, customer, vehicle)')
        .eq('org_id', session.orgId).gte('started_at', a).lt('started_at', b).order('started_at', { ascending: false }).order('id')),
      tcAll(() => sb.from('time_clock').select('id, profile_id, clock_in, clock_out, source, note, edited_at')
        .eq('org_id', session.orgId).gte('clock_in', a).lt('clock_in', b).order('clock_in', { ascending: false }).order('id')),
      sb.from('time_clock').select('profile_id, clock_in').eq('org_id', session.orgId).is('clock_out', null)]);
    if(ppl.error) throw ppl.error;
  } catch(e){ if(seq === tc.seq) out.innerHTML = `<p class="form-error">${esc(friendlyError(e).message)}</p>`; return; }
  if(seq !== tc.seq) return;   // another week was chosen meanwhile
  timeMechanics = ppl.data || []; timeEntries = ents; tc.shifts = shifts; tc.now = (now.data || []).map(s => s.profile_id);
  tcDraw();
}
// the technicians on the page: the active ones, and anybody else who has time in this period
function tcPeople(){
  const has = id => tc.shifts.some(s => s.profile_id === id) || timeEntries.some(e => e.mechanic_id === id);
  return timeMechanics.filter(m => m.active !== false || has(m.id)).map(m => {
    const sh = tc.shifts.filter(s => s.profile_id === m.id), en = timeEntries.filter(e => e.mechanic_id === m.id);
    const add = (l, f) => l.reduce((t, x) => t + f(x), 0), kind = k => add(en.filter(e => e.kind === k), e => tcHrs(e.started_at, e.ended_at));
    const clock = add(sh, s => tcHrs(s.clock_in, s.clock_out)), labor = kind('labor'), drive = kind('drive');
    return { m, sh, en, clock, labor, drive, non: Math.max(0, clock - labor - drive), eff: clock > 0 ? Math.round(labor / clock * 100) : null, on: tc.now.includes(m.id),
      days: tcDays().map(d => add(sh.filter(s => tcYmd(new Date(s.clock_in)) === tcYmd(d)), s => tcHrs(s.clock_in, s.clock_out))) };
  });
}
const tcTile = (k, v, s, c) => `<div class="pg-tile ${c || ''}"><span>${esc(TC(k))}</span><b>${v}</b><small>${s ? esc(s) : ''}</small></div>`;
function tcTiles(l, note){
  const S = k => l.reduce((t, p) => t + p[k], 0), c = S('clock'), on = l.filter(p => p.on).length;
  return tcTile('On the clock', tcN(c) + ' h', note || TC('{n} clocked in now', { n: on }), 'c-bl') + tcTile('On jobs', tcN(S('labor')) + ' h', TC('labor timers'), 'c-gr') + tcTile('Driving', tcN(S('drive')) + ' h', '', 'c-vi')
    + tcTile('Not on a job', tcN(S('non')) + ' h', TC('clocked in, no job timer'), 'c-or') + tcTile('Efficiency', c > 0 ? Math.round(S('labor') / c * 100) + '%' : '—', TC('on jobs ÷ on the clock'));
}
const tcEff = p => (p.eff == null ? '—' : `<span class="tc-eff${p.eff < 75 ? ' mid' : ''}"><i><u style="width:${Math.min(100, p.eff)}%"></u></i><b>${p.eff}%</b></span>`);
const tcCell = h => `<span class="tc-day${h ? '' : ' off'}">${h ? tcN(h) : '–'}</span>`;
const tcEdited = x => (x.edited_at || x.source === 'manual' ? ' ' + pgTag('am', TC('Edited')) : x.source === 'auto' ? ' ' + pgTag('', TC('auto')) : '');
const tcName = id => (timeMechanics.find(m => m.id === id) || {}).name || TC('Staff');

function tcDraw(){
  const out = document.getElementById('timeOut'), sel = document.getElementById('timeMechanic'); if(!out || !sel) return;
  const all = tcPeople(), ppl = all.filter(p => !tc.who || p.m.id === tc.who), card = tc.card && all.find(p => p.m.id === tc.card);
  sel.innerHTML = `<option value="">${esc(TC('All technicians'))}</option>` + timeMechanics.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join(''); sel.value = tc.who; if(sel.value !== tc.who){ tc.who = ''; sel.value = ''; }
  document.getElementById('timeWeek').textContent = tcLabel();
  document.getElementById('shop-time').classList.toggle('tc-one', !!card);
  if(card) return tcCard(card, out);
  tc.card = null;
  const sh = tc.shifts.filter(s => !tc.who || s.profile_id === tc.who), en = timeEntries.filter(e => !tc.who || e.mechanic_id === tc.who);
  out.innerHTML = `<div class="pg-tiles tc-tiles">${tcTiles(ppl)}</div><div class="pg-bar"><span class="pg-seg tc-seg">${pgSeg([['cards', 'Time cards'], ['shifts', 'Shifts', sh.length], ['jobs', 'Job time', en.length]], tc.seg, 'data-tcseg')}</span></div><div id="timeList2"></div>`;
  out.querySelectorAll('[data-tcseg]').forEach(b => b.onclick = () => { tc.seg = b.dataset.tcseg; tcDraw(); });
  const box = document.getElementById('timeList2');
  if(tc.seg === 'shifts') tcShifts(box, sh); else if(tc.seg === 'jobs') tcJobs(box, en); else tcCards(box, ppl);
}
// ---------------- the week: one row per technician ----------------
function tcCards(box, l){
  if(!l.length){ box.innerHTML = `<div class="empty-note">${esc(TC('No technicians yet.'))}</div>`; return; }
  const D = tcSpan() <= 7 ? tcDays() : [], wd = (d, w) => d.toLocaleDateString(undefined, { weekday: w || 'short' }), S = f => l.reduce((t, p) => t + f(p), 0), c = S(p => p.clock);
  box.innerHTML = `<div class="pg-card tc-wide"><table class="pg-t tc-t"><thead><tr><th>${esc(TC('Technician'))}</th>${D.map(d => `<th class="d">${esc(wd(d))} ${d.getDate()}</th>`).join('')}<th class="r">${esc(TC('Clock'))}</th><th class="r">${esc(TC('Jobs'))}</th>${D.length ? '' : `<th class="r">${esc(TC('Driving'))}</th><th class="r">${esc(TC('Not on a job'))}</th>`}<th class="r">${esc(TC('Efficiency'))}</th></tr></thead>
      <tbody>${l.map(p => `<tr data-tc="${esc(p.m.id)}"><td><span class="pg-nm">${pgAv(p.m.name)}<span><b>${esc(p.m.name)}</b>${p.on ? '<br>' + pgTag('gr', TC('Clocked in')) : ''}</span></span></td>${D.map((_, i) => `<td class="d">${tcCell(p.days[i])}</td>`).join('')}<td class="r"><b>${tcN(p.clock)} h</b></td><td class="r">${tcN(p.labor)} h</td>${D.length ? '' : `<td class="r">${tcN(p.drive)} h</td><td class="r">${tcN(p.non)} h</td>`}<td class="r">${tcEff(p)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>${esc(TC('Total'))}</td>${D.map((_, i) => { const t = S(p => p.days[i]); return `<td class="d">${t ? tcN(t) : '–'}</td>`; }).join('')}<td class="r">${tcN(c)} h</td><td class="r">${tcN(S(p => p.labor))} h</td>${D.length ? '' : `<td class="r">${tcN(S(p => p.drive))} h</td><td class="r">${tcN(S(p => p.non))} h</td>`}<td class="r">${c > 0 ? Math.round(S(p => p.labor) / c * 100) + '%' : '—'}</td></tr></tfoot></table></div>
    <div class="tc-phone">${l.map(p => `<div class="tc-pcard" data-tc="${esc(p.m.id)}"><div class="top">${pgAv(p.m.name)}<b class="n">${esc(p.m.name)}</b>${p.on ? pgTag('gr', TC('Clocked in')) : ''}</div>${D.length ? `<div class="tc-days" style="grid-template-columns:repeat(${D.length},minmax(0,1fr))">${D.map((d, i) => `<div>${esc(wd(d, 'narrow'))}${tcCell(p.days[i])}</div>`).join('')}</div>` : ''}<div class="f"><span>${esc(TC('Clock'))} <b>${tcN(p.clock)} h</b></span><span>${esc(TC('Jobs'))} <b>${tcN(p.labor)} h</b></span>${tcEff(p)}</div></div>`).join('')}</div>
    <p class="meta">${esc(TC('Click a technician to open the time card.'))}</p>`;
  pgRows(box, '[data-tc]', r => { tc.card = r.dataset.tc; tcCloseForm(); tcDraw(); });
}
// ---------------- every shift, every job timer ----------------
const tcActs = (k, id) => (tcAdmin() ? `<button type="button" class="pg-b is-s" data-${k}edit="${id}">${esc(TC('Edit'))}</button> <button type="button" class="pg-b is-s tc-del" data-${k}del="${id}">${esc(TC('Delete'))}</button>` : '');
const tcDate = d => new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
function tcShifts(box, l){
  box.innerHTML = pgTable(['Technician', 'Day', 'Clock in', 'Clock out', '>Hours', 'Note', ''], l.map(s => ({ cells: [`<b>${esc(tcName(s.profile_id))}</b>`, esc(tcDate(s.clock_in)), esc(tcTime(s.clock_in)) + tcEdited(s),
    s.clock_out ? esc(tcTime(s.clock_out)) : `<b>${esc(TC('now'))}</b>`, `<b>${tcN(tcHrs(s.clock_in, s.clock_out))} h</b>`, esc(s.note || ''), tcActs('s', s.id)] })), esc(TC('No shifts in this period.')));
  tcWire(box);
}
function tcJobs(box, l){
  box.innerHTML = pgTable(['Technician', 'Day', 'Work order', 'Type', 'Start', 'End', '>Hours', ''], l.map(e => { const j = e.jobs || {}; return { cells: [`<b>${esc(tcName(e.mechanic_id))}</b>`, esc(tcDate(e.started_at)),
    `<span><button type="button" class="pg-copy" data-tcjob="${e.job_id}">${esc(j.ro_number || '#' + e.job_id)}</button> <span class="meta">${esc(j.customer || '')}</span></span>`, esc(TC(e.kind === 'drive' ? 'Driving' : 'Labor')), esc(tcTime(e.started_at)) + tcEdited(e),
    e.ended_at ? esc(tcTime(e.ended_at)) : `<b>${esc(TC('running'))}</b>`, `<b>${tcN(tcHrs(e.started_at, e.ended_at))} h</b>`, tcActs('t', e.id)] }; }), esc(TC('No time recorded in this period.')));
  tcWire(box);
}
function tcWire(box){
  const del = (k, table, msg) => box.querySelectorAll(`[data-${k}del]`).forEach(b => b.onclick = () => tcDelete(table, Number(b.dataset[k + 'del']), msg));
  box.querySelectorAll('[data-sedit]').forEach(b => b.onclick = () => tcShiftForm(tc.shifts.find(s => s.id === Number(b.dataset.sedit))));
  box.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => openTimeForm(Number(b.dataset.tedit)));
  box.querySelectorAll('[data-tcjob]').forEach(b => b.onclick = () => { if(typeof openRepairOrder === 'function') openRepairOrder(Number(b.dataset.tcjob)); });
  del('s', 'time_clock', 'Delete this shift?'); del('t', 'time_entries', 'Delete this time entry? This is recorded in the activity log.');
}
async function tcDelete(table, id, msg){
  if(!(await relayConfirm({ message: TC(msg) }))) return;
  const { error } = await sb.from(table).delete().eq('id', id); if(error){ relayFail(error.message); return; }
  tcCloseForm(); refreshTimePage();
}
// ---------------- one technician's time card ----------------
// a job timer belongs to the shift it was started in; without one it gets a line of its own (so no time is ever hidden)
function tcRows(p){
  const sh = [...p.sh].sort((a, b) => new Date(a.clock_in) - new Date(b.clock_in)), rows = sh.map(s => ({ s, at: new Date(s.clock_in), en: [] })), loose = {};
  [...p.en].sort((a, b) => new Date(a.started_at) - new Date(b.started_at)).forEach(e => {
    const t = new Date(e.started_at), r = rows.filter(x => new Date(x.s.clock_in) <= t && (!x.s.clock_out || new Date(x.s.clock_out) >= t)).pop() || rows.filter(x => tcYmd(x.at) === tcYmd(t)).pop();
    if(r) r.en.push(e); else { const k = tcYmd(t); (loose[k] = loose[k] || { s: null, at: t, en: [] }).en.push(e); }
  });
  return rows.concat(Object.values(loose)).sort((a, b) => a.at - b.at).map(r => {
    const k = x => r.en.filter(e => e.kind === x).reduce((t, e) => t + tcHrs(e.started_at, e.ended_at), 0), clock = r.s ? tcHrs(r.s.clock_in, r.s.clock_out) : 0, labor = k('labor'), drive = k('drive');
    const wos = [...new Map(r.en.map(e => [e.job_id, (e.jobs || {}).ro_number || '#' + e.job_id])).entries()];
    return Object.assign(r, { clock, labor, drive, non: r.s ? Math.max(0, clock - labor - drive) : 0, wos });
  });
}
function tcCard(p, out){
  const rows = tcRows(p), days = new Set(rows.filter(r => r.s).map(r => tcYmd(r.at))).size, h = n => (n > 0.04 ? tcN(n) + ' h' : '—');
  out.innerHTML = `<div class="pg-hd"><button type="button" class="pg-b" id="tcBack">← ${esc(TC('Time cards'))}</button>${pgAv(p.m.name, 1)}<div class="pg-hd-t"><h1>${esc(p.m.name)} ${p.on ? pgTag('gr', TC('Clocked in')) : ''}</h1><div class="pg-sub">${esc(TC('Time card'))}</div></div>
      <div class="pg-acts"><button type="button" class="pg-b" id="tcPrint">⎙ ${esc(TC('Print'))}</button>${tcAdmin() ? `<button type="button" class="pg-b is-p" id="tcAddShift">＋ ${esc(TC('Add shift'))}</button>` : ''}</div></div>
    <div class="pg-tiles tc-tiles">${tcTiles([p], TC(days === 1 ? '{n} day' : '{n} days', { n: days }))}</div>
    ${pgTable(['Day', 'Clock in', 'Clock out', '>Clock', '>On jobs', '>Driving', '>Not on a job', 'Work orders', ''], rows.map(r => ({ cells: [`<b>${esc(tcDate(r.at))}</b>`, r.s ? esc(tcTime(r.s.clock_in)) : pgTag('am', TC('No shift')),
      r.s ? `<span>${r.s.clock_out ? esc(tcTime(r.s.clock_out)) : `<b>${esc(TC('now'))}</b>`}${tcEdited(r.s)}</span>` : '—', r.s ? `<b>${tcN(r.clock)} h</b>` : '—', h(r.labor), h(r.drive), h(r.non),
      r.wos.length ? `<span class="tc-wos">${r.wos.map(([id, n]) => `<button type="button" class="pg-tag te" data-tcjob="${id}">${esc(n)}</button>`).join(' ')}</span>` : '—',
      r.s && tcAdmin() ? `<button type="button" class="pg-b is-s" data-sedit="${r.s.id}">${esc(TC('Edit'))}</button>` : ''] })), esc(TC('No time recorded in this period.')))}`;
  document.getElementById('tcBack').onclick = () => { tc.card = null; tcCloseForm(); tcDraw(); };
  document.getElementById('tcPrint').onclick = () => tcPrint(p, rows);
  const a = document.getElementById('tcAddShift'); if(a) a.onclick = () => tcShiftForm(null, p.m.id);
  tcWire(out);
}
async function tcPrint(p, rows){
  const org = await pgOrg(), e = esc, h = n => (n > 0.04 ? tcN(n) : '—');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${e(TC('Time card'))} ${e(p.m.name)}</title><style>${PG_PAPER_CSS} tfoot td{font-weight:800;border-top:2px solid #CBD5DA}</style></head><body><h1>${e(TC('Time card'))}</h1><div class="m">${e([org.name, org.billing_address, org.billing_phone].filter(Boolean).join(' · '))}</div>
    <p><b>${e(p.m.name)}</b><br><span class="m">${e(tcLabel())}</span></p>
    <table><thead><tr>${['Day', 'Clock in', 'Clock out'].map(x => `<th>${e(TC(x))}</th>`).join('')}${['Clock', 'On jobs', 'Driving', 'Not on a job'].map(x => `<th class="r">${e(TC(x))}</th>`).join('')}<th>${e(TC('Work orders'))}</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${e(tcDate(r.at))}</td><td>${r.s ? e(tcTime(r.s.clock_in)) : '—'}</td><td>${r.s ? (r.s.clock_out ? e(tcTime(r.s.clock_out)) : e(TC('now'))) + (r.s.edited_at || r.s.source === 'manual' ? ' *' : '') : '—'}</td><td class="r"><b>${h(r.clock)}</b></td><td class="r">${h(r.labor)}</td><td class="r">${h(r.drive)}</td><td class="r">${h(r.non)}</td><td>${e(r.wos.map(w => w[1]).join(', '))}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="3">${e(TC('Total hours'))}</td><td class="r">${tcN(p.clock)}</td><td class="r">${tcN(p.labor)}</td><td class="r">${tcN(p.drive)}</td><td class="r">${tcN(p.non)}</td><td></td></tr></tfoot></table>
    ${rows.some(r => r.s && (r.s.edited_at || r.s.source === 'manual')) ? `<p class="m">* ${e(TC('Edited'))}</p>` : ''}</body></html>`;
  let fr = document.getElementById('tcPaper'); if(fr) fr.remove();
  fr = document.createElement('iframe'); fr.id = 'tcPaper'; fr.title = TC('Time card'); fr.setAttribute('aria-hidden', 'true');
  fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch(_){} };
  fr.setAttribute('srcdoc', html); document.body.appendChild(fr);
}
// ---------------- add or correct a shift (a box on the page, not a pop-up) ----------------
function tcCloseForm(){ const b = document.getElementById('timeFormBox'); if(b){ b.innerHTML = ''; b.classList.add('hidden'); } }
function tcShiftForm(s, who){
  const box = document.getElementById('timeFormBox'); if(!box) return;
  let a, b;
  if(s){ a = new Date(s.clock_in); b = s.clock_out ? new Date(s.clock_out) : new Date(); }
  else { b = new Date(); a = new Date(b - 8 * 3600e3); if(b >= tc.to || b < tc.from){ a = tcDay(tc.from); a.setHours(8); b = tcDay(tc.from); b.setHours(17); } }   // another week is open: start there
  const ppl = timeMechanics.filter(m => m.active !== false || (s && s.profile_id === m.id)), on = s ? s.profile_id : (who || tc.who);
  box.innerHTML = `<div class="card rec-form"><div class="rec-form-head"><h3>${esc(TC(s ? 'Correct shift' : 'Add shift'))}</h3><button type="button" class="ghost" id="atClose">${esc(TC('Close'))}</button></div><div class="rec-grid">
      <div class="field"><label for="atWho">${esc(TC('Technician'))}</label><select id="atWho" ${s ? 'disabled' : ''}>${ppl.map(m => `<option value="${esc(m.id)}"${on === m.id ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}${s && !ppl.some(m => m.id === s.profile_id) ? `<option selected>${esc(tcName(s.profile_id))}</option>` : ''}</select></div>
      <div class="field"><label for="atNote">${esc(TC('Note'))}</label><input id="atNote" maxlength="300" value="${esc((s && s.note) || '')}" placeholder="${esc(TC('Why the change'))}"></div>
      <div class="field"><label for="atIn">${esc(TC('Clock in'))}</label><input type="datetime-local" id="atIn" value="${toLocalInput(a)}"></div>
      <div class="field"><label for="atOut">${esc(TC('Clock out'))}</label><input type="datetime-local" id="atOut" value="${toLocalInput(b)}"></div></div>
      <p class="form-error" id="atErr" role="alert"></p><div class="job-actions"><button type="button" id="atSave">${esc(TC(s ? 'Save' : 'Add shift'))}</button>${s ? `<button type="button" class="ghost" id="atDel">${esc(TC('Delete shift'))}</button>` : ''}</div></div>`;
  box.classList.remove('hidden'); box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const $ = i => document.getElementById(i);
  $('atClose').onclick = tcCloseForm; if(s) $('atDel').onclick = () => tcDelete('time_clock', s.id, 'Delete this shift?');
  $('atSave').onclick = async () => {
    const i = new Date($('atIn').value), o = new Date($('atOut').value), err = m => { $('atErr').textContent = TC(m); };
    if(isNaN(i) || isNaN(o) || o <= i) return err('Clock out must be after clock in.');
    if(o - i > 24 * 3600e3) return err('One shift can be at most 24 hours.');
    const row = { clock_in: i.toISOString(), clock_out: o.toISOString(), note: $('atNote').value.trim() || null }, btn = $('atSave'); btn.disabled = true;
    const res = s ? await sb.from('time_clock').update(row).eq('id', s.id) : await sb.from('time_clock').insert([{ ...row, profile_id: $('atWho').value, source: 'manual' }]);
    if(res.error){ btn.disabled = false; $('atErr').textContent = res.error.message; return; }
    recordsToast(s ? 'Shift corrected' : 'Shift added'); tcCloseForm(); refreshTimePage();
  };
}
// ---------------- week picker, CSV, buttons ----------------
function tcGo(n){ const d = tcSpan(); tc.from = tcDay(tc.from, n * d); tc.to = tcDay(tc.to, n * d); tcCloseForm(); refreshTimePage(); }
function tcPick(close){
  const box = document.getElementById('timePick'); if(!box) return;
  const open = !close && box.classList.contains('hidden'); box.classList.toggle('hidden', !open); document.getElementById('timeWeek').setAttribute('aria-expanded', String(open)); if(!open) return;
  const mon = tcMonday(new Date()), month = new Date(mon.getFullYear(), new Date().getMonth(), 1), set = (a, b) => { tc.from = a; tc.to = b; tcPick(true); refreshTimePage(); };
  box.innerHTML = `<button type="button" class="pg-b is-s" data-p="w0">${esc(TC('This week'))}</button><button type="button" class="pg-b is-s" data-p="w1">${esc(TC('Last week'))}</button><button type="button" class="pg-b is-s" data-p="w2">${esc(TC('Last 2 weeks'))}</button><button type="button" class="pg-b is-s" data-p="d30">${esc(TC('Last 30 days'))}</button>
    <label>${esc(TC('From'))} <input type="date" id="timeFrom" value="${tcYmd(tc.from)}"></label><label>${esc(TC('To'))} <input type="date" id="timeTo" value="${tcYmd(tcDay(tc.to, -1))}"></label><button type="button" class="pg-b is-s is-p" id="timeShow">${esc(TC('Show'))}</button>`;
  const P = { w0: () => set(mon, tcDay(mon, 7)), w1: () => set(tcDay(mon, -7), mon), w2: () => set(tcDay(mon, -14), mon), d30: () => set(tcDay(new Date(), -29), tcDay(new Date(), 1)) };
  box.querySelectorAll('[data-p]').forEach(b => b.onclick = P[b.dataset.p]);
  document.getElementById('timeShow').onclick = () => { const a = document.getElementById('timeFrom').value, b = document.getElementById('timeTo').value; if(!a || !b || b < a){ relayNotice(TC('Choose a start and an end date.'), { kind: 'info' }); return; } set(tcDay(a + 'T12:00:00'), tcDay(b + 'T12:00:00', 1)); };
}
function tcCsv(){
  if(tc.seg === 'jobs' && !tc.card){ downloadTimeCsv(); return; }
  const who = tc.card || tc.who, n = x => tcN(x);
  if(tc.seg === 'shifts' || tc.card){
    pgCsv('relay-shifts-' + tcYmd(tc.from) + '.csv', [['Technician', 'Date', 'Clock in', 'Clock out', 'Hours', 'Edited', 'Note']].concat(tc.shifts.filter(s => !who || s.profile_id === who).map(s =>
      [tcName(s.profile_id), tcYmd(new Date(s.clock_in)), tcTime(s.clock_in), s.clock_out ? tcTime(s.clock_out) : '', n(tcHrs(s.clock_in, s.clock_out)), s.edited_at || s.source === 'manual' ? 'yes' : '', s.note || '']))); return;
  }
  const D = tcDays();
  pgCsv('relay-time-cards-' + tcYmd(tc.from) + '.csv', [['Technician'].concat(D.map(tcYmd), ['On the clock', 'On jobs', 'Driving', 'Not on a job', 'Efficiency %'])].concat(tcPeople().filter(p => !who || p.m.id === who).map(p =>
    [p.m.name].concat(p.days.map(n), [n(p.clock), n(p.labor), n(p.drive), n(p.non), p.eff == null ? '' : p.eff]))));
}
function initTimeUI(){
  const $ = i => document.getElementById(i); if(!$('timeOut')) return;
  $('timePrev').onclick = () => tcGo(-1); $('timeNext').onclick = () => tcGo(1); $('timeWeek').onclick = () => tcPick();
  $('timeMechanic').onchange = () => { tc.who = $('timeMechanic').value; tcDraw(); };
  $('addTimeBtn').onclick = () => openTimeForm(null); $('attAdd').onclick = () => tcShiftForm(null); $('timeCsvBtn').onclick = tcCsv;
  if(!tcAdmin()) ['addTimeBtn', 'attAdd'].forEach(i => $(i).classList.add('hidden'));
  document.querySelectorAll('.dash-tab[data-target="shop-time"]').forEach(t => t.addEventListener('click', () => { tc.card = null; tcPick(true); refreshTimePage(); }));
}
