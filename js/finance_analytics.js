/* ==========================================================================
   finance_analytics.js — Finance 2.0 Tahap 3: Multi-Period Analytics
   Bulanan / Kuartalan / Tahunan, Financial Health, Donut & Bar SVG, Rekap #tag
   ========================================================================== */
import { $, esc, pad, todayStr, money, getStore, subscribeStore } from './core.js';

const EXCLUDED_FLOW_CATS = ['Opening balance', 'Balance Adjustment'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DONUT_COLORS = ['#2F6FB5', '#0F7B5D', '#D97706', '#C23A33', '#7C3AED', '#0891B2', '#DB2777', '#64748B'];

let mode = 'month'; // 'month' | 'quarter' | 'year'
let selectedPeriod = todayStr().slice(0, 7);

/* ---------- Helper Periode & Format ---------- */
function compactMoney(n) {
  const abs = Math.abs(Number(n) || 0);
  if (abs >= 1e9) return (abs / 1e9).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'M';
  if (abs >= 1e6) return (abs / 1e6).toFixed(1).replace(/\.0$/, '').replace('.', ',') + 'jt';
  if (abs >= 1e3) return Math.round(abs / 1e3) + 'rb';
  return String(Math.round(abs));
}

function quarterOfMonth(m) { return Math.ceil(m / 3); }

function currentPeriodFor(m) {
  const t = todayStr();
  const y = Number(t.slice(0, 4)), mo = Number(t.slice(5, 7));
  if (m === 'year') return String(y);
  if (m === 'quarter') return y + '-Q' + quarterOfMonth(mo);
  return t.slice(0, 7);
}

function periodLabel(m, key) {
  if (m === 'year') return 'Tahun ' + key;
  if (m === 'quarter') {
    const [y, q] = key.split('-Q');
    return 'Q' + q + ' ' + y;
  }
  const [y, mo] = key.split('-').map(Number);
  return (MONTH_SHORT[mo - 1] || mo) + ' ' + y;
}

function buildPeriodOptions(txList, m) {
  const cur = currentPeriodFor(m);
  const set = new Set([cur]);
  txList.forEach(t => {
    if (!t.date || !/^\d{4}-\d{2}/.test(t.date)) return;
    const y = t.date.slice(0, 4), mo = Number(t.date.slice(5, 7));
    if (m === 'year') set.add(y);
    else if (m === 'quarter') set.add(y + '-Q' + quarterOfMonth(mo));
    else set.add(t.date.slice(0, 7));
  });
  return Array.from(set).sort().reverse();
}

function inSelectedPeriod(dateStr, m, key) {
  if (!dateStr || !/^\d{4}-\d{2}/.test(dateStr)) return false;
  if (m === 'year') return dateStr.slice(0, 4) === key;
  if (m === 'quarter') {
    const [y, qStr] = key.split('-Q');
    const mo = Number(dateStr.slice(5, 7));
    return dateStr.slice(0, 4) === y && quarterOfMonth(mo) === Number(qStr);
  }
  return dateStr.slice(0, 7) === key;
}

function getPeriodDayStats(m, key) {
  const today = new Date();
  let start, end;
  if (m === 'year') {
    const y = Number(key);
    start = new Date(y, 0, 1);
    end = new Date(y, 11, 31);
  } else if (m === 'quarter') {
    const [y, q] = key.split('-Q').map(Number);
    start = new Date(y, (q - 1) * 3, 1);
    end = new Date(y, q * 3, 0);
  } else {
    const [y, mo] = key.split('-').map(Number);
    start = new Date(y, mo - 1, 1);
    end = new Date(y, mo, 0);
  }

  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const totalDays = Math.round((end - start) / 864e5) + 1;
  const isOngoing = todayMid >= start && todayMid <= end;
  const isFuture = todayMid < start;
  const elapsedDays = isFuture ? 1 : isOngoing ? Math.round((todayMid - start) / 864e5) + 1 : totalDays;
  return { totalDays, elapsedDays: Math.max(1, elapsedDays), isOngoing };
}

/* ---------- Donut Chart Pengeluaran (SVG Murni) ---------- */
function buildDonutSvg(expByCat, totalExp, expCount) {
  const entries = Object.entries(expByCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length || !(totalExp > 0)) {
    return '<p class="empty">Belum ada data pengeluaran pada periode ini.</p>';
  }

  // Kelompokkan kategori urutan ke-8 ke atas menjadi "Lainnya" agar donut tetap bersih
  const top = entries.slice(0, 7);
  const rest = entries.slice(7).reduce((s, [, v]) => s + v, 0);
  if (rest > 0) top.push(['Lainnya', rest]);

  const r = 64, cx = 86, cy = 86;
  const C = 2 * Math.PI * r;
  let offset = 0;

  const slices = top.map(([cat, val], idx) => {
    const ratio = val / totalExp;
    const len = ratio * C;
    const color = DONUT_COLORS[idx % DONUT_COLORS.length];
    const pct = Math.round(ratio * 100);
    const seg =
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="24" ' +
        'stroke-dasharray="' + len.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '">' +
        '<title>' + esc(cat) + ': ' + money(val) + ' (' + pct + '%)</title>' +
      '</circle>';
    offset += len;
    return { cat, val, color, pct, seg };
  });

  const svg =
    '<svg class="fa-donut-svg" viewBox="0 0 172 172" role="img" aria-label="Donut chart pengeluaran">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--sky-100)" stroke-width="24"/>' +
      '<g transform="rotate(-90 ' + cx + ' ' + cy + ')">' + slices.map(s => s.seg).join('') + '</g>' +
      '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" class="fa-donut-main">' + esc(compactMoney(totalExp)) + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 15) + '" text-anchor="middle" class="fa-donut-sub">' + expCount + ' trx</text>' +
    '</svg>';

  const legend =
    '<ul class="fa-legend">' + slices.map(s =>
      '<li>' +
        '<span class="fa-dot" style="background:' + s.color + '"></span>' +
        '<span class="fa-leg-name">' + esc(s.cat) + '</span>' +
        '<span class="fa-leg-val num">' + money(s.val) + ' <small class="muted">(' + s.pct + '%)</small></span>' +
      '</li>'
    ).join('') + '</ul>';

  return '<div class="fa-donut-wrap">' + svg + legend + '</div>';
}

