// ============================================================
// RelayFleet — in-app PDF viewer. A sheet over the app (the app behind it
// blurred), pages drawn with PDF.js so it works inside the iPhone Home
// Screen app too (no new tabs there). Print, Share (incl. Print / Save to Files),
// Download, Close.
// ============================================================
const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let pdfViewState = null;

function loadPdfJs(){
  if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = PDFJS_URL;
    s.onload = () => { if(window.pdfjsLib){ window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; res(window.pdfjsLib); } else rej(new Error('PDF reader missing')); };
    s.onerror = () => rej(new Error('Could not load the PDF reader'));
    document.head.appendChild(s);
  });
}
function pdfSheet(){
  let o = document.getElementById('pdfSheet');
  if(o) return o;
  document.body.insertAdjacentHTML('beforeend', `<div id="pdfSheet" class="pdf-overlay hidden" role="dialog" aria-modal="true" aria-label="PDF">
    <div class="pdf-card">
      <div class="pdf-head"><b id="pdfTitle">Document</b><span class="meta" id="pdfPages"></span>
        <div class="pdf-actions"><button type="button" class="ghost-btn hidden" id="pdfPrint">Print</button><button type="button" class="ghost-btn hidden" id="pdfShare">Share</button><a class="ghost-btn hidden" id="pdfDownload" download>Download</a><button type="button" class="pdf-close" id="pdfClose" aria-label="Close">×</button></div></div>
      <div class="pdf-body" id="pdfBody"></div>
    </div></div>`);
  o = document.getElementById('pdfSheet');
  o.addEventListener('click', (e) => { if(e.target === o) closePdfViewer(); });
  document.getElementById('pdfClose').onclick = closePdfViewer;
  document.addEventListener('keydown', (e) => { if(e.key === 'Escape' && !o.classList.contains('hidden')) closePdfViewer(); });
  return o;
}
function closePdfViewer(){
  const o = document.getElementById('pdfSheet'); if(!o) return;
  o.classList.add('hidden'); o.classList.remove('open');
  document.body.classList.remove('pdf-open');
  if(pdfViewState && pdfViewState.url) URL.revokeObjectURL(pdfViewState.url);
  pdfViewState = null;
  document.getElementById('pdfBody').innerHTML = '';
}
async function showPdfInApp(blob, title, fileName){
  const o = pdfSheet();
  const body = document.getElementById('pdfBody');
  document.getElementById('pdfTitle').textContent = title || 'Document';
  document.getElementById('pdfPages').textContent = '';
  o.classList.remove('hidden'); requestAnimationFrame(() => o.classList.add('open'));
  document.body.classList.add('pdf-open');
  const url = URL.createObjectURL(blob);
  pdfViewState = { url, blob, fileName };
  // Share (phones: Messages, Mail, Print, Save to Files) — or Download (computers)
  const file = typeof File === 'function' ? new File([blob], fileName, { type:'application/pdf' }) : null;
  const canShare = !!(file && navigator.canShare && navigator.canShare({ files:[file] }));
  const sh = document.getElementById('pdfShare'), dl = document.getElementById('pdfDownload');
  sh.classList.toggle('hidden', !canShare); dl.classList.toggle('hidden', canShare);
  dl.href = url; dl.download = fileName;
  sh.onclick = async () => { try { await navigator.share({ files:[file], title: title || fileName }); } catch(_){} };
  const pr = document.getElementById('pdfPrint');
  if(pr){ pr.classList.toggle('hidden', typeof printPdfBlob !== 'function'); pr.onclick = () => printPdfBlob(blob, fileName); }
  body.innerHTML = '<div class="pdf-wait"><div class="scan-spin"></div>Opening…</div>';
  try {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    if(!pdfViewState || pdfViewState.url !== url) return;            // closed while loading
    body.innerHTML = '';
    document.getElementById('pdfPages').textContent = doc.numPages + ' page' + (doc.numPages === 1 ? '' : 's');
    const width = Math.min(body.clientWidth || 800, 900) - 16;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    for(let n = 1; n <= doc.numPages; n++){
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (width / base.width) * ratio });
      const c = document.createElement('canvas'); c.className = 'pdf-page'; c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      c.style.width = Math.floor(vp.width / ratio) + 'px'; c.setAttribute('aria-label', 'Page ' + n);
      body.appendChild(c);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      if(!pdfViewState || pdfViewState.url !== url) return;
    }
  } catch(e){
    // Fallback: the browser's own viewer inside the sheet (works on computers)
    body.innerHTML = `<iframe class="pdf-frame" src="${url}" title="${esc(title || 'PDF')}"></iframe><p class="meta pdf-note">If the document doesn't show, use ${canShare ? 'Share' : 'Download'}.</p>`;
  }
}
// Every "View PDF" / "PDF" button in Relay goes through this.
async function viewInvoicePdfInApp(invoiceId){
  const o = pdfSheet(); const body = document.getElementById('pdfBody');
  o.classList.remove('hidden'); requestAnimationFrame(() => o.classList.add('open')); document.body.classList.add('pdf-open');
  document.getElementById('pdfTitle').textContent = 'Loading…'; document.getElementById('pdfPages').textContent = '';
  ['pdfShare','pdfDownload','pdfPrint'].forEach(id => document.getElementById(id).classList.add('hidden'));
  body.innerHTML = '<div class="pdf-wait"><div class="scan-spin"></div>Getting the PDF…</div>';
  const fail = (msg) => { body.innerHTML = `<div class="pdf-wait"><b>Couldn't open the PDF</b><span class="form-error">${esc(msg)}</span></div>`; document.getElementById('pdfTitle').textContent = 'PDF'; };
  try {
    const { data: { session: s } } = await sb.auth.getSession();
    if(!s) return fail('Your session expired. Refresh and sign in again.');
    const [res, meta] = await Promise.all([
      fetch(`${SUPABASE_URL}/functions/v1/get-invoice-pdf?invoiceId=${invoiceId}`, { headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_KEY } }),
      sb.from('invoices').select('id, kind, doc_number').eq('id', invoiceId).maybeSingle()]);
    if(!res.ok){ const b = await res.json().catch(() => ({})); return fail(b.error || res.statusText || 'The PDF could not be made.'); }
    const blob = await res.blob();
    const d = (meta && meta.data) || { id: invoiceId };
    const label = (d.kind === 'estimate' ? 'Estimate ' : 'Invoice ') + (d.doc_number || '#' + invoiceId);
    await showPdfInApp(blob, label, (d.doc_number || ((d.kind || 'invoice') + '-' + invoiceId)) + '.pdf');
  } catch(e){ fail(e.message || String(e)); }
}

