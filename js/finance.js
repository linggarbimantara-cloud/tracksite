/* ==========================================================================
   finance.js — TrackSite Finance 2.0 (Tahap 1: Core Cash Flow & Sub-Tabs)
   Koleksi: "finance" | Pengaturan: "settings/finance"
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, setDoc, updateDoc } from "./core.js";
import { db, $, $$, esc, icon, todayStr, fmtDate, money, sortByDate, fill, bindForm, toast, publishData, getStore, subscribeStore } from './core.js';
import { exportFinanceCsv } from './power.js';

const DEFAULT_ACCOUNTS = ['Cash', 'Bank BRI', 'Bank Jatim', 'SeaBank', 'GoPay'];
const DEFAULT_CATEGORIES = {
  income: ['Allowance', 'Salary', 'Freelance', 'Gift', 'Refund', 'Opening balance', 'Balance Adjustment', 'Other'],
  expense: ['Food & drink', 'Transport', 'Education', 'Bills & data', 'Entertainment', 'Health & sport', 'Shopping', 'Admin Fee', 'Balance Adjustment', 'Other'],
  transfer: ['Top-up', 'Withdrawal', 'Savings', 'Other']
};
const EXCLUDED_FLOW_CATS = ['Opening balance', 'Balance Adjustment'];
const LAST_KEY = 'tracksite.finLast';
const getLastFin = () => {
  try { return JSON.parse(localStorage.getItem(LAST_KEY) || '{}'); }
  catch { return {}; }
};
const saveLastFin = (account, category) => {
  try { localStorage.setItem(LAST_KEY, JSON.stringify({ account, category })); }
  catch {}
};
const FIN_PANES = ['flow', 'cal', 'ana', 'extra'];

const EDIT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const SCALE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M5 7h14M6 7l-3 7h6l-3-7Zm12 0-3 7h6l-3-7Z"/></svg>';
function accountLogoHtml(name) {
  const custom = settings.accountLogos && settings.accountLogos[name];
  if (custom) {
    return '<span class="f-acct-logo has-img" aria-hidden="true"><img src="' + esc(custom) + '" alt=""></span>';
  }
  const n = String(name || '').toLowerCase();
  if (n.includes('cash') || n.includes('tunai') || n.includes('dompet')) {
    return '<span class="f-acct-logo logo-cash" aria-hidden="true">' + icon('cash') + '</span>';
  }
  if (n.includes('bri')) {
    return '<span class="f-acct-logo logo-bri" aria-hidden="true">BRI</span>';
  }
  if (n.includes('jatim')) {
    return '<span class="f-acct-logo logo-jatim" aria-hidden="true">BJ</span>';
  }
  if (n.includes('sea')) {
    return '<span class="f-acct-logo logo-sea" aria-hidden="true">S</span>';
  }
  if (n.includes('gopay')) {
    return '<span class="f-acct-logo logo-gopay" aria-hidden="true">GP</span>';
  }
  const init = String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return '<span class="f-acct-logo logo-custom" aria-hidden="true">' + esc(init) + '</span>';
}

function compressLogoFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const size = 96;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const scale = Math.min(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      resolve(canvas.toDataURL('image/webp', 0.88));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca gambar'));
    };
    img.src = url;
  });
}

let financeItems = [];
let settings = {
  budgets: {},
  accounts: DEFAULT_ACCOUNTS.slice(),
  categories: cloneDefaultCats(),
  templates: [],
  accountLogos: {}
};

let selectedMonth = todayStr().slice(0, 7);
let typeFilter = 'ALL';
let accountFilter = 'ALL';
let tagFilter = 'ALL';
let searchQuery = '';
let editingId = null;
let reconcilingAccount = null;
let appliedLastFin = false;
let confirmDeleteKey = null;
let confirmDeleteTimer = null;

function requestConfirm(key, onConfirmed) {
  if (confirmDeleteKey === key) {
    clearTimeout(confirmDeleteTimer);
    confirmDeleteKey = null;
    return onConfirmed();
  }
  confirmDeleteKey = key;
  renderAccountManager();
  renderCategoryManager();
  clearTimeout(confirmDeleteTimer);
  confirmDeleteTimer = setTimeout(() => {
    confirmDeleteKey = null;
    renderAccountManager();
    renderCategoryManager();
  }, 3200);
}

function cloneDefaultCats() {
  return {
    income: DEFAULT_CATEGORIES.income.slice(),
    expense: DEFAULT_CATEGORIES.expense.slice(),
    transfer: DEFAULT_CATEGORIES.transfer.slice()
  };
}

/* ---------- Helper Format, Tags & Sub-Tab ---------- */
function formatMonthLabel(ym) {
  if (ym === 'ALL') return 'Semua Bulan';
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
}

