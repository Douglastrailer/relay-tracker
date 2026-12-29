// ============================================================
// RelayFleet — form sheets: "New work order" (shop) and "Request service"
// (fleet) open over the page with everything behind blurred. The existing
// forms are MOVED into the sheet (and back), so all their behaviour —
// lookups, pickers, the map pin, validation — stays exactly the same.
// ============================================================
// v2.79 (Douglas, 29 Dec 2026): "apply blur background for some functions, not for pages but for helping pages and instant actions".
// v2.80 (Douglas, 29 Dec): "why no blur background yet?" on New work order and New estimate or invoice: every form sheet is a window over the blurred page now.
// The ones listed here are short, so their window is narrower. Real pages (work order, invoice editor, customer, unit, Settings) never come through this file.
const SHEET_SMALL = ['Training', "What's new in Relay", 'Tell Relay', 'VIN lookup', 'Live tracking', 'Decline request', 'Reply', 'Attach from Relay', 'New barcode', 'Print labels', 'QR stickers',
  'Add to estimate', 'Add a standard job', 'Time entry', 'Appointment', 'Lost', 'Move the demo', 'Switching from another system?'];
const sheetSmall = title => SHEET_SMALL.some(t => title === t || (typeof relayFmt === 'function' && title === relayFmt(t)));
let formSheet = null;   // { nodes:[{ node, parent, marker }], onClose }
function sheetEl(){
  let o = document.getElementById('formSheet');
  if(o) return o;
  document.body.insertAdjacentHTML('beforeend', `<div id="formSheet" class="form-overlay hidden" role="dialog" aria-modal="true" aria-labelledby="formSheetTitle">
    <div class="form-card"><div class="form-head"><b id="formSheetTitle"></b><button type="button" class="pdf-close" id="formSheetClose" aria-label="Close">×</button></div>
    <div class="form-body" id="formSheetBody"></div></div></div>`);
  o = document.getElementById('formSheet');
  o.addEventListener('click', (e) => { if(e.target === o && o.dataset.wpDirty !== '1') closeFormSheet(); });   // typed words are not lost by a click beside the window
  document.getElementById('formSheetClose').onclick = () => closeFormSheet();
  o.addEventListener('keydown', (e) => {   // keep Tab inside the open sheet
    if(e.key !== 'Tab') return;
    const f = [...o.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
    if(!f.length) return; const first = f[0], last = f[f.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  });
  document.addEventListener('keydown', (e) => { if(e.key === 'Escape' && formSheet) closeFormSheet(); });
  return o;
}
function openFormSheet(title, nodes, onClose){
  if(formSheet) closeFormSheet(true);
  const o = sheetEl(), body = document.getElementById('formSheetBody');
  const opener = document.activeElement;   // focus returns here when the sheet closes
  document.getElementById('formSheetTitle').textContent = title;
  if(typeof pgGeometry === 'function') pgGeometry();
  o.classList.add('is-quick'); o.classList.toggle('is-small', sheetSmall(title));
  delete o.dataset.wpDirty;   // v2.64: nothing typed yet (wopage.js asks before the menu leaves a form with something in it)
  // existing forms are moved in and put back on close; new content (e.g. the scanner) has no home and is just removed
  const moved = nodes.filter(Boolean).map(node => { let marker = null; if(node.parentNode){ marker = document.createComment('sheet-home'); node.parentNode.insertBefore(marker, node); } body.appendChild(node); return { node, marker }; });
  formSheet = { nodes: moved, onClose, opener };
  o.classList.remove('hidden'); requestAnimationFrame(() => o.classList.add('open'));
  document.body.classList.add('sheet-open');
  body.scrollTop = 0;
  // maps inside the form were measured while hidden
  setTimeout(() => { try { if(typeof pinMapObj !== 'undefined' && pinMapObj) pinMapObj.invalidateSize(); } catch(_){} }, 260);
  const first = body.querySelector('input:not([type=hidden]):not([disabled]), textarea, select'); if(first && !('ontouchstart' in window)) setTimeout(() => first.focus(), 120);
}
function closeFormSheet(silent){
  if(!formSheet) return;
  const s = formSheet; formSheet = null;
  s.nodes.forEach(({ node, marker }) => { if(marker && marker.parentNode){ marker.parentNode.insertBefore(node, marker); marker.remove(); } else node.remove(); });
  const o = document.getElementById('formSheet'); o.classList.add('hidden'); o.classList.remove('open');
  document.body.classList.remove('sheet-open');
  if(typeof s.onClose === 'function') s.onClose(silent);
  if(!silent && s.opener && s.opener.isConnected && typeof s.opener.focus === 'function') try { s.opener.focus(); } catch(_){}
}

// ---------- shop: New work order ----------
// Every way of opening the form (the button, Natasha, a customer profile,
// the setup checklist) un-hides #woCreateBox — so watch that one box.
function initWoSheet(){
  const box = document.getElementById('woCreateBox');
  if(!box || box._sheetWatch) return;
  box._sheetWatch = new MutationObserver(() => {
    const open = !box.classList.contains('hidden');
    const inSheet = !!(formSheet && formSheet.nodes.some(n => n.node === box));
    if(open && !inSheet) openFormSheet('New work order', [box], () => {
      box.classList.add('hidden');
      const nb = document.getElementById('woNewBtn'); if(nb) nb.textContent = '+ New work order';
    });
    else if(!open && inSheet) closeFormSheet();
  });
  box._sheetWatch.observe(box, { attributes:true, attributeFilter:['class'] });
}

// ---------- fleet: Request service ----------
async function openFleetRequest(orgId, shopName){
  const cards = ['requestFormCard', 'requestSuccessCard', 'requestInvalidCard'].map(id => document.getElementById(id));
  if(!cards[0]) return;
  cards[0].classList.remove('hidden'); cards[1].classList.add('hidden'); cards[2].classList.add('hidden');
  const pf = document.getElementById('reqPhotosField'), pi = document.getElementById('reqPhotos'); if(pf){ pf.classList.remove('hidden'); if(pi) pi.value = ''; }   // photos: signed-in fleet customers only
  const err = document.getElementById('requestError'); if(err) err.textContent = '';
  openFormSheet(shopName ? 'Request service from ' + shopName : 'Request service', cards, () => {
    // after a sent request, start fresh next time
    if(!cards[1].classList.contains('hidden')) ['reqVehicle','reqIssue','reqEta','reqAddressInput'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  });
  // prefill who is asking
  const set = (id, v) => { const el = document.getElementById(id); if(el && !el.value && v) el.value = v; };
  set('reqCustomerName', session && session.name); set('reqCompanyName', session && session.company);
  try {
    const { data } = await sb.from('profiles').select('phone, email').eq('id', session.id).maybeSingle();
    if(data){ set('reqCustomerPhone', data.phone); set('reqCustomerEmail', data.email); }
  } catch(_){}
  if(typeof initPublicRequestPage === 'function') await initPublicRequestPage(orgId);
  const t = document.getElementById('requestTitle'); if(t) document.getElementById('formSheetTitle').textContent = t.textContent;
}
// any [data-reqorg] button (My shops, Find shops map cards) opens the in-app request sheet
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-reqorg]');
  if(!b) return;
  e.preventDefault();
  openFleetRequest(b.dataset.reqorg, b.dataset.reqname || '');
});

