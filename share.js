// ============================================================
// RelayFleet — Share (v2.77): the shop's request page as a QR code, a link to copy or send, and three prints.
// Each print has its own tag in its link (&via=wall|truck|card, migration 0126), so the shop sees which print brings requests.
// ============================================================
const SH = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
const SH_VIA = { wall: 'Shop wall', truck: 'Truck sticker', card: 'Business card' };
const shIco = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SH_ICO = { qr: shIco('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2"/>'),
  wall: shIco('<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>'), truck: shIco('<path d="M2 6h12v10H2zM14 10h4l4 3v3h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'), card: shIco('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>') };

function shareUrl(via){
  const loc = typeof currentLocationId === 'function' ? currentLocationId() : null;
  return `${location.origin}/?request=${session.orgId}${loc ? '&loc=' + loc : ''}${via ? '&via=' + via : ''}`;
}
// the name and phone the customer knows: the location's own when the shop has several
async function shareShop(){
  const l = typeof chosenLocation === 'function' ? chosenLocation() : null, o = typeof pgOrg === 'function' ? await pgOrg() : {};
  return { name: (l && l.display_name) || o.name || session.orgName || '', phone: (l && l.phone) || o.billing_phone || '' };
}
async function shareCounts(box){
  const r = await Promise.all(Object.keys(SH_VIA).map(k => sb.from('work_requests').select('id', { count: 'exact', head: true }).eq('org_id', session.orgId).eq('via', k)));
  Object.keys(SH_VIA).forEach((k, i) => { const e = box.querySelector(`[data-shn="${k}"]`), n = r[i].count; if(e && !r[i].error && n) e.textContent = SH(n === 1 ? '{n} request so far' : '{n} requests so far', { n }); });
}
function renderShare(panel){
  const url = shareUrl(), mail = typeof ibCan !== 'function' || ibCan();
  panel.innerHTML = `<div class="sh-top"><div class="sh-qr" id="shQr" role="img" aria-label="${esc(SH('QR code of your request page'))}"></div><div class="sh-t"><h3>${esc(SH('Your request page'))}</h3>
      <p>${esc(SH('Customers scan it and tell you what the truck needs. It lands in Requests.'))}</p><input id="shUrl" readonly value="${esc(url)}" aria-label="${esc(SH('Your request link'))}">
      <div class="sh-btns"><button type="button" class="ghost-btn" id="shCopy">${esc(SH('Copy link'))}</button><button type="button" class="ghost-btn" id="shSee">${esc(SH('See it'))}</button></div></div></div>
    <form class="sh-sec" id="shForm" novalidate><b>${esc(SH('Send it to a customer'))}</b><div class="sh-send"><input id="shTo" autocomplete="off" placeholder="${esc(SH(mail ? 'Phone or email' : 'Phone'))}" aria-label="${esc(SH(mail ? 'Phone or email' : 'Phone'))}"><button type="submit" class="btn-primary" id="shSend">${esc(SH('Send'))}</button></div>
      <p class="sh-msg" id="shMsg" role="status"></p></form>
    <div class="sh-sec"><b>${esc(SH('Print it'))}</b><div class="sh-prints">${[['wall', 'Full page poster'], ['truck', '4 stickers on a page'], ['card', '10 cards on a page']].map(([k, s]) => `<button type="button" class="sh-print" data-shprint="${k}">${SH_ICO[k]}<b>${esc(SH(SH_VIA[k]))}</b><span>${esc(SH(s))}</span><em data-shn="${k}"></em></button>`).join('')}</div></div>`;
  const $ = x => panel.querySelector(x), msg = (t, bad) => { const m = $('#shMsg'); if(m){ m.textContent = t; m.classList.toggle('is-bad', !!bad); } };
  fcLoadQr().then(lib => { const q = $('#shQr'); if(q) q.innerHTML = fcQrSvg(lib, url); }).catch(e => { const q = $('#shQr'); if(q) q.textContent = SH(e.message); });
  shareCounts(panel).catch(() => {});
  $('#shCopy').onclick = async () => { const b = $('#shCopy'); try { await navigator.clipboard.writeText(url); b.textContent = SH('Copied!'); setTimeout(() => { b.textContent = SH('Copy link'); }, 1800); } catch(_){ $('#shUrl').focus(); $('#shUrl').select(); } };
  $('#shSee').onclick = () => window.open(url, '_blank', 'noopener');
  panel.querySelectorAll('[data-shprint]').forEach(b => b.onclick = () => sharePrint(b.dataset.shprint));
  $('#shForm').onsubmit = async e => {
    e.preventDefault(); msg('');
    const to = $('#shTo').value.trim();
    if(!to.includes('@')){
      if(to.replace(/\D/g, '').length < 7){ msg(SH(mail ? 'Enter a phone number or an email address.' : 'Enter a phone number.'), true); return; }
      const shop = await shareShop();
      shareSms('sms:' + encodeURIComponent(to) + '?&body=' + encodeURIComponent(`${shop.name}: tell us what your truck needs here: ${url}`));
      msg(SH('Your Messages app opens with the text ready. Press Send there.')); return;
    }
    if(!mail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){ msg(SH(mail ? 'Enter an email address.' : 'Enter a phone number.'), true); return; }
    const b = $('#shSend'); b.disabled = true;
    const shop = await shareShop();
    const { data: conv, error } = await sb.rpc('inbox_start', { p_email: to, p_name: null });
    let bad = error ? friendlyError(error).message : '';
    if(!bad){ const { data, error: e2 } = await sb.functions.invoke('inbox-send', { body: { conversationId: Number(conv), subject: `Request service from ${shop.name}`, files: [],
      body: `Hello,\n\nWhen a truck or trailer needs work, tell us here:\n${url}\n\nIt takes a minute and needs no account. We will get back to you.\n\n${[shop.name, shop.phone].filter(Boolean).join('\n')}` } });
      bad = e2 ? (e2.message || String(e2)) : (data && data.error) || ''; }
    b.disabled = false; if(bad){ msg(bad, true); return; }
    $('#shTo').value = ''; msg(SH('Emailed to {e}', { e: to }));
  };
}
function shareSms(u){ location.href = u; }   // its own function, so the tests can watch it

