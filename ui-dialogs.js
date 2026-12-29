// ============================================================
// RelayFleet — in-app messages and confirmations.
// Replaces the browser's alert() and confirm() boxes, which block the screen,
// cannot be styled and do not match Relay. Every message is written to say what
// happened and what to do next. Technical detail is kept in small print for support.
// ============================================================

// The database and the network report errors in technical words. Turn the common ones
// into plain language. Anything not recognised keeps its original text as the detail.
function friendlyError(err, action){
  const raw = String((err && (err.message || err.details || err)) || '').trim();
  const code = err && err.code ? String(err.code) : '';
  const lower = raw.toLowerCase();
  let say;
  if(code === '42501' || /row-level security|permission denied|not allowed|only the shop owner|only relay|only the owner/.test(lower)){
    say = "You don't have permission to do this. Ask the shop owner if you need it.";
  } else if(code === '23505' || /duplicate key|already exists|unique/.test(lower)){
    say = 'That already exists. Check the name or number and try again.';
  } else if(code === '23503' || /foreign key/.test(lower)){
    say = 'This is linked to other records, so it cannot be changed or removed right now.';
  } else if(code === '23514' || /check constraint|violates check|must be|is not valid/.test(lower)){
    say = 'Something in the form is not valid. Check the highlighted fields and try again.';
  } else if(/failed to fetch|networkerror|network request failed|load failed|timed out|timeout|offline|connection (lost|reset|refused|closed|error)/.test(lower) || (typeof navigator !== 'undefined' && navigator.onLine === false)){
    say = "There's no connection right now. Check your signal and try again.";
  } else if(/jwt|session|not authenticated|sign in|expired/.test(lower)){
    say = 'Your sign-in has ended. Sign in again to continue.';
  } else if(code === 'P0001' || code === 'P0120' || (!code && /^[A-Z][^_\n]{2,160}$/.test(raw) && !/violates|relation|column|syntax|constraint|duplicate key|null value|permission denied|function .* does not exist/i.test(raw))){
    // a sentence the app itself wrote for this case, such as "This inspection is finished." — shown exactly
    say = raw;
  } else {
    say = 'Something went wrong on our side.';
  }
  const tr = t => typeof relayFmt === 'function' ? relayFmt(t) : t;   // each half in the chosen language
  const lead = action ? tr(action.replace(/[.\s]+$/, '')) + '. ' : '';
  return { message: lead + tr(say), detail: raw && raw.length < 300 ? raw : '' };
}

let relayDialogSeq = 0;
// A message with one button. Resolves when it is closed.
function relayNotice(text, opts){
  opts = opts || {};
  const kind = opts.kind || 'info';        // 'info' | 'error' | 'success'
  const title = opts.title || (kind === 'error' ? "Couldn't complete that" : kind === 'success' ? 'Done' : 'Relay');
  const detail = opts.detail ? String(opts.detail) : '';
  if(typeof window !== 'undefined' && window.__relayTestHooks && window.__relayTestHooks.notice){ window.__relayTestHooks.notice(text); return Promise.resolve(); }
  return new Promise((resolve) => {
    const id = 'relayDlg' + (++relayDialogSeq);
    const wrap = document.createElement('div');
    wrap.className = 'relay-dlg-backdrop';
    wrap.innerHTML = `<div class="relay-dlg relay-dlg-${kind}" role="${kind === 'error' ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${id}t" aria-describedby="${id}m">
      <h2 id="${id}t">${relayEsc(title)}</h2>
      <p id="${id}m">${relayEsc(text)}</p>
      ${detail ? `<details class="relay-dlg-detail"><summary>Technical detail (for support)</summary><code>${relayEsc(detail)}</code></details>` : ''}
      <div class="relay-dlg-actions"><button type="button" class="relay-dlg-ok">OK</button></div></div>`;
    document.body.appendChild(wrap);
    const ok = wrap.querySelector('.relay-dlg-ok');
    const close = () => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(); };
    const onKey = (e) => { if(e.key === 'Escape' || e.key === 'Enter') close(); };
    ok.onclick = close; document.addEventListener('keydown', onKey); ok.focus();
    if(typeof wpDialog === 'function') wpDialog(wrap, opts);   // v2.64: next to the button (wopage.js)
  });
}