// v2.60 (Send with the paper on the left): the same PDF, fetched and drawn into any box (the Send window's left side)
async function fetchInvoicePdfBlob(invoiceId){
  const { data: { session: s } } = await sb.auth.getSession();
  if(!s) throw new Error('Your session expired. Refresh and sign in again.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/get-invoice-pdf?invoiceId=${invoiceId}`, { headers: { Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_KEY } });
  if(!res.ok){ const b = await res.json().catch(() => ({})); throw new Error(b.error || res.statusText || 'The PDF could not be made.'); }
  return res.blob();
}
async function renderPdfInto(box, blob, isCurrent){
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  if(isCurrent && !isCurrent()) return 0;
  box.innerHTML = '';
  const width = Math.max(280, Math.min(box.clientWidth || 600, 1000) - 16), ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  for(let n = 1; n <= doc.numPages; n++){
    const page = await doc.getPage(n), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (width / base.width) * ratio });
    const c = document.createElement('canvas'); c.className = 'pdf-page'; c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    c.style.width = Math.floor(vp.width / ratio) + 'px'; c.setAttribute('aria-label', 'Page ' + n);
    box.appendChild(c);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if(isCurrent && !isCurrent()) return n;
  }
  return doc.numPages;
}

// v2.66: small pictures for Print, PDF, Send ... (the old signs ⎙ ⤓ were tiny in Safari)
const RELAY_IC = { print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/>', down: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>', send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  full: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', sync: '<path d="M20 11a8 8 0 0 0-14.5-4L3 9M3 4v5h5M4 13a8 8 0 0 0 14.5 4L21 15M21 20v-5h-5"/>', pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', page: '<path d="M6 2h9l5 5v15H6zM14 2v6h6"/>' };
function relayIc(k){ return `<svg class="r-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RELAY_IC[k] || ''}</svg>`; }
