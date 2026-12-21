/* ==========================================================================
   core.js — Firebase (SDK 10.7.1), DB Bridge (Undo/Redo), Auth, Navigasi,
             Tema, Store, Global 2-Step Confirm ("Sure?") & Helper
   ========================================================================== */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, getDoc, getDocs,
  query, where, orderBy, limit, writeBatch, deleteField,
  serverTimestamp, arrayUnion, arrayRemove, increment,
  addDoc as _addDoc,
  setDoc as _setDoc,
  updateDoc as _updateDoc,
  deleteDoc as _deleteDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

// Re-export alat bantu baca & query Firestore agar semua modul lewat 1 pintu
export {
  collection, doc, onSnapshot, getDoc, getDocs,
  query, where, orderBy, limit, writeBatch, deleteField,
  serverTimestamp, arrayUnion, arrayRemove, increment
};

const firebaseConfig = {
  apiKey: "AIzaSyBm2qs6uhhG7s3tfnUqrVDK2bXbXj7FeEY",
  authDomain: "tracksite-d1da4.firebaseapp.com",
  projectId: "tracksite-d1da4",
  storageBucket: "tracksite-d1da4.firebasestorage.app",
  messagingSenderId: "496127204075",
  appId: "1:496127204075:web:28023608df38f9bb843cae"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

/* ---------- Shared Data Store (0 query tambahan ke Firestore) ---------- */
const store = {
  finance: [],
  tasks: [],
  goals: [],
  runs: [],
  unipath: [],
  unipath_journal: [],
  unipath_notes: null
};
const storeListeners = new Set();

export function publishData(key, value) {
  store[key] = value;
  storeListeners.forEach(fn => {
    try { fn(key, store); } catch (err) { console.error(err); }
  });
}

export function getStore() { return store; }

export function subscribeStore(fn) {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

/* ---------- Helper bersama ---------- */
export const ICONS = {
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>',
  grid: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r=".6"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/>',
  compass: '<circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'
};

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export const pad = n => String(n).padStart(2, '0');
export const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
export const toDate = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
export const fmtDate = s => DATE_RE.test(s || '') ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const fmtDay = s => DATE_RE.test(s || '') ? toDate(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const daysFrom = s => Math.round((toDate(s) - toDate(todayStr())) / 864e5);

const IDR = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const money = n => IDR.format(n || 0);
export const km = n => String(+Number(n || 0).toFixed(2));
export const clock = sec => {
  sec = Math.round(sec || 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
};
export const parseClock = v => {
  v = String(v || '').trim().replace(',', '.');
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Math.round(parseFloat(v) * 60);
  const m = v.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (!m) return NaN;
  return m[3] === undefined ? (+m[1]) * 60 + (+m[2]) : (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
};

export const dn = x => (x && x.done ? 1 : 0);
export const sortByDate = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0);
export const goalSort = (a, b) => dn(a) - dn(b) || (a.ts || 0) - (b.ts || 0);

export function fill(select, items) {
  select.innerHTML = items.map(i => Array.isArray(i)
    ? '<option value="' + esc(i[0]) + '">' + esc(i[1]) + '</option>'
    : '<option value="' + esc(i) + '">' + esc(i) + '</option>').join('');
}

export function bindForm(selector, handler) {
  const form = $(selector);
  form.addEventListener('submit', e => { e.preventDefault(); handler(); });
  form.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('input:not([type="radio"])')) { e.preventDefault(); handler(); }
  });
  $('[data-submit]', form).addEventListener('click', handler);
}

/* ---------- Helper URL Aman ---------- */
// Hanya http: / https:. Mengembalikan '' untuk protokol berbahaya/invalid (javascript:, data:, dll.).
export function safeUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  try {
    const parsed = new URL(text);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? text : '';
  } catch (err) {
    return '';
  }
}

/* ---------- Toast Bawaan (#toast) ---------- */
let toastTimer;

