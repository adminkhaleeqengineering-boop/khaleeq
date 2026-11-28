/* Khaleeq Engineering business app
 * Quotes, estimates, invoices, sales, purchases, inventory, customer & dealer
 * khata, and an engineer calculator. Data is saved in this browser
 * (localStorage) automatically after every change.
 */
'use strict';

const KEY = 'khaleeq-db-v1';
const SESSION_KEY = 'khaleeq-role';
const DRAFT_PREFIX = 'khaleeq-draft-';

const DEFAULT_DB = {
  settings: {
    company: 'Khaleeq Engineering',
    tagline: '',
    address: '',
    phone: '',
    email: '',
    ntn: '',
    taxPct: 0,
    currency: 'Rs',
    terms: 'Prices valid for 15 days.\nPayment due within 30 days of invoice.',
    bank: '',
    footer: 'Thank you for your business!',
    logo: '',          // data URL of the uploaded logo
    logoSize: 70,      // logo height in pixels on documents
    showName: true,    // show company name next to the logo
    showSign: true,    // show signature lines
    color: '#1f4e79',  // document colour
    pins: { admin: '1234', office: '1111', engineer: '2222' },
    firstUse: '',
    lastBackup: '',
    backupSnooze: '',
  },
  parties: [],   // {id, type:'customer'|'dealer', name, phone, address, opening}
  docs: [],      // {id, kind, no, date, partyId, items:[{desc,qty,unit,rate,productId}], discount, taxPct, paid, notes}
  entries: [],   // {id, partyId, date, kind:'pay'|'charge', amount, note}
  products: [],  // {id, name, unit, salePrice, costPrice, opening, lowAt}
  stockAdj: [],  // {id, productId, date, qty, note}
  counters: {},
};

const ROLES = {
  admin:    { label: 'Admin' },
  office:   { label: 'Office / Accounts' },
  engineer: { label: 'Engineer' },
};

const KINDS = {
  quote:    { label: 'Quotation', plural: 'Quotations', prefix: 'QT',  party: 'customer', ledger: false, stock: 0 },
  estimate: { label: 'Estimate',  plural: 'Estimates',  prefix: 'EST', party: 'customer', ledger: false, stock: 0 },
  invoice:  { label: 'Invoice',   plural: 'Invoices',   prefix: 'INV', party: 'customer', ledger: true,  stock: -1 },
  sale:     { label: 'Sale',      plural: 'Sales',      prefix: 'SL',  party: 'customer', ledger: true,  stock: -1 },
  purchase: { label: 'Purchase',  plural: 'Purchases',  prefix: 'PUR', party: 'dealer',   ledger: true,  stock: 1 },
};

const BIZ = ['admin', 'office'];
const NAV = [
  { href: '#/dash',              label: 'Dashboard',           roles: BIZ },
  { href: '#/list/quote',        label: 'Quotations',          roles: BIZ },
  { href: '#/list/estimate',     label: 'Estimates',           roles: BIZ },
  { href: '#/list/invoice',      label: 'Invoices',            roles: BIZ },
  { href: '#/list/sale',         label: 'Sales',               roles: BIZ },
  { href: '#/list/purchase',     label: 'Purchases',           roles: BIZ },
  { href: '#/inventory',         label: 'Inventory / Stock',   roles: BIZ },
  { href: '#/parties/customer',  label: 'Customer Khata',      roles: BIZ },
  { href: '#/parties/dealer',    label: 'Dealer Khata',        roles: BIZ },
  { href: '#/calc',              label: 'Engineer Calculator', roles: ['admin', 'engineer'] },
  { href: '#/settings',          label: 'Settings & Backup',   roles: ['admin'] },
];

/* ---------- Storage ---------- */
let storageOK = true;
try { localStorage.setItem('khaleeq-test', '1'); localStorage.removeItem('khaleeq-test'); } catch (e) { storageOK = false; }

function load() {
  let d = null;
  try { const raw = localStorage.getItem(KEY); if (raw) d = JSON.parse(raw); } catch (e) { d = null; }
  const base = structuredClone(DEFAULT_DB);
  if (!d) { base.settings.firstUse = new Date().toISOString().slice(0, 10); return base; }
  const out = { ...base, ...d,
    settings: { ...base.settings, ...(d.settings || {}),
      pins: { ...base.settings.pins, ...((d.settings || {}).pins || {}) } } };
  ['parties', 'docs', 'entries', 'products', 'stockAdj'].forEach((k) => { if (!Array.isArray(out[k])) out[k] = []; });
  if (!out.settings.firstUse) out.settings.firstUse = new Date().toISOString().slice(0, 10);
  return out;
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { if (storageOK) alert('Could not save data on this device (storage full?). Please download a backup from Settings.'); }
}
// Ask the browser not to clear our data when space is low.
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}

let role = null;
try { role = sessionStorage.getItem(SESSION_KEY); } catch (e) { role = null; }

/* ---------- Helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => new Date().toISOString().slice(0, 10);
const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 2) => (Math.round(num(n) * 10 ** d) / 10 ** d).toLocaleString('en-PK', { maximumFractionDigits: d });
const rs = (n) => (db.settings.currency || 'Rs') + ' ' + fmt(n, 2);
const fdate = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-'); return `${dd}-${m}-${y}`; };
const daysSince = (d) => d ? Math.floor((Date.parse(today()) - Date.parse(d)) / 864e5) : Infinity;
const party = (id) => db.parties.find((p) => p.id === id);
const product = (id) => db.products.find((p) => p.id === id);
const findProduct = (name) => { const n = String(name || '').trim().toLowerCase(); return n ? db.products.find((p) => p.name.toLowerCase() === n) : null; };
const can = (roles) => roles.includes(role);
const safeColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#1f4e79';
const clampLogo = (n) => Math.min(250, Math.max(20, num(n) || 70));
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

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

/* ---------- Inventory maths ---------- */
function stockMoves(pr) {
  const rows = [];
  if (num(pr.opening)) rows.push({ date: '', desc: 'Opening stock', qty: num(pr.opening) });
  db.docs.forEach((d) => {
    const sign = KINDS[d.kind].stock;
    if (!sign) return;
    (d.items || []).forEach((it) => {
      if (it.productId === pr.id && num(it.qty)) {
        rows.push({ date: d.date, desc: `${KINDS[d.kind].label} ${d.no}`, qty: sign * num(it.qty), link: `#/doc/view/${d.id}` });
      }
    });
  });
  db.stockAdj.filter((a) => a.productId === pr.id).forEach((a) => {
    rows.push({ date: a.date, desc: 'Stock adjustment' + (a.note ? ` – ${a.note}` : ''), qty: num(a.qty), adjId: a.id });
  });
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let bal = 0;
  rows.forEach((r) => { bal += r.qty; r.bal = bal; });
  return { rows, stock: bal };
}
const stockOf = (pr) => stockMoves(pr).stock;
const isLow = (pr) => stockOf(pr) <= num(pr.lowAt);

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
function banners() {
  let out = '';
  if (!storageOK) {
    out += `<div class="banner bad no-print"><b>This window cannot save your data.</b> Download the file and open it in Chrome so your invoices and khata are kept.</div>`;
  }
  if (can(BIZ) && storageOK) {
    const s = db.settings;
    const since = daysSince(s.lastBackup || s.firstUse);
    const hasData = db.docs.length || db.parties.length || db.products.length;
    if (hasData && since >= 7 && s.backupSnooze !== today()) {
      out += `<div class="banner no-print">
        <span>🔔 <b>Weekly backup reminder:</b> ${s.lastBackup ? `last backup was ${since} days ago.` : 'you have not downloaded a backup yet.'}
        Your data is saved on this device, but a backup keeps it safe if the phone is lost or the browser is cleared.</span>
        <span class="actions"><button class="primary small" onclick="exportData()">Download backup now</button>
        <button class="small" onclick="snoozeBackup()">Remind me tomorrow</button></span>
      </div>`;
    }
  }
  return out;
}
window.snoozeBackup = () => { db.settings.backupSnooze = today(); save(); render(); };

