/* ==========================================================================
   finance.js — Modul Finance (koleksi "finance" + dokumen "settings/finance")
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, $$, esc, icon, todayStr, fmtDate, money, sortByDate, fill, bindForm, toast, publishData } from './core.js';
import { exportFinanceCsv } from './power.js';

let financeItems = [];
let budgetLimits = {}; // { "Food & drink": 300000, ... }
let selectedMonth = todayStr().slice(0, 7);
let searchQuery = '';

const ACCOUNTS = ['Cash', 'Bank BRI', 'Bank Jatim', 'SeaBank', 'GoPay'];

const CATEGORIES = {
  income: ['Allowance', 'Salary', 'Freelance', 'Gift', 'Refund', 'Opening balance', 'Other'],
  expense: ['Food & drink', 'Transport', 'Education', 'Bills & data', 'Entertainment', 'Health & sport', 'Shopping', 'Other'],
  transfer: ['Top-up', 'Withdrawal', 'Savings', 'Other']
};

/* ---------- Helper Bulan & Saldo ---------- */
function formatMonthLabel(ym) {
  if (ym === 'ALL') return 'Semua Bulan';
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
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
  const options = months.map(m => [m, formatMonthLabel(m)]).concat([['ALL', 'Semua Bulan']]);
  fill(sel, options);
  if (!months.includes(selectedMonth) && selectedMonth !== 'ALL') selectedMonth = curMonth;
  sel.value = selectedMonth;
}

