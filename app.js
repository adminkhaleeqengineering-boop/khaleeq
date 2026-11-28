/* Khaleeq Engineering business app
 * Quotes, estimates, invoices, sales, purchases, customer & dealer khata,
 * and an engineer calculator. Data is saved in this browser (localStorage).
 */
'use strict';

const KEY = 'khaleeq-db-v1';
const SESSION_KEY = 'khaleeq-role';

const DEFAULT_DB = {
  settings: {
    company: 'Khaleeq Engineering',
    address: '',
    phone: '',
    email: '',
    ntn: '',
    taxPct: 0,
    terms: 'Prices valid for 15 days.\nPayment due within 30 days of invoice.',
    pins: { admin: '1234', office: '1111', engineer: '2222' },
  },
  parties: [],   // {id, type:'customer'|'dealer', name, phone, address, opening}
  docs: [],      // {id, kind, no, date, partyId, items:[{desc,qty,unit,rate}], discount, taxPct, paid, notes}
  entries: [],   // {id, partyId, date, kind:'pay'|'charge', amount, note}
  counters: {},
};

const ROLES = {
  admin:    { label: 'Admin' },
  office:   { label: 'Office / Accounts' },
  engineer: { label: 'Engineer' },
};

const KINDS = {
  quote:    { label: 'Quotation', plural: 'Quotations', prefix: 'QT',  party: 'customer', ledger: false },
  estimate: { label: 'Estimate',  plural: 'Estimates',  prefix: 'EST', party: 'customer', ledger: false },
  invoice:  { label: 'Invoice',   plural: 'Invoices',   prefix: 'INV', party: 'customer', ledger: true },
  sale:     { label: 'Sale',      plural: 'Sales',      prefix: 'SL',  party: 'customer', ledger: true },
  purchase: { label: 'Purchase',  plural: 'Purchases',  prefix: 'PUR', party: 'dealer',   ledger: true },
};

const BIZ = ['admin', 'office'];
const NAV = [
  { href: '#/dash',              label: 'Dashboard',           roles: BIZ },
  { href: '#/list/quote',        label: 'Quotations',          roles: BIZ },
  { href: '#/list/estimate',     label: 'Estimates',           roles: BIZ },
  { href: '#/list/invoice',      label: 'Invoices',            roles: BIZ },
  { href: '#/list/sale',         label: 'Sales',               roles: BIZ },
  { href: '#/list/purchase',     label: 'Purchases',           roles: BIZ },
  { href: '#/parties/customer',  label: 'Customer Khata',      roles: BIZ },
  { href: '#/parties/dealer',    label: 'Dealer Khata',        roles: BIZ },
  { href: '#/calc',              label: 'Engineer Calculator', roles: ['admin', 'engineer'] },
  { href: '#/settings',          label: 'Settings & Backup',   roles: ['admin'] },
];

/* ---------- Storage ---------- */
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_DB), ...d,
        settings: { ...DEFAULT_DB.settings, ...(d.settings || {}),
          pins: { ...DEFAULT_DB.settings.pins, ...((d.settings || {}).pins || {}) } },
      };
    }
  } catch (e) { /* ignore and use defaults */ }
  return structuredClone(DEFAULT_DB);
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { alert('Could not save data on this device. Please make a backup from Settings.'); }
}
let role = null;
try { role = sessionStorage.getItem(SESSION_KEY); } catch (e) { role = null; }

/* ---------- Helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date().toISOString().slice(0, 10);
const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (n) => 'Rs ' + (Math.round(num(n) * 100) / 100).toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmt = (n, d = 2) => (Math.round(num(n) * 10 ** d) / 10 ** d).toLocaleString('en-PK', { maximumFractionDigits: d });
const fdate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}-${m}-${y}`; };
const party = (id) => db.parties.find((p) => p.id === id);
const can = (roles) => roles.includes(role);

function nextNo(kind) {
  db.counters[kind] = (db.counters[kind] || 0) + 1;
  return `${KINDS[kind].prefix}-${String(db.counters[kind]).padStart(4, '0')}`;
}

function docTotals(d) {
  const sub = (d.items || []).reduce((s, it) => s + num(it.qty) * num(it.rate), 0);
  const discount = num(d.discount);
  const tax = (sub - discount) * num(d.taxPct) / 100;
  const total = sub - discount + tax;
  const paid = num(d.paid);
  return { sub, discount, tax, total, paid, due: total - paid };
}

/* Ledger: for a customer, balance = what they owe us (receivable).
 * For a dealer, balance = what we owe them (payable). */
function ledger(p) {
  const rows = [];
  const isCust = p.type === 'customer';
  if (num(p.opening)) {
    rows.push({ date: '', desc: 'Opening balance', dr: isCust ? num(p.opening) : 0, cr: isCust ? 0 : num(p.opening) });
  }
  db.docs.filter((d) => d.partyId === p.id && KINDS[d.kind].ledger).forEach((d) => {
    const t = docTotals(d);
    const label = `${KINDS[d.kind].label} ${d.no}`;
    if (isCust) {
      rows.push({ date: d.date, desc: label, dr: t.total, cr: 0, link: `#/doc/view/${d.id}` });
      if (t.paid) rows.push({ date: d.date, desc: `Received with ${d.no}`, dr: 0, cr: t.paid, link: `#/doc/view/${d.id}` });
    } else {
      rows.push({ date: d.date, desc: label, dr: 0, cr: t.total, link: `#/doc/view/${d.id}` });
      if (t.paid) rows.push({ date: d.date, desc: `Paid with ${d.no}`, dr: t.paid, cr: 0, link: `#/doc/view/${d.id}` });
    }
  });
  db.entries.filter((e) => e.partyId === p.id).forEach((e) => {
    const amt = num(e.amount);
    const isPay = e.kind === 'pay';
    const desc = (isCust ? (isPay ? 'Payment received' : 'Amount charged') : (isPay ? 'Payment made' : 'Amount charged'))
      + (e.note ? ` – ${e.note}` : '');
    // customer: pay = credit, charge = debit. dealer: pay = debit, charge = credit.
    const dr = isCust ? (isPay ? 0 : amt) : (isPay ? amt : 0);
    const cr = isCust ? (isPay ? amt : 0) : (isPay ? 0 : amt);
    rows.push({ date: e.date, desc, dr, cr, entryId: e.id });
  });
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let bal = 0;
  rows.forEach((r) => { bal += isCust ? r.dr - r.cr : r.cr - r.dr; r.bal = bal; });
  return { rows, balance: bal };
}

