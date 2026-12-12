// ============================================================
// RelayFleet — Admin → Sales calls (migrations 0094 and 0096, Edge Functions sales-call and sales-webhook).
// Relay's AI sales agent (Vapi) calls the numbers Douglas lists and tries to book a demo.
// v2.28 (Douglas, 10 Dec 2026, "do all of them at once exept 1"):
//  - recordings play from Relay's own copy (Vapi keeps its recordings private, so the saved link failed);
//  - "Listen" on a call that is ringing or in progress plays it live in the browser;
//  - a sales board: status tabs with counts, call-backs due today, results per day and this week, notes, city/state/website,
//    filter by state, sort;
//  - "Add numbers": a full form for one shop, or a CSV/Excel file (columns matched, checked before adding), or a pasted list.
// v2.29 (0098): "Take over" on any live call moves it to Douglas's cell; settings for that phone and how long the call screen rings;
//  phone alerts on this device (the call screen itself is human-call.js).
// ============================================================
const SALES_STATUS = { new: 'To call', calling: 'Calling now', no_answer: 'No answer', voicemail: 'Voicemail', talked: 'Spoke, no result',
  call_back: 'Call back', not_interested: 'Not interested', wants_demo: 'Wants a demo', do_not_call: 'Do not call', wrong_number: 'Wrong number', failed: 'Call failed' };
const SALES_TONE = { wants_demo: 'good', call_back: 'warn', calling: 'live', not_interested: 'muted', do_not_call: 'bad', wrong_number: 'muted', failed: 'bad' };
// the board's tabs: a name and which statuses it shows
const SALES_TABS = [['all', 'All', null], ['new', 'To call', ['new', 'failed']], ['call_back', 'Call back', ['call_back']],
  ['talked', 'Spoke', ['talked']], ['no_answer', 'No answer', ['no_answer', 'voicemail', 'calling']], ['not_interested', 'Not interested', ['not_interested', 'wrong_number']],
  ['do_not_call', 'Do not call', ['do_not_call']]];
const salesState = { view: 'numbers', tab: 'all', q: '', st: '', sort: 'new', open: new Set(), data: null };
const SALES_LIVE = { id: null, ws: null, ctx: null };

const salesWhen = v => v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const salesDur = s => s == null ? '' : (s >= 60 ? Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s' : Math.round(s) + ' s');
const salesTag = st => `<span class="sales-tag tone-${SALES_TONE[st] || 'plain'}">${esc(SALES_STATUS[st] || st || '')}</span>`;
const salesPhone = p => { const m = String(p || '').match(/^\+1(\d{3})(\d{3})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(p || ''); };
const salesEndOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d; };
const salesLiveCall = c => ['queued', 'ringing', 'in-progress', 'forwarding'].includes(c.status);
// v2.29 fix (11 Dec): when the server says no, show ITS reason ("Outside calling hours …"), not "non-2xx status code"
async function salesInvoke(body){
  const { data, error } = await sb.functions.invoke('sales-call', { body });
  if(error){
    let msg = null;
    try { const r = error.context; if(r && typeof r.json === 'function'){ const j = await r.clone().json(); msg = j && (j.error || j.message); } } catch(_){}
    return { data: null, error: msg ? { message: msg } : error };
  }
  if(!data || data.ok === false) return { data: null, error: { message: (data && data.error) || 'No answer from the server' } };
  return { data, error: null };
}

// ---------- reading lists: paste or file ----------
// lines like "Summit Truck, (407) 555-0101, Mike, mike@x.com" (commas or tabs; the phone can be in any column)
function salesParse(text){
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const cells = line.split(/\t|,|;/).map(c => c.trim());
    const pi = cells.findIndex(c => (c.replace(/\D/g, '').length >= 10) && /^[+\d\s().-]+$/.test(c));
    const phone = pi >= 0 ? cells[pi] : '';
    const rest = cells.filter((_, i) => i !== pi);
    const email = rest.find(c => /@/.test(c)) || '';
    const words = rest.filter(c => c && c !== email);
    return { business: words[0] || '', contact: words[1] || '', phone, email, note: words.slice(2).join(', ') };
  }).filter(r => r.phone || r.business);
}
// the columns of a spreadsheet, matched by their heading
const SALES_FIELDS = [['business', 'Business', ['business', 'businessname', 'company', 'companyname', 'name', 'shop', 'shopname', 'title']],
  ['phone', 'Phone', ['phone', 'phonenumber', 'tel', 'telephone', 'mobile', 'cell', 'number', 'phone1']],
  ['contact', 'Contact', ['contact', 'contactname', 'owner', 'person', 'firstname', 'manager']], ['email', 'Email', ['email', 'emailaddress', 'mail']],
  ['city', 'City', ['city', 'town']], ['state', 'State', ['state', 'st', 'province', 'region']], ['website', 'Website', ['website', 'web', 'site', 'url', 'link']],
  ['note', 'Note', ['note', 'notes', 'comment', 'comments', 'category', 'type']]];
function salesMatchColumns(headers){
  const norm = h => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const map = {}, used = new Set();
  SALES_FIELDS.forEach(([k, , syn]) => {
    const i = headers.findIndex((h, j) => !used.has(j) && syn.includes(norm(h)));
    if(i >= 0){ map[k] = i; used.add(i); }
  });
  return map;
}
async function salesReadFile(file){
  if(/\.(xlsx|xls)$/i.test(file.name)){
    if(typeof loadSheetJs !== 'function') throw new Error('Excel files cannot be read here. Save it as CSV and try again.');
    const X = await loadSheetJs(), wb = X.read(await file.arrayBuffer(), { type: 'array' });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).filter(r => r.some(x => String(x).trim() !== ''));
  }
  const text = typeof file.text === 'function' ? await file.text()
    : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(new Error('This file could not be read.')); r.readAsText(file); });
  return typeof parseCsv === 'function' ? parseCsv(text) : text.split(/\r?\n/).filter(Boolean).map(l => l.split(','));
}

