// ============================================================
// Relay v2.12 — type ANY customer (Douglas, 5 Dec 2026): forms that only offered a list of existing customers now take a typed
// name. While typing, the shop's customers are suggested; a name that is not on the list becomes a new customer when the form
// is saved (the same rule as the New work order form). Used by: New estimate or invoice, Counter sale, the Unit form.
// ============================================================
const CP_T = (s, v) => (typeof relayFmt === 'function' ? relayFmt(s, v) : s);
let CP_CACHE = { at: 0, rows: [] };

// the shop's customers (name, id, tax exempt), kept for a minute
async function relayCustomers(force){
  if(!force && Date.now() - CP_CACHE.at < 60000 && CP_CACHE.rows.length) return CP_CACHE.rows;
  const { data, error } = await sb.from('customers').select('id, company_name, contact_name, tax_exempt, active').eq('org_id', session.orgId).order('company_name').limit(5000);
  if(!error){ CP_CACHE = { at: Date.now(), rows: (data || []).filter(c => c.company_name) }; }
  return CP_CACHE.rows;
}
function relayCustomerMatch(name, rows){
  const n = String(name || '').trim().toLowerCase(); if(!n) return null;
  return (rows || CP_CACHE.rows).find(c => String(c.company_name).trim().toLowerCase() === n) || null;
}
// a text box with suggestions; the hint under it says whether the name is on the list or will be added
function relayCustomerFieldHtml(id, label, value, placeholder){
  return `<div class="field cp-field"><label for="${id}">${esc(label)}</label>
    <input id="${id}" list="${id}List" autocomplete="off" maxlength="120" value="${esc(value || '')}" placeholder="${esc(placeholder || CP_T('Type a name: pick one from the list or add a new one'))}">
    <datalist id="${id}List"></datalist><span class="meta cp-hint" id="${id}Hint" aria-live="polite"></span></div>`;
}
function relayCustomerFieldWire(input, rows, onChange){
  const list = document.getElementById(input.id + 'List'), hint = document.getElementById(input.id + 'Hint');
  if(list) list.innerHTML = rows.filter(c => c.active !== false).map(c => `<option value="${esc(c.company_name)}"></option>`).join('');
  const upd = () => {
    const v = input.value.trim(), m = relayCustomerMatch(v, rows);
    if(hint) hint.textContent = !v ? '' : m ? CP_T('On your customer list') : CP_T('New customer: Relay adds "{n}" when you save', { n: v });
    if(hint) hint.classList.toggle('cp-new', !!v && !m);
    if(onChange) onChange(m, v);
  };
  input.addEventListener('input', upd); input.addEventListener('change', upd); upd();
}
// the customer by name: the one on the list, or a new one
async function relayFindOrMakeCustomer(name){
  name = String(name || '').trim(); if(!name) return { customerId: null };
  const rows = await relayCustomers(); const m = relayCustomerMatch(name, rows);
  if(m) return { customerId: m.id, customer: m };
  const look = await sb.from('customers').select('id, company_name, tax_exempt').eq('org_id', session.orgId).ilike('company_name', typeof ilikeExact === 'function' ? ilikeExact(name) : name).limit(1);
  if(look.error) return { error: CP_T('Could not look up the customer: {e}', { e: look.error.message }) };
  const hit = (look.data || []).find(c => String(c.company_name || '').trim().toLowerCase() === name.toLowerCase());   // the same name, not just a similar one
  if(hit) return { customerId: hit.id, customer: hit };
  const ins = await sb.from('customers').insert([{ org_id: session.orgId, company_name: name }]).select('id, company_name').single();
  if(ins.error) return { error: CP_T('Could not save the customer: {e}', { e: ins.error.message }) };
  CP_CACHE.at = 0;
  if(typeof recordsCustomers !== 'undefined' && Array.isArray(recordsCustomers)) recordsCustomers.push({ id: ins.data.id, company_name: name, active: true });
  return { customerId: ins.data.id, customer: ins.data, created: true };
}
// the unit by number for that customer: an existing one, or a new one (never one that belongs to another customer)
async function relayFindOrMakeUnit(customerId, unitNumber){
  unitNumber = String(unitNumber || '').trim(); if(!unitNumber) return { unitId: null };
  const u = await sb.from('units').select('id, customer_id, unit_number').eq('org_id', session.orgId).ilike('unit_number', typeof ilikeExact === 'function' ? ilikeExact(unitNumber) : unitNumber).limit(1);
  if(u.error) return { error: CP_T('Could not look up the unit: {e}', { e: u.error.message }) };
  const unit = (u.data || []).find(x => String(x.unit_number || '').trim().toLowerCase() === unitNumber.toLowerCase());
  if(unit){
    if(unit.customer_id && customerId && unit.customer_id !== customerId) return { error: CP_T('Unit "{u}" is already on file for a different customer. Check the unit number, or move the unit on the Units page.', { u: unitNumber }) };
    if(!unit.customer_id && customerId) await sb.from('units').update({ customer_id: customerId }).eq('id', unit.id);
    return { unitId: unit.id };
  }
  const ins = await sb.from('units').insert([{ org_id: session.orgId, customer_id: customerId, unit_number: unitNumber, unit_type: 'other' }]).select('id').single();
  if(ins.error) return { error: CP_T('Could not save the unit: {e}', { e: ins.error.message }) };
  return { unitId: ins.data.id, created: true };
}
// a customer's units, for the unit suggestions
async function relayUnitsOf(customerId){
  if(!customerId) return [];
  const { data } = await sb.from('units').select('id, unit_number, make, model').eq('customer_id', customerId).order('unit_number').limit(500);
  return data || [];
}
