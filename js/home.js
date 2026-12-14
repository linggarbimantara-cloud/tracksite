/* ==========================================================================
   home.js — Daily Command Center & Activity Heatmap 90 Hari
   Membaca langsung dari Shared Store di core.js (0 query tambahan Firestore)
   ========================================================================== */
import {
  $, esc, icon, pad, DATE_RE, todayStr, toDate, daysFrom,
  money, km, setTab, getStore, subscribeStore, toggleTheme, logoutMaster
} from './core.js';
import { openCommandPalette, exportFullJson } from './power.js';

/* ---------- Helper Tanggal & Sapaan ---------- */
function greetingText() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat Pagi';
  if (h < 15) return 'Selamat Siang';
  if (h < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function formatLongDateId() {
  return new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function formatShortId(dateStr) {
  return DATE_RE.test(dateStr || '')
    ? toDate(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
}

function dateOffsetStr(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function weekStartStr() {
  const d = new Date();
  const day = d.getDay(); // 0 = Minggu, 1 = Senin
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function tsToDateStr(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/* ---------- Kalkulasi Ringkasan Lintas Modul ---------- */
function buildUniPathSummary(s) {
  const items = s.unipath || [];
  const cfg = items.find(x => x.kind === 'config') || {};
  const examName = cfg.exam || 'UTBK - SNBT';
  const examDate = cfg.examDate || '2027-04-21';
  const campus = cfg.campus || 'S1 Akuntansi — UGM';

  const logs = items.filter(x => x.kind === 'log').sort((a, b) => (a.ts || 0) - (b.ts || 0));
  let debt = 0, totalSolved = 0;
  logs.forEach(l => {
    const t = Math.max(0, +l.target || 0);
    const d = Math.max(0, +l.doneCount || 0);
    totalSolved += d;
    debt = Math.max(0, debt + t - d);
  });

  const dLeft = DATE_RE.test(examDate) ? daysFrom(examDate) : null;
  const cdText = dLeft === null ? 'Belum diatur' : dLeft > 0 ? dLeft + ' Hari' : dLeft === 0 ? 'Hari H!' : 'Selesai';

  const journals = (s.unipath_journal || []).slice().sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0)
  );
  const latestFocus = journals.find(j => j.focus && j.focus.trim());

  return { examName, campus, cdText, debt, totalSolved, latestFocus };
}

function buildTaskRadar(s) {
  const today = todayStr();
  const tasks = s.tasks || [];
  const radar = tasks.filter(t => {
    if (t.status === 'COMPLETE') return false;
    if (t.status === 'IN_PROGRESS') return true;
    return DATE_RE.test(t.deadline || '') && t.deadline <= today;
  }).sort((a, b) => {
    const aProg = a.status === 'IN_PROGRESS' ? 0 : 1;
    const bProg = b.status === 'IN_PROGRESS' ? 0 : 1;
    if (aProg !== bProg) return aProg - bProg;
    return String(a.deadline || '9999-99-99').localeCompare(String(b.deadline || '9999-99-99'));
  });
  const activeTotal = tasks.filter(t => t.status !== 'COMPLETE').length;
  return { radar, activeTotal };
}

function buildFinanceSummary(s) {
  const weekStart = weekStartStr();
  let totalBalance = 0, weekExpense = 0;
  (s.finance || []).forEach(t => {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') totalBalance += amt;
    else if (t.type === 'expense') {
      totalBalance -= amt;
      if (t.date && t.date >= weekStart && t.category !== 'Opening balance') weekExpense += amt;
    }
  });
  return { totalBalance, weekExpense };
}

function buildRunSummary(s) {
  const weekStart = weekStartStr();
  let weekKm = 0, weekRuns = 0;
  (s.runs || []).forEach(r => {
    if (r.date && r.date >= weekStart) {
      weekKm += Number(r.distance) || 0;
      weekRuns += 1;
    }
  });
  return { weekKm, weekRuns };
}

/* ---------- Kalkulasi Activity Heatmap 90 Hari ---------- */
function buildHeatmapData(s) {
  const map = {};
  const touch = (dateStr, field, pts) => {
    if (!DATE_RE.test(dateStr || '')) return;
    if (!map[dateStr]) map[dateStr] = { score: 0, study: 0, soal: 0, journal: 0, run: 0, task: 0 };
    map[dateStr][field] += 1;
    map[dateStr].score += pts;
  };

  (s.unipath || []).forEach(item => {
    if (item.kind === 'log') {
      touch(item.date, 'study', 2);
      if (DATE_RE.test(item.date || '')) map[item.date].soal += Math.max(0, +item.doneCount || 0);
    } else if (item.kind === 'journal') {
      touch(item.date, 'journal', 1);
    }
  });

  (s.unipath_journal || []).forEach(j => touch(j.date, 'journal', 1));
  (s.runs || []).forEach(r => touch(r.date, 'run', 2));
  (s.tasks || []).forEach(t => {
    if (t.status === 'COMPLETE') {
      const d = DATE_RE.test(t.deadline || '') ? t.deadline : tsToDateStr(t.ts);
      touch(d, 'task', 1);
    }
  });

  const days = [];
  for (let i = -89; i <= 0; i++) {
    const dStr = dateOffsetStr(i);
    const info = map[dStr] || { score: 0, study: 0, soal: 0, journal: 0, run: 0, task: 0 };
    const lv = info.score === 0 ? 0 : info.score === 1 ? 1 : info.score <= 3 ? 2 : info.score <= 5 ? 3 : 4;
    const parts = [];
    if (info.study) parts.push(info.soal + ' soal (' + info.study + ' sesi)');
    if (info.journal) parts.push(info.journal + ' refleksi');
    if (info.run) parts.push(info.run + ' lari');
    if (info.task) parts.push(info.task + ' tugas selesai');
    days.push({
      date: dStr,
      lv,
      active: info.score > 0,
      tip: formatShortId(dStr) + ': ' + (parts.length ? parts.join(', ') : 'Belum ada aktivitas')
    });
  }

  const activeDays = days.filter(d => d.active).length;

  // Hitung streak aktif (hari ini atau mulai dari kemarin jika hari ini belum setor)
  let streak = 0;
  let idx = days.length - 1;
  if (!days[idx].active && idx > 0 && days[idx - 1].active) idx -= 1;
  while (idx >= 0 && days[idx].active) {
    streak += 1;
    idx -= 1;
  }

  return { days, activeDays, streak };
}

/* ---------- Render Utama Home Command Center ---------- */
export function renderHome() {
  const root = $('#home-cc');
  if (!root) return;

  const s = getStore();
  const up = buildUniPathSummary(s);
  const tr = buildTaskRadar(s);
  const fin = buildFinanceSummary(s);
  const run = buildRunSummary(s);
  const hm = buildHeatmapData(s);
  const today = todayStr();

  const radarHtml = tr.radar.length
    ? '<ul class="cc-list">' + tr.radar.slice(0, 6).map(t => {
        const isProg = t.status === 'IN_PROGRESS';
        let dueTag = '';
        if (DATE_RE.test(t.deadline || '')) {
          const n = daysFrom(t.deadline);
          const late = n < 0;
          const lbl = n < 0 ? (n === -1 ? 'Kemarin' : (-n) + 'h lewat') : n === 0 ? 'Hari ini' : formatShortId(t.deadline);
          dueTag = '<span class="cc-due' + (late ? ' late' : n === 0 ? ' today' : '') + '">' + esc(lbl) + '</span>';
        }
        return '<li class="cc-task" data-go-tab="tasks">' +
          '<span class="cc-dot ' + (isProg ? 'prog' : 'todo') + '"></span>' +
          '<span class="cc-task-title">' + esc(t.title) + '</span>' +
          dueTag +
        '</li>';
      }).join('') + '</ul>'
    : '<p class="empty">Tidak ada tugas mendesak atau sedang berjalan. Semua aman!</p>';

  root.innerHTML =
    /* 1. Header Sapaan + Utilitas Cepat */
    '<header class="cc-head">' +
      '<div class="cc-brand">' +
        '<img src="logotracksite.png" alt="TrackSite" width="46" height="46">' +
        '<div>' +
          '<h1 id="h-home">' + greetingText() + ', Master Bima</h1>' +
          '<p class="muted">' + formatLongDateId() + ' · ' + esc(up.campus) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="cc-tools">' +
        '<button type="button" class="cc-tool" data-home-act="cmd" title="Quick Command (Ctrl+K)">' + icon('search') + '<span>Cari</span><kbd>Ctrl+K</kbd></button>' +
        '<button type="button" class="cc-tool icon-only" data-home-act="theme" title="Ganti Tema">' + icon('moon') + '</button>' +
        '<button type="button" class="cc-tool icon-only" data-home-act="backup" title="Backup Data (.json)">' + icon('download') + '</button>' +
        '<button type="button" class="cc-tool icon-only danger" data-home-act="logout" title="Logout / Kunci Brankas">' + icon('logout') + '</button>' +
      '</div>' +
    '</header>' +

    /* 2. Banner Fokus Hari Ini (dari Jurnal Evaluasi UniPath) */
    '<section class="panel cc-focus" data-go-tab="unipath" aria-label="Fokus Hari Ini">' +
      '<div class="cc-focus-tag">🎯 Fokus Utama Hari Ini</div>' +
      '<p class="cc-focus-text">' +
        (up.latestFocus
          ? esc(up.latestFocus.focus) + ' <span class="muted">(' + formatShortId(up.latestFocus.date) + ')</span>'
          : 'Belum ada fokus harian. Tulis refleksi malam di UniPath untuk menetapkan target besok.') +
      '</p>' +
    '</section>' +

    /* 3. Kartu Ringkasan 4 Modul (klik untuk langsung lompat) */
    '<section class="cc-kpis" aria-label="Ringkasan Harian">' +
      '<button type="button" class="panel cc-kpi" data-go-tab="unipath">' +
        '<span class="cc-kpi-label">' + icon('compass') + '<span>' + esc(up.examName) + '</span></span>' +
        '<strong class="num">' + esc(up.cdText) + '</strong>' +
        '<span class="cc-kpi-sub ' + (up.debt > 0 ? 'neg' : 'pos') + '">' +
          (up.debt > 0 ? 'Utang belajar: ' + up.debt + ' soal' : 'Utang belajar lunas ✓') +
        '</span>' +
      '</button>' +

      '<button type="button" class="panel cc-kpi" data-go-tab="tasks">' +
        '<span class="cc-kpi-label">' + icon('grid') + '<span>Radar Tugas</span></span>' +
        '<strong class="num">' + tr.radar.length + ' Prioritas</strong>' +
        '<span class="cc-kpi-sub muted">' + tr.activeTotal + ' tugas aktif total</span>' +
      '</button>' +

      '<button type="button" class="panel cc-kpi" data-go-tab="finance">' +
        '<span class="cc-kpi-label">' + icon('cash') + '<span>Saldo Total</span></span>' +
        '<strong class="num' + (fin.totalBalance < 0 ? ' neg' : '') + '">' + money(fin.totalBalance) + '</strong>' +
        '<span class="cc-kpi-sub muted">Keluar minggu ini: ' + money(fin.weekExpense) + '</span>' +
      '</button>' +

      '<button type="button" class="panel cc-kpi" data-go-tab="runs">' +
        '<span class="cc-kpi-label">' + icon('route') + '<span>Lari Minggu Ini</span></span>' +
        '<strong class="num">' + km(run.weekKm) + ' km</strong>' +
        '<span class="cc-kpi-sub muted">' + run.weekRuns + ' sesi sejak Senin</span>' +
      '</button>' +
    '</section>' +

    /* 4. Grid Utama: Radar Tugas + Activity Heatmap 90 Hari */
    '<div class="cc-grid">' +
      '<section class="panel">' +
        '<div class="list-head">' +
          '<h2>Radar Tugas Hari Ini</h2>' +
          '<button type="button" class="btn btn-quiet cc-link-btn" data-go-tab="tasks">Buka Task →</button>' +
        '</div>' +
        radarHtml +
      '</section>' +

      '<section class="panel">' +
        '<div class="list-head">' +
          '<h2>Konsistensi 90 Hari</h2>' +
          '<span class="pill">' + hm.streak + ' hari beruntun · ' + hm.activeDays + '/90 aktif</span>' +
        '</div>' +
        '<div class="hm-grid" role="img" aria-label="Activity heatmap 90 hari terakhir">' +
          hm.days.map(d =>
            '<span class="hm-cell lv-' + d.lv + (d.date === today ? ' is-today' : '') + '" title="' + esc(d.tip) + '"></span>'
          ).join('') +
        '</div>' +
        '<div class="hm-legend">' +
          '<span class="muted">Soal, refleksi, lari & tugas selesai</span>' +
          '<span class="hm-scale"><small class="muted">Sepi</small>' +
            '<i class="hm-cell lv-0"></i><i class="hm-cell lv-1"></i><i class="hm-cell lv-2"></i><i class="hm-cell lv-3"></i><i class="hm-cell lv-4"></i>' +
          '<small class="muted">Padat</small></span>' +
        '</div>' +
      '</section>' +
    '</div>' +

    /* 5. Pintasan Cepat ke 5 Modul (UniPath di urutan pertama) */
    '<div class="home-cards" role="group" aria-label="Pintasan modul">' +
      '<button type="button" class="home-card" data-go-tab="unipath"><span class="ico">' + icon('compass') + '</span><span>UniPath</span></button>' +
      '<button type="button" class="home-card" data-go-tab="finance"><span class="ico">' + icon('cash') + '</span><span>Finance</span></button>' +
      '<button type="button" class="home-card" data-go-tab="tasks"><span class="ico">' + icon('grid') + '</span><span>Task</span></button>' +
      '<button type="button" class="home-card" data-go-tab="goals"><span class="ico">' + icon('target') + '</span><span>Goal</span></button>' +
      '<button type="button" class="home-card" data-go-tab="runs"><span class="ico">' + icon('route') + '</span><span>Daily Run</span></button>' +
    '</div>';
}

export function initHome() {
  const section = $('#tab-home');
  if (!section) return;

  section.addEventListener('click', e => {
    const actEl = e.target.closest('[data-home-act]');
    if (actEl) {
      const act = actEl.dataset.homeAct;
      if (act === 'cmd') openCommandPalette();
      else if (act === 'theme') toggleTheme();
      else if (act === 'backup') exportFullJson();
      else if (act === 'logout') logoutMaster();
      return;
    }
    const tabEl = e.target.closest('[data-go-tab]');
    if (tabEl) {
      setTab(tabEl.dataset.goTab);
      window.scrollTo({ top: 0 });
    }
  });

  subscribeStore(() => renderHome());
  renderHome();
}