/* ---------- App shell ---------- */
function render() {
  const app = $('#app');
  if (!role || !ROLES[role]) { app.innerHTML = loginView(); bindLogin(); return; }

  const hash = location.hash || '';
  const allowed = NAV.filter((n) => can(n.roles));
  if (!hash || hash === '#/' ) { location.hash = allowed[0].href; return; }

  const parts = hash.replace(/^#\//, '').split('/');
  let html = '';
  try {
    html = route(parts);
  } catch (e) {
    console.error(e);
    html = `<div class="card">Something went wrong: ${h(e.message)}</div>`;
  }

  app.innerHTML = `
    <div class="topbar">
      <button class="menu-btn small" onclick="toggleMenu()" aria-label="Menu">☰</button>
      <div class="title">${h(db.settings.company)}</div>
      <div class="who">${h(ROLES[role].label)}</div>
      <button class="small" onclick="logout()">Log out</button>
    </div>
    <div class="shell">
      <nav class="side" id="side">
        ${allowed.map((n) => `<a href="${n.href}" class="${hash.startsWith(n.href) || (n.href === '#/list/' + (parts[2] || '') ) ? 'active' : ''}" onclick="closeMenu()">${n.label}</a>`).join('')}
      </nav>
      <main id="main">${html}</main>
    </div>`;
  afterRender(parts);
  window.scrollTo(0, 0);
}

function denied() { return `<div class="card">You do not have access to this page.</div>`; }

function route(p) {
  const [page, a, b] = p;
  switch (page) {
    case 'dash':     return can(BIZ) ? dashView() : denied();
    case 'list':     return can(BIZ) && KINDS[a] ? listView(a) : denied();
    case 'doc':      return can(BIZ) ? (a === 'view' ? docView(b) : docEdit(a, b)) : denied();
    case 'parties':  return can(BIZ) ? partiesView(a) : denied();
    case 'party':    return can(BIZ) ? partyView(a) : denied();
    case 'calc':     return can(['admin', 'engineer']) ? calcView(a || 'concrete') : denied();
    case 'settings': return can(['admin']) ? settingsView() : denied();
    default:         return `<div class="card">Page not found.</div>`;
  }
}

function afterRender(p) {
  if (p[0] === 'doc' && p[1] !== 'view') bindDocEdit();
  if (p[0] === 'calc') bindCalc();
}

window.toggleMenu = () => $('#side').classList.toggle('open');
window.closeMenu = () => { const s = $('#side'); if (s) s.classList.remove('open'); };
window.logout = () => { role = null; try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} location.hash = ''; render(); };

/* ---------- Login ---------- */
let loginRole = 'admin';
function loginView() {
  return `
  <div class="login">
    <div class="card">
      <h1>${h(db.settings.company)}</h1>
      <p>Choose who you are and enter your PIN</p>
      <div class="role-pick">
        ${Object.entries(ROLES).map(([k, r]) => `<button type="button" data-role="${k}" class="${k === loginRole ? 'on' : ''}">${r.label.split(' ')[0]}</button>`).join('')}
      </div>
      <form id="loginForm">
        <div class="field"><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="current-password" required></div>
        <div class="error" id="loginErr"></div>
        <button class="primary" style="width:100%">Log in</button>
      </form>
    </div>
  </div>`;
}
function bindLogin() {
  $$('.role-pick button').forEach((b) => b.onclick = () => {
    loginRole = b.dataset.role;
    $$('.role-pick button').forEach((x) => x.classList.toggle('on', x === b));
    $('#pin').focus();
  });
  $('#loginForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('#pin').value === db.settings.pins[loginRole]) {
      role = loginRole;
      try { sessionStorage.setItem(SESSION_KEY, role); } catch (er) {}
      location.hash = '';
      render();
    } else {
      $('#loginErr').textContent = 'Wrong PIN. Please try again.';
    }
  };
  $('#pin').focus();
}

/* ---------- Dashboard ---------- */
function dashView() {
  const month = today().slice(0, 7);
  const inMonth = (k) => db.docs.filter((d) => d.kind === k && (d.date || '').startsWith(month))
    .reduce((s, d) => s + docTotals(d).total, 0);
  const receivable = db.parties.filter((p) => p.type === 'customer').reduce((s, p) => s + Math.max(0, ledger(p).balance), 0);
  const payable = db.parties.filter((p) => p.type === 'dealer').reduce((s, p) => s + Math.max(0, ledger(p).balance), 0);
  const recent = [...db.docs].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id)).slice(0, 8);

  return `
  <div class="head"><h1>Dashboard</h1>
    <div class="actions">
      <a class="btn primary" href="#/doc/new/invoice">+ Invoice</a>
      <a class="btn" href="#/doc/new/quote">+ Quotation</a>
      <a class="btn" href="#/doc/new/purchase">+ Purchase</a>
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="label">To receive from customers (baqaya)</div><div class="value pos">${rs(receivable)}</div></div>
    <div class="stat"><div class="label">To pay to dealers</div><div class="value">${rs(payable)}</div></div>
    <div class="stat"><div class="label">Sales this month</div><div class="value">${rs(inMonth('invoice') + inMonth('sale'))}</div></div>
    <div class="stat"><div class="label">Purchases this month</div><div class="value">${rs(inMonth('purchase'))}</div></div>
  </div>
  <div class="card">
    <h2>Recent documents</h2>
    ${docTable(recent, true)}
  </div>`;
}