// ---------- inline forms: customers, units, parts, locations, checklists, time, new invoice ----------
// These used to open in the middle of a page. They now open in the same blurred sheet as New work order:
// the form box is MOVED into the sheet while it is open and put back when it closes (so each form keeps
// its own behaviour). A box counts as open when it has content and is not hidden.
const INLINE_FORMS = { invFormBox:'Edit', customerFormBox:'Customer', unitFormBox:'Unit', locForm:'Location', templateFormBox:'Checklist', timeFormBox:'Time entry', docNewBox:'New invoice or estimate' };
function watchInlineForm(id){
  const box = document.getElementById(id); if(!box || box._sheetWatch) return;
  const isOpen = () => !box.classList.contains('hidden') && box.childElementCount > 0 && (box.textContent || '').trim().length > 0;
  const inSheet = () => !!(formSheet && formSheet.nodes.some(n => n.node === box));
  const sync = () => {
    const open = isOpen();
    if(open && !inSheet()){
      const h = box.querySelector('.rec-form-head h3, h2, h3, h4'); if(h) h.classList.add('sheet-dup-title');
      const title = (h && h.textContent.trim()) || INLINE_FORMS[id] || 'Edit';
      openFormSheet(title, [box], () => { box.classList.add('hidden'); if(id !== 'docNewBox') box.innerHTML = ''; });   // closing the sheet closes the form (static forms keep their fields)
    } else if(!open && inSheet()) closeFormSheet();
    else if(open){   // v2.17: the form was redrawn inside the open sheet (e.g. "What are you adding?" -> "Add a service"): follow its title
      const h = box.querySelector('.rec-form-head h3, h2, h3, h4'), t = document.getElementById('formSheetTitle');
      if(h && t){ h.classList.add('sheet-dup-title'); const nt = h.textContent.trim(); if(nt && t.textContent !== nt) t.textContent = nt; }
    }
  };
  box._sheetWatch = new MutationObserver(sync); box._sheetWatch.observe(box, { attributes:true, attributeFilter:['class'], childList:true });
  sync();
}
function watchInlineForms(){ Object.keys(INLINE_FORMS).forEach(watchInlineForm); }
watchInlineForms();
{ let queued = false;   // some boxes are drawn later (e.g. inventory draws its own when you open it)
  new MutationObserver(() => { if(queued) return; queued = true; requestAnimationFrame(() => { queued = false; watchInlineForms(); }); }).observe(document.body, { childList:true, subtree:true }); }
