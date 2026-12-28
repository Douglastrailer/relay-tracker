// ============================================================
// RelayFleet — the public page (#homeView.rp, site.css), v2.72.
//  - the film of real truck repair work in the first screen (relay-shop.webm/.mp4). It starts where the still photo was
//    taken, rests while it is out of view, and stays the sharp photo on phones, for data saver and for reduced motion
//  - the header is clear over the first photo and becomes white paper after it
//  - the demo request form books a call through request_demo (migration 0052)
// ============================================================
(function(){
  const home = document.getElementById('homeView'); if(!home || !home.classList.contains('rp')) return;
  const W = window, is = q => !!(W.matchMedia && W.matchMedia(q).matches), hero = home.querySelector('.rp-hero'), box = home.querySelector('.rp-film');
  let inView = true, film = null;
  const rest = () => { if(!film) return; if(inView && !document.hidden && !home.classList.contains('hidden')){ const p = film.play(); if(p && p.catch) p.catch(() => {}); } else film.pause(); };
  const start = () => {
    if(film || home.classList.contains('hidden') || /jsdom/i.test(navigator.userAgent || '') || is('(prefers-reduced-motion: reduce)') || is('(max-width: 720px)') || (navigator.connection && navigator.connection.saveData)) return;
    film = document.createElement('video'); film.muted = true; film.defaultMuted = true; film.loop = true; film.playsInline = true;
    film.setAttribute('muted', ''); film.setAttribute('playsinline', ''); film.preload = 'auto';
    const add = (src, type) => { const so = document.createElement('source'); so.src = src; so.type = type; film.appendChild(so); };
    add(box.dataset.webm, 'video/webm'); add(box.dataset.video, 'video/mp4');
    film.addEventListener('loadedmetadata', () => { try { film.currentTime = Number(box.dataset.start) || 0; } catch(e){} }, { once: true });
    film.addEventListener('playing', () => box.classList.add('on'));
    box.appendChild(film); rest();
  };
  const bar = () => document.body.classList.toggle('rp-over', !home.classList.contains('hidden') && inView);
  if(typeof W.IntersectionObserver === 'function') new IntersectionObserver(es => { inView = es[es.length - 1].isIntersecting; bar(); rest(); }, { rootMargin: '-72px 0px 0px 0px' }).observe(hero);
  new MutationObserver(() => { bar(); start(); rest(); }).observe(home, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', rest);
  bar(); start();
})();

// ---- the demo form ----
(function(){
  const form = document.getElementById('rfDemoForm'); if(!form) return;
  const msg = document.getElementById('rfDemoMsg'), btn = document.getElementById('rfDemoBtn');
  const nameEl = document.getElementById('rfName'), contactEl = document.getElementById('rfContact');
  const say = (t, ok) => { msg.textContent = t; msg.classList.toggle('is-ok', !!ok); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    [nameEl, contactEl].forEach(el => el.removeAttribute('aria-invalid'));
    const name = nameEl.value.trim(), contact = contactEl.value.trim();
    if(!name){ nameEl.setAttribute('aria-invalid', 'true'); nameEl.focus(); say('Please add your name.'); return; }
    if(!contact){ contactEl.setAttribute('aria-invalid', 'true'); contactEl.focus(); say('Please add a phone number or an email so we can reach you.'); return; }
    const isEmail = contact.includes('@');
    if(isEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact)){ contactEl.setAttribute('aria-invalid', 'true'); contactEl.focus(); say('That email address does not look right.'); return; }
    if(!isEmail && contact.replace(/\D/g, '').length < 7){ contactEl.setAttribute('aria-invalid', 'true'); contactEl.focus(); say('That phone number looks too short.'); return; }
    if(typeof sb === 'undefined' || !sb){ say('We could not reach Relay just now. Please email douglas@relayfleet.us.'); return; }
    btn.disabled = true; btn.textContent = 'Sending…'; say('');
    const { error } = await sb.rpc('request_demo', { p_name: name, p_business: null, p_kind: 'repair_shop', p_email: isEmail ? contact : null, p_phone: isEmail ? null : contact, p_best_time: null, p_note: null });
    btn.disabled = false; btn.textContent = 'Book a demo';
    if(error){ say(typeof friendlyError === 'function' ? friendlyError(error, 'Could not send your request').message : (error.message || 'Could not send your request.')); return; }
    const thanks = document.createElement('div'); thanks.className = 'nx-thanks'; thanks.id = 'nxThanks';
    const b = document.createElement('b'); b.textContent = 'Thanks, ' + name.split(/\s+/)[0] + '.';
    thanks.append(b, document.createTextNode('We will ' + (isEmail ? 'email' : 'call') + ' you to set a time for your demo.'));
    form.replaceWith(thanks); say('', true);
  });
  document.querySelectorAll('[data-nx-demo]').forEach(b => b.addEventListener('click', () => {
    const target = document.getElementById('rfDemoForm') || document.getElementById('nxThanks'); if(!target) return;
    if(target.scrollIntoView) target.scrollIntoView({ behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => { const n = document.getElementById('rfName'); if(n) n.focus({ preventScroll: true }); }, 450);
  }));
})();
