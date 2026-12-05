// ============================================================
// Relay v2.12 — the narrow icon-only menu on computers (the ☰ button), BigShop style (Douglas, 5 Dec 2026).
// Hovering an icon (or focusing it with the keyboard, or tapping it) shows a floating box beside it with its NAME, and for a
// group with sub-pages (Work orders, Customers & units, Parts & inventory, Team & time) the sub-pages too, ready to click.
// The box is drawn above the page (in <body>), so the menu's narrow scrolling strip can no longer cut it off: before, the
// sub-page list "opened" but was invisible. Only while the menu is collapsed on a wide screen; phones are unchanged.
// ============================================================
const RAIL = { pop: null, hideT: null, for: null };
function railOn(){ return document.body.classList.contains('nav-collapsed') && window.matchMedia && window.matchMedia('(min-width:901px)').matches; }
function railPop(){
  if(RAIL.pop) return RAIL.pop;
  const p = document.createElement('div'); p.id = 'navRailPop'; p.className = 'nav-rail-pop hidden'; p.setAttribute('role', 'menu');
  p.addEventListener('mouseenter', () => clearTimeout(RAIL.hideT));
  p.addEventListener('mouseleave', railHideSoon);
  p.addEventListener('click', e => { if(e.target.closest('[data-navfly], [data-railtab]')) setTimeout(railHide, 0); });
  document.body.appendChild(p); RAIL.pop = p; return p;
}
function railLabel(btn){ const l = btn.querySelector('.nav-label'); return ((l && l.textContent) || btn.title || btn.getAttribute('aria-label') || '').trim(); }
function railShow(btn){
  if(!railOn() || !btn) return;
  clearTimeout(RAIL.hideT);
  const p = railPop(), name = railLabel(btn);
  const gid = btn.dataset.navgroup, list = gid ? document.getElementById('navFly-' + gid) : null;
  const items = list ? [...list.querySelectorAll('.nav-fly-item')] : [];
  p.innerHTML = `<div class="nav-rail-name">${esc(name)}</div>` + (items.length ? `<div class="nav-rail-items">${items.map(i =>
    `<button type="button" role="menuitem" class="nav-rail-item${i.classList.contains('is-on') ? ' is-on' : ''}" data-navfly="${esc(i.dataset.navfly)}">${i.innerHTML}</button>`).join('')}</div>` : '');
  p.classList.toggle('has-items', !!items.length);
  const r = btn.getBoundingClientRect(), nav = btn.closest('.dash-tabs'), nr = nav ? nav.getBoundingClientRect() : r;
  p.classList.remove('hidden');
  const h = p.offsetHeight, top = Math.max(8, Math.min(r.top + r.height / 2 - (items.length ? 18 : h / 2), window.innerHeight - h - 8));
  p.style.left = (nr.right + 8) + 'px'; p.style.top = top + 'px';
  RAIL.for = btn;
}
function railHide(){ clearTimeout(RAIL.hideT); if(RAIL.pop) RAIL.pop.classList.add('hidden'); RAIL.for = null; }
function railHideSoon(){ clearTimeout(RAIL.hideT); RAIL.hideT = setTimeout(railHide, 180); }
const RAIL_SEL = '.dash-tabs .dash-tab:not(.hidden), .dash-tabs .nav-foot, .dash-tabs .nav-version';
document.addEventListener('mouseover', e => { if(!railOn() || !e.target.closest) return; const b = e.target.closest(RAIL_SEL); if(b && b !== RAIL.for) railShow(b); });
document.addEventListener('mouseout', e => { if(!railOn() || !e.target.closest) return; const b = e.target.closest(RAIL_SEL); if(b && !(e.relatedTarget && (b.contains(e.relatedTarget) || (RAIL.pop && RAIL.pop.contains(e.relatedTarget))))) railHideSoon(); });
document.addEventListener('focusin', e => { if(!railOn() || !e.target.closest) return; const b = e.target.closest(RAIL_SEL); if(b) railShow(b); });
// a tap or click on a group icon shows its sub-pages (touch screens have no hover); anywhere else closes the box
document.addEventListener('click', e => {
  if(!e.target.closest) return;
  if(RAIL.pop && RAIL.pop.contains(e.target)) return;
  const g = railOn() && e.target.closest('.dash-tabs [data-navgroup]');
  if(g){ setTimeout(() => railShow(g), 0); return; }
  railHide();
});
document.addEventListener('keydown', e => { if(e.key === 'Escape') railHide(); });
window.addEventListener('scroll', railHide, true);
window.addEventListener('resize', railHide);