function parseTags(raw) {
  const parts = String(raw || '').split(/[\s,]+/).map(s => s.replace(/^#+/, '').trim().toLowerCase()).filter(Boolean);
  return Array.from(new Set(parts)).slice(0, 6);
}

export function setFinancePane(pane) {
  if (!FIN_PANES.includes(pane)) pane = 'flow';
  FIN_PANES.forEach(p => {
    const panel = $('#f-p-' + p);
    const btn = $('[data-ftab="' + p + '"]');
    if (panel) panel.hidden = p !== pane;
    if (btn) btn.setAttribute('aria-selected', p === pane ? 'true' : 'false');
  });
  try { localStorage.setItem('tracksite.finTab', pane); } catch (e) {}
}

function syncMonthOptions() {
  const sel = $('#f-month');
  if (!sel) return;
  const curMonth = todayStr().slice(0, 7);
  const set = new Set([curMonth]);
  financeItems.forEach(t => {
    if (t.date && /^\d{4}-\d{2}/.test(t.date)) set.add(t.date.slice(0, 7));
  });
  const months = Array.from(set).sort().reverse();
  fill(sel, months.map(m => [m, formatMonthLabel(m)]).concat([['ALL', 'Semua Bulan']]));
  if (!months.includes(selectedMonth) && selectedMonth !== 'ALL') selectedMonth = curMonth;
  sel.value = selectedMonth;
}

function syncDropdowns() {
  const accts = settings.accounts.length ? settings.accounts : DEFAULT_ACCOUNTS;
  const fAcc = $('#f-account'), fTo = $('#f-to'), tplAcc = $('#f-tpl-acct');
  const prevAcc = fAcc.value, prevTo = fTo.value, prevTplAcc = tplAcc.value;
  fill(fAcc, accts);
  fill(fTo, accts);
  fill(tplAcc, accts);
  if (accts.includes(prevAcc)) fAcc.value = prevAcc;
  if (accts.includes(prevTo)) fTo.value = prevTo;
  else if (accts[1]) fTo.value = accts[1];
  if (accts.includes(prevTplAcc)) tplAcc.value = prevTplAcc;

  if (!appliedLastFin && !editingId) {
    const last = getLastFin();
    if (last.account && accts.includes(last.account)) {
      fAcc.value = last.account;
      appliedLastFin = true;
    }
  }

  const expCats = settings.categories.expense.filter(c => !EXCLUDED_FLOW_CATS.includes(c));
  const bCat = $('#f-b-cat');
  const prevBCat = bCat.value;
  fill(bCat, expCats);
  if (expCats.includes(prevBCat)) bCat.value = prevBCat;

  syncFinanceForm();
  if (!editingId) {
    const last = getLastFin();
    const fCat = $('#f-category');
    if (last.category && Array.from(fCat.options).some(o => o.value === last.category)) {
      fCat.value = last.category;
    }
  }
  syncTemplateCats();
}

function syncTemplateCats() {
  const type = $('#f-tpl-type').value === 'income' ? 'income' : 'expense';
  const cats = (settings.categories[type] || DEFAULT_CATEGORIES[type]).filter(c => !EXCLUDED_FLOW_CATS.includes(c));
  fill($('#f-tpl-cat'), cats);
}

/* ---------- Kalkulasi Saldo & Safe-to-Spend ---------- */
function balances() {
  const b = {};
  settings.accounts.forEach(a => { b[a] = 0; });
  financeItems.forEach(t => {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') b[t.account] = (b[t.account] || 0) + amt;
    else if (t.type === 'expense') b[t.account] = (b[t.account] || 0) - amt;
    else if (t.type === 'transfer') {
      b[t.account] = (b[t.account] || 0) - amt;
      if (t.to) b[t.to] = (b[t.to] || 0) + amt;
    }
  });
  return b;
}

function calcSafeToSpend(totalBalance) {
  const s = getStore();
  // Akan terisi otomatis saat Tahap 4 (Subs & Wishlist) terpasang
  const subs = Array.isArray(s.finance_subs) ? s.finance_subs : [];
  const wish = Array.isArray(s.finance_wishlist) ? s.finance_wishlist : [];
  const curMonth = todayStr().slice(0, 7);

  const dueSubs = subs.reduce((sum, sub) => {
    if (sub.active === false) return sum;
    if (sub.renewalDate && sub.renewalDate.slice(0, 7) === curMonth) return sum + (Number(sub.amount) || 0);
    return sum;
  }, 0);
  const lockedWish = wish.reduce((sum, w) => w.bought ? sum : sum + (Number(w.saved) || 0), 0);

  return { safe: totalBalance - dueSubs - lockedWish, dueSubs, lockedWish };
}

/* ---------- Render Quick Templates, Accounts & Manager ---------- */
function renderTemplates() {
  const list = settings.templates || [];
  const el = $('#f-tpl-list');
  if (!list.length) {
    el.innerHTML = '<p class="muted" style="padding:4px 0">Belum ada template. Buat preset seperti "Sarapan Rp10.000" agar 1-klik langsung tercatat.</p>';
    return;
  }
  el.innerHTML = list.map(tpl =>
    '<div class="f-tpl-chip ' + esc(tpl.type) + '">' +
      '<button type="button" class="f-tpl-run" data-action="run-tpl" data-id="' + esc(tpl.id) + '" title="Klik untuk langsung mencatat hari ini">' +
        '<strong>' + esc(tpl.name) + '</strong>' +
        '<span class="num">' + (tpl.type === 'income' ? '+' : '−') + money(tpl.amount) + ' · ' + esc(tpl.account) + '</span>' +
      '</button>' +
      '<button type="button" class="f-tpl-del" data-action="del-tpl" data-id="' + esc(tpl.id) + '" aria-label="Hapus template">✕</button>' +
    '</div>'
  ).join('');
}

function renderAccountManager() {
  const listEl = $('#f-mgr-accts');
  if (!listEl) return;
  const accts = settings.accounts;
  listEl.innerHTML = accts.map((a, idx) => {
    const key = 'acct:' + a;
    const isConfirm = confirmDeleteKey === key;
    const hasLogo = !!(settings.accountLogos && settings.accountLogos[a]);
    return '<li class="f-mgr-row">' +
      '<div class="f-mgr-info">' +
        accountLogoHtml(a) +
        '<span class="f-mgr-name">' + esc(a) + '</span>' +
      '</div>' +
      '<div class="f-mgr-acts">' +
        '<button type="button" class="f-mgr-btn" data-action="edit-logo" data-acct="' + esc(a) + '" title="' + (hasLogo ? 'Ganti logo' : 'Upload logo') + '">Logo</button>' +
        (hasLogo ? '<button type="button" class="f-mgr-btn" data-action="reset-logo" data-acct="' + esc(a) + '" title="Kembalikan ke logo bawaan">↺</button>' : '') +
        '<button type="button" class="f-mgr-btn" data-action="move-acct" data-acct="' + esc(a) + '" data-dir="-1" title="Geser naik"' + (idx === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" class="f-mgr-btn" data-action="move-acct" data-acct="' + esc(a) + '" data-dir="1" title="Geser turun"' + (idx === accts.length - 1 ? ' disabled' : '') + '>↓</button>' +
        (accts.length > 1
          ? '<button type="button" class="f-mgr-btn danger' + (isConfirm ? ' is-confirm' : '') + '" data-action="del-acct" data-acct="' + esc(a) + '" title="' + (isConfirm ? 'Klik lagi untuk menghapus' : 'Hapus rekening') + '">' + (isConfirm ? 'Yakin?' : '✕') + '</button>'
          : '') +
      '</div>' +
    '</li>';
  }).join('');
}

function renderCategoryManager() {
  const box = $('#f-mgr-cats');
  const sel = $('#f-new-cat-type');
  if (!box || !sel) return;
  const type = sel.value || 'expense';
  const cats = settings.categories[type] || [];
  const protectedCats = EXCLUDED_FLOW_CATS.concat(['Other']);
  box.innerHTML = cats.map(c => {
    const canDel = cats.length > 1 && !protectedCats.includes(c);
    const key = 'cat:' + type + ':' + c;
    const isConfirm = confirmDeleteKey === key;
    return '<span class="f-cat-chip' + (isConfirm ? ' is-confirm' : '') + '">' +
      '<span>' + esc(c) + '</span>' +
      (canDel
        ? '<button type="button" data-action="del-cat" data-type="' + esc(type) + '" data-cat="' + esc(c) + '" title="' + (isConfirm ? 'Klik lagi untuk menghapus' : 'Hapus kategori') + '">' + (isConfirm ? 'Yakin?' : '✕') + '</button>'
        : '') +
    '</span>';
  }).join('');
}

/* ---------- Grafik Kategori & Budget (Sub-Tab 3) ---------- */
function renderCategoryChart(expByCat, totalExp) {
  const wrap = $('#f-chart');
  const totalEl = $('#f-chart-total');
  const entries = Object.entries(expByCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  totalEl.textContent = totalExp > 0 ? 'Total: ' + money(totalExp) : '';

  if (!entries.length) {
    wrap.innerHTML = '<p class="empty">Belum ada pengeluaran pada periode ini.</p>';
    return;
  }

  const maxVal = entries[0][1];
  const rowH = 34, padY = 6, labelW = 118, valW = 128, W = 540;
  const barMaxW = W - labelW - valW - 16;
  const H = entries.length * rowH + padY * 2;

  const rowsSvg = entries.map(([cat, val], i) => {
    const y = padY + i * rowH;
    const bw = Math.max(6, Math.round((val / maxVal) * barMaxW));
    const pct = Math.round((val / totalExp) * 100);
    return '<g>' +
      '<text class="fc-lbl" x="0" y="' + (y + 18) + '">' + esc(cat) + '</text>' +
      '<rect class="fc-bg" x="' + labelW + '" y="' + (y + 6) + '" width="' + barMaxW + '" height="16" rx="8"/>' +
      '<rect class="fc-bar" x="' + labelW + '" y="' + (y + 6) + '" width="' + bw + '" height="16" rx="8">' +
        '<title>' + esc(cat) + ': ' + money(val) + ' (' + pct + '%)</title></rect>' +
      '<text class="fc-val" x="' + W + '" y="' + (y + 18) + '" text-anchor="end">' + esc(money(val)) + ' (' + pct + '%)</text>' +
    '</g>';
  }).join('');

  wrap.innerHTML = '<svg class="fc-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafik pengeluaran per kategori">' + rowsSvg + '</svg>';
}

function renderBudgets() {
  const budgetMonth = selectedMonth === 'ALL' ? todayStr().slice(0, 7) : selectedMonth;
  $('#f-budget-month').textContent = formatMonthLabel(budgetMonth);

  const spent = {};
  financeItems.forEach(t => {
    if (t.type !== 'expense' || !t.date || t.date.slice(0, 7) !== budgetMonth || EXCLUDED_FLOW_CATS.includes(t.category)) return;
    spent[t.category] = (spent[t.category] || 0) + (Number(t.amount) || 0);
  });

  const activeBudgets = Object.entries(settings.budgets || {})
    .filter(([, limit]) => Number(limit) > 0)
    .sort((a, b) => ((spent[b[0]] || 0) / b[1]) - ((spent[a[0]] || 0) / a[1]));

  const listEl = $('#f-budget-list');
  if (!activeBudgets.length) {
    listEl.innerHTML = '<p class="empty">Belum ada limit budget. Klik "+ Atur / ubah limit budget" di bawah.</p>';
    return;
  }

  listEl.innerHTML = '<ul class="fb-list">' + activeBudgets.map(([cat, limit]) => {
    const used = spent[cat] || 0;
    const rawPct = Math.round((used / limit) * 100);
    const barPct = Math.min(100, rawPct);
    const stateCls = rawPct >= 100 ? 'over' : rawPct >= 75 ? 'warn' : 'ok';
    return '<li class="fb-item">' +
      '<div class="fb-top">' +
        '<strong>' + esc(cat) + '</strong>' +
        '<div class="fb-right">' +
          '<span class="num ' + (stateCls === 'over' ? 'neg' : stateCls === 'warn' ? 'fb-warn-txt' : 'muted') + '">' +
            money(used) + ' / ' + money(limit) + ' (' + rawPct + '%)' +
          '</span>' +
          '<button type="button" class="icon-btn danger" data-action="del-budget" data-cat="' + esc(cat) + '" aria-label="Hapus limit ' + esc(cat) + '">' + icon('x') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="fb-track"><div class="fb-fill ' + stateCls + '" style="width:' + barPct + '%"></div></div>' +
    '</li>';
  }).join('') + '</ul>';
}

/* ---------- Render Baris Transaksi & Filter Aktif ---------- */
function txRow(t) {
  const amt = Number(t.amount) || 0;
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '\u2212' : '';
  const cls = t.type === 'income' ? 'pos' : t.type === 'expense' ? 'neg' : '';
  const kind = ['income', 'expense', 'transfer'].includes(t.type) ? t.type : 'transfer';
  const where = kind === 'transfer' ? esc(t.account) + ' → ' + esc(t.to) : esc(t.account);
  const glyph = { income: 'down', expense: 'up', transfer: 'swap' }[kind];
  const tagsHtml = Array.isArray(t.tags) && t.tags.length
    ? '<span class="f-tags-inline">' + t.tags.map(tag =>
        '<button type="button" class="f-tag" data-action="filter-tag" data-tag="' + esc(tag) + '">#' + esc(tag) + '</button>'
      ).join('') + '</span>'
    : '';

  return '<li class="tx' + (editingId === t.id ? ' is-editing' : '') + '">' +
    '<span class="tx-ico ' + kind + '">' + icon(glyph) + '</span>' +
    '<div class="tx-main">' +
      '<div class="tx-title">' + esc(t.category) + (t.note ? ' <span class="tx-note">' + esc(t.note) + '</span>' : '') + '</div>' +
      '<div class="tx-meta"><span>' + where + '</span><span>' + fmtDate(t.date) + '</span>' + tagsHtml + '</div>' +
    '</div>' +
    '<div class="tx-amt num ' + cls + '">' + sign + money(amt) + '</div>' +
    '<div class="tx-acts">' +
      '<button type="button" class="icon-btn" data-action="edit-tx" data-id="' + esc(t.id) + '" title="Edit transaksi" aria-label="Edit transaksi">' + EDIT_SVG + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="del-tx" data-id="' + esc(t.id) + '" title="Hapus transaksi" aria-label="Delete transaction">' + icon('x') + '</button>' +
    '</div>' +
  '</li>';
}

function renderActiveFilters() {
  const box = $('#f-active-filters');
  const chips = [];
  if (accountFilter !== 'ALL') chips.push('<button type="button" class="f-filter-chip" data-action="clear-acct">Rekening: <b>' + esc(accountFilter) + '</b> ✕</button>');
  if (tagFilter !== 'ALL') chips.push('<button type="button" class="f-filter-chip" data-action="clear-tag">Tag: <b>#' + esc(tagFilter) + '</b> ✕</button>');
  box.hidden = !chips.length;
  box.innerHTML = chips.join('');
}

/* ---------- Render Utama Finance ---------- */
function renderFinance() {
  syncMonthOptions();
  const b = balances();
  const total = Object.keys(b).reduce((s, k) => s + b[k], 0);
  const safeInfo = calcSafeToSpend(total);

  const periodItems = selectedMonth === 'ALL'
    ? financeItems
    : financeItems.filter(t => t.date && t.date.slice(0, 7) === selectedMonth);

  let inc = 0, exp = 0;
  const expByCat = {};
  periodItems.forEach(t => {
    if (EXCLUDED_FLOW_CATS.includes(t.category)) return;
    const a = Number(t.amount) || 0;
    if (t.type === 'income') inc += a;
    else if (t.type === 'expense') {
      exp += a;
      expByCat[t.category] = (expByCat[t.category] || 0) + a;
    }
  });

  const periodLbl = formatMonthLabel(selectedMonth);
  $('#f-income-label').textContent = 'Income (' + periodLbl + ')';
  $('#f-expense-label').textContent = 'Expenses (' + periodLbl + ')';
  $('#f-total').textContent = money(total);
  $('#f-total').classList.toggle('neg', total < 0);
  $('#f-safe').textContent = money(safeInfo.safe);
  $('#f-safe').classList.toggle('neg', safeInfo.safe < 0);
  $('#f-safe-note').textContent = (safeInfo.dueSubs || safeInfo.lockedWish)
    ? 'Dikurangi langganan & tabungan wishlist'
    : 'Total saldo siap pakai';
  $('#f-income').textContent = money(inc);
  $('#f-expense').textContent = money(exp);

  // Grid rekening dinamis: <=5 sejajar 1 row, >5 otomatis 4 kolom per row
  const acctNames = Array.from(new Set(settings.accounts.concat(Object.keys(b))));
  const colCount = acctNames.length <= 5 ? Math.max(1, acctNames.length) : 4;
  const acctBox = $('#f-accounts');
  acctBox.style.setProperty('--acct-cols', String(colCount));
  acctBox.innerHTML = acctNames.map(a =>
    '<div class="panel f-acct-card' + (accountFilter === a ? ' is-selected' : '') + '" data-action="filter-acct" data-acct="' + esc(a) + '" title="Klik kartu untuk filter transaksi ' + esc(a) + '">' +
      accountLogoHtml(a) +
      '<span class="f-acct-name">' + esc(a) + '</span>' +
      '<strong class="f-acct-bal num' + ((b[a] || 0) < 0 ? ' neg' : '') + '">' + money(b[a] || 0) + '</strong>' +
      '<button type="button" class="f-bal-btn" data-action="reconcile-acct" data-acct="' + esc(a) + '" title="Sesuaikan saldo asli ' + esc(a) + '">Balencing</button>' +
    '</div>'
  ).join('');

  renderTemplates();
  renderAccountManager();
  renderCategoryManager();
  renderCategoryChart(expByCat, exp);
  renderBudgets();
  renderActiveFilters();

  $$('#f-type-pills [data-type]').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.type === typeFilter ? 'true' : 'false');
  });

  const q = searchQuery.trim().toLowerCase();
  const rows = periodItems.filter(t => {
    if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
    if (accountFilter !== 'ALL' && t.account !== accountFilter && t.to !== accountFilter) return false;
    if (tagFilter !== 'ALL' && !(Array.isArray(t.tags) && t.tags.includes(tagFilter))) return false;
    if (q) {
      const hay = ((t.category || '') + ' ' + (t.note || '') + ' ' + (t.account || '') + ' ' + (t.to || '') + ' ' + (Array.isArray(t.tags) ? t.tags.map(x => '#' + x).join(' ') : '')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort(sortByDate);

  const limitShow = q || accountFilter !== 'ALL' || tagFilter !== 'ALL' ? 150 : 60;
  $('#f-count').textContent = rows.length ? (rows.length > limitShow ? 'Latest ' + limitShow + ' of ' + rows.length : rows.length + ' transaksi') : '';
  const lastEl = $('#f-last-note');
  if (lastEl) lastEl.textContent = lastRecordedText(financeItems);
  $('#f-list').innerHTML = rows.length
    ? rows.slice(0, limitShow).map(txRow).join('')
    : '<li class="empty">Tidak ada transaksi yang cocok dengan filter saat ini.</li>';
}

/* ---------- Form Transaksi, Edit Mode & Reconcile ---------- */
function syncFinanceForm() {
  const checked = $('input[name="ftype"]:checked');
  const type = checked ? checked.value : 'expense';
  const sel = $('#f-category');
  const prev = sel.value;
  const cats = settings.categories[type] || DEFAULT_CATEGORIES[type];
  fill(sel, cats);
  if (cats.includes(prev)) sel.value = prev;
  $('#f-to-wrap').hidden = type !== 'transfer';
  $('#f-fee-wrap').hidden = type !== 'transfer' || !!editingId;
  $('#f-account-label').textContent = type === 'transfer' ? 'From account' : 'Account';
  if (type === 'transfer' && $('#f-to').value === $('#f-account').value) {
    const other = settings.accounts.find(a => a !== $('#f-account').value);
    if (other) $('#f-to').value = other;
  }
}

function enterEditMode(tx) {
  editingId = tx.id;
  const radio = $('input[name="ftype"][value="' + tx.type + '"]');
  if (radio) radio.checked = true;
  syncFinanceForm();
  $('#f-amount').value = tx.amount;
  $('#f-amount-hint').textContent = money(tx.amount);
  if (settings.categories[tx.type] && settings.categories[tx.type].includes(tx.category)) $('#f-category').value = tx.category;
  $('#f-account').value = tx.account || settings.accounts[0];
  if (tx.type === 'transfer' && tx.to) $('#f-to').value = tx.to;
  $('#f-date').value = tx.date || todayStr();
  $('#f-note').value = tx.note || '';
  $('#f-tags').value = Array.isArray(tx.tags) && tx.tags.length ? tx.tags.map(x => '#' + x).join(' ') : '';
  $('#f-form-title').textContent = 'Edit transaction';
  $('#f-submit-btn').textContent = 'Simpan Perubahan';
  $('#f-cancel-edit').hidden = false;
  $('#f-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  renderFinance();
}

function lastRecordedText(txList) {
  const real = (txList || []).filter(t => !EXCLUDED_FLOW_CATS.includes(t.category));
  if (!real.length) return 'Belum ada transaksi tercatat.';
  const latest = real.reduce((a, b) => (a.date || '') >= (b.date || '') ? a : b);
  const diff = Math.round((new Date(todayStr()) - new Date(latest.date)) / 864e5);
  if (diff <= 0) return 'Terakhir dicatat: Hari ini';
  if (diff === 1) return 'Terakhir dicatat: Kemarin';
  return `Terakhir dicatat: ${diff} hari lalu (${fmtDate(latest.date)})`;
}

function exitEditMode() {
  editingId = null;
  $('#f-amount').value = '';
  $('#f-note').value = '';
  $('#f-tags').value = '';
  $('#f-fee').value = '';
  $('#f-amount-hint').textContent = '';
  $('#f-date').value = todayStr();
  $('#f-form-title').textContent = 'New transaction';
  $('#f-submit-btn').textContent = 'Add transaction';
  $('#f-cancel-edit').hidden = true;
  syncFinanceForm();
  renderFinance();
}

async function saveTransaction() {
  if (!$('#f-form').reportValidity()) return;
  const type = $('input[name="ftype"]:checked').value;
  const amount = Math.round(parseFloat($('#f-amount').value));
  if (!(amount > 0)) return toast('Enter an amount greater than 0.', 'error');
  const account = $('#f-account').value;
  const to = type === 'transfer' ? $('#f-to').value : '';
  if (type === 'transfer' && to === account) return toast('Choose two different accounts for a transfer.', 'error');

  const date = $('#f-date').value || todayStr();
  const note = $('#f-note').value.trim();
  const tags = parseTags($('#f-tags').value);
  const fee = (!editingId && type === 'transfer') ? Math.max(0, Math.round(parseFloat($('#f-fee').value) || 0)) : 0;

  const payload = { type, amount, category: $('#f-category').value, account, to, date, note, tags };

  try {
    if (editingId) {
      await updateDoc(doc(db, "finance", editingId), payload);
      toast('Transaksi diperbarui!');
      exitEditMode();
    } else {
      await addDoc(collection(db, "finance"), { ...payload, ts: Date.now() });
      saveLeastFin(account, payload.category);
      if (fee > 0) {
        await addDoc(collection(db, "finance"), {
          type: 'expense', amount: fee, category: 'Admin Fee', account, to: '',
          date, note: 'Biaya admin transfer ke ' + to, tags: ['admin'], ts: Date.now() + 1
        });
      }
      $('#f-amount').value = '';
      $('#f-note').value = '';
      $('#f-tags').value = '';
      $('#f-fee').value = '';
      $('#f-amount-hint').textContent = '';
      toast(fee > 0 ? 'Transfer + biaya admin tercatat!' : 'Transaksi tersimpan!');
    }
  } catch (e) {
    console.error(e);
    toast('Error saving to cloud', 'error');
  }
}

function openReconcile(acct) {
  reconcilingAccount = acct;
  const cur = balances()[acct] || 0;
  $('#f-rec-title').textContent = 'Sesuaikan Saldo: ' + acct;
  $('#f-rec-info').textContent = 'Saldo tercatat saat ini: ' + money(cur) + '. Selisih akan dicatat sebagai "Balance Adjustment" tanpa mengacaukan laporan Income/Expenses.';
  $('#f-rec-actual').value = cur;
  const recNote = $('#f-rec-note');
  if (recNote) recNote.value = '';
  $('#f-reconcile-box').hidden = false;
  $('#f-rec-actual').focus();
}

async function submitReconcile() {
  if (!reconcilingAccount || !$('#f-rec-form').reportValidity()) return;
  const actual = Math.round(parseFloat($('#f-rec-actual').value));
  if (Number.isNaN(actual)) return toast('Masukkan angka saldo asli.', 'error');
  const cur = balances()[reconcilingAccount] || 0;
  const diff = actual - cur;
  if (diff === 0) {
    $('#f-reconcile-box').hidden = true;
    reconcilingAccount = null;
    return toast('Saldo sudah cocok, tidak ada penyesuaian.');
  }
  const extraNote = ($('#f-rec-note')?.value || '').trim();
  const note = extraNote
    ? 'Penyesuaian saldo ' + reconcilingAccount + ' — ' + extraNote
    : 'Penyesuaian saldo ' + reconcilingAccount;
  try {
    await addDoc(collection(db, "finance"), {
      type: diff > 0 ? 'income' : 'expense',
      amount: Math.abs(diff),
      category: 'Balance Adjustment',
      account: reconcilingAccount,
      to: '',
      date: todayStr(),
      note,
      tags: ['reconcile'],
      ts: Date.now()
    });
    if ($('#f-rec-note')) $('#f-rec-note').value = '';
    $('#f-reconcile-box').hidden = true;
    reconcilingAccount = null;
    toast('Saldo berhasil disesuaikan!');
  } catch (e) {
    console.error(e);
    toast('Gagal menyimpan penyesuaian saldo', 'error');
  }
}

/* ---------- Settings Firestore: Templates, Budget, Accounts, Categories ---------- */
async function saveSettingsPatch(patch, okMsg) {
  try {
    await setDoc(doc(db, "settings", "finance"), { ...patch, ts: Date.now() }, { merge: true });
    if (okMsg) toast(okMsg);
  } catch (e) {
    console.error(e);
    toast('Gagal menyimpan pengaturan Finance', 'error');
  }
}

async function addTemplate() {
  if (!$('#f-tpl-form').reportValidity()) return;
  const name = $('#f-tpl-name').value.trim();
  const amount = Math.round(parseFloat($('#f-tpl-amount').value));
  if (!name || !(amount > 0)) return toast('Lengkapi nama dan nominal template.', 'error');
  const tpl = {
    id: 'tpl_' + Date.now(),
    name,
    type: $('#f-tpl-type').value === 'income' ? 'income' : 'expense',
    amount,
    category: $('#f-tpl-cat').value,
    account: $('#f-tpl-acct').value
  };
  const next = (settings.templates || []).concat([tpl]);
  await saveSettingsPatch({ templates: next }, 'Template "' + name + '" tersimpan!');
  $('#f-tpl-name').value = '';
  $('#f-tpl-amount').value = '';
}

async function runTemplate(id) {
  const tpl = (settings.templates || []).find(x => x.id === id);
  if (!tpl) return;
  try {
    await addDoc(collection(db, "finance"), {
      type: tpl.type,
      amount: Number(tpl.amount) || 0,
      category: tpl.category,
      account: tpl.account,
      to: '',
      date: todayStr(),
      note: tpl.name,
      tags: ['quick'],
      ts: Date.now()
    });
    toast('Tercatat: ' + tpl.name + ' (' + money(tpl.amount) + ')');
  } catch (e) {
    console.error(e);
    toast('Gagal menjalankan template', 'error');
  }
}

async function saveBudget() {
  if (!$('#f-budget-form').reportValidity()) return;
  const cat = $('#f-b-cat').value;
  const limit = Math.round(parseFloat($('#f-b-limit').value));
  if (!(limit > 0)) return toast('Masukkan nominal limit lebih dari 0.', 'error');
  const next = Object.assign({}, settings.budgets, { [cat]: limit });
  await saveSettingsPatch({ budgets: next }, 'Limit budget ' + cat + ' disimpan!');
  $('#f-b-limit').value = '';
}

async function addCustomAccount() {
  if (!$('#f-add-acct-form').reportValidity()) return;
  const name = $('#f-new-acct').value.trim();
  if (!name) return;
  if (settings.accounts.some(a => a.toLowerCase() === name.toLowerCase())) return toast('Rekening sudah ada.', 'error');
  await saveSettingsPatch({ accounts: settings.accounts.concat([name]) }, 'Rekening "' + name + '" ditambahkan!');
  $('#f-new-acct').value = '';
}

async function addCustomCategory() {
  if (!$('#f-add-cat-form').reportValidity()) return;
  const type = $('#f-new-cat-type').value;
  const name = $('#f-new-cat-name').value.trim();
  if (!name) return;
  const cur = settings.categories[type] || [];
  if (cur.some(c => c.toLowerCase() === name.toLowerCase())) return toast('Kategori sudah ada.', 'error');
  const nextCats = Object.assign({}, settings.categories, { [type]: cur.concat([name]) });
  await saveSettingsPatch({ categories: nextCats }, 'Kategori "' + name + '" ditambahkan!');
  $('#f-new-cat-name').value = '';
}

/* ---------- Init & Start ---------- */
export function initFinance() {
  let logoTargetAcct = null;
  const logoPicker = document.createElement('input');
  logoPicker.type = 'file';
  logoPicker.accept = 'image/*';
  logoPicker.hidden = true;
  document.body.appendChild(logoPicker);

  logoPicker.addEventListener('change', async () => {
    const file = logoPicker.files && logoPicker.files[0];
    const acct = logoTargetAcct;
    logoPicker.value = '';
    if (!file || !acct) return;
    if (!file.type.startsWith('image/')) return toast('Pilih file gambar (PNG/JPG/WebP).', 'error');
    try {
      const dataUrl = await compressLogoFile(file);
      const nextLogos = Object.assign({}, settings.accountLogos, { [acct]: dataUrl });
      await saveSettingsPatch({ accountLogos: nextLogos }, 'Logo ' + acct + ' diperbarui!');
    } catch (err) {
      console.error(err);
      toast('Gagal memproses gambar logo', 'error');
    }
  });
  $('#f-date').value = todayStr();
  syncDropdowns();
  syncMonthOptions();

  let savedPane = 'flow';
  try { savedPane = localStorage.getItem('tracksite.finTab') || 'flow'; } catch (e) {}
  setFinancePane(savedPane);

  $$('input[name="ftype"]').forEach(r => r.addEventListener('change', syncFinanceForm));
  $('#f-tpl-type').addEventListener('change', syncTemplateCats);
  $('#f-new-cat-type').addEventListener('change', renderCategoryManager);
  $('#f-amount').addEventListener('input', e => {
    const v = Math.round(parseFloat(e.target.value));
    $('#f-amount-hint').textContent = v > 0 ? money(v) : '';
  });
  $('#f-month').addEventListener('change', e => {
    selectedMonth = e.target.value;
    publishData('finance_month', selectedMonth);
    renderFinance();
  });
  $('#f-search').addEventListener('input', e => {
    searchQuery = e.target.value;
    renderFinance();
  });
  $('#f-export-csv').addEventListener('click', exportFinanceCsv);

  bindForm('#f-form', saveTransaction);
  bindForm('#f-rec-form', submitReconcile);
  bindForm('#f-tpl-form', addTemplate);
  bindForm('#f-budget-form', saveBudget);
  bindForm('#f-add-acct-form', addCustomAccount);
  bindForm('#f-add-cat-form', addCustomCategory);

  $('#tab-finance').addEventListener('click', async e => {
    const tabBtn = e.target.closest('[data-ftab]');
    if (tabBtn) return setFinancePane(tabBtn.dataset.ftab);

    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    try {
      if (action === 'del-tx') {
        if (editingId === el.dataset.id) exitEditMode();
        await deleteDoc(doc(db, "finance", el.dataset.id));
        toast('Transaction deleted');
      } else if (action === 'edit-tx') {
        const tx = financeItems.find(x => x.id === el.dataset.id);
        if (tx) enterEditMode(tx);
      } else if (action === 'cancel-edit') {
        exitEditMode();
      } else if (action === 'reconcile-acct') {
        openReconcile(el.dataset.acct);
      } else if (action === 'close-reconcile') {
        $('#f-reconcile-box').hidden = true;
        reconcilingAccount = null;
      } else if (action === 'filter-acct') {
        accountFilter = accountFilter === el.dataset.acct ? 'ALL' : el.dataset.acct;
        renderFinance();
      } else if (action === 'clear-acct') {
        accountFilter = 'ALL';
        renderFinance();
      } else if (action === 'filter-type') {
        typeFilter = el.dataset.type;
        renderFinance();
      } else if (action === 'filter-tag') {
        tagFilter = tagFilter === el.dataset.tag ? 'ALL' : el.dataset.tag;
        renderFinance();
      } else if (action === 'clear-tag') {
        tagFilter = 'ALL';
        renderFinance();
      } else if (action === 'run-tpl') {
        await runTemplate(el.dataset.id);
      } else if (action === 'del-tpl') {
        const next = (settings.templates || []).filter(x => x.id !== el.dataset.id);
        await saveSettingsPatch({ templates: next }, 'Template dihapus');
      } else if (action === 'del-budget') {
        const next = Object.assign({}, settings.budgets);
        delete next[el.dataset.cat];
        await saveSettingsPatch({ budgets: next }, 'Limit budget dihapus');
        } else if (action === 'edit-logo') {
        logoTargetAcct = el.dataset.acct;
        logoPicker.click();
      } else if (action === 'reset-logo') {
        const acct = el.dataset.acct;
        const nextLogos = Object.assign({}, settings.accountLogos);
        delete nextLogos[acct];
        await saveSettingsPatch({ accountLogos: nextLogos }, 'Logo ' + acct + ' dikembalikan ke bawaan');
      } else if (action === 'move-acct') {
        const dir = Number(el.dataset.dir);
        const idx = settings.accounts.indexOf(el.dataset.acct);
        const targetIdx = idx + dir;
        if (idx < 0 || targetIdx < 0 || targetIdx >= settings.accounts.length) return;
        const next = settings.accounts.slice();
        [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
        await saveSettingsPatch({ accounts: next });
      } else if (action === 'del-acct') {
        if (settings.accounts.length <= 1) return;
        const acct = el.dataset.acct;
        requestConfirm('acct:' + acct, async () => {
          const next = settings.accounts.filter(a => a !== acct);
          await saveSettingsPatch({ accounts: next }, 'Rekening "' + acct + '" dihapus');
        });
      } else if (action === 'del-cat') {
        const type = el.dataset.type, cat = el.dataset.cat;
        requestConfirm('cat:' + type + ':' + cat, async () => {
          const cur = settings.categories[type] || [];
          if (cur.length <= 1) return;
          const nextCats = Object.assign({}, settings.categories, { [type]: cur.filter(c => c !== cat) });
          await saveSettingsPatch({ categories: nextCats }, 'Kategori "' + cat + '" dihapus');
        });
      }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });

  // Update Safe-to-Spend otomatis saat Subs/Wishlist berubah (Tahap 4)
  subscribeStore(key => {
    if (key === 'finance_subs' || key === 'finance_wishlist') renderFinance();
  });
}

export function startFinance() {
  publishData('finance_month', selectedMonth);
  onSnapshot(collection(db, "finance"), snapshot => {
    financeItems = [];
    snapshot.forEach(docSnap => financeItems.push({ id: docSnap.id, ...docSnap.data() }));
    publishData('finance', financeItems);
    renderFinance();
  });
  onSnapshot(doc(db, "settings", "finance"), snap => {
    const data = snap.exists() ? snap.data() : {};
    settings = {
      budgets: data.budgets || {},
      accounts: Array.isArray(data.accounts) && data.accounts.length ? data.accounts : DEFAULT_ACCOUNTS.slice(),
      categories: {
        income: Array.isArray(data.categories?.income) && data.categories.income.length ? data.categories.income : DEFAULT_CATEGORIES.income.slice(),
        expense: Array.isArray(data.categories?.expense) && data.categories.expense.length ? data.categories.expense : DEFAULT_CATEGORIES.expense.slice(),
        transfer: Array.isArray(data.categories?.transfer) && data.categories.transfer.length ? data.categories.transfer : DEFAULT_CATEGORIES.transfer.slice()
      },
      templates: Array.isArray(data.templates) ? data.templates : [],
      accountLogos: data.accountLogos || {}
    };
    publishData('finance_settings', settings);
    syncDropdowns();
    renderFinance();
  });
}