export function toast(message, kind) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = 'toast show' + (kind === 'error' ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

/* ---------- DB Bridge & Real-Time Undo/Redo Engine (0 Reload) ---------- */
const MAX_HISTORY = 20;
const GROUP_WINDOW_MS = 300;
let undoStack = [];
let redoStack = [];
let activeGroup = null;
let groupTimer = null;
let isReplaying = false;

// Menutup grup perubahan ke undo stack — selalu senyap (tanpa toast).
function flushGroup() {
  clearTimeout(groupTimer);
  groupTimer = null;
  if (!activeGroup || !activeGroup.length) return;
  undoStack.push(activeGroup);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
  activeGroup = null;
}

function recordOp(op) {
  if (isReplaying) return;
  if (!activeGroup) activeGroup = [];
  activeGroup.push(op);
  clearTimeout(groupTimer);
  groupTimer = setTimeout(flushGroup, GROUP_WINDOW_MS);
}

export function clearHistory() {
  clearTimeout(groupTimer);
  groupTimer = null;
  activeGroup = null;
  undoStack = [];
  redoStack = [];
}

// Antrean tulis ringan: operasi paralel (mis. Promise.all) dijalankan berurutan agar snapshot
// before/after di Undo Stack tidak saling menyalip.
let writeQueue = Promise.resolve();
function enqueueWrite(task) {
  const run = writeQueue.then(task);
  writeQueue = run.catch(() => {});
  return run;
}

// Bila snapshot gagal dibaca (offline/error), operasi tetap ditulis tetapi TIDAK dicatat ke Undo Stack.
async function readSnapshot(docRef) {
  try { return await getDoc(docRef); } catch (err) { return null; }
}

function historyEntry(docRef, beforeSnap, afterSnap) {
  return {
    ref: docRef,
    beforeExists: beforeSnap ? beforeSnap.exists() : false,
    beforeData: beforeSnap && beforeSnap.exists() ? beforeSnap.data() : null,
    afterExists: afterSnap.exists(),
    afterData: afterSnap.exists() ? afterSnap.data() : null
  };
}

async function writeWithHistory(docRef, write) {
  if (isReplaying) return write();
  const beforeSnap = await readSnapshot(docRef);
  const result = await write();
  if (beforeSnap) {
    const afterSnap = await readSnapshot(docRef);
    if (afterSnap) recordOp(historyEntry(docRef, beforeSnap, afterSnap));
  }
  return result;
}

export function addDoc(colRef, data) {
  return enqueueWrite(async () => {
    const docRef = await _addDoc(colRef, data);
    if (!isReplaying) {
      const afterSnap = await readSnapshot(docRef);
      if (afterSnap) recordOp(historyEntry(docRef, null, afterSnap));
    }
    return docRef;
  });
}

// options (mis. { merge: true }) selalu diteruskan ke _setDoc
export function setDoc(docRef, data, options) {
  return enqueueWrite(() => writeWithHistory(docRef, () =>
    options !== undefined ? _setDoc(docRef, data, options) : _setDoc(docRef, data)));
}

export function updateDoc(docRef, ...args) {
  return enqueueWrite(() => writeWithHistory(docRef, () => _updateDoc(docRef, ...args)));
}

export function deleteDoc(docRef) {
  return enqueueWrite(async () => {
    if (isReplaying) return _deleteDoc(docRef);
    const beforeSnap = await readSnapshot(docRef);
    const result = await _deleteDoc(docRef);
    if (beforeSnap && beforeSnap.exists()) {
      recordOp({ ref: docRef, beforeExists: true, beforeData: beforeSnap.data(), afterExists: false, afterData: null });
    }
    return result;
  });
}

export async function undoAction() {
  if (isReplaying) return;
  flushGroup();
  if (!undoStack.length) {
    toast('Tidak ada langkah untuk di-undo');
    return;
  }
  const group = undoStack.pop();
  isReplaying = true;
  try {
    for (let i = group.length - 1; i >= 0; i--) {
      const op = group[i];
      if (op.beforeExists) await _setDoc(op.ref, op.beforeData);
      else await _deleteDoc(op.ref);
    }
    redoStack.push(group);
    toast('Undo berhasil');
  } catch (err) {
    undoStack.push(group);
    console.error('Undo error:', err);
    toast('Gagal membatalkan langkah', 'error');
  } finally {
    isReplaying = false;
  }
}

export async function redoAction() {
  if (isReplaying) return;
  flushGroup();
  if (!redoStack.length) {
    toast('Tidak ada langkah untuk di-redo');
    return;
  }
  const group = redoStack.pop();
  isReplaying = true;
  try {
    for (let i = 0; i < group.length; i++) {
      const op = group[i];
      if (op.afterExists) await _setDoc(op.ref, op.afterData);
      else await _deleteDoc(op.ref);
    }
    undoStack.push(group);
    toast('Redo berhasil');
  } catch (err) {
    redoStack.push(group);
    console.error('Redo error:', err);
    toast('Gagal mengulang langkah', 'error');
  } finally {
    isReplaying = false;
  }
}

/* ---------- Tema (Light / Dark Mode) ---------- */
const THEME_KEY = 'tracksite.theme';

export function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0F172A' : '#2F6FB5');
  const btn = $('#btn-theme');
  if (btn) {
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.title = dark ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode';
    const ico = btn.querySelector('.ico');
    if (ico) ico.innerHTML = icon(dark ? 'sun' : 'moon');
  }
  try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch (e) {}
}