/* ---------- Bar Chart Income vs Expense (SVG Murni) ---------- */
function buildBuckets(m, key) {
  const buckets = [];
  if (m === 'month') {
    const [y, mo] = key.split('-').map(Number);
    for (let i = -5; i <= 0; i++) {
      const d = new Date(y, mo - 1 + i, 1);
      const ym = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      buckets.push({ ym, label: MONTH_SHORT[d.getMonth()] });
    }
  } else if (m === 'quarter') {
    const [y, q] = key.split('-Q').map(Number);
    const startMo = (q - 1) * 3;
    for (let i = 0; i < 3; i++) {
      const mo = startMo + i + 1;
      buckets.push({ ym: y + '-' + pad(mo), label: MONTH_SHORT[mo - 1] });
    }
  } else {
    const y = Number(key);
    for (let mo = 1; mo <= 12; mo++) {
      buckets.push({ ym: y + '-' + pad(mo), label: MONTH_SHORT[mo - 1] });
    }
  }
  return buckets;
}

function buildBarChartSvg(allTx, m, key) {
  const buckets = buildBuckets(m, key);
  const sums = buckets.map(b => {
    let inc = 0, exp = 0;
    allTx.forEach(t => {
      if (!t.date || t.date.slice(0, 7) !== b.ym || EXCLUDED_FLOW_CATS.includes(t.category)) return;
      const a = Number(t.amount) || 0;
      if (t.type === 'income') inc += a;
      else if (t.type === 'expense') exp += a;
    });
    return { ...b, inc, exp };
  });

  const maxVal = Math.max(1, ...sums.map(s => Math.max(s.inc, s.exp)));
  const hasAny = sums.some(s => s.inc > 0 || s.exp > 0);
  if (!hasAny) {
    return '<p class="empty">Belum ada data Income/Expense pada rentang ini.</p>';
  }

  const W = 540, H = 190;
  const padL = 46, padR = 12, padT = 16, padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const slotW = plotW / sums.length;
  const barW = Math.min(20, Math.max(6, Math.floor((slotW - 10) / 2)));

  const yAt = v => padT + plotH - (v / maxVal) * plotH;

  const gridLines = [0, 0.5, 1].map(f => {
    const val = maxVal * f;
    const y = yAt(val).toFixed(1);
    return '<line class="fa-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '"/>' +
      '<text class="fa-axis" x="' + (padL - 6) + '" y="' + (Number(y) + 4) + '" text-anchor="end">' + esc(compactMoney(val)) + '</text>';
  }).join('');

  const bars = sums.map((s, i) => {
    const cx = padL + i * slotW + slotW / 2;
    const incH = (s.inc / maxVal) * plotH;
    const expH = (s.exp / maxVal) * plotH;
    const xInc = (cx - barW - 1.5).toFixed(1);
    const xExp = (cx + 1.5).toFixed(1);
    return '<g>' +
      (s.inc > 0 ? '<rect class="fa-bar-inc" x="' + xInc + '" y="' + (padT + plotH - incH).toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, incH).toFixed(1) + '" rx="3"><title>' + esc(s.label) + ' Income: ' + money(s.inc) + '</title></rect>' : '') +
      (s.exp > 0 ? '<rect class="fa-bar-exp" x="' + xExp + '" y="' + (padT + plotH - expH).toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, expH).toFixed(1) + '" rx="3"><title>' + esc(s.label) + ' Expense: ' + money(s.exp) + '</title></rect>' : '') +
      '<text class="fa-axis" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(s.label) + '</text>' +
    '</g>';
  }).join('');

  return '<svg class="fa-bar-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafik Income vs Expense">' +
    gridLines + bars +
  '</svg>' +
  '<div class="fa-bar-legend">' +
    '<span><i class="fa-dot" style="background:var(--pos)"></i> Income</span>' +
    '<span><i class="fa-dot" style="background:var(--neg)"></i> Expense</span>' +
  '</div>';
}