// Prints, like the text and the email above, are for the shop's customers: always in English, whatever language the office uses.
const SH_CSS = `<style>@page{size:letter;margin:0}
@media print{body.printing-doc{padding:0 !important;margin:0 !important} html[data-design] body.in-app.printing-doc::before{display:none !important}}
.shp, .shp *{box-sizing:border-box;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact} .shp{width:8.5in;height:10.9in;overflow:hidden;font-family:Bricolage,'Plus Jakarta Sans',Arial,sans-serif;color:#0F1F26;background:#fff} .shp svg{display:block;width:100%;height:100%}
.shp-wall{display:flex;flex-direction:column} .shp-h{background:#0D5C6E;color:#fff;padding:.6in .7in .55in} .shp-h b{display:block;font-size:22pt;line-height:1.2} .shp-wall h1{font-size:56pt;line-height:1.02;font-weight:800;margin-top:.14in;letter-spacing:-.01em;color:#fff}
.shp-m{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.28in} .shp-m i{display:block;width:3.6in;height:3.6in} .shp-wall ol{padding-left:.4in;font-size:20pt;line-height:1.45;font-weight:600} .shp-f{margin:0 .7in;padding:.3in 0 .5in;border-top:3px solid #0D5C6E;font-size:26pt;font-weight:800}
.shp-truck{padding:.35in .2in;display:grid;grid-template-columns:4in 4in;grid-auto-rows:4in;gap:.1in;align-content:start} .shp-truck div{background:#0D5C6E;color:#fff;border-radius:.3in;padding:.25in;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center}
.shp-truck b{font-size:20pt;line-height:1.1} .shp-truck i{display:block;width:2.3in;height:2.3in;padding:.14in;background:#fff;border-radius:.12in} .shp-truck span{font-size:15pt;font-weight:700;line-height:1.15;overflow-wrap:anywhere}
.shp-card{padding:.5in .75in;display:grid;grid-template-columns:3.5in 3.5in;grid-auto-rows:2in;align-content:start} .shp-card div{border:1px dashed #C9D3D8;padding:.2in;display:flex;gap:.18in;align-items:center} .shp-card i{display:block;flex:none;width:1.3in;height:1.3in} .shp-card p{min-width:0;overflow-wrap:anywhere;font-size:9.5pt;line-height:1.3;font-weight:600} .shp-card b{display:block;font-size:13pt;line-height:1.1;margin-bottom:.07in}</style>`;
function shareSheet(kind, shop, svg){
  const n = esc(shop.name), p = esc(shop.phone);
  if(kind === 'wall') return SH_CSS + `<div class="shp shp-wall" data-no-i18n><div class="shp-h"><b>${n}</b><h1>Truck needs work?<br>Scan here.</h1></div><div class="shp-m"><i>${svg}</i><ol><li>Point your phone camera at the code</li><li>Tell us what is wrong</li><li>We get back to you</li></ol></div>${p ? `<div class="shp-f">Or call ${p}</div>` : ''}</div>`;
  if(kind === 'truck') return SH_CSS + `<div class="shp shp-truck" data-no-i18n>${`<div><b>Need a repair? Scan.</b><i>${svg}</i><span>${n}${p ? '<br>' + p : ''}</span></div>`.repeat(4)}</div>`;
  return SH_CSS + `<div class="shp shp-card" data-no-i18n>${`<div><i>${svg}</i><p><b>Scan to ask for service</b>${n}${p ? '<br>' + p : ''}</p></div>`.repeat(10)}</div>`;
}
async function sharePrint(kind){
  try { const [lib, shop] = await Promise.all([fcLoadQr(), shareShop()]); printHtml(shareSheet(kind, shop, fcQrSvg(lib, shareUrl(kind))), 'QR code: ' + SH_VIA[kind]); }
  catch(e){ relayFail(e, SH('Could not make the QR code')); }
}