/* ---------- Document lists ---------- */
function docTable(list, showKind) {
  if (!list.length) return `<div class="empty">Nothing here yet.</div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${showKind ? '<th>Type</th>' : ''}<th>No.</th><th>Date</th><th>Party</th><th class="num">Total</th><th class="num">Remaining</th></tr></thead>
    <tbody>${list.map((d) => {
      const t = docTotals(d);
      const p = party(d.partyId);
      const showDue = KINDS[d.kind].ledger;
      return `<tr class="click" onclick="location.hash='#/doc/view/${d.id}'">
        ${showKind ? `<td><span class="tag">${KINDS[d.kind].label}</span></td>` : ''}
        <td>${h(d.no)}</td><td>${fdate(d.date)}</td><td>${h(p ? p.name : '-')}</td>
        <td class="num">${rs(t.total)}</td>
        <td class="num">${showDue ? (t.due > 0.004 ? `<span class="pos">${rs(t.due)}</span>` : '<span class="tag green">Paid</span>') : '<span class="muted">–</span>'}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

let listSearch = '';
function listView(kind) {
  const k = KINDS[kind];
  const q = listSearch.toLowerCase();
  const list = db.docs.filter((d) => d.kind === kind)
    .filter((d) => !q || d.no.toLowerCase().includes(q) || (party(d.partyId)?.name || '').toLowerCase().includes(q))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
  const total = list.reduce((s, d) => s + docTotals(d).total, 0);
  return `
  <div class="head"><h1>${k.plural}</h1><a class="btn primary" href="#/doc/new/${kind}">+ New ${k.label}</a></div>
  <div class="card">
    <div class="row" style="margin-bottom:12px">
      <div><input placeholder="Search by number or name…" value="${h(listSearch)}" oninput="listSearch=this.value; rerenderKeepFocus(this)"></div>
      <div style="flex:0 0 auto" class="muted">${list.length} ${list.length === 1 ? 'item' : 'items'} · Total ${rs(total)}</div>
    </div>
    ${docTable(list, false)}
  </div>`;
}
window.rerenderKeepFocus = (el) => {
  const pos = el.selectionStart;
  render();
  const inp = $('main input');
  if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
};

/* ---------- Document editor ---------- */
function docEdit(mode, arg) {
  let d;
  if (mode === 'new') {
    if (!KINDS[arg]) return denied();
    d = { id: '', kind: arg, no: '(new)', date: today(), partyId: '', items: [{ desc: '', qty: 1, unit: '', rate: '' }],
      discount: 0, taxPct: db.settings.taxPct || 0, paid: 0, notes: '' };
  } else {
    d = db.docs.find((x) => x.id === arg);
    if (!d) return `<div class="card">Document not found.</div>`;
  }
  const k = KINDS[d.kind];
  const p = party(d.partyId);
  const partyList = db.parties.filter((x) => x.type === k.party);
  window._editing = structuredClone(d);

  return `
  <div class="head"><h1>${d.id ? 'Edit' : 'New'} ${k.label} <span class="muted" style="font-size:16px">${h(d.no)}</span></h1></div>
  <form id="docForm" class="card">
    <div class="row">
      <div class="field">
        <label for="f-party">${k.party === 'dealer' ? 'Dealer / Supplier' : 'Customer'} name</label>
        <input id="f-party" list="partyList" value="${h(p ? p.name : '')}" required autocomplete="off" placeholder="Type a name">
        <datalist id="partyList">${partyList.map((x) => `<option value="${h(x.name)}">`).join('')}</datalist>
      </div>
      <div class="field"><label for="f-phone">Phone</label><input id="f-phone" value="${h(p ? p.phone : '')}"></div>
      <div class="field"><label for="f-date">Date</label><input id="f-date" type="date" value="${h(d.date)}" required></div>
    </div>
    <div class="field"><label for="f-address">Address</label><input id="f-address" value="${h(p ? p.address : '')}"></div>

    <h3 style="margin-top:8px">Items</h3>
    <div class="table-wrap">
      <table class="items-table">
        <thead><tr><th style="min-width:200px">Description</th><th style="width:90px">Qty</th><th style="width:90px">Unit</th><th style="width:120px">Rate</th><th class="num" style="width:120px">Amount</th><th></th></tr></thead>
        <tbody id="itemRows"></tbody>
      </table>
    </div>
    <button type="button" class="small" id="addItem" style="margin-top:8px">+ Add item</button>

    <div class="row" style="margin-top:16px">
      <div class="field"><label for="f-discount">Discount (Rs)</label><input id="f-discount" type="number" step="any" value="${h(d.discount)}"></div>
      <div class="field"><label for="f-tax">Tax %</label><input id="f-tax" type="number" step="any" value="${h(d.taxPct)}"></div>
      ${k.ledger ? `<div class="field"><label for="f-paid">${d.kind === 'purchase' ? 'Paid now (Rs)' : 'Received now (Rs)'}</label><input id="f-paid" type="number" step="any" value="${h(d.paid)}"></div>` : ''}
    </div>
    <div class="totals" id="totals"></div>
    <div class="field" style="margin-top:12px"><label for="f-notes">Notes</label><textarea id="f-notes">${h(d.notes)}</textarea></div>

    <div class="actions">
      <button class="primary">Save</button>
      <a class="btn" href="${d.id ? `#/doc/view/${d.id}` : `#/list/${d.kind}`}">Cancel</a>
    </div>
  </form>`;
}

function bindDocEdit() {
  const d = window._editing;
  const body = $('#itemRows');
  const drawRows = () => {
    body.innerHTML = d.items.map((it, i) => `
      <tr>
        <td><input data-i="${i}" data-f="desc" value="${h(it.desc)}" placeholder="Item / work"></td>
        <td><input data-i="${i}" data-f="qty" type="number" step="any" value="${h(it.qty)}"></td>
        <td><input data-i="${i}" data-f="unit" value="${h(it.unit)}" placeholder="pcs, ft…"></td>
        <td><input data-i="${i}" data-f="rate" type="number" step="any" value="${h(it.rate)}"></td>
        <td class="num" data-amt="${i}">${rs(num(it.qty) * num(it.rate))}</td>
        <td><button type="button" class="small danger" data-del="${i}" aria-label="Remove item">✕</button></td>
      </tr>`).join('');
  };
  const drawTotals = () => {
    d.discount = $('#f-discount').value;
    d.taxPct = $('#f-tax').value;
    if ($('#f-paid')) d.paid = $('#f-paid').value;
    const t = docTotals(d);
    $('#totals').innerHTML = `
      <div><span>Subtotal</span><span>${rs(t.sub)}</span></div>
      ${t.discount ? `<div><span>Discount</span><span>− ${rs(t.discount)}</span></div>` : ''}
      ${t.tax ? `<div><span>Tax (${fmt(d.taxPct)}%)</span><span>${rs(t.tax)}</span></div>` : ''}
      <div class="grand"><span>Total</span><span>${rs(t.total)}</span></div>
      ${KINDS[d.kind].ledger ? `<div><span>${d.kind === 'purchase' ? 'Paid' : 'Received'}</span><span>${rs(t.paid)}</span></div>
      <div><b>Remaining</b><b>${rs(t.due)}</b></div>` : ''}`;
  };
  drawRows(); drawTotals();

  body.addEventListener('input', (e) => {
    const el = e.target; const i = +el.dataset.i;
    if (!el.dataset.f) return;
    d.items[i][el.dataset.f] = el.value;
    $(`[data-amt="${i}"]`).textContent = rs(num(d.items[i].qty) * num(d.items[i].rate));
    drawTotals();
  });
  body.addEventListener('click', (e) => {
    const del = e.target.dataset.del;
    if (del === undefined) return;
    d.items.splice(+del, 1);
    if (!d.items.length) d.items.push({ desc: '', qty: 1, unit: '', rate: '' });
    drawRows(); drawTotals();
  });
  $('#addItem').onclick = () => { d.items.push({ desc: '', qty: 1, unit: '', rate: '' }); drawRows(); drawTotals(); $$('#itemRows input[data-f="desc"]').pop().focus(); };
  ['#f-discount', '#f-tax', '#f-paid'].forEach((s) => { const el = $(s); if (el) el.oninput = drawTotals; });

  // Fill phone/address when an existing party is picked
  $('#f-party').addEventListener('change', () => {
    const p = db.parties.find((x) => x.type === KINDS[d.kind].party && x.name.toLowerCase() === $('#f-party').value.trim().toLowerCase());
    if (p) { $('#f-phone').value = p.phone || ''; $('#f-address').value = p.address || ''; }
  });

  $('#docForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#f-party').value.trim();
    if (!name) return;
    const type = KINDS[d.kind].party;
    let p = db.parties.find((x) => x.type === type && x.name.toLowerCase() === name.toLowerCase());
    if (!p) { p = { id: uid(), type, name, phone: '', address: '', opening: 0 }; db.parties.push(p); }
    if ($('#f-phone').value.trim()) p.phone = $('#f-phone').value.trim();
    if ($('#f-address').value.trim()) p.address = $('#f-address').value.trim();

    d.partyId = p.id;
    d.date = $('#f-date').value;
    d.notes = $('#f-notes').value;
    d.items = d.items.filter((it) => it.desc.trim() || num(it.rate));
    d.discount = num(d.discount); d.taxPct = num(d.taxPct); d.paid = num(d.paid);
    if (!d.items.length) { alert('Please add at least one item.'); d.items.push({ desc: '', qty: 1, unit: '', rate: '' }); return; }

    if (!d.id) {
      d.id = uid(); d.no = nextNo(d.kind); db.docs.push(d);
    } else {
      const i = db.docs.findIndex((x) => x.id === d.id);
      db.docs[i] = d;
    }
    save();
    location.hash = `#/doc/view/${d.id}`;
  };
}

/* ---------- Document view / print ---------- */
function docView(id) {
  const d = db.docs.find((x) => x.id === id);
  if (!d) return `<div class="card">Document not found.</div>`;
  const k = KINDS[d.kind];
  const p = party(d.partyId) || { name: '-' };
  const t = docTotals(d);
  const s = db.settings;
  const convert = (d.kind === 'quote' || d.kind === 'estimate')
    ? `<button onclick="convertDoc('${d.id}')">Make Invoice from this</button>` : '';

  return `
  <div class="head no-print">
    <a href="#/list/${d.kind}">← All ${k.plural}</a>
    <div class="actions">
      <button class="primary" onclick="window.print()">Print / Save PDF</button>
      <a class="btn" href="#/doc/edit/${d.id}">Edit</a>
      ${convert}
      <button class="danger" onclick="deleteDoc('${d.id}')">Delete</button>
    </div>
  </div>
  <div class="doc">
    <div class="doc-head">
      <div>
        <div class="co">${h(s.company)}</div>
        <div class="muted">${h(s.address)}</div>
        <div class="muted">${[s.phone, s.email].filter(Boolean).map(h).join(' · ')}</div>
        ${s.ntn ? `<div class="muted">NTN: ${h(s.ntn)}</div>` : ''}
      </div>
      <div>
        <div class="kind">${k.label}</div>
        <div style="text-align:right"><b>No:</b> ${h(d.no)}<br><b>Date:</b> ${fdate(d.date)}</div>
      </div>
    </div>
    <div class="doc-meta">
      <div>
        <div class="muted" style="font-size:13px">${k.party === 'dealer' ? 'Supplier' : 'Bill to'}</div>
        <b>${h(p.name)}</b><br>
        ${p.phone ? h(p.phone) + '<br>' : ''}${p.address ? h(p.address) : ''}
      </div>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Description</th><th class="num">Qty</th><th>Unit</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
      <tbody>${d.items.map((it, i) => `<tr><td>${i + 1}</td><td>${h(it.desc)}</td><td class="num">${fmt(it.qty)}</td><td>${h(it.unit)}</td><td class="num">${rs(it.rate)}</td><td class="num">${rs(num(it.qty) * num(it.rate))}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="totals" style="margin-top:12px">
      <div><span>Subtotal</span><span>${rs(t.sub)}</span></div>
      ${t.discount ? `<div><span>Discount</span><span>− ${rs(t.discount)}</span></div>` : ''}
      ${t.tax ? `<div><span>Tax (${fmt(d.taxPct)}%)</span><span>${rs(t.tax)}</span></div>` : ''}
      <div class="grand"><span>Total</span><span>${rs(t.total)}</span></div>
      ${k.ledger ? `<div><span>${d.kind === 'purchase' ? 'Paid' : 'Received'}</span><span>${rs(t.paid)}</span></div><div><b>Remaining</b><b>${rs(t.due)}</b></div>` : ''}
    </div>
    ${d.notes ? `<div style="margin-top:16px"><b>Notes</b><div style="white-space:pre-wrap">${h(d.notes)}</div></div>` : ''}
    ${s.terms && d.kind !== 'purchase' ? `<div style="margin-top:16px"><b>Terms</b><div class="muted" style="white-space:pre-wrap">${h(s.terms)}</div></div>` : ''}
    <div class="sign"><div>Customer signature</div><div>For ${h(s.company)}</div></div>
  </div>`;
}

window.convertDoc = (id) => {
  const src = db.docs.find((x) => x.id === id);
  if (!src) return;
  const d = { ...structuredClone(src), id: uid(), kind: 'invoice', no: nextNo('invoice'), date: today(), paid: 0,
    notes: (src.notes ? src.notes + '\n' : '') + `Ref: ${src.no}` };
  db.docs.push(d); save();
  location.hash = `#/doc/edit/${d.id}`;
};
window.deleteDoc = (id) => {
  const d = db.docs.find((x) => x.id === id);
  if (!d || !confirm(`Delete ${KINDS[d.kind].label} ${d.no}? This cannot be undone.`)) return;
  db.docs = db.docs.filter((x) => x.id !== id); save();
  location.hash = `#/list/${d.kind}`;
};

/* ---------- Khata: party lists ---------- */
let partySearch = '';
function partiesView(type) {
  if (type !== 'customer' && type !== 'dealer') return denied();
  const isCust = type === 'customer';
  const q = partySearch.toLowerCase();
  const list = db.parties.filter((p) => p.type === type && (!q || p.name.toLowerCase().includes(q) || (p.phone || '').includes(q)))
    .map((p) => ({ p, bal: ledger(p).balance }))
    .sort((a, b) => b.bal - a.bal || a.p.name.localeCompare(b.p.name));
  const total = list.reduce((s, x) => s + x.bal, 0);
  return `
  <div class="head"><h1>${isCust ? 'Customer' : 'Dealer'} Khata</h1></div>
  <div class="stats"><div class="stat"><div class="label">${isCust ? 'Total to receive (baqaya)' : 'Total to pay'}</div><div class="value ${total > 0 ? 'pos' : ''}">${rs(total)}</div></div></div>
  <div class="card">
    <h2>Add ${isCust ? 'customer' : 'dealer'}</h2>
    <form class="row" onsubmit="addParty(event,'${type}')">
      <div><label for="np-name">Name</label><input id="np-name" required></div>
      <div><label for="np-phone">Phone</label><input id="np-phone"></div>
      <div><label for="np-address">Address</label><input id="np-address"></div>
      <div><label for="np-open">${isCust ? 'Old balance they owe (Rs)' : 'Old balance we owe (Rs)'}</label><input id="np-open" type="number" step="any" value="0"></div>
      <div style="flex:0 0 auto"><button class="primary">Add</button></div>
    </form>
  </div>
  <div class="card">
    <div style="margin-bottom:12px"><input placeholder="Search by name or phone…" value="${h(partySearch)}" oninput="partySearch=this.value; rerenderKeepFocus(this)"></div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Phone</th><th class="num">${isCust ? 'They owe (baqaya)' : 'We owe'}</th></tr></thead>
      <tbody>${list.map(({ p, bal }) => `<tr class="click" onclick="location.hash='#/party/${p.id}'">
        <td>${h(p.name)}</td><td>${h(p.phone)}</td>
        <td class="num">${bal > 0.004 ? `<span class="pos">${rs(bal)}</span>` : bal < -0.004 ? `<span class="neg">${rs(-bal)} advance</span>` : '<span class="tag green">Clear</span>'}</td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">No ${isCust ? 'customers' : 'dealers'} yet.</div>`}
  </div>`;
}
window.addParty = (e, type) => {
  e.preventDefault();
  const name = $('#np-name').value.trim();
  if (db.parties.some((p) => p.type === type && p.name.toLowerCase() === name.toLowerCase())) { alert('This name already exists.'); return; }
  db.parties.push({ id: uid(), type, name, phone: $('#np-phone').value.trim(), address: $('#np-address').value.trim(), opening: num($('#np-open').value) });
  save(); render();
};

/* ---------- Khata: single party ledger ---------- */
function partyView(id) {
  const p = party(id);
  if (!p) return `<div class="card">Not found.</div>`;
  const isCust = p.type === 'customer';
  const { rows, balance } = ledger(p);
  const docs = db.docs.filter((d) => d.partyId === p.id);
  return `
  <div class="head no-print">
    <a href="#/parties/${p.type}">← ${isCust ? 'Customer' : 'Dealer'} Khata</a>
    <div class="actions">
      <button onclick="window.print()">Print statement</button>
      <a class="btn" href="#/doc/new/${isCust ? 'invoice' : 'purchase'}">+ ${isCust ? 'Invoice' : 'Purchase'}</a>
    </div>
  </div>
  <div class="card">
    <h1>${h(p.name)}</h1>
    <div class="muted">${[p.phone, p.address].filter(Boolean).map(h).join(' · ') || 'No contact details'}</div>
    <div class="stat" style="margin-top:12px;max-width:320px">
      <div class="label">${isCust ? 'Customer owes us (baqaya)' : 'We owe dealer'}</div>
      <div class="value ${balance > 0.004 ? 'pos' : 'neg'}">${balance < -0.004 ? rs(-balance) + ' advance' : rs(balance)}</div>
    </div>
  </div>

  <div class="card no-print">
    <h2>Add entry</h2>
    <form class="row" onsubmit="addEntry(event,'${p.id}')">
      <div><label for="e-kind">Type</label>
        <select id="e-kind">
          <option value="pay">${isCust ? 'Payment received from customer' : 'Payment made to dealer'}</option>
          <option value="charge">${isCust ? 'Amount charged to customer' : 'Amount charged by dealer'}</option>
        </select></div>
      <div><label for="e-amt">Amount (Rs)</label><input id="e-amt" type="number" step="any" min="0" required></div>
      <div><label for="e-date">Date</label><input id="e-date" type="date" value="${today()}" required></div>
      <div><label for="e-note">Note (cash, bank, cheque…)</label><input id="e-note"></div>
      <div style="flex:0 0 auto"><button class="primary">Save entry</button></div>
    </form>
  </div>

  <div class="card">
    <h2>Khata statement</h2>
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Details</th><th class="num">${isCust ? 'Debit (bill)' : 'Debit (paid)'}</th><th class="num">${isCust ? 'Credit (received)' : 'Credit (bill)'}</th><th class="num">Balance</th><th class="no-print"></th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${fdate(r.date)}</td>
        <td>${r.link ? `<a href="${r.link}">${h(r.desc)}</a>` : h(r.desc)}</td>
        <td class="num">${r.dr ? rs(r.dr) : ''}</td>
        <td class="num">${r.cr ? rs(r.cr) : ''}</td>
        <td class="num">${rs(r.bal)}</td>
        <td class="no-print">${r.entryId ? `<button class="small danger" onclick="deleteEntry('${r.entryId}')" aria-label="Delete entry">✕</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">No entries yet.</div>`}
  </div>

  <div class="card no-print">
    <h2>Edit details</h2>
    <form class="row" onsubmit="saveParty(event,'${p.id}')">
      <div><label for="ep-name">Name</label><input id="ep-name" value="${h(p.name)}" required></div>
      <div><label for="ep-phone">Phone</label><input id="ep-phone" value="${h(p.phone)}"></div>
      <div><label for="ep-address">Address</label><input id="ep-address" value="${h(p.address)}"></div>
      <div><label for="ep-open">Opening balance (Rs)</label><input id="ep-open" type="number" step="any" value="${h(p.opening)}"></div>
      <div style="flex:0 0 auto" class="actions"><button class="primary">Save</button>
        <button type="button" class="danger" onclick="deleteParty('${p.id}')" ${docs.length ? 'disabled title="Has documents"' : ''}>Delete</button></div>
    </form>
  </div>`;
}
window.addEntry = (e, partyId) => {
  e.preventDefault();
  db.entries.push({ id: uid(), partyId, kind: $('#e-kind').value, amount: num($('#e-amt').value), date: $('#e-date').value, note: $('#e-note').value.trim() });
  save(); render();
};
window.deleteEntry = (id) => { if (!confirm('Delete this entry?')) return; db.entries = db.entries.filter((x) => x.id !== id); save(); render(); };
window.saveParty = (e, id) => {
  e.preventDefault();
  const p = party(id);
  p.name = $('#ep-name').value.trim(); p.phone = $('#ep-phone').value.trim();
  p.address = $('#ep-address').value.trim(); p.opening = num($('#ep-open').value);
  save(); render();
};
window.deleteParty = (id) => {
  const p = party(id);
  if (!confirm(`Delete ${p.name} and all their khata entries?`)) return;
  db.parties = db.parties.filter((x) => x.id !== id);
  db.entries = db.entries.filter((x) => x.partyId !== id);
  save(); location.hash = `#/parties/${p.type}`;
};

/* ---------- Engineer calculator ---------- */
const CALCS = {
  concrete: 'Concrete',
  bricks: 'Brick wall',
  steel: 'Steel bars',
  plaster: 'Plaster',
  units: 'Unit converter',
  electric: 'Electrical',
};
const MIX = { '1:1:2': [1, 1, 2], '1:1.5:3': [1, 1.5, 3], '1:2:4': [1, 2, 4], '1:3:6': [1, 3, 6], '1:4:8': [1, 4, 8] };
const CFT_PER_BAG = 1.25; // one 50 kg cement bag ≈ 1.25 cft

function calcView(tab) {
  if (!CALCS[tab]) tab = 'concrete';
  const forms = {
    concrete: `
      <div class="row">
        <div class="field"><label>Length (ft)</label><input data-c="L" type="number" step="any" value="10"></div>
        <div class="field"><label>Width (ft)</label><input data-c="W" type="number" step="any" value="10"></div>
        <div class="field"><label>Thickness / depth (inches)</label><input data-c="T" type="number" step="any" value="4"></div>
        <div class="field"><label>Mix ratio</label><select data-c="mix">${Object.keys(MIX).map((m) => `<option ${m === '1:2:4' ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      </div>`,
    bricks: `
      <div class="row">
        <div class="field"><label>Wall length (ft)</label><input data-c="L" type="number" step="any" value="10"></div>
        <div class="field"><label>Wall height (ft)</label><input data-c="H" type="number" step="any" value="10"></div>
        <div class="field"><label>Wall thickness</label><select data-c="T"><option value="4.5">4½ inch</option><option value="9" selected>9 inch</option><option value="13.5">13½ inch</option></select></div>
        <div class="field"><label>Mortar ratio (cement:sand)</label><select data-c="ratio"><option value="4">1:4</option><option value="5">1:5</option><option value="6" selected>1:6</option></select></div>
        <div class="field"><label>Wastage %</label><input data-c="waste" type="number" step="any" value="5"></div>
      </div>`,
    steel: `
      <div class="row">
        <div class="field"><label>Bar diameter (mm)</label><select data-c="d">${[6, 8, 10, 12, 16, 20, 25, 32].map((x) => `<option ${x === 12 ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field"><label>Length of one bar (ft)</label><input data-c="len" type="number" step="any" value="40"></div>
        <div class="field"><label>Number of bars</label><input data-c="n" type="number" step="any" value="10"></div>
        <div class="field"><label>Rate per kg (Rs, optional)</label><input data-c="rate" type="number" step="any" value=""></div>
      </div>`,
    plaster: `
      <div class="row">
        <div class="field"><label>Area (sq ft)</label><input data-c="A" type="number" step="any" value="100"></div>
        <div class="field"><label>Thickness (inches)</label><input data-c="T" type="number" step="any" value="0.5"></div>
        <div class="field"><label>Ratio (cement:sand)</label><select data-c="ratio"><option value="3">1:3</option><option value="4" selected>1:4</option><option value="5">1:5</option><option value="6">1:6</option></select></div>
      </div>`,
    units: `
      <div class="row">
        <div class="field"><label>Value</label><input data-c="v" type="number" step="any" value="1"></div>
        <div class="field"><label>From</label><select data-c="from">${Object.keys(UNITS).map((u) => `<option>${u}</option>`).join('')}</select></div>
      </div>`,
    electric: `
      <div class="row">
        <div class="field"><label>Load (watts)</label><input data-c="P" type="number" step="any" value="5000"></div>
        <div class="field"><label>Voltage (V)</label><input data-c="V" type="number" step="any" value="230"></div>
        <div class="field"><label>Power factor</label><input data-c="pf" type="number" step="any" value="0.9"></div>
        <div class="field"><label>Supply</label><select data-c="ph"><option value="1">Single phase</option><option value="3">Three phase (use 400 V)</option></select></div>
      </div>
      <h3>Ohm's law</h3>
      <div class="row">
        <div class="field"><label>Voltage V</label><input data-c="ov" type="number" step="any" value="230"></div>
        <div class="field"><label>Resistance R (Ω)</label><input data-c="or" type="number" step="any" value="50"></div>
      </div>`,
  };
  return `
  <div class="head"><h1>Engineer Calculator</h1></div>
  <div class="tabs">${Object.entries(CALCS).map(([k, l]) => `<a class="btn ${k === tab ? 'primary' : ''}" href="#/calc/${k}">${l}</a>`).join('')}</div>
  <div class="card" id="calc" data-tab="${tab}">
    <h2>${CALCS[tab]}</h2>
    ${forms[tab]}
    <div class="result" id="calcOut"></div>
  </div>`;
}

const UNITS = {
  // length (to metres)
  'feet (ft)': ['len', 0.3048], 'metre (m)': ['len', 1], 'inch (in)': ['len', 0.0254], 'millimetre (mm)': ['len', 0.001], 'yard (yd)': ['len', 0.9144],
  // area (to sq metres)
  'sq ft': ['area', 0.09290304], 'sq m': ['area', 1], 'sq yard': ['area', 0.83612736], 'marla (225 sq ft)': ['area', 225 * 0.09290304], 'kanal (20 marla)': ['area', 4500 * 0.09290304], 'acre': ['area', 4046.8564224],
  // volume (to cubic metres)
  'cubic ft (cft)': ['vol', 0.0283168466], 'cubic m': ['vol', 1], 'litre': ['vol', 0.001], 'gallon (UK)': ['vol', 0.00454609],
  // weight (to kg)
  'kg': ['wt', 1], 'ton (metric)': ['wt', 1000], 'pound (lb)': ['wt', 0.45359237], 'maund (40 kg)': ['wt', 40],
};

function bindCalc() {
  const box = $('#calc');
  const tab = box.dataset.tab;
  const v = (k) => { const el = $(`[data-c="${k}"]`, box); return el ? el.value : ''; };
  const n = (k) => num(v(k));
  const out = (rows, note) => {
    $('#calcOut').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('') + (note ? `<div class="note">${note}</div>` : '');
  };
  const calc = () => {
    if (tab === 'concrete') {
      const wet = n('L') * n('W') * n('T') / 12;
      const dry = wet * 1.54;
      const [c, s, a] = MIX[v('mix')];
      const sum = c + s + a;
      const cementCft = dry * c / sum;
      out([
        ['Wet volume', `${fmt(wet)} cft (${fmt(wet * 0.0283168, 3)} m³)`],
        ['Dry volume (×1.54)', `${fmt(dry)} cft`],
        ['Cement', `${fmt(cementCft / CFT_PER_BAG, 1)} bags (50 kg)`],
        ['Sand', `${fmt(dry * s / sum)} cft`],
        ['Crush / aggregate', `${fmt(dry * a / sum)} cft`],
      ], 'Based on 1 cement bag = 1.25 cft. Add 3–5% for wastage.');
    } else if (tab === 'bricks') {
      const vol = n('L') * n('H') * n('T') / 12;
      const brickWithMortar = (9.5 * 4.75 * 3.25) / 1728; // cft, standard 9×4.5×3 in brick + 3/8" joint
      const brickOnly = (9 * 4.5 * 3) / 1728;
      const count = vol / brickWithMortar;
      const withWaste = count * (1 + n('waste') / 100);
      const mortarWet = vol - count * brickOnly;
      const mortarDry = mortarWet * 1.33;
      const r = n('ratio');
      out([
        ['Wall volume', `${fmt(vol)} cft`],
        ['Bricks (incl. wastage)', `${fmt(Math.ceil(withWaste), 0)} bricks`],
        ['Cement', `${fmt(mortarDry / (1 + r) / CFT_PER_BAG, 1)} bags`],
        ['Sand', `${fmt(mortarDry * r / (1 + r))} cft`],
      ], 'Standard brick 9 × 4½ × 3 inch with ⅜ inch mortar joint. Subtract doors and windows from length × height first.');
    } else if (tab === 'steel') {
      const kgPerM = n('d') ** 2 / 162;
      const totalM = n('len') * 0.3048 * n('n');
      const kg = kgPerM * totalM;
      const rows = [
        ['Weight per metre', `${fmt(kgPerM, 3)} kg/m`],
        ['Weight per foot', `${fmt(kgPerM * 0.3048, 3)} kg/ft`],
        ['Total length', `${fmt(totalM)} m (${fmt(n('len') * n('n'))} ft)`],
        ['Total weight', `${fmt(kg)} kg (${fmt(kg / 1000, 3)} ton)`],
      ];
      if (n('rate')) rows.push(['Cost', rs(kg * n('rate'))]);
      out(rows, 'Formula: weight (kg/m) = d² ÷ 162, where d is in mm.');
    } else if (tab === 'plaster') {
      const wet = n('A') * n('T') / 12;
      const dry = wet * 1.33 * 1.2; // dry factor + 20% for joints/uneven surface
      const r = n('ratio');
      out([
        ['Wet mortar volume', `${fmt(wet)} cft`],
        ['Dry volume (+33%, +20% extra)', `${fmt(dry)} cft`],
        ['Cement', `${fmt(dry / (1 + r) / CFT_PER_BAG, 1)} bags`],
        ['Sand', `${fmt(dry * r / (1 + r))} cft`],
      ]);
    } else if (tab === 'units') {
      const [group, factor] = UNITS[v('from')];
      const base = n('v') * factor;
      out(Object.entries(UNITS).filter(([, [g]]) => g === group).map(([name, [, f]]) => [name, fmt(base / f, 4)]),
        'Marla and kanal sizes differ by area; this uses 1 marla = 225 sq ft.');
    } else if (tab === 'electric') {
      const P = n('P'), V = n('V'), pf = n('pf') || 1;
      const three = v('ph') === '3';
      const I = three ? P / (Math.sqrt(3) * V * pf) : P / (V * pf);
      const ov = n('ov'), or = n('or');
      out([
        ['Load current', `${fmt(I)} A`],
        ['Load in kW / kVA', `${fmt(P / 1000)} kW / ${fmt(P / 1000 / pf)} kVA`],
        ['Suggested breaker (×1.25)', `${fmt(I * 1.25, 1)} A or next size up`],
        ['Ohm\'s law: current I = V ÷ R', or ? `${fmt(ov / or, 3)} A` : '–'],
        ['Ohm\'s law: power P = V² ÷ R', or ? `${fmt(ov * ov / or)} W` : '–'],
      ], three ? 'Three phase: I = P ÷ (√3 × V × pf).' : 'Single phase: I = P ÷ (V × pf).');
    }
  };
  box.addEventListener('input', calc);
  box.addEventListener('change', calc);
  calc();
}

/* ---------- Settings & backup ---------- */
function settingsView() {
  const s = db.settings;
  return `
  <div class="head"><h1>Settings & Backup</h1></div>
  <form class="card" onsubmit="saveSettings(event)">
    <h2>Company details (shown on documents)</h2>
    <div class="row">
      <div class="field"><label for="s-company">Company name</label><input id="s-company" value="${h(s.company)}" required></div>
      <div class="field"><label for="s-phone">Phone</label><input id="s-phone" value="${h(s.phone)}"></div>
      <div class="field"><label for="s-email">Email</label><input id="s-email" value="${h(s.email)}"></div>
    </div>
    <div class="row">
      <div class="field"><label for="s-address">Address</label><input id="s-address" value="${h(s.address)}"></div>
      <div class="field"><label for="s-ntn">NTN / Tax number</label><input id="s-ntn" value="${h(s.ntn)}"></div>
      <div class="field"><label for="s-tax">Default tax %</label><input id="s-tax" type="number" step="any" value="${h(s.taxPct)}"></div>
    </div>
    <div class="field"><label for="s-terms">Terms printed on quotations & invoices</label><textarea id="s-terms">${h(s.terms)}</textarea></div>

    <h2 style="margin-top:12px">Login PINs</h2>
    <div class="row">
      <div class="field"><label for="s-pin-admin">Admin PIN (everything)</label><input id="s-pin-admin" value="${h(s.pins.admin)}" required></div>
      <div class="field"><label for="s-pin-office">Office PIN (business & khata)</label><input id="s-pin-office" value="${h(s.pins.office)}" required></div>
      <div class="field"><label for="s-pin-engineer">Engineer PIN (calculator only)</label><input id="s-pin-engineer" value="${h(s.pins.engineer)}" required></div>
    </div>
    <button class="primary">Save settings</button>
  </form>

  <div class="card">
    <h2>Backup</h2>
    <p class="muted">Your data is saved on this device only. Download a backup often and keep it safe (e.g. in Google Drive or WhatsApp). To move data to another phone or computer, download here and restore there.</p>
    <div class="actions">
      <button class="primary" onclick="exportData()">Download backup</button>
      <label class="btn" style="margin:0;color:var(--text)">Restore from backup<input type="file" accept="application/json,.json" style="display:none" onchange="importData(this)"></label>
      <button class="danger" onclick="resetData()">Delete all data</button>
    </div>
  </div>`;
}
window.saveSettings = (e) => {
  e.preventDefault();
  const s = db.settings;
  s.company = $('#s-company').value.trim(); s.phone = $('#s-phone').value.trim(); s.email = $('#s-email').value.trim();
  s.address = $('#s-address').value.trim(); s.ntn = $('#s-ntn').value.trim(); s.taxPct = num($('#s-tax').value);
  s.terms = $('#s-terms').value;
  s.pins = { admin: $('#s-pin-admin').value.trim(), office: $('#s-pin-office').value.trim(), engineer: $('#s-pin-engineer').value.trim() };
  save(); render(); alert('Settings saved.');
};
window.exportData = () => {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `khaleeq-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
window.importData = (input) => {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (!d || !Array.isArray(d.docs) || !Array.isArray(d.parties)) throw new Error('Not a valid backup file');
      if (!confirm('Replace all current data with this backup?')) return;
      localStorage.setItem(KEY, JSON.stringify(d));
      db = load(); render(); alert('Backup restored.');
    } catch (e) { alert('Could not restore: ' + e.message); }
  };
  reader.readAsText(file);
};
window.resetData = () => {
  if (!confirm('Delete ALL data on this device? Download a backup first!')) return;
  if (prompt('Type DELETE to confirm') !== 'DELETE') return;
  db = structuredClone(DEFAULT_DB); save(); render();
};

/* Some previews (sandboxed frames) block normal form submission, which made
 * the Log in / Save buttons do nothing. Handle submit ourselves instead. */
function submitForm(form) {
  if (!form.reportValidity()) return;
  form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#/"]');
  if (link) {
    e.preventDefault();
    closeMenu();
    if (location.hash === link.getAttribute('href')) render();
    else location.hash = link.getAttribute('href');
    return;
  }
  const btn = e.target.closest('button');
  if (!btn || !btn.form || btn.type !== 'submit') return;
  e.preventDefault();
  submitForm(btn.form);
}, true);
document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (e.key !== 'Enter' || !el.form || el.tagName === 'TEXTAREA' || el.tagName === 'BUTTON') return;
  e.preventDefault();
  submitForm(el.form);
}, true);

window.addEventListener('hashchange', render);
render();
