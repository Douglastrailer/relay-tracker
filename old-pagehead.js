// ============================================================
// Relay v2.11 — one header row per page (ideas from Douglas's BigShop review, 5 Dec 2026):
//  - the page title on the left; the page's main button ("+ New work order", "+ New estimate or invoice", "Add customer", ...)
//    on the right of the SAME row, so the list starts higher up;
//  - the one-time tip boxes ("Customers are added when ...  Show me how / Got it") no longer push every page down:
//    a small "?" next to the title shows the same tip (with a dot until it has been read once);
//  - a heading inside the page that only repeats the page title is hidden.
// The buttons are MOVED (same element, same id, same click), and put back when another page opens.
// ============================================================
// Only buttons that are written once in the page. Parts & inventory redraws its own toolbar (with "Add part or service")
// every time the list refreshes, so its button stays where it is (v2.11 moved it and left a second, dead copy: Douglas, 5 Dec).
const PH_MAIN = {
  'shop-jobs': '#woNewBtn', 'shop-invoices': '#docNewBtn', 'shop-customers': '#addCustomerBtn', 'shop-units': '#addUnitBtn'
};
const PH = { moved: null, home: null, panel: '' };
const PH_T = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);

function phHeader(){ const v = document.getElementById('shopView'); return v ? v.querySelector(':scope > .page-header') : null; }
function phCurrent(){ const p = document.querySelector('#shopView > .dash-panel:not(.hidden)'); return p ? p.id : ''; }
function phRestore(){
  if(PH.moved && PH.home && PH.home.parentNode){ PH.home.parentNode.insertBefore(PH.moved, PH.home); PH.home.remove(); PH.moved.classList.remove('ph-main'); }
  PH.moved = null; PH.home = null;
}
// never two buttons with the same id: if the page has drawn its button again, the moved one goes back (and the copy is dropped)
function phGuard(){
  if(!PH.moved || !PH.moved.id) return;
  const all = [...document.querySelectorAll('[id]')].filter(el => el.id === PH.moved.id);
  if(all.length > 1){ const keep = PH.moved; phRestore(); keep.remove(); PH.panel = ''; }
}
function phTipSeen(k){ try { return localStorage.getItem('relay.tip.' + k) === '1'; } catch(_){ return false; } }
function phUpdate(){
  if(typeof session === 'undefined' || !session || session.role !== 'shop') return;
  const head = phHeader(); if(!head) return;
  const id = phCurrent();
  let acts = head.querySelector('.ph-actions');
  if(!acts){ acts = document.createElement('div'); acts.className = 'ph-actions'; head.appendChild(acts); head.classList.add('ph-row'); }
  const title = head.querySelector('.page-title');
  // the "?" with the page's tip
  let help = head.querySelector('.ph-help');
  const tip = typeof UX_TIPS !== 'undefined' ? UX_TIPS[id] : null;
  if(tip){
    if(!help){ help = document.createElement('button'); help.type = 'button'; help.className = 'ph-help'; help.textContent = '?'; if(title) title.insertAdjacentElement('afterend', help); else head.prepend(help); }
    help.setAttribute('aria-label', PH_T('What is this page?')); help.title = PH_T('What is this page?');
    help.classList.toggle('is-new', !phTipSeen(id)); help.dataset.tip = id; help.classList.remove('hidden');
  } else if(help) help.classList.add('hidden');
  // the main button, moved into the row (the old place keeps a marker so it can go back)
  if(PH.panel !== id){
    phRestore(); PH.panel = id;
    const sel = PH_MAIN[id], btn = sel ? document.querySelector('#' + id + ' ' + sel) : null;
    if(btn){ PH.home = document.createComment('ph-home'); btn.parentNode.insertBefore(PH.home, btn); acts.appendChild(btn); btn.classList.add('ph-main'); PH.moved = btn; }
  }
  phGuard();
  // a heading that only repeats the page title
  const t = title ? title.textContent.trim().toLowerCase() : '';
  document.querySelectorAll('#shopView > .dash-panel .section-head h2.ph-same').forEach(h => h.classList.remove('ph-same'));
  const panel = id ? document.getElementById(id) : null;
  const h2 = panel ? panel.querySelector('.section-head h2') : null;
  if(h2 && t && h2.textContent.trim().toLowerCase() === t) h2.classList.add('ph-same');
}
function phShowTip(id){
  const tip = typeof UX_TIPS !== 'undefined' ? UX_TIPS[id] : null; if(!tip) return;
  try { localStorage.setItem('relay.tip.' + id, '1'); } catch(_){}
  const help = document.querySelector('.ph-help'); if(help) help.classList.remove('is-new');
  let pop = document.getElementById('phTip');
  if(pop){ pop.remove(); return; }   // a second click closes it
  pop = document.createElement('div'); pop.id = 'phTip'; pop.className = 'ph-tip'; pop.setAttribute('role', 'note');
  pop.innerHTML = '<p></p><div class="ph-tip-acts"><button type="button" class="text-btn" data-phmore>' + esc(PH_T('Show me how')) + '</button><button type="button" class="ghost-btn" data-phok>' + esc(PH_T('Got it')) + '</button></div>';
  pop.querySelector('p').textContent = PH_T(tip[0]);
  pop.querySelector('[data-phok]').onclick = () => pop.remove();
  pop.querySelector('[data-phmore]').onclick = () => { pop.remove(); if(typeof openTraining === 'function') openTraining(tip[1]); };
  const head = phHeader(); (head || document.body).appendChild(pop);
}
// the tip boxes no longer open by themselves on shop pages: the "?" has them
// (done once every script has loaded: ux.js loads after this file)
function phWrapTips(){
  if(typeof uxShowTip !== 'function' || uxShowTip.__ph) return;
  const phBaseTip = uxShowTip;
  uxShowTip = function(target){ if(typeof session !== 'undefined' && session && session.role === 'shop' && document.getElementById('shopView')) return; return phBaseTip.apply(this, arguments); };
  uxShowTip.__ph = true;
}
phWrapTips();
document.addEventListener('DOMContentLoaded', phWrapTips);
document.addEventListener('click', e => {
  if(!e.target.closest) return;
  const h = e.target.closest('.ph-help'); if(h){ phShowTip(h.dataset.tip); return; }
  if(!e.target.closest('#phTip')){ const p = document.getElementById('phTip'); if(p) p.remove(); }
  if(e.target.closest('.dash-tab[data-target], [data-navgroup], .nav-sub, .nav-fly-item')) setTimeout(phUpdate, 30);
});
document.addEventListener('keydown', e => { if(e.key === 'Escape'){ const p = document.getElementById('phTip'); if(p) p.remove(); } });
// the first page after sign-in (and a page restored after a refresh)
document.addEventListener('DOMContentLoaded', () => { let n = 0; const t = setInterval(() => { phUpdate(); if(++n > 10) clearInterval(t); }, 500); });