/* ---------- Rekap per #tag ---------- */
function buildTagRecapHtml(periodTx) {
  const map = {};
  periodTx.forEach(t => {
    if (!Array.isArray(t.tags) || !t.tags.length || EXCLUDED_FLOW_CATS.includes(t.category)) return;
    const a = Number(t.amount) || 0;
    t.tags.forEach(tag => {
      if (!map[tag]) map[tag] = { count: 0, inc: 0, exp: 0 };
      map[tag].count += 1;
      if (t.type === 'income') map[tag].inc += a;
      else if (t.type === 'expense') map[tag].exp += a;
    });
  });

  const list = Object.entries(map).sort((a, b) => (b[1].exp + b[1].inc) - (a[1].exp + a[1].inc));
  if (!list.length) {
    return '<p class="empty">Belum ada transaksi bertag (<code>#tag</code>) pada periode ini.</p>';
  }

  return '<div class="fa-tag-grid">' + list.map(([tag, info]) =>
    '<div class="fa-tag-card">' +
      '<div class="fa-tag-top"><strong>#' + esc(tag) + '</strong><span class="muted">' + info.count + ' trx</span></div>' +
      '<div class="fa-tag-vals num">' +
        (info.exp > 0 ? '<span class="neg">−' + money(info.exp) + '</span>' : '') +
        (info.inc > 0 ? '<span class="pos">+' + money(info.inc) + '</span>' : '') +
      '</div>' +
    '</div>'
  ).join('') + '</div>';
}

