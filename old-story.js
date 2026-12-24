// ============================================================
// RelayFleet — v2 feature 12 (migration 0074): the repair story, Complaint / Cause / Correction.
// The mechanic presses the microphone (or types) and says what they found and did, in any of Relay's languages.
// Natasha writes it up in clear English; the person reads it, changes anything, and only "Save" stores it (with the
// original words). With no signal, the words wait on the phone and are written up when it is back online.
// Shown on the mechanic's job screen and in the work order (Diagnosis). The invoice PDF prints it unless the shop
// turned that off (Settings → Billing).
// ============================================================
const STORY_SR_LANG = { en: 'en-US', ru: 'ru-RU', es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR' };
const STORY_QUEUE_KEY = 'relay.storyQueue';
function storyLang(){ return (typeof relayLang !== 'undefined' && STORY_SR_LANG[relayLang]) ? relayLang : 'en'; }
function storyQueue(){ try { return JSON.parse(localStorage.getItem(STORY_QUEUE_KEY) || '[]') || []; } catch(_){ return []; } }
function storyQueueSave(q){ try { localStorage.setItem(STORY_QUEUE_KEY, JSON.stringify(q.slice(-20))); } catch(_){} }
function storyQueued(jobId){ return storyQueue().find(x => x.job_id === jobId) || null; }
function storyUnqueue(jobId){ storyQueueSave(storyQueue().filter(x => x.job_id !== jobId)); }
function storyOnline(){ return typeof navigator === 'undefined' || navigator.onLine !== false; }

async function storyAsk(jobId, text, lang){
  const { data, error } = await sb.functions.invoke('assistant', { body: { mode: 'repair_story', job_id: jobId, text, lang } });
  if(error || !data || data.error || !data.story) return { error: (data && data.error) || (error && error.message) || 'Natasha could not write it up. Try again.' };
  return { story: data.story };
}

// The card. opts.mechanic: the mechanic's phone (bigger buttons, same rules).
async function renderStoryCard(box, job, opts){
  if(!box || !job || !session) return;
  opts = opts || {};
  if(!['shop', 'mechanic'].includes(session.role)) { box.innerHTML = ''; return; }
  const { data } = await sb.from('jobs').select('id, complaint, cause, correction, story_original, story_at').eq('id', job.id).maybeSingle();
  const j = Object.assign({}, job, data || {});
  const st = { j, mode: 'view', text: '', lang: storyLang(), draft: null, listening: null };
  const q = storyQueued(job.id);
  if(q){ st.text = q.text; st.lang = q.lang || st.lang; if(q.draft){ st.draft = q.draft; st.mode = 'review'; } else st.mode = 'waiting'; }
  const has = !!(j.cause || j.correction);
  const draw = () => {
    const head = `<h4>Repair story</h4>`;
    if(st.mode === 'view') box.innerHTML = `${head}
      ${has ? `<dl class="story-3c"><dt>Complaint</dt><dd>${esc(j.complaint || '—')}</dd><dt>Cause</dt><dd>${esc(j.cause || '—')}</dd><dt>Correction</dt><dd>${esc(j.correction || '—')}</dd></dl>
        ${j.story_original ? `<details class="story-orig"><summary>The original words</summary><p data-no-i18n>${esc(j.story_original)}</p></details>` : ''}`
        : '<p class="meta">Say what you found and what you did. Natasha writes it up as Complaint / Cause / Correction for the customer and warranty.</p>'}
      <button type="button" class="${has ? 'ghost-btn' : 'btn-primary'} story-start" id="storyStart">${has ? 'Tell it again' : 'Tell the story'}</button>`;
    else if(st.mode === 'tell') box.innerHTML = `${head}
      <div class="story-tell">${typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition) ? `<button type="button" class="story-mic${st.listening ? ' rec' : ''}" id="storyMic" aria-label="Speak">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
          <span>${st.listening ? 'Listening… tap to stop' : 'Tap and speak'}</span></button>` : ''}
        <label class="meta" for="storyText">What you found and what you did (any language)</label>
        <textarea id="storyText" rows="5" maxlength="4000" placeholder="e.g. Brakes grinding. Front shoes worn to the rivets, drums scored. Replaced shoes and drums, adjusted slacks, road tested.">${esc(st.text)}</textarea>
        <p class="form-error" id="storyErr" role="alert"></p>
        <div class="story-acts"><button type="button" class="btn-primary" id="storyWrite">Write it up</button><button type="button" class="ghost-btn" id="storyCancel">Cancel</button></div></div>`;
    else if(st.mode === 'waiting') box.innerHTML = `${head}
      <p class="auth-banner wait"><b>Saved on this phone.</b> It is written up as soon as you have signal again.</p>
      <div class="story-acts"><button type="button" class="btn-primary" id="storyRetry">Write it up now</button><button type="button" class="ghost-btn" id="storyDrop">Discard</button></div><p class="form-error" id="storyErr" role="alert"></p>`;
    else if(st.mode === 'busy') box.innerHTML = `${head}<p class="meta">Natasha is writing it up…</p>`;
    else if(st.mode === 'review') box.innerHTML = `${head}
      <p class="meta">Check it, change anything, then Save. Nothing is saved until you do.</p>
      <div class="field"><label for="storyComplaint">Complaint</label><textarea id="storyComplaint" rows="2" maxlength="4000">${esc(st.draft.complaint || j.complaint || '')}</textarea></div>
      <div class="field"><label for="storyCause">Cause</label><textarea id="storyCause" rows="3" maxlength="4000">${esc(st.draft.cause || '')}</textarea></div>
      <div class="field"><label for="storyCorrection">Correction</label><textarea id="storyCorrection" rows="3" maxlength="4000">${esc(st.draft.correction || '')}</textarea></div>
      ${(st.draft.parts || []).length ? `<p class="meta story-parts"><b>Parts mentioned:</b> ${st.draft.parts.map(p => esc((p.qty ? p.qty + ' × ' : '') + p.name)).join(', ')}. Add them under Parts if they are not there yet.</p>` : ''}
      <p class="form-error" id="storyErr" role="alert"></p>
      <div class="story-acts"><button type="button" class="btn-primary" id="storySave">Save</button><button type="button" class="ghost-btn" id="storyAgain">Tell it again</button><button type="button" class="ghost-btn" id="storyCancel">Cancel</button></div>`;
    wire();
  };
  const err = (m) => { const e = document.getElementById('storyErr'); if(e) e.textContent = m; };
  const write = async () => {
    const t = document.getElementById('storyText'); if(t) st.text = t.value.trim();
    if(st.text.length < 8){ err('Say (or type) what you found and what you did first.'); return; }
    if(!storyQueued(j.id)) st.lang = storyLang();   // the language the person uses now (words waiting on the phone keep theirs)
    if(!storyOnline()){
      storyQueueSave(storyQueue().filter(x => x.job_id !== j.id).concat([{ job_id: j.id, text: st.text, lang: st.lang, at: Date.now() }]));
      st.mode = 'waiting'; draw(); return;
    }
    st.mode = 'busy'; draw();
    const r = await storyAsk(j.id, st.text, st.lang);
    if(r.error){ st.mode = storyQueued(j.id) ? 'waiting' : 'tell'; draw(); err(r.error); return; }
    storyUnqueue(j.id);
    st.draft = r.story; st.mode = 'review'; draw();
  };
  const wire = () => {
    const on = (id, fn) => { const el = document.getElementById(id); if(el) el.onclick = fn; };
    on('storyStart', () => { st.mode = 'tell'; draw(); const t = document.getElementById('storyText'); if(t && !opts.mechanic) t.focus(); });
    on('storyCancel', () => { if(st.listening) try { st.listening.stop(); } catch(_){} st.mode = 'view'; st.draft = null; draw(); });
    on('storyAgain', () => { st.mode = 'tell'; draw(); });
    on('storyWrite', write);
    on('storyRetry', write);
    on('storyDrop', () => { storyUnqueue(j.id); st.text = ''; st.mode = 'view'; draw(); });
    on('storyMic', () => {
      if(st.listening){ try { st.listening.stop(); } catch(_){} return; }
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if(!SR) return;
      const t = document.getElementById('storyText'); st.text = t ? t.value : st.text;
      const before = st.text ? st.text.trim() + ' ' : '';
      const rec = new SR(); rec.lang = STORY_SR_LANG[st.lang] || 'en-US'; rec.interimResults = true; rec.continuous = true;
      rec.onresult = (e) => { const said = [...e.results].map(r => r[0].transcript).join(' '); const box2 = document.getElementById('storyText'); if(box2) box2.value = before + said; st.text = before + said; };
      rec.onerror = (e) => { if(e && e.error === 'not-allowed') err('Relay is not allowed to use the microphone. Allow it in your phone settings, or type instead.'); };
      rec.onend = () => { st.listening = null; const m = document.getElementById('storyMic'); if(m){ m.classList.remove('rec'); m.querySelector('span').textContent = 'Tap and speak'; } };
      st.listening = rec;
      try { rec.start(); const m = document.getElementById('storyMic'); if(m){ m.classList.add('rec'); m.querySelector('span').textContent = 'Listening… tap to stop'; } }
      catch(_){ st.listening = null; err('The microphone could not start. Type instead, or try again.'); }
    });
    on('storySave', async () => {
      const v = id => (document.getElementById(id) || {}).value || '';
      const complaint = v('storyComplaint').trim(), cause = v('storyCause').trim(), correction = v('storyCorrection').trim();
      if(!cause && !correction){ err('Write at least the cause or the correction.'); return; }
      const btn = document.getElementById('storySave'); btn.disabled = true;
      const { error } = await sb.rpc('save_repair_story', { p_job: j.id, p_complaint: complaint && complaint !== (j.complaint || '') ? complaint : null,
        p_cause: cause, p_correction: correction, p_original: st.text || null, p_lang: st.lang });
      btn.disabled = false;
      if(error){ err(friendlyError(error).message); return; }
      storyUnqueue(j.id);
      Object.assign(j, { complaint: complaint || j.complaint, cause, correction, story_original: st.text || j.story_original });
      st.mode = 'view'; st.draft = null; st.text = '';
      recordsToast('Repair story saved');
      renderStoryCard(box, job, opts);
    });
  };
  draw();
}

// Back online: write up the stories that waited on this phone (they are reviewed when the job is opened)
async function storyFlushQueue(){
  if(!storyOnline() || !session || !['shop', 'mechanic'].includes(session.role)) return;
  const q = storyQueue(); let changed = false;
  for(const item of q){
    if(item.draft) continue;
    const r = await storyAsk(item.job_id, item.text, item.lang);
    if(r.story){ item.draft = r.story; changed = true; }
  }
  if(changed){ storyQueueSave(q); if(typeof recordsToast === 'function') recordsToast('Your repair story is written up: open the job to review it'); }
}
if(typeof window !== 'undefined') window.addEventListener('online', () => { storyFlushQueue(); });
