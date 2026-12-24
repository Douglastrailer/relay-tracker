// ============================================================
// RelayFleet — v2: the Trash (migration 0082).
// Everything a shop deletes goes here first, like the Trash on a Mac: work orders, estimates, invoices, payments, expenses,
// contacts, and what was only switched off (customers, units, parts, cancelled work orders, standard jobs, maintenance
// schedules, unit documents). Each item says what it is, who deleted it and when, with "Put back". Kept 90 days, then
// erased by itself. Sent invoices and estimates, and payments, are never erased. Owner: Delete forever / Empty Trash.
// Office staff can put things back but not erase.
// ============================================================
const TR = { kind: '', q: '', rows: [], seq: 0 };
const TR_KINDS = [['', 'Everything'], ['work_order', 'Work orders'], ['estimate', 'Estimates'], ['invoice', 'Invoices'], ['payment', 'Payments'],
  ['customer', 'Customers'], ['unit', 'Units'], ['part', 'Parts'], ['expense', 'Expenses'], ['contact', 'Contacts'],
  ['standard_job', 'Standard jobs'], ['schedule', 'Maintenance schedules'], ['document', 'Unit documents']];
const TR_NAME = { work_order: 'Work order', estimate: 'Estimate', invoice: 'Invoice', payment: 'Payment', customer: 'Customer', unit: 'Unit', part: 'Part',
  expense: 'Expense', contact: 'Contact', standard_job: 'Standard job', schedule: 'Maintenance schedule', document: 'Unit document' };
function trCan(){ return !!session && session.role === 'shop'; }
function trOwner(){ return trCan() && (session.staffRole || 'owner') === 'owner'; }
function trRoot(){ return document.getElementById('trashRoot'); }
function trKindsShown(){
  return TR_KINDS.filter(([k]) => (k !== 'expense' || trOwner()) && (!['estimate', 'invoice', 'payment'].includes(k) || typeof can !== 'function' || can('billing')));
}
function trWhen(t){ return t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''; }
function trDaysLeft(t){ return Math.max(0, 90 - Math.floor((Date.now() - new Date(t).getTime()) / 86400000)); }
function trMsg(e){ return (typeof friendlyError === 'function' ? friendlyError(e).message : (e && e.message)) || 'Something went wrong.'; }
function trErr(m){ const el = document.getElementById('trErr'); if(el) el.textContent = m || ''; }

