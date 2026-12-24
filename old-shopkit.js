// ============================================================
// RelayFleet — v2 features 5 and 6 (migration 0080). Decided by Douglas, 27 Nov.
//  · Payment reminders: Settings → Customer updates (on by default; each step on/off) and, on every unpaid invoice, what was
//    sent, what comes next, "Send reminder now", and stop for this invoice or this customer.
//  · Standard jobs: Settings → Standard jobs (and the shop's margin target), and "+ Standard job" in the estimate/invoice
//    editor, with the ones that match the complaint first and a warning when a job is under the margin target.
//  · The morning summary email (Settings → Customer updates): on/off, the hour, "Email me today's summary now".
//  · The private TV link for a bay screen (Settings → Shop bays): unit numbers only, never customer names or prices.
//  · The repeat-repair warning on a work order: the same unit back within 90 days, or still under warranty.
// ============================================================
const REM_STEPS = [['before_3', '3 days before the due date'], ['on_due', 'On the due date'], ['after_7', '7 days after'], ['after_14', '14 days after']];
const REM_LABEL = { before_3: '3 days before the due date', due: 'on the due date', after_7: '7 days after the due date', after_14: '14 days after the due date', manual: 'sent by hand' };
function skMoney(n){ return '$' + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function skDate(d){ return d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
function skCanSettings(){ return !!session && session.role === 'shop' && (typeof can !== 'function' || can('settings')); }
function skCanBilling(){ return !!session && (session.role === 'accountant' || (session.role === 'shop' && (typeof can !== 'function' || can('billing')))); }

// ---------------- Settings → Customer updates: payment reminders ----------------
async function remSettingsBox(){
  const box = document.getElementById('reminderSettings'); if(!box || !skCanSettings()) return;
  const { data, error } = await sb.rpc('get_reminder_settings');
  if(error){ box.innerHTML = `<p class="form-error">${esc(friendlyError(error).message)}</p>`; return; }
  const s = data || { enabled: true, before_3: true, on_due: true, after_7: true, after_14: true };
  box.innerHTML = `<div class="section-head" style="margin-top:22px;"><h2>Payment reminders</h2></div><div class="card new-job-form sk-card">
    <label class="check-row"><input type="checkbox" id="remOn"${s.enabled ? ' checked' : ''}> <b>Email customers about invoices that are due or late</b></label>
    <p class="meta">Each reminder says the invoice number and date, what is owed, how to pay, and carries the invoice. It comes from your shop's name; answers come into Messages. Reminders stop when the invoice is paid, written off or voided. Invoices on installments get a reminder for each payment.</p>
    <div class="sk-steps">${REM_STEPS.map(([k, l]) => `<label class="check-row"><input type="checkbox" data-remstep="${k}"${s[k] ? ' checked' : ''}${s.enabled ? '' : ' disabled'}> ${esc(l)}</label>`).join('')}</div>
    <p class="meta">Turn reminders off for one customer or one invoice on that invoice.</p></div>`;
  const save = async (patch) => { const { error: e } = await sb.rpc('save_reminder_settings', { p: patch }); if(e){ relayFail(e, 'Could not save'); remSettingsBox(); return; } if(typeof recordsToast === 'function') recordsToast('Saved'); };
  document.getElementById('remOn').onchange = async (e) => { await save({ enabled: e.target.checked }); remSettingsBox(); };
  box.querySelectorAll('[data-remstep]').forEach(c => c.onchange = () => save({ [c.dataset.remstep]: c.checked }));
}

// ---------------- the reminders box on an invoice ----------------
async function remInvoiceBox(doc){
  const box = document.getElementById('estReminders'); if(!box) return;
  if(!doc || doc.kind !== 'invoice' || !['unpaid', 'sent'].includes(doc.status) || !skCanBilling()){ box.innerHTML = ''; return; }
  const { data, error } = await sb.rpc('invoice_reminder_info', { p_invoice: doc.id });
  if(!estCurrent || estCurrent.doc.id !== doc.id) return;
  if(error || !data){ box.innerHTML = ''; return; }
  const d = data, sent = d.sent || [];
  const why = !d.settings_on ? 'Payment reminders are turned off for your shop (Settings → Customer updates).'
    : d.invoice_off ? 'Reminders are turned off for this invoice.' : d.customer_off ? 'Reminders are turned off for this customer.'
    : d.customer_no_email ? 'This customer turned off emails.' : !d.address ? 'No email address: add the customer\'s email on this invoice.' : '';
  const accountant = session.role === 'accountant';
  box.innerHTML = `<details class="est-versions sk-rem"><summary>Payment reminders: ${sent.length ? relayFmt(sent.length === 1 ? '{n} sent' : '{n} sent', { n: sent.length }) + ', last ' + esc(skDate(sent[0].at)) : 'none sent yet'}${d.next && !why ? ' · next ' + esc(skDate(d.next.date)) : ''}</summary>
    ${why ? `<p class="meta">${esc(why)}</p>` : d.next ? `<p class="meta">${esc(relayFmt('Next: {d} ({s}), to {a}.', { d: skDate(d.next.date), s: REM_LABEL[d.next.step] || d.next.step, a: d.address }))}</p>` : ''}
    ${sent.map(r => `<div class="ro-inv"><span>${esc(skDate(r.at))} · ${esc(REM_LABEL[r.step] || r.step)}</span><span class="meta">${esc(r.to || '')}</span><b>${skMoney(r.amount)}</b></div>`).join('')}
    <div class="sk-rem-acts"><button type="button" class="ghost-btn" id="remNow"${d.address ? '' : ' disabled'}>Send reminder now</button>
      <button type="button" class="text-btn" id="remInvToggle">${d.invoice_off ? 'Turn reminders back on for this invoice' : 'Stop reminders for this invoice'}</button>
      ${d.customer_id && !accountant ? `<button type="button" class="text-btn" id="remCustToggle">${d.customer_off ? 'Turn reminders back on for this customer' : 'Stop reminders for this customer'}</button>` : ''}</div></details>`;
  if(!document.getElementById('remNow')) return;   // the invoice window was closed while this loaded
  document.getElementById('remNow').onclick = async () => {
    if(!(await relayConfirm({ message: relayFmt('Email a reminder for {o} to {a} now?', { o: skMoney(d.owed), a: d.address }), confirmText: 'Send' }))) return;
    const { error: e } = await sb.rpc('send_reminder_now', { p_invoice: doc.id });
    if(e){ relayFail(e, 'Could not send the reminder'); return; }
    try { await sb.functions.invoke('send-notifications', { body: {} }); } catch(_){}   // send it now, not at the next run
    if(typeof recordsToast === 'function') recordsToast('Reminder sent'); remInvoiceBox(doc);
  };
  document.getElementById('remInvToggle').onclick = async () => { const { error: e } = await sb.rpc('set_reminders_off', { p_invoice: doc.id, p_customer: null, p_off: !d.invoice_off }); if(e){ relayFail(e, 'Could not change it'); return; } remInvoiceBox(doc); };
  const ct = document.getElementById('remCustToggle');
  if(ct) ct.onclick = async () => { const { error: e } = await sb.rpc('set_reminders_off', { p_invoice: null, p_customer: d.customer_id, p_off: !d.customer_off }); if(e){ relayFail(e, 'Could not change it'); return; } remInvoiceBox(doc); };
}

// ---------------- Settings → Customer updates: the morning summary ----------------
async function summaryBox(){
  const box = document.getElementById('summarySettings'); if(!box || !skCanSettings()) return;
  const { data } = await sb.rpc('get_summary_settings');
  const s = data || { on: true, hour: 7 };
  const hours = Array.from({ length: 24 }, (_, h) => [h, new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })]);
  box.innerHTML = `<div class="section-head" style="margin-top:22px;"><h2>Morning summary</h2></div><div class="card new-job-form sk-card">
    <label class="check-row"><input type="checkbox" id="sumOn"${s.on ? ' checked' : ''}> <b>Email the owner a summary every morning</b></label>
    <p class="meta">Yesterday's invoices and money collected, open work orders by stage, estimates waiting for approval, overdue invoices (oldest first), today's appointments and the AI phone line's calls.</p>
    <div class="sk-row"><label>At <select id="sumHour"${s.on ? '' : ' disabled'}>${hours.map(([h, l]) => `<option value="${h}"${Number(s.hour) === h ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <button type="button" class="ghost-btn" id="sumNow">Email me today's summary now</button></div></div>`;
  const save = async (on, hour) => { const { error } = await sb.rpc('save_summary_settings', { p_on: on, p_hour: hour }); if(error){ relayFail(error, 'Could not save'); return; } if(typeof recordsToast === 'function') recordsToast('Saved'); summaryBox(); };
  document.getElementById('sumOn').onchange = (e) => save(e.target.checked, null);
  document.getElementById('sumHour').onchange = (e) => save(null, Number(e.target.value));
  document.getElementById('sumNow').onclick = async () => {
    const { data: to, error } = await sb.rpc('send_summary_now');
    if(error){ relayFail(error, 'Could not send it'); return; }
    try { await sb.functions.invoke('send-notifications', { body: {} }); } catch(_){}
    relayNotice(relayFmt('Sent to {a}.', { a: to }), { kind: 'info' });
  };
}

// ---------------- Standard jobs ----------------
let SJ = null;   // { jobs, target_pct, tech_cost_rate }
async function sjLoad(){ const { data, error } = await sb.rpc('standard_jobs_list'); if(error) throw error; SJ = data || { jobs: [] }; return SJ; }
function sjMargin(n){
  if(!n || n.margin_pct == null) return '';
  return `<span class="sk-margin${n.below_target ? ' bad' : ''}" title="${n.unknown_costs ? esc('Some costs are not known (no technician cost, or a part not from your inventory): the margin may look too high.') : ''}">${esc(relayFmt('{m}% margin', { m: n.margin_pct }))}${n.unknown_costs ? '*' : ''}${n.below_target ? ' · ' + esc(relayFmt('under your {t}% target', { t: n.target_pct })) : ''}</span>`;
}
async function sjSettingsBox(){
  const box = document.getElementById('stdJobsBox'); if(!box || !skCanSettings()) return;
  try { await sjLoad(); } catch(e){ box.innerHTML = `<p class="form-error">${esc(friendlyError(e).message)}</p>`; return; }
  box.innerHTML = `<div class="section-head"><h2>Standard jobs</h2><span class="meta">Jobs you do often, with their hours, parts and price. Add one to an estimate or invoice in one click.</span></div>
    <div class="card new-job-form sk-card">
      <div class="sk-row"><label>Margin target for the shop <input type="number" id="sjTarget" min="0" max="95" step="1" value="${SJ.target_pct == null ? '' : Number(SJ.target_pct)}" placeholder="e.g. 40" style="width:90px"> %</label>
        <button type="button" class="ghost-btn" id="sjTargetSave">Save</button></div>
      <p class="meta">A job whose margin is under the target is marked. Margin = price minus cost (labor at your technician cost${SJ.tech_cost_rate ? ' of ' + esc(skMoney(SJ.tech_cost_rate)) + ' an hour' : ', set in Technician costs'}, parts at their stock cost).</p>
      <div class="sk-jobs">${(SJ.jobs || []).map(j => `<div class="ro-inv sk-job"><span><b>${esc(j.name)}</b>${j.description ? `<span class="meta"> · ${esc(j.description)}</span>` : ''}<br>${sjMargin(j.numbers)}</span><b>${skMoney(j.numbers && j.numbers.price)}</b>
          <span><button type="button" class="text-btn" data-sjedit="${j.id}">Change</button><button type="button" class="text-btn danger" data-sjdel="${j.id}">Remove</button></span></div>`).join('') || '<p class="meta">No standard jobs yet.</p>'}</div>
      <button type="button" class="btn-primary" id="sjAdd">+ Standard job</button></div>`;
  document.getElementById('sjTargetSave').onclick = async () => {
    const v = document.getElementById('sjTarget').value.trim();
    const { error } = await sb.rpc('set_margin_target', { p_pct: v === '' ? null : Number(v) });
    if(error){ relayFail(error, 'Could not save'); return; } if(typeof recordsToast === 'function') recordsToast('Saved'); sjSettingsBox();
  };
  document.getElementById('sjAdd').onclick = () => sjForm(null);
  box.querySelectorAll('[data-sjedit]').forEach(b => b.onclick = () => sjForm(SJ.jobs.find(j => j.id === Number(b.dataset.sjedit))));
  box.querySelectorAll('[data-sjdel]').forEach(b => b.onclick = async () => {
    const j = SJ.jobs.find(x => x.id === Number(b.dataset.sjdel)) || {};
    if(!(await relayConfirm({ message: relayFmt('Remove the standard job "{n}"? Estimates and invoices that used it keep their lines.', { n: j.name || '' }), confirmText: 'Remove', danger: true }))) return;
    const { error } = await sb.rpc('remove_standard_job', { p_id: j.id }); if(error){ relayFail(error, 'Could not remove it'); return; } sjSettingsBox();
  });
}
const SJ_TYPES = [['labor', 'Labor'], ['part', 'Part'], ['fee', 'Fee'], ['mileage', 'Mileage'], ['other', 'Other']];
async function sjForm(job){
  const j = job ? JSON.parse(JSON.stringify(job)) : { name: '', description: '', target_margin_pct: null, lines: [{ item_type: 'labor', description: 'Labor', quantity: 1, unit_price: 0, taxable: false }] };
  let parts = [];
  try { const { data } = await sb.from('inventory_items').select('id, name, part_number, unit_price, cost').eq('org_id', session.orgId).eq('active', true).order('name').limit(500); parts = data || []; } catch(_){}
  const wrap = document.createElement('div'); wrap.className = 'fin-form sk-form';
  const draw = () => {
    wrap.innerHTML = `<div class="rec-grid"><div class="field"><label for="sjName">Name</label><input id="sjName" maxlength="80" value="${esc(j.name)}" placeholder="e.g. Brake job, one axle"></div>
      <div class="field"><label for="sjTgt">Margin target for this job (optional)</label><input id="sjTgt" type="number" min="0" max="95" value="${j.target_margin_pct == null ? '' : Number(j.target_margin_pct)}" placeholder="the shop's"></div>
      <div class="field rec-span"><label for="sjDesc">Note (optional)</label><input id="sjDesc" maxlength="500" value="${esc(j.description || '')}"></div></div>
      <div class="sk-lines">${j.lines.map((l, i) => `<div class="sk-line" data-i="${i}">
        <select class="sjl-type" aria-label="Type">${SJ_TYPES.map(([v, t]) => `<option value="${v}"${l.item_type === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input class="sjl-desc" maxlength="500" value="${esc(l.description)}" aria-label="Description">
        <input class="sjl-qty" type="number" min="0.01" step="0.25" value="${Number(l.quantity)}" aria-label="Quantity or hours">
        <input class="sjl-price" type="number" min="0" step="0.01" value="${Number(l.unit_price)}" aria-label="Price">
        <label class="sjl-tax"><input type="checkbox" class="sjl-taxable"${l.taxable ? ' checked' : ''}> Tax</label>
        <button type="button" class="text-btn danger sjl-del" aria-label="Remove line">✕</button></div>`).join('')}</div>
      <div class="est-add"><button type="button" class="ghost-btn" id="sjLine">+ Line</button>
        ${parts.length ? `<select id="sjPart" aria-label="Add a part from inventory"><option value="">+ Part from inventory…</option>${parts.map(p => `<option value="${p.id}">${esc(p.name)}${p.part_number ? ' (' + esc(p.part_number) + ')' : ''} · ${skMoney(p.unit_price)}</option>`).join('')}</select>` : ''}</div>
      <p class="meta" id="sjTotal"></p><p class="form-error" id="sjErr" role="alert"></p><button type="button" class="btn-primary" id="sjSave">Save</button>`;
    const collect = () => { j.name = wrap.querySelector('#sjName').value; j.description = wrap.querySelector('#sjDesc').value; const t = wrap.querySelector('#sjTgt').value.trim(); j.target_margin_pct = t === '' ? null : Number(t);
      wrap.querySelectorAll('.sk-line').forEach(r => { const l = j.lines[Number(r.dataset.i)]; l.item_type = r.querySelector('.sjl-type').value; l.description = r.querySelector('.sjl-desc').value;
        l.quantity = Number(r.querySelector('.sjl-qty').value); l.unit_price = Number(r.querySelector('.sjl-price').value); l.taxable = r.querySelector('.sjl-taxable').checked; }); };
    const total = () => { collect(); wrap.querySelector('#sjTotal').textContent = relayFmt('Price: {p}', { p: skMoney(j.lines.reduce((a, l) => a + (Number(l.quantity) || 0) * (Number(l.unit_price) || 0), 0)) }); };
    wrap.oninput = total; total();
    wrap.querySelector('#sjLine').onclick = () => { collect(); j.lines.push({ item_type: 'labor', description: '', quantity: 1, unit_price: 0, taxable: false }); draw(); };
    wrap.querySelectorAll('.sjl-del').forEach(b => b.onclick = () => { collect(); j.lines.splice(Number(b.closest('.sk-line').dataset.i), 1); draw(); });
    const ps = wrap.querySelector('#sjPart');
    if(ps) ps.onchange = () => { const p = parts.find(x => String(x.id) === ps.value); if(!p) return; collect();
      j.lines.push({ item_type: 'part', description: p.name + (p.part_number ? ' (' + p.part_number + ')' : ''), quantity: 1, unit_price: Number(p.unit_price || 0), taxable: true, item_id: p.id }); draw(); };
    wrap.querySelector('#sjSave').onclick = async () => {
      collect();
      const { error } = await sb.rpc('save_standard_job', { p_id: job ? job.id : null, p: { name: j.name, description: j.description, target_margin_pct: j.target_margin_pct, lines: j.lines } });
      if(error){ wrap.querySelector('#sjErr').textContent = friendlyError(error).message; return; }
      if(typeof closeFormSheet === 'function') closeFormSheet(); if(typeof recordsToast === 'function') recordsToast('Saved'); sjSettingsBox();
    };
  };
  draw();
  if(typeof openFormSheet === 'function') openFormSheet(job ? 'Standard job' : 'New standard job', [wrap]);
}
// the standard jobs whose words match the work order's complaint come first ("Suggested")
function sjScore(job, text){
  const words = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
  if(!words.length) return 0;
  const hay = (job.name + ' ' + (job.description || '') + ' ' + (job.lines || []).map(l => l.description).join(' ')).toLowerCase();
  return words.filter(w => hay.includes(w) || hay.includes(w.replace(/s$/, ''))).length;
}
function sjAddButtonHtml(){ return session && session.role === 'shop' && (typeof can !== 'function' || can('billing')) ? '<button type="button" class="ghost-btn" id="estAddStd">+ Standard job</button>' : ''; }
function sjWireAdd(){ const b = document.getElementById('estAddStd'); if(b) b.onclick = sjPicker; }
async function sjPicker(){
  try { await sjLoad(); } catch(e){ relayFail(e, 'Could not load standard jobs'); return; }
  const complaint = estCurrent && estCurrent.job ? [estCurrent.job.complaint, estCurrent.job.vehicle].filter(Boolean).join(' ') : '';
  const jobs = (SJ.jobs || []).map(j => Object.assign({}, j, { score: sjScore(j, complaint) })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const wrap = document.createElement('div'); wrap.className = 'fin-form sk-pick';
  const draw = (q) => {
    const list = jobs.filter(j => !q || (j.name + ' ' + (j.description || '')).toLowerCase().includes(q.toLowerCase()));
    wrap.querySelector('#sjList').innerHTML = list.map(j => `<button type="button" class="sk-pick-row" data-sjpick="${j.id}"><span><b>${esc(j.name)}</b>${j.score > 0 ? ' <span class="sk-sugg">Suggested</span>' : ''}<br>
        <span class="meta">${esc((j.lines || []).map(l => l.description).join(', ').slice(0, 120))}</span><br>${sjMargin(j.numbers)}</span><b>${skMoney(j.numbers && j.numbers.price)}</b></button>`).join('')
      || `<p class="meta">${(SJ.jobs || []).length ? 'Nothing matches.' : 'No standard jobs yet. Add them in Settings → Standard jobs.'}</p>`;
    wrap.querySelectorAll('[data-sjpick]').forEach(b => b.onclick = () => sjApply(jobs.find(j => j.id === Number(b.dataset.sjpick))));
  };
  wrap.innerHTML = `<input type="search" id="sjSearch" placeholder="Search standard jobs" aria-label="Search standard jobs"><div id="sjList" class="sk-pick-list"></div>`;
  if(typeof openFormSheet === 'function') openFormSheet('Add a standard job', [wrap]);
  wrap.querySelector('#sjSearch').oninput = (e) => draw(e.target.value.trim());
  draw('');
}
function sjApply(job){
  if(!job || !estCurrent) return;
  if(typeof collectEditor === 'function') collectEditor();
  const from = estCurrent.lines.length;
  (job.lines || []).forEach(l => estCurrent.lines.push({ item_type: l.item_type, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price), taxable: !!l.taxable }));
  if(typeof closeFormSheet === 'function') closeFormSheet();
  if(typeof estRedrawLines === 'function') estRedrawLines(from); else if(typeof renderEstimateEditor === 'function') renderEstimateEditor();
  if(job.numbers && job.numbers.below_target) relayNotice(relayFmt('"{n}" has a {m}% margin, under your {t}% target. Check the price before sending.', { n: job.name, m: job.numbers.margin_pct, t: job.numbers.target_pct }), { kind: 'info' });
  else if(typeof recordsToast === 'function') recordsToast(relayFmt('Added: {n}', { n: job.name }));
}

// ---------------- Settings → Shop bays: the private TV link ----------------
async function tvBox(){
  const box = document.getElementById('tvLinkBox'); if(!box || !skCanSettings()) return;
  const { data } = await sb.rpc('tv_links_list');
  const links = data || [], url = (t) => location.origin + '/tv.html?t=' + t;
  box.innerHTML = `<div class="section-head" style="margin-top:22px;"><h2>Bay TV</h2></div><div class="card new-job-form sk-card">
    <p class="meta">A private link for a TV in the shop: it shows the bays, unit numbers, work order numbers, the stage and the technician's first name, and refreshes itself. It never shows customer names or prices, and needs no sign-in. Anyone with the link can see the board, so turn a link off if it leaves the shop.</p>
    ${links.map(l => `<div class="ro-inv sk-tv"><span><b>${esc(l.name || 'Bay TV')}</b><span class="meta"> · ${l.last_seen_at ? esc(relayFmt('last shown {d}', { d: skDate(l.last_seen_at) })) : 'not opened yet'}</span></span>
        <input type="text" readonly value="${esc(url(l.token))}" aria-label="TV link" class="acc-link-input"><span><button type="button" class="ghost-btn" data-tvcopy="${esc(url(l.token))}">Copy</button><button type="button" class="text-btn danger" data-tvoff="${l.id}">Turn off</button></span></div>`).join('')}
    <div class="sk-row"><input id="tvName" maxlength="60" placeholder="Name (e.g. Bay TV)" aria-label="TV link name"><button type="button" class="btn-primary" id="tvMake">Make a TV link</button></div></div>`;
  document.getElementById('tvMake').onclick = async () => {
    const { error } = await sb.rpc('create_tv_link', { p_name: document.getElementById('tvName').value.trim() || null, p_location: (typeof currentLocationId === 'function' && currentLocationId()) || null });
    if(error){ relayFail(error, 'Could not make the link'); return; } tvBox();
  };
  box.querySelectorAll('[data-tvcopy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.tvcopy); if(typeof recordsToast === 'function') recordsToast('Link copied'); } catch(_){} });
  box.querySelectorAll('[data-tvoff]').forEach(b => b.onclick = async () => {
    if(!(await relayConfirm({ message: 'Turn this TV link off? A screen showing it goes blank at once.', confirmText: 'Turn off', danger: true }))) return;
    const { error } = await sb.rpc('revoke_tv_link', { p_id: Number(b.dataset.tvoff) }); if(error){ relayFail(error, 'Could not turn it off'); return; } tvBox();
  });
}

// ---------------- the repeat-repair warning on a work order ----------------
async function rrWarn(job){
  const old = document.getElementById('woRepeat'); if(old) old.remove();
  if(!job || !job.unit_id || !session || session.role !== 'shop') return;
  const { data, error } = await sb.rpc('unit_repeat_repairs', { p_job: job.id });
  if(error || !data || !data.length || (typeof roLastJobId !== 'undefined' && roLastJobId !== job.id)) return;
  const sum = document.getElementById('woSummary'); if(!sum) return;
  const same = data.filter(r => r.same_kind), warr = data.filter(r => r.under_warranty);
  const el = document.createElement('div'); el.id = 'woRepeat'; el.className = 'auth-banner wait sk-repeat'; el.setAttribute('role', 'note');
  el.innerHTML = `<b>${same.length ? 'This unit was here for a similar repair' : 'This unit was here recently'}${warr.length ? ' · a repair is still under warranty' : ''}</b>
    ${data.map(r => `<div class="sk-repeat-row"><button type="button" class="link" data-rrjob="${r.id}">${esc(r.ro_number || 'Work order')}</button> · ${esc(relayFmt(r.days_ago === 1 ? '{n} day ago' : '{n} days ago', { n: r.days_ago }))}${r.same_kind ? ' · <b>similar</b>' : ''}
      ${r.under_warranty ? ' · ' + esc(relayFmt('under warranty until {d}', { d: skDate(r.warranty_until) })) : ''}<div class="meta">${esc(r.complaint || '')}${r.correction ? ' → ' + esc(r.correction) : ''}</div></div>`).join('')}`;
  sum.parentNode.insertBefore(el, sum);
  el.querySelectorAll('[data-rrjob]').forEach(b => b.onclick = () => { if(typeof openRepairOrder === 'function') openRepairOrder(Number(b.dataset.rrjob)); });
}

// open each Settings box when its section is shown
function skSettings(){ remSettingsBox(); summaryBox(); sjSettingsBox(); tvBox(); }
document.addEventListener('click', (e) => {
  if(!e.target.closest) return;
  if(e.target.closest('.dash-tab[data-target="shop-billing"], [data-settab="updates"], [data-settab="jobs"], [data-settab="bays"], [data-navfly^="set:"]')) setTimeout(skSettings, 40);
});
