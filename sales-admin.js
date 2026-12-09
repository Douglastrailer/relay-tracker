// ============================================================
// RelayFleet — Admin → Sales calls (migration 0094, Edge Functions sales-call and sales-webhook).
// Relay's AI sales agent (Vapi) calls the numbers Douglas lists and tries to book a demo.
// Here: add numbers (one or a pasted list), call one or the next few, see every call's result, summary,
// transcript and recording, keep a do-not-call list, and set the calling hours, daily limit and pause switch.
// A "yes" to a demo also appears in Admin → Requests, marked "From a sales call".
// ============================================================
const SALES_STATUS = { new: 'To call', calling: 'Calling now', no_answer: 'No answer', voicemail: 'Voicemail', talked: 'Spoke, no result',
  call_back: 'Call back', not_interested: 'Not interested', wants_demo: 'Wants a demo', do_not_call: 'Do not call', wrong_number: 'Wrong number', failed: 'Call failed' };
const SALES_TONE = { wants_demo: 'good', call_back: 'warn', calling: 'live', not_interested: 'muted', do_not_call: 'bad', wrong_number: 'muted', failed: 'bad' };
const salesState = { view: 'numbers', filter: 'all', q: '', open: new Set(), data: null };

const salesWhen = v => v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const salesDur = s => s == null ? '' : (s >= 60 ? Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s' : Math.round(s) + ' s');
const salesTag = st => `<span class="sales-tag tone-${SALES_TONE[st] || 'plain'}">${esc(SALES_STATUS[st] || st || '')}</span>`;
const salesPhone = p => { const m = String(p || '').match(/^\+1(\d{3})(\d{3})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(p || ''); };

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

async function salesLoad(){
  const [s, l, c, d] = await Promise.all([
    sb.from('sales_settings').select('id, assistant_id, phone_number_id, daily_limit, call_from, call_to, timezone, weekdays_only, max_attempts, paused, updated_at').eq('id', 1).maybeSingle(),
    sb.from('sales_leads').select('*').order('id', { ascending: false }).limit(2000),
    sb.from('sales_calls').select('*').order('created_at', { ascending: false }).limit(300),
    sb.from('sales_dnc').select('*').order('created_at', { ascending: false }).limit(1000)]);
  const err = s.error || l.error || c.error || d.error;
  if(err) return { error: err };
  return { settings: s.data || {}, leads: l.data || [], calls: c.data || [], dnc: d.data || [] };
}

function salesCallCard(c, leadsById){
  const lead = leadsById[c.lead_id] || {};
  const who = lead.business || salesPhone(c.phone) || 'Unknown number';
  const live = ['queued', 'ringing', 'in-progress', 'forwarding'].includes(c.status);
  return `<article class="sales-call" id="salesCall${c.id}" data-salescallid="${c.id}">
    <div class="sales-call-head"><b>${esc(who)}</b>${live ? salesTag('calling') : salesTag(c.outcome || 'talked')}
      <span class="meta">${esc(salesWhen(c.created_at))}${c.duration_seconds != null ? ' · ' + esc(salesDur(c.duration_seconds)) : ''}${c.cost != null ? ' · $' + Number(c.cost).toFixed(2) : ''}${lead.business ? ' · ' + esc(salesPhone(c.phone)) : ''}</span></div>
    ${c.summary ? `<p class="sales-sum">${esc(c.summary)}</p>` : ''}
    ${c.notes ? `<p class="meta">Agent's note: ${esc(c.notes)}</p>` : ''}
    ${c.callback_at ? `<p class="meta">Call back: ${esc(salesWhen(c.callback_at))}</p>` : ''}
    ${c.error ? `<p class="form-error">${esc(c.error)}</p>` : ''}
    ${c.demo_request_id ? `<p><button type="button" class="text-btn" data-salesdemo="${c.demo_request_id}">Demo request in Requests →</button></p>` : ''}
    ${c.recording_url ? `<audio controls preload="none" src="${esc(c.recording_url)}"></audio>` : (c.status === 'ended' && c.outcome !== 'no_answer' ? '<p class="meta">No recording.</p>' : '')}
    ${c.transcript ? `<details class="sales-tr"><summary>Transcript</summary><pre>${esc(c.transcript)}</pre></details>` : ''}
  </article>`;
}

async function renderSalesAdmin(){
  const host = document.getElementById('adminSalesBox'); if(!host || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  if(!host.dataset.ready){ host.innerHTML = `<p class="meta">Loading…</p>`; host.dataset.ready = '1'; }
  const data = await salesLoad();
  if(data.error){ host.innerHTML = `<div class="section-head"><h2>Sales calls</h2></div><p class="meta">Run migration 0094 to use Sales calls. (${esc(data.error.message || 'error')})</p>`; return; }
  salesState.data = data;
  const { settings: s, leads, calls, dnc } = data;
  const leadsById = Object.fromEntries(leads.map(l => [l.id, l]));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const callsToday = calls.filter(c => new Date(c.created_at) >= today).length;
  const due = leads.filter(l => l.status === 'new' || (l.status === 'call_back' && (!l.callback_at || new Date(l.callback_at) <= new Date())) ||
    (['no_answer', 'voicemail', 'failed'].includes(l.status) && l.attempts < (s.max_attempts || 3))).length;
  const demos = leads.filter(l => l.status === 'wants_demo').length;
  const ready = !!(s.assistant_id && s.phone_number_id);
  const hours = s.call_from ? `${String(s.call_from).slice(0, 5)}–${String(s.call_to).slice(0, 5)} ${s.timezone}${s.weekdays_only ? ', weekdays' : ''}` : '';

  const q = salesState.q.toLowerCase();
  const shown = leads.filter(l => (salesState.filter === 'all' || l.status === salesState.filter) &&
    (!q || [l.business, l.contact, l.phone, l.email, l.note].some(v => String(v || '').toLowerCase().includes(q))));
  const counts = leads.reduce((a, l) => (a[l.status] = (a[l.status] || 0) + 1, a), {});
  const callsBy = calls.reduce((a, c) => ((a[c.lead_id] = a[c.lead_id] || []).push(c), a), {});

  const numbers = `<div class="sales-tools">
      <label class="sr-only" for="salesFilter">Show</label>
      <select id="salesFilter"><option value="all">All (${leads.length})</option>${Object.keys(SALES_STATUS).filter(k => counts[k]).map(k => `<option value="${k}" ${salesState.filter === k ? 'selected' : ''}>${esc(SALES_STATUS[k])} (${counts[k]})</option>`).join('')}</select>
      <input type="search" id="salesSearch" placeholder="Search business, name, phone" value="${esc(salesState.q)}" aria-label="Search numbers">
    </div>
    <div class="sales-list">${shown.slice(0, 500).map(l => {
      const lc = callsBy[l.id] || [], open = salesState.open.has(l.id);
      return `<div class="sales-lead${l.status === 'wants_demo' ? ' is-demo' : ''}" data-lead="${l.id}">
        <div class="sales-lead-main">
          <div class="sales-who"><b>${esc(l.business)}</b><span class="meta">${esc([l.contact, salesPhone(l.phone), l.email].filter(Boolean).join(' · '))}</span>${l.note ? `<span class="meta">${esc(l.note)}</span>` : ''}</div>
          <div class="sales-st">${salesTag(l.status)}<span class="meta">${l.attempts ? `${l.attempts} ${l.attempts === 1 ? 'try' : 'tries'} · ${esc(salesWhen(l.last_called_at))}` : 'Not called yet'}${l.status === 'call_back' && l.callback_at ? ' · back ' + esc(salesWhen(l.callback_at)) : ''}</span></div>
          <div class="sales-act">
            <button type="button" class="ghost-btn" data-salescall="${l.id}" ${l.status === 'do_not_call' || l.status === 'calling' || !ready ? 'disabled' : ''}>Call</button>
            ${lc.length ? `<button type="button" class="text-btn" data-salesopen="${l.id}" aria-expanded="${open}">${open ? 'Hide' : 'Calls'} (${lc.length})</button>` : ''}
            ${l.status !== 'do_not_call' ? `<button type="button" class="text-btn" data-salesdnc="${esc(l.phone)}">Don't call</button>` : ''}
            <button type="button" class="text-btn danger" data-salesdel="${l.id}" aria-label="Remove ${esc(l.business)}">Remove</button>
          </div>
        </div>
        ${open ? `<div class="sales-calls">${lc.map(c => salesCallCard(c, leadsById)).join('')}</div>` : ''}
      </div>`; }).join('') || `<p class="meta">${leads.length ? 'No numbers match.' : 'No numbers yet. Press "Add numbers" to list the shops to call.'}</p>`}
      ${shown.length > 500 ? `<p class="meta">Showing 500 of ${shown.length}. Search to find the rest.</p>` : ''}</div>`;

  const callsView = `<div class="sales-list">${calls.map(c => salesCallCard(c, leadsById)).join('') || '<p class="meta">No calls yet.</p>'}</div>`;
  const dncView = `<form class="sales-tools" id="salesDncForm"><input type="tel" id="salesDncPhone" placeholder="Phone number" aria-label="Phone number to block"><input type="text" id="salesDncReason" placeholder="Reason (optional)" aria-label="Reason"><button type="submit" class="ghost-btn">Add to the list</button></form>
    <p class="meta">These numbers are never called. People who say "don't call me" on a call are added by themselves.</p>
    <div class="sales-list">${dnc.map(d => `<div class="sales-dnc-row"><b>${esc(salesPhone(d.phone))}</b><span class="meta">${esc(d.source === 'call' ? 'Asked on a call' : 'Added by you')}${d.reason ? ' · ' + esc(d.reason) : ''} · ${esc(salesWhen(d.created_at))}</span><button type="button" class="text-btn" data-salesundnc="${esc(d.phone)}">Remove</button></div>`).join('') || '<p class="meta">Nobody on the list.</p>'}</div>`;

  host.innerHTML = `<div class="section-head"><h2>Sales calls</h2>
      <div class="sales-head-btns"><button type="button" class="ghost-btn" id="salesAdd">Add numbers</button>
      <span class="sales-next"><label class="sr-only" for="salesCount">How many</label><select id="salesCount">${[1, 3, 5, 10].map(n => `<option ${n === 5 ? 'selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="primary-btn" id="salesNext" ${ready && !s.paused ? '' : 'disabled'}>Call next</button></span>
      <button type="button" class="ghost-btn" id="salesSettings">Settings</button></div></div>
    ${!ready ? `<p class="sales-warn">Add the Vapi phone number (your Twilio number) in Settings before calling.</p>` : ''}
    ${s.paused ? `<p class="sales-warn">Calling is paused. Turn it back on in Settings.</p>` : ''}
    <p class="meta">Calls ${esc(hours)} · ${callsToday} of ${s.daily_limit || 0} today · up to ${s.max_attempts || 3} tries per number · the agent says the call is recorded.</p>
    <div class="stat-strip sales-stats">
      <div class="stat-box"><b>${due}</b><span>To call</span></div>
      <div class="stat-box"><b>${callsToday}</b><span>Called today</span></div>
      <div class="stat-box"><b>${demos}</b><span>Want a demo</span></div>
      <div class="stat-box"><b>${dnc.length}</b><span>Do not call</span></div>
    </div>
    <div class="sales-views" role="tablist">${[['numbers', `Numbers (${leads.length})`], ['calls', `Calls and recordings (${calls.length})`], ['dnc', `Do not call (${dnc.length})`]].map(([k, t]) =>
      `<button type="button" role="tab" class="sales-view${salesState.view === k ? ' active' : ''}" aria-selected="${salesState.view === k}" data-salesview="${k}">${esc(t)}</button>`).join('')}</div>
    <div class="sales-body">${salesState.view === 'calls' ? callsView : salesState.view === 'dnc' ? dncView : numbers}</div>`;

  host.querySelectorAll('[data-salesview]').forEach(b => b.onclick = () => { salesState.view = b.dataset.salesview; renderSalesAdmin(); });
  const f = host.querySelector('#salesFilter'); if(f) f.onchange = () => { salesState.filter = f.value; renderSalesAdmin(); };
  const se = host.querySelector('#salesSearch'); if(se) se.oninput = () => { salesState.q = se.value; clearTimeout(salesState.t); salesState.t = setTimeout(async () => { await renderSalesAdmin(); const n = document.getElementById('salesSearch'); if(n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
  host.querySelector('#salesAdd').onclick = salesAddDialog;
  host.querySelector('#salesSettings').onclick = salesSettingsDialog;
  host.querySelector('#salesNext').onclick = async () => {
    const n = Number(host.querySelector('#salesCount').value) || 5;
    if(!(await relayConfirm({ message: `Call the next ${n} ${n === 1 ? 'number' : 'numbers'} now? The AI agent calls them right away and each call uses Vapi and Twilio minutes.`, confirmText: 'Call now' }))) return;
    await salesPlace({ action: 'call', count: n });
  };
  host.querySelectorAll('[data-salescall]').forEach(b => b.onclick = async () => {
    const l = leadsById[b.dataset.salescall];
    if(!(await relayConfirm({ message: `Call ${l ? l.business : 'this number'} now?`, confirmText: 'Call now' }))) return;
    b.disabled = true; await salesPlace({ action: 'call', lead_ids: [Number(b.dataset.salescall)] });
  });
  host.querySelectorAll('[data-salesopen]').forEach(b => b.onclick = () => { const id = Number(b.dataset.salesopen); salesState.open.has(id) ? salesState.open.delete(id) : salesState.open.add(id); renderSalesAdmin(); });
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
  host.querySelectorAll('[data-salesdemo]').forEach(b => b.onclick = () => { const t = document.querySelector('.dash-tab[data-target="admin-requests"]'); if(t) t.click(); });
  const df = host.querySelector('#salesDncForm'); if(df) df.onsubmit = async e => {
    e.preventDefault(); const ph = host.querySelector('#salesDncPhone').value.trim(); if(!ph) return;
    const { error } = await sb.rpc('sales_dnc_add', { p_phone: ph, p_reason: host.querySelector('#salesDncReason').value.trim() || null });
    if(error){ relayFail(error, 'Could not add the number'); return; }
    recordsToast('Added to the do-not-call list'); renderSalesAdmin();
  };
}

async function salesPlace(body){
  const { data, error } = await sb.functions.invoke('sales-call', { body });
  if(error || !data || data.ok === false){ relayFail(error || { message: (data && data.error) || 'No answer from the server' }, 'Could not start the calls'); renderSalesAdmin(); return; }
  const fails = (data.failed || []).map(x => `${x.business}: ${x.error}`);
  if(data.started) recordsToast(`Calling ${data.started} ${data.started === 1 ? 'number' : 'numbers'} now`);
  if(fails.length) relayNotice(`${fails.length} could not be called:\n${fails.join('\n')}`);
  else if(!data.started) relayNotice(data.note || 'Nobody is due a call right now.');
  renderSalesAdmin();
}

function salesAddDialog(){
  const form = document.createElement('form'); form.className = 'sales-form';
  form.innerHTML = `<p class="meta">One shop per line: business name and phone number (as on Google Maps). A contact name and email are optional. Commas or tabs both work, so you can paste from a spreadsheet.</p>
    <label>Numbers<textarea id="salesPaste" rows="8" placeholder="Summit Truck Repair, (407) 555-0101&#10;Torres Diesel, 407-555-0102"></textarea></label>
    <p class="meta" id="salesPasteCount">0 found</p>
    <div class="form-actions"><button type="submit" class="primary-btn">Add to the list</button></div>`;
  const ta = form.querySelector('#salesPaste'), cnt = form.querySelector('#salesPasteCount');
  ta.oninput = () => { const rows = salesParse(ta.value); cnt.textContent = `${rows.length} found`; };
  form.onsubmit = async e => {
    e.preventDefault(); const rows = salesParse(ta.value);
    if(!rows.length){ relayNotice('Paste at least one line with a business name and a phone number.'); return; }
    const { data, error } = await sb.rpc('sales_add_leads', { p_rows: rows });
    if(error){ relayFail(error, 'Could not add the numbers'); return; }
    closeFormSheet();
    const r = data || {}, bad = r.bad || [];
    const parts = [`${r.added || 0} added`]; if(r.duplicates) parts.push(`${r.duplicates} already on the list`); if(r.blocked) parts.push(`${r.blocked} on the do-not-call list`);
    if(bad.length) relayNotice(`${parts.join(', ')}.\n${bad.length} not added:\n${bad.slice(0, 15).map(b => `Line ${b.row} (${b.business || b.phone || 'empty'}): ${b.why}`).join('\n')}`);
    else recordsToast(parts.join(', '));
    salesState.view = 'numbers'; renderSalesAdmin();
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
    <div class="sales-two"><label>Calls per day<input type="number" id="ssLimit" min="1" max="500" value="${Number(s.daily_limit || 30)}"></label><label>Tries per number<input type="number" id="ssTries" min="1" max="10" value="${Number(s.max_attempts || 3)}"></label></div>
    <div class="form-actions"><button type="submit" class="primary-btn">Save</button></div>
    <hr><p class="meta">After saving a new assistant, press this once so the agent sends results, demo requests and recordings back to Relay.</p>
    <button type="button" class="ghost-btn" id="ssConnect">Connect the agent to Relay</button>`;
  form.onsubmit = async e => {
    e.preventDefault(); const v = id => form.querySelector(id);
    const rec = { paused: v('#ssPaused').checked, assistant_id: v('#ssAsst').value.trim() || null, phone_number_id: v('#ssPhone').value.trim() || null,
      call_from: v('#ssFrom').value || '09:00', call_to: v('#ssTo').value || '17:00', timezone: v('#ssTz').value.trim() || 'America/Chicago',
      weekdays_only: v('#ssWeek').checked, daily_limit: Math.min(500, Math.max(1, Number(v('#ssLimit').value) || 30)), max_attempts: Math.min(10, Math.max(1, Number(v('#ssTries').value) || 3)) };
    const { error } = await sb.from('sales_settings').update(rec).eq('id', 1);
    if(error){ relayFail(error, 'Could not save the settings'); return; }
    closeFormSheet(); recordsToast('Saved'); renderSalesAdmin();
  };
  form.querySelector('#ssConnect').onclick = async ev => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Connecting…';
    const { data, error } = await sb.functions.invoke('sales-call', { body: { action: 'setup' } });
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
