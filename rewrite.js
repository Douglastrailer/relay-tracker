// ============================================================
// Relay v2.60 — ✦ Rewrite (work order fix plan step 5, like BigShop's AI rewrite). Next to the complaint, the technician findings,
// the repair story's complaint / cause / correction, and each service name on the work order: Natasha turns rough notes into clear
// shop language (assistant function, mode "rewrite"). You see her version first: Keep puts it in the box (it saves the way that box
// always saves), Undo leaves your text as it was.
// ============================================================
const RW_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const RW_FIELDS = [['#roComplaint', 'complaint'], ['#roDiagnosis', 'cause'], ['#storyComplaint', 'complaint'], ['#storyCause', 'cause'], ['#storyCorrection', 'correction'], ['.wo3-svc-title', 'service']];

function rwJobId(){
  if(typeof wo3W === 'object' && wo3W && wo3W.job) return wo3W.job.id;
  if(typeof roCurrentJob === 'object' && roCurrentJob) return roCurrentJob.id;
  return null;
}
function rwAllowed(){ return typeof session === 'object' && session && ['shop', 'admin', 'mechanic'].includes(session.role); }

// puts the ✦ Rewrite button next to each box (once); the work order redraws often, so this runs after each change
function rwAttach(root){
  if(!rwAllowed()) return;
  RW_FIELDS.forEach(([sel, field]) => (root || document).querySelectorAll('#roBody ' + sel).forEach(el => {
    if(el.dataset.rw || el.disabled || el.readOnly) return;
    el.dataset.rw = field;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rw-btn' + (field === 'service' ? ' is-inline' : ''); b.dataset.rwfor = '1';
    b.innerHTML = '✦ ' + esc(RW_T('Rewrite')); b.title = RW_T('Natasha rewrites it in clear shop language. You see it before it is used.');
    b.onclick = () => rwRun(el, b);
    el.insertAdjacentElement('afterend', b);
  }));
}
async function rwRun(el, btn){
  const text = (el.value || '').trim();
  const next = el.parentElement && el.parentElement.querySelector('.rw-sug'); if(next) next.remove();
  if(text.length < 3){ if(typeof relayNotice === 'function') relayNotice(RW_T('Type something first, then Rewrite.')); el.focus(); return; }
  const job = rwJobId(); if(!job) return;
  btn.disabled = true; btn.classList.add('d2-busy'); btn.textContent = '✦ ' + RW_T('Rewriting…');
  let out = null, err = null;
  try {
    const { data, error } = await sb.functions.invoke('assistant', { body: { mode: 'rewrite', field: el.dataset.rw, text, job_id: job, lang: (typeof relayLang !== 'undefined' && relayLang) || 'en' } });
    if(error){ let m = error.message; try { const b = await error.context.json(); if(b && b.error) m = b.error; } catch(_){} err = m; }
    else if(data && data.error) err = data.error; else out = data && data.text;
  } catch(e){ err = e && e.message ? e.message : String(e); }
  btn.disabled = false; btn.classList.remove('d2-busy'); btn.innerHTML = '✦ ' + esc(RW_T('Rewrite'));
  if(!el.isConnected) return;
  if(err || !out){ if(typeof relayNotice === 'function') relayNotice(RW_T('Natasha could not rewrite it.'), { kind: 'error', detail: err || '' }); return; }
  const box = document.createElement('div'); box.className = 'rw-sug'; box.setAttribute('role', 'status');
  box.innerHTML = `<div class="rw-sug-h">✦ ${esc(RW_T('Natasha suggests'))}</div><div class="rw-sug-t"></div>
    <div class="rw-sug-a"><button type="button" class="rw-keep">${esc(RW_T('Keep'))}</button><button type="button" class="rw-undo">${esc(RW_T('Undo'))}</button></div>`;
  box.querySelector('.rw-sug-t').textContent = out;
  btn.insertAdjacentElement('afterend', box);
  box.querySelector('.rw-keep').onclick = () => {
    el.value = out;
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    box.remove();
    if(typeof recordsToast === 'function') recordsToast(RW_T(el.id === 'roComplaint' || el.id === 'roDiagnosis' ? 'Used. Press Save work order to keep it.' : 'Used'));
  };
  box.querySelector('.rw-undo').onclick = () => box.remove();
}
// watch the work order window: its parts are drawn at different times (services, the repair story card …)
(function(){
  let t = null;
  const run = () => { t = null; try { rwAttach(document); } catch(_){} };
  const start = () => {
    const ro = document.getElementById('roBody'); if(!ro) return;
    new MutationObserver(() => { if(!t) t = setTimeout(run, 60); }).observe(ro, { childList: true, subtree: true });
  };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