async function trInit(){
  const root = trRoot(); if(!root) return;
  if(!trCan()){ root.innerHTML = '<p class="meta">The Trash is for the shop owner and office staff.</p>'; return; }
  root.innerHTML = `<div class="section-head"><h2>Trash</h2>${trOwner() ? '<button type="button" class="ghost-btn" id="trEmpty">Empty Trash</button>' : ''}</div>
    <p class="meta">Anything you delete is kept here for 90 days, then erased. Sent invoices and estimates, and payments, are never erased.</p>
    <div class="tr-tools"><input type="search" id="trSearch" placeholder="Search the Trash" value="${esc(TR.q)}" aria-label="Search the Trash">
      <select id="trKind" aria-label="Show">${trKindsShown().map(([k, l]) => `<option value="${k}"${TR.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <p class="form-error" id="trErr"></p>
    <div id="trList" class="rec-list">${typeof skelRows === 'function' ? skelRows(4) : ''}</div>`;
  let t = null;
  document.getElementById('trSearch').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { TR.q = e.target.value.trim(); trLoad(); }, 300); };
  document.getElementById('trKind').onchange = (e) => { TR.kind = e.target.value; trLoad(); };
  const em = document.getElementById('trEmpty'); if(em) em.onclick = trEmptyAll;
  trLoad();
}

async function trLoad(){
  const list = document.getElementById('trList'); if(!list) return;
  const mine = ++TR.seq;
  const { data, error } = await sb.rpc('trash_list', { p_kind: TR.kind || null, p_q: TR.q || null });
  if(mine !== TR.seq || !document.getElementById('trList')) return;
  if(error){ list.innerHTML = `<p class="form-error">${esc(trMsg(error))}</p>`; return; }
  TR.rows = Array.isArray(data) ? data : [];
  const em = document.getElementById('trEmpty'); if(em) em.disabled = !TR.rows.length;
  if(!TR.rows.length){
    list.innerHTML = `<div class="empty-note">${TR.q || TR.kind ? 'Nothing in the Trash matches.' : 'The Trash is empty.'}</div>`; return;
  }
  list.innerHTML = TR.rows.map(r => {
    const by = r.deleted_by ? relayFmt('Deleted by {name}', { name: r.deleted_by }) : 'Deleted';
    const tail = r.protected ? 'Never erased: it was sent or paid.' : relayFmt(trDaysLeft(r.deleted_at) === 1 ? 'Erased in {n} day' : 'Erased in {n} days', { n: trDaysLeft(r.deleted_at) });
    return `<div class="rec-row-static tr-row" data-ref="${esc(r.ref)}">
      <div class="rec-main"><span class="tr-kind">${esc(TR_NAME[r.kind] || r.kind)}</span><b>${esc(r.label || '')}</b>
        ${r.detail ? `<div class="meta">${esc(r.detail)}</div>` : ''}
        <div class="meta tr-when">${esc(by)} · ${esc(trWhen(r.deleted_at))} · ${esc(tail)}</div></div>
      <div class="tr-actions"><button type="button" class="text-btn" data-trput="${esc(r.ref)}">Put back</button>
        ${trOwner() && !r.protected ? `<button type="button" class="text-btn tr-danger" data-trdel="${esc(r.ref)}">Delete forever</button>` : ''}</div></div>`;
  }).join('');
  list.querySelectorAll('[data-trput]').forEach(b => b.onclick = () => trPutBack(b.dataset.trput, b));
  list.querySelectorAll('[data-trdel]').forEach(b => b.onclick = () => trDelete(b.dataset.trdel, b));
}

async function trPutBack(ref, btn){
  trErr(''); if(btn) btn.disabled = true;
  const item = TR.rows.find(r => r.ref === ref) || {};
  const { data, error } = await sb.rpc('restore_trash', { p_ref: ref });
  if(error){ trErr(trMsg(error)); if(btn) btn.disabled = false; return; }
  const skipped = data && Number(data.skipped) || 0;
  if(typeof recordsToast === 'function') recordsToast(relayFmt('{name} put back', { name: item.label || 'It' }) + (skipped ? ' · ' + relayFmt(skipped === 1 ? '{n} small detail could not be restored' : '{n} small details could not be restored', { n: skipped }) : ''));
  await trLoad();
  if(typeof refreshCurrentView === 'function') try { refreshCurrentView(); } catch(_){}
  if(typeof refreshCustomersPage === 'function' && item.kind === 'customer') try { refreshCustomersPage(); } catch(_){}
  if(typeof refreshInventoryV2 === 'function' && item.kind === 'part') try { refreshInventoryV2(); } catch(_){}
}

async function trDelete(ref, btn){
  trErr('');
  const item = TR.rows.find(r => r.ref === ref) || {};
  if(!(await relayConfirm({ title: 'Delete forever', message: item.soft
      ? 'Remove this from the Trash? It stays in your records (other work uses it) but will no longer be listed here.'
      : 'Delete this forever? It cannot be put back after this.', confirmText: 'Delete forever', danger: true }))) return;
  if(btn) btn.disabled = true;
  const { error } = await sb.rpc('erase_trash', { p_ref: ref });
  if(error){ trErr(trMsg(error)); if(btn) btn.disabled = false; return; }
  if(typeof recordsToast === 'function') recordsToast('Deleted forever');
  trLoad();
}

async function trEmptyAll(){
  trErr('');
  if(!(await relayConfirm({ title: 'Empty Trash', message: 'Delete everything in the Trash forever? Sent invoices and estimates, and payments, stay (they are never erased). The rest cannot be put back after this.', confirmText: 'Empty Trash', danger: true }))) return;
  const { data, error } = await sb.rpc('empty_trash');
  if(error){ trErr(trMsg(error)); return; }
  const kept = data && Number(data.kept) || 0;
  if(typeof recordsToast === 'function') recordsToast(kept ? relayFmt(kept === 1 ? 'Trash emptied. {n} item stays: it was sent or paid.' : 'Trash emptied. {n} items stay: they were sent or paid.', { n: kept }) : 'Trash emptied');
  trLoad();
}

document.addEventListener('click', (e) => { if(e.target.closest && e.target.closest('.dash-tab[data-target="shop-trash"]')) setTimeout(() => trInit(), 0); });
