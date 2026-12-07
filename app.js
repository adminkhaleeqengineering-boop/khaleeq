/* Khaleeq Engineering business app
 * Quotes, estimates, invoices, sales, purchases, inventory, expenses, reports,
 * customer & dealer khata, activity log and an engineer calculator.
 * Data is saved in this browser (localStorage) automatically after every change.
 * UI language: English or Urdu (see i18n.js).
 */
'use strict';

const KEY = 'khaleeq-db-v1';
const SESSION_KEY = 'khaleeq-role';
const DRAFT_PREFIX = 'khaleeq-draft-';
const LANG_KEY = 'khaleeq-lang';

/* ---------- Small storage helpers ---------- */
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) {} };

/* ---------- Language ---------- */
let lang = lsGet(LANG_KEY) === 'ur' ? 'ur' : 'en';
const UR = (typeof window !== 'undefined' && window.UR_TEXT) || {};
function tr(l, s, vars) {
  let out = (l === 'ur' && UR[s]) || s;
  if (vars) for (const k in vars) out = out.split('{' + k + '}').join(vars[k]);
  return out;
}
const t = (s, vars) => tr(lang, s, vars);                       // app language
const dt = (s, vars) => tr(db.settings.docLang || 'en', s, vars); // printed document language
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
}
window.toggleLang = () => { lang = lang === 'ur' ? 'en' : 'ur'; lsSet(LANG_KEY, lang); applyLang(); render(); };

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
    logo: '',
    logoSize: 70,
    showName: true,
    showSign: true,
    showWords: true,
    color: '#1f4e79',
    docLang: 'en',
    pins: { admin: '1234', office: '1111', engineer: '2222' },
    firstUse: '',
    lastBackup: '',
    backupSnooze: '',
  },
  parties: [],   // {id, type:'customer'|'dealer', name, phone, address, opening}
  docs: [],      // {id, kind, no, date, partyId, items:[{desc,qty,unit,rate,productId}], discount, taxPct, paid, notes, status}
  entries: [],   // {id, partyId, date, kind:'pay'|'charge', amount, note, docId}
  products: [],  // {id, name, unit, salePrice, costPrice, opening, lowAt}
  stockAdj: [],  // {id, productId, date, qty, note}
  expenses: [],  // {id, date, category, amount, note}
  log: [],       // {id, at, user, action, detail}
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
const QUOTE_STATUS = { pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected' };
const EXPENSE_CATS = ['Rent', 'Salary', 'Fuel / Petrol', 'Electricity', 'Gas', 'Water', 'Internet / Phone', 'Transport', 'Food', 'Repair & Maintenance', 'Tools', 'Tax / Fees', 'Other'];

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
  { href: '#/expenses',          label: 'Expenses',            roles: BIZ },
  { href: '#/reports',           label: 'Reports & Profit',    roles: BIZ },
  { href: '#/calc',              label: 'Engineer Calculator', roles: ['admin', 'engineer'] },
  { href: '#/log',               label: 'Activity Log',        roles: ['admin'] },
  { href: '#/users',             label: 'Users',               roles: ['admin'], cloudOnly: true },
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
  ['parties', 'docs', 'entries', 'products', 'stockAdj', 'expenses', 'log'].forEach((k) => { if (!Array.isArray(out[k])) out[k] = []; });
  if (!out.counters || typeof out.counters !== 'object') out.counters = {};
  if (!out.settings.firstUse) out.settings.firstUse = new Date().toISOString().slice(0, 10);
  return out;
}
let db = load();
let _alloc = null; // cache of payment allocations, cleared on every save
function saveLocal() {
  _alloc = null;
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { if (storageOK) alert(t('Could not save data on this device (storage full?). Please download a backup from Settings.')); }
}
function save() {
  saveLocal();
  if (typeof scheduleSync === 'function') scheduleSync();
}
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}

let role = null;
try { role = sessionStorage.getItem(SESSION_KEY); } catch (e) { role = null; }

/* ---------- Online account & sync (Supabase) ----------
 * When the Supabase library is present, each person logs in with their own
 * email and password, and Admin/Office data is synced between devices.
 * Every change is saved on the device first, so the app keeps working offline
 * and sends the changes when the internet comes back. */
