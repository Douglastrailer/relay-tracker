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
        var ver = document.createElement('div'); ver.className = 'nav-version'; ver.textContent = 'Relay v' + RELAY_VERSION.n; if(typeof relayWhatsNew === 'function' && typeof session !== 'undefined' && session && session.role === 'admin'){ ver.setAttribute('role', 'button'); ver.tabIndex = 0; }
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
    { panel: 'shop-inventory', re: /^(Scan part|Scan many|Labels|Scan vendor invoice|Received invoices|Change prices)$/ },   // v2.23: + Scan many, Labels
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
  // ---- the work order window: one main action, a few tabs, the rest behind "More" (same buttons, same ids, same click actions) ----
  function tidyWo(){
    var body = document.getElementById('roBody'); if(!body) return;
    var acts = body.querySelector('.wo-actions');
    var sum = body.querySelector('#woSummary');
    if(acts && !acts.getAttribute('data-g2') && sum && (sum.textContent || '').trim()){   // wait until the summary has filled in: the main action depends on it
      acts.setAttribute('data-g2', '1');
      var b = function(id){ return acts.querySelector('#' + id); };
      var noEstimate = /estimate\s*none yet/i.test((sum.textContent || '').replace(/\s+/g, ' '));
      var wo3 = !!body.querySelector('.wo3');   // v2.49 new layout: money (estimate, invoice, payment) has its own button in the money card, so the top one is the work
      var primary = wo3 ? (b('woActComplete') || b('woActUpdate')) : ((noEstimate && b('woActEstimate')) || b('woActComplete') || b('woActEstimate') || b('woActUpdate'));
      var quiet = wo3 ? b('woActPrint') : primary && primary.id !== 'woActUpdate' ? b('woActUpdate') : null;   // v2.50: next step, Print, More
      var det = document.createElement('details'); det.className = 'g2-more g2-wo-more';
      det.innerHTML = '<summary class="ghost-btn" aria-label="More actions">More \u22ef</summary><div class="g2-more-menu"></div>';
      var menu = det.querySelector('.g2-more-menu'), old = acts.querySelector('details.wo-more');
      Array.prototype.slice.call(acts.querySelectorAll(':scope > button')).forEach(function(x){ if(x !== primary && x !== quiet){ x.classList.add('g2-item'); menu.appendChild(x); } });
      if(old){ Array.prototype.slice.call(old.querySelectorAll('button')).forEach(function(x){ x.classList.add('g2-item'); menu.appendChild(x); }); old.parentNode.removeChild(old); }
      if(primary){ primary.classList.remove('ghost-btn'); primary.classList.add('g2-water'); acts.insertBefore(primary, acts.firstChild); }
      if(quiet) acts.insertBefore(quiet, primary ? primary.nextSibling : acts.firstChild);
      acts.appendChild(det); closeOnPick(det);
    }
    var tabs = body.querySelector('nav.wo-tabs');
    if(tabs && !tabs.getAttribute('data-g2')){
      tabs.setAttribute('data-g2', '1');
      var all = Array.prototype.slice.call(tabs.querySelectorAll('.wo-tab')), extra = all.slice(4);
      if(extra.length){
        var td = document.createElement('details'); td.className = 'g2-tabmore';
        td.innerHTML = '<summary class="wo-tab"><span class="g2-tabmore-l">More</span> \u25be</summary><div class="g2-more-menu"></div>';
        var tm = td.querySelector('.g2-more-menu'); extra.forEach(function(x){ tm.appendChild(x); }); tabs.appendChild(td);
        var lab = td.querySelector('.g2-tabmore-l');
        var upd = function(){ var on = tm.querySelector('.active, [aria-selected="true"]'); lab.textContent = on ? on.textContent.replace(/\d+$/, '').trim() : 'More'; td.classList.toggle('on', !!on); };
        upd(); new MutationObserver(upd).observe(tm, { attributes: true, subtree: true, attributeFilter: ['class', 'aria-selected'] }); closeOnPick(td);
      }
    }
  }
  function tidy(){ if(!(window.relayDesign && window.relayDesign.on)) return; FOLD.forEach(fold); PICKS.forEach(pick); tidyWo(); }
  // clicking anywhere else (or opening another menu) closes an open "More" style menu; one listener, no timers
  document.addEventListener('click', function(e){
    var open = document.querySelectorAll('details.g2-more[open], details.g2-tabmore[open], details.g2-pick[open], details.est-more[open], details.fin-more[open], details.fin-addmenu[open], details.ib-filter[open], details.doc-filters[open]');
    for(var i = 0; i < open.length; i++){ if(!open[i].contains(e.target)) open[i].open = false; }
  });
  var queued = false;
  function soon(){ if(queued) return; queued = true; requestAnimationFrame(function(){ queued = false; place(); }); }
  // One time per browser: open the sidebar fully on the new design, so the account card is in the left menu where it belongs
  // (a browser that had folded the old sidebar kept showing the small icon rail). After that the person's own choice is kept.
  function openSidebarOnce(){
    try {
      if(!(window.relayDesign && window.relayDesign.on) || localStorage.getItem('relay_g2_nav_seen')) return;
      localStorage.setItem('relay_g2_nav_seen', '1'); localStorage.setItem('relay_nav_collapsed', '0');
      if(window.matchMedia && !window.matchMedia('(max-width: 900px)').matches){
        document.body.classList.remove('nav-collapsed');
        var t = document.getElementById('navToggle'); if(t) t.setAttribute('aria-expanded', 'true');
      }
    } catch(e){}
  }
  function start(){
    openSidebarOnce();
    place();
    var who = document.getElementById('whoBox');
    var opts = { attributes: true, attributeFilter: ['class'] };
    if(who) new MutationObserver(soon).observe(who, opts);
    new MutationObserver(soon).observe(document.body, opts);
    ['shopView', 'adminView', 'fleetView'].forEach(function(id){ var v = document.getElementById(id); if(v) new MutationObserver(soon).observe(v, opts); });
    var rb = document.getElementById('roBody'); if(rb) new MutationObserver(soon).observe(rb, { childList: true, subtree: true });
    ['shop-inventory', 'shop-units', 'shop-time', 'shop-analytics'].forEach(function(id){ var v = document.getElementById(id); if(v) new MutationObserver(soon).observe(v, { childList: true, subtree: true }); });
    var name = document.getElementById('whoName');
    if(name) new MutationObserver(soon).observe(name, { childList: true, characterData: true, subtree: true });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