function render() {
  const app = $('#app');
  if (!role || !ROLES[role]) { app.innerHTML = loginView(); bindLogin(); return; }

  const hash = location.hash || '';
  const allowed = NAV.filter((n) => can(n.roles));
  if (!hash || hash === '#/') { location.hash = allowed[0].href; return; }

  const parts = hash.replace(/^#\//, '').split('/');
  let html = '';
  try {
    html = route(parts);
  } catch (e) {
    console.error(e);
    html = `<div class="card">Something went wrong: ${h(e.message)}</div>`;
  }
  const activeFor = (n) => hash.startsWith(n.href)
    || (parts[0] === 'doc' && n.href === '#/list/' + (parts[1] === 'new' ? parts[2] : (db.docs.find((d) => d.id === parts[2]) || {}).kind))
    || (parts[0] === 'party' && n.href === '#/parties/' + ((party(parts[1]) || {}).type))
    || (parts[0] === 'product' && n.href === '#/inventory');

  app.innerHTML = `
    <div class="topbar">
      <button class="menu-btn small" onclick="toggleMenu()" aria-label="Menu">☰</button>
      <div class="title">${h(db.settings.company)}</div>
      <div class="who">${h(ROLES[role].label)}</div>
      <button class="small" onclick="logout()">Log out</button>
    </div>
    <div class="shell">
      <nav class="side" id="side">
        ${allowed.map((n) => `<a href="${n.href}" class="${activeFor(n) ? 'active' : ''}">${n.label}</a>`).join('')}
      </nav>
      <main id="main">${banners()}${html}</main>
    </div>`;
  afterRender(parts);
  window.scrollTo(0, 0);
}

function denied() { return `<div class="card">You do not have access to this page.</div>`; }

function route(p) {
  const [page, a, b] = p;
  switch (page) {
    case 'dash':      return can(BIZ) ? dashView() : denied();
    case 'list':      return can(BIZ) && KINDS[a] ? listView(a) : denied();
    case 'doc':       return can(BIZ) ? (a === 'view' ? docView(b) : docEdit(a, b)) : denied();
    case 'parties':   return can(BIZ) ? partiesView(a) : denied();
    case 'party':     return can(BIZ) ? partyView(a) : denied();
    case 'inventory': return can(BIZ) ? inventoryView() : denied();
    case 'product':   return can(BIZ) ? productView(a) : denied();
    case 'calc':      return can(['admin', 'engineer']) ? calcView(a || 'concrete') : denied();
    case 'settings':  return can(['admin']) ? settingsView() : denied();
    default:          return `<div class="card">Page not found.</div>`;
  }
}

function afterRender(p) {
  if (p[0] === 'doc' && p[1] !== 'view' && $('#docForm')) bindDocEdit();
  if (p[0] === 'calc') bindCalc();
  if (p[0] === 'settings' && can(['admin'])) bindSettings();
}

window.toggleMenu = () => $('#side').classList.toggle('open');
window.closeMenu = () => { const s = $('#side'); if (s) s.classList.remove('open'); };
window.logout = () => { role = null; try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} location.hash = ''; render(); };
window.go = (href) => { if (location.hash === href) render(); else location.hash = href; };

/* ---------- Login ---------- */
let loginRole = 'admin';
function loginView() {
  return `
  <div class="login">
    <div class="card">
      ${db.settings.logo ? `<div style="text-align:center;margin-bottom:8px"><img src="${h(db.settings.logo)}" alt="" style="max-height:80px;max-width:100%"></div>` : ''}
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
  const low = db.products.filter(isLow);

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
  ${low.length ? `<div class="card warn-card">
    <div class="head" style="margin-bottom:8px"><h2 style="margin:0">⚠ Low stock (${low.length})</h2><a href="#/inventory/low">See all</a></div>
    <div class="table-wrap"><table><thead><tr><th>Product</th><th class="num">In stock</th><th class="num">Alert at</th></tr></thead>
    <tbody>${low.slice(0, 8).map((p) => `<tr class="click" onclick="go('#/product/${p.id}')"><td>${h(p.name)}</td><td class="num pos">${fmt(stockOf(p))} ${h(p.unit)}</td><td class="num">${fmt(p.lowAt)}</td></tr>`).join('')}</tbody></table></div>
  </div>` : ''}
  <div class="card">
    <h2>Recent documents</h2>
    ${docTable(recent, true)}
  </div>`;
}

/* ---------- Document lists ---------- */
function docTable(list, showKind) {
  if (!list.length) return `<div class="empty">Nothing here yet.</div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${showKind ? '<th>Type</th>' : ''}<th>No.</th><th>Date</th><th>Party</th><th class="num">Total</th><th class="num">Remaining</th><th></th></tr></thead>
    <tbody>${list.map((d) => {
      const t = docTotals(d);
      const p = party(d.partyId);
      const showDue = KINDS[d.kind].ledger;
      return `<tr class="click" onclick="go('#/doc/view/${d.id}')">
        ${showKind ? `<td><span class="tag">${KINDS[d.kind].label}</span></td>` : ''}
        <td>${h(d.no)}</td><td>${fdate(d.date)}</td><td>${h(p ? p.name : '-')}</td>
        <td class="num">${rs(t.total)}</td>
        <td class="num">${showDue ? (t.due > 0.004 ? `<span class="pos">${rs(t.due)}</span>` : '<span class="tag green">Paid</span>') : '<span class="muted">–</span>'}</td>
        <td class="num"><a class="btn small" href="#/doc/edit/${d.id}" onclick="event.stopPropagation()">✏ Edit</a></td>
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
  if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (e) {} }
};