export function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  toast(next === 'dark' ? 'Dark Mode aktif' : 'Light Mode aktif');
}

/* ---------- Navigasi tab ---------- */
const TABS = ['home', 'finance', 'tasks', 'goals', 'runs', 'unipath'];
const TAB_TITLES = { home: 'Home', finance: 'Finance', tasks: 'Task', goals: 'Goal', runs: 'Daily Run', unipath: 'UniPath' };
let currentTab = 'home';

export function setTab(tab) {
  if (!TABS.includes(tab)) tab = 'home';
  currentTab = tab;
  $$('.module').forEach(m => { m.hidden = m.id !== 'tab-' + tab; });
  $('.app').classList.toggle('is-home', tab === 'home');
  const brand = $('.brand');
  brand.classList.toggle('active', tab === 'home');
  if (tab === 'home') brand.setAttribute('aria-current', 'page'); else brand.removeAttribute('aria-current');
  $$('.nav button').forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.title = TAB_TITLES[tab] + ' | TrackSite';
}

/* ---------- Login Vault & Logout ---------- */
const EYE_OPEN = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path>';
const EYE_CLOSED = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"></path>';

function togglePassword() {
  const passInput = $('#ts-pass'), eyeIcon = $('#eye-icon');
  const reveal = passInput.type === 'password';
  passInput.type = reveal ? 'text' : 'password';
  eyeIcon.innerHTML = reveal ? EYE_CLOSED : EYE_OPEN;
}

let isLoggingIn = false;

async function prosesLoginMaster() {
  const email = $('#ts-email').value.trim();
  const pass = $('#ts-pass').value;
  const btn = $('#btn-ts-login');
  const errEl = $('#ts-login-error');

  if (!email || !pass) {
    errEl.innerText = "Harap isi Email dan Kata Sandi terlebih dahulu!";
    errEl.style.display = 'block';
    return;
  }

  if (isLoggingIn) return;
  isLoggingIn = true;
  btn.disabled = true;
  errEl.style.display = 'none';
  btn.innerText = "Memverifikasi Otoritas...";
  btn.style.background = "#0369a1";

  try {
    await signInWithEmailAndPassword(auth, email, pass);
    btn.innerText = "Akses Diberikan!";
    btn.style.background = "#0f9d58";
  } catch (error) {
    errEl.style.display = 'block';
    errEl.innerText = "Gagal (" + error.code + "): Periksa kembali email/sandi atau pengaturan Auth Firebase.";
    btn.innerText = "Otorisasi Akses";
    btn.style.background = "#0284c7";
    console.error("Detail Error Login:", error);
  } finally {
    isLoggingIn = false;
    btn.disabled = false;
  }
}

// Logout bersih: setelah signOut sukses, reload agar listener onSnapshot, store, dan data pribadi di DOM benar-benar hilang.
// (reload sengaja TIDAK ditaruh di onAuthStateChanged agar tidak terjadi reload loop saat belum login)
export async function logoutMaster() {
  try {
    clearHistory();
    await signOut(auth);
  } catch (err) {
    console.error(err);
    toast('Gagal keluar dari sesi', 'error');
    return;
  }
  location.reload();
}

export function initCoreAuth(onLogin) {
  $$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  $('#storage-note').textContent = 'Synced securely to Cloud.';

  let savedTheme = 'light';
  try { savedTheme = localStorage.getItem(THEME_KEY) || 'light'; } catch (e) {}
  applyTheme(savedTheme);

  const themeBtn = $('#btn-theme');
  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

  const logoutBtn = $('#btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', logoutMaster);

  $$('[data-tab]').forEach(el => el.addEventListener('click', () => {
    setTab(el.dataset.tab);
    window.scrollTo({ top: 0 });
  }));
  setTab(currentTab);

  $('#btn-ts-login').addEventListener('click', prosesLoginMaster);
  $('#ts-pass').addEventListener('keydown', e => { if (e.key === 'Enter') prosesLoginMaster(); });
  $('#eye-icon').closest('button').addEventListener('click', togglePassword);

  let listenersStarted = false;
  onAuthStateChanged(auth, user => {
    if (user) {
      $('#login-overlay').style.display = 'none';
      if (!listenersStarted) { listenersStarted = true; onLogin(); }
    } else {
      clearHistory();
      $('#login-overlay').style.display = 'flex';
    }
  });
}

