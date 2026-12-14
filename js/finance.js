/* finance.js — Modul Finance (koleksi "finance") */
import { collection, addDoc, onSnapshot, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, $$, esc, icon, todayStr, fmtDate, money, sortByDate, fill, bindForm, toast } from './core.js';

let financeItems = [];

const ACCOUNTS = ['Cash', 'Bank BRI', 'Bank Jatim', 'SeaBank', 'GoPay'];

const CATEGORIES = {
  income: ['Allowance', 'Salary', 'Freelance', 'Gift', 'Refund', 'Opening balance', 'Other'],
  expense: ['Food & drink', 'Transport', 'Education', 'Bills & data', 'Entertainment', 'Health & sport', 'Shopping', 'Other'],
  transfer: ['Top-up', 'Withdrawal', 'Savings', 'Other']
};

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
  const b = balances();
  const total = Object.keys(b).reduce((s, k) => s + b[k], 0);
  const month = todayStr().slice(0, 7);
  let inc = 0, exp = 0;
  financeItems.forEach(t => {
    if (!t.date || t.date.slice(0, 7) !== month || t.category === 'Opening balance') return;
    const a = Number(t.amount) || 0;
    if (t.type === 'income') inc += a; else if (t.type === 'expense') exp += a;
  });
  $('#f-total').textContent = money(total);
  $('#f-total').classList.toggle('neg', total < 0);
  $('#f-income').textContent = money(inc);
  $('#f-expense').textContent = money(exp);
  $('#f-accounts').innerHTML = ACCOUNTS.map(a =>
    '<div class="acct"><span>' + esc(a) + '</span><strong class="num' + (b[a] < 0 ? ' neg' : '') + '">' + money(b[a]) + '</strong></div>'
  ).join('');
  const rows = financeItems.slice().sort(sortByDate);
  $('#f-count').textContent = rows.length > 50 ? 'Latest 50 of ' + rows.length : '';
  $('#f-list').innerHTML = rows.length
    ? rows.slice(0, 50).map(txRow).join('')
    : '<li class="empty">No transactions yet. Add your first one with the form.</li>';
}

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
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

export function initFinance() {
  fill($('#f-account'), ACCOUNTS);
  fill($('#f-to'), ACCOUNTS);
  $('#f-to').value = ACCOUNTS[1];
  $('#f-date').value = todayStr();
  syncFinanceForm();

  $$('input[name="ftype"]').forEach(r => r.addEventListener('change', syncFinanceForm));
  $('#f-amount').addEventListener('input', e => {
    const v = Math.round(parseFloat(e.target.value));
    $('#f-amount-hint').textContent = v > 0 ? money(v) : '';
  });
  bindForm('#f-form', addTransaction);

  $('#tab-finance').addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action, id = el.dataset.id;
    try {
      if (action === 'del-tx') { await deleteDoc(doc(db, "finance", id)); toast('Transaction deleted'); }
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
    renderFinance();
  });
}