/* ---------- Document editor (with automatic draft saving) ---------- */
function docEdit(mode, arg) {
  let d;
  if (mode === 'new') {
    if (!KINDS[arg]) return denied();
    d = { id: '', kind: arg, no: '(new)', date: today(), partyId: '', items: [{ desc: '', qty: 1, unit: '', rate: '' }],
      discount: 0, taxPct: db.settings.taxPct || 0, paid: 0, notes: '' };
  } else if (mode === 'edit') {
    d = db.docs.find((x) => x.id === arg);
    if (!d) return `<div class="card">Document not found.</div>`;
  } else return `<div class="card">Page not found.</div>`;

  const draftKey = DRAFT_PREFIX + (d.id || 'new-' + d.kind);
  let draft = null;
  try { draft = JSON.parse(lsGet(draftKey) || 'null'); } catch (e) { draft = null; }
  if (draft && draft.kind === d.kind) d = draft; else draft = null;

  const k = KINDS[d.kind];
  const p = party(d.partyId);
  const partyList = db.parties.filter((x) => x.type === k.party);
  const pf = (f) => draft && draft['_' + f] !== undefined ? draft['_' + f] : (p ? p[f] : '');
  window._editing = structuredClone(d);
  window._draftKey = draftKey;

  return `
  <div class="head"><h1>${d.id ? 'Edit' : 'New'} ${k.label} <span class="muted" style="font-size:16px">${h(d.no)}</span></h1></div>
  ${draft ? `<div class="banner no-print"><span>✔ Your unsaved changes were restored automatically.</span><button type="button" class="small" onclick="discardDraft()">Discard changes</button></div>` : ''}
  <form id="docForm" class="card">
    <div class="row">
      <div class="field">
        <label for="f-party">${k.party === 'dealer' ? 'Dealer / Supplier' : 'Customer'} name</label>
        <input id="f-party" list="partyList" value="${h(pf('name'))}" required autocomplete="off" placeholder="Type a name">
        <datalist id="partyList">${partyList.map((x) => `<option value="${h(x.name)}">`).join('')}</datalist>
      </div>
      <div class="field"><label for="f-phone">Phone</label><input id="f-phone" value="${h(pf('phone'))}"></div>
      <div class="field"><label for="f-date">Date</label><input id="f-date" type="date" value="${h(d.date)}" required></div>
    </div>
    <div class="field"><label for="f-address">Address</label><input id="f-address" value="${h(pf('address'))}"></div>

    <h3 style="margin-top:8px">Items</h3>
    <p class="note" style="margin-top:-6px">Start typing a product name to pick it from your inventory. Stock updates automatically.</p>
    <datalist id="productList">${db.products.map((x) => `<option value="${h(x.name)}">In stock: ${fmt(stockOf(x))} ${h(x.unit)}</option>`).join('')}</datalist>
    <div class="table-wrap">
      <table class="items-table">
        <thead><tr><th style="min-width:200px">Description</th><th style="width:90px">Qty</th><th style="width:90px">Unit</th><th style="width:120px">Rate</th><th class="num" style="width:120px">Amount</th><th></th></tr></thead>
        <tbody id="itemRows"></tbody>
      </table>
    </div>
    <button type="button" class="small" id="addItem" style="margin-top:8px">+ Add item</button>

    <div class="row" style="margin-top:16px">
      <div class="field"><label for="f-discount">Discount (${h(db.settings.currency)})</label><input id="f-discount" type="number" step="any" value="${h(d.discount)}"></div>
      <div class="field"><label for="f-tax">Tax %</label><input id="f-tax" type="number" step="any" value="${h(d.taxPct)}"></div>
      ${k.ledger ? `<div class="field"><label for="f-paid">${d.kind === 'purchase' ? 'Paid now' : 'Received now'} (${h(db.settings.currency)})</label><input id="f-paid" type="number" step="any" value="${h(d.paid)}"></div>` : ''}
    </div>
    <div class="totals" id="totals"></div>
    <div class="field" style="margin-top:12px"><label for="f-notes">Notes</label><textarea id="f-notes">${h(d.notes)}</textarea></div>

    <div class="actions">
      <button class="primary">Save</button>
      <a class="btn" href="${d.id ? `#/doc/view/${d.id}` : `#/list/${d.kind}`}" onclick="clearDraft()">Cancel</a>
    </div>
  </form>`;
}
window.clearDraft = () => { if (window._draftKey) lsDel(window._draftKey); };
window.discardDraft = () => { clearDraft(); render(); };

function bindDocEdit() {
  const d = window._editing;
  const body = $('#itemRows');
  const stockHint = (it) => {
    const pr = it.productId && product(it.productId);
    return pr ? `<div class="note" style="margin:2px 0 0">In stock: ${fmt(stockOf(pr))} ${h(pr.unit)}</div>` : '';
  };
  const drawRows = () => {
    body.innerHTML = d.items.map((it, i) => `
      <tr>
        <td><input data-i="${i}" data-f="desc" list="productList" autocomplete="off" value="${h(it.desc)}" placeholder="Item / work"><span data-hint="${i}">${stockHint(it)}</span></td>
        <td><input data-i="${i}" data-f="qty" type="number" step="any" value="${h(it.qty)}"></td>
        <td><input data-i="${i}" data-f="unit" value="${h(it.unit)}" placeholder="pcs, ft…"></td>
        <td><input data-i="${i}" data-f="rate" type="number" step="any" value="${h(it.rate)}"></td>
        <td class="num" data-amt="${i}">${rs(num(it.qty) * num(it.rate))}</td>
        <td><button type="button" class="small danger" data-del="${i}" aria-label="Remove item">✕</button></td>
      </tr>`).join('');
  };
  const collect = () => {
    d.discount = $('#f-discount').value;
    d.taxPct = $('#f-tax').value;
    if ($('#f-paid')) d.paid = $('#f-paid').value;
    d.date = $('#f-date').value;
    d.notes = $('#f-notes').value;
  };
  const saveDraft = () => {
    collect();
    lsSet(window._draftKey, JSON.stringify({ ...d, _name: $('#f-party').value, _phone: $('#f-phone').value, _address: $('#f-address').value }));
  };
  const drawTotals = () => {
    collect();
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
    const it = d.items[i];
    it[el.dataset.f] = el.value;
    if (el.dataset.f === 'desc') {
      const pr = findProduct(el.value);
      it.productId = pr ? pr.id : '';
      if (pr) {
        const price = d.kind === 'purchase' ? pr.costPrice : pr.salePrice;
        if (!it.unit) { it.unit = pr.unit || ''; $(`[data-i="${i}"][data-f="unit"]`).value = it.unit; }
        if (!num(it.rate) && num(price)) { it.rate = price; $(`[data-i="${i}"][data-f="rate"]`).value = price; }
      }
      $(`[data-hint="${i}"]`).innerHTML = stockHint(it);
    }
    $(`[data-amt="${i}"]`).textContent = rs(num(it.qty) * num(it.rate));
    drawTotals();
  });
  body.addEventListener('click', (e) => {
    const del = e.target.dataset.del;
    if (del === undefined) return;
    d.items.splice(+del, 1);
    if (!d.items.length) d.items.push({ desc: '', qty: 1, unit: '', rate: '' });
    drawRows(); drawTotals(); saveDraft();
  });
  $('#addItem').onclick = () => { d.items.push({ desc: '', qty: 1, unit: '', rate: '' }); drawRows(); drawTotals(); $$('#itemRows input[data-f="desc"]').pop().focus(); };
  ['#f-discount', '#f-tax', '#f-paid'].forEach((s) => { const el = $(s); if (el) el.oninput = drawTotals; });

  // Every change is kept as a draft, so nothing is lost if the app is closed.
  $('#docForm').addEventListener('input', saveDraft);
  $('#docForm').addEventListener('change', saveDraft);

  $('#f-party').addEventListener('change', () => {
    const p = db.parties.find((x) => x.type === KINDS[d.kind].party && x.name.toLowerCase() === $('#f-party').value.trim().toLowerCase());
    if (p) { $('#f-phone').value = p.phone || ''; $('#f-address').value = p.address || ''; saveDraft(); }
  });

  $('#docForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#f-party').value.trim();
    if (!name) return;
    collect();
    const type = KINDS[d.kind].party;
    let p = db.parties.find((x) => x.type === type && x.name.toLowerCase() === name.toLowerCase());
    if (!p) { p = { id: uid(), type, name, phone: '', address: '', opening: 0 }; db.parties.push(p); }
    if ($('#f-phone').value.trim()) p.phone = $('#f-phone').value.trim();
    if ($('#f-address').value.trim()) p.address = $('#f-address').value.trim();

    const doc = { ...d };
    Object.keys(doc).forEach((key) => { if (key.startsWith('_')) delete doc[key]; });
    doc.partyId = p.id;
    doc.items = doc.items.filter((it) => String(it.desc).trim() || num(it.rate));
    doc.discount = num(doc.discount); doc.taxPct = num(doc.taxPct); doc.paid = num(doc.paid);
    if (!doc.items.length) { alert('Please add at least one item.'); return; }

    if (!doc.id) {
      doc.id = uid(); doc.no = nextNo(doc.kind); db.docs.push(doc);
    } else {
      const i = db.docs.findIndex((x) => x.id === doc.id);
      if (i >= 0) db.docs[i] = doc; else db.docs.push(doc);
    }
    save();
    clearDraft();
    location.hash = `#/doc/view/${doc.id}`;
  };
}

