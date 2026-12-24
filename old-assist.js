// ============================================================
// RelayFleet — Redesign R4b: the assistant panel ("Natasha", formerly "Ask Relay").
// Questions go to the assistant Edge Function, which looks things up
// through the person's own login. Proposed changes come back here and
// only happen after the person confirms, through the app's normal paths.
// ============================================================

let assistMsgs = [];          // conversation sent to the assistant (text only)
let assistBusy = false;
const ASSIST_SUGGEST = { shop:['Jobs waiting for parts', 'Unpaid invoices', 'Open road calls', 'Who is available?', 'Low stock items', 'What should we order?', 'Parts used this month'],
  mechanic:['My open jobs', 'Jobs waiting for parts', 'Open road calls'], fleet:['Which of my trucks are in the shop?', 'What do I owe?', 'Recent repairs'] };
// v2.10: for the shop, the first suggestions fit the page that is open (ideas from Douglas's BigShop review)
const ASSIST_PAGE_SUGGEST = {
  'shop-overview': ['What needs my attention today?', 'How much did we invoice this week?', 'Work orders with no activity for 7+ days'],
  'shop-jobs': ['Work orders with no activity for 7+ days', 'Jobs waiting for parts', 'Finished work orders not invoiced yet'],
  'shop-invoices': ['Unpaid invoices', 'Invoices more than 30 days late', 'How much did we invoice this week?'],
  'shop-pastdue': ['Invoices more than 30 days late', 'Which customer owes the most?', 'Unpaid invoices'],
  'shop-inventory': ['Low stock items', 'What should we order?', 'Parts used this month'],
  'shop-customers': ['Which customer owes the most?', 'Our best customers this month', 'Customers with open work orders'],
  'shop-units': ['Units in the shop right now', 'Last repair on a unit', 'Units with open work orders'],
  'shop-dispatch': ['Open road calls', 'Who is available?', 'Road calls waiting for a mechanic'],
  'shop-team': ['Who is available?', 'Hours worked this week', 'Open work orders per mechanic'],
  'shop-schedule': ['What is scheduled today?', 'Who is available?', 'Open road calls']
};
function assistPage(){ const p = document.querySelector('#shopView > .dash-panel:not(.hidden)'); return p ? p.id : ''; }
const assistSuggest = () => {
  const role = session && ['mechanic','fleet'].includes(session.role) ? session.role : 'shop';
  const page = role === 'shop' && session && session.role === 'shop' ? ASSIST_PAGE_SUGGEST[assistPage()] : null;
  return page ? page.concat(ASSIST_SUGGEST.shop.filter(s => !page.includes(s))).slice(0, 7) : ASSIST_SUGGEST[role];
};
// after an answer: up to three next questions on the same subject (never one already asked)
const ASSIST_FOLLOW = [
  [/invoice|unpaid|owe|paid|payment|overdue|late|revenue|money|\$/i, ['Invoices more than 30 days late', 'Which customer owes the most?', 'How much did we invoice this week?']],
  [/estimate|approv/i, ['Estimates waiting for approval', 'Finished work orders not invoiced yet', 'Unpaid invoices']],
  [/part|stock|order|inventory/i, ['What should we order?', 'Low stock items', 'Jobs waiting for parts']],
  [/road|dispatch|mechanic|available|call/i, ['Who is available?', 'Open road calls', 'Open work orders per mechanic']],
  [/work order|job|wo-|unit|truck|trailer/i, ['Work orders with no activity for 7+ days', 'Jobs waiting for parts', 'Finished work orders not invoiced yet']]
];
function assistFollowUps(){
  const asked = new Set(assistMsgs.filter(m => m.role === 'user').map(m => m.content.toLowerCase()));
  const lastQ = [...assistMsgs].reverse().find(m => m.role === 'user'), lastA = assistMsgs[assistMsgs.length - 1];
  const text = ((lastQ && lastQ.content) || '') + ' ' + ((lastA && lastA.content) || '');
  const hit = ASSIST_FOLLOW.find(([re]) => re.test(text));
  const pool = (hit ? hit[1] : []).concat(assistSuggest());
  return [...new Set(pool)].filter(s => !asked.has(s.toLowerCase())).slice(0, 3);
}
// the input box shows a different example every few seconds while it is empty
const ASSIST_EXAMPLES = { shop: ['e.g. Find the last brake repair on trailer 7790', 'e.g. Which invoices are more than 30 days late?', 'e.g. Jobs waiting for parts',
    'e.g. Who is available for a road call?', 'e.g. What should we order this week?', 'e.g. How much did we invoice this month?'],
  mechanic: ['e.g. My open jobs', 'e.g. Jobs waiting for parts'], fleet: ['e.g. Which of my trucks are in the shop?', 'e.g. What do I owe?'] };