function balances() {
  const b = {};
  ACCOUNTS.forEach(a => { b[a] = 0; });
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

/* ---------- Grafik Kategori Pengeluaran (SVG Murni) ---------- */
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
  const rowH = 34;
  const padY = 6;
  const labelW = 118;
  const valW = 128;
  const W = 540;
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

/* ---------- Progress Bar Budget Bulanan ---------- */
function renderBudgets() {
  const budgetMonth = selectedMonth === 'ALL' ? todayStr().slice(0, 7) : selectedMonth;
  $('#f-budget-month').textContent = formatMonthLabel(budgetMonth);

  const spent = {};
  financeItems.forEach(t => {
    if (t.type !== 'expense' || !t.date || t.date.slice(0, 7) !== budgetMonth || t.category === 'Opening balance') return;
    spent[t.category] = (spent[t.category] || 0) + (Number(t.amount) || 0);
  });

  const activeBudgets = Object.entries(budgetLimits)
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

/* ---------- Baris & Render Utama Finance ---------- */
function txRow(t) {
  const amt = Number(t.amount) || 0;
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '\u2212' : '';
  const cls = t.type === 'income' ? 'pos' : t.type === 'expense' ? 'neg' : '';
  const kind = ['income', 'expense', 'transfer'].includes(t.type) ? t.type : 'transfer';
  const where = kind === 'transfer' ? esc(t.account) + ' to ' + esc(t.to) : esc(t.account);
  const glyph = { income: 'down', expense: 'up', transfer: 'swap' }[kind];
  return '<li class="tx">' +
    '<span class="tx-ico ' + kind + '">' + icon(glyph) + '</span>' +
    '<div class="tx-main">' +
      '<div class="tx-title">' + esc(t.category) + (t.note ? ' <span class="tx-note">' + esc(t.note) + '</span>' : '') + '</div>' +
      '<div class="tx-meta"><span>' + where + '</span><span>' + fmtDate(t.date) + '</span></div>' +
    '</div>' +
    '<div class="tx-amt num ' + cls + '">' + sign + money(amt) + '</div>' +
    '<button type="button" class="icon-btn danger" data-action="del-tx" data-id="' + esc(t.id) + '" aria-label="Delete transaction">' + icon('x') + '</button>' +
  '</li>';
}

function renderFinance() {
  syncMonthOptions();
  const b = balances();
  const total = Object.keys(b).reduce((s, k) => s + b[k], 0);

  const periodItems = selectedMonth === 'ALL'
    ? financeItems
    : financeItems.filter(t => t.date && t.date.slice(0, 7) === selectedMonth);

  let inc = 0, exp = 0;
  const expByCat = {};
  periodItems.forEach(t => {
    if (t.category === 'Opening balance') return;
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
  $('#f-income').textContent = money(inc);
  $('#f-expense').textContent = money(exp);

  $('#f-accounts').innerHTML = ACCOUNTS.map(a =>
    '<div class="acct"><span>' + esc(a) + '</span><strong class="num' + (b[a] < 0 ? ' neg' : '') + '">' + money(b[a]) + '</strong></div>'
  ).join('');

  renderCategoryChart(expByCat, exp);
  renderBudgets();

  const q = searchQuery.trim().toLowerCase();
  const rows = periodItems
    .filter(t => !q || ((t.category || '') + ' ' + (t.note || '') + ' ' + (t.account || '') + ' ' + (t.to || '')).toLowerCase().includes(q))
    .sort(sortByDate);

  const limitShow = q ? 100 : 50;
  $('#f-count').textContent = rows.length ? (rows.length > limitShow ? 'Latest ' + limitShow + ' of ' + rows.length : rows.length + ' transaksi') : '';
  $('#f-list').innerHTML = rows.length
    ? rows.slice(0, limitShow).map(txRow).join('')
    : '<li class="empty">' + (q ? 'Tidak ada transaksi yang cocok dengan pencarian.' : 'Belum ada transaksi pada periode ini.') + '</li>';
}

/* ---------- Form & Aksi Firestore ---------- */
function syncFinanceForm() {
  const type = $('input[name="ftype"]:checked').value;
  const sel = $('#f-category');
  const prev = sel.value;
  fill(sel, CATEGORIES[type]);
  if (CATEGORIES[type].includes(prev)) sel.value = prev;
  $('#f-to-wrap').hidden = type !== 'transfer';
  $('#f-account-label').textContent = type === 'transfer' ? 'From account' : 'Account';
  if (type === 'transfer' && $('#f-to').value === $('#f-account').value) {
    const other = ACCOUNTS.find(a => a !== $('#f-account').value);
    if (other) $('#f-to').value = other;
  }
}

async function addTransaction() {
  if (!$('#f-form').reportValidity()) return;
  const type = $('input[name="ftype"]:checked').value;
  const amount = Math.round(parseFloat($('#f-amount').value));
  if (!(amount > 0)) return toast('Enter an amount greater than 0.', 'error');
  const account = $('#f-account').value;
  const to = type === 'transfer' ? $('#f-to').value : '';
  if (type === 'transfer' && to === account) return toast('Choose two different accounts for a transfer.', 'error');

  try {
    await addDoc(collection(db, "finance"), {
      type, amount, category: $('#f-category').value, account, to,
      date: $('#f-date').value || todayStr(), note: $('#f-note').value.trim(), ts: Date.now()
    });
    $('#f-amount').value = '';
    $('#f-note').value = '';
    $('#f-amount-hint').textContent = '';
    toast('Transaksi tersimpan!');
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

async function saveBudget() {
  if (!$('#f-budget-form').reportValidity()) return;
  const cat = $('#f-b-cat').value;
  const limit = Math.round(parseFloat($('#f-b-limit').value));
  if (!(limit > 0)) return toast('Masukkan nominal limit lebih dari 0.', 'error');
  const next = Object.assign({}, budgetLimits, { [cat]: limit });
  try {
    await setDoc(doc(db, "settings", "finance"), { budgets: next, ts: Date.now() }, { merge: true });
    $('#f-b-limit').value = '';
    toast('Limit budget ' + cat + ' disimpan!');
  } catch (e) {
    console.error(e);
    toast('Gagal menyimpan limit budget', 'error');
  }
}

async function removeBudget(cat) {
  const next = Object.assign({}, budgetLimits);
  delete next[cat];
  try {
    await setDoc(doc(db, "settings", "finance"), { budgets: next, ts: Date.now() }, { merge: true });
    toast('Limit budget ' + cat + ' dihapus');
  } catch (e) {
    console.error(e);
    toast('Gagal menghapus limit budget', 'error');
  }
}

export function initFinance() {
  fill($('#f-account'), ACCOUNTS);
  fill($('#f-to'), ACCOUNTS);
  $('#f-to').value = ACCOUNTS[1];
  $('#f-date').value = todayStr();
  fill($('#f-b-cat'), CATEGORIES.expense);
  syncFinanceForm();
  syncMonthOptions();

  $$('input[name="ftype"]').forEach(r => r.addEventListener('change', syncFinanceForm));
  $('#f-amount').addEventListener('input', e => {
    const v = Math.round(parseFloat(e.target.value));
    $('#f-amount-hint').textContent = v > 0 ? money(v) : '';
  });
  $('#f-month').addEventListener('change', e => {
    selectedMonth = e.target.value;
    renderFinance();
  });
  $('#f-search').addEventListener('input', e => {
    searchQuery = e.target.value;
    renderFinance();
  });
  $('#f-export-csv').addEventListener('click', exportFinanceCsv);

  bindForm('#f-form', addTransaction);
  bindForm('#f-budget-form', saveBudget);

  $('#tab-finance').addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    try {
      if (action === 'del-tx') {
        await deleteDoc(doc(db, "finance", el.dataset.id));
        toast('Transaction deleted');
      } else if (action === 'del-budget') {
        await removeBudget(el.dataset.cat);
      }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });
}

export function startFinance() {
  onSnapshot(collection(db, "finance"), snapshot => {
    financeItems = [];
    snapshot.forEach(docSnap => financeItems.push({ id: docSnap.id, ...docSnap.data() }));
    publishData('finance', financeItems);
    renderFinance();
  });
  onSnapshot(doc(db, "settings", "finance"), snap => {
    budgetLimits = snap.exists() && snap.data().budgets ? snap.data().budgets : {};
    renderBudgets();
  });
}