/* ---------- Document view / print ---------- */
function docHeader(s, title, no, date) {
  const logo = s.logo ? `<img class="doc-logo" src="${h(s.logo)}" alt="" style="height:${clampLogo(s.logoSize)}px">` : '';
  const nameBlock = (s.showName || !s.logo)
    ? `<div><div class="co">${h(s.company)}</div>${s.tagline ? `<div class="tagline">${h(s.tagline)}</div>` : ''}</div>`
    : (s.tagline ? `<div class="tagline">${h(s.tagline)}</div>` : '');
  const contact = [s.address, s.phone, s.email, s.ntn ? 'NTN: ' + s.ntn : ''].filter(Boolean).map(h).join(' · ');
  return `
    <div class="doc-head">
      <div class="brand">${logo}${nameBlock}</div>
      <div><div class="kind">${h(title)}</div>
        <div style="text-align:right"><b>No:</b> ${h(no)}<br><b>Date:</b> ${fdate(date)}</div></div>
    </div>
    ${contact ? `<div class="co-contact">${contact}</div>` : ''}`;
}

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
      <a class="btn primary" href="#/doc/edit/${d.id}">✏ Edit</a>
      <button onclick="window.print()">Print / Save PDF</button>
      ${convert}
      <button class="danger" onclick="deleteDoc('${d.id}')">Delete</button>
    </div>
  </div>
  <div class="doc" style="--doc:${safeColor(s.color)}">
    ${docHeader(s, k.label, d.no, d.date)}
    <div class="doc-meta">
      <div>
        <div class="muted" style="font-size:13px">${k.party === 'dealer' ? 'Supplier' : 'Bill to'}</div>
        <b>${h(p.name)}</b><br>
        ${p.phone ? h(p.phone) + '<br>' : ''}${p.address ? h(p.address) : ''}
      </div>
    </div>
    <div class="table-wrap"><table class="doc-table">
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
    ${s.bank && d.kind !== 'purchase' ? `<div style="margin-top:16px"><b>Payment / bank details</b><div style="white-space:pre-wrap">${h(s.bank)}</div></div>` : ''}
    ${s.terms && d.kind !== 'purchase' ? `<div style="margin-top:16px"><b>Terms</b><div class="muted" style="white-space:pre-wrap">${h(s.terms)}</div></div>` : ''}
    ${s.showSign ? `<div class="sign"><div>Customer signature</div><div>For ${h(s.company)}</div></div>` : ''}
    ${s.footer ? `<div class="doc-footer">${h(s.footer)}</div>` : ''}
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

/* ---------- Inventory ---------- */
let invSearch = '';
function inventoryView() {
  const lowOnly = (location.hash.split('/')[2] === 'low');
  const q = invSearch.toLowerCase();
  const all = db.products.map((p) => ({ p, stock: stockOf(p) }));
  const lowCount = all.filter(({ p, stock }) => stock <= num(p.lowAt)).length;
  const value = all.reduce((s, { p, stock }) => s + Math.max(0, stock) * num(p.costPrice), 0);
  const list = all.filter(({ p, stock }) => (!q || p.name.toLowerCase().includes(q)) && (!lowOnly || stock <= num(p.lowAt)))
    .sort((a, b) => a.p.name.localeCompare(b.p.name));
  return `
  <div class="head"><h1>Inventory / Stock</h1></div>
  <div class="stats">
    <div class="stat"><div class="label">Products</div><div class="value">${db.products.length}</div></div>
    <div class="stat"><div class="label">Low stock</div><div class="value ${lowCount ? 'pos' : ''}">${lowCount}</div></div>
    <div class="stat"><div class="label">Stock value (at cost)</div><div class="value">${rs(value)}</div></div>
  </div>
  <div class="card">
    <h2>Add product</h2>
    <form class="row" onsubmit="addProduct(event)">
      <div><label for="np-name">Product name</label><input id="np-name" required></div>
      <div><label for="np-unit">Unit</label><input id="np-unit" placeholder="pcs, ft, kg, bag…"></div>
      <div><label for="np-sale">Sale price</label><input id="np-sale" type="number" step="any"></div>
      <div><label for="np-cost">Purchase price</label><input id="np-cost" type="number" step="any"></div>
      <div><label for="np-open">Stock now</label><input id="np-open" type="number" step="any" value="0"></div>
      <div><label for="np-low">Low stock alert at</label><input id="np-low" type="number" step="any" value="5"></div>
      <div style="flex:0 0 auto"><button class="primary">Add</button></div>
    </form>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:12px">
      <div><input placeholder="Search products…" value="${h(invSearch)}" oninput="invSearch=this.value; rerenderKeepFocus(this)"></div>
      <div style="flex:0 0 auto" class="actions">
        <a class="btn small ${lowOnly ? '' : 'primary'}" href="#/inventory">All</a>
        <a class="btn small ${lowOnly ? 'primary' : ''}" href="#/inventory/low">Low stock only</a>
      </div>
    </div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Product</th><th class="num">In stock</th><th class="num">Sale price</th><th class="num">Purchase price</th><th></th></tr></thead>
      <tbody>${list.map(({ p, stock }) => `<tr class="click" onclick="go('#/product/${p.id}')">
        <td>${h(p.name)}</td>
        <td class="num">${stock <= num(p.lowAt) ? `<span class="pos">${fmt(stock)} ${h(p.unit)}</span>` : `${fmt(stock)} ${h(p.unit)}`}</td>
        <td class="num">${rs(p.salePrice)}</td><td class="num">${rs(p.costPrice)}</td>
        <td>${stock <= 0 ? '<span class="tag red">Out of stock</span>' : stock <= num(p.lowAt) ? '<span class="tag red">Low</span>' : ''}</td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">${lowOnly ? 'No low-stock products. 👍' : 'No products yet. Add your first product above.'}</div>`}
  </div>`;
}
window.addProduct = (e) => {
  e.preventDefault();
  const name = $('#np-name').value.trim();
  if (findProduct(name)) { alert('A product with this name already exists.'); return; }
  db.products.push({ id: uid(), name, unit: $('#np-unit').value.trim(), salePrice: num($('#np-sale').value),
    costPrice: num($('#np-cost').value), opening: num($('#np-open').value), lowAt: num($('#np-low').value) });
  save(); render();
};

function productView(id) {
  const p = product(id);
  if (!p) return `<div class="card">Product not found.</div>`;
  const { rows, stock } = stockMoves(p);
  const used = rows.some((r) => r.link);
  return `
  <div class="head no-print"><a href="#/inventory">← Inventory</a></div>
  <div class="card">
    <h1>${h(p.name)}</h1>
    <div class="stats" style="margin:8px 0 0">
      <div class="stat"><div class="label">In stock</div><div class="value ${stock <= num(p.lowAt) ? 'pos' : ''}">${fmt(stock)} ${h(p.unit)}</div></div>
      <div class="stat"><div class="label">Low stock alert at</div><div class="value">${fmt(p.lowAt)}</div></div>
      <div class="stat"><div class="label">Stock value (at cost)</div><div class="value">${rs(Math.max(0, stock) * num(p.costPrice))}</div></div>
    </div>
  </div>
  <div class="card">
    <h2>Add or remove stock</h2>
    <p class="note" style="margin-top:-6px">Purchases add stock and invoices / sales remove it automatically. Use this for damage, returns or counting corrections.</p>
    <form class="row" onsubmit="adjustStock(event,'${p.id}')">
      <div><label for="a-type">Type</label><select id="a-type"><option value="1">Add stock (+)</option><option value="-1">Remove stock (−)</option></select></div>
      <div><label for="a-qty">Quantity</label><input id="a-qty" type="number" step="any" min="0" required></div>
      <div><label for="a-date">Date</label><input id="a-date" type="date" value="${today()}" required></div>
      <div><label for="a-note">Reason</label><input id="a-note" placeholder="damaged, returned…"></div>
      <div style="flex:0 0 auto"><button class="primary">Save</button></div>
    </form>
  </div>
  <div class="card">
    <h2>Stock history</h2>
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Details</th><th class="num">In</th><th class="num">Out</th><th class="num">Balance</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${fdate(r.date)}</td><td>${r.link ? `<a href="${r.link}">${h(r.desc)}</a>` : h(r.desc)}</td>
        <td class="num">${r.qty > 0 ? fmt(r.qty) : ''}</td><td class="num">${r.qty < 0 ? fmt(-r.qty) : ''}</td><td class="num">${fmt(r.bal)}</td>
        <td>${r.adjId ? `<button class="small danger" onclick="deleteAdj('${r.adjId}')" aria-label="Delete">✕</button>` : ''}</td></tr>`).join('')}</tbody>
    </table></div>` : `<div class="empty">No stock movements yet.</div>`}
  </div>
  <div class="card">
    <h2>Edit product</h2>
    <form class="row" onsubmit="saveProduct(event,'${p.id}')">
      <div><label for="ep-name">Name</label><input id="ep-name" value="${h(p.name)}" required></div>
      <div><label for="ep-unit">Unit</label><input id="ep-unit" value="${h(p.unit)}"></div>
      <div><label for="ep-sale">Sale price</label><input id="ep-sale" type="number" step="any" value="${h(p.salePrice)}"></div>
      <div><label for="ep-cost">Purchase price</label><input id="ep-cost" type="number" step="any" value="${h(p.costPrice)}"></div>
      <div><label for="ep-open">Opening stock</label><input id="ep-open" type="number" step="any" value="${h(p.opening)}"></div>
      <div><label for="ep-low">Low stock alert at</label><input id="ep-low" type="number" step="any" value="${h(p.lowAt)}"></div>
      <div style="flex:0 0 auto" class="actions"><button class="primary">Save</button>
        <button type="button" class="danger" onclick="deleteProduct('${p.id}')" ${used ? 'disabled title="Used in documents"' : ''}>Delete</button></div>
    </form>
  </div>`;
}
window.adjustStock = (e, id) => {
  e.preventDefault();
  db.stockAdj.push({ id: uid(), productId: id, date: $('#a-date').value, qty: num($('#a-type').value) * num($('#a-qty').value), note: $('#a-note').value.trim() });
  save(); render();
};
window.deleteAdj = (id) => { if (!confirm('Delete this stock entry?')) return; db.stockAdj = db.stockAdj.filter((a) => a.id !== id); save(); render(); };
window.saveProduct = (e, id) => {
  e.preventDefault();
  const p = product(id);
  const name = $('#ep-name').value.trim();
  const other = findProduct(name);
  if (other && other.id !== id) { alert('Another product already has this name.'); return; }
  Object.assign(p, { name, unit: $('#ep-unit').value.trim(), salePrice: num($('#ep-sale').value), costPrice: num($('#ep-cost').value),
    opening: num($('#ep-open').value), lowAt: num($('#ep-low').value) });
  save(); render();
};
window.deleteProduct = (id) => {
  if (!confirm('Delete this product?')) return;
  db.products = db.products.filter((p) => p.id !== id);
  db.stockAdj = db.stockAdj.filter((a) => a.productId !== id);
  save(); location.hash = '#/inventory';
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
      <div><label for="np-open">${isCust ? 'Old balance they owe' : 'Old balance we owe'}</label><input id="np-open" type="number" step="any" value="0"></div>
      <div style="flex:0 0 auto"><button class="primary">Add</button></div>
    </form>
  </div>
  <div class="card">
    <div style="margin-bottom:12px"><input placeholder="Search by name or phone…" value="${h(partySearch)}" oninput="partySearch=this.value; rerenderKeepFocus(this)"></div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Name</th><th>Phone</th><th class="num">${isCust ? 'They owe (baqaya)' : 'We owe'}</th></tr></thead>
      <tbody>${list.map(({ p, bal }) => `<tr class="click" onclick="go('#/party/${p.id}')">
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
      <div><label for="e-amt">Amount</label><input id="e-amt" type="number" step="any" min="0" required></div>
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
      <div><label for="ep-open">Opening balance</label><input id="ep-open" type="number" step="any" value="${h(p.opening)}"></div>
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
const CALC_GROUPS = [
  { name: 'Civil', tabs: { concrete: 'Concrete', bricks: 'Brick wall', steel: 'Steel bars', plaster: 'Plaster', units: 'Unit converter' } },
  { name: 'Electrical', tabs: { watts: 'Find Watts', amps: 'Find Ampere', volts: 'Find Voltage', ohm: "Ohm's law" } },
];
const ALL_TABS = Object.assign({}, ...CALC_GROUPS.map((g) => g.tabs));
const MIX = { '1:1:2': [1, 1, 2], '1:1.5:3': [1, 1.5, 3], '1:2:4': [1, 2, 4], '1:3:6': [1, 3, 6], '1:4:8': [1, 4, 8] };
const CFT_PER_BAG = 1.25; // one 50 kg cement bag ≈ 1.25 cft
const BREAKERS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600];
const nextBreaker = (a) => BREAKERS.find((b) => b >= a);
const SQ3 = Math.sqrt(3);