// A question with two buttons. Resolves true for the confirm button, false otherwise.
function relayConfirm(opts){
  opts = opts || {};
  const text = opts.message || 'Are you sure?';
  if(typeof window !== 'undefined' && window.__relayTestHooks && window.__relayTestHooks.confirm){ return Promise.resolve(window.__relayTestHooks.confirm(text)); }
  const yes = opts.confirmText || 'Yes';
  const no = opts.cancelText || 'Cancel';
  return new Promise((resolve) => {
    const id = 'relayDlg' + (++relayDialogSeq);
    const wrap = document.createElement('div');
    wrap.className = 'relay-dlg-backdrop';
    wrap.innerHTML = `<div class="relay-dlg relay-dlg-confirm" role="alertdialog" aria-modal="true" aria-labelledby="${id}t" aria-describedby="${id}m">
      <h2 id="${id}t">${relayEsc(opts.title || 'Please confirm')}</h2>
      <p id="${id}m">${relayEsc(text)}</p>
      <div class="relay-dlg-actions"><button type="button" class="relay-dlg-no">${relayEsc(no)}</button><button type="button" class="relay-dlg-yes${opts.danger ? ' is-danger' : ''}">${relayEsc(yes)}</button></div></div>`;
    document.body.appendChild(wrap);
    const done = (v) => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(v); };
    const onKey = (e) => { if(e.key === 'Escape') done(false); };
    wrap.querySelector('.relay-dlg-no').onclick = () => done(false);
    wrap.querySelector('.relay-dlg-yes').onclick = () => done(true);
    document.addEventListener('keydown', onKey);
    if(typeof wpDialog === 'function') wpDialog(wrap, opts);   // v2.64
    wrap.querySelector('.relay-dlg-no').focus();   // the safe choice is focused, so Enter does not delete anything
  });
}

// A question that needs a short typed answer (e.g. the reason for voiding). Resolves the trimmed text, or null on Cancel.
// opts: { title, message, label, placeholder, confirmText, danger, minLength, minText, value, type } (type: 'text' | 'password' | 'number' | 'email' = one line; nothing = a small text box)
function relayAsk(opts){
  opts = opts || {};
  const text = opts.message || '';
  if(typeof window !== 'undefined' && window.__relayTestHooks && window.__relayTestHooks.ask){ return Promise.resolve(window.__relayTestHooks.ask(text, opts)); }
  const min = opts.minLength || 0;
  return new Promise((resolve) => {
    const id = 'relayDlg' + (++relayDialogSeq);
    const wrap = document.createElement('div');
    wrap.className = 'relay-dlg-backdrop';
    wrap.innerHTML = `<div class="relay-dlg relay-dlg-confirm" role="dialog" aria-modal="true" aria-labelledby="${id}t">
      <h2 id="${id}t">${relayEsc(opts.title || 'Please confirm')}</h2>
      ${text ? `<p>${relayEsc(text)}</p>` : ''}
      <div class="field"><label for="${id}i">${relayEsc(opts.label || 'Reason')}</label>${opts.type ? `<input id="${id}i" type="${opts.type}"${opts.type === 'number' ? ' step="any" min="0"' : ''}${opts.type === 'password' ? ' autocomplete="new-password"' : ''} maxlength="500" value="${relayEsc(opts.value == null ? '' : opts.value)}" placeholder="${relayEsc(opts.placeholder || '')}">` : `<textarea id="${id}i" rows="2" maxlength="500" placeholder="${relayEsc(opts.placeholder || '')}"></textarea>`}</div>
      <p class="form-error" id="${id}e" role="alert"></p>
      <div class="relay-dlg-actions"><button type="button" class="relay-dlg-no">Cancel</button><button type="button" class="relay-dlg-yes${opts.danger ? ' is-danger' : ''}">${relayEsc(opts.confirmText || 'OK')}</button></div></div>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector('#' + id + 'i');
    const done = (v) => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(v); };
    const onKey = (e) => { if(e.key === 'Escape') done(null); };
    wrap.querySelector('.relay-dlg-no').onclick = () => done(null);
    wrap.querySelector('.relay-dlg-yes').onclick = () => {
      const v = opts.type === 'password' ? input.value : input.value.trim();
      if(v.length < min){ wrap.querySelector('#' + id + 'e').textContent = opts.minText || (min > 1 ? `Please write at least ${min} characters.` : 'Please fill this in.'); input.focus(); return; }
      done(v);
    };
    document.addEventListener('keydown', onKey);
    if(typeof wpDialog === 'function') wpDialog(wrap, opts);   // v2.64
    if(opts.type === 'password'){ const eye = document.createElement('button'); eye.type = 'button'; eye.className = 'text-btn relay-dlg-eye'; eye.textContent = 'Show password'; eye.onclick = () => { const hid = input.type === 'password'; input.type = hid ? 'text' : 'password'; eye.textContent = hid ? 'Hide password' : 'Show password'; input.focus(); }; input.after(eye); }
    if(opts.type) input.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); wrap.querySelector('.relay-dlg-yes').click(); } };
    input.focus(); if(opts.value && input.select) input.select();
  });
}

function relayEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }

// Shows a failure in plain words, with the original detail kept for support.
function relayFail(err, action){
  const f = friendlyError(err, action);
  return relayNotice(f.message, { kind: 'error', detail: f.detail });
}
