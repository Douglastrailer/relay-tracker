// ============================================================
// RelayFleet v2.29 — the incoming call screen for Douglas (migration 0098, Edge Functions sales-webhook and sales-call).
// Douglas: "if customer wants to talk to a human being it should show me on my screen like a calling screen as iphones using my
// admin account, and i should be able to take over the conversation myself". His answers: his cell rings; a phone alert as well.
// When the AI agent asks for Douglas (tool ask_for_human), on every admin page: a full-screen call screen with a ringtone, the
// shop, its number, what they want; Listen (hear the call first), Not now (the agent says he is busy) and Take the call (Vapi
// moves the call to his cell). No answer in time: the server tells the agent he is busy. Take over on any live call (Sales page)
// does the same. Phone alerts for this device are turned on from the Sales page.
// ============================================================
const HUMAN = { row: null, shown: null, ring: null, busy: false, started: false, timer: null };

async function humanCallRefresh(){
  if(typeof session === 'undefined' || !session || session.role !== 'admin' || typeof sb === 'undefined') return;
  const since = new Date(Date.now() - 120000).toISOString();
  const { data, error } = await sb.from('sales_calls').select('id, lead_id, phone, status, listen_url, human_state, human_asked_at, human_note')
    .eq('human_state', 'ringing').gte('human_asked_at', since).order('human_asked_at', { ascending: false }).limit(1);
  if(error) return;   // before migration 0098: nothing to show
  const c = (data || [])[0] || null;
  if(c && ['ended', 'failed'].includes(c.status)){ humanCallHide(); return; }
  if(!c){ if(!HUMAN.busy) humanCallHide(); return; }
  if(HUMAN.shown === c.id) return;
  let business = '';
  if(c.lead_id){ const l = await sb.from('sales_leads').select('business, city, state').eq('id', c.lead_id).maybeSingle(); business = (l.data && l.data.business) || ''; c.place = l.data ? [l.data.city, l.data.state].filter(Boolean).join(', ') : ''; }
  c.business = business;
  humanCallShow(c);
}

function humanCallShow(c){
  HUMAN.row = c; HUMAN.shown = c.id; window.__humanCallRow = c;
  let box = document.getElementById('humanCall');
  if(!box){ box = document.createElement('div'); box.id = 'humanCall'; box.className = 'human-call'; box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'humanCallWho'); document.body.appendChild(box); }
  const who = c.business || salesPhoneFmt(c.phone) || 'A shop';
  const initials = who.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const settings = (typeof salesState !== 'undefined' && salesState.data && salesState.data.settings) || {};
  const ring = Number(settings.human_ring_seconds) || 25;
  box.innerHTML = `<div class="hc-top">
      <p class="hc-kicker">Sales call · wants to talk to you</p>
      <div class="hc-avatar" aria-hidden="true">${esc(initials)}</div>
      <h2 class="hc-who" id="humanCallWho">${esc(who)}</h2>
      <p class="hc-sub">${esc([c.business ? salesPhoneFmt(c.phone) : '', c.place].filter(Boolean).join(' · '))}</p>
      ${c.human_note ? `<p class="hc-note">“${esc(c.human_note)}”</p>` : ''}
      <p class="hc-timer" id="humanCallTimer" aria-live="polite"></p>
    </div>
    <div class="hc-actions">
      <div class="hc-act"><button type="button" class="hc-btn hc-decline" id="humanDecline" aria-label="Not now"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15.5c5-4.6 13-4.6 18 0l-2.4 2.3a1 1 0 0 1-1.3.1l-2.3-1.6a1 1 0 0 1-.4-.8v-2a12 12 0 0 0-5.2 0v2a1 1 0 0 1-.4.8l-2.3 1.6a1 1 0 0 1-1.3-.1z" fill="currentColor"/></svg></button><span>Not now</span></div>
      <div class="hc-act"><button type="button" class="hc-btn hc-listen" id="humanListen" aria-label="Listen" ${c.listen_url ? '' : 'disabled'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/></svg></button><span id="humanListenLbl">Listen</span></div>
      <div class="hc-act"><button type="button" class="hc-btn hc-accept" id="humanTake" aria-label="Take the call"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.6 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.6 3.6a1 1 0 0 1-.25 1z" fill="currentColor"/></svg></button><span>Take the call</span></div>
    </div>
    <p class="hc-foot">Take the call: your cell, ${esc(salesPhoneFmt(settings.human_phone || '+14172030461'))}, rings and the agent leaves the call.</p>`;
  box.classList.remove('hidden', 'hc-connecting');
  document.body.classList.add('hc-open');
  const t0 = Date.parse(c.human_asked_at) || Date.now();
  clearInterval(HUMAN.timer);
  const tick = () => { const left = Math.max(0, Math.round(ring - (Date.now() - t0) / 1000)); const el = document.getElementById('humanCallTimer');
    if(el && !HUMAN.busy) el.textContent = left > 0 ? `The agent tells them you're busy in ${left} s` : 'Telling them you are busy…';
    if(left <= 0 && Date.now() - t0 > (ring + 8) * 1000 && !HUMAN.busy) humanCallHide(); };
  tick(); HUMAN.timer = setInterval(tick, 1000);
  humanRingStart();
  document.getElementById('humanTake').onclick = () => humanTake(c.id, true);
  document.getElementById('humanDecline').onclick = () => humanDecline(c.id);
  document.getElementById('humanListen').onclick = () => {
    humanRingStop();
    if(typeof salesListen === 'function') salesListen(c.id);
    const lbl = document.getElementById('humanListenLbl'); if(lbl) lbl.textContent = (typeof SALES_LIVE !== 'undefined' && SALES_LIVE.id === c.id) ? 'Listening…' : 'Listen';
  };
  setTimeout(() => { const b = document.getElementById('humanTake'); if(b) b.focus(); }, 30);
}

