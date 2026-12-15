/* ==========================================================================
   finance_cal.js — Finance 2.0 Tahap 2: Calendar Cashflow View
   Membaca langsung dari Shared Store di core.js (0 query tambahan Firestore)
   ========================================================================== */
import { $, pad, esc, icon, todayStr, toDate, money, getStore, subscribeStore } from './core.js';

const EXCLUDED_FLOW_CATS = ['Opening balance', 'Balance Adjustment'];
const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

let calMonth = todayStr().slice(0, 7);
let selectedDate = todayStr();

/* ---------- Helper Format Ringkas & Tanggal ---------- */
function compactMoney(n) {
  const abs = Math.abs(Number(n) || 0);
  if (abs >= 1e9) return (abs / 1e9).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'M';
  if (abs >= 1e6) return (abs / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'jt';
  if (abs >= 1e3) return Math.round(abs / 1e3) + 'rb';
  return String(Math.round(abs));
}

function monthTitleId(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function fullDateId(dateStr) {
  if (!dateStr) return '';
  return toDate(dateStr).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1);
}

/* ---------- Render Calendar Cashflow View ---------- */
export function renderFinanceCal() {
  const root = $('#f-cal-root');
  if (!root) return;

  const allTx = getStore().finance || [];
  const monthTx = allTx.filter(t => t.date && t.date.slice(0, 7) === calMonth);

  // Kelompokkan transaksi per tanggal
  const byDay = {};
  let mInc = 0, mExp = 0;
  monthTx.forEach(t => {
    const d = t.date;
    if (!byDay[d]) byDay[d] = { inc: 0, exp: 0, items: [] };
    byDay[d].items.push(t);
    if (!EXCLUDED_FLOW_CATS.includes(t.category)) {
      const a = Number(t.amount) || 0;
      if (t.type === 'income') { byDay[d].inc += a; mInc += a; }
      else if (t.type === 'expense') { byDay[d].exp += a; mExp += a; }
    }
  });

  const [y, m] = calMonth.split('-').map(Number);
  const firstDay = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  // Konversi hari ke indeks Senin = 0 ... Minggu = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const today = todayStr();

  // Pastikan selectedDate selalu berada di bulan yang sedang dilihat
  if (!selectedDate || selectedDate.slice(0, 7) !== calMonth) {
    selectedDate = today.slice(0, 7) === calMonth ? today : calMonth + '-01';
  }

  // Susun sel kalender
  const cells = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push('<div class="fcal-cell is-pad" aria-hidden="true"></div>');
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = calMonth + '-' + pad(day);
    const info = byDay[dStr];
    const isToday = dStr === today;
    const isSel = dStr === selectedDate;
    const hasTx = !!(info && info.items.length);

    let numsHtml = '';
    if (info) {
      if (info.inc > 0) numsHtml += '<span class="fcal-num pos">+' + compactMoney(info.inc) + '</span>';
      if (info.exp > 0) numsHtml += '<span class="fcal-num neg">−' + compactMoney(info.exp) + '</span>';
      if (info.inc === 0 && info.exp === 0 && info.items.length > 0) {
        numsHtml += '<span class="fcal-num muted">' + info.items.length + ' trx</span>';
      }
    }

    cells.push(
      '<button type="button" class="fcal-cell' +
        (isToday ? ' is-today' : '') +
        (isSel ? ' is-sel' : '') +
        (hasTx ? ' has-tx' : '') + '" data-cal-date="' + dStr + '">' +
        '<span class="fcal-day num">' + day + '</span>' +
        '<div class="fcal-vals num">' + numsHtml + '</div>' +
      '</button>'
    );
  }

  // Detail transaksi pada tanggal terpilih
  const selInfo = byDay[selectedDate] || { inc: 0, exp: 0, items: [] };
  const selItems = selInfo.items.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const detailHtml = selItems.length
    ? '<ul class="fcal-tx-list">' + selItems.map(t => {
        const amt = Number(t.amount) || 0;
        const kind = ['income', 'expense', 'transfer'].includes(t.type) ? t.type : 'transfer';
        const sign = kind === 'income' ? '+' : kind === 'expense' ? '−' : '';
        const cls = kind === 'income' ? 'pos' : kind === 'expense' ? 'neg' : '';
        const glyph = { income: 'down', expense: 'up', transfer: 'swap' }[kind];
        const where = kind === 'transfer' ? esc(t.account) + ' → ' + esc(t.to) : esc(t.account);
        return '<li class="tx">' +
          '<span class="tx-ico ' + kind + '">' + icon(glyph) + '</span>' +
          '<div class="tx-main">' +
            '<div class="tx-title">' + esc(t.category) + (t.note ? ' <span class="tx-note">' + esc(t.note) + '</span>' : '') + '</div>' +
            '<div class="tx-meta"><span>' + where + '</span></div>' +
          '</div>' +
          '<div class="tx-amt num ' + cls + '">' + sign + money(amt) + '</div>' +
        '</li>';
      }).join('') + '</ul>'
    : '<p class="empty">Tidak ada transaksi pada tanggal ini.</p>';

  const spendDays = Object.values(byDay).filter(d => d.exp > 0).length;
  const net = mInc - mExp;

  root.innerHTML =
    '<div class="fcal-head">' +
      '<div class="fcal-nav">' +
        '<button type="button" class="icon-btn" data-cal-act="prev" aria-label="Bulan sebelumnya">‹</button>' +
        '<h2>' + esc(monthTitleId(calMonth)) + '</h2>' +
        '<button type="button" class="icon-btn" data-cal-act="next" aria-label="Bulan berikutnya">›</button>' +
        '<button type="button" class="tool-toggle" data-cal-act="today">Bulan Ini</button>' +
      '</div>' +
      '<div class="fcal-pills num">' +
        '<span class="pill good">+' + money(mInc) + '</span>' +
        '<span class="pill bad">−' + money(mExp) + '</span>' +
        '<span class="pill">Net ' + (net >= 0 ? '+' : '−') + money(Math.abs(net)) + ' · ' + spendDays + ' hari keluar</span>' +
      '</div>' +
    '</div>' +

    '<div class="fcal-layout">' +
      '<div class="fcal-board">' +
        '<div class="fcal-dow">' + DAY_NAMES.map(n => '<span>' + n + '</span>').join('') + '</div>' +
        '<div class="fcal-grid">' + cells.join('') + '</div>' +
      '</div>' +

      '<div class="fcal-detail">' +
        '<div class="list-head">' +
          '<h3>' + esc(fullDateId(selectedDate)) + '</h3>' +
          '<span class="muted">' + selItems.length + ' transaksi</span>' +
        '</div>' +
        '<div class="fcal-day-sum num">' +
          '<span class="pos">Masuk: ' + money(selInfo.inc) + '</span>' +
          '<span class="neg">Keluar: ' + money(selInfo.exp) + '</span>' +
        '</div>' +
        detailHtml +
      '</div>' +
    '</div>';
}

export function initFinanceCal() {
  const root = $('#f-cal-root');
  if (!root) return;

  root.addEventListener('click', e => {
    const actEl = e.target.closest('[data-cal-act]');
    if (actEl) {
      const act = actEl.dataset.calAct;
      if (act === 'prev') calMonth = shiftMonth(calMonth, -1);
      else if (act === 'next') calMonth = shiftMonth(calMonth, 1);
      else if (act === 'today') {
        calMonth = todayStr().slice(0, 7);
        selectedDate = todayStr();
      }
      renderFinanceCal();
      return;
    }

    const dayEl = e.target.closest('[data-cal-date]');
    if (dayEl) {
      selectedDate = dayEl.dataset.calDate;
      renderFinanceCal();
    }
  });

  subscribeStore((key, store) => {
    if (key === 'finance_month' && store.finance_month && store.finance_month !== 'ALL') {
      calMonth = store.finance_month;
      renderFinanceCal();
    } else if (key === 'finance') {
      renderFinanceCal();
    }
  });

  renderFinanceCal();
}