/* ---------- Global 2-Step Confirm ("Sure?") & Keyboard Ctrl+Z / Ctrl+Y ---------- */
(() => {
  let armedBtn = null;
  let armTimer = null;

  const disarm = () => {
    if (!armedBtn) return;
    clearTimeout(armTimer);
    // Tombol bisa sudah terlepas dari DOM bila daftar di-render ulang oleh onSnapshot saat timer berjalan
    if (armedBtn.isConnected) {
      if (armedBtn.dataset.origHtml !== undefined) armedBtn.innerHTML = armedBtn.dataset.origHtml;
      armedBtn.classList.remove('is-armed');
      delete armedBtn.dataset.armed;
      delete armedBtn.dataset.origHtml;
    }
    armedBtn = null;
  };

  const isConfirmTrigger = (btn) => {
    if (!btn || btn.id === 'btn-logout' || btn.matches('[data-no-confirm]')) return false;
    if (btn.closest('#login-overlay, #app-sidebar, #cmd-modal, #toast, .modal-head, .modal-header')) return false;
    if (btn.matches('[data-close], .close, .modal-close, [aria-pressed], [data-tab], [data-pane], [data-ftab], .side-tool')) return false;
    if (btn.matches('[data-del], [data-delete], [data-remove], [data-reset], [data-clear], [data-action="delete"], [data-action="del"], [data-action="remove"], [data-action="reset"], [data-action="clear"], [aria-label="Hapus"], .del, .delete, .btn-del, .btn-delete, .remove, .danger, .btn-danger')) return true;
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''} ${btn.textContent || ''}`.trim();
    // Label aman ("Reset Filter", "Reset Baseline", "Clear Search") tidak ikut terkunci.
    return /^(hapus|delete|remove|reset|clear|kosongkan|×|✕)$/i.test(label)
      || /\b(hapus|delete|remove|kosongkan|reset\s+(pekan|default|semua|data)|balencing|timpa\s+saldo)\b/i.test(label);
  };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button, [role="button"]');
    if (!btn || !isConfirmTrigger(btn)) {
      if (armedBtn && btn !== armedBtn) disarm();
      return;
    }
    if (btn.dataset.armed === '1') {
      disarm();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    disarm();
    armedBtn = btn;
    btn.dataset.armed = '1';
    btn.dataset.origHtml = btn.innerHTML;
    btn.textContent = 'Sure?';
    btn.classList.add('is-armed');
    armTimer = setTimeout(disarm, 3000);
  }, true);

  document.addEventListener('keydown', (e) => {
    const overlay = $('#login-overlay');
    if (overlay && overlay.style.display !== 'none') return;
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoAction(); else undoAction();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redoAction();
    }
  });
})();

/* ---------- Mobile Home Dock Pop-Up Trigger ---------- */
(() => {
  const initMobileHomeDock = () => {
    const sidebar = document.querySelector('#app-sidebar');
    const homeDock = document.querySelector('.f-home-dock');
    const mainEl = document.querySelector('#app-main');
    if (!sidebar || !homeDock) return;

    const isMobile = () => window.innerWidth <= 900;

    const checkScrollBottom = () => {
      if (!isMobile()) return;
      const winBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;
      const mainBottom = mainEl && mainEl.scrollHeight > mainEl.clientHeight
        ? mainEl.scrollTop + mainEl.clientHeight >= mainEl.scrollHeight - 24
        : false;

      if (winBottom || mainBottom) sidebar.classList.add('logo-popped');
      else sidebar.classList.remove('logo-popped');
    };

    window.addEventListener('scroll', checkScrollBottom, { passive: true });
    if (mainEl) mainEl.addEventListener('scroll', checkScrollBottom, { passive: true });

    homeDock.addEventListener('click', (e) => {
      if (!isMobile()) return;
      if (!sidebar.classList.contains('logo-popped')) {
        e.preventDefault();
        e.stopPropagation();
        sidebar.classList.add('logo-popped');
      }
    }, true);

    document.addEventListener('click', (e) => {
      if (!isMobile()) return;
      if (!homeDock.contains(e.target)) sidebar.classList.remove('logo-popped');
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileHomeDock);
  } else {
    initMobileHomeDock();
  }
})();

/* ---------- Hide Mobile Splash Loader ---------- */
(() => {
  const loader = document.querySelector('#app-loader');
  if (!loader) return;

  const hideLoader = () => {
    setTimeout(() => {
      loader.classList.add('is-done');
      setTimeout(() => loader.remove(), 400);
    }, 750);
  };

  if (document.readyState === 'complete') {
    hideLoader();
  } else {
    window.addEventListener('load', hideLoader, { once: true });
    setTimeout(hideLoader, 2500);
  }
})();