const UNITS = {
  'feet (ft)': ['len', 0.3048], 'metre (m)': ['len', 1], 'inch (in)': ['len', 0.0254], 'millimetre (mm)': ['len', 0.001], 'yard (yd)': ['len', 0.9144],
  'sq ft': ['area', 0.09290304], 'sq m': ['area', 1], 'sq yard': ['area', 0.83612736], 'marla (225 sq ft)': ['area', 225 * 0.09290304], 'kanal (20 marla)': ['area', 4500 * 0.09290304], 'acre': ['area', 4046.8564224],
  'cubic ft (cft)': ['vol', 0.0283168466], 'cubic m': ['vol', 1], 'litre': ['vol', 0.001], 'gallon (UK)': ['vol', 0.00454609],
  'kg': ['wt', 1], 'ton (metric)': ['wt', 1000], 'pound (lb)': ['wt', 0.45359237], 'maund (40 kg)': ['wt', 40],
};

const inp = (k, label, val = '') => `<div class="field"><label>${label}</label><input data-c="${k}" type="number" step="any" value="${val}"></div>`;
const sel = (k, label, opts, selected) => `<div class="field"><label>${label}</label><select data-c="${k}">${opts.map((o) => {
  const [v, t] = Array.isArray(o) ? o : [o, o];
  return `<option value="${h(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${h(t)}</option>`;
}).join('')}</select></div>`;
const block = (fn, title, body, cls = '') => `<div class="card calc-block ${cls}" data-fn="${fn}"><h2>${title}</h2><div class="row">${body}</div><div class="result"></div></div>`;
const PF = (v = '0.9') => inp('pf', 'Power factor (1 for heater / bulb)', v);

const CALC_FORMS = {
  concrete: () => block('concrete', 'Concrete', inp('L', 'Length (ft)', 10) + inp('W', 'Width (ft)', 10) + inp('T', 'Thickness / depth (inches)', 4) + sel('mix', 'Mix ratio', Object.keys(MIX), '1:2:4')),
  bricks: () => block('bricks', 'Brick wall', inp('L', 'Wall length (ft)', 10) + inp('H', 'Wall height (ft)', 10)
    + sel('T', 'Wall thickness', [['4.5', '4½ inch'], ['9', '9 inch'], ['13.5', '13½ inch']], '9')
    + sel('ratio', 'Mortar ratio (cement:sand)', [['4', '1:4'], ['5', '1:5'], ['6', '1:6']], '6') + inp('waste', 'Wastage %', 5)),
  steel: () => block('steel', 'Steel bars', sel('d', 'Bar diameter (mm)', [6, 8, 10, 12, 16, 20, 25, 32], 12) + inp('len', 'Length of one bar (ft)', 40) + inp('n', 'Number of bars', 10) + inp('rate', 'Rate per kg (optional)')),
  plaster: () => block('plaster', 'Plaster', inp('A', 'Area (sq ft)', 100) + inp('T', 'Thickness (inches)', 0.5) + sel('ratio', 'Ratio (cement:sand)', [['3', '1:3'], ['4', '1:4'], ['5', '1:5'], ['6', '1:6']], '4')),
  units: () => block('units', 'Unit converter', inp('v', 'Value', 1) + sel('from', 'From', Object.keys(UNITS), 'feet (ft)')),
  watts: () => `<div class="calc-grid">
    ${block('watts1', 'Single phase', inp('V', 'Voltage (V)', 230) + inp('I', 'Current (A)', 10) + PF())}
    ${block('watts3', 'Three phase', inp('V', 'Line voltage (V)', 400) + inp('I', 'Current per line (A)', 10) + PF())}
    ${block('wattsdc', 'DC (battery / solar)', inp('V', 'Voltage (V)', 12) + inp('I', 'Current (A)', 10))}
  </div>`,
  amps: () => `<div class="calc-grid">
    ${block('amps1', 'Single phase', inp('P', 'Load (watts)', 2000) + inp('V', 'Voltage (V)', 230) + PF())}
    ${block('amps3', 'Three phase', inp('P', 'Load (watts)', 10000) + inp('V', 'Line voltage (V)', 400) + PF())}
    ${block('ampsdc', 'DC (battery / solar)', inp('P', 'Load (watts)', 500) + inp('V', 'Voltage (V)', 12))}
  </div>`,
  volts: () => `<div class="calc-grid">
    ${block('volts1', 'Single phase', inp('P', 'Load (watts)', 2000) + inp('I', 'Current (A)', 9.66) + PF())}
    ${block('volts3', 'Three phase', inp('P', 'Load (watts)', 10000) + inp('I', 'Current per line (A)', 16) + PF())}
    ${block('voltsdc', 'DC', inp('P', 'Load (watts)', 120) + inp('I', 'Current (A)', 10))}
  </div>`,
  ohm: () => block('ohm', "Ohm's law – fill any two", inp('V', 'Voltage V (volts)', 230) + inp('I', 'Current I (amps)') + inp('R', 'Resistance R (ohms)', 50)),
};

const ampRows = (I) => [
  ['Current', `${fmt(I)} A`],
  ['Breaker (×1.25, next size)', isFinite(I) && I > 0 ? `${nextBreaker(I * 1.25) || '>1600'} A` : '–'],
];

const CALC_FN = {
  concrete(n, v) {
    const wet = n('L') * n('W') * n('T') / 12;
    const dry = wet * 1.54;
    const [c, s, a] = MIX[v('mix')];
    const sum = c + s + a;
    return { rows: [
      ['Wet volume', `${fmt(wet)} cft (${fmt(wet * 0.0283168, 3)} m³)`],
      ['Dry volume (×1.54)', `${fmt(dry)} cft`],
      ['Cement', `${fmt(dry * c / sum / CFT_PER_BAG, 1)} bags (50 kg)`],
      ['Sand', `${fmt(dry * s / sum)} cft`],
      ['Crush / aggregate', `${fmt(dry * a / sum)} cft`],
    ], note: 'Based on 1 cement bag = 1.25 cft. Add 3–5% for wastage.' };
  },
  bricks(n) {
    const vol = n('L') * n('H') * n('T') / 12;
    const withMortar = (9.5 * 4.75 * 3.25) / 1728;
    const brickOnly = (9 * 4.5 * 3) / 1728;
    const count = vol / withMortar;
    const mortarDry = (vol - count * brickOnly) * 1.33;
    const r = n('ratio');
    return { rows: [
      ['Wall volume', `${fmt(vol)} cft`],
      ['Bricks (incl. wastage)', `${fmt(Math.ceil(count * (1 + n('waste') / 100)), 0)} bricks`],
      ['Cement', `${fmt(mortarDry / (1 + r) / CFT_PER_BAG, 1)} bags`],
      ['Sand', `${fmt(mortarDry * r / (1 + r))} cft`],
    ], note: 'Standard brick 9 × 4½ × 3 inch with ⅜ inch mortar joint. Subtract doors and windows first.' };
  },
  steel(n) {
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
    return { rows, note: 'Formula: weight (kg/m) = d² ÷ 162, where d is in mm.' };
  },
  plaster(n) {
    const wet = n('A') * n('T') / 12;
    const dry = wet * 1.33 * 1.2;
    const r = n('ratio');
    return { rows: [
      ['Wet mortar volume', `${fmt(wet)} cft`],
      ['Dry volume (+33%, +20% extra)', `${fmt(dry)} cft`],
      ['Cement', `${fmt(dry / (1 + r) / CFT_PER_BAG, 1)} bags`],
      ['Sand', `${fmt(dry * r / (1 + r))} cft`],
    ] };
  },
  units(n, v) {
    const [group, factor] = UNITS[v('from')];
    const base = n('v') * factor;
    return { rows: Object.entries(UNITS).filter(([, [g]]) => g === group).map(([name, [, f]]) => [name, fmt(base / f, 4)]),
      note: 'This uses 1 marla = 225 sq ft. Marla size can differ by area.' };
  },
  // Watts
  watts1(n) { const P = n('V') * n('I') * (n('pf') || 1);
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)], ['kVA', fmt(n('V') * n('I') / 1000, 3)], ['Horse power (HP)', fmt(P / 746)]], note: 'P = V × I × pf' }; },
  watts3(n) { const P = SQ3 * n('V') * n('I') * (n('pf') || 1);
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)], ['kVA', fmt(SQ3 * n('V') * n('I') / 1000, 3)], ['Horse power (HP)', fmt(P / 746)]], note: 'P = √3 × V × I × pf' }; },
  wattsdc(n) { const P = n('V') * n('I');
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)]], note: 'P = V × I' }; },
  // Ampere
  amps1(n) { const I = n('P') / (n('V') * (n('pf') || 1)); return { rows: ampRows(I), note: 'I = P ÷ (V × pf)' }; },
  amps3(n) { const I = n('P') / (SQ3 * n('V') * (n('pf') || 1)); return { rows: ampRows(I), note: 'I = P ÷ (√3 × V × pf), current in each line' }; },
  ampsdc(n) { const I = n('P') / n('V'); return { rows: ampRows(I), note: 'I = P ÷ V' }; },
  // Voltage
  volts1(n) { const V = n('P') / (n('I') * (n('pf') || 1)); return { rows: [['Voltage', `${fmt(V)} V`]], note: 'V = P ÷ (I × pf)' }; },
  volts3(n) { const V = n('P') / (SQ3 * n('I') * (n('pf') || 1));
    return { rows: [['Line voltage (phase to phase)', `${fmt(V)} V`], ['Phase voltage (phase to neutral)', `${fmt(V / SQ3)} V`]], note: 'V = P ÷ (√3 × I × pf)' }; },
  voltsdc(n) { const V = n('P') / n('I'); return { rows: [['Voltage', `${fmt(V)} V`]], note: 'V = P ÷ I' }; },
  ohm(n, v) {
    const has = (k) => v(k) !== '' && isFinite(parseFloat(v(k)));
    let V = n('V'), I = n('I'), R = n('R');
    if (has('V') && has('I') && !has('R')) R = V / I;
    else if (has('V') && has('R') && !has('I')) I = V / R;
    else if (has('I') && has('R') && !has('V')) V = I * R;
    else if (!(has('V') && has('I') && has('R'))) return { rows: [['Result', 'Fill any two boxes and leave one empty']] };
    return { rows: [['Voltage V', `${fmt(V, 3)} V`], ['Current I', `${fmt(I, 3)} A`], ['Resistance R', `${fmt(R, 3)} Ω`], ['Power P = V × I', `${fmt(V * I)} W`]],
      note: 'V = I × R. Leave the box you want to find empty.' };
  },
};

function calcView(tab) {
  if (!ALL_TABS[tab]) tab = 'concrete';
  return `
  <div class="head"><h1>Engineer Calculator</h1></div>
  ${CALC_GROUPS.map((g) => `<div class="tab-group"><div class="tab-label">${g.name}</div><div class="tabs">
    ${Object.entries(g.tabs).map(([k, l]) => `<a class="btn ${k === tab ? 'primary' : ''}" href="#/calc/${k}">${l}</a>`).join('')}
  </div></div>`).join('')}
  <div id="calc">${CALC_FORMS[tab]()}</div>`;
}

function bindCalc() {
  $$('.calc-block').forEach((box) => {
    const fn = CALC_FN[box.dataset.fn];
    const v = (k) => { const el = $(`[data-c="${k}"]`, box); return el ? el.value : ''; };
    const n = (k) => num(v(k));
    const run = () => {
      let res;
      try { res = fn(n, v); } catch (e) { res = { rows: [['Error', e.message]] }; }
      const clean = (x) => (typeof x === 'string' && /NaN|Infinity/.test(x)) ? '–' : x;
      $('.result', box).innerHTML = res.rows.map(([a, b]) => `<div><span>${a}</span><b>${clean(b)}</b></div>`).join('')
        + (res.note ? `<div class="note">${res.note}</div>` : '');
    };
    box.addEventListener('input', run);
    box.addEventListener('change', run);
    run();
  });
}

/* ---------- Settings & backup ---------- */
function settingsView() {
  const s = db.settings;
  window._logoTmp = s.logo;
  return `
  <div class="head"><h1>Settings & Backup</h1></div>
  <form class="card" id="settingsForm" onsubmit="saveSettings(event)">
    <h2>Company details</h2>
    <div class="row">
      <div class="field"><label for="s-company">Company name</label><input id="s-company" value="${h(s.company)}" required></div>
      <div class="field"><label for="s-tagline">Tagline / slogan</label><input id="s-tagline" value="${h(s.tagline)}" placeholder="e.g. Electrical & Mechanical Works"></div>
      <div class="field"><label for="s-phone">Phone</label><input id="s-phone" value="${h(s.phone)}"></div>
    </div>
    <div class="row">
      <div class="field"><label for="s-address">Address</label><input id="s-address" value="${h(s.address)}"></div>
      <div class="field"><label for="s-email">Email</label><input id="s-email" value="${h(s.email)}"></div>
      <div class="field"><label for="s-ntn">NTN / Tax number</label><input id="s-ntn" value="${h(s.ntn)}"></div>
    </div>

    <h2 style="margin-top:12px">Invoice design</h2>
    <div class="row">
      <div class="field">
        <label>Logo</label>
        <div class="actions">
          <label class="btn" style="margin:0;color:var(--text)">Upload logo<input id="s-logo" type="file" accept="image/*" style="display:none"></label>
          <button type="button" class="danger" id="s-logo-remove">Remove logo</button>
        </div>
      </div>
      <div class="field"><label for="s-logoSize">Logo size: <b id="s-logoSize-val">${clampLogo(s.logoSize)}</b> px</label>
        <input id="s-logoSize" type="range" min="20" max="250" step="5" value="${clampLogo(s.logoSize)}"></div>
      <div class="field"><label for="s-color">Invoice colour</label><input id="s-color" type="color" value="${safeColor(s.color)}" style="height:42px;padding:4px"></div>
    </div>
    <div class="row">
      <label class="check"><input type="checkbox" id="s-showName" ${s.showName ? 'checked' : ''}> Show company name next to logo</label>
      <label class="check"><input type="checkbox" id="s-showSign" ${s.showSign ? 'checked' : ''}> Show signature lines</label>
    </div>
    <div class="row">
      <div class="field"><label for="s-currency">Currency sign</label><input id="s-currency" value="${h(s.currency)}" maxlength="6"></div>
      <div class="field"><label for="s-tax">Default tax %</label><input id="s-tax" type="number" step="any" value="${h(s.taxPct)}"></div>
    </div>
    <div class="field"><label for="s-bank">Bank / payment details (printed on invoices)</label><textarea id="s-bank" placeholder="Bank: …&#10;Account title: …&#10;IBAN: …">${h(s.bank)}</textarea></div>
    <div class="field"><label for="s-terms">Terms & conditions</label><textarea id="s-terms">${h(s.terms)}</textarea></div>
    <div class="field"><label for="s-footer">Footer line</label><input id="s-footer" value="${h(s.footer)}"></div>

    <label>Preview</label>
    <div class="doc preview" id="s-preview"></div>

    <h2 style="margin-top:16px">Login PINs</h2>
    <div class="row">
      <div class="field"><label for="s-pin-admin">Admin PIN (everything)</label><input id="s-pin-admin" value="${h(s.pins.admin)}" required></div>
      <div class="field"><label for="s-pin-office">Office PIN (business, stock & khata)</label><input id="s-pin-office" value="${h(s.pins.office)}" required></div>
      <div class="field"><label for="s-pin-engineer">Engineer PIN (calculator only)</label><input id="s-pin-engineer" value="${h(s.pins.engineer)}" required></div>
    </div>
    <button class="primary">Save settings</button>
  </form>

  <div class="card">
    <h2>Backup</h2>
    <p class="muted">Everything you make is saved automatically on this device, even if you close the app. A backup file keeps it safe if the phone is lost or the browser data is cleared. The app reminds you every week.</p>
    <p><b>Last backup:</b> ${s.lastBackup ? `${fdate(s.lastBackup)} (${daysSince(s.lastBackup)} days ago)` : 'never'}</p>
    <div class="actions">
      <button class="primary" onclick="exportData()">Download backup</button>
      <label class="btn" style="margin:0;color:var(--text)">Restore from backup<input type="file" accept="application/json,.json" style="display:none" onchange="importData(this)"></label>
      <button class="danger" onclick="resetData()">Delete all data</button>
    </div>
  </div>`;
}

function readSettingsForm() {
  return {
    ...db.settings,
    company: $('#s-company').value.trim(), tagline: $('#s-tagline').value.trim(), phone: $('#s-phone').value.trim(),
    address: $('#s-address').value.trim(), email: $('#s-email').value.trim(), ntn: $('#s-ntn').value.trim(),
    logo: window._logoTmp || '', logoSize: clampLogo($('#s-logoSize').value), color: safeColor($('#s-color').value),
    showName: $('#s-showName').checked, showSign: $('#s-showSign').checked,
    currency: $('#s-currency').value.trim() || 'Rs', taxPct: num($('#s-tax').value),
    bank: $('#s-bank').value, terms: $('#s-terms').value, footer: $('#s-footer').value.trim(),
  };
}

function bindSettings() {
  const preview = () => {
    const s = readSettingsForm();
    $('#s-logoSize-val').textContent = s.logoSize;
    $('#s-preview').style.setProperty('--doc', s.color);
    $('#s-preview').innerHTML = docHeader(s, 'Invoice', 'INV-0001', today())
      + `<table class="doc-table" style="margin-top:8px"><thead><tr><th>#</th><th>Description</th><th class="num">Amount</th></tr></thead>
         <tbody><tr><td>1</td><td>Sample item</td><td class="num">${h(s.currency)} 1,000</td></tr></tbody></table>`
      + (s.footer ? `<div class="doc-footer">${h(s.footer)}</div>` : '');
  };
  $('#settingsForm').addEventListener('input', preview);
  $('#settingsForm').addEventListener('change', preview);
  $('#s-logo').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Shrink big photos so they don't fill up the device storage.
        const max = 600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        window._logoTmp = c.toDataURL('image/png');
        preview();
      };
      img.onerror = () => alert('Could not read this image. Please try a PNG or JPG.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $('#s-logo-remove').onclick = () => { window._logoTmp = ''; preview(); };
  preview();
}

window.saveSettings = (e) => {
  e.preventDefault();
  const s = readSettingsForm();
  s.pins = { admin: $('#s-pin-admin').value.trim(), office: $('#s-pin-office').value.trim(), engineer: $('#s-pin-engineer').value.trim() };
  db.settings = s;
  save(); render(); alert('Settings saved.');
};
window.exportData = () => {
  db.settings.lastBackup = today();
  save();
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `khaleeq-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  render();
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
  db = structuredClone(DEFAULT_DB); db.settings.firstUse = today(); save(); render();
};

/* Some previews (sandboxed frames) block normal form submission and links,
 * which made the Log in / Save buttons do nothing. Handle them ourselves. */
function submitForm(form) {
  if (!form.reportValidity()) return;
  form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
}
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#/"]');
  if (link) {
    e.preventDefault();
    closeMenu();
    go(link.getAttribute('href'));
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