async function salesLoad(){
  const [s, l, c, d, st] = await Promise.all([
    sb.from('sales_settings').select('id, assistant_id, phone_number_id, daily_limit, call_from, call_to, timezone, weekdays_only, max_attempts, paused, updated_at, human_phone, human_ring_seconds').eq('id', 1).maybeSingle(),
    sb.from('sales_leads').select('*').order('id', { ascending: false }).limit(3000),
    sb.from('sales_calls').select('*').order('created_at', { ascending: false }).limit(300),
    sb.from('sales_dnc').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.rpc('sales_stats', { p_days: 14 })]);
  const err = s.error || l.error || c.error || d.error;
  if(err) return { error: err };
  return { settings: s.data || {}, leads: (l.data || []).filter(x => !x.source || x.source === 'list') /* 0100: shop, website and hand-added cards stay on the CRM page */, calls: c.data || [], dnc: d.data || [], stats: st && !st.error ? (st.data || []) : [] };
}

function salesCallCard(c, leadsById){
  const lead = leadsById[c.lead_id] || {};
  const who = lead.business || salesPhone(c.phone) || 'Unknown number';
  const live = salesLiveCall(c);
  const hasRec = !live && (c.recording_path || c.recording_url) && Number(c.duration_seconds || 0) > 0;
  return `<article class="sales-call" id="salesCall${c.id}" data-salescallid="${c.id}">
    <div class="sales-call-head">${c.lead_id ? `<button type="button" class="text-btn sales-shoplink" data-salescrm="${c.lead_id}"><b>${esc(who)}</b></button>` : `<b>${esc(who)}</b>`}${live ? salesTag('calling') : salesTag(c.outcome || 'talked')}
      <span class="meta">${esc(salesWhen(c.created_at))}${c.duration_seconds != null ? ' · ' + esc(salesDur(c.duration_seconds)) : ''}${c.cost != null ? ' · $' + Number(c.cost).toFixed(2) : ''}${lead.business ? ' · ' + esc(salesPhone(c.phone)) : ''}</span></div>
    ${live && c.listen_url ? `<p>${SALES_LIVE.id === c.id ? `<button type="button" class="btn-primary" data-saleslisten="${c.id}">${esc('Stop listening')}</button> <span class="sales-live-dot">Listening…</span>`
      : `<button type="button" class="btn-primary" data-saleslisten="${c.id}">Listen live</button>`} <button type="button" class="ghost-btn" data-salestake="${c.id}">Take over</button></p>` : ''}
    ${c.human_state && c.human_state !== 'ringing' ? `<p class="meta">${esc({ taken: 'You took this call.', declined: 'Asked for you: you pressed Not now.', missed: 'Asked for you: no answer in time.', failed: 'Could not move the call to you' + (c.human_error ? ': ' + c.human_error : '.') }[c.human_state] || '')}</p>` : ''}
    ${c.summary ? `<p class="sales-sum">${esc(c.summary)}</p>` : ''}
    ${c.notes ? `<p class="meta">Agent's note: ${esc(c.notes)}</p>` : ''}
    ${c.callback_at ? `<p class="meta">Call back: ${esc(salesWhen(c.callback_at))}</p>` : ''}
    ${c.error ? `<p class="form-error">${esc(c.error)}</p>` : ''}
    ${c.demo_request_id ? `<p><button type="button" class="text-btn" data-salesdemo="${c.demo_request_id}">Demo request in Requests →</button></p>` : ''}
    ${hasRec ? `<div class="sales-rec" id="salesRec${c.id}"><button type="button" class="ghost-btn" data-salesrec="${c.id}">Play recording</button></div>` : (c.status === 'ended' && !['no_answer', 'voicemail', 'failed'].includes(c.outcome) ? '<p class="meta">No recording.</p>' : '')}
    ${c.transcript ? `<details class="sales-tr"><summary>Transcript</summary><pre>${esc(c.transcript)}</pre></details>` : ''}
  </article>`;
}

function salesLeadDetails(l, calls, leadsById){
  return `<div class="sales-details">
    <form class="sales-lead-form" data-leadform="${l.id}">
      <label>Contact<input name="contact" maxlength="120" value="${esc(l.contact || '')}"></label>
      <label>Email<input name="email" type="email" maxlength="200" value="${esc(l.email || '')}"></label>
      <label>City<input name="city" maxlength="80" value="${esc(l.city || '')}"></label>
      <label>State<input name="state" maxlength="40" value="${esc(l.state || '')}"></label>
      <label class="sales-wide">Website<input name="website" maxlength="200" value="${esc(l.website || '')}"></label>
      <label class="sales-wide">Notes<textarea name="note" rows="3" maxlength="1000" placeholder="Who you spoke to, what they use today, when to call back">${esc(l.note || '')}</textarea></label>
      <div class="sales-wide"><button type="submit" class="ghost-btn">Save details</button></div>
    </form>
    ${calls.length ? `<div class="sales-calls">${calls.map(c => salesCallCard(c, leadsById)).join('')}</div>` : '<p class="meta">Not called yet.</p>'}
  </div>`;
}

async function renderSalesAdmin(){
  const host = document.getElementById('adminSalesBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  if(!host.dataset.ready){ host.innerHTML = `<p class="meta">Loading…</p>`; host.dataset.ready = '1'; }
  const data = await salesLoad();
  if(data.error){ host.innerHTML = `<div class="section-head"><h2>Sales calls</h2></div><p class="meta">Run migration 0094 to use Sales calls. (${esc(data.error.message || 'error')})</p>`; return; }
  salesState.data = data;
  const { settings: s, leads, calls, dnc, stats } = data;
  const leadsById = Object.fromEntries(leads.map(l => [l.id, l]));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const callsToday = calls.filter(c => new Date(c.created_at) >= today).length;
  const due = leads.filter(l => l.status === 'new' || (l.status === 'call_back' && (!l.callback_at || new Date(l.callback_at) <= new Date())) ||
    (['no_answer', 'voicemail', 'failed'].includes(l.status) && l.attempts < (s.max_attempts || 3))).length;
  const backToday = leads.filter(l => l.status === 'call_back' && (!l.callback_at || new Date(l.callback_at) <= salesEndOfToday()))
    .sort((a, b) => new Date(a.callback_at || 0) - new Date(b.callback_at || 0));
  const demos = leads.filter(l => l.status === 'wants_demo').length;
  const ready = !!(s.assistant_id && s.phone_number_id);
  const hours = s.call_from ? `${String(s.call_from).slice(0, 5)}–${String(s.call_to).slice(0, 5)} ${s.timezone}${s.weekdays_only ? ', weekdays' : ''}` : '';
  const live = calls.filter(salesLiveCall);
  const week = stats.slice(0, 7).reduce((a, d) => ({ calls: a.calls + d.calls, answered: a.answered + d.answered, demos: a.demos + d.demos }), { calls: 0, answered: 0, demos: 0 });
  const st0 = stats[0] || { calls: 0, answered: 0, demos: 0 };

  const q = salesState.q.toLowerCase();
  const tab = SALES_TABS.find(t => t[0] === salesState.tab) || SALES_TABS[0];
  const states = [...new Set(leads.map(l => String(l.state || '').trim().toUpperCase()).filter(Boolean))].sort();
  let shown = leads.filter(l => (!tab[2] || tab[2].includes(l.status)) && (!salesState.st || String(l.state || '').trim().toUpperCase() === salesState.st) &&
    (!q || [l.business, l.contact, l.phone, l.email, l.note, l.city, l.state].some(v => String(v || '').toLowerCase().includes(q))));
  const by = { new: (a, b) => b.id - a.id, az: (a, b) => String(a.business).localeCompare(String(b.business)),
    city: (a, b) => String(a.state || '~').localeCompare(String(b.state || '~')) || String(a.city || '~').localeCompare(String(b.city || '~')),
    last: (a, b) => new Date(b.last_called_at || 0) - new Date(a.last_called_at || 0) }[salesState.sort] || ((a, b) => b.id - a.id);
  shown = shown.slice().sort(by);
  const tabCount = t => t[2] ? leads.filter(l => t[2].includes(l.status)).length : leads.length;
  const callsBy = calls.reduce((a, c) => ((a[c.lead_id] = a[c.lead_id] || []).push(c), a), {});

  const leadRow = l => {
    const lc = callsBy[l.id] || [], open = salesState.open.has(l.id);
    const place = [l.city, l.state].filter(Boolean).join(', ');
    return `<div class="sales-lead${l.status === 'wants_demo' ? ' is-demo' : ''}" data-lead="${l.id}">
      <div class="sales-lead-main">
        <div class="sales-who"><b>${esc(l.business)}</b><span class="meta">${esc([l.contact, salesPhone(l.phone), place].filter(Boolean).join(' · '))}</span>${l.note ? `<span class="meta sales-note">${esc(l.note)}</span>` : ''}</div>
        <div class="sales-st">${salesTag(l.status)}<span class="meta">${l.attempts ? `${l.attempts} ${l.attempts === 1 ? 'try' : 'tries'} · ${esc(salesWhen(l.last_called_at))}` : 'Not called yet'}${l.status === 'call_back' && l.callback_at ? ' · back ' + esc(salesWhen(l.callback_at)) : ''}</span></div>
        <div class="sales-act">
          <button type="button" class="ghost-btn" data-salescall="${l.id}" ${l.status === 'do_not_call' || l.status === 'calling' || !ready ? 'disabled' : ''}>Call</button>
          <button type="button" class="text-btn" data-salescrm="${l.id}">Shop</button>
          <button type="button" class="text-btn" data-salesopen="${l.id}" aria-expanded="${open}">${open ? 'Hide' : 'Details'}${lc.length ? ` (${lc.length})` : ''}</button>
          ${l.status !== 'do_not_call' ? `<button type="button" class="text-btn" data-salesdnc="${esc(l.phone)}">Don't call</button>` : ''}
          <button type="button" class="text-btn danger" data-salesdel="${l.id}" aria-label="Remove ${esc(l.business)}">Remove</button>
        </div>
      </div>
      ${open ? salesLeadDetails(l, lc, leadsById) : ''}
    </div>`;
  };

  const numbers = `<div class="sales-tabs" role="tablist">${SALES_TABS.map(t => `<button type="button" role="tab" class="sales-chip${salesState.tab === t[0] ? ' active' : ''}" aria-selected="${salesState.tab === t[0]}" data-salestab="${t[0]}">${esc(t[1])} <span>${tabCount(t)}</span></button>`).join('')}</div>
    <div class="sales-tools">
      <input type="search" id="salesSearch" placeholder="Search business, name, phone, city" value="${esc(salesState.q)}" aria-label="Search numbers">
      ${states.length ? `<select id="salesStateF" aria-label="State"><option value="">All states</option>${states.map(x => `<option ${salesState.st === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}
      <select id="salesSort" aria-label="Sort"><option value="new" ${salesState.sort === 'new' ? 'selected' : ''}>Newest first</option><option value="az" ${salesState.sort === 'az' ? 'selected' : ''}>Business A–Z</option>
        <option value="city" ${salesState.sort === 'city' ? 'selected' : ''}>State and city</option><option value="last" ${salesState.sort === 'last' ? 'selected' : ''}>Last called</option></select>
    </div>
    <div class="sales-list">${shown.slice(0, 500).map(leadRow).join('') || `<p class="meta">${leads.length ? 'No numbers match.' : 'No numbers yet. Press "Add numbers" to list the shops to call.'}</p>`}
      ${shown.length > 500 ? `<p class="meta">Showing 500 of ${shown.length}. Search to find the rest.</p>` : ''}</div>`;

  const callsView = `<div class="sales-list">${calls.map(c => salesCallCard(c, leadsById)).join('') || '<p class="meta">No calls yet.</p>'}</div>`;
  const dncView = `<form class="sales-tools" id="salesDncForm"><input type="tel" id="salesDncPhone" placeholder="Phone number" aria-label="Phone number to block"><input type="text" id="salesDncReason" placeholder="Reason (optional)" aria-label="Reason"><button type="submit" class="ghost-btn">Add to the list</button></form>
    <p class="meta">These numbers are never called. People who say "don't call me" on a call are added by themselves.</p>
    <div class="sales-list">${dnc.map(d => `<div class="sales-dnc-row"><b>${esc(salesPhone(d.phone))}</b><span class="meta">${esc(d.source === 'call' ? 'Asked on a call' : 'Added by you')}${d.reason ? ' · ' + esc(d.reason) : ''} · ${esc(salesWhen(d.created_at))}</span><button type="button" class="text-btn" data-salesundnc="${esc(d.phone)}">Remove</button></div>`).join('') || '<p class="meta">Nobody on the list.</p>'}</div>`;
  const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const resultsView = `<table class="sales-results"><thead><tr><th scope="col">Day</th><th scope="col">Calls</th><th scope="col">Answered</th><th scope="col">No answer</th><th scope="col">Demos</th></tr></thead>
    <tbody>${stats.map(d => `<tr><th scope="row">${esc(dayName(d.day))}</th><td>${d.calls}</td><td>${d.answered}</td><td>${d.no_answer}</td><td>${d.demos ? `<b>${d.demos}</b>` : 0}</td></tr>`).join('')}</tbody></table>`;

  host.innerHTML = `<div class="section-head"><h2>Sales calls</h2>
      <div class="sales-head-btns"><button type="button" class="ghost-btn" id="salesAdd">Add numbers</button>
      <span class="sales-next"><label class="sr-only" for="salesCount">How many</label><select id="salesCount">${[1, 3, 5, 10].map(n => `<option ${n === 5 ? 'selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="btn-primary" id="salesNext" ${ready && !s.paused ? '' : 'disabled'}>Call next</button></span>
      <button type="button" class="ghost-btn" id="salesSettings">Settings</button></div></div>
    ${!ready ? `<p class="sales-warn">Add the Vapi phone number (your Twilio number) in Settings before calling.</p>` : ''}
    ${s.paused ? `<p class="sales-warn">Calling is paused. Turn it back on in Settings.</p>` : ''}
    <div id="salesPushRow" class="sales-push-row"></div>
    <p class="meta">Calls ${esc(hours)} · ${callsToday} of ${s.daily_limit || 0} today · up to ${s.max_attempts || 3} tries per number · the agent says the call is recorded.</p>
    ${live.length ? `<div class="sales-livebox"><b>On a call now</b>${live.map(c => `<div class="sales-live-row"><span>${esc((leadsById[c.lead_id] || {}).business || salesPhone(c.phone))}</span>
      ${c.listen_url ? `<button type="button" class="btn-primary" data-saleslisten="${c.id}">${SALES_LIVE.id === c.id ? 'Stop listening' : 'Listen live'}</button> <button type="button" class="ghost-btn" data-salestake="${c.id}">Take over</button>` : '<span class="meta">Ringing…</span>'}</div>`).join('')}</div>` : ''}
    <div class="stat-strip sales-stats">
      <div class="stat-box"><b>${due}</b><span>To call</span></div>
      <div class="stat-box"><b>${backToday.length}</b><span>Call back today</span></div>
      <div class="stat-box"><b>${st0.calls}</b><span>Called today · ${st0.answered} answered</span></div>
      <div class="stat-box"><b>${week.calls}</b><span>This week · ${week.answered} answered · ${week.demos} ${week.demos === 1 ? 'demo' : 'demos'}</span></div>
      <div class="stat-box"><b>${demos}</b><span>Want a demo</span></div>
    </div>
    ${backToday.length ? `<div class="sales-backbox"><b>Call back today</b>${backToday.slice(0, 10).map(l => `<div class="sales-back-row"><span><b>${esc(l.business)}</b> <span class="meta">${esc(l.callback_at ? salesWhen(l.callback_at) : 'any time')}${l.note ? ' · ' + esc(l.note) : ''}</span></span>
      <button type="button" class="ghost-btn" data-salescall="${l.id}" ${ready ? '' : 'disabled'}>Call</button></div>`).join('')}</div>` : ''}
    <div class="sales-views" role="tablist">${[['numbers', `Numbers (${leads.length})`], ['calls', `Calls and recordings (${calls.length})`], ['results', 'Results by day'], ['dnc', `Do not call (${dnc.length})`]].map(([k, t]) =>
      `<button type="button" role="tab" class="sales-view${salesState.view === k ? ' active' : ''}" aria-selected="${salesState.view === k}" data-salesview="${k}">${esc(t)}</button>`).join('')}</div>
    <div class="sales-body">${salesState.view === 'calls' ? callsView : salesState.view === 'dnc' ? dncView : salesState.view === 'results' ? resultsView : numbers}</div>`;

  host.querySelectorAll('[data-salesview]').forEach(b => b.onclick = () => { salesState.view = b.dataset.salesview; renderSalesAdmin(); });
  host.querySelectorAll('[data-salestab]').forEach(b => b.onclick = () => { salesState.tab = b.dataset.salestab; renderSalesAdmin(); });
  const stf = host.querySelector('#salesStateF'); if(stf) stf.onchange = () => { salesState.st = stf.value; renderSalesAdmin(); };
  const so = host.querySelector('#salesSort'); if(so) so.onchange = () => { salesState.sort = so.value; renderSalesAdmin(); };
  const se = host.querySelector('#salesSearch'); if(se) se.oninput = () => { salesState.q = se.value; clearTimeout(salesState.t); salesState.t = setTimeout(async () => { await renderSalesAdmin(); const n = document.getElementById('salesSearch'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
  host.querySelector('#salesAdd').onclick = salesAddDialog;
  host.querySelector('#salesSettings').onclick = salesSettingsDialog;
  host.querySelector('#salesNext').onclick = async () => {
    const n = Number(host.querySelector('#salesCount').value) || 5;
    if(!(await relayConfirm({ message: `Call the next ${n} ${n === 1 ? 'number' : 'numbers'} now? The AI agent calls them right away and each call uses Vapi and Twilio minutes.`, confirmText: 'Call now' }))) return;
    await salesPlace({ action: 'call', count: n });
  };
  // v2.33: a shop's name or "Shop" opens the same CRM panel as the Pipeline and the Calendar
  host.querySelectorAll('[data-salescrm]').forEach(b => b.onclick = () => { if(typeof crmOpen === 'function') crmOpen(Number(b.dataset.salescrm)); });
  host.querySelectorAll('[data-salescall]').forEach(b => b.onclick = async () => {
    const l = leadsById[b.dataset.salescall];
    if(!(await relayConfirm({ message: `Call ${l ? l.business : 'this number'} now?`, confirmText: 'Call now' }))) return;
    b.disabled = true; await salesPlace({ action: 'call', lead_ids: [Number(b.dataset.salescall)] });
  });
  host.querySelectorAll('[data-salesopen]').forEach(b => b.onclick = () => { const id = Number(b.dataset.salesopen); salesState.open.has(id) ? salesState.open.delete(id) : salesState.open.add(id); renderSalesAdmin(); });
  host.querySelectorAll('[data-leadform]').forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    const v = n => (f.elements[n].value || '').trim() || null;
    const { error } = await sb.from('sales_leads').update({ contact: v('contact'), email: v('email'), city: v('city'), state: v('state') ? v('state').toUpperCase() : null, website: v('website'), note: v('note') }).eq('id', Number(f.dataset.leadform));
    if(error){ relayFail(error, 'Could not save the details'); return; }
    recordsToast('Saved'); renderSalesAdmin();
  });
  host.querySelectorAll('[data-salesdnc]').forEach(b => b.onclick = async () => {
    if(!(await relayConfirm({ message: `Never call ${salesPhone(b.dataset.salesdnc)} again?`, confirmText: "Don't call" }))) return;
    const { error } = await sb.rpc('sales_dnc_add', { p_phone: b.dataset.salesdnc, p_reason: null });
    if(error){ relayFail(error, 'Could not add to the do-not-call list'); return; }
    recordsToast('Added to the do-not-call list'); renderSalesAdmin();
  });
  host.querySelectorAll('[data-salesundnc]').forEach(b => b.onclick = async () => {
    if(!(await relayConfirm({ message: `Take ${salesPhone(b.dataset.salesundnc)} off the do-not-call list? Only do this if they asked to be called.`, confirmText: 'Take off the list' }))) return;
    const { error } = await sb.rpc('sales_dnc_remove', { p_phone: b.dataset.salesundnc });
    if(error){ relayFail(error, 'Could not update the list'); return; }
    recordsToast('Taken off the list'); renderSalesAdmin();
  });
  host.querySelectorAll('[data-salesdel]').forEach(b => b.onclick = async () => {
    const l = leadsById[b.dataset.salesdel];
    if(!(await relayConfirm({ message: `Remove ${l ? l.business : 'this number'} from the list? Its calls and recordings stay under "Calls and recordings".`, confirmText: 'Remove', danger: true }))) return;
    const { error } = await sb.from('sales_leads').delete().eq('id', Number(b.dataset.salesdel));
    if(error){ relayFail(error, 'Could not remove it'); return; }
    renderSalesAdmin();
  });
  host.querySelectorAll('[data-salesrec]').forEach(b => b.onclick = () => salesPlayRecording(Number(b.dataset.salesrec), b));
  host.querySelectorAll('[data-saleslisten]').forEach(b => b.onclick = () => salesListen(Number(b.dataset.saleslisten)));
  host.querySelectorAll('[data-salestake]').forEach(b => b.onclick = () => humanTakeOver(Number(b.dataset.salestake)));
  if(typeof humanPushRow === 'function') humanPushRow(document.getElementById('salesPushRow'));
  host.querySelectorAll('[data-salesdemo]').forEach(b => b.onclick = () => { const t = document.querySelector('.dash-tab[data-target="admin-requests"]'); if(t) t.click(); });
  const df = host.querySelector('#salesDncForm'); if(df) df.onsubmit = async e => {
    e.preventDefault(); const ph = host.querySelector('#salesDncPhone').value.trim(); if(!ph) return;
    const { error } = await sb.rpc('sales_dnc_add', { p_phone: ph, p_reason: host.querySelector('#salesDncReason').value.trim() || null });
    if(error){ relayFail(error, 'Could not add the number'); return; }
    recordsToast('Added to the do-not-call list'); renderSalesAdmin();
  };
}

// ---------- recordings: Relay's own copy ----------
async function salesPlayRecording(callId, btn){
  const c = ((salesState.data || {}).calls || []).find(x => x.id === callId); if(!c) return;
  if(btn){ btn.disabled = true; btn.textContent = 'Getting the recording…'; }
  let path = c.recording_path;
  if(!path){
    const { data, error } = await salesInvoke({ action: 'recording', call_id: callId });
    if(error){ if(btn){ btn.disabled = false; btn.textContent = 'Play recording'; } relayNotice(error.message || 'The recording could not be fetched. Try again in a minute.'); return; }
    path = data.path; c.recording_path = path;
  }
  const { data: signed, error: e2 } = await sb.storage.from('sales-recordings').createSignedUrls([path], 3600);
  const url = signed && signed[0] && signed[0].signedUrl;
  if(e2 || !url){ if(btn){ btn.disabled = false; btn.textContent = 'Play recording'; } relayFail(e2 || { message: 'No link' }, 'Could not open the recording'); return; }
  const box = document.getElementById('salesRec' + callId);
  if(box){ box.innerHTML = `<audio controls autoplay preload="auto" src="${esc(url)}"></audio>`; }
}

// ---------- listen live (Vapi monitor.listenUrl: 16-bit PCM, both sides; played through the browser) ----------
function salesStopListening(){
  const L = SALES_LIVE; L.id = null;
  try { if(L.ws) L.ws.close(); } catch(_){}
  try { if(L.ctx) L.ctx.close(); } catch(_){}
  L.ws = null; L.ctx = null;
}
function salesListen(callId){
  if(SALES_LIVE.id === callId){ salesStopListening(); renderSalesAdmin(); return; }
  salesStopListening();
  const c = ((salesState.data || {}).calls || []).find(x => x.id === callId) || (window.__humanCallRow && window.__humanCallRow.id === callId ? window.__humanCallRow : null);
  if(!c || !c.listen_url){ relayNotice('This call cannot be listened to.'); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if(!AC || typeof WebSocket === 'undefined'){ relayNotice('This browser cannot play the live call.'); return; }
  const ctx = new AC(), ws = new WebSocket(c.listen_url);
  ws.binaryType = 'arraybuffer';
  Object.assign(SALES_LIVE, { id: callId, ws, ctx });
  let rate = 16000, ch = 2, at = 0;
  ws.onmessage = (e) => {
    if(typeof e.data === 'string'){ try { const m = JSON.parse(e.data); if(m.type === 'start'){ rate = Number(m.sampleRate) || 16000; ch = Number(m.channels) || 2; } } catch(_){} return; }
    const pcm = new Int16Array(e.data), frames = Math.floor(pcm.length / ch); if(!frames) return;
    const buf = ctx.createBuffer(1, frames, rate), out = buf.getChannelData(0);
    for(let i = 0; i < frames; i++){ let v = 0; for(let k = 0; k < ch; k++) v += pcm[i * ch + k]; out[i] = Math.max(-1, Math.min(1, v / 32768)); }   // both sides together
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    if(at < ctx.currentTime) at = ctx.currentTime + 0.08;
    src.start(at); at += buf.duration;
  };
  ws.onclose = () => { if(SALES_LIVE.ws === ws){ salesStopListening(); renderSalesAdmin(); if(typeof humanCallRefresh === 'function') humanCallRefresh(); } };
  ws.onerror = () => { if(SALES_LIVE.ws === ws){ relayNotice('The live call could not be played. It may have just ended.'); } };
  renderSalesAdmin();
}

async function salesPlace(body){
  const { data, error } = await salesInvoke(body);
  if(error){ relayFail(error, 'Could not start the calls'); renderSalesAdmin(); return; }
  const fails = (data.failed || []).map(x => `${x.business}: ${x.error}`);
  if(data.started) recordsToast(`Calling ${data.started} ${data.started === 1 ? 'number' : 'numbers'} now`);
  if(fails.length) relayNotice(`${fails.length} could not be called:\n${fails.join('\n')}`);
  else if(!data.started) relayNotice(data.note || 'Nobody is due a call right now.');
  renderSalesAdmin();
}

// ---------- Add numbers: one shop, a file, or a pasted list ----------
async function salesAddRows(rows){
  const { data, error } = await sb.rpc('sales_add_leads', { p_rows: rows });
  if(error){ relayFail(error, 'Could not add the numbers'); return false; }
  closeFormSheet();
  const r = data || {}, bad = r.bad || [];
  const parts = [`${r.added || 0} added`]; if(r.duplicates) parts.push(`${r.duplicates} already on the list`); if(r.blocked) parts.push(`${r.blocked} on the do-not-call list`);
  if(bad.length) relayNotice(`${parts.join(', ')}.\n${bad.length} not added:\n${bad.slice(0, 15).map(b => `Line ${b.row} (${b.business || b.phone || 'empty'}): ${b.why}`).join('\n')}`);
  else recordsToast(parts.join(', '));
  salesState.view = 'numbers'; renderSalesAdmin();
  return true;
}
function salesAddDialog(){
  const form = document.createElement('div'); form.className = 'sales-form';
  form.innerHTML = `<div class="sales-views" role="tablist">
      <button type="button" role="tab" class="sales-view active" data-addmode="one" aria-selected="true">One shop</button>
      <button type="button" role="tab" class="sales-view" data-addmode="file" aria-selected="false">A file (CSV or Excel)</button>
      <button type="button" role="tab" class="sales-view" data-addmode="paste" aria-selected="false">Paste a list</button></div>
    <form id="salesOne" class="sales-addone">
      <label class="sales-wide">Business name *<input name="business" required maxlength="160" autocomplete="off"></label>
      <label>Phone *<input name="phone" type="tel" required maxlength="30" autocomplete="off"></label>
      <label>Contact<input name="contact" maxlength="120" autocomplete="off"></label>
      <label>Email<input name="email" type="email" maxlength="200" autocomplete="off"></label>
      <label>Website<input name="website" maxlength="200" autocomplete="off"></label>
      <label>City<input name="city" maxlength="80" autocomplete="off"></label>
      <label>State<input name="state" maxlength="40" autocomplete="off" placeholder="FL"></label>
      <label class="sales-wide">Notes<textarea name="note" rows="2" maxlength="1000"></textarea></label>
      <div class="sales-wide form-actions"><button type="submit" class="btn-primary">Add the shop</button></div>
    </form>
    <div id="salesFileBox" class="hidden">
      <p class="meta">A spreadsheet with one shop per row and headings like Business, Phone, Contact, Email, City, State, Website. Only business and phone are needed.</p>
      <label class="mig-drop sales-drop"><input type="file" id="salesFile" accept=".csv,.xlsx,.xls,text/csv" hidden><b>Choose a file</b><span>CSV or Excel</span></label>
      <div id="salesMap"></div>
    </div>
    <div id="salesPasteBox" class="hidden">
      <p class="meta">One shop per line: business name and phone number (as on Google Maps). A contact name and email are optional. Commas or tabs both work.</p>
      <label>Numbers<textarea id="salesPaste" rows="8" placeholder="Summit Truck Repair, (407) 555-0101&#10;Torres Diesel, 407-555-0102"></textarea></label>
      <p class="meta" id="salesPasteCount">0 found</p>
      <div class="form-actions"><button type="button" class="btn-primary" id="salesPasteGo">Add to the list</button></div>
    </div>`;
  const $ = s => form.querySelector(s);
  form.querySelectorAll('[data-addmode]').forEach(b => b.onclick = () => {
    form.querySelectorAll('[data-addmode]').forEach(x => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', on); });
    $('#salesOne').classList.toggle('hidden', b.dataset.addmode !== 'one');
    $('#salesFileBox').classList.toggle('hidden', b.dataset.addmode !== 'file');
    $('#salesPasteBox').classList.toggle('hidden', b.dataset.addmode !== 'paste');
  });
  $('#salesOne').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = n => (f.elements[n].value || '').trim();
    if(!v('business') || !v('phone')){ relayNotice('Type the business name and phone number.'); return; }
    await salesAddRows([{ business: v('business'), phone: v('phone'), contact: v('contact'), email: v('email'), website: v('website'), city: v('city'), state: v('state').toUpperCase(), note: v('note') }]);
  };
  const ta = $('#salesPaste'), cnt = $('#salesPasteCount');
  ta.oninput = () => { cnt.textContent = `${salesParse(ta.value).length} found`; };
  $('#salesPasteGo').onclick = async () => {
    const rows = salesParse(ta.value);
    if(!rows.length){ relayNotice('Paste at least one line with a business name and a phone number.'); return; }
    await salesAddRows(rows);
  };
  $('#salesFile').onchange = async () => {
    const file = $('#salesFile').files[0]; if(!file) return;
    const box = $('#salesMap'); box.innerHTML = '<p class="meta">Reading the file…</p>';
    let rows;
    try { rows = await salesReadFile(file); } catch(err){ box.innerHTML = `<p class="form-error">${esc(err.message || 'This file could not be read.')}</p>`; return; }
    if(rows.length < 2){ box.innerHTML = '<p class="form-error">The file has no rows under its headings.</p>'; return; }
    const headers = rows[0].map(h => String(h || '').trim()), body = rows.slice(1);
    const map = salesMatchColumns(headers);
    const draw = () => {
      const pick = (k) => `<select data-mapk="${k}"><option value="">—</option>${headers.map((h, i) => `<option value="${i}" ${map[k] === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select>`;
      const ok = map.business != null && map.phone != null;
      const sample = body.slice(0, 3).map(r => `<li>${esc([r[map.business], r[map.phone], r[map.city], r[map.state]].filter(x => x != null && String(x).trim()).join(' · '))}</li>`).join('');
      box.innerHTML = `<p><b>${body.length}</b> rows in <b>${esc(file.name)}</b>. Check which column is which:</p>
        <div class="sales-mapgrid">${SALES_FIELDS.map(([k, lbl]) => `<label>${esc(lbl)}${k === 'business' || k === 'phone' ? ' *' : ''}${pick(k)}</label>`).join('')}</div>
        ${ok ? `<p class="meta">First rows:</p><ul class="sales-sample">${sample}</ul>` : '<p class="form-error">Choose the Business and Phone columns.</p>'}
        <div class="form-actions"><button type="button" class="btn-primary" id="salesFileGo" ${ok ? '' : 'disabled'}>Add ${body.length} shops</button></div>`;
      box.querySelectorAll('[data-mapk]').forEach(s => s.onchange = () => { if(s.value === '') delete map[s.dataset.mapk]; else map[s.dataset.mapk] = Number(s.value); draw(); });
      const go = box.querySelector('#salesFileGo');
      if(go) go.onclick = async () => {
        const g = (r, k) => map[k] == null ? '' : String(r[map[k]] == null ? '' : r[map[k]]).trim();
        go.disabled = true;
        await salesAddRows(body.slice(0, 2000).map(r => ({ business: g(r, 'business'), phone: g(r, 'phone'), contact: g(r, 'contact'), email: g(r, 'email'),
          city: g(r, 'city'), state: g(r, 'state').toUpperCase(), website: g(r, 'website'), note: g(r, 'note') })));
      };
    };
    draw();
  };
  openFormSheet('Add numbers to call', [form]);
}

function salesSettingsDialog(){
  const s = (salesState.data && salesState.data.settings) || {};
  const form = document.createElement('form'); form.className = 'sales-form';
  const t = v => String(v || '').slice(0, 5);
  form.innerHTML = `<label class="sales-check"><input type="checkbox" id="ssPaused" ${s.paused ? 'checked' : ''}> Pause all calling</label>
    <label>Vapi assistant ID<input type="text" id="ssAsst" value="${esc(s.assistant_id || '')}" autocomplete="off"></label>
    <label>Vapi phone number ID (your Twilio number in Vapi)<input type="text" id="ssPhone" value="${esc(s.phone_number_id || '')}" autocomplete="off" placeholder="From Vapi → Phone Numbers"></label>
    <div class="sales-two"><label>Call from<input type="time" id="ssFrom" value="${esc(t(s.call_from) || '09:00')}"></label><label>Call until<input type="time" id="ssTo" value="${esc(t(s.call_to) || '17:00')}"></label></div>
    <label>Time zone<input type="text" id="ssTz" value="${esc(s.timezone || 'America/Chicago')}" placeholder="America/Chicago"></label>
    <label class="sales-check"><input type="checkbox" id="ssWeek" ${s.weekdays_only !== false ? 'checked' : ''}> Weekdays only</label>
    <div class="sales-two"><label>Your cell (rings when you take a call)<input type="tel" id="ssHuman" value="${esc(salesPhone(s.human_phone || '+14172030461'))}" autocomplete="off"></label>
      <label>Call screen rings for<select id="ssRing">${[15, 20, 25, 30, 45].map(n => `<option value="${n}" ${Number(s.human_ring_seconds || 25) === n ? 'selected' : ''}>${n} seconds</option>`).join('')}</select></label></div>
    <div class="sales-two"><label>Calls per day<input type="number" id="ssLimit" min="1" max="500" value="${Number(s.daily_limit || 30)}"></label><label>Tries per number<input type="number" id="ssTries" min="1" max="10" value="${Number(s.max_attempts || 3)}"></label></div>
    <div class="form-actions"><button type="submit" class="btn-primary">Save</button></div>
    <hr><p class="meta">After saving a new assistant, press this once so the agent sends results, demo requests and recordings back to Relay, and can be listened to live.</p>
    <button type="button" class="ghost-btn" id="ssConnect">Connect the agent to Relay</button>`;
  form.onsubmit = async e => {
    e.preventDefault(); const v = id => form.querySelector(id);
    const cell = v('#ssHuman').value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if(!/^[2-9]\d{9}$/.test(cell)){ relayNotice('Your cell number: 10 digits, like (417) 203-0461.'); return; }
    const rec = { human_phone: '+1' + cell, human_ring_seconds: Number(v('#ssRing').value) || 25, paused: v('#ssPaused').checked, assistant_id: v('#ssAsst').value.trim() || null, phone_number_id: v('#ssPhone').value.trim() || null,
      call_from: v('#ssFrom').value || '09:00', call_to: v('#ssTo').value || '17:00', timezone: v('#ssTz').value.trim() || 'America/Chicago',
      weekdays_only: v('#ssWeek').checked, daily_limit: Math.min(500, Math.max(1, Number(v('#ssLimit').value) || 30)), max_attempts: Math.min(10, Math.max(1, Number(v('#ssTries').value) || 3)) };
    const { error } = await sb.from('sales_settings').update(rec).eq('id', 1);
    if(error){ relayFail(error, 'Could not save the settings'); return; }
    closeFormSheet(); recordsToast('Saved'); renderSalesAdmin();
  };
  form.querySelector('#ssConnect').onclick = async ev => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Connecting…';
    const { data, error } = await salesInvoke({ action: 'setup' });
    b.disabled = false; b.textContent = 'Connect the agent to Relay';
    if(error || !data || data.ok === false){ relayFail(error || { message: (data && data.error) || 'No answer from the server' }, 'Could not connect the agent'); return; }
    recordsToast(`Connected: ${data.assistant}`);
  };
  openFormSheet('Sales call settings', [form]);
}

// live: results arrive while the page is open
function watchSalesCalls(){
  if(typeof session === 'undefined' || !session || session.role !== 'admin' || window.__salesWatch || typeof sb === 'undefined') return;
  const again = () => { const p = document.getElementById('admin-sales'); if(p && !p.classList.contains('hidden')){ clearTimeout(window.__salesT); window.__salesT = setTimeout(renderSalesAdmin, 600); } };
  window.__salesWatch = sb.channel('relay-sales-calls')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sales_calls' }, again)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sales_leads' }, again)
    .subscribe();
}

document.addEventListener('click', e => {
  if(e.target.closest && e.target.closest('.dash-tab[data-target="admin-sales"]')) setTimeout(() => { watchSalesCalls(); renderSalesAdmin(); }, 0);
});
