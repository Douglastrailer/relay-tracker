// ============================================================
// Relay Design 2.0: the switch and the liquid pieces that need a little script (v2 feature 16).
// Loads in <head> right after look.js, so the new look is there from the first paint.
//
// The switch: since 28 Nov 2026 (Douglas: "make it default") the new design is ON for everyone.
//   relayfleet.us/?design=1   turns the old look back on for this one device (remembered), a way out if a screen misbehaves,
//   relayfleet.us/?design=2   turns the new look back on for this device.
// Everything in design.css / glass2.css is scoped to <html data-design="2">, so the old look is untouched when it is off.
//
// Pieces: relayCodeBoxes(input, opts) draws the liquid code boxes over a code input;
//         relayDone(container, text) shows the teal drop with a check (the one "done" moment).
// ============================================================
(function(){
  var KEY = 'relay_design';
  var root = document.documentElement;
  function readSwitch(){
    var v = null;
    try {
      var q = new URLSearchParams(location.search).get('design');
      if(q === '2') { localStorage.setItem(KEY, '2'); v = '2'; }
      else if(q === '1' || q === 'off') { localStorage.setItem(KEY, '1'); v = '1'; }
      else v = localStorage.getItem(KEY);
    } catch(e){}
    return v !== '1';   // on unless this device chose the old look
  }
  var on = readSwitch();
  if(on) root.setAttribute('data-design', '2'); else root.removeAttribute('data-design');

  function motionOn(){
    if(root.getAttribute('data-motion') === 'off') return false;
    try { if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch(e){}
    return true;
  }
  // Waves and bubbles pause while the tab is hidden (saves battery on phones).
  document.addEventListener('visibilitychange', function(){
    if(document.hidden) root.setAttribute('data-d2-paused', ''); else root.removeAttribute('data-d2-paused');
  });

  window.relayDesign = {
    on: on,
    set: function(v){
      try { localStorage.setItem(KEY, v ? '2' : '1'); } catch(e){}
      window.relayDesign.on = !!v;
      if(v) root.setAttribute('data-design', '2'); else root.removeAttribute('data-design');
    },
    motionOn: motionOn
  };

  var CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"></path></svg>';

  // ---- Liquid code boxes ----
  // Keeps the page's own <input> (its id, label, autocomplete="one-time-code", maxlength) and lays it,
  // invisible, over 6 drawn boxes. So iPhone code autofill, pasting a whole code, Backspace and screen
  // readers all work exactly as before; the boxes only show what is in the input.
  // opts.onComplete() runs once when all digits are in. Returns { bad(), reset(), joining() } or null when off.
  window.relayCodeBoxes = function(input, opts){
    if(!window.relayDesign.on || !input || input.getAttribute('data-d2-code')) return null;
    opts = opts || {};
    var len = Number(input.getAttribute('maxlength')) || 6;
    input.setAttribute('data-d2-code', '1');
    var wrap = document.createElement('div'); wrap.className = 'd2-code';
    var line = document.createElement('div'); line.className = 'd2-code-line'; line.appendChild(document.createElement('i'));
    wrap.appendChild(line);
    var boxes = [];
    for(var i = 0; i < len; i++){
      var b = document.createElement('div'); b.className = 'd2-code-box'; b.setAttribute('aria-hidden', 'true');
      var f = document.createElement('div'); f.className = 'd2-level-fill';
      f.innerHTML = '<span class="d2-bub"></span><span class="d2-bub"></span><span class="d2-bub"></span>';
      var d = document.createElement('b');
      b.appendChild(f); b.appendChild(d); wrap.appendChild(b); boxes.push(b);
    }
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.classList.add('d2-code-input');
    var completed = false, focused = false;
    function draw(){
      var v = String(input.value || '');
      for(var i = 0; i < len; i++){
        boxes[i].classList.toggle('filled', i < v.length);
        boxes[i].lastChild.textContent = v.charAt(i) || '';
        boxes[i].classList.toggle('active', focused && i === Math.min(v.length, len - 1) && v.length < len);
      }
      line.style.setProperty('--level', Math.round(Math.max(0, v.length - 1) / (len - 1) * 100) + '%');
    }
    input.addEventListener('input', function(){
      var clean = String(input.value || '').replace(/\D/g, '').slice(0, len);
      if(clean !== input.value) input.value = clean;
      wrap.classList.remove('bad');
      draw();
      if(clean.length === len && !completed){ completed = true; if(typeof opts.onComplete === 'function') opts.onComplete(clean); }
      if(clean.length < len) completed = false;
    });
    input.addEventListener('focus', function(){ focused = true; draw(); });
    input.addEventListener('blur', function(){ focused = false; draw(); });
    draw();
    return {
      bad: function(){
        wrap.classList.remove('bad'); void wrap.offsetWidth; wrap.classList.add('bad');
        setTimeout(function(){ input.value = ''; completed = false; draw(); try { input.focus(); } catch(e){} }, motionOn() ? 380 : 0);
      },
      reset: function(){ wrap.classList.remove('bad', 'joining'); input.value = ''; completed = false; draw(); },
      joining: function(){ wrap.classList.add('joining'); }
    };
  };

  // ---- The "done" moment ----
  // Shows the teal drop with a check and a short line of text inside container, then resolves.
  // About 0.65 s with motion on; at once when motion is off or the new design is off (then nothing is drawn).
  window.relayDone = function(container, text){
    return new Promise(function(resolve){
      if(!window.relayDesign.on || !container) { resolve(); return; }
      var el = document.createElement('div'); el.className = 'd2-done'; el.setAttribute('role', 'status');
      el.innerHTML = '<div class="d2-drop">' + CHECK + '</div><div class="d2-done-text"></div>';
      el.lastChild.textContent = text || 'Done';
      container.appendChild(el);
      setTimeout(resolve, motionOn() ? 650 : 0);
    });
  };
})();