/* ---------- Render Utama Analytics ---------- */
export function renderFinanceAnalytics() {
  const root = $('#f-ana-extra');
  if (!root) return;

  const allTx = getStore().finance || [];
  const options = buildPeriodOptions(allTx, mode);
  if (!options.includes(selectedPeriod)) selectedPeriod = options[0];

  const periodTx = allTx.filter(t => inSelectedPeriod(t.date, mode, selectedPeriod));

  let inc = 0, exp = 0, expCount = 0;
  const expByCat = {};
  periodTx.forEach(t => {
    if (EXCLUDED_FLOW_CATS.includes(t.category)) return;
    const a = Number(t.amount) || 0;
    if (t.type === 'income') inc += a;
    else if (t.type === 'expense') {
      exp += a;
      expCount += 1;
      expByCat[t.category] = (expByCat[t.category] || 0) + a;
    }
  });

  const net = inc - exp;
  const savingsRate = inc > 0 ? Math.round((net / inc) * 100) : null;
  const srBadge = savingsRate === null
    ? '<span class="muted">Belum ada pemasukan</span>'
    : savingsRate >= 20
      ? '<span class="pos">Sehat (≥20%)</span>'
      : savingsRate >= 0
        ? '<span class="fb-warn-txt">Tipis (0–19%)</span>'
        : '<span class="neg">Defisit</span>';

  const dayStats = getPeriodDayStats(mode, selectedPeriod);
  const avgDaily = Math.round(exp / dayStats.elapsedDays);
  const projected = Math.round(avgDaily * dayStats.totalDays);

  const pLabel = periodLabel(mode, selectedPeriod);
  const barTitle = mode === 'month'
    ? 'Tren 6 Bulan (Income vs Expense)'
    : mode === 'quarter'
      ? 'Arus Kas Bulanan (' + pLabel + ')'
      : 'Arus Kas Tahunan (' + pLabel + ')';

  root.innerHTML =
    /* Bar Switcher Periode */
    '<div class="panel fa-toolbar">' +
      '<div class="view-switch" role="group" aria-label="Mode periode analisis">' +
        '<button type="button" data-fa-mode="month" aria-pressed="' + (mode === 'month') + '">Bulanan</button>' +
        '<button type="button" data-fa-mode="quarter" aria-pressed="' + (mode === 'quarter') + '">Kuartalan</button>' +
        '<button type="button" data-fa-mode="year" aria-pressed="' + (mode === 'year') + '">Tahunan</button>' +
      '</div>' +
      '<select id="fa-period-sel" class="f-month-sel" aria-label="Pilih periode">' +
        options.map(opt => '<option value="' + esc(opt) + '"' + (opt === selectedPeriod ? ' selected' : '') + '>' + esc(periodLabel(mode, opt)) + '</option>').join('') +
      '</select>' +
    '</div>' +

    /* 4 Kartu Financial Health */
    '<div class="run-stats fa-health">' +
      '<div class="panel stat">' +
        '<span class="label">Net Cash Flow (' + esc(pLabel) + ')</span>' +
        '<span class="value num ' + (net >= 0 ? 'pos' : 'neg') + '">' + (net >= 0 ? '+' : '−') + money(Math.abs(net)) + '</span>' +
        '<span class="muted num">Masuk ' + compactMoney(inc) + ' · Keluar ' + compactMoney(exp) + '</span>' +
      '</div>' +
      '<div class="panel stat">' +
        '<span class="label">Savings Rate</span>' +
        '<span class="value num">' + (savingsRate === null ? '–' : savingsRate + '%') + '</span>' +
        '<span class="muted">' + srBadge + '</span>' +
      '</div>' +
      '<div class="panel stat">' +
        '<span class="label">Rata-rata Keluar / Hari</span>' +
        '<span class="value num">' + money(avgDaily) + '</span>' +
        '<span class="muted">Basis ' + dayStats.elapsedDays + ' hari berjalan</span>' +
      '</div>' +
      '<div class="panel stat">' +
        '<span class="label">' + (dayStats.isOngoing ? 'Estimasi Akhir Periode' : 'Total Pengeluaran') + '</span>' +
        '<span class="value num">' + money(dayStats.isOngoing ? projected : exp) + '</span>' +
        '<span class="muted">' + (dayStats.isOngoing ? 'Proyeksi ' + dayStats.totalDays + ' hari' : expCount + ' transaksi keluar') + '</span>' +
      '</div>' +
    '</div>' +

    /* Grid Grafik: Donut Pengeluaran + Bar Income vs Expense */
    '<div class="f-analytics">' +
      '<div class="panel">' +
        '<div class="list-head"><h2>Komposisi Pengeluaran (' + esc(pLabel) + ')</h2></div>' +
        buildDonutSvg(expByCat, exp, expCount) +
      '</div>' +
      '<div class="panel">' +
        '<div class="list-head"><h2>' + esc(barTitle) + '</h2></div>' +
        buildBarChartSvg(allTx, mode, selectedPeriod) +
      '</div>' +
    '</div>' +

    /* Rekap Pengeluaran & Pemasukan per #tag */
    '<div class="panel" style="margin-bottom:20px">' +
      '<div class="list-head"><h2>Rekap per #tag (' + esc(pLabel) + ')</h2><span class="muted">Ringkasan event / kategori lintas pos</span></div>' +
      buildTagRecapHtml(periodTx) +
    '</div>';
}

export function initFinanceAnalytics() {
  const root = $('#f-ana-extra');
  if (!root) return;

  root.addEventListener('click', e => {
    const btn = e.target.closest('[data-fa-mode]');
    if (!btn) return;
    const nextMode = btn.dataset.faMode;
    if (nextMode !== mode) {
      mode = nextMode;
      selectedPeriod = currentPeriodFor(mode);
      renderFinanceAnalytics();
    }
  });

  root.addEventListener('change', e => {
    if (e.target.id === 'fa-period-sel') {
      selectedPeriod = e.target.value;
      renderFinanceAnalytics();
    }
  });

  subscribeStore((key, store) => {
    if (key === 'finance_month' && mode === 'month' && store.finance_month && store.finance_month !== 'ALL') {
      selectedPeriod = store.finance_month;
      renderFinanceAnalytics();
    } else if (key === 'finance') {
      renderFinanceAnalytics();
    }
  });

  renderFinanceAnalytics();
}