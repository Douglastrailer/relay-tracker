// ============================================================
// RelayFleet — Appearance. Each person picks their own look on this device:
// light or dark, how frosted the glass is, the accent colour, and whether the
// water background moves. Loads first in <head> so the chosen look is there from
// the very first paint. Stored only on this device (localStorage).
// ============================================================
(function(){
  var KEY = 'relay_look';
  // Relay's own colour (the logo's teal) is the default; people can pick another for themselves.
  var ACCENTS = {
    relay:    { a:'#0D5C6E', b:'#137A91', label:'Relay' },
    blue:     { a:'#0A6CD6', b:'#0A84FF', label:'Blue' },
    teal:     { a:'#0D7A86', b:'#14A3B3', label:'Teal' },
    violet:   { a:'#6A4BD8', b:'#8A6BF0', label:'Violet' },
    graphite: { a:'#3A4656', b:'#5B6B80', label:'Graphite' }
  };
  var DEFAULTS = { mode:'light', glass:55, accent:'relay', motion:'on' };
  var BRAND_VERSION = 2;   // v2: Relay teal became the default; an untouched old default (blue) moves to it once

  function hexToRgb(h){
    var n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
  }
  function read(){
    var v = {};
    try { v = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch(e){}
    try {
      // people who chose dark mode before this panel existed keep dark mode
      if(!localStorage.getItem(KEY) && localStorage.getItem('relay_theme') === 'dark') v.mode = 'dark';
    } catch(e){}
    var stored = null; try { stored = localStorage.getItem(KEY); } catch(e){}
    if(stored && v && v.v !== BRAND_VERSION){ if(!v.accent || v.accent === 'blue') v.accent = 'relay'; v.v = BRAND_VERSION; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch(e){} }
    var out = {};
    for(var k in DEFAULTS) out[k] = (v[k] !== undefined && v[k] !== null) ? v[k] : DEFAULTS[k];
    if(!ACCENTS[out.accent]) out.accent = DEFAULTS.accent;
    if(out.mode !== 'dark') out.mode = 'light';
    out.glass = Math.min(100, Math.max(0, Number(out.glass) || 0));
    return out;
  }
  function apply(s){
    var root = document.documentElement;
    if(s.mode === 'dark') root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    root.setAttribute('data-accent', s.accent);
    root.setAttribute('data-motion', s.motion === 'off' ? 'off' : 'on');
    var acc = ACCENTS[s.accent];
    root.style.setProperty('--g-alpha', (0.22 + s.glass / 100 * 0.7).toFixed(2));
    root.style.setProperty('--accent', acc.a);
    root.style.setProperty('--accent-2', acc.b);
    root.style.setProperty('--accent-soft', 'rgba(' + hexToRgb(acc.a) + ',' + (s.mode === 'dark' ? '.22' : '.13') + ')');
  }
  function save(s){
    s.v = BRAND_VERSION;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch(e){}
    apply(s);
    if(typeof window.relayLookChanged === 'function') window.relayLookChanged(s);
  }

  window.relayLook = {
    get: read,
    set: function(patch){ save(Object.assign(read(), patch)); },
    setMode: function(mode){ save(Object.assign(read(), { mode: mode === 'dark' ? 'dark' : 'light' })); },
    accents: ACCENTS
  };

  apply(read());

  // ----- where the panel opens from -----
  // Signed in: "Appearance" is an item in the avatar menu (top right).
  // Public pages (home, sign-in): a small Aa button next to the moon/sun toggle.
  function build(){
    if(document.getElementById('lookPanel')) return;
    var panel = document.createElement('div');
    panel.id = 'lookPanel'; panel.className = 'look-panel hidden'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Appearance');
    panel.innerHTML =
      '<div class="look-head"><b>Appearance</b><button type="button" class="look-close" aria-label="Close">&times;</button></div>' +
      '<div class="look-row"><span class="look-label">Mode</span>' +
        '<div class="look-seg" role="group" aria-label="Mode">' +
          '<button type="button" data-mode="light">Light</button><button type="button" data-mode="dark">Dark</button>' +
        '</div></div>' +
      '<div class="look-row"><label class="look-label" for="lookGlass">Glass</label>' +
        '<input type="range" id="lookGlass" min="0" max="100" step="5" aria-describedby="lookGlassVal"><span id="lookGlassVal" class="look-val"></span></div>' +
      '<div class="look-row"><span class="look-label">Colour</span><div class="look-swatches" role="group" aria-label="Colour">' +
        Object.keys(ACCENTS).map(function(k){ return '<button type="button" data-accent="' + k + '" title="' + ACCENTS[k].label + '" aria-label="' + ACCENTS[k].label + '" style="background:' + ACCENTS[k].a + '"></button>'; }).join('') +
      '</div></div>' +
      '<div class="look-row"><label class="look-label" for="lookMotion">Moving water</label><input type="checkbox" id="lookMotion"></div>' +
      '<p class="look-note">Saved on this device. Turning on "Reduce motion" in your system settings also stops the water.</p>';
    document.body.appendChild(panel);

    // entry 1: the avatar menu (signed in)
    var menu = document.getElementById('moreMenu');
    var item = document.createElement('button');
    item.type = 'button'; item.id = 'lookMenuItem'; item.className = 'look-menu-item'; item.textContent = 'Appearance';
    if(menu) menu.appendChild(item);

    // entry 2: a small button in the top bar (public pages)
    var btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'lookBtn'; btn.className = 'look-top';
    btn.setAttribute('aria-label', 'Appearance'); btn.setAttribute('aria-expanded', 'false'); btn.title = 'Appearance';
    btn.textContent = 'Aa';
    var group = document.querySelector('.topbar-right-group');
    var toggle = document.getElementById('themeToggle');
    if(group) group.insertBefore(btn, toggle ? toggle.nextSibling : group.firstChild);

    function sync(){
      var s = read();
      panel.querySelectorAll('[data-mode]').forEach(function(b){ b.classList.toggle('on', b.dataset.mode === s.mode); b.setAttribute('aria-pressed', String(b.dataset.mode === s.mode)); });
      panel.querySelectorAll('[data-accent]').forEach(function(b){ b.classList.toggle('on', b.dataset.accent === s.accent); });
      var g = document.getElementById('lookGlass'); g.value = s.glass;
      document.getElementById('lookGlassVal').textContent = s.glass < 30 ? 'Clear' : s.glass < 70 ? 'Frosted' : 'Solid';
      document.getElementById('lookMotion').checked = s.motion !== 'off';
    }
    function open(on){
      panel.classList.toggle('hidden', !on);
      btn.setAttribute('aria-expanded', String(on));
      if(on) sync();
    }
    function isOpen(){ return !panel.classList.contains('hidden'); }

    item.addEventListener('click', function(e){ e.stopPropagation(); if(menu) menu.classList.add('hidden'); open(!isOpen()); });
    btn.addEventListener('click', function(e){ e.stopPropagation(); open(!isOpen()); });
    panel.querySelector('.look-close').addEventListener('click', function(){ open(false); });
    panel.querySelectorAll('[data-mode]').forEach(function(b){ b.addEventListener('click', function(){ window.relayLook.set({ mode: b.dataset.mode }); sync(); }); });
    panel.querySelectorAll('[data-accent]').forEach(function(b){ b.addEventListener('click', function(){ window.relayLook.set({ accent: b.dataset.accent }); sync(); }); });
    document.getElementById('lookGlass').addEventListener('input', function(e){ window.relayLook.set({ glass: Number(e.target.value) }); sync(); });
    document.getElementById('lookMotion').addEventListener('change', function(e){ window.relayLook.set({ motion: e.target.checked ? 'on' : 'off' }); });
    document.addEventListener('click', function(e){ if(isOpen() && !panel.contains(e.target) && e.target !== btn && e.target !== item) open(false); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && isOpen()){ open(false); btn.focus(); } });

    // the top-bar button only shows when nobody is signed in (the avatar is hidden then)
    var who = document.getElementById('whoBox');
    function syncEntry(){ btn.classList.toggle('hidden', !!who && !who.classList.contains('hidden')); }
    syncEntry();
    if(who) new MutationObserver(syncEntry).observe(who, { attributes:true, attributeFilter:['class'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();

// v2.69: these shops sign in like everybody and then see the old version (/old.html, v2.47, tools/build-old-version.py).
// Way back: take the shop out of the list. Not a security wall: the database decides who may see what.
window.RELAY_OLD_SHOPS = ['4aa169d3-a8b1-4172-b98f-bb55cdc5c603',   // GK Truck Trailer Repair
  '59b5cf4b-99b3-4cf8-9071-b64fe257ad0a'];   // Dustin LLC, Douglas's test shop
window.relayGoOld = function(s){   // true = this person is on the way to the old version
  var yes = !!(s && RELAY_OLD_SHOPS.indexOf(s.orgId) >= 0 && (s.role === 'shop' || s.role === 'mechanic'));
  try { if(yes) localStorage.setItem('relay.old', '1'); else localStorage.removeItem('relay.old'); } catch(e){}
  if(yes) location.replace('/old.html' + location.search + location.hash);
  return yes;
};
// next visits, still signed in: straight there. Never for links from an email (password, invitation, request).
(function(){
  try {
    if(!/^\/(index\.html)?$/.test(location.pathname) || localStorage.getItem('relay.old') !== '1') return;
    if(/[?&](request|accountant|code|token_hash|error)=/.test(location.search) || /access_token|type=|error/.test(location.hash)) return;
    if(!Object.keys(localStorage).some(function(k){ return /^sb-.*-auth-token$/.test(k); })) return;
    location.replace('/old.html' + location.search + location.hash);
  } catch(e){}
})();
