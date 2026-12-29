// ============================================================
// RelayFleet — Settings (v2.78): a home page with one card per page, a search, and one small page at a time.
// Douglas (28 Dec 2026): "Settings section, looks complicated make it more clear". Pictures: design-docs/v277-plan/.
// The boxes themselves are drawn by other files; this groups them (data-setgroup) and shows one page.
// relay.settingsTab (this device) = the page that is open, 'home' = all settings.
// ============================================================
const ST = s => (typeof relayFmt === 'function' ? relayFmt(s) : s);
const setIco = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// [key, name, one line, icon, what is on it: [words, id of the field]]
const SETTINGS_PAGES = [
  ['Your shop', [
    ['company', 'Company', 'Name, logo, address and phone', '<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>', [['Company name', 'setNameBtn'], ['Logo', 'billingLogoInput'], ['Billing email', 'billingEmail'], ['Phone number', 'billingPhone'], ['Shop address', 'billingAddress']]],
    ['locations', 'Locations & bays', 'Your shops and the bays in each one', '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>', [['Locations', 'locSettings'], ['Who works where', 'locSettings'], ['Shop bays', 'baySettings'], ['TV screen', 'tvLinkBox']]],
    ['status', 'Work order status', 'The steps a job goes through', '<path d="M4 6h9M4 12h16M4 18h12"/>', []]]],
  ['Money', [
    ['rates', 'Rates & fees', 'Labor rates, fees and tax', '<path d="M12 3v18M16.5 7.5c-.8-1.5-2.5-2-4.5-2-2.5 0-4.5 1.100-4.5 3.200 0 4.600 9.200 2.100 9.200 6.600 0 2.100-2.100 3.200-4.700 3.200-2.200 0-4-.7-4.8-2.300"/>', [['Labor rates', 'billingLaborRate'], ['Shop supplies', 'billingSupplies'], ['EPA fee', 'billingEpaFee'], ['Waste tire fee', 'billingWasteTire'], ['Card fee', 'billingFeesField'], ['Your fees', 'billingFeesField'], ['Sales tax', 'billingTaxRate']], 'What you charge. New work orders, estimates and invoices start with these.'],
    ['style', 'Invoices & estimates', 'How they look, terms, how to pay you', '<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/>', [['Payment methods', 'billingPaymentInstructions'], ['Warranty & terms', 'billingInvoiceTerms'], ['Document style', 'docStyleBox']]],
    ['jobs', 'Standard jobs', 'Jobs you do often, with a set price', '<path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5L15 12l-3-3z"/>', [['Margin target', 'stdJobsBox']]]]],
  ['Customers', [
    ['email', 'Email', 'The address your invoices go out from', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', [['Your own email', 'mailConnectBox'], ['Your shop\'s email address', 'mailAddressBox']]],
    ['updates', 'Customer updates', 'Which messages Relay sends, and when', '<path d="M4 4h16v12H9l-5 4z"/>', [['Payment reminders', 'reminderSettings'], ['Morning summary', 'summarySettings'], ['Review link', 'billingReviewLink']]],
    ['request', 'Request link & QR code', 'Let customers ask for service themselves', '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2"/>', []]]],
  ['Team, connections and account', [
    ['costs', 'Technician costs', 'What each hour costs you, for profit', '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.700-5.5 6-5.5s6 2 6 5.5M16 5a3.5 3.5 0 0 1 0 6.5M18 15c2 .7 3 2.5 3 5"/>', []],
    ['phone', 'AI phone line', 'Relay answers when you cannot', '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z"/>', []],
    ['integrations', 'QuickBooks & imports', 'Connect other software, bring in lists', '<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3"/>', []],
    ['plan', 'Plan & billing', 'What you pay for Relay', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>', []],
    ['safety', 'Sign-in safety', 'Password and two-step sign-in', '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', [['Password', 'setPwBtn'], ['Two-step sign-in', 'mfaBox']]],
    ['data', 'Download my data', 'Take a copy of everything', '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>', []]]]];