let assistExTimer = null, assistExN = 0;
function assistRotateExamples(on){
  clearInterval(assistExTimer); assistExTimer = null;
  const inp = document.getElementById('assistInput'); if(!inp || !on || !session) return;
  const list = ASSIST_EXAMPLES[['mechanic','fleet'].includes(session.role) ? session.role : 'shop'];
  assistExTimer = setInterval(() => {
    const p = document.getElementById('assistPanel');
    if(!p || p.classList.contains('hidden')){ assistRotateExamples(false); return; }
    if(inp.value || document.hidden) return;
    assistExN = (assistExN + 1) % list.length;
    inp.placeholder = typeof relayFmt === 'function' ? relayFmt(list[assistExN]) : list[assistExN];
  }, 4000);
}

function assistTextHtml(t){
  // Escape, then: **bold**, line breaks, and WO numbers become links.
  return esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\b((?:WO|RO)-\d{6})\b/g, '<button type="button" class="assist-wo" data-wo="$1">$1</button>')
    .replace(/\n/g, '<br>');
}
function assistRender(){
  const log = document.getElementById('assistLog');
  if(!log) return;
  log.innerHTML = (assistMsgs.length ? '' : `<div class="assist-hello">${!session ? '<b>Hi, I’m Natasha.</b><span>Ask me what Relay does, how it works, or how to get started. I can’t see any shop’s data from here.</span>' : '<b>Ask about your shop.</b><span>' + (['mechanic','fleet'].includes(session.role) ? 'I look things up in Relay for you.' : 'I look things up in Relay and can prepare work orders, estimates and technician changes for you to confirm.') + '</span>'}
      <div class="assist-sugg">${assistSuggest().map(s => `<button type="button" class="assist-chip" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`)
    + assistMsgs.map((m, i) => `<div class="assist-msg ${m.role}">${m.role === 'user' ? esc(m.content) : assistTextHtml(m.content || '')}
        ${m.action ? assistActionHtml(m.action, i) : ''}${m.error ? `<div class="assist-err">${esc(m.error)}</div>` : ''}</div>`).join('')
    + (session && !assistBusy && assistMsgs.length && assistMsgs[assistMsgs.length - 1].role === 'assistant' && !assistMsgs[assistMsgs.length - 1].error && !assistMsgs[assistMsgs.length - 1].action
        ? (f => f.length ? `<div class="assist-sugg assist-follow" aria-label="Ask next">${f.map(s => `<button type="button" class="assist-chip" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '')(assistFollowUps()) : '')
    + (assistBusy ? '<div class="assist-msg assistant assist-typing"><span></span><span></span><span></span></div>' : '');
  log.scrollTop = log.scrollHeight;
  log.querySelectorAll('[data-q]').forEach(b => b.onclick = () => assistAsk(b.dataset.q));
  log.querySelectorAll('.assist-wo').forEach(b => b.onclick = () => assistOpenWo(b.dataset.wo));
  log.querySelectorAll('[data-confirm]').forEach(b => b.onclick = () => assistConfirm(Number(b.dataset.confirm)));
  log.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { const m = assistMsgs[Number(b.dataset.cancel)]; m.action.done = 'cancelled'; assistRender(); });
}
function assistActionHtml(a, i){
  const x = a.input || {};
  const what = a.tool === 'propose_new_work_order' ? `New ${x.roadside ? 'roadside' : 'in-shop'} work order: <b>${esc(x.customer || '')}</b> · ${esc(x.unit || '')} — ${esc(x.complaint || '')}`
    : a.tool === 'propose_add_technician' ? `Add <b>${esc(x.technician || '')}</b> to ${esc(x.work_order || '')}`
    : a.tool === 'propose_estimate' ? `Start an estimate on <b>${esc(x.work_order || '')}</b>` : esc(a.tool);
  return `<div class="assist-action"><div>${what}</div>${a.done ? `<em>${a.done === 'cancelled' ? 'Cancelled' : esc(a.done)}</em>`
    : `<div class="assist-action-btns"><button type="button" data-confirm="${i}">${a.tool === 'propose_new_work_order' ? 'Open the form' : 'Confirm'}</button><button type="button" class="ghost-btn" data-cancel="${i}">Cancel</button></div>`}</div>`;
}
async function assistFindJob(wo){
  const m = String(wo || '').match(/(?:wo|ro)?[-#\s]*0*(\d{1,9})/i);
  if(!m) return null;
  const n = m[1].padStart(6, '0');
  const { data } = await sb.from('jobs').select(JOB_COLUMNS).eq('org_id', session.orgId).in('ro_number', ['WO-' + n, 'RO-' + n]).limit(1);
  return (data || [])[0] || null;
}
async function assistOpenWo(wo){ const j = await assistFindJob(wo); if(j) openRepairOrder(j.id); }
async function assistConfirm(i){
  const m = assistMsgs[i], a = m.action, x = a.input || {};
  const done = (t) => { a.done = t; assistRender(); };
  try {
    if(a.tool === 'propose_reorder'){
      // Opens Inventory on the Low stock tab; the person creates the purchase orders there.
      const t = document.querySelector('.dash-tab[data-target="shop-inventory"]'); if(t) t.click();
      if(typeof invState !== 'undefined'){ invState.tab = 'reorder'; if(typeof refreshInventoryV2 === 'function') refreshInventoryV2(); }
      done('Opened Low stock');
      return;
    }
    if(a.tool === 'propose_new_work_order'){
      // Opens the normal form, filled in; the person checks it and clicks Create.
      const t = document.querySelector('.dash-tab[data-target="shop-jobs"]'); if(t) t.click();
      const box = document.getElementById('woCreateBox'), nb = document.getElementById('woNewBtn');
      if(box){ box.classList.remove('hidden'); if(nb) nb.textContent = 'Close'; }
      // Same bridge the "accept a request" flow uses to set the job type on this form.
      if(typeof window.__setJobTypeUI === 'function') window.__setJobTypeUI(x.roadside ? 'mobile' : 'inshop');
      const set = (id, v) => { const el = document.getElementById(id); if(el && v){ el.value = v; el.dispatchEvent(new Event('input')); } };
      set('njCustomer', x.customer); set('njVehicle', x.unit); set('njIssue', x.complaint);
      closeAssist();
      return done('Form opened — check it and click Create');
    }
    const job = await assistFindJob(x.work_order);
    if(!job) return done('No work order with that number');
    if(a.tool === 'propose_add_technician'){
      const mechs = (await fetchOrgMechanics()).filter(p => p.active);
      const q = String(x.technician || '').toLowerCase();
      const hit = mechs.filter(p => p.name.toLowerCase().includes(q));
      if(hit.length !== 1) return done(hit.length ? 'More than one technician matches — add them from the work order' : 'No technician by that name');
      if(hit[0].id === job.mechanic_id) return done(hit[0].name + ' is already the lead');
      const { error } = await sb.from('job_technicians').insert([{ job_id: job.id, profile_id: hit[0].id }]);
      if(error) return done(error.code === '23505' ? hit[0].name + ' is already on it' : error.message);
      if(typeof refreshCurrentView === 'function') refreshCurrentView();
      return done(`Added ${hit[0].name} to ${job.ro_number}`);
    }
    if(a.tool === 'propose_estimate'){
      if(typeof can === 'function' && !can('billing')) return done('Your role does not include estimates');
      closeAssist(); newEstimateForJob(job);
      return done('Estimate opened');
    }
  } catch(e){ done('Could not do that: ' + (e.message || e)); }
}
async function assistAsk(q){
  q = String(q || '').trim();
  if(!q || assistBusy) return;
  assistMsgs.push({ role:'user', content:q });
  assistBusy = true; assistRender();
  const history = assistMsgs.filter(m => m.content).slice(-12).map(m => ({ role: m.role, content: m.content }));
  try {
    // the language the person chose in the app, so Natasha answers in it
    const lang = (typeof relayLang !== 'undefined' && relayLang) || 'en';
    const { data, error } = await sb.functions.invoke('assistant', { body: { messages: history, lang } });
    // On an error status, Supabase only says "non-2xx"; the real reason is in the response body.
    let msg = data && data.error;
    if(error){
      msg = error.message;
      try { const body = error.context && typeof error.context.json === 'function' ? await error.context.clone().json() : null; if(body && body.error) msg = body.error; } catch(_){}
      if(error.context && error.context.status === 404) msg = 'The assistant function is not deployed yet (no Edge Function named "assistant").';
    }
    if(msg) assistMsgs.push({ role:'assistant', content:'', error: msg });
    else assistMsgs.push({ role:'assistant', content: data.reply || (data.action ? '' : 'No answer.'), action: data.action || null });
  } catch(e){ assistMsgs.push({ role:'assistant', content:'', error:'Could not reach the assistant. Check your connection.' }); }
  assistBusy = false; assistRender();
}
// Voice: the browser's own speech recognition (Chrome, Edge, Safari).
let assistRec = null;
function assistVoice(){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = document.getElementById('assistMic');
  if(!SR){ relayNotice('Voice input isn\'t available in this browser. Try Chrome or Safari.', { kind: 'info' }); return; }
  if(assistRec){ assistRec.stop(); return; }
  assistRec = new SR(); assistRec.lang = 'en-US'; assistRec.interimResults = true;
  const input = document.getElementById('assistInput');
  assistRec.onresult = (e) => { input.value = [...e.results].map(r => r[0].transcript).join(' '); };
  assistRec.onend = () => { btn.classList.remove('rec'); const v = input.value.trim(); assistRec = null; if(v){ input.value = ''; assistAsk(v); } };
  assistRec.onerror = () => { btn.classList.remove('rec'); assistRec = null; };
  btn.classList.add('rec'); assistRec.start();
}
function openAssist(){ document.getElementById('assistPanel').classList.remove('hidden'); assistRender(); document.getElementById('assistInput').focus(); assistRotateExamples(true); }
function closeAssist(){ const p = document.getElementById('assistPanel'); if(p) p.classList.add('hidden'); }
function initAssist(){
  const fab = document.getElementById('assistFab');
  if(!fab) return;
  // Everyone signed in: what each person can see is decided by their own login.
  // Visitors (no one signed in) get Natasha too: general questions about Relay only, no shop data.
  const allowed = !session || ['shop','admin','mechanic','fleet'].includes(session.role);
  fab.classList.toggle('hidden', !allowed);
  if(!allowed) return;
  fab.onclick = () => (document.getElementById('assistPanel').classList.contains('hidden') ? openAssist() : closeAssist());
  document.getElementById('assistClose').onclick = closeAssist;
  document.getElementById('assistNew').onclick = () => { assistMsgs = []; assistRender(); };
  document.getElementById('assistMic').onclick = assistVoice;
  document.getElementById('assistForm').onsubmit = (e) => { e.preventDefault(); const i = document.getElementById('assistInput'); const v = i.value; i.value = ''; assistAsk(v); };
}

// Visitors on the public pages get Natasha as soon as the page loads (signed-in users get it when the app starts).
document.addEventListener('DOMContentLoaded', () => { if(typeof session !== 'undefined' && !session && typeof initAssist === 'function') initAssist(); });