function humanCallHide(){
  HUMAN.row = null; HUMAN.shown = null; HUMAN.busy = false; window.__humanCallRow = null;
  clearInterval(HUMAN.timer); humanRingStop();
  const box = document.getElementById('humanCall'); if(box) box.classList.add('hidden');
  document.body.classList.remove('hc-open');
}

async function humanInvoke(action, callId){
  const { data, error } = await sb.functions.invoke('sales-call', { body: { action, call_id: callId } });
  if(error || !data || data.ok === false) return { error: error || { message: (data && data.error) || 'No answer from the server' } };
  return { data };
}

async function humanTake(callId, fromScreen){
  if(HUMAN.busy) return;
  HUMAN.busy = true; humanRingStop();
  if(typeof SALES_LIVE !== 'undefined' && SALES_LIVE.id === callId && typeof salesStopListening === 'function') salesStopListening();
  const box = document.getElementById('humanCall');
  if(fromScreen && box){ box.classList.add('hc-connecting'); const t = document.getElementById('humanCallTimer'); if(t) t.textContent = 'Moving the call to your phone…'; }
  const r = await humanInvoke('take', callId);
  if(r.error){ HUMAN.busy = false; humanCallHide(); relayFail(r.error, 'Could not move the call to you'); return false; }
  if(fromScreen && box){ const t = document.getElementById('humanCallTimer'); if(t) t.textContent = 'Your phone is ringing. Answer it to talk to them.'; }
  recordsToast('Your phone is ringing. Answer it to talk to them.');
  setTimeout(() => { HUMAN.busy = false; humanCallHide(); }, fromScreen ? 4000 : 0);
  return true;
}

async function humanDecline(callId){
  if(HUMAN.busy) return;
  HUMAN.busy = true; humanRingStop();
  const r = await humanInvoke('decline', callId);
  HUMAN.busy = false; humanCallHide();
  if(r.error){ relayFail(r.error, 'Could not tell the agent'); return; }
  recordsToast('The agent will tell them you are busy and offer a demo or a call-back.');
}

// Take over on a live call (Sales page)
async function humanTakeOver(callId){
  const s = (typeof salesState !== 'undefined' && salesState.data && salesState.data.settings) || {};
  if(!(await relayConfirm({ message: `Move this call to your phone? Your cell, ${salesPhoneFmt(s.human_phone || '+14172030461')}, rings; when you answer, the agent leaves the call.`, confirmText: 'Take over' }))) return;
  if(await humanTake(callId, false) && typeof renderSalesAdmin === 'function') renderSalesAdmin();
}

// the ringtone: two short tones, twice, every 3 seconds (made in the browser: no sound file)
function humanRingStart(){
  humanRingStop();
  const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return;
  let ctx; try { ctx = new AC(); } catch(_){ return; }
  const burst = () => {
    if(ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    [0, 0.5].forEach(off => {
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + off); g.gain.linearRampToValueAtTime(0.18, t + off + 0.02); g.gain.setValueAtTime(0.18, t + off + 0.38); g.gain.linearRampToValueAtTime(0, t + off + 0.42); g.connect(ctx.destination);
      [440, 480].forEach(f => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t + off); o.stop(t + off + 0.44); });
    });
    if(navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate([400, 100, 400]); } catch(_){}
  };
  burst();
  HUMAN.ring = { ctx, iv: setInterval(burst, 3000) };
}
function humanRingStop(){
  if(!HUMAN.ring) return;
  clearInterval(HUMAN.ring.iv); try { HUMAN.ring.ctx.close(); } catch(_){}
  HUMAN.ring = null;
}

function salesPhoneFmt(p){ return typeof salesPhone === 'function' ? salesPhone(p) : String(p || ''); }

// Phone alerts for this device (on the Sales page). Uses the same alerts as the shops (dispatch.js).
async function humanPushRow(el){
  if(!el) return;
  if(typeof enablePush !== 'function' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)){
    el.innerHTML = `<p class="meta">${typeof isIOS === 'function' && isIOS() && typeof isStandalone === 'function' && !isStandalone()
      ? 'To get the call alert on this iPhone: tap Share → Add to Home Screen, open Relay from there, then turn alerts on here.' : 'This browser cannot show phone alerts.'}</p>`; return; }
  if(Notification.permission === 'denied'){ el.innerHTML = '<p class="meta">Alerts are blocked for relayfleet.us in this browser\'s settings.</p>'; return; }
  const sub = typeof currentPushSub === 'function' ? await currentPushSub() : null;
  el.innerHTML = sub ? '<p class="meta">Phone alerts are on for this device: you are alerted when a customer asks for you.</p>'
    : '<button type="button" class="ghost-btn" id="salesPushOn">Alert me on this device when a customer asks for me</button>';
  const b = el.querySelector('#salesPushOn'); if(b) b.onclick = async () => { await enablePush(); humanPushRow(el); };
}

function startHumanCallWatch(){
  if(HUMAN.started || typeof session === 'undefined' || !session || session.role !== 'admin') return;
  HUMAN.started = true;
  // opened from the phone alert
  try {
    const q = new URLSearchParams(location.search);
    if(q.get('open') === 'salescall'){ history.replaceState(null, '', location.pathname); setTimeout(() => { const t = document.querySelector('.dash-tab[data-target="admin-sales"]'); if(t) t.click(); }, 300); }
  } catch(_){}
  humanCallRefresh();
  if(typeof everyWhileVisible === 'function') everyWhileVisible(humanCallRefresh, 3000); else setInterval(humanCallRefresh, 3000);
  if(sb.channel) sb.channel('relay-human-call').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sales_calls' }, () => humanCallRefresh()).subscribe();
}
