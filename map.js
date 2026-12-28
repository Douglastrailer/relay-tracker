// ============================================================
// RelayFleet — shops on the map (R10).
// Fleet portal "Find shops": every approved shop location in the US, each
// marked with the shop's logo (or initials). Admin: the same map of every
// shop on Relay. Pins are exact lat/lng, the same spot as Google/Apple Maps.
// ============================================================
let shopDirCache = null;
async function loadShopDirectory(force){
  if(shopDirCache && !force) return shopDirCache;
  const { data, error } = await sb.rpc('shop_directory');
  if(error) throw error;
  shopDirCache = Array.isArray(data) ? data : [];
  return shopDirCache;
}
function shopInitials(name){ return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?'; }
function shopLogoUrl(e){ return e.logo_path && typeof billingLogoPublicUrl === 'function' ? billingLogoPublicUrl(e.logo_path) : ''; }
function shopMarkerIcon(e){
  const logo = shopLogoUrl(e);
  return L.divIcon({ className:'shop-pin-wrap' + (e.shown === false ? ' is-hidden' : ''), iconSize:[44, 52], iconAnchor:[22, 50], popupAnchor:[0, -46],
    html:`<div class="shop-pin">${logo ? `<img src="${esc(logo)}" alt="">` : `<span>${esc(shopInitials(e.company))}</span>`}</div><div class="shop-pin-tip"></div>` });
}
function shopDirections(e){
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return ios ? `https://maps.apple.com/?daddr=${e.lat},${e.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${e.lat},${e.lng}`;
}
function shopCardHtml(e, opts){
  return `<div class="shop-pop">
    <div class="shop-pop-head">${shopLogoUrl(e) ? `<img src="${esc(shopLogoUrl(e))}" alt="">` : `<span class="shop-pop-init">${esc(shopInitials(e.company))}</span>`}
      <div><b>${esc(e.company || '')}</b><div class="meta">${esc(e.location || '')}${e.shown === false ? ' · hidden from fleets' : ''}${e.km != null ? ' · ' + Math.round(e.km * 0.621371) + ' mi away' : ''}</div></div></div>
    ${e.address ? `<div class="shop-pop-line">${esc(e.address)}</div>` : ''}
    <div class="shop-pop-actions">
      ${e.phone ? `<a class="ghost-btn" href="tel:${esc(String(e.phone).replace(/[^\d+]/g, ''))}">Call</a>` : ''}
      ${e.email ? `<a class="ghost-btn" href="mailto:${esc(e.email)}">Email</a>` : ''}
      <a class="ghost-btn" href="${shopDirections(e)}" target="_blank" rel="noopener">Directions</a>
      ${opts && opts.request ? `<button type="button" class="ghost-btn primary" data-reqorg="${esc(e.org_id)}" data-reqname="${esc(e.company || '')}">Request service</button>` : ''}
    </div>${e.phone || e.email ? `<div class="meta shop-pop-contact">${esc([e.phone, e.email].filter(Boolean).join(' · '))}</div>` : ''}</div>`;
}
// Leaflet 1.9 throws "_leaflet_pos" when a map is removed (or its box replaced) while it is still
// zooming: its animation ends on a map that no longer has panes. Every map in Relay is covered here.
(function guardLeaflet(){
  if(!window.L || !L.Map || !L.Map.prototype || L.Map.prototype.__relayGuarded) return;
  const pos = L.Map.prototype._getMapPanePos;
  if(typeof pos === 'function') L.Map.prototype._getMapPanePos = function(){ return this._mapPane ? pos.call(this) : (L.point ? L.point(0, 0) : { x: 0, y: 0 }); };
  const end = L.Map.prototype._onZoomTransitionEnd;
  if(typeof end === 'function') L.Map.prototype._onZoomTransitionEnd = function(){ if(!this._mapPane) return; return end.apply(this, arguments); };
  L.Map.prototype.__relayGuarded = true;
})();

// The map is made once per box and then reused: on a refresh only its pins change.
// (Removing a Leaflet map while it is still zooming throws "_leaflet_pos" from its zoom
// animation — the admin Overview refreshes on its own, so it used to hit exactly that.)
function drawShopMap(elId, entries, opts){
  const el = document.getElementById(elId);
  if(!el || !window.L) return null;
  let map = el._relayMap;
  if(map && map.getContainer && map.getContainer() !== el){ try { map.remove(); } catch(_){} map = null; }
  if(!map){
    map = L.map(el, { scrollWheelZoom: !('ontouchstart' in window), zoomAnimation: true }).setView([39.5, -98.35], 4);   // the whole US
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom:19, attribution:'© OpenStreetMap' }).addTo(map);
    el._relayMap = map; el._relayPins = typeof L.layerGroup === 'function' ? L.layerGroup().addTo(map) : null;
  }
  const pins = el._relayPins; if(pins && pins.clearLayers) pins.clearLayers();
  const pts = [];
  entries.forEach(e => { if(e.lat == null) return; const m = L.marker([e.lat, e.lng], { icon: shopMarkerIcon(e), title: (e.company || '') + ' — ' + (e.location || '') }).addTo(pins || map); m.bindPopup(shopCardHtml(e, opts), { maxWidth: 300 }); pts.push([e.lat, e.lng]); e._marker = m; });
  try {
    if(pts.length === 1) map.setView(pts[0], 12, { animate: false });
    else if(pts.length > 1) map.fitBounds(pts, { padding:[40, 40], maxZoom: 12, animate: false });
  } catch(_){}
  setTimeout(() => { try { if(map._container && map._container.isConnected) map.invalidateSize(); } catch(_){} }, 80);
  return map;
}
const kmBetween = (a, b, c, d) => { const R = 6371, r = x => x * Math.PI / 180; const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

// ---------- fleet portal: Find shops ----------
async function renderFleetShopMap(){
  const box = document.getElementById('fp-findshops'); if(!box) return;
  box.innerHTML = `<p class="meta fs-intro">Truck and trailer repair shops on Relay across the US. Tap a pin for details.</p>
    <div class="rec-toolbar"><input type="search" id="fsSearch" placeholder="Search by shop, city or state" aria-label="Search shops"><button type="button" class="ghost-btn" id="fsNear">Near me</button></div>
    <div class="shop-map" id="fleetShopMap"></div><div id="fsList" class="fs-list"><p class="meta">Loading shops…</p></div>`;
  let entries;
  try { entries = (await loadShopDirectory(true)).map(e => ({ ...e })); }
  catch(e){ document.getElementById('fsList').innerHTML = `<p class="form-error">${esc(e.message || String(e))}</p>`; return; }
  const map = drawShopMap('fleetShopMap', entries, { request:true });
  const list = (rows) => { document.getElementById('fsList').innerHTML = rows.length ? rows.map(e => `<div class="fs-row" data-id="${e.id}">${shopCardHtml(e, { request:true })}</div>`).join('') : '<p class="meta">No shops match.</p>'; 
    document.querySelectorAll('#fsList .fs-row .shop-pop-head').forEach(h => h.onclick = () => { const e = entries.find(x => x.id === Number(h.closest('.fs-row').dataset.id)); if(e && e._marker && map){ map.setView([e.lat, e.lng], 14); e._marker.openPopup(); document.getElementById('fleetShopMap').scrollIntoView({ behavior:'smooth', block:'center' }); } }); };
  list(entries);
  document.getElementById('fsSearch').oninput = (ev) => { const q = ev.target.value.trim().toLowerCase(); list(entries.filter(e => !q || [e.company, e.location, e.address].join(' ').toLowerCase().includes(q))); };
  document.getElementById('fsNear').onclick = () => {
    if(!navigator.geolocation){ return; }
    const b = document.getElementById('fsNear'); b.textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition((p) => {
      b.textContent = 'Near me';
      entries.forEach(e => { e.km = kmBetween(p.coords.latitude, p.coords.longitude, e.lat, e.lng); });
      entries.sort((a, c) => a.km - c.km); list(entries);
      if(map && entries[0]) map.fitBounds([[p.coords.latitude, p.coords.longitude], ...entries.slice(0, 3).map(e => [e.lat, e.lng])], { padding:[40, 40], maxZoom: 12 });
    }, () => { b.textContent = 'Near me'; }, { timeout: 10000 });
  };
}
// ---------- admin: every shop on Relay ----------
// The box is rebuilt whenever a piece of it is missing (an earlier error message used to
// replace the whole box, including the heading line this function writes into).
const ADMIN_SHOP_MAP_INNER = '<div class="section-head"><h2>Shops on Relay</h2><span class="meta"><span class="skel" style="width:140px" role="status" aria-label="Loading"></span></span></div><div class="form-error hidden" id="adminShopMapErr"></div><div class="shop-map" id="adminShopMap"></div>';
function adminShopMapShell(){
  const box = document.getElementById('adminShopMapBox'); if(!box) return null;
  if(!box.querySelector('.section-head .meta') || !document.getElementById('adminShopMap') || !document.getElementById('adminShopMapErr')) box.innerHTML = ADMIN_SHOP_MAP_INNER;
  return box;
}
async function renderAdminShopMap(){
  const box = adminShopMapShell(); if(!box) return;
  const meta = box.querySelector('.section-head .meta'), err = document.getElementById('adminShopMapErr');
  err.classList.add('hidden'); err.textContent = '';
  let entries;
  try { entries = await loadShopDirectory(true); }
  catch(e){ meta.textContent = ''; err.textContent = e.message || String(e); err.classList.remove('hidden'); return; }   // the heading and map stay in place
  const shops = new Set(entries.map(e => e.org_id)).size;
  meta.textContent = `${shops} shop${shops === 1 ? '' : 's'} · ${entries.length} location${entries.length === 1 ? '' : 's'} with a pin`;
  drawShopMap('adminShopMap', entries, { request:false });
}
function initShopMaps(){
  const ft = document.querySelector('#fleetView .fleet-tab[data-ftab="findshops"]');
  if(ft) ft.addEventListener('click', () => setTimeout(renderFleetShopMap, 0));
  const ov = document.getElementById('admin-shops');   // v2.73: under the shop list, not on the Overview
  if(ov && !document.getElementById('adminShopMapBox')){
    ov.insertAdjacentHTML('beforeend', '<div class="section" id="adminShopMapBox"></div>'); adminShopMapShell();
  }
}
document.addEventListener('DOMContentLoaded', initShopMaps);
if(document.readyState !== 'loading') initShopMaps();