const CLOUD = {
  url: 'https://zkkyzhenmhevuvjgdjsr.supabase.co',
  key: 'sb_publishable_yF9hd1OoxS4CwMMmmJpLTg_Tl0G39nv',
};
const ME_KEY = 'khaleeq-me';
const SYNC_KEY = 'khaleeq-sync';
const STAFF = ['admin', 'office'];
let sb = null;
try {
  if (window.supabase && window.supabase.createClient && CLOUD.url) {
    sb = window.supabase.createClient(CLOUD.url, CLOUD.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
} catch (e) { sb = null; }
const cloud = !!sb;
if (cloud) role = null; // roles come from the account, not from PINs
let me = null;            // {id, email, name, role}
let session = null;
let cloudReady = !cloud;  // true once we know whether someone is logged in
let recovery = false;     // user opened a password-reset link
let pendingUsers = 0;     // admin: accounts waiting for approval
let syncState = 'idle';   // idle | syncing | ok | offline | error
let syncErr = '';
let lastSynced = '';
let syncMeta = { cursor: '', hashes: {} };
try { syncMeta = { cursor: '', hashes: {}, ...JSON.parse(lsGet(SYNC_KEY) || '{}') }; } catch (e) {}
const saveSyncMeta = () => lsSet(SYNC_KEY, JSON.stringify(syncMeta));
const SYNC_COLLS = ['parties', 'docs', 'entries', 'products', 'stockAdj', 'expenses', 'log'];
const LOCAL_SETTINGS = ['pins', 'firstUse', 'lastBackup', 'backupSnooze'];

function strHash(str) { // small, fast hash used to notice which records changed
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const sharedSettings = () => { const s = { ...db.settings }; LOCAL_SETTINGS.forEach((k) => delete s[k]); return s; };
function localRecords() {
  const out = {};
  SYNC_COLLS.forEach((c) => (db[c] || []).forEach((r) => { if (r && r.id) out[c + ':' + r.id] = { coll: c, data: r }; }));
  out.settings = { coll: 'settings', data: sharedSettings() };
  return out;
}
function pendingChanges() {
  const recs = localRecords();
  const rows = [];
  for (const [id, r] of Object.entries(recs)) {
    const hsh = strHash(JSON.stringify(r.data));
    if (syncMeta.hashes[id] !== hsh) rows.push({ id, coll: r.coll, data: r.data, deleted: false, _h: hsh });
  }
  for (const id of Object.keys(syncMeta.hashes)) {
    if (recs[id]) continue;
    if (id.startsWith('log:')) { delete syncMeta.hashes[id]; continue; } // old log lines trimmed on this device only
    rows.push({ id, coll: id.split(':')[0], data: null, deleted: true, _h: null });
  }
  return rows;
}
const canSync = () => cloud && session && STAFF.includes(role);

async function pushChanges() {
  const rows = pendingChanges();
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { error } = await sb.from('records').upsert(chunk.map(({ _h, ...r }) => r));
    if (error) throw new Error(error.message);
    chunk.forEach((r) => { if (r.deleted) delete syncMeta.hashes[r.id]; else syncMeta.hashes[r.id] = r._h; });
    saveSyncMeta();
  }
}

function applyRow(row) {
  const id = row.id;
  const known = syncMeta.hashes[id];
  if (id === 'settings') {
    if (strHash(JSON.stringify(sharedSettings())) !== known && known !== undefined) return false; // local change waiting
    if (row.deleted || !row.data) return false;
    const keep = {}; LOCAL_SETTINGS.forEach((k) => { keep[k] = db.settings[k]; });
    db.settings = { ...DEFAULT_DB.settings, ...row.data, ...keep };
    syncMeta.hashes[id] = strHash(JSON.stringify(sharedSettings()));
    return true;
  }
  const cut = id.indexOf(':');
  const coll = id.slice(0, cut), rid = id.slice(cut + 1);
  const arr = db[coll];
  if (!SYNC_COLLS.includes(coll) || !Array.isArray(arr)) return false;
  const idx = arr.findIndex((x) => x.id === rid);
  if (idx >= 0 && strHash(JSON.stringify(arr[idx])) !== known) return false; // edited here, not yet sent
  if (idx < 0 && known !== undefined) return false;                        // deleted here, not yet sent
  if (row.deleted) {
    if (idx >= 0) arr.splice(idx, 1);
    delete syncMeta.hashes[id];
  } else {
    if (idx >= 0) arr[idx] = row.data; else arr.push(row.data);
    syncMeta.hashes[id] = strHash(JSON.stringify(row.data));
  }
  return true;
}

async function pullChanges() {
  let changed = false;
  for (let guard = 0; guard < 100; guard++) {
    let since = syncMeta.cursor || '1970-01-01T00:00:00Z';
    // look back a few seconds in case of rows saved at the same moment
    if (syncMeta.cursor) since = new Date(Date.parse(syncMeta.cursor) - 5000).toISOString();
    const { data, error } = await sb.from('records').select('id,coll,data,deleted,updated_at')
      .gt('updated_at', since).order('updated_at', { ascending: true }).limit(1000);
    if (error) throw new Error(error.message);
    (data || []).forEach((row) => { if (applyRow(row)) changed = true; });
    if (data && data.length) syncMeta.cursor = data[data.length - 1].updated_at;
    saveSyncMeta();
    if (!data || data.length < 1000 || (data.length && data[data.length - 1].updated_at === since)) break;
  }
  if (changed) {
    db.log.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    if (db.log.length > 2000) db.log.length = 2000;
    saveLocal();
  }
  return changed;
}

let syncing = false, syncAgain = false, syncTimer = null;
function setSyncState(st, err) {
  syncState = st; syncErr = err || '';
  const el = document.getElementById('syncBadge');
  if (el) el.outerHTML = syncBadge();
}
function syncBadge() {
  if (!canSync()) return '';
  const n = pendingChanges().length;
  const map = {
    syncing: ['⟳', t('Syncing…'), ''],
    ok: ['✓', t('Synced'), 'ok'],
    offline: ['⚠', n ? t('Offline – {n} changes waiting', { n }) : t('Offline'), 'warn'],
    error: ['⚠', t('Sync problem'), 'warn'],
    idle: ['⟳', n || pendingFiles ? t('{n} changes waiting', { n: n + pendingFiles }) : t('Synced'), ''],
  };
  if (syncState === 'ok' && pendingFiles) map.ok = ['⚠', t('{n} photos not uploaded', { n: pendingFiles }), 'warn'];
  const [icon, label, cls] = map[syncState] || map.idle;
  return `<button id="syncBadge" class="small sync ${cls}" onclick="syncNow(true)" title="${h(syncErr || (pendingFiles && fileErr) || lastSynced)}">${icon} <span class="sync-label">${label}</span></button>`;
}
async function syncNow(manual) {
  if (!canSync()) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  setSyncState('syncing');
  let changed = false;
  try {
    const { data } = await sb.auth.getSession();
    if (data && data.session) session = data.session;
    await pushChanges();
    changed = await pullChanges();
    // Photos go up separately, so a photo problem never stops the invoices and khata from syncing.
    try { await syncFiles(); fileErr = ''; } catch (e) { fileErr = e.message; await countPendingFiles(); }
    lastSynced = new Date().toLocaleTimeString();
    if (role === 'admin') {
      const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pending');
      if (typeof count === 'number' && count !== pendingUsers) { pendingUsers = count; changed = true; }
    }
    setSyncState('ok');
  } catch (e) {
    setSyncState(navigator.onLine === false || /fetch|network|Failed/i.test(e.message) ? 'offline' : 'error', e.message);
    if (manual && syncState === 'error') alert(t('Sync problem') + ': ' + e.message);
  }
  syncing = false;
  if (changed) softRender();
  if (syncAgain) { syncAgain = false; syncNow(); }
}
window.syncNow = syncNow;
function scheduleSync() {
  if (!canSync()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 1500);
  setSyncState(syncState === 'syncing' ? 'syncing' : 'idle');
}
/* Re-draw the page after new data arrived, unless the user is typing. */
function softRender() {
  const a = document.activeElement;
  const typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('main');
  if (typing || /^#\/(doc\/(new|edit)|settings)/.test(location.hash)) { setSyncState(syncState); return; }
  render();
}

async function loadProfile(user) {
  let cached = null;
  try { cached = JSON.parse(lsGet(ME_KEY) || 'null'); } catch (e) {}
  try {
    const { data, error } = await sb.from('profiles').select('id,email,name,role').eq('id', user.id).maybeSingle();
    if (error) throw new Error(error.message);
    me = data || { id: user.id, email: user.email, name: '', role: 'pending', err: 'No profile found for this account (database setup not run when the account was made?)' };
    lsSet(ME_KEY, JSON.stringify(me));
  } catch (e) {
    me = cached && cached.id === user.id ? cached : { id: user.id, email: user.email, name: '', role: 'pending', unknown: true, err: e.message };
  }
  if (me && !me.err && !me.name && me.role === 'pending' && me.unknown === undefined) me.missing = true;
  role = ['admin', 'office', 'engineer'].includes(me.role) ? me.role : null;
}

async function startCloud() {
  try {
    const { data } = await sb.auth.getSession();
    session = data ? data.session : null;
  } catch (e) { session = null; }
  if (!session) {
    // Offline with a saved account: keep working on this device until the internet is back.
    let cached = null;
    try { cached = JSON.parse(lsGet(ME_KEY) || 'null'); } catch (e) {}
    if (cached && navigator.onLine === false && ['admin', 'office', 'engineer'].includes(cached.role)) { me = cached; role = cached.role; }
  } else {
    await loadProfile(session.user);
  }
  if (/access_token|error_description|type=recovery/.test(location.hash)) location.hash = '#/';
  cloudReady = true;
  render();
  await countPendingFiles();
  syncNow();
  sb.auth.onAuthStateChange((evt, s) => {
    if (evt === 'PASSWORD_RECOVERY') { session = s; recovery = true; render(); }
    else if (evt === 'TOKEN_REFRESHED' || evt === 'SIGNED_IN') { session = s; }
  });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => setSyncState('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => syncNow(), 60000);
}

/* ---------- Bill photos (attachments) ----------
 * A photo is made smaller on the device and kept in the browser's file store
 * (IndexedDB), so it is never lost even without internet. With online sync it
 * is then uploaded to Supabase Storage (bucket "bills") and other devices
 * download it when they open it. Records only keep a short list:
 *   files: [{ id, name, type, size, at }] */
const FILE_BUCKET = 'bills';
const FILE_DEL_KEY = 'khaleeq-file-del';
const FILE_MAX = 10 * 1024 * 1024;
const FILE_OWNERS = { doc: 'docs', expense: 'expenses', entry: 'entries' };
const fileUrls = new Map();   // file id -> object URL shown on screen
let pendingFiles = 0;         // photos saved here but not uploaded yet
let fileErr = '';             // last upload problem (shown under the photos)
let fileDbP = null;
function fileDb() {
  if (!fileDbP) fileDbP = new Promise((res, rej) => {
    if (!window.indexedDB) { rej(new Error('No file storage in this browser')); return; }
    const r = indexedDB.open('khaleeq-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return fileDbP;
}
async function idb(mode, fn) {
  const d = await fileDb();
  return new Promise((res, rej) => {
    const tx = d.transaction('files', mode);
    const req = fn(tx.objectStore('files'));
    tx.oncomplete = () => res(req ? req.result : undefined);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}
const fileGet = (id) => idb('readonly', (s) => s.get(id)).catch(() => null);
const filePut = (id, v) => idb('readwrite', (s) => s.put(v, id));
const fileDrop = (id) => idb('readwrite', (s) => s.delete(id)).catch(() => {});
const fileKeys = () => idb('readonly', (s) => s.getAllKeys()).catch(() => []);
const fileClear = () => idb('readwrite', (s) => s.clear()).catch(() => {});

const isPdf = (f) => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
const fileRec = (owner, id) => (db[FILE_OWNERS[owner]] || []).find((x) => x.id === id);
function allFileRefs() {
  const out = new Map();
  Object.entries(FILE_OWNERS).forEach(([owner, coll]) => (db[coll] || []).forEach((r) => (r.files || []).forEach((f) => out.set(f.id, { f, owner, rec: r }))));
  return out;
}

/* Make a phone photo small (max 1600 px, JPEG) so it uploads fast and uses little space. */
async function shrinkImage(file) {
  const isImg = /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
  if (!isImg) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    URL.revokeObjectURL(url);
    const w = img.naturalWidth, hgt = img.naturalHeight;
    const sc = Math.min(1, 1600 / Math.max(w, hgt));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(hgt * sc));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.75));
    if (blob && (blob.size < file.size || !/^image\/(jpeg|png|webp)$/.test(file.type))) return blob;
  } catch (e) { /* keep the original file */ }
  return file;
}
/* Save chosen files on this device; returns the short list to keep in the record. */
async function storeFiles(list) {
  const out = [];
  for (const file of Array.from(list || [])) {
    const blob = await shrinkImage(file);
    if (blob.size > FILE_MAX) { alert(t('{name} is too big (max 10 MB).', { name: file.name })); continue; }
    const id = uid() + uid().slice(-4);
    const type = blob.type || file.type || 'application/octet-stream';
    try { await filePut(id, { blob, type, pending: cloud, t: Date.now() }); }
    catch (e) { alert(t('Could not save the photo on this device:') + ' ' + e.message); continue; }
    out.push({ id, name: file.name || 'photo.jpg', type, size: blob.size, at: today() });
  }
  if (out.length && cloud) { pendingFiles += out.length; scheduleSync(); }
  return out;
}
function forgetFile(id) {
  fileDrop(id);
  if (fileUrls.has(id)) { URL.revokeObjectURL(fileUrls.get(id)); fileUrls.delete(id); }
  if (cloud) {
    let dels = [];
    try { dels = JSON.parse(lsGet(FILE_DEL_KEY) || '[]'); } catch (e) {}
    if (!dels.includes(id)) dels.push(id);
    lsSet(FILE_DEL_KEY, JSON.stringify(dels));
  }
}
const forgetFiles = (rec) => (rec && rec.files || []).forEach((f) => forgetFile(f.id));

/* Upload waiting photos and remove deleted ones (runs with every sync). */
async function syncFiles() {
  const refs = allFileRefs();
  for (const id of await fileKeys()) {
    const v = await fileGet(id);
    if (!v) continue;
    if (!refs.has(id)) {
      // Not used by any record (e.g. a draft that was cancelled): clean up after a day.
      if (Date.now() - (v.t || 0) > 86400000) await fileDrop(id);
      continue;
    }
    if (!v.pending) continue;
    const { error } = await sb.storage.from(FILE_BUCKET).upload(id, v.blob, { upsert: true, contentType: v.type || v.blob.type || 'application/octet-stream' });
    if (error) throw new Error(error.message);
    v.pending = false;
    await filePut(id, v);
  }
  let dels = [];
  try { dels = JSON.parse(lsGet(FILE_DEL_KEY) || '[]'); } catch (e) {}
  if (dels.length) {
    const { error } = await sb.storage.from(FILE_BUCKET).remove(dels);
    if (error) throw new Error(error.message);
    lsDel(FILE_DEL_KEY);
  }
  pendingFiles = 0;
}
async function countPendingFiles() {
  let n = 0;
  const refs = allFileRefs();
  for (const id of await fileKeys()) { const v = await fileGet(id); if (v && v.pending && refs.has(id)) n++; }
  pendingFiles = n;
  return n;
}

/* Get a picture to show: from this device, or download it from the server once. */
async function fileUrl(id) {
  if (fileUrls.has(id)) return fileUrls.get(id);
  let v = await fileGet(id);
  if (!v && cloud && session) {
    const { data, error } = await sb.storage.from(FILE_BUCKET).download(id);
    if (!error && data) { v = { blob: data, type: data.type, pending: false, t: Date.now() }; filePut(id, v).catch(() => {}); }
  }
  if (!v) return '';
  const u = URL.createObjectURL(v.blob);
  fileUrls.set(id, u);
  return u;
}
/* Fill in the small pictures after the page is drawn. */
function hydrateFiles() {
  $$('[data-fid]:not([data-done])').forEach(async (el) => {
    el.dataset.done = '1';
    if (el.dataset.pdf) return;
    const u = await fileUrl(el.dataset.fid);
    const img = el.querySelector('img');
    if (u && img) img.src = u;
    else el.classList.add('missing');
  });
}

function fileThumb(f, delJs) {
  return `<span class="thumb-wrap">
    <button type="button" class="thumb" data-fid="${h(f.id)}" ${isPdf(f) ? 'data-pdf="1"' : ''} onclick="viewFile('${h(f.id)}')" title="${h(f.name)}">
      ${isPdf(f) ? `<span class="pdf">📄<br>PDF</span>` : `<img alt="${h(f.name)}"><span class="wait">⏳</span>`}
    </button>
    ${delJs ? `<button type="button" class="thumb-del" onclick="${delJs}" aria-label="${t('Remove photo')}">✕</button>` : ''}
  </span>`;
}
const fileInput = (onchange, id) => `<label class="btn small add-file">📷 ${t('Add photo / PDF')}
  <input type="file" ${id ? `id="${id}"` : ''} accept="image/*,application/pdf" multiple ${onchange ? `onchange="${onchange}"` : ''}></label>`;
/* Photos of one saved record, with add and remove. */
function filesBox(owner, id) {
  const rec = fileRec(owner, id);
  const files = (rec && rec.files) || [];
  return `<div class="files">
    ${files.map((f) => fileThumb(f, `removeFile('${owner}','${id}','${h(f.id)}')`)).join('')}
    ${fileInput(`attachFiles('${owner}','${id}',this)`)}
  </div>
  ${cloud && fileErr && files.length ? `<div class="note" style="color:var(--bad)">⚠ ${t('Photos not uploaded yet')}: ${h(fileErr)}</div>` : ''}`;
}
/* Small 📎 button for lists; opens the photos window. */
const clipBtn = (owner, rec) => `<button type="button" class="small clip" onclick="event.stopPropagation(); openFiles('${owner}','${rec.id}')" title="${t('Bill photos')}">📎${(rec.files || []).length ? ' ' + rec.files.length : '+'}</button>`;

window.pickedFiles = (input) => {
  const n = input.files ? input.files.length : 0;
  const el = input.closest('div').querySelector('.picked');
  if (el) el.textContent = n ? '✔ ' + t('{n} photo(s) selected', { n }) : '';
};
window.attachFiles = async (owner, id, input) => {
  const rec = fileRec(owner, id);
  if (!rec) return;
  const added = await storeFiles(input.files);
  input.value = '';
  if (!added.length) return;
  rec.files = [...(rec.files || []), ...added];
  log('Attached photo', `${rec.no || rec.category || rec.note || ''} (${added.length})`);
  save(); render();
};
window.removeFile = (owner, id, fid) => {
  const rec = fileRec(owner, id);
  if (!rec || !confirm(t('Remove this photo?'))) return;
  rec.files = (rec.files || []).filter((f) => f.id !== fid);
  if (!rec.files.length) delete rec.files;
  forgetFile(fid);
  log('Removed photo', rec.no || rec.category || '');
  save(); render();
};

/* Photos window for expenses and khata entries. */
let filesModal = null;
window.openFiles = (owner, id) => { filesModal = { owner, id }; drawModal(); };
window.closeFiles = () => { filesModal = null; drawModal(); };
function drawModal() {
  let el = $('#filesModal');
  const rec = filesModal && fileRec(filesModal.owner, filesModal.id);
  if (!rec) { if (el) el.remove(); filesModal = null; return; }
  if (!el) { el = document.createElement('div'); el.id = 'filesModal'; el.className = 'overlay no-print'; document.body.appendChild(el); }
  const title = filesModal.owner === 'expense' ? `${t(rec.category)} · ${rs(rec.amount)}` : `${fdate(rec.date)} · ${rs(rec.amount)}${rec.note ? ' · ' + rec.note : ''}`;
  el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
    <div class="sheet-head"><h2>📎 ${t('Bill photos')}</h2><button class="small" onclick="closeFiles()">${t('Close')}</button></div>
    <div class="muted" style="margin-bottom:10px">${h(title)}</div>
    ${filesBox(filesModal.owner, filesModal.id)}
  </div>`;
  el.onclick = (e) => { if (e.target === el) closeFiles(); };
  hydrateFiles();
}

/* Full-size view of one photo. */
window.viewFile = async (id) => {
  const ref = allFileRefs().get(id);
  const f = ref ? ref.f : { id, name: 'file' };
  const u = await fileUrl(id);
  if (!u) { alert(t(cloud ? 'This photo is not on the server yet. It will appear after the device that added it is online.' : 'Photo not found on this device.')); return; }
  let el = $('#viewer');
  if (!el) { el = document.createElement('div'); el.id = 'viewer'; el.className = 'overlay viewer no-print'; document.body.appendChild(el); }
  el.innerHTML = `<div class="viewer-bar">
      <a class="btn small" href="${u}" download="${h(f.name)}">⬇ ${t('Download')}</a>
      ${isPdf(f) ? `<a class="btn small" href="${u}" target="_blank" rel="noopener">${t('Open')}</a>` : ''}
      <button class="small" onclick="this.closest('#viewer').remove()">✕ ${t('Close')}</button></div>
    ${isPdf(f) ? `<iframe src="${u}" title="${h(f.name)}"></iframe>` : `<img src="${u}" alt="${h(f.name)}">`}`;
  el.onclick = (e) => { if (e.target === el) el.remove(); };
};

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
const ftime = (iso) => { try { const x = new Date(iso); return `${fdate(iso.slice(0, 10))} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; } catch (e) { return iso; } };
const daysSince = (d) => d ? Math.floor((Date.parse(today()) - Date.parse(d)) / 864e5) : Infinity;
const monthStart = () => today().slice(0, 8) + '01';
const party = (id) => db.parties.find((p) => p.id === id);
const product = (id) => db.products.find((p) => p.id === id);
const findProduct = (name) => { const n = String(name || '').trim().toLowerCase(); return n ? db.products.find((p) => p.name.toLowerCase() === n) : null; };
const can = (roles) => roles.includes(role);
const safeColor = (c) => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#1f4e79';
const clampLogo = (n) => Math.min(250, Math.max(20, num(n) || 70));
const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') || String(a.id || '').localeCompare(String(b.id || ''));

function nextNo(kind) {
  db.counters[kind] = (db.counters[kind] || 0) + 1;
  return `${KINDS[kind].prefix}-${String(db.counters[kind]).padStart(4, '0')}`;
}

/* Activity log: who did what, and when. */
function log(action, detail) {
  const who = cloud && me ? (me.name || me.email || '') : (ROLES[role] ? ROLES[role].label : '');
  db.log.unshift({ id: uid(), at: new Date().toISOString(), user: who, action, detail: detail || '' });
  if (db.log.length > 2000) db.log.length = 2000;
}

/* Amount in words, Pakistani style (thousand, lakh, crore). */
function inWords(n) {
  n = Math.floor(Math.abs(num(n)));
  if (n === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
    'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = (x) => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : '');
  const three = (x) => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const out = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1000); n %= 1000;
  if (crore) out.push(inWords(crore) + ' Crore');
  if (lakh) out.push(two(lakh) + ' Lakh');
  if (th) out.push(two(th) + ' Thousand');
  if (n) out.push(three(n));
  return out.join(' ');
}
const amountWords = (n) => {
  const whole = Math.floor(Math.abs(num(n)));
  const paisa = Math.round((Math.abs(num(n)) - whole) * 100);
  return `Rupees ${inWords(whole)}${paisa ? ` and ${inWords(paisa)} Paisa` : ''} Only`;
};

function docTotals(d) {
  const sub = (d.items || []).reduce((s, it) => s + num(it.qty) * num(it.rate), 0);
  const discount = num(d.discount);
  const tax = (sub - discount) * num(d.taxPct) / 100;
  const total = sub - discount + tax;
  const paid = num(d.paid);
  return { sub, discount, tax, total, paid, due: total - paid };
}

/* ---------- Payments: link khata payments to invoices ----------
 * Payments recorded for a specific document go to that document first.
 * Any other payment pays the oldest open bill first (opening balance,
 * manual charges and documents, by date). */
/* Money direction. 'in' = the party pays us (invoice, sale). 'out' = we pay the party (purchase).
 * A dealer can have both: we buy from them (purchase) and we also sell to them (invoice). */
const flowOf = (kind) => (kind === 'purchase' ? 'out' : 'in');
const naturalFlow = (p) => (p.type === 'customer' ? 'in' : 'out');
const isPayEntry = (e) => e.kind === 'pay' || e.kind === 'recv';
/* 'pay' means: customer → payment received, dealer → payment made. 'recv' = payment received from a dealer. */
const entryFlow = (p, e) => (e.kind === 'recv' ? 'in' : naturalFlow(p));
const payKind = (p, flow) => (p.type === 'dealer' && flow === 'in' ? 'recv' : 'pay');

function allocations() {
  if (_alloc) return _alloc;
  const map = {};
  db.parties.forEach((p) => {
  const left = {};
  ['in', 'out'].forEach((flow) => {
    const natural = flow === naturalFlow(p);
    const docs = db.docs.filter((d) => d.partyId === p.id && KINDS[d.kind].ledger && flowOf(d.kind) === flow).sort(byDate);
    const due = {};
    docs.forEach((d) => { due[d.id] = Math.max(0, docTotals(d).due); map[d.id] = 0; });
    let pool = natural && num(p.opening) < 0 ? -num(p.opening) : 0;
    db.entries.filter((e) => e.partyId === p.id && isPayEntry(e) && entryFlow(p, e) === flow).forEach((e) => {
      let amt = num(e.amount);
      if (e.docId && due[e.docId] !== undefined) {
        const use = Math.min(amt, due[e.docId]);
        due[e.docId] -= use; map[e.docId] += use; amt -= use;
      }
      pool += amt;
    });
    const debts = [];
    if (natural && num(p.opening) > 0) debts.push({ date: '', amt: num(p.opening) });
    if (natural) db.entries.filter((e) => e.partyId === p.id && e.kind === 'charge').forEach((e) => debts.push({ date: e.date, id: '', amt: num(e.amount) }));
    docs.forEach((d) => debts.push({ date: d.date, id: d.id, doc: true }));
    debts.sort((x, y) => (x.date || '').localeCompare(y.date || ''));
    for (const x of debts) {
      const need = x.doc ? due[x.id] : x.amt;
      const use = Math.min(pool, need);
      pool -= use;
      if (x.doc) { due[x.id] -= use; map[x.id] += use; }
      x.rest = need - use;
    }
    left[flow] = debts.filter((x) => x.rest > 0.004);
  });
  // A dealer we both buy from and sell to: what we owe them and what they owe us cancel out (set-off),
  // oldest bills first, the same way the khata balance shows it.
  let setoff = Math.min(...['in', 'out'].map((f) => left[f].reduce((s, x) => s + x.rest, 0)));
  if (setoff > 0.004) ['in', 'out'].forEach((f) => {
    let pool = setoff;
    for (const x of left[f]) {
      if (pool <= 0.004) break;
      const use = Math.min(pool, x.rest);
      pool -= use;
      if (x.doc) map[x.id] += use;
    }
  });
  });
  _alloc = map;
  return map;
}
/* Payment state of a document, including later khata payments. */
function payInfo(d) {
  const tt = docTotals(d);
  if (!KINDS[d.kind].ledger) return { ...tt, later: 0, received: 0, status: '' };
  const later = allocations()[d.id] || 0;
  const received = tt.paid + later;
  const due = tt.total - received;
  const status = due <= 0.004 ? 'paid' : received > 0.004 ? 'partial' : 'unpaid';
  return { ...tt, later, received, due, status };
}
const statusTag = (st) => st === 'paid' ? `<span class="tag green">${t('Paid')}</span>`
  : st === 'partial' ? `<span class="tag amber">${t('Partly paid')}</span>`
  : st === 'unpaid' ? `<span class="tag red">${t('Unpaid')}</span>` : '';
const quoteTag = (d) => {
  const st = d.status || 'pending';
  const cls = st === 'accepted' ? 'green' : st === 'rejected' ? 'red' : 'amber';
  return `<span class="tag ${cls}">${t(QUOTE_STATUS[st])}</span>`;
};

/* ---------- Inventory maths ---------- */
function stockMoves(pr) {
  const rows = [];
  if (num(pr.opening)) rows.push({ date: '', desc: t('Opening stock'), qty: num(pr.opening) });
  db.docs.forEach((d) => {
    const sign = KINDS[d.kind].stock;
    if (!sign) return;
    (d.items || []).forEach((it) => {
      if (it.productId === pr.id && num(it.qty)) {
        rows.push({ date: d.date, desc: `${t(KINDS[d.kind].label)} ${d.no}`, qty: sign * num(it.qty), link: `#/doc/view/${d.id}` });
      }
    });
  });
  db.stockAdj.filter((a) => a.productId === pr.id).forEach((a) => {
    rows.push({ date: a.date, desc: t('Stock adjustment') + (a.note ? ` – ${a.note}` : ''), qty: num(a.qty), adjId: a.id });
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
    rows.push({ date: '', desc: t('Opening balance'), dr: isCust ? num(p.opening) : 0, cr: isCust ? 0 : num(p.opening) });
  }
  db.docs.filter((d) => d.partyId === p.id && KINDS[d.kind].ledger).forEach((d) => {
    const tt = docTotals(d);
    const label = `${t(KINDS[d.kind].label)} ${d.no}`;
    if (flowOf(d.kind) === 'in') {
      rows.push({ date: d.date, desc: label, dr: tt.total, cr: 0, link: `#/doc/view/${d.id}`, docId: d.id });
      if (tt.paid) rows.push({ date: d.date, desc: t('Received with {no}', { no: d.no }), dr: 0, cr: tt.paid, link: `#/doc/view/${d.id}` });
    } else {
      rows.push({ date: d.date, desc: label, dr: 0, cr: tt.total, link: `#/doc/view/${d.id}`, docId: d.id });
      if (tt.paid) rows.push({ date: d.date, desc: t('Paid with {no}', { no: d.no }), dr: tt.paid, cr: 0, link: `#/doc/view/${d.id}` });
    }
  });
  db.entries.filter((e) => e.partyId === p.id).forEach((e) => {
    const amt = num(e.amount);
    const isPay = isPayEntry(e);
    const fin = entryFlow(p, e) === 'in';
    const linked = e.docId && db.docs.find((d) => d.id === e.docId);
    const desc = t(isPay ? (fin ? 'Payment received' : 'Payment made') : 'Amount charged')
      + (linked ? ` (${linked.no})` : '') + (e.note ? ` – ${e.note}` : '');
    // Debit = they owe us more / we paid them. Credit = we owe them more / they paid us.
    const dr = isPay ? (fin ? 0 : amt) : (isCust ? amt : 0);
    const cr = isPay ? (fin ? amt : 0) : (isCust ? 0 : amt);
    rows.push({ date: e.date, desc, dr, cr, entryId: e.id });
  });
  rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let bal = 0;
  rows.forEach((r) => { bal += isCust ? r.dr - r.cr : r.cr - r.dr; r.bal = bal; });
  return { rows, balance: bal };
}

/* ---------- WhatsApp ---------- */
function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '92' + d.slice(1);
  else if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  return d;
}
const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

function docWhatsAppText(d) {
  const s = db.settings;
  const p = party(d.partyId) || { name: '' };
  const k = KINDS[d.kind];
  const pi = payInfo(d);
  const lines = [`*${s.company}*`, `${dt(k.label)} ${d.no} · ${fdate(d.date)}`, '', `${dt('Dear')} ${p.name},`];
  d.items.forEach((it, i) => lines.push(`${i + 1}. ${it.desc} – ${fmt(it.qty)} ${it.unit || ''} × ${rs(it.rate)} = ${rs(num(it.qty) * num(it.rate))}`));
  lines.push('');
  if (pi.discount) lines.push(`${dt('Discount')}: ${rs(pi.discount)}`);
  if (pi.tax) lines.push(`${dt('Tax')}: ${rs(pi.tax)}`);
  lines.push(`*${dt('Total')}: ${rs(pi.total)}*`);
  if (k.ledger) {
    lines.push(`${dt(d.kind === 'purchase' ? 'Paid' : 'Received')}: ${rs(pi.received)}`);
    lines.push(`*${dt('Remaining')}: ${rs(pi.due)}*`);
  }
  if (s.showWords) lines.push(`(${amountWords(pi.total)})`);
  if (s.bank && d.kind !== 'purchase') lines.push('', s.bank);
  lines.push('', s.footer || '', s.phone ? `📞 ${s.phone}` : '');
  return lines.filter((x, i, arr) => !(x === '' && arr[i - 1] === '')).join('\n').trim();
}

/* ---------- App shell ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; render(); });
window.installApp = async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; render(); };

function banners() {
  let out = '';
  if (!storageOK) {
    out += `<div class="banner bad no-print"><b>${t('This window cannot save your data.')}</b> ${t('Download the file and open it in Chrome so your invoices and khata are kept.')}</div>`;
  }
  if (cloud && role === 'admin' && pendingUsers > 0) {
    out += `<div class="banner no-print"><span>👤 ${t('{n} new account(s) waiting for your approval.', { n: pendingUsers })}</span>
      <a class="btn primary small" href="#/users">${t('Open Users')}</a></div>`;
  }
  if (can(BIZ) && storageOK) {
    const s = db.settings;
    const since = daysSince(s.lastBackup || s.firstUse);
    const hasData = db.docs.length || db.parties.length || db.products.length || db.expenses.length;
    // With online sync the data is also on the server, so remind monthly instead of weekly.
    if (hasData && since >= (cloud ? 30 : 7) && s.backupSnooze !== today()) {
      out += `<div class="banner no-print">
        <span>🔔 <b>${t('Weekly backup reminder:')}</b> ${s.lastBackup ? t('last backup was {n} days ago.', { n: since }) : t('you have not downloaded a backup yet.')}
        ${t('Your data is saved on this device, but a backup keeps it safe if the phone is lost or the browser is cleared.')}</span>
        <span class="actions"><button class="primary small" onclick="exportData()">${t('Download backup now')}</button>
        <button class="small" onclick="snoozeBackup()">${t('Remind me tomorrow')}</button></span>
      </div>`;
    }
  }
  return out;
}
window.snoozeBackup = () => { db.settings.backupSnooze = today(); save(); render(); };

function render() {
  applyLang();
  const app = $('#app');
  if (cloud) {
    if (!cloudReady) { app.innerHTML = `<div class="login"><div class="card" style="text-align:center">${t('Loading…')}</div></div>`; return; }
    if (recovery) { app.innerHTML = recoveryView(); return; }
    if (!session && !role) { app.innerHTML = cloudLoginView(); bindCloudLogin(); return; }
    if (!role) { app.innerHTML = waitingView(); return; }
  } else if (!role || !ROLES[role]) { app.innerHTML = loginView(); bindLogin(); return; }

  const hash = location.hash || '';
  const allowed = NAV.filter((n) => can(n.roles) && (!n.cloudOnly || cloud));
  if (!hash || hash === '#/') { location.hash = allowed[0].href; return; }

  const parts = hash.replace(/^#\//, '').split('/');
  let html = '';
  try {
    html = route(parts);
  } catch (e) {
    console.error(e);
    html = `<div class="card">${t('Something went wrong:')} ${h(e.message)}</div>`;
  }
  const activeFor = (n) => hash.startsWith(n.href)
    || (parts[0] === 'doc' && n.href === '#/list/' + (parts[1] === 'new' ? parts[2] : (db.docs.find((d) => d.id === parts[2]) || {}).kind))
    || (parts[0] === 'party' && n.href === '#/parties/' + ((party(parts[1]) || {}).type))
    || (parts[0] === 'product' && n.href === '#/inventory');

  app.innerHTML = `
    <div class="topbar">
      <button class="menu-btn small" onclick="toggleMenu()" aria-label="${t('Menu')}">☰</button>
      <div class="title">${h(db.settings.company)}</div>
      <div class="who">${cloud && me ? h(me.name || me.email) + ' · ' : ''}${h(t(ROLES[role].label))}</div>
      ${syncBadge()}
      ${installEvt ? `<button class="small" onclick="installApp()">⬇ ${t('Install app')}</button>` : ''}
      <button class="small" onclick="toggleLang()">${lang === 'ur' ? 'English' : 'اردو'}</button>
      <button class="small" onclick="logout()">${t('Log out')}</button>
    </div>
    <div class="shell">
      <nav class="side" id="side">
        ${allowed.map((n) => `<a href="${n.href}" class="${activeFor(n) ? 'active' : ''}">${t(n.label)}</a>`).join('')}
      </nav>
      <main id="main">${banners()}${html}</main>
    </div>`;
  afterRender(parts);
  drawModal();
  hydrateFiles();
  window.scrollTo(0, 0);
}

function denied() { return `<div class="card">${t('You do not have access to this page.')}</div>`; }
const notFound = () => `<div class="card">${t('Page not found.')}</div>`;

function route(p) {
  const [page, a, b, c] = p;
  switch (page) {
    case 'dash':      return can(BIZ) ? dashView() : denied();
    case 'list':      return can(BIZ) && KINDS[a] ? listView(a) : denied();
    case 'doc':       return can(BIZ) ? (a === 'view' ? docView(b) : docEdit(a, b, c)) : denied();
    case 'parties':   return can(BIZ) ? partiesView(a) : denied();
    case 'party':     return can(BIZ) ? partyView(a) : denied();
    case 'inventory': return can(BIZ) ? inventoryView(a === 'low') : denied();
    case 'product':   return can(BIZ) ? productView(a) : denied();
    case 'expenses':  return can(BIZ) ? expensesView() : denied();
    case 'reports':   return can(BIZ) ? reportsView() : denied();
    case 'calc':      return can(['admin', 'engineer']) ? calcView(a || 'concrete') : denied();
    case 'log':       return can(['admin']) ? logView() : denied();
    case 'users':     return cloud && can(['admin']) ? usersView() : denied();
    case 'settings':  return can(['admin']) ? settingsView() : denied();
    default:          return notFound();
  }
}

function afterRender(p) {
  if (p[0] === 'doc' && p[1] !== 'view' && $('#docForm')) bindDocEdit();
  if (p[0] === 'calc') bindCalc();
  if (p[0] === 'settings' && can(['admin'])) bindSettings();
  if (p[0] === 'users' && cloud && can(['admin'])) loadUsers();
}

window.toggleMenu = () => $('#side').classList.toggle('open');
window.closeMenu = () => { const s = $('#side'); if (s) s.classList.remove('open'); };
window.logout = async () => {
  if (cloud) {
    if (canSync()) await syncNow();
    const waiting = canSync() ? pendingChanges().length + await countPendingFiles() : 0;
    if (waiting && !confirm(t('{n} changes are not sent to the server yet (no internet?). If you log out now they will be lost. Log out anyway?', { n: waiting }))) return;
    try { await sb.auth.signOut(); } catch (e) {}
    // Remove this account's business data from the device.
    lsDel(ME_KEY); lsDel(SYNC_KEY); lsDel(KEY); lsDel(FILE_DEL_KEY);
    await fileClear(); fileUrls.forEach((u) => URL.revokeObjectURL(u)); fileUrls.clear();
    filesModal = null; pendingFiles = 0; fileErr = '';
    try { Object.keys(localStorage).filter((k) => k.startsWith(DRAFT_PREFIX)).forEach(lsDel); } catch (e) {}
    db = load(); _alloc = null;
    syncMeta = { cursor: '', hashes: {} };
    me = null; session = null; role = null; pendingUsers = 0;
    location.hash = '';
    render();
    return;
  }
  role = null; try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} location.hash = ''; render();
};
window.go = (href) => { if (location.hash === href) render(); else location.hash = href; };

/* ---------- Login ---------- */
let loginRole = 'admin';
function loginView() {
  return `
  <div class="login">
    <div style="text-align:end;margin-bottom:8px"><button class="small" onclick="toggleLang()">${lang === 'ur' ? 'English' : 'اردو'}</button></div>
    <div class="card">
      ${db.settings.logo ? `<div style="text-align:center;margin-bottom:8px"><img src="${h(db.settings.logo)}" alt="" style="max-height:80px;max-width:100%"></div>` : ''}
      <h1>${h(db.settings.company)}</h1>
      <p>${t('Choose who you are and enter your PIN')}</p>
      <div class="role-pick">
        ${Object.entries(ROLES).map(([k, r]) => `<button type="button" data-role="${k}" class="${k === loginRole ? 'on' : ''}">${t(r.label.split(' ')[0])}</button>`).join('')}
      </div>
      <form id="loginForm">
        <div class="field"><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="current-password" required></div>
        <div class="error" id="loginErr"></div>
        <button class="primary" style="width:100%">${t('Log in')}</button>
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
      log('Logged in', t(ROLES[role].label)); save();
      location.hash = '';
      render();
    } else {
      $('#loginErr').textContent = t('Wrong PIN. Please try again.');
    }
  };
  $('#pin').focus();
}

/* ---------- Online login screens ---------- */
let authTab = 'login';
const langBtn = () => `<div style="text-align:end;margin-bottom:8px"><button class="small" onclick="toggleLang()">${lang === 'ur' ? 'English' : 'اردو'}</button></div>`;
const authErr = (m) => {
  if (/invalid login credentials/i.test(m)) return t('Wrong email or password.');
  if (/already registered|already exists/i.test(m)) return t('An account with this email already exists. Please log in.');
  if (/password should be at least|weak password/i.test(m)) return t('Password must be at least 6 characters.');
  if (/email not confirmed/i.test(m)) return t('Please confirm your email first (check your inbox), then log in.');
  if (/fetch|network/i.test(m)) return t('No internet connection. Please try again.');
  return m;
};
function cloudLoginView() {
  const s = db.settings;
  const tab = (k, l) => `<button type="button" class="${authTab === k ? 'on' : ''}" onclick="authTab='${k}'; render()">${t(l)}</button>`;
  return `
  <div class="login">
    ${langBtn()}
    <div class="card">
      ${s.logo ? `<div style="text-align:center;margin-bottom:8px"><img src="${h(s.logo)}" alt="" style="max-height:80px;max-width:100%"></div>` : ''}
      <h1>${h(s.company)}</h1>
      <div class="role-pick">${tab('login', 'Log in')}${tab('signup', 'New account')}${tab('forgot', 'Forgot password')}</div>
      <form id="authForm">
        ${authTab === 'signup' ? `<div class="field"><label for="au-name">${t('Your name')}</label><input id="au-name" required autocomplete="name"></div>` : ''}
        <div class="field"><label for="au-email">${t('Email')}</label><input id="au-email" type="email" required autocomplete="email" dir="ltr"></div>
        ${authTab !== 'forgot' ? `<div class="field"><label for="au-pass">${t('Password')}</label><input id="au-pass" type="password" required minlength="6" autocomplete="${authTab === 'signup' ? 'new-password' : 'current-password'}" dir="ltr"></div>` : ''}
        <div class="error" id="authErr"></div>
        <div class="note" id="authMsg" style="margin:0 0 10px"></div>
        <button class="primary" style="width:100%">${t(authTab === 'signup' ? 'Create account' : authTab === 'forgot' ? 'Send reset link' : 'Log in')}</button>
      </form>
      ${authTab === 'signup' ? `<p class="note" style="text-align:start">${t('After you create an account, the Admin must approve it and choose your role before you can use the app.')}</p>` : ''}
    </div>
  </div>`;
}
function bindCloudLogin() {
  const f = $('#authForm');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('button.primary', f);
    btn.disabled = true;
    $('#authErr').textContent = ''; $('#authMsg').textContent = '';
    const email = $('#au-email').value.trim();
    const pass = $('#au-pass') ? $('#au-pass').value : '';
    try {
      if (authTab === 'login') {
        const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        session = data.session;
        await loadProfile(data.user);
        log('Logged in', me.email); saveLocal();
        location.hash = '';
        render(); syncNow();
      } else if (authTab === 'signup') {
        const name = $('#au-name').value.trim();
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { name }, emailRedirectTo: location.href.split('#')[0] } });
        if (error) throw error;
        if (data.session) { session = data.session; await loadProfile(data.user); location.hash = ''; render(); syncNow(); }
        else { $('#authMsg').textContent = t('Account created. Check your email and click the confirmation link, then log in here.'); authTab = 'login'; }
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
        if (error) throw error;
        $('#authMsg').textContent = t('If this email has an account, a reset link has been sent. Open it on this device.');
      }
    } catch (er) {
      $('#authErr').textContent = authErr(er.message || String(er));
    }
    btn.disabled = false;
  };
}
function waitingView() {
  const blocked = me && me.role === 'blocked';
  return `
  <div class="login">
    ${langBtn()}
    <div class="card" style="text-align:center">
      <h1>${h(db.settings.company)}</h1>
      <p style="font-size:40px;margin:8px 0">${blocked ? '⛔' : '⏳'}</p>
      <p><b>${h(me ? me.name || me.email : '')}</b></p>
      <p>${t(blocked ? 'Your access has been turned off. Please contact the Admin.' : 'Your account is waiting for the Admin to approve it and choose your role.')}</p>
      ${me && me.err ? `<p class="error" dir="ltr" style="text-align:start;font-size:13px;background:#fee2e2;padding:8px;border-radius:8px">⚠ ${h(me.err)}</p>` : ''}
      <div class="actions" style="justify-content:center">
        <button class="primary" onclick="recheckRole()">${t('Check again')}</button>
        <button onclick="logout()">${t('Log out')}</button>
      </div>
    </div>
  </div>`;
}
window.recheckRole = async () => { if (session) { await loadProfile(session.user); render(); syncNow(); } };
function recoveryView() {
  return `
  <div class="login">
    <div class="card">
      <h1>${t('Set a new password')}</h1>
      <form id="recForm" onsubmit="setNewPassword(event)">
        <div class="field"><label for="rec-pass">${t('New password')}</label><input id="rec-pass" type="password" minlength="6" required autocomplete="new-password" dir="ltr"></div>
        <div class="error" id="recErr"></div>
        <button class="primary" style="width:100%">${t('Save password')}</button>
      </form>
    </div>
  </div>`;
}
window.setNewPassword = async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('#rec-pass').value });
  if (error) { $('#recErr').textContent = authErr(error.message); return; }
  recovery = false;
  if (session) await loadProfile(session.user);
  alert(t('Password changed.'));
  location.hash = '';
  render(); syncNow();
};

/* ---------- Users (admin, online mode) ---------- */
let usersList = null;
function usersView() {
  return `
  <div class="head"><h1>${t('Users')}</h1><button onclick="loadUsers()">⟳ ${t('Refresh')}</button></div>
  <div class="card">
    <p class="note" style="margin-top:0">${t('To add a person: send them the app link. They tap "New account", and then you choose their role here.')}</p>
    <ul class="note">
      <li><b>${t('Admin')}</b> – ${t('everything, including users and settings')}</li>
      <li><b>${t('Office / Accounts')}</b> – ${t('invoices, khata, stock, expenses and reports')}</li>
      <li><b>${t('Engineer')}</b> – ${t('calculator only; no business data reaches their phone')}</li>
      <li><b>${t('Blocked')}</b> – ${t('cannot use the app')}</li>
    </ul>
    <div id="usersBox">${usersList ? usersTable() : `<div class="empty">${t('Loading…')}</div>`}</div>
  </div>`;
}
function usersTable() {
  if (!usersList.length) return `<div class="empty">${t('No users found.')}</div>`;
  const roles = { pending: 'Waiting for approval', admin: 'Admin', office: 'Office / Accounts', engineer: 'Engineer', blocked: 'Blocked' };
  return `<div class="table-wrap"><table>
    <thead><tr><th>${t('Name')}</th><th>${t('Email')}</th><th>${t('Role')}</th></tr></thead>
    <tbody>${usersList.map((u) => `<tr>
      <td>${h(u.name)}${me && u.id === me.id ? ` <span class="tag">${t('You')}</span>` : ''}</td>
      <td dir="ltr" style="text-align:start">${h(u.email)}</td>
      <td><select onchange="setUserRole('${u.id}', this.value)" ${me && u.id === me.id ? 'disabled' : ''} class="${u.role === 'pending' ? 'pending' : ''}">
        ${Object.entries(roles).map(([v, l]) => `<option value="${v}" ${u.role === v ? 'selected' : ''}>${t(l)}</option>`).join('')}
      </select></td>
    </tr>`).join('')}</tbody></table></div>`;
}
window.loadUsers = async () => {
  const { data, error } = await sb.from('profiles').select('id,email,name,role,created_at').order('created_at', { ascending: true });
  const box = $('#usersBox');
  if (error) { if (box) box.innerHTML = `<div class="error">${h(authErr(error.message))}</div>`; return; }
  usersList = data || [];
  pendingUsers = usersList.filter((u) => u.role === 'pending').length;
  if (box) box.innerHTML = usersTable();
};
window.setUserRole = async (id, newRole) => {
  const u = (usersList || []).find((x) => x.id === id);
  const { error } = await sb.from('profiles').update({ role: newRole }).eq('id', id);
  if (error) { alert(authErr(error.message)); }
  else { log('Changed user role', `${u ? u.name || u.email : id} → ${newRole}`); save(); }
  loadUsers();
};

/* ---------- Dashboard ---------- */
function dashView() {
  const rep = computeReport(monthStart(), today());
  // Dealers we sold to (invoice) and who owe us more than we owe them are counted as "to receive".
  const receivable = db.parties.reduce((s, p) => s + Math.max(0, p.type === 'customer' ? ledger(p).balance : -ledger(p).balance), 0);
  const payable = db.parties.filter((p) => p.type === 'dealer').reduce((s, p) => s + Math.max(0, ledger(p).balance), 0);
  const recent = [...db.docs].sort((a, b) => byDate(b, a)).slice(0, 8);
  const low = db.products.filter(isLow);
  const unpaid = db.docs.filter((d) => (d.kind === 'invoice' || d.kind === 'sale') && payInfo(d).status !== 'paid').length;

  return `
  <div class="head"><h1>${t('Dashboard')}</h1>
    <div class="actions">
      <a class="btn primary" href="#/doc/new/invoice">+ ${t('Invoice')}</a>
      <a class="btn" href="#/doc/new/quote">+ ${t('Quotation')}</a>
      <a class="btn" href="#/doc/new/purchase">+ ${t('Purchase')}</a>
      <a class="btn" href="#/expenses">+ ${t('Expense')}</a>
    </div>
  </div>
  <div class="stats">
    <div class="stat"><div class="label">${t('To receive (baqaya)')}</div><div class="value pos">${rs(receivable)}</div><div class="sub">${t('{n} invoices not fully paid', { n: unpaid })}</div></div>
    <div class="stat"><div class="label">${t('To pay to dealers')}</div><div class="value">${rs(payable)}</div></div>
    <div class="stat"><div class="label">${t('Sales this month')}</div><div class="value">${rs(rep.salesNet + rep.tax)}</div></div>
    <div class="stat"><div class="label">${t('Expenses this month')}</div><div class="value">${rs(rep.expenses)}</div></div>
    <div class="stat"><div class="label">${t('Profit this month')}</div><div class="value ${rep.net >= 0 ? 'neg' : 'pos'}">${rs(rep.net)}</div><div class="sub"><a href="#/reports">${t('See report')} →</a></div></div>
  </div>
  ${low.length ? `<div class="card warn-card">
    <div class="head" style="margin-bottom:8px"><h2 style="margin:0">⚠ ${t('Low stock')} (${low.length})</h2><a href="#/inventory/low">${t('See all')}</a></div>
    <div class="table-wrap"><table><thead><tr><th>${t('Product')}</th><th class="num">${t('In stock')}</th><th class="num">${t('Alert at')}</th></tr></thead>
    <tbody>${low.slice(0, 8).map((p) => `<tr class="click" onclick="go('#/product/${p.id}')"><td>${h(p.name)}</td><td class="num pos">${fmt(stockOf(p))} ${h(p.unit)}</td><td class="num">${fmt(p.lowAt)}</td></tr>`).join('')}</tbody></table></div>
  </div>` : ''}
  <div class="card">
    <h2>${t('Recent documents')}</h2>
    ${docTable(recent, true)}
  </div>`;
}

/* ---------- Document lists ---------- */
function docTable(list, showKind) {
  if (!list.length) return `<div class="empty">${t('Nothing here yet.')}</div>`;
  return `<div class="table-wrap"><table>
    <thead><tr>${showKind ? `<th>${t('Type')}</th>` : ''}<th>${t('No.')}</th><th>${t('Date')}</th><th>${t('Party')}</th><th class="num">${t('Total')}</th><th class="num">${t('Remaining')}</th><th>${t('Status')}</th><th></th></tr></thead>
    <tbody>${list.map((d) => {
      const pi = payInfo(d);
      const p = party(d.partyId);
      const isLedger = KINDS[d.kind].ledger;
      return `<tr class="click" onclick="go('#/doc/view/${d.id}')">
        ${showKind ? `<td><span class="tag">${t(KINDS[d.kind].label)}</span></td>` : ''}
        <td>${h(d.no)}${(d.files || []).length ? ` <span class="muted" title="${t('Bill photos')}">📎${d.files.length}</span>` : ''}</td><td>${fdate(d.date)}</td><td>${h(p ? p.name : '-')}${p && p.type === 'dealer' && d.kind !== 'purchase' ? ` <span class="tag">${t('Dealer')}</span>` : ''}</td>
        <td class="num">${rs(pi.total)}</td>
        <td class="num">${isLedger ? (pi.due > 0.004 ? `<span class="pos">${rs(pi.due)}</span>` : rs(0)) : '<span class="muted">–</span>'}</td>
        <td>${isLedger ? statusTag(pi.status) : quoteTag(d)}</td>
        <td class="num"><a class="btn small" href="#/doc/edit/${d.id}" onclick="event.stopPropagation()">✏ ${t('Edit')}</a></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

let listSearch = '';
let listStatus = '';
function listView(kind) {
  const k = KINDS[kind];
  const q = listSearch.toLowerCase();
  const statusOpts = k.ledger ? { '': 'All', unpaid: 'Unpaid', partial: 'Partly paid', paid: 'Paid' } : { '': 'All', ...QUOTE_STATUS };
  if (!(listStatus in statusOpts)) listStatus = '';
  const list = db.docs.filter((d) => d.kind === kind)
    .filter((d) => !q || d.no.toLowerCase().includes(q) || (party(d.partyId)?.name || '').toLowerCase().includes(q))
    .filter((d) => !listStatus || (k.ledger ? payInfo(d).status === listStatus : (d.status || 'pending') === listStatus))
    .sort((a, b) => byDate(b, a));
  const total = list.reduce((s, d) => s + docTotals(d).total, 0);
  return `
  <div class="head"><h1>${t(k.plural)}</h1><a class="btn primary" href="#/doc/new/${kind}">+ ${t('New')} ${t(k.label)}</a></div>
  <div class="card">
    <div class="row" style="margin-bottom:12px">
      <div><input placeholder="${t('Search by number or name…')}" value="${h(listSearch)}" oninput="listSearch=this.value; rerenderKeepFocus(this)"></div>
      <div style="flex:0 1 180px"><select onchange="listStatus=this.value; render()" aria-label="${t('Status')}">
        ${Object.entries(statusOpts).map(([v, l]) => `<option value="${v}" ${v === listStatus ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      <div style="flex:0 0 auto" class="muted">${t('{n} items', { n: list.length })} · ${t('Total')} ${rs(total)}</div>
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
/* Which khata a document can go to: purchases → dealers; invoices, sales, quotations → customers or dealers. */
const partyTypesFor = (kind) => (KINDS[kind].party === 'dealer' ? ['dealer'] : ['customer', 'dealer']);

function docEdit(mode, arg, forParty) {
  let d;
  const fp = mode === 'new' && forParty ? party(forParty) : null;
  if (mode === 'new') {
    if (!KINDS[arg]) return denied();
    d = { id: '', kind: arg, no: '(new)', date: today(), partyId: fp && partyTypesFor(arg).includes(fp.type) ? fp.id : '', items: [{ desc: '', qty: 1, unit: '', rate: '' }],
      discount: 0, taxPct: db.settings.taxPct || 0, paid: 0, notes: '' };
  } else if (mode === 'edit') {
    d = db.docs.find((x) => x.id === arg);
    if (!d) return `<div class="card">${t('Document not found.')}</div>`;
  } else return notFound();

  const draftKey = DRAFT_PREFIX + (d.id || 'new-' + d.kind + (d.partyId ? '-' + d.partyId : ''));
  let draft = null;
  try { draft = JSON.parse(lsGet(draftKey) || 'null'); } catch (e) { draft = null; }
  if (draft && draft.kind === d.kind) d = draft; else draft = null;

  const k = KINDS[d.kind];
  const p = party(d.partyId);
  const types = partyTypesFor(d.kind);
  const partyList = db.parties.filter((x) => types.includes(x.type)).sort((a, b) => a.name.localeCompare(b.name));
  const pf = (f) => draft && draft['_' + f] !== undefined ? draft['_' + f] : (p ? p[f] : '');
  const ptype = (draft && types.includes(draft._ptype) && draft._ptype) || (p && p.type) || types[0];
  window._editing = structuredClone(d);
  window._draftKey = draftKey;
  const cur = h(db.settings.currency);

  return `
  <div class="head"><h1>${d.id ? t('Edit') : t('New')} ${t(k.label)} <span class="muted" style="font-size:16px">${h(d.no)}</span></h1></div>
  ${draft ? `<div class="banner no-print"><span>✔ ${t('Your unsaved changes were restored automatically.')}</span><button type="button" class="small" onclick="discardDraft()">${t('Discard changes')}</button></div>` : ''}
  <form id="docForm" class="card">
    <div class="row">
      ${types.length > 1 ? `<div class="field" style="flex:0 1 190px">
        <label for="f-ptype">${t('Bill to')}</label>
        <select id="f-ptype">
          <option value="customer" ${ptype === 'customer' ? 'selected' : ''}>${t('Customer (Customer Khata)')}</option>
          <option value="dealer" ${ptype === 'dealer' ? 'selected' : ''}>${t('Dealer (Dealer Khata)')}</option>
        </select></div>` : ''}
      <div class="field">
        <label for="f-party" id="f-party-label">${ptype === 'dealer' ? t('Dealer / Supplier name') : t('Customer name')}</label>
        <input id="f-party" list="partyList" value="${h(pf('name'))}" required autocomplete="off" placeholder="${t('Type a name')}">
        <datalist id="partyList">${partyList.map((x) => `<option value="${h(x.name)}">${types.length > 1 ? t(x.type === 'dealer' ? 'Dealer' : 'Customer') : ''}</option>`).join('')}</datalist>
      </div>
      <div class="field"><label for="f-phone">${t('Phone')}</label><input id="f-phone" type="tel" value="${h(pf('phone'))}"></div>
      <div class="field"><label for="f-date">${t('Date')}</label><input id="f-date" type="date" value="${h(d.date)}" required></div>
    </div>
    <div class="field"><label for="f-address">${t('Address')}</label><input id="f-address" value="${h(pf('address'))}"></div>
    <p class="note" id="khataNote" style="margin-top:-4px">${k.ledger ? '📒 ' + t(ptype === 'dealer' ? 'This bill will be added to the Dealer Khata of this name automatically.' : 'This bill will be added to the Customer Khata of this name automatically.') : ''}</p>

    <h3 style="margin-top:8px">${t('Items')}</h3>
    <p class="note" style="margin-top:-6px">${t('Start typing a product name to pick it from your inventory. Stock updates automatically.')}</p>
    <datalist id="productList">${db.products.map((x) => `<option value="${h(x.name)}">${t('In stock')}: ${fmt(stockOf(x))} ${h(x.unit)}</option>`).join('')}</datalist>
    <div class="table-wrap">
      <table class="items-table">
        <thead><tr><th style="min-width:200px">${t('Description')}</th><th style="width:90px">${t('Qty')}</th><th style="width:90px">${t('Unit')}</th><th style="width:120px">${t('Rate')}</th><th class="num" style="width:120px">${t('Amount')}</th><th></th></tr></thead>
        <tbody id="itemRows"></tbody>
      </table>
    </div>
    <button type="button" class="small" id="addItem" style="margin-top:8px">+ ${t('Add item')}</button>
    <div class="error" id="stockErr" style="margin-top:8px"></div>

    <div class="row" style="margin-top:8px">
      <div class="field"><label for="f-discount">${t('Discount')} (${cur})</label><input id="f-discount" type="number" step="any" value="${h(d.discount)}"></div>
      <div class="field"><label for="f-tax">${t('Tax %')}</label><input id="f-tax" type="number" step="any" value="${h(d.taxPct)}"></div>
      ${k.ledger ? `<div class="field"><label for="f-paid">${d.kind === 'purchase' ? t('Paid now') : t('Received now')} (${cur})</label><input id="f-paid" type="number" step="any" value="${h(d.paid)}"></div>` : ''}
    </div>
    <div class="totals" id="totals"></div>
    <div class="field" style="margin-top:12px"><label for="f-notes">${t('Notes')}</label><textarea id="f-notes">${h(d.notes)}</textarea></div>
    <div class="field"><label>📎 ${t(d.kind === 'purchase' ? "Supplier's bill photo" : 'Photos / attachments')}</label><div id="docFiles"></div></div>

    <div class="actions">
      <button class="primary">${t('Save')}</button>
      <a class="btn" href="${d.id ? `#/doc/view/${d.id}` : fp ? `#/party/${fp.id}` : `#/list/${d.kind}`}" onclick="clearDraft()">${t('Cancel')}</a>
    </div>
  </form>`;
}
window.clearDraft = () => { if (window._draftKey) lsDel(window._draftKey); };
window.discardDraft = () => { clearDraft(); render(); };

/* Stock problems for a document being edited: products whose quantity is more than what is available. */
function stockProblems(d) {
  if (KINDS[d.kind].stock !== -1) return [];
  const original = d.id ? db.docs.find((x) => x.id === d.id) : null;
  const want = {};
  d.items.forEach((it) => { if (it.productId) want[it.productId] = (want[it.productId] || 0) + num(it.qty); });
  const out = [];
  Object.entries(want).forEach(([pid, qty]) => {
    const pr = product(pid);
    if (!pr) return;
    let avail = stockOf(pr);
    if (original && KINDS[original.kind].stock === -1) {
      original.items.forEach((it) => { if (it.productId === pid) avail += num(it.qty); });
    }
    if (qty > avail + 1e-9) out.push({ pr, qty, avail });
  });
  return out;
}

function bindDocEdit() {
  const d = window._editing;
  const body = $('#itemRows');
  const stockHint = (it) => {
    const pr = it.productId && product(it.productId);
    return pr ? `<div class="note" style="margin:2px 0 0">${t('In stock')}: ${fmt(stockOf(pr))} ${h(pr.unit)}</div>` : '';
  };
  const drawRows = () => {
    body.innerHTML = d.items.map((it, i) => `
      <tr>
        <td><input data-i="${i}" data-f="desc" list="productList" autocomplete="off" value="${h(it.desc)}" placeholder="${t('Item / work')}"><span data-hint="${i}">${stockHint(it)}</span></td>
        <td><input data-i="${i}" data-f="qty" type="number" step="any" value="${h(it.qty)}"></td>
        <td><input data-i="${i}" data-f="unit" value="${h(it.unit)}" placeholder="${t('pcs, ft…')}"></td>
        <td><input data-i="${i}" data-f="rate" type="number" step="any" value="${h(it.rate)}"></td>
        <td class="num" data-amt="${i}">${rs(num(it.qty) * num(it.rate))}</td>
        <td><button type="button" class="small danger" data-del="${i}" aria-label="${t('Remove item')}">✕</button></td>
      </tr>`).join('');
  };
  const curType = () => ($('#f-ptype') ? $('#f-ptype').value : KINDS[d.kind].party);
  const showType = () => {
    const dealer = curType() === 'dealer';
    $('#f-party-label').textContent = dealer ? t('Dealer / Supplier name') : t('Customer name');
    if (KINDS[d.kind].ledger) $('#khataNote').textContent = '📒 ' + t(dealer ? 'This bill will be added to the Dealer Khata of this name automatically.' : 'This bill will be added to the Customer Khata of this name automatically.');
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
    lsSet(window._draftKey, JSON.stringify({ ...d, _name: $('#f-party').value, _phone: $('#f-phone').value, _address: $('#f-address').value, _ptype: curType() }));
  };
  const checkStock = () => {
    const probs = stockProblems(d);
    $('#stockErr').innerHTML = probs.map((x) => `⚠ ${t('Not enough stock for {name}: only {avail} available, you entered {qty}.', { name: h(x.pr.name), avail: fmt(x.avail), qty: fmt(x.qty) })}`).join('<br>');
    return probs;
  };
  const drawTotals = () => {
    collect();
    const tt = docTotals(d);
    $('#totals').innerHTML = `
      <div><span>${t('Subtotal')}</span><span>${rs(tt.sub)}</span></div>
      ${tt.discount ? `<div><span>${t('Discount')}</span><span>− ${rs(tt.discount)}</span></div>` : ''}
      ${tt.tax ? `<div><span>${t('Tax')} (${fmt(d.taxPct)}%)</span><span>${rs(tt.tax)}</span></div>` : ''}
      <div class="grand"><span>${t('Total')}</span><span>${rs(tt.total)}</span></div>
      ${KINDS[d.kind].ledger ? `<div><span>${d.kind === 'purchase' ? t('Paid') : t('Received')}</span><span>${rs(tt.paid)}</span></div>
      <div><b>${t('Remaining')}</b><b>${rs(tt.due)}</b></div>` : ''}
      <div class="note">${h(amountWords(tt.total))}</div>`;
    checkStock();
  };
  const original = d.id ? db.docs.find((x) => x.id === d.id) : null;
  const drawFiles = () => {
    $('#docFiles').innerHTML = `<div class="files">${(d.files || []).map((f) => fileThumb(f, `editRemoveFile('${h(f.id)}')`)).join('')}${fileInput('editAddFiles(this)')}</div>`;
    hydrateFiles();
  };
  window.editAddFiles = async (input) => {
    const added = await storeFiles(input.files);
    input.value = '';
    if (!added.length) return;
    d.files = [...(d.files || []), ...added];
    drawFiles(); saveDraft();
  };
  window.editRemoveFile = (fid) => {
    d.files = (d.files || []).filter((f) => f.id !== fid);
    // A photo that was never saved with the bill can go at once; a saved one is removed when you press Save.
    if (!original || !(original.files || []).some((f) => f.id === fid)) forgetFile(fid);
    drawFiles(); saveDraft();
  };
  drawRows(); drawTotals(); drawFiles();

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

  $('#docForm').addEventListener('input', saveDraft);
  $('#docForm').addEventListener('change', saveDraft);

  if ($('#f-ptype')) $('#f-ptype').addEventListener('change', showType);
  $('#f-party').addEventListener('change', () => {
    const name = $('#f-party').value.trim().toLowerCase();
    const same = (x) => x.name.toLowerCase() === name;
    // Prefer the chosen khata; if the name is only in the other khata, switch to it.
    let p = db.parties.find((x) => x.type === curType() && same(x));
    if (!p && $('#f-ptype')) {
      p = db.parties.find((x) => partyTypesFor(d.kind).includes(x.type) && same(x));
      if (p) { $('#f-ptype').value = p.type; showType(); }
    }
    if (p) { $('#f-phone').value = p.phone || ''; $('#f-address').value = p.address || ''; saveDraft(); }
  });

  $('#docForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#f-party').value.trim();
    if (!name) return;
    collect();
    if (checkStock().length) {
      alert(t('Not enough stock. Please add a Purchase or adjust the stock in Inventory first, or reduce the quantity.'));
      return;
    }
    const doc = { ...d };
    Object.keys(doc).forEach((key) => { if (key.startsWith('_')) delete doc[key]; });
    doc.items = doc.items.filter((it) => String(it.desc).trim() || num(it.rate));
    doc.discount = num(doc.discount); doc.taxPct = num(doc.taxPct); doc.paid = num(doc.paid);
    if (!doc.items.length) { alert(t('Please add at least one item.')); return; }
    if (!(doc.files || []).length) delete doc.files;
    const kept = new Set((doc.files || []).map((f) => f.id));
    const removedFiles = ((original && original.files) || []).filter((f) => !kept.has(f.id));

    const type = curType();
    let p = db.parties.find((x) => x.type === type && x.name.toLowerCase() === name.toLowerCase());
    if (!p) { p = { id: uid(), type, name, phone: '', address: '', opening: 0 }; db.parties.push(p); log('Added ' + type, name); }
    if ($('#f-phone').value.trim()) p.phone = $('#f-phone').value.trim();
    if ($('#f-address').value.trim()) p.address = $('#f-address').value.trim();
    doc.partyId = p.id;

    const total = rs(docTotals(doc).total);
    if (!doc.id) {
      doc.id = uid(); doc.no = nextNo(doc.kind); db.docs.push(doc);
      log('Created ' + KINDS[doc.kind].label, `${doc.no} – ${p.name} – ${total}`);
    } else {
      const i = db.docs.findIndex((x) => x.id === doc.id);
      const before = i >= 0 ? rs(docTotals(db.docs[i]).total) : '';
      if (i >= 0) db.docs[i] = doc; else db.docs.push(doc);
      log('Edited ' + KINDS[doc.kind].label, `${doc.no} – ${p.name} – ${before !== total ? `${before} → ${total}` : total}`);
    }
    removedFiles.forEach((f) => forgetFile(f.id));
    save();
    clearDraft();
    location.hash = `#/doc/view/${doc.id}`;
  };
}

/* ---------- Document view / print ---------- */
function docHeader(s, title, no, date, L = dt) {
  const logo = s.logo ? `<img class="doc-logo" src="${h(s.logo)}" alt="" style="height:${clampLogo(s.logoSize)}px">` : '';
  const nameBlock = (s.showName || !s.logo)
    ? `<div><div class="co">${h(s.company)}</div>${s.tagline ? `<div class="tagline">${h(s.tagline)}</div>` : ''}</div>`
    : (s.tagline ? `<div class="tagline">${h(s.tagline)}</div>` : '');
  const contact = [s.address, s.phone, s.email, s.ntn ? 'NTN: ' + s.ntn : ''].filter(Boolean).map(h).join(' · ');
  return `
    <div class="doc-head">
      <div class="brand">${logo}${nameBlock}</div>
      <div><div class="kind">${h(title)}</div>
        <div class="kind-meta"><b>${L('No:')}</b> <bdi>${h(no)}</bdi><br><b>${L('Date:')}</b> <bdi>${fdate(date)}</bdi></div></div>
    </div>
    ${contact ? `<div class="co-contact">${contact}</div>` : ''}`;
}
const docDir = () => (db.settings.docLang === 'ur' ? 'rtl' : 'ltr');

function docView(id) {
  const d = db.docs.find((x) => x.id === id);
  if (!d) return `<div class="card">${t('Document not found.')}</div>`;
  const k = KINDS[d.kind];
  const p = party(d.partyId) || { name: '-' };
  const pi = payInfo(d);
  const s = db.settings;
  const isQuote = !k.ledger;
  const wa = p.phone ? waLink(p.phone, docWhatsAppText(d)) : '';

  const statusBar = isQuote ? `
    <div class="card no-print"><div class="row" style="align-items:center">
      <div style="flex:0 0 auto"><b>${t('Status')}:</b> ${quoteTag(d)}</div>
      <div class="actions" style="flex:1 1 auto">
        ${Object.entries(QUOTE_STATUS).map(([v, l]) => `<button class="small ${((d.status || 'pending') === v) ? 'primary' : ''}" onclick="setQuoteStatus('${d.id}','${v}')">${t(l)}</button>`).join('')}
      </div>
    </div></div>` : `
    <div class="card no-print">
      <div class="row" style="align-items:center;margin-bottom:${pi.due > 0.004 ? '12px' : '0'}">
        <div style="flex:0 0 auto"><b>${t('Status')}:</b> ${statusTag(pi.status)}</div>
        <div style="flex:0 0 auto">${p.id ? `<a href="#/party/${p.id}">📒 ${t(p.type === 'dealer' ? 'In Dealer Khata' : 'In Customer Khata')}: <b>${h(p.name)}</b></a>` : ''}</div>
        <div class="muted" style="flex:1 1 auto">${t(d.kind === 'purchase' ? 'Paid' : 'Received')}: ${rs(pi.received)}${pi.later ? ` (${t('incl. {amt} from khata', { amt: rs(pi.later) })})` : ''} · ${t('Remaining')}: <b>${rs(pi.due)}</b></div>
      </div>
      ${pi.due > 0.004 ? `<form class="row" onsubmit="payDoc(event,'${d.id}')">
        <div><label for="pd-amt">${t(d.kind === 'purchase' ? 'Record payment made' : 'Record payment received')}</label><input id="pd-amt" type="number" step="any" min="0" value="${fmt(pi.due, 2).replace(/,/g, '')}" required></div>
        <div><label for="pd-date">${t('Date')}</label><input id="pd-date" type="date" value="${today()}" required></div>
        <div><label for="pd-note">${t('Note (cash, bank, cheque…)')}</label><input id="pd-note"></div>
        <div style="flex:0 0 auto"><button class="primary">${t('Save payment')}</button></div>
      </form>` : ''}
    </div>`;

  return `
  <div class="head no-print">
    <a href="#/list/${d.kind}">← ${t('All')} ${t(k.plural)}</a>
    <div class="actions">
      <a class="btn primary" href="#/doc/edit/${d.id}">✏ ${t('Edit')}</a>
      <button onclick="window.print()">${t('Print / Save PDF')}</button>
      ${wa ? `<a class="btn wa" href="${h(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : `<button class="wa" onclick="alert(t('Add a phone number for this party first (Edit → Phone).'))">WhatsApp</button>`}
      ${p.id ? `<a class="btn" href="#/party/${p.id}">📒 ${t('Open khata')}</a>` : ''}
      ${isQuote ? `<button onclick="convertDoc('${d.id}')">${t('Make Invoice from this')}</button>` : ''}
      <button class="danger" onclick="deleteDoc('${d.id}')">${t('Delete')}</button>
    </div>
  </div>
  ${statusBar}
  <div class="card no-print">
    <h2 style="margin-bottom:8px">📎 ${t(d.kind === 'purchase' ? "Supplier's bill photo" : 'Photos / attachments')}</h2>
    ${d.kind === 'purchase' && !(d.files || []).length ? `<p class="note" style="margin-top:0">${t('Take a photo of the bill the dealer gave you, or attach their PDF invoice.')}</p>` : ''}
    ${filesBox('doc', d.id)}
  </div>
  <div class="doc" dir="${docDir()}" lang="${db.settings.docLang}" style="--doc:${safeColor(s.color)}">
    ${docHeader(s, dt(k.label), d.no, d.date)}
    <div class="doc-meta">
      <div>
        <div class="muted" style="font-size:13px">${k.party === 'dealer' ? dt('Supplier') : dt('Bill to')}</div>
        <b>${h(p.name)}</b><br>
        ${p.phone ? h(p.phone) + '<br>' : ''}${p.address ? h(p.address) : ''}
      </div>
      ${k.ledger && d.kind !== 'purchase' ? `<div class="paid-stamp ${pi.status}">${dt(pi.status === 'paid' ? 'PAID' : pi.status === 'partial' ? 'PARTLY PAID' : 'UNPAID')}</div>` : ''}
    </div>
    <div class="table-wrap"><table class="doc-table">
      <thead><tr><th>#</th><th>${dt('Description')}</th><th class="num">${dt('Qty')}</th><th>${dt('Unit')}</th><th class="num">${dt('Rate')}</th><th class="num">${dt('Amount')}</th></tr></thead>
      <tbody>${d.items.map((it, i) => `<tr><td>${i + 1}</td><td>${h(it.desc)}</td><td class="num">${fmt(it.qty)}</td><td>${h(it.unit)}</td><td class="num">${rs(it.rate)}</td><td class="num">${rs(num(it.qty) * num(it.rate))}</td></tr>`).join('')}</tbody>
    </table></div>
    <div class="totals" style="margin-top:12px">
      <div><span>${dt('Subtotal')}</span><span>${rs(pi.sub)}</span></div>
      ${pi.discount ? `<div><span>${dt('Discount')}</span><span>− ${rs(pi.discount)}</span></div>` : ''}
      ${pi.tax ? `<div><span>${dt('Tax')} (${fmt(d.taxPct)}%)</span><span>${rs(pi.tax)}</span></div>` : ''}
      <div class="grand"><span>${dt('Total')}</span><span>${rs(pi.total)}</span></div>
      ${k.ledger ? `<div><span>${dt(d.kind === 'purchase' ? 'Paid' : 'Received')}</span><span>${rs(pi.received)}</span></div><div><b>${dt('Remaining')}</b><b>${rs(pi.due)}</b></div>` : ''}
    </div>
    ${s.showWords ? `<div class="words"><b>${dt('Amount in words:')}</b> <span dir="ltr">${h(amountWords(pi.total))}</span></div>` : ''}
    ${d.notes ? `<div style="margin-top:16px"><b>${dt('Notes')}</b><div dir="auto" style="white-space:pre-wrap">${h(d.notes)}</div></div>` : ''}
    ${s.bank && d.kind !== 'purchase' ? `<div style="margin-top:16px"><b>${dt('Payment / bank details')}</b><div dir="auto" style="white-space:pre-wrap">${h(s.bank)}</div></div>` : ''}
    ${s.terms && d.kind !== 'purchase' ? `<div style="margin-top:16px"><b>${dt('Terms')}</b><div class="muted" dir="auto" style="white-space:pre-wrap">${h(s.terms)}</div></div>` : ''}
    ${s.showSign ? `<div class="sign"><div>${dt('Customer signature')}</div><div>${dt('For')} ${h(s.company)}</div></div>` : ''}
    ${s.footer ? `<div class="doc-footer" dir="auto">${h(s.footer)}</div>` : ''}
  </div>`;
}

window.payDoc = (e, id) => {
  e.preventDefault();
  const d = db.docs.find((x) => x.id === id);
  const amt = num($('#pd-amt').value);
  if (!d || amt <= 0) return;
  db.entries.push({ id: uid(), partyId: d.partyId, docId: d.id, kind: payKind(party(d.partyId) || {}, flowOf(d.kind)), amount: amt, date: $('#pd-date').value, note: $('#pd-note').value.trim() });
  log(d.kind === 'purchase' ? 'Payment made' : 'Payment received', `${d.no} – ${(party(d.partyId) || {}).name || ''} – ${rs(amt)}`);
  save(); render();
};
window.setQuoteStatus = (id, st) => {
  const d = db.docs.find((x) => x.id === id);
  if (!d) return;
  d.status = st;
  log('Changed status', `${d.no} → ${QUOTE_STATUS[st]}`);
  save(); render();
};
window.convertDoc = (id) => {
  const src = db.docs.find((x) => x.id === id);
  if (!src) return;
  src.status = 'accepted';
  const d = { ...structuredClone(src), id: uid(), kind: 'invoice', no: nextNo('invoice'), date: today(), paid: 0,
    notes: (src.notes ? src.notes + '\n' : '') + `Ref: ${src.no}` };
  delete d.status;
  delete d.files; // photos stay with the quotation
  db.docs.push(d);
  log('Created Invoice', `${d.no} from ${src.no}`);
  save();
  location.hash = `#/doc/edit/${d.id}`;
};
window.deleteDoc = (id) => {
  const d = db.docs.find((x) => x.id === id);
  if (!d || !confirm(t('Delete {kind} {no}? This cannot be undone.', { kind: t(KINDS[d.kind].label), no: d.no }))) return;
  db.docs = db.docs.filter((x) => x.id !== id);
  forgetFiles(d);
  db.entries.forEach((e) => { if (e.docId === id) delete e.docId; });
  log('Deleted ' + KINDS[d.kind].label, `${d.no} – ${(party(d.partyId) || {}).name || ''} – ${rs(docTotals(d).total)}`);
  save();
  location.hash = `#/list/${d.kind}`;
};

/* ---------- Inventory ---------- */
let invSearch = '';
function inventoryView(lowOnly) {
  const q = invSearch.toLowerCase();
  const all = db.products.map((p) => ({ p, stock: stockOf(p) }));
  const lowCount = all.filter(({ p, stock }) => stock <= num(p.lowAt)).length;
  const value = all.reduce((s, { p, stock }) => s + Math.max(0, stock) * num(p.costPrice), 0);
  const list = all.filter(({ p, stock }) => (!q || p.name.toLowerCase().includes(q)) && (!lowOnly || stock <= num(p.lowAt)))
    .sort((a, b) => a.p.name.localeCompare(b.p.name));
  return `
  <div class="head"><h1>${t('Inventory / Stock')}</h1></div>
  <div class="stats">
    <div class="stat"><div class="label">${t('Products')}</div><div class="value">${db.products.length}</div></div>
    <div class="stat"><div class="label">${t('Low stock')}</div><div class="value ${lowCount ? 'pos' : ''}">${lowCount}</div></div>
    <div class="stat"><div class="label">${t('Stock value (at cost)')}</div><div class="value">${rs(value)}</div></div>
  </div>
  <div class="card">
    <h2>${t('Add product')}</h2>
    <form class="row" onsubmit="addProduct(event)">
      <div><label for="np-name">${t('Product name')}</label><input id="np-name" required></div>
      <div><label for="np-unit">${t('Unit')}</label><input id="np-unit" placeholder="${t('pcs, ft, kg, bag…')}"></div>
      <div><label for="np-sale">${t('Sale price')}</label><input id="np-sale" type="number" step="any"></div>
      <div><label for="np-cost">${t('Purchase price')}</label><input id="np-cost" type="number" step="any"></div>
      <div><label for="np-open">${t('Stock now')}</label><input id="np-open" type="number" step="any" value="0"></div>
      <div><label for="np-low">${t('Low stock alert at')}</label><input id="np-low" type="number" step="any" value="5"></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Add')}</button></div>
    </form>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:12px">
      <div><input placeholder="${t('Search products…')}" value="${h(invSearch)}" oninput="invSearch=this.value; rerenderKeepFocus(this)"></div>
      <div style="flex:0 0 auto" class="actions">
        <a class="btn small ${lowOnly ? '' : 'primary'}" href="#/inventory">${t('All')}</a>
        <a class="btn small ${lowOnly ? 'primary' : ''}" href="#/inventory/low">${t('Low stock only')}</a>
      </div>
    </div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Product')}</th><th class="num">${t('In stock')}</th><th class="num">${t('Sale price')}</th><th class="num">${t('Purchase price')}</th><th></th></tr></thead>
      <tbody>${list.map(({ p, stock }) => `<tr class="click" onclick="go('#/product/${p.id}')">
        <td>${h(p.name)}</td>
        <td class="num">${stock <= num(p.lowAt) ? `<span class="pos">${fmt(stock)} ${h(p.unit)}</span>` : `${fmt(stock)} ${h(p.unit)}`}</td>
        <td class="num">${rs(p.salePrice)}</td><td class="num">${rs(p.costPrice)}</td>
        <td>${stock <= 0 ? `<span class="tag red">${t('Out of stock')}</span>` : stock <= num(p.lowAt) ? `<span class="tag red">${t('Low')}</span>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">${lowOnly ? t('No low-stock products.') + ' 👍' : t('No products yet. Add your first product above.')}</div>`}
  </div>`;
}
window.addProduct = (e) => {
  e.preventDefault();
  const name = $('#np-name').value.trim();
  if (findProduct(name)) { alert(t('A product with this name already exists.')); return; }
  db.products.push({ id: uid(), name, unit: $('#np-unit').value.trim(), salePrice: num($('#np-sale').value),
    costPrice: num($('#np-cost').value), opening: num($('#np-open').value), lowAt: num($('#np-low').value) });
  log('Added product', name);
  save(); render();
};

function productView(id) {
  const p = product(id);
  if (!p) return `<div class="card">${t('Product not found.')}</div>`;
  const { rows, stock } = stockMoves(p);
  const used = rows.some((r) => r.link);
  return `
  <div class="head no-print"><a href="#/inventory">← ${t('Inventory / Stock')}</a></div>
  <div class="card">
    <h1>${h(p.name)}</h1>
    <div class="stats" style="margin:8px 0 0">
      <div class="stat"><div class="label">${t('In stock')}</div><div class="value ${stock <= num(p.lowAt) ? 'pos' : ''}">${fmt(stock)} ${h(p.unit)}</div></div>
      <div class="stat"><div class="label">${t('Low stock alert at')}</div><div class="value">${fmt(p.lowAt)}</div></div>
      <div class="stat"><div class="label">${t('Stock value (at cost)')}</div><div class="value">${rs(Math.max(0, stock) * num(p.costPrice))}</div></div>
    </div>
  </div>
  <div class="card">
    <h2>${t('Add or remove stock')}</h2>
    <p class="note" style="margin-top:-6px">${t('Purchases add stock and invoices / sales remove it automatically. Use this for damage, returns or counting corrections.')}</p>
    <form class="row" onsubmit="adjustStock(event,'${p.id}')">
      <div><label for="a-type">${t('Type')}</label><select id="a-type"><option value="1">${t('Add stock (+)')}</option><option value="-1">${t('Remove stock (−)')}</option></select></div>
      <div><label for="a-qty">${t('Quantity')}</label><input id="a-qty" type="number" step="any" min="0" required></div>
      <div><label for="a-date">${t('Date')}</label><input id="a-date" type="date" value="${today()}" required></div>
      <div><label for="a-note">${t('Reason')}</label><input id="a-note" placeholder="${t('damaged, returned…')}"></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Save')}</button></div>
    </form>
  </div>
  <div class="card">
    <h2>${t('Stock history')}</h2>
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Date')}</th><th>${t('Details')}</th><th class="num">${t('In')}</th><th class="num">${t('Out')}</th><th class="num">${t('Balance')}</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${fdate(r.date)}</td><td>${r.link ? `<a href="${r.link}">${h(r.desc)}</a>` : h(r.desc)}</td>
        <td class="num">${r.qty > 0 ? fmt(r.qty) : ''}</td><td class="num">${r.qty < 0 ? fmt(-r.qty) : ''}</td><td class="num">${fmt(r.bal)}</td>
        <td>${r.adjId ? `<button class="small danger" onclick="deleteAdj('${r.adjId}')" aria-label="${t('Delete')}">✕</button>` : ''}</td></tr>`).join('')}</tbody>
    </table></div>` : `<div class="empty">${t('No stock movements yet.')}</div>`}
  </div>
  <div class="card">
    <h2>${t('Edit product')}</h2>
    <form class="row" onsubmit="saveProduct(event,'${p.id}')">
      <div><label for="ep-name">${t('Name')}</label><input id="ep-name" value="${h(p.name)}" required></div>
      <div><label for="ep-unit">${t('Unit')}</label><input id="ep-unit" value="${h(p.unit)}"></div>
      <div><label for="ep-sale">${t('Sale price')}</label><input id="ep-sale" type="number" step="any" value="${h(p.salePrice)}"></div>
      <div><label for="ep-cost">${t('Purchase price')}</label><input id="ep-cost" type="number" step="any" value="${h(p.costPrice)}"></div>
      <div><label for="ep-open">${t('Opening stock')}</label><input id="ep-open" type="number" step="any" value="${h(p.opening)}"></div>
      <div><label for="ep-low">${t('Low stock alert at')}</label><input id="ep-low" type="number" step="any" value="${h(p.lowAt)}"></div>
      <div style="flex:0 0 auto" class="actions"><button class="primary">${t('Save')}</button>
        <button type="button" class="danger" onclick="deleteProduct('${p.id}')" ${used ? `disabled title="${t('Used in documents')}"` : ''}>${t('Delete')}</button></div>
    </form>
  </div>`;
}
window.adjustStock = (e, id) => {
  e.preventDefault();
  const p = product(id);
  const sign = num($('#a-type').value);
  const qty = num($('#a-qty').value);
  if (sign < 0 && qty > stockOf(p) + 1e-9) { alert(t('You cannot remove more than the stock available ({n}).', { n: fmt(stockOf(p)) })); return; }
  db.stockAdj.push({ id: uid(), productId: id, date: $('#a-date').value, qty: sign * qty, note: $('#a-note').value.trim() });
  log('Stock adjustment', `${p.name}: ${sign > 0 ? '+' : '−'}${fmt(qty)}`);
  save(); render();
};
window.deleteAdj = (id) => {
  if (!confirm(t('Delete this stock entry?'))) return;
  const a = db.stockAdj.find((x) => x.id === id);
  db.stockAdj = db.stockAdj.filter((x) => x.id !== id);
  if (a) log('Deleted stock adjustment', `${(product(a.productId) || {}).name || ''}: ${fmt(a.qty)}`);
  save(); render();
};
window.saveProduct = (e, id) => {
  e.preventDefault();
  const p = product(id);
  const name = $('#ep-name').value.trim();
  const other = findProduct(name);
  if (other && other.id !== id) { alert(t('Another product already has this name.')); return; }
  Object.assign(p, { name, unit: $('#ep-unit').value.trim(), salePrice: num($('#ep-sale').value), costPrice: num($('#ep-cost').value),
    opening: num($('#ep-open').value), lowAt: num($('#ep-low').value) });
  log('Edited product', name);
  save(); render();
};
window.deleteProduct = (id) => {
  if (!confirm(t('Delete this product?'))) return;
  const p = product(id);
  db.products = db.products.filter((x) => x.id !== id);
  db.stockAdj = db.stockAdj.filter((a) => a.productId !== id);
  log('Deleted product', p ? p.name : '');
  save(); location.hash = '#/inventory';
};

/* ---------- Expenses ---------- */
let expMonth = '';
function expensesView() {
  if (!expMonth) expMonth = today().slice(0, 7);
  const list = db.expenses.filter((x) => (x.date || '').startsWith(expMonth)).sort((a, b) => byDate(b, a));
  const total = list.reduce((s, x) => s + num(x.amount), 0);
  const byCat = {};
  list.forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) + num(x.amount); });
  const cats = [...new Set([...EXPENSE_CATS, ...db.expenses.map((x) => x.category).filter(Boolean)])];
  return `
  <div class="head"><h1>${t('Expenses')}</h1></div>
  <div class="card">
    <h2>${t('Add expense')}</h2>
    <form class="row" onsubmit="addExpense(event)">
      <div><label for="x-date">${t('Date')}</label><input id="x-date" type="date" value="${today()}" required></div>
      <div><label for="x-cat">${t('Category')}</label><input id="x-cat" list="catList" required placeholder="${t('Rent, Salary, Fuel…')}">
        <datalist id="catList">${cats.map((c) => `<option value="${h(c)}">${h(t(c))}</option>`).join('')}</datalist></div>
      <div><label for="x-amt">${t('Amount')}</label><input id="x-amt" type="number" step="any" min="0" required></div>
      <div><label for="x-note">${t('Details')}</label><input id="x-note" placeholder="${t('e.g. shop rent November')}"></div>
      <div style="flex:0 0 auto"><label>${t('Bill / receipt photo')}</label>${fileInput('pickedFiles(this)', 'x-files')}<div class="note picked"></div></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Add')}</button></div>
    </form>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:12px;align-items:center">
      <div style="flex:0 1 200px"><label for="x-month">${t('Month')}</label><input id="x-month" type="month" value="${h(expMonth)}" onchange="expMonth=this.value; render()"></div>
      <div class="stat" style="flex:0 1 260px"><div class="label">${t('Total this month')}</div><div class="value">${rs(total)}</div></div>
    </div>
    ${Object.keys(byCat).length ? `<div class="chips">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<span class="chip">${h(t(c))}: <b>${rs(v)}</b></span>`).join('')}</div>` : ''}
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Date')}</th><th>${t('Category')}</th><th>${t('Details')}</th><th class="num">${t('Amount')}</th><th></th></tr></thead>
      <tbody>${list.map((x) => `<tr><td>${fdate(x.date)}</td><td>${h(t(x.category))}</td><td>${h(x.note)}</td><td class="num">${rs(x.amount)}</td>
        <td class="nowrap">${clipBtn('expense', x)} <button class="small danger" onclick="deleteExpense('${x.id}')" aria-label="${t('Delete')}">✕</button></td></tr>`).join('')}</tbody>
    </table></div>` : `<div class="empty">${t('No expenses in this month.')}</div>`}
  </div>`;
}
window.addExpense = async (e) => {
  e.preventDefault();
  const x = { id: uid(), date: $('#x-date').value, category: $('#x-cat').value.trim(), amount: num($('#x-amt').value), note: $('#x-note').value.trim() };
  const files = await storeFiles($('#x-files').files);
  if (files.length) x.files = files;
  db.expenses.push(x);
  expMonth = x.date.slice(0, 7);
  log('Added expense', `${x.category} – ${rs(x.amount)}`);
  save(); render();
};
window.deleteExpense = (id) => {
  if (!confirm(t('Delete this expense?'))) return;
  const x = db.expenses.find((y) => y.id === id);
  db.expenses = db.expenses.filter((y) => y.id !== id);
  forgetFiles(x);
  if (x) log('Deleted expense', `${x.category} – ${rs(x.amount)}`);
  save(); render();
};

/* ---------- Reports ---------- */
function computeReport(from, to) {
  const inR = (d) => (d || '') >= from && (d || '') <= to;
  const r = { salesNet: 0, tax: 0, cogs: 0, purchases: 0, expenses: 0, received: 0, paidOut: 0, unlinkedSales: 0,
    byCustomer: {}, byProduct: {}, byCat: {}, count: 0 };
  db.docs.filter((d) => inR(d.date)).forEach((d) => {
    const tt = docTotals(d);
    if (d.kind === 'invoice' || d.kind === 'sale') {
      r.count++;
      const net = tt.sub - tt.discount;
      r.salesNet += net; r.tax += tt.tax; r.received += tt.paid;
      const name = (party(d.partyId) || {}).name || '-';
      const c = r.byCustomer[name] || (r.byCustomer[name] = { sales: 0, docs: 0 });
      c.sales += tt.total; c.docs++;
      const factor = tt.sub ? net / tt.sub : 1; // spread discount over items
      d.items.forEach((it) => {
        const rev = num(it.qty) * num(it.rate) * factor;
        const pr = it.productId && product(it.productId);
        if (pr) {
          const cost = num(it.qty) * num(pr.costPrice);
          r.cogs += cost;
          const x = r.byProduct[pr.id] || (r.byProduct[pr.id] = { name: pr.name, unit: pr.unit, qty: 0, rev: 0, cost: 0 });
          x.qty += num(it.qty); x.rev += rev; x.cost += cost;
        } else r.unlinkedSales += rev;
      });
    } else if (d.kind === 'purchase') {
      r.purchases += tt.total; r.paidOut += tt.paid;
    }
  });
  db.entries.filter((e) => isPayEntry(e) && inR(e.date)).forEach((e) => {
    const p = party(e.partyId);
    if (!p) return;
    if (entryFlow(p, e) === 'in') r.received += num(e.amount); else r.paidOut += num(e.amount);
  });
  db.expenses.filter((x) => inR(x.date)).forEach((x) => {
    r.expenses += num(x.amount); r.paidOut += num(x.amount);
    r.byCat[x.category] = (r.byCat[x.category] || 0) + num(x.amount);
  });
  r.gross = r.salesNet - r.cogs;
  r.net = r.gross - r.expenses;
  return r;
}

let repFrom = '', repTo = '';
function reportsView() {
  if (!repFrom) repFrom = monthStart();
  if (!repTo) repTo = today();
  const r = computeReport(repFrom, repTo);
  const y = today().slice(0, 4);
  const quick = [
    ['This month', monthStart(), today()],
    ['Last month', (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 8) + '01'; })(),
      (() => { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 10); })()],
    ['This year', y + '-01-01', today()],
  ];
  const row = (l, v, cls = '') => `<div><span>${t(l)}</span><b class="${cls}">${v}</b></div>`;
  return `
  <div class="head"><h1>${t('Reports & Profit')}</h1><button class="no-print" onclick="window.print()">${t('Print / Save PDF')}</button></div>
  <div class="card no-print">
    <div class="row">
      <div><label for="r-from">${t('From')}</label><input id="r-from" type="date" value="${repFrom}" onchange="repFrom=this.value; render()"></div>
      <div><label for="r-to">${t('To')}</label><input id="r-to" type="date" value="${repTo}" onchange="repTo=this.value; render()"></div>
      <div class="actions" style="flex:2 1 260px">${quick.map(([l, f, to]) => `<button class="small ${repFrom === f && repTo === to ? 'primary' : ''}" onclick="repFrom='${f}'; repTo='${to}'; render()">${t(l)}</button>`).join('')}</div>
    </div>
  </div>
  <p class="muted print-only">${h(db.settings.company)} · ${fdate(repFrom)} – ${fdate(repTo)}</p>
  <div class="stats">
    <div class="stat"><div class="label">${t('Sales (without tax)')}</div><div class="value">${rs(r.salesNet)}</div><div class="sub">${t('{n} invoices / sales', { n: r.count })}</div></div>
    <div class="stat"><div class="label">${t('Expenses')}</div><div class="value">${rs(r.expenses)}</div></div>
    <div class="stat"><div class="label">${t('Net profit')}</div><div class="value ${r.net >= 0 ? 'neg' : 'pos'}">${rs(r.net)}</div></div>
  </div>
  <div class="grid2">
    <div class="card">
      <h2>${t('Profit & loss')}</h2>
      <div class="result">
        ${row('Sales (without tax)', rs(r.salesNet))}
        ${row('Cost of goods sold', '− ' + rs(r.cogs))}
        ${row('Gross profit', rs(r.gross))}
        ${row('Expenses', '− ' + rs(r.expenses))}
        ${row('Net profit', rs(r.net), r.net >= 0 ? 'neg' : 'pos')}
      </div>
      ${r.unlinkedSales ? `<p class="note">${t('{amt} of sales are items not linked to inventory, so their cost is not known and counted as zero.', { amt: rs(r.unlinkedSales) })}</p>` : ''}
    </div>
    <div class="card">
      <h2>${t('Cash flow')}</h2>
      <div class="result">
        ${row('Money received', rs(r.received), 'neg')}
        ${row('Money paid (dealers + expenses)', rs(r.paidOut))}
        ${row('Difference', rs(r.received - r.paidOut), r.received - r.paidOut >= 0 ? 'neg' : 'pos')}
        ${row('Purchases', rs(r.purchases))}
        ${row('Tax collected', rs(r.tax))}
      </div>
    </div>
  </div>
  <div class="card">
    <h2>${t('Product-wise')}</h2>
    ${Object.keys(r.byProduct).length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Product')}</th><th class="num">${t('Qty sold')}</th><th class="num">${t('Sales')}</th><th class="num">${t('Cost')}</th><th class="num">${t('Profit')}</th></tr></thead>
      <tbody>${Object.values(r.byProduct).sort((a, b) => (b.rev - b.cost) - (a.rev - a.cost)).map((x) => `<tr><td>${h(x.name)}</td><td class="num">${fmt(x.qty)} ${h(x.unit)}</td>
        <td class="num">${rs(x.rev)}</td><td class="num">${rs(x.cost)}</td><td class="num ${x.rev - x.cost >= 0 ? 'neg' : 'pos'}">${rs(x.rev - x.cost)}</td></tr>`).join('')}</tbody>
    </table></div>` : `<div class="empty">${t('No inventory products sold in this period.')}</div>`}
  </div>
  <div class="grid2">
    <div class="card">
      <h2>${t('Customer-wise')}</h2>
      ${Object.keys(r.byCustomer).length ? `<div class="table-wrap"><table>
        <thead><tr><th>${t('Customer')}</th><th class="num">${t('Bills')}</th><th class="num">${t('Sales')}</th></tr></thead>
        <tbody>${Object.entries(r.byCustomer).sort((a, b) => b[1].sales - a[1].sales).map(([n, x]) => `<tr><td>${h(n)}</td><td class="num">${x.docs}</td><td class="num">${rs(x.sales)}</td></tr>`).join('')}</tbody>
      </table></div>` : `<div class="empty">${t('No sales in this period.')}</div>`}
    </div>
    <div class="card">
      <h2>${t('Expenses by category')}</h2>
      ${Object.keys(r.byCat).length ? `<div class="table-wrap"><table>
        <thead><tr><th>${t('Category')}</th><th class="num">${t('Amount')}</th></tr></thead>
        <tbody>${Object.entries(r.byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<tr><td>${h(t(c))}</td><td class="num">${rs(v)}</td></tr>`).join('')}</tbody>
      </table></div>` : `<div class="empty">${t('No expenses in this period.')}</div>`}
    </div>
  </div>`;
}

/* ---------- Khata: party lists ---------- */
let partySearch = '';
function partiesView(type) {
  if (type !== 'customer' && type !== 'dealer') return denied();
  const isCust = type === 'customer';
  const q = partySearch.toLowerCase();
  const list = db.parties.filter((p) => p.type === type && (!q || p.name.toLowerCase().includes(q) || (p.phone || '').includes(q)))
    .map((p) => ({ p, bal: ledger(p).balance }))
    .sort((a, b) => b.bal - a.bal || a.p.name.localeCompare(b.p.name));
  const total = list.reduce((s, x) => s + Math.max(0, x.bal), 0);
  const owesUs = isCust ? 0 : list.reduce((s, x) => s + Math.max(0, -x.bal), 0);
  return `
  <div class="head"><h1>${t(isCust ? 'Customer Khata' : 'Dealer Khata')}</h1></div>
  <div class="stats"><div class="stat"><div class="label">${t(isCust ? 'Total to receive (baqaya)' : 'Total to pay')}</div><div class="value ${total > 0 ? 'pos' : ''}">${rs(total)}</div></div>
    ${owesUs > 0.004 ? `<div class="stat"><div class="label">${t('Dealers owe us (our invoices)')}</div><div class="value pos">${rs(owesUs)}</div></div>` : ''}</div>
  <div class="card">
    <h2>${t(isCust ? 'Add customer' : 'Add dealer')}</h2>
    <form class="row" onsubmit="addParty(event,'${type}')">
      <div><label for="np-name">${t('Name')}</label><input id="np-name" required></div>
      <div><label for="np-phone">${t('Phone')}</label><input id="np-phone" type="tel"></div>
      <div><label for="np-address">${t('Address')}</label><input id="np-address"></div>
      <div><label for="np-open">${t(isCust ? 'Old balance they owe' : 'Old balance we owe')}</label><input id="np-open" type="number" step="any" value="0"></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Add')}</button></div>
    </form>
  </div>
  <div class="card">
    <div style="margin-bottom:12px"><input placeholder="${t('Search by name or phone…')}" value="${h(partySearch)}" oninput="partySearch=this.value; rerenderKeepFocus(this)"></div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Name')}</th><th>${t('Phone')}</th><th class="num">${t(isCust ? 'They owe (baqaya)' : 'We owe')}</th><th class="no-print"></th></tr></thead>
      <tbody>${list.map(({ p, bal }) => `<tr class="click" onclick="go('#/party/${p.id}')">
        <td>${h(p.name)}</td><td>${h(p.phone)}</td>
        <td class="num">${bal > 0.004 ? `<span class="pos">${rs(bal)}</span>` : bal < -0.004 ? `<span class="neg">${rs(-bal)} ${t(isCust ? 'advance' : 'they owe us')}</span>` : `<span class="tag green">${t('Clear')}</span>`}</td>
        <td class="num no-print"><a class="btn small" href="#/doc/new/invoice/${p.id}" onclick="event.stopPropagation()">+ ${t('Invoice')}</a></td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">${t(isCust ? 'No customers yet.' : 'No dealers yet.')}</div>`}
  </div>`;
}
window.addParty = (e, type) => {
  e.preventDefault();
  const name = $('#np-name').value.trim();
  if (db.parties.some((p) => p.type === type && p.name.toLowerCase() === name.toLowerCase())) { alert(t('This name already exists.')); return; }
  db.parties.push({ id: uid(), type, name, phone: $('#np-phone').value.trim(), address: $('#np-address').value.trim(), opening: num($('#np-open').value) });
  log('Added ' + type, name);
  save(); render();
};

/* ---------- Khata: single party ledger ---------- */
function partyView(id) {
  const p = party(id);
  if (!p) return `<div class="card">${t('Not found.')}</div>`;
  const isCust = p.type === 'customer';
  const { rows, balance } = ledger(p);
  const docs = db.docs.filter((d) => d.partyId === p.id);
  const open = docs.filter((d) => KINDS[d.kind].ledger && payInfo(d).status !== 'paid').sort(byDate);
  const s = db.settings;
  const entries = db.entries.filter((e) => e.partyId === p.id);
  const entryById = Object.fromEntries(entries.map((e) => [e.id, e]));
  const docFiles = Object.fromEntries(docs.map((d) => [d.id, (d.files || []).length]));
  // All bill photos of this party: from purchases / invoices and from khata entries.
  const photos = [
    ...docs.flatMap((d) => (d.files || []).map((f) => ({ f, date: d.date, label: `${t(KINDS[d.kind].label)} ${d.no}`, link: `#/doc/view/${d.id}` }))),
    ...entries.flatMap((e) => (e.files || []).map((f) => ({ f, date: e.date, label: (e.kind === 'charge' ? t('Amount charged') : entryFlow(p, e) === 'in' ? t('Payment received') : t('Payment made')) + ' ' + rs(e.amount) }))),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  // Customer: positive = they owe us. Dealer: positive = we owe them, negative = they owe us (our invoices).
  const balLabel = isCust ? (balance < -0.004 ? 'Advance' : 'Balance due') : (balance < -0.004 ? 'Dealer owes us' : 'We owe dealer');
  const waText = [`*${s.company}*`, `${t('Khata statement')}: ${p.name}`, `${t('Date')}: ${fdate(today())}`, '',
    ...open.map((d) => `${d.no} (${fdate(d.date)}): ${rs(payInfo(d).due)}`), '',
    `*${t(balLabel)}: ${rs(Math.abs(balance))}*`, s.bank ? '\n' + s.bank : '', s.phone ? `📞 ${s.phone}` : ''].join('\n').trim();

  return `
  <div class="head no-print">
    <a href="#/parties/${p.type}">← ${t(isCust ? 'Customer Khata' : 'Dealer Khata')}</a>
    <div class="actions">
      <button onclick="window.print()">${t('Print statement')}</button>
      ${p.phone ? `<a class="btn wa" href="${h(waLink(p.phone, waText))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      <a class="btn primary" href="#/doc/new/invoice/${p.id}">+ ${t('Add invoice')}</a>
      ${isCust ? '' : `<a class="btn" href="#/doc/new/purchase/${p.id}">+ ${t('Purchase')}</a>`}
      <a class="btn" href="#/doc/new/quote/${p.id}">+ ${t('Quotation')}</a>
    </div>
  </div>
  <div class="card">
    <h1>${h(p.name)}</h1>
    <div class="muted">${[p.phone, p.address].filter(Boolean).map(h).join(' · ') || t('No contact details')}</div>
    <div class="stat" style="margin-top:12px;max-width:320px">
      <div class="label">${t(isCust ? (balance < -0.004 ? 'Advance' : 'Customer owes us (baqaya)') : balLabel)}</div>
      <div class="value ${Math.abs(balance) > 0.004 ? 'pos' : 'neg'}">${rs(Math.abs(balance))}</div>
    </div>
    <div class="actions no-print" style="margin-top:12px">
      <a class="btn primary" href="#/doc/new/invoice/${p.id}">+ ${t('Add invoice')}</a>
      <span class="note" style="margin:0">${t('The invoice amount is added to this khata automatically.')}</span>
    </div>
  </div>

  ${open.length ? `<div class="card no-print">
    <h2>${t('Unpaid bills')}</h2>
    <div class="table-wrap"><table><thead><tr><th>${t('No.')}</th><th>${t('Date')}</th><th class="num">${t('Total')}</th><th class="num">${t('Remaining')}</th><th>${t('Status')}</th></tr></thead>
    <tbody>${open.map((d) => { const pi = payInfo(d); return `<tr class="click" onclick="go('#/doc/view/${d.id}')"><td>${t(KINDS[d.kind].label)} ${h(d.no)}${isCust ? '' : ` <span class="muted">(${t(flowOf(d.kind) === 'in' ? 'they pay us' : 'we pay them')})</span>`}</td><td>${fdate(d.date)}</td><td class="num">${rs(pi.total)}</td><td class="num pos">${rs(pi.due)}</td><td>${statusTag(pi.status)}</td></tr>`; }).join('')}</tbody></table></div>
  </div>` : ''}

  ${photos.length ? `<div class="card no-print">
    <h2>📎 ${t(isCust ? 'Bill photos' : 'Dealer bills & photos')} <span class="muted" style="font-size:14px">(${photos.length})</span></h2>
    <div class="files gallery">${photos.map((x) => `<figure>${fileThumb(x.f, '')}<figcaption>${fdate(x.date)}<br>${x.link ? `<a href="${x.link}">${h(x.label)}</a>` : h(x.label)}</figcaption></figure>`).join('')}</div>
  </div>` : ''}

  <div class="card no-print">
    <h2>${t('Add entry')}</h2>
    <form class="row" onsubmit="addEntry(event,'${p.id}')">
      <div><label for="e-kind">${t('Type')}</label>
        <select id="e-kind">
          <option value="pay">${t(isCust ? 'Payment received from customer' : 'Payment made to dealer')}</option>
          ${isCust ? '' : `<option value="recv" ${balance < -0.004 ? 'selected' : ''}>${t('Payment received from dealer')}</option>`}
          <option value="charge">${t(isCust ? 'Amount charged to customer' : 'Amount charged by dealer')}</option>
        </select></div>
      <div><label for="e-doc">${t('For bill')}</label>
        <select id="e-doc"><option value="">${t('Oldest bills first (automatic)')}</option>
          ${open.map((d) => `<option value="${d.id}">${h(d.no)} – ${rs(payInfo(d).due)}</option>`).join('')}</select></div>
      <div><label for="e-amt">${t('Amount')}</label><input id="e-amt" type="number" step="any" min="0" required></div>
      <div><label for="e-date">${t('Date')}</label><input id="e-date" type="date" value="${today()}" required></div>
      <div><label for="e-note">${t('Note (cash, bank, cheque…)')}</label><input id="e-note"></div>
      <div style="flex:0 0 auto"><label>${t(isCust ? 'Receipt photo' : 'Dealer bill / receipt photo')}</label>${fileInput('pickedFiles(this)', 'e-files')}<div class="note picked"></div></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Save entry')}</button></div>
    </form>
  </div>

  <div class="card">
    <h2>${t('Khata statement')}</h2>
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('Date')}</th><th>${t('Details')}</th><th class="num">${t(isCust ? 'Debit (bill)' : 'Debit (paid / our invoice)')}</th><th class="num">${t(isCust ? 'Credit (received)' : 'Credit (their bill / received)')}</th><th class="num">${t('Balance')}</th><th class="no-print"></th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${fdate(r.date)}</td>
        <td>${r.link ? `<a href="${r.link}">${h(r.desc)}</a>` : h(r.desc)}${r.docId && (docFiles[r.docId] || 0) ? ` <a class="muted" href="${r.link}" title="${t('Bill photos')}">📎${docFiles[r.docId]}</a>` : ''}</td>
        <td class="num">${r.dr ? rs(r.dr) : ''}</td>
        <td class="num">${r.cr ? rs(r.cr) : ''}</td>
        <td class="num">${r.bal < -0.004 ? `${rs(-r.bal)} <span class="muted">${t(isCust ? 'advance' : 'they owe us')}</span>` : rs(r.bal)}</td>
        <td class="no-print nowrap">${r.entryId ? `${clipBtn('entry', entryById[r.entryId])} <button class="small danger" onclick="deleteEntry('${r.entryId}')" aria-label="${t('Delete')}">✕</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>` : `<div class="empty">${t('No entries yet.')}</div>`}
  </div>

  <div class="card no-print">
    <h2>${t('Edit details')}</h2>
    <form class="row" onsubmit="saveParty(event,'${p.id}')">
      <div><label for="ep-name">${t('Name')}</label><input id="ep-name" value="${h(p.name)}" required></div>
      <div><label for="ep-phone">${t('Phone')}</label><input id="ep-phone" type="tel" value="${h(p.phone)}"></div>
      <div><label for="ep-address">${t('Address')}</label><input id="ep-address" value="${h(p.address)}"></div>
      <div><label for="ep-open">${t('Opening balance')}</label><input id="ep-open" type="number" step="any" value="${h(p.opening)}"></div>
      <div style="flex:0 0 auto" class="actions"><button class="primary">${t('Save')}</button>
        <button type="button" class="danger" onclick="deleteParty('${p.id}')" ${docs.length ? `disabled title="${t('Has documents')}"` : ''}>${t('Delete')}</button></div>
    </form>
  </div>`;
}
window.addEntry = async (e, partyId) => {
  e.preventDefault();
  const files = await storeFiles($('#e-files').files);
  const p = party(partyId);
  let kind = $('#e-kind').value;
  const amt = num($('#e-amt').value);
  const docId = kind !== 'charge' ? $('#e-doc').value : '';
  // A payment for a chosen bill always goes in that bill's direction (our invoice → received, their bill → paid).
  const doc = docId && db.docs.find((d) => d.id === docId);
  if (doc) kind = payKind(p, flowOf(doc.kind));
  db.entries.push({ id: uid(), partyId, kind, amount: amt, date: $('#e-date').value, note: $('#e-note').value.trim(), ...(docId ? { docId } : {}), ...(files.length ? { files } : {}) });
  log(kind === 'charge' ? 'Amount charged' : entryFlow(p, { kind }) === 'in' ? 'Payment received' : 'Payment made', `${p.name} – ${rs(amt)}`);
  save(); render();
};
window.deleteEntry = (id) => {
  if (!confirm(t('Delete this entry?'))) return;
  const x = db.entries.find((y) => y.id === id);
  db.entries = db.entries.filter((y) => y.id !== id);
  forgetFiles(x);
  if (x) log('Deleted khata entry', `${(party(x.partyId) || {}).name || ''} – ${rs(x.amount)}`);
  save(); render();
};
window.saveParty = (e, id) => {
  e.preventDefault();
  const p = party(id);
  p.name = $('#ep-name').value.trim(); p.phone = $('#ep-phone').value.trim();
  p.address = $('#ep-address').value.trim(); p.opening = num($('#ep-open').value);
  log('Edited ' + p.type, p.name);
  save(); render();
};
window.deleteParty = (id) => {
  const p = party(id);
  if (!confirm(t('Delete {name} and all their khata entries?', { name: p.name }))) return;
  db.parties = db.parties.filter((x) => x.id !== id);
  db.entries.filter((x) => x.partyId === id).forEach(forgetFiles);
  db.entries = db.entries.filter((x) => x.partyId !== id);
  log('Deleted ' + p.type, p.name);
  save(); location.hash = `#/parties/${p.type}`;
};

/* ---------- Activity log ---------- */
let logSearch = '';
function logView() {
  const q = logSearch.toLowerCase();
  const list = db.log.filter((x) => !q || `${x.action} ${x.detail} ${x.user}`.toLowerCase().includes(q)).slice(0, 500);
  return `
  <div class="head"><h1>${t('Activity Log')}</h1></div>
  <div class="card">
    <p class="note" style="margin-top:0">${t('Every create, edit, delete and payment is recorded here with date and time. The newest is at the top.')}</p>
    <div style="margin-bottom:12px"><input placeholder="${t('Search…')}" value="${h(logSearch)}" oninput="logSearch=this.value; rerenderKeepFocus(this)"></div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${t('When')}</th><th>${t('Who')}</th><th>${t('Action')}</th><th>${t('Details')}</th></tr></thead>
      <tbody>${list.map((x) => `<tr><td style="white-space:nowrap">${ftime(x.at)}</td><td>${h(t(x.user))}</td>
        <td><span class="tag ${/^Deleted/.test(x.action) ? 'red' : /^Edited|^Changed/.test(x.action) ? 'amber' : ''}">${h(t(x.action))}</span></td><td>${h(x.detail)}</td></tr>`).join('')}</tbody>
    </table></div>` : `<div class="empty">${t('Nothing recorded yet.')}</div>`}
  </div>`;
}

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

const inp = (k, label, val = '') => `<div class="field"><label>${t(label)}</label><input data-c="${k}" type="number" step="any" value="${val}"></div>`;
const sel = (k, label, opts, selected) => `<div class="field"><label>${t(label)}</label><select data-c="${k}">${opts.map((o) => {
  const [v, txt] = Array.isArray(o) ? o : [o, o];
  return `<option value="${h(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${h(t(String(txt)))}</option>`;
}).join('')}</select></div>`;
const block = (fn, title, body) => `<div class="card calc-block" data-fn="${fn}"><h2>${t(title)}</h2><div class="row">${body}</div><div class="result"></div></div>`;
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
      ['Cement', `${fmt(dry * c / sum / CFT_PER_BAG, 1)} ${t('bags (50 kg)')}`],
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
      ['Bricks (incl. wastage)', `${fmt(Math.ceil(count * (1 + n('waste') / 100)), 0)} ${t('bricks')}`],
      ['Cement', `${fmt(mortarDry / (1 + r) / CFT_PER_BAG, 1)} ${t('bags')}`],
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
      ['Cement', `${fmt(dry / (1 + r) / CFT_PER_BAG, 1)} ${t('bags')}`],
      ['Sand', `${fmt(dry * r / (1 + r))} cft`],
    ] };
  },
  units(n, v) {
    const [group, factor] = UNITS[v('from')];
    const base = n('v') * factor;
    return { rows: Object.entries(UNITS).filter(([, [g]]) => g === group).map(([name, [, f]]) => [name, fmt(base / f, 4)]),
      note: 'This uses 1 marla = 225 sq ft. Marla size can differ by area.' };
  },
  watts1(n) { const P = n('V') * n('I') * (n('pf') || 1);
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)], ['kVA', fmt(n('V') * n('I') / 1000, 3)], ['Horse power (HP)', fmt(P / 746)]], note: 'P = V × I × pf' }; },
  watts3(n) { const P = SQ3 * n('V') * n('I') * (n('pf') || 1);
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)], ['kVA', fmt(SQ3 * n('V') * n('I') / 1000, 3)], ['Horse power (HP)', fmt(P / 746)]], note: 'P = √3 × V × I × pf' }; },
  wattsdc(n) { const P = n('V') * n('I');
    return { rows: [['Power', `${fmt(P)} W`], ['kW', fmt(P / 1000, 3)]], note: 'P = V × I' }; },
  amps1(n) { const I = n('P') / (n('V') * (n('pf') || 1)); return { rows: ampRows(I), note: 'I = P ÷ (V × pf)' }; },
  amps3(n) { const I = n('P') / (SQ3 * n('V') * (n('pf') || 1)); return { rows: ampRows(I), note: 'I = P ÷ (√3 × V × pf), current in each line' }; },
  ampsdc(n) { const I = n('P') / n('V'); return { rows: ampRows(I), note: 'I = P ÷ V' }; },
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
    else if (!(has('V') && has('I') && has('R'))) return { rows: [['Result', t('Fill any two boxes and leave one empty')]] };
    return { rows: [['Voltage V', `${fmt(V, 3)} V`], ['Current I', `${fmt(I, 3)} A`], ['Resistance R', `${fmt(R, 3)} Ω`], ['Power P = V × I', `${fmt(V * I)} W`]],
      note: 'V = I × R. Leave the box you want to find empty.' };
  },
};

function calcView(tab) {
  if (!ALL_TABS[tab]) tab = 'concrete';
  return `
  <div class="head"><h1>${t('Engineer Calculator')}</h1></div>
  ${CALC_GROUPS.map((g) => `<div class="tab-group"><div class="tab-label">${t(g.name)}</div><div class="tabs">
    ${Object.entries(g.tabs).map(([k, l]) => `<a class="btn ${k === tab ? 'primary' : ''}" href="#/calc/${k}">${t(l)}</a>`).join('')}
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
      $('.result', box).innerHTML = res.rows.map(([a, b]) => `<div><span>${h(t(a))}</span><b dir="ltr">${h(clean(b))}</b></div>`).join('')
        + (res.note ? `<div class="note">${h(t(res.note))}</div>` : '');
    };
    box.addEventListener('input', run);
    box.addEventListener('change', run);
    run();
  });
}

/* ---------- Settings & backup ---------- */
function storageUsed() {
  try { return new Blob([lsGet(KEY) || '']).size; } catch (e) { return 0; }
}
function settingsView() {
  const s = db.settings;
  window._logoTmp = s.logo;
  const used = storageUsed();
  const pct = Math.min(100, used / (5 * 1024 * 1024) * 100);
  return `
  <div class="head"><h1>${t('Settings & Backup')}</h1></div>
  <form class="card" id="settingsForm" onsubmit="saveSettings(event)">
    <h2>${t('Company details')}</h2>
    <div class="row">
      <div class="field"><label for="s-company">${t('Company name')}</label><input id="s-company" value="${h(s.company)}" required></div>
      <div class="field"><label for="s-tagline">${t('Tagline / slogan')}</label><input id="s-tagline" value="${h(s.tagline)}" placeholder="${t('e.g. Electrical & Mechanical Works')}"></div>
      <div class="field"><label for="s-phone">${t('Phone')}</label><input id="s-phone" value="${h(s.phone)}"></div>
    </div>
    <div class="row">
      <div class="field"><label for="s-address">${t('Address')}</label><input id="s-address" value="${h(s.address)}"></div>
      <div class="field"><label for="s-email">${t('Email')}</label><input id="s-email" value="${h(s.email)}"></div>
      <div class="field"><label for="s-ntn">${t('NTN / Tax number')}</label><input id="s-ntn" value="${h(s.ntn)}"></div>
    </div>

    <h2 style="margin-top:12px">${t('Invoice design')}</h2>
    <div class="row">
      <div class="field">
        <label>${t('Logo')}</label>
        <div class="actions">
          <label class="btn" style="margin:0;color:var(--text)">${t('Upload logo')}<input id="s-logo" type="file" accept="image/*" style="display:none"></label>
          <button type="button" class="danger" id="s-logo-remove">${t('Remove logo')}</button>
        </div>
      </div>
      <div class="field"><label for="s-logoSize">${t('Logo size')}: <b id="s-logoSize-val">${clampLogo(s.logoSize)}</b> px</label>
        <input id="s-logoSize" type="range" min="20" max="250" step="5" value="${clampLogo(s.logoSize)}"></div>
      <div class="field"><label for="s-color">${t('Invoice colour')}</label><input id="s-color" type="color" value="${safeColor(s.color)}" style="height:42px;padding:4px"></div>
    </div>
    <div class="row">
      <div class="field"><label for="s-docLang">${t('Invoice language')}</label>
        <select id="s-docLang"><option value="en" ${s.docLang !== 'ur' ? 'selected' : ''}>English</option><option value="ur" ${s.docLang === 'ur' ? 'selected' : ''}>اردو</option></select></div>
      <div class="field"><label for="s-currency">${t('Currency sign')}</label><input id="s-currency" value="${h(s.currency)}" maxlength="6"></div>
      <div class="field"><label for="s-tax">${t('Default tax %')}</label><input id="s-tax" type="number" step="any" value="${h(s.taxPct)}"></div>
    </div>
    <div class="row">
      <label class="check"><input type="checkbox" id="s-showName" ${s.showName ? 'checked' : ''}> ${t('Show company name next to logo')}</label>
      <label class="check"><input type="checkbox" id="s-showSign" ${s.showSign ? 'checked' : ''}> ${t('Show signature lines')}</label>
      <label class="check"><input type="checkbox" id="s-showWords" ${s.showWords ? 'checked' : ''}> ${t('Show amount in words')}</label>
    </div>
    <div class="field"><label for="s-bank">${t('Bank / payment details (printed on invoices)')}</label><textarea id="s-bank" placeholder="Bank: …&#10;Account title: …&#10;IBAN: …">${h(s.bank)}</textarea></div>
    <div class="field"><label for="s-terms">${t('Terms & conditions')}</label><textarea id="s-terms">${h(s.terms)}</textarea></div>
    <div class="field"><label for="s-footer">${t('Footer line')}</label><input id="s-footer" value="${h(s.footer)}"></div>

    <label>${t('Preview')}</label>
    <div class="doc preview" id="s-preview"></div>

    ${cloud ? '' : `<h2 style="margin-top:16px">${t('Login PINs')}</h2>
    <div class="row">
      <div class="field"><label for="s-pin-admin">${t('Admin PIN (everything)')}</label><input id="s-pin-admin" value="${h(s.pins.admin)}" required></div>
      <div class="field"><label for="s-pin-office">${t('Office PIN (business, stock & khata)')}</label><input id="s-pin-office" value="${h(s.pins.office)}" required></div>
      <div class="field"><label for="s-pin-engineer">${t('Engineer PIN (calculator only)')}</label><input id="s-pin-engineer" value="${h(s.pins.engineer)}" required></div>
    </div>`}
    <button class="primary">${t('Save settings')}</button>
  </form>

  ${cloud ? `<div class="card">
    <h2>${t('My account & sync')}</h2>
    <p><b>${t('Logged in as:')}</b> <span dir="ltr">${h(me ? me.email : '')}</span></p>
    <p><b>${t('Online sync:')}</b> ${syncBadge()} ${lastSynced ? `<span class="muted">${t('Last synced at {time}', { time: lastSynced })}</span>` : ''}</p>
    <p class="note">${t('Your invoices, khata and stock are saved on this device and on the online server, so they show on your laptop and mobile. Without internet the app keeps working and sends the changes later.')}</p>
    <form class="row" onsubmit="changePassword(event)">
      <div><label for="cp-pass">${t('New password')}</label><input id="cp-pass" type="password" minlength="6" required autocomplete="new-password" dir="ltr"></div>
      <div style="flex:0 0 auto"><button class="primary">${t('Change password')}</button></div>
    </form>
  </div>` : ''}

  <div class="card">
    <h2>${t('Backup')}</h2>
    <p class="muted">${t('Everything you make is saved automatically on this device, even if you close the app. A backup file keeps it safe if the phone is lost or the browser data is cleared. The app reminds you every week.')}</p>
    <p><b>${t('Last backup:')}</b> ${s.lastBackup ? `${fdate(s.lastBackup)} (${t('{n} days ago', { n: daysSince(s.lastBackup) })})` : t('never')}</p>
    <p><b>${t('Storage used:')}</b> ${fmt(used / 1024, 0)} KB / 5,120 KB</p>
    <div class="meter"><div style="width:${pct}%" class="${pct > 80 ? 'bad' : ''}"></div></div>
    ${pct > 80 ? `<p class="error">${t('Storage is almost full. Remove the logo or make it smaller, and download a backup.')}</p>` : ''}
    <div class="actions" style="margin-top:12px">
      <button class="primary" onclick="exportData()">${t('Download backup')}</button>
      <label class="btn" style="margin:0;color:var(--text)">${t('Restore from backup')}<input type="file" accept="application/json,.json" style="display:none" onchange="importData(this)"></label>
      <button class="danger" onclick="resetData()">${t('Delete all data')}</button>
    </div>
  </div>`;
}

function readSettingsForm() {
  return {
    ...db.settings,
    company: $('#s-company').value.trim(), tagline: $('#s-tagline').value.trim(), phone: $('#s-phone').value.trim(),
    address: $('#s-address').value.trim(), email: $('#s-email').value.trim(), ntn: $('#s-ntn').value.trim(),
    logo: window._logoTmp || '', logoSize: clampLogo($('#s-logoSize').value), color: safeColor($('#s-color').value),
    showName: $('#s-showName').checked, showSign: $('#s-showSign').checked, showWords: $('#s-showWords').checked,
    docLang: $('#s-docLang').value === 'ur' ? 'ur' : 'en',
    currency: $('#s-currency').value.trim() || 'Rs', taxPct: num($('#s-tax').value),
    bank: $('#s-bank').value, terms: $('#s-terms').value, footer: $('#s-footer').value.trim(),
  };
}

function bindSettings() {
  const preview = () => {
    const s = readSettingsForm();
    const L = (x, vars) => tr(s.docLang, x, vars);
    $('#s-logoSize-val').textContent = s.logoSize;
    const box = $('#s-preview');
    box.style.setProperty('--doc', s.color);
    box.dir = s.docLang === 'ur' ? 'rtl' : 'ltr';
    box.lang = s.docLang;
    box.innerHTML = docHeader(s, L('Invoice'), 'INV-0001', today(), L)
      + `<table class="doc-table" style="margin-top:8px"><thead><tr><th>#</th><th>${L('Description')}</th><th class="num">${L('Amount')}</th></tr></thead>
         <tbody><tr><td>1</td><td>Sample item</td><td class="num">${h(s.currency)} 1,000</td></tr></tbody></table>`
      + (s.showWords ? `<div class="words"><b>${L('Amount in words:')}</b> <span dir="ltr">${h(amountWords(1000))}</span></div>` : '')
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
        const max = 500;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const png = c.toDataURL('image/png');
        const jpg = c.toDataURL('image/jpeg', 0.85);
        // Use the smaller file unless the image has transparency we would lose
        window._logoTmp = (/png|gif|webp|svg/i.test(file.type) || png.length <= jpg.length) && png.length < 400000 ? png : jpg;
        preview();
      };
      img.onerror = () => alert(t('Could not read this image. Please try a PNG or JPG.'));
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
  if (!cloud) s.pins = { admin: $('#s-pin-admin').value.trim(), office: $('#s-pin-office').value.trim(), engineer: $('#s-pin-engineer').value.trim() };
  const pinsChanged = JSON.stringify(s.pins) !== JSON.stringify(db.settings.pins);
  db.settings = s;
  log('Changed settings', pinsChanged ? 'PINs changed' : '');
  save(); render(); alert(t('Settings saved.'));
};
window.changePassword = async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('#cp-pass').value });
  if (error) { alert(authErr(error.message)); return; }
  log('Changed password', ''); save();
  alert(t('Password changed.'));
  render();
};
window.exportData = () => {
  db.settings.lastBackup = today();
  log('Downloaded backup', '');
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
      if (!d || !Array.isArray(d.docs) || !Array.isArray(d.parties)) throw new Error(t('Not a valid backup file'));
      if (!confirm(t(cloud ? 'Replace all current data with this backup? With online sync this changes the data on ALL devices.' : 'Replace all current data with this backup?'))) return;
      localStorage.setItem(KEY, JSON.stringify(d));
      db = load(); _alloc = null;
      log('Restored backup', file.name); save();
      render(); alert(t('Backup restored.'));
    } catch (e) { alert(t('Could not restore:') + ' ' + e.message); }
  };
  reader.readAsText(file);
};
window.resetData = () => {
  if (!confirm(t(cloud ? 'Delete ALL data? With online sync this deletes it on ALL devices. Download a backup first!' : 'Delete ALL data on this device? Download a backup first!'))) return;
  if (prompt(t('Type DELETE to confirm')) !== 'DELETE') return;
  db = structuredClone(DEFAULT_DB); db.settings.firstUse = today();
  log('Deleted all data', '');
  save(); render();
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

/* Offline support: when served from a website, cache the app so it opens without internet. */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

window.t = t;
window.addEventListener('hashchange', render);
render();
if (cloud) startCloud();
