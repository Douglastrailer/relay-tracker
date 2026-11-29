// ============================================================
// Relay glass look (v2 redesign): puts the account card at the bottom of the left sidebar.
// Only when the new design is on (design2.js) and the signed-in screen has a sidebar. It MOVES the existing #whoBox
// (its menu, language, appearance, log out and every id stay as they are), so nothing about the account menu changes.
// No timers and no polling: it runs once, and again only when the sign-in box or a view's visibility changes.
// ============================================================
(function(){
  var home = null;   // where #whoBox lives in the top bar, so it can go back
  function visibleSidebar(){
    var views = ['shopView', 'adminView', 'fleetView'];
    for(var i = 0; i < views.length; i++){
      var v = document.getElementById(views[i]);
      if(v && !v.classList.contains('hidden')){ var t = v.querySelector('.dash-tabs'); if(t) return t; }
    }
    return null;
  }
  function labels(who, btn){
    var name = (document.getElementById('whoName') || {}).textContent || (typeof session !== 'undefined' && session && session.name) || '';
    var role = (document.getElementById('whoRole') || {}).textContent || '';
    var org = (document.getElementById('whoOrg') || {}).textContent || '';
    var p = String(name).trim().split(/\s+/).filter(Boolean);
    btn.setAttribute('data-initials', ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase());
    btn.setAttribute('data-who', [name, [role, org].filter(Boolean).join(' · ')].filter(Boolean).join('\n'));
  }
  function place(){
    tidy();
    var on = !!(window.relayDesign && window.relayDesign.on);
    var who = document.getElementById('whoBox'); if(!who) return;
    var side = on && document.body.classList.contains('has-sidebar') && !document.body.classList.contains('nav-collapsed') && !who.classList.contains('hidden') ? visibleSidebar() : null;   // a hidden (collapsed) sidebar gives the avatar back to the top bar
    if(!home) home = who.parentNode;
    var box = document.getElementById('navAccount');
    if(side){
      if(!box){ box = document.createElement('div'); box.id = 'navAccount'; box.className = 'nav-account'; }
      if(!side.querySelector('.nav-version') && typeof RELAY_VERSION !== 'undefined'){   // the fleet and admin sidebars carry the version label too (the shop one gets it from nav.js)
        var ver = document.createElement('div'); ver.className = 'nav-version'; ver.textContent = 'Relay v' + RELAY_VERSION.n;
        ver.title = 'v' + RELAY_VERSION.n + ' \u00b7 ' + RELAY_VERSION.date; ver.setAttribute('data-no-i18n', ''); side.appendChild(ver);
      }
      if(box.parentNode !== side) side.appendChild(box);
      if(who.parentNode !== box) box.appendChild(who);
      document.body.classList.add('acct-in-side');
      var btn = document.getElementById('moreMenuBtn'); if(btn) labels(who, btn);
    } else {
      if(home && who.parentNode !== home) home.appendChild(who);
      if(box && box.parentNode) box.parentNode.removeChild(box);
      document.body.classList.remove('acct-in-side');
    }
  }
  // ---- fewer buttons: secondary buttons fold into one "..." menu, and rows of pills become one menu ----
  // The buttons are MOVED, not copied, so every id and click handler they already have keeps working.
  var FOLD = [
    { panel: 'shop-inventory', re: /^(Scan part|Scan vendor invoice|Received invoices|Change prices)$/ },
    { panel: 'shop-units', re: /^(QR stickers|Import)$/ },
    { panel: 'shop-time', re: /^Download CSV$/ }
  ];
  var PICKS = ['#anRanges'];   // groups of pills that become "current choice v" menus
  function closeOnPick(det){ det.addEventListener('click', function(e){ if(e.target.closest('button') && !e.target.closest('summary')) det.open = false; }); }
  function fold(rule){
    var p = document.getElementById(rule.panel); if(!p) return;
    var btns = Array.prototype.filter.call(p.querySelectorAll('button'), function(b){ return rule.re.test((b.textContent || '').trim()) && !b.closest('.g2-more'); });
    if(!btns.length) return;
    var det = p.querySelector('.g2-more'), fresh = !det;
    var home = det ? det.parentNode : btns[0].parentNode;   // only the buttons in the same toolbar (an empty-state "Import" call to action stays where it is)
    btns = btns.filter(function(b){ return b.parentNode === home; }); if(!btns.length) return;   // buttons that appear later (a screen that draws them after loading) join the same menu
    if(fresh){
      det = document.createElement('details'); det.className = 'g2-more';
      det.innerHTML = '<summary class="ghost-btn" aria-label="More actions">\u22ef</summary><div class="g2-more-menu"></div>';
      btns[0].parentNode.insertBefore(det, btns[0]); closeOnPick(det);
    }
    var menu = det.querySelector('.g2-more-menu');
    btns.forEach(function(b){ b.classList.add('g2-item'); menu.appendChild(b); });
  }
  function pick(sel){
    var g = document.querySelector(sel); if(!g || g.closest('.g2-pick')) return;
    var det = document.createElement('details'); det.className = 'g2-pick';
    det.innerHTML = '<summary class="ghost-btn"></summary><div class="g2-more-menu"></div>';
    g.parentNode.insertBefore(det, g); det.querySelector('.g2-more-menu').appendChild(g);
    var sum = det.querySelector('summary');
    sum.innerHTML = '<span class="g2-pick-label"></span> <span aria-hidden="true">\u25be</span>';   // the words on their own, so the language files can translate them
    var lab = sum.querySelector('.g2-pick-label');
    function label(){ var on = g.querySelector('.active'); lab.textContent = on ? on.textContent.trim() : 'Choose'; }
    label(); new MutationObserver(label).observe(g, { attributes: true, attributeFilter: ['class'], subtree: true });
    closeOnPick(det);
  }
  function tidy(){ if(!(window.relayDesign && window.relayDesign.on)) return; FOLD.forEach(fold); PICKS.forEach(pick); }
  var queued = false;
  function soon(){ if(queued) return; queued = true; requestAnimationFrame(function(){ queued = false; place(); }); }
  function start(){
    place();
    var who = document.getElementById('whoBox');
    var opts = { attributes: true, attributeFilter: ['class'] };
    if(who) new MutationObserver(soon).observe(who, opts);
    new MutationObserver(soon).observe(document.body, opts);
    ['shopView', 'adminView', 'fleetView'].forEach(function(id){ var v = document.getElementById(id); if(v) new MutationObserver(soon).observe(v, opts); });
    ['shop-inventory', 'shop-units', 'shop-time', 'shop-analytics'].forEach(function(id){ var v = document.getElementById(id); if(v) new MutationObserver(soon).observe(v, { childList: true, subtree: true }); });
    var name = document.getElementById('whoName');
    if(name) new MutationObserver(soon).observe(name, { childList: true, characterData: true, subtree: true });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