const SETTINGS_ALL = SETTINGS_PAGES.flatMap(g => g[1]);
const SETTINGS_GROUP = { setCompany:'company', setRates:'rates', setInvoices:'style', setEmail:'email', setRequest:'request', setPassword:'safety', setReview:'updates', planBox:'plan', exportBox:'data', mfaBox:'safety',
  locSettings:'locations', baySettings:'locations', tvLinkBox:'locations', notifySettings:'updates', techCostBox:'costs', voiceSettings:'phone', docStyleBox:'style', reminderSettings:'updates', summarySettings:'updates', stdJobsBox:'jobs', woStatusBox:'status' };
const SETTINGS_WAS = { bays: 'locations' };   // pages that moved (an address saved before v2.78)
const SET = { states: {}, q: '', drawn: '' };
const setWhere = () => { let k = 'home'; try { k = localStorage.getItem('relay.settingsTab') || 'home'; } catch(_){} return SETTINGS_WAS[k] || k; };
const setGoTo = k => { try { localStorage.setItem('relay.settingsTab', k); } catch(_){} };

// the pages this person has: only when their box is on the page
function setPresent(kids){
  const owner = typeof session !== 'undefined' && session && (session.staffRole || 'owner') === 'owner';
  const canInt = !!document.querySelector('.dash-tab[data-target="shop-integrations"]:not(.hidden)');
  return SETTINGS_ALL.filter(([k]) => k === 'integrations' ? canInt : k === 'data' ? owner : k === 'request' ? typeof renderShare === 'function' : kids.some(x => x.dataset.setgroup === k)).map(p => p[0]);
}
const setAttr = k => (k === 'integrations' ? 'data-navfly="tab:shop-integrations"' : `data-settab="${k}"`);
function setListHtml(present, active){
  return SETTINGS_PAGES.map(([h, ps]) => { const items = ps.filter(p => present.includes(p[0])).map(([k, n, , ico]) => `<button type="button" class="fleet-tab${k === active ? ' active' : ''}" ${setAttr(k)} aria-pressed="${k === active}">${setIco(ico)}<span>${esc(ST(n))}</span></button>`).join('');
    return items ? `<div class="set-group"><span class="set-group-h">${esc(ST(h))}</span>${items}</div>` : ''; }).join('');
}
// "← All settings", the list, and the page's title: the same on every page (Integrations too)
function setFrame(panel, present, active){
  panel.classList.add('set-in', 'set-split');
  const page = SETTINGS_ALL.find(p => p[0] === active) || SETTINGS_ALL[0];
  const put = (cls, tag, html, label) => { let e = panel.querySelector(':scope > .' + cls); if(!e){ e = document.createElement(tag); e.className = cls === 'settings-tabs' ? 'fleet-tabs settings-tabs' : cls; if(label) e.setAttribute('aria-label', label); }
    if(e.dataset.sig !== html){ e.innerHTML = html; e.dataset.sig = html; } return e; };
  const back = put('set-back', 'div', `<button type="button" class="text-btn" data-settab="home">← ${esc(ST('All settings'))}</button>`);
  const nav = put('settings-tabs', 'nav', setListHtml(present, active), 'Settings sections');
  const head = put('set-head', 'div', `<h1>${esc(ST(page[1]))}</h1><p class="meta">${esc(ST(page[5] || page[2]))}</p>`);
  if(panel.children[0] !== back || panel.children[1] !== nav || panel.children[2] !== head) panel.prepend(back, nav, head);
}
function uxSettingsTabs(){
  const panel = document.getElementById('shop-billing'); if(!panel) return;
  const kids = [...panel.children].filter(c => !/(^| )(settings-tabs|set-back|set-head|set-home)( |$)/.test(c.className));
  kids.forEach(k => { const g = SETTINGS_GROUP[k.id]; if(g) k.dataset.setgroup = g; });
  const present = setPresent(kids);
  let active = setWhere(); if(active !== 'home' && (active === 'integrations' || !present.includes(active))) active = 'home';
  const home = active === 'home';
  let box = panel.querySelector(':scope > .set-home');
  if(!box){ box = document.createElement('div'); box.className = 'set-home'; panel.appendChild(box); }
  box.classList.toggle('hidden', !home);
  if(home){ panel.classList.remove('set-in', 'set-split'); setDrawHome(box, present); }
  else setFrame(panel, present, active);
  panel.querySelectorAll(':scope > .set-back, :scope > .settings-tabs, :scope > .set-head').forEach(e => { e.classList.toggle('hidden', home); e.classList.toggle('set-off', home); });
  // set-off as well as hidden: some boxes take "hidden" off themselves when their answer arrives
  kids.forEach(k => { const off = home || k.dataset.setgroup !== active; k.classList.toggle('set-off', off); if(k.dataset.setgroup) k.classList.toggle('hidden', off); });
  const ip = document.getElementById('shop-integrations'); if(ip && present.includes('integrations')) setFrame(ip, present, 'integrations');
  if(active === 'request' && SET.drawn !== 'request' && typeof renderShare === 'function' && typeof session !== 'undefined' && session){ const sh = document.getElementById('setShare'); if(sh) renderShare(sh); }
  SET.drawn = active;
  if(typeof renderNavSubs === 'function') renderNavSubs();
}
// ---------- the home page ----------
function setDrawHome(box, present){
  if(!box.firstElementChild){
    box.innerHTML = `<div class="set-find">${setIco('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>')}<input type="search" id="setFind" autocomplete="off"></div><div class="set-cards"></div>`;
    const f = box.querySelector('#setFind');
    f.oninput = () => { SET.q = f.value; uxSettingsTabs(); };
    f.onkeydown = e => { if(e.key === 'Enter'){ const b = box.querySelector('.set-card-b'); if(b && SET.q.trim()) b.click(); } };
  }
  const f = box.querySelector('#setFind'); f.placeholder = ST('Find a setting: tax, logo, email'); f.setAttribute('aria-label', ST('Find a setting'));
  const q = SET.q.trim().toLowerCase(), hit = t => !!t && (t.toLowerCase().includes(q) || ST(t).toLowerCase().includes(q));
  const html = SETTINGS_PAGES.map(([h, ps]) => {
    const cards = ps.filter(p => present.includes(p[0])).map(([k, n, d, ico, has]) => {
      const inside = q ? has.filter(x => hit(x[0])) : [];
      if(q && !inside.length && !hit(n) && !hit(d)) return '';
      const st = SET.states[k];
      return `<button type="button" class="set-card-b" ${setAttr(k)}${inside.length ? ` data-setfield="${inside[0][1]}"` : ''}><i>${setIco(ico)}</i><span><b>${esc(ST(n))}</b><span>${esc(ST(d))}</span>${
        inside.length ? `<em>${esc(inside.map(x => ST(x[0])).join(', '))}</em>` : st ? `<em class="${st.w === true ? 'is-w' : st.w ? 'is-n' : ''}">${esc(st.t)}</em>` : ''}</span></button>`; }).join('');
    return cards ? `<h2 class="set-gh">${esc(ST(h))}</h2><div class="set-g">${cards}</div>` : ''; }).join('') || `<p class="meta set-none">${esc(ST('Nothing found. Try another word.'))}</p>`;
  const c = box.querySelector('.set-cards'); if(c.dataset.sig !== html){ c.innerHTML = html; c.dataset.sig = html; }
}
// the small line on a card: green = set, amber = missing or broken, grey = off. Every answer comes by itself; a missing answer shows nothing
async function setStates(){
  if(typeof session === 'undefined' || !session || session.role !== 'shop') return;
  const put = (k, t, w) => { if(t) SET.states[k] = { t, w: w || false }; else delete SET.states[k]; if(!document.querySelector('#shop-billing > .set-home.hidden')) uxSettingsTabs(); };
  const n = (c, one, many) => (typeof relayFmt === 'function' ? relayFmt(c === 1 ? one : many, { n: c }) : String(c));
  const quiet = p => Promise.resolve(p).then(r => (r && !r.error ? r : null)).catch(() => null), rpc = f => quiet(sb.rpc(f)).then(r => r && r.data);
  const month = new Date(); month.setDate(month.getDate() - 30);
  await Promise.all([
    quiet(sb.from('organizations').select('logo_path, billing_address, billing_phone, labor_rate, labor_rates, payment_instructions, invoice_terms, tech_cost_rate, billing_status').eq('id', session.orgId).maybeSingle()).then(r => { const o = r && r.data; if(!o) return;
      const gap = !o.logo_path ? 'Logo is missing' : !o.billing_address ? 'Address is missing' : !o.billing_phone ? 'Phone is missing' : ''; put('company', ST(gap || 'All set'), !!gap);
      if(o.labor_rate == null) put('rates', ST('Labor rate is missing'), true); else put('rates', n(1 + (Array.isArray(o.labor_rates) ? o.labor_rates.length : 0), '{n} labor rate', '{n} labor rates'));
      const doc = !o.payment_instructions ? 'How to pay you is missing' : !o.invoice_terms ? 'Terms are missing' : ''; put('style', ST(doc || 'All set'), !!doc);
      put('costs', ST(o.tech_cost_rate == null ? 'Not set' : 'All set'), o.tech_cost_rate == null ? 'off' : false);
      if(o.billing_status === 'comp') put('plan', ST('No charge')); }),
    quiet(sb.from('shop_bays').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('active', true)).then(r => { if(!r) return;
      const l = (typeof relayLocations !== 'undefined' && relayLocations || []).length || 1; put('locations', n(l, '{n} location', '{n} locations') + ', ' + n(r.count || 0, '{n} bay', '{n} bays')); }),
    quiet(sb.from('work_requests').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).gte('created_at', month.toISOString())).then(r => { if(r) put('request', n(r.count || 0, '{n} request in 30 days', '{n} requests in 30 days'), r.count ? false : 'off'); }),
    rpc('mail_account_status').then(d => { if(!d) return; const a = d.account;
      put('email', !a ? ST('Your Relay address') : a.status === 'error' || a.send_error ? ST('Needs to be connected again') : ST('Connected'), !!a && (a.status === 'error' || !!a.send_error)); }),
    rpc('wo_auto_get').then(d => { if(!d || typeof d !== 'object' || typeof WD_RULES === 'undefined') return; const on = WD_RULES.filter(([k]) => d[k] !== false).length; put('status', n(on, '{n} step moves by itself', '{n} steps move by themselves'), on ? false : 'off'); }),
    rpc('standard_jobs_list').then(d => { if(d && Array.isArray(d.jobs)) put('jobs', n(d.jobs.length, '{n} job', '{n} jobs'), d.jobs.length ? false : 'off'); }),
    rpc('get_reminder_settings').then(d => { if(d) put('updates', ST(d.enabled ? 'Payment reminders are on' : 'Payment reminders are off'), d.enabled ? false : 'off'); }),
    rpc('qbo_overview').then(d => { if(d) put('integrations', ST(d.connected ? 'QuickBooks is connected' : 'QuickBooks is not connected'), d.connected ? false : 'off'); }),
    typeof mfaFactors === 'function' ? mfaFactors().then(r => { if(r && r.factors){ const on = r.factors.some(f => f.status === 'verified'); put('safety', ST(on ? 'Two-step sign-in is on' : 'Two-step sign-in is off'), on ? false : 'off'); } }).catch(() => {}) : null,
    document.getElementById('voiceSettings') ? quiet(sb.from('voice_lines').select('managed, active, provision_status')).then(r => { if(!r) return; const on = (r.data || []).some(x => x.managed && x.active !== false && x.provision_status === 'live'); put('phone', ST(on ? 'On' : 'Off'), on ? false : 'off'); }) : null]);
}
// ---------- the Company page: the logo, and the top of an invoice as you type ----------
function setPreview(){
  const v = id => (document.getElementById(id) || {}).value || '', put = (id, t) => { const e = document.getElementById(id); if(e && e.textContent !== t) e.textContent = t; };
  put('setPvName', (document.getElementById('setName') || {}).textContent || ''); put('setPvAddr', v('billingAddress')); put('setPvPhone', v('billingPhone')); put('setPvMail', v('billingEmail'));
  const img = document.getElementById('billingLogoPreview'), pv = document.getElementById('setPvLogo'); if(!img || !pv) return;
  const has = !!img.getAttribute('src') && img.style.display !== 'none'; if(has && pv.src !== img.src) pv.src = img.src;
  pv.classList.toggle('hidden', !has); document.getElementById('setNoLogo').classList.toggle('hidden', has);
  const pick = document.querySelector('.set-pick'), t = ST(has ? 'Change the logo' : 'Choose a logo'); if(pick && pick.textContent !== t) pick.textContent = t;
}
// "Not saved yet" beside Save as soon as something changes on that page (script.js calls setSaid after a save)
function setSaid(part, text, wait){ const b = document.querySelector(`[data-billsave="${part}"]`), n = b && b.parentElement.querySelector('.set-saynote'); if(n){ n.textContent = ST(text); n.classList.toggle('is-wait', !!wait); } }
// open one page from anywhere; field = the box or input to go to
function openSetting(key, field){
  setGoTo(SETTINGS_WAS[key] || key);
  if(typeof goToPanel === 'function') goToPanel('shop-billing');
  uxSettingsTabs(); setShowField(field);
}
function setShowField(id){
  window.scrollTo(0, 0); if(!id) return;
  setTimeout(() => { const e = document.getElementById(id); if(!e || !e.getClientRects().length) return; if(e.scrollIntoView) e.scrollIntoView({ block: 'center' }); if(/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.tagName)) e.focus({ preventScroll: true });
    const m = e.closest('.field') || e; m.classList.add('set-flash'); setTimeout(() => m.classList.remove('set-flash'), 1800); }, 250);
}
// the menu's Settings always opens the home page (runs before the menu's own click)
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-navgroup="settings"]'); if(!b) return;
  setGoTo('home'); SET.q = ''; const f = document.getElementById('setFind'); if(f) f.value = ''; try { localStorage.setItem('relay.nav.settings', 'shop-billing'); } catch(_){}
}, true);
document.addEventListener('click', e => {
  if(!e.target.closest) return;
  if(e.target.closest('.dash-tab[data-target="shop-billing"]')){ uxSettingsTabs(); setStates(); }
  const b = e.target.closest('[data-settab]'); if(!b) return;
  setGoTo(b.dataset.settab);
  const sp = document.getElementById('shop-billing');   // from Integrations: open Settings first
  if(sp && sp.classList.contains('hidden') && typeof goToPanel === 'function') goToPanel('shop-billing');
  uxSettingsTabs(); setShowField(b.dataset.setfield);
});
(function(){
  const panel = document.getElementById('shop-billing'); if(!panel) return;
  const go = (id, to) => { const b = document.getElementById(id); if(b) b.onclick = () => { const t = document.getElementById(to); if(t) t.click(); }; };
  const typed = e => { const b = e.target.closest('.section') && e.target.closest('.section').querySelector('[data-billsave]'); if(b) setSaid(b.dataset.billsave, 'Not saved yet', true); if(e.target.closest('#setCompany')) setPreview(); };
  panel.addEventListener('input', typed); panel.addEventListener('change', typed); panel.addEventListener('click', e => { if(e.target.closest('.fee-del, #billingFeeAdd')) typed(e); });
  go('setNameBtn', 'editCompanyBtn'); go('setPwBtn', 'changePassBtn');
  let q = false; new MutationObserver(() => { if(q) return; q = true; requestAnimationFrame(() => { q = false; uxSettingsTabs(); }); }).observe(panel, { childList: true });
  uxSettingsTabs();
})();
