/* ==========================================================================
   runs.js — Modul Daily Run (koleksi "runs" + dokumen "settings/runs")
   Filter bulanan otomatis (lembaran baru tiap bulan) + Rekap Bulan Lalu
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, pad, esc, icon, todayStr, fmtDay, km, clock, parseClock, sortByDate, fill, bindForm, toast, publishData } from './core.js';

let runItems = [];
let weeklyTargetKm = 0;
let selectedMonth = todayStr().slice(0, 7);
let paceManual = false;

/* ---------- Helper Periode Bulan & Minggu ---------- */
function formatMonthLabel(ym) {
  if (ym === 'ALL') return 'Semua Bulan';
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
}

function prevMonthStr(ym) {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return '';
  const d = new Date(y, m - 2, 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1);
}

function syncMonthOptions() {
  const sel = $('#r-month');
  if (!sel) return;
  const curMonth = todayStr().slice(0, 7);
  const set = new Set([curMonth]);
  runItems.forEach(r => {
    if (r.date && /^\d{4}-\d{2}/.test(r.date)) set.add(r.date.slice(0, 7));
  });
  const months = Array.from(set).sort().reverse();
  const options = months.map(m => [m, formatMonthLabel(m)]).concat([['ALL', 'Semua Bulan']]);
  fill(sel, options);
  if (!months.includes(selectedMonth) && selectedMonth !== 'ALL') selectedMonth = curMonth;
  sel.value = selectedMonth;
}

function weekStartStr() {
  const d = new Date();
  const day = d.getDay(); // 0 = Minggu, 1 = Senin
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/* ---------- Ringkasan Bulan Lalu ---------- */
function renderPrevRecap(currentDist) {
  const box = $('#r-prev-recap');
  if (!box) return;
  if (selectedMonth === 'ALL') {
    box.hidden = true;
    return;
  }

  const prevYm = prevMonthStr(selectedMonth);
  const prevLabel = formatMonthLabel(prevYm);
  const prevRuns = runItems.filter(r => r.date && r.date.slice(0, 7) === prevYm);
  box.hidden = false;

  if (!prevRuns.length) {
    box.innerHTML =
      '<div class="r-recap-head">' +
        '<strong>Rekap Bulan Lalu (' + esc(prevLabel) + ')</strong>' +
        '<span class="muted">Belum ada catatan lari pada ' + esc(prevLabel) + '.</span>' +
      '</div>';
    return;
  }

  const prevDist = prevRuns.reduce((s, r) => s + (Number(r.distance) || 0), 0);
  const prevTime = prevRuns.reduce((s, r) => s + (Number(r.duration) || 0), 0);
  const prevLongest = prevRuns.reduce((m, r) => Math.max(m, Number(r.distance) || 0), 0);
  const prevAvgPace = prevDist && prevTime ? clock(prevTime / prevDist) + ' /km' : '–';

  const diff = Math.round((currentDist - prevDist) * 100) / 100;
  let deltaBadge = '<span class="pill">Sama dengan bulan lalu</span>';
  if (diff > 0) deltaBadge = '<span class="pill good">+' + km(diff) + ' km vs ' + esc(prevLabel) + '</span>';
  else if (diff < 0) deltaBadge = '<span class="pill bad">' + km(diff) + ' km vs ' + esc(prevLabel) + '</span>';

  box.innerHTML =
    '<div class="r-recap-head">' +
      '<strong>Rekap Bulan Lalu (' + esc(prevLabel) + ')</strong>' +
      deltaBadge +
    '</div>' +
    '<div class="r-recap-stats">' +
      '<div class="r-recap-item"><span class="muted">Total jarak</span><strong class="num">' + km(prevDist) + ' km</strong></div>' +
      '<div class="r-recap-item"><span class="muted">Jumlah lari</span><strong class="num">' + prevRuns.length + ' sesi</strong></div>' +
      '<div class="r-recap-item"><span class="muted">Rata-rata pace</span><strong class="num">' + prevAvgPace + '</strong></div>' +
      '<div class="r-recap-item"><span class="muted">Lari terjauh</span><strong class="num">' + km(prevLongest) + ' km</strong></div>' +
    '</div>';
}

/* ---------- Target Jarak Mingguan (tetap minggu berjalan) ---------- */
function renderWeeklyGoal() {
  const start = weekStartStr();
  let weekKm = 0, weekSessions = 0;
  runItems.forEach(r => {
    if (r.date && r.date >= start) {
      weekKm += Number(r.distance) || 0;
      weekSessions += 1;
    }
  });

  const badge = $('#r-weekly-badge');
  const textEl = $('#r-weekly-text');
  const subEl = $('#r-weekly-sub');
  const bar = $('#r-weekly-bar');

  if (!(weeklyTargetKm > 0)) {
    badge.textContent = 'Belum diatur';
    badge.className = 'pill';
    textEl.textContent = km(weekKm) + ' km';
    subEl.textContent = weekSessions + ' sesi sejak Senin · Atur target di bawah';
    bar.style.width = '0%';
    bar.className = 'r-prog-fill';
    return;
  }

  const rawPct = Math.round((weekKm / weeklyTargetKm) * 100);
  const barPct = Math.min(100, rawPct);
  const reached = weekKm >= weeklyTargetKm;
  const remaining = Math.max(0, weeklyTargetKm - weekKm);

  badge.textContent = reached ? 'Tercapai ✓' : rawPct + '%';
  badge.className = 'pill' + (reached ? ' good' : '');
  textEl.textContent = km(weekKm) + ' / ' + km(weeklyTargetKm) + ' km';
  subEl.textContent = reached
    ? 'Target minggu ini lunas! (' + weekSessions + ' sesi)'
    : 'Sisa ' + km(remaining) + ' km lagi · ' + weekSessions + ' sesi sejak Senin';
  bar.style.width = barPct + '%';
  bar.className = 'r-prog-fill' + (reached ? ' done' : '');
}

/* ---------- Grafik Tren Pace (mengikuti periode terpilih) ---------- */
function renderPaceChart(periodRuns) {
  const wrap = $('#r-pace-chart');
  const bestEl = $('#r-pace-best');

  const valid = periodRuns
    .filter(r => Number(r.pace) > 0 && r.date)
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.ts || 0) - (b.ts || 0));

  if (valid.length < 2) {
    bestEl.textContent = '';
    wrap.innerHTML = '<p class="empty">Tambah minimal 2 catatan lari pada periode ini untuk melihat grafik tren pace.</p>';
    return;
  }

  const series = valid.slice(-15);
  const paces = series.map(r => Number(r.pace));
  const bestPace = Math.min(...paces);
  const avgPace = Math.round(paces.reduce((a, b) => a + b, 0) / paces.length);
  bestEl.textContent = 'Tercepat: ' + clock(bestPace) + ' /km';

  let lo = bestPace;
  let hi = Math.max(...paces);
  if (hi === lo) { lo = Math.max(0, lo - 15); hi += 15; }

  const W = 540, H = 160;
  const padL = 46, padR = 16, padT = 20, padB = 22;
  const xAt = i => (padL + i * (W - padL - padR) / (series.length - 1)).toFixed(1);
  const yAt = p => (padT + ((p - lo) / (hi - lo)) * (H - padT - padB)).toFixed(1);

  const points = series.map((r, i) => xAt(i) + ',' + yAt(Number(r.pace))).join(' ');
  const dots = series.map((r, i) => {
    const p = Number(r.pace);
    const isBest = p === bestPace;
    return '<circle class="' + (isBest ? 'best' : '') + '" cx="' + xAt(i) + '" cy="' + yAt(p) + '" r="' + (isBest ? '5' : '4') + '">' +
      '<title>' + esc(fmtDay(r.date)) + ' · ' + clock(p) + ' /km (' + km(r.distance) + ' km)</title></circle>';
  }).join('');

  wrap.innerHTML =
    '<svg viewBox="0 0 ' + W + ' ' + H + '" class="r-chart" role="img" aria-label="Grafik tren pace lari">' +
      '<line class="rc-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + padT + '" y2="' + padT + '"/>' +
      '<line class="rc-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (H - padB) + '" y2="' + (H - padB) + '"/>' +
      '<line class="rc-avg" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yAt(avgPace) + '" y2="' + yAt(avgPace) + '"/>' +
      '<text class="rc-lbl" x="' + (padL - 8) + '" y="' + (padT + 4) + '" text-anchor="end">' + clock(lo) + '</text>' +
      '<text class="rc-lbl" x="' + (padL - 8) + '" y="' + (H - padB + 4) + '" text-anchor="end">' + clock(hi) + '</text>' +
      '<text class="rc-avgt" x="' + (W - padR) + '" y="' + (Number(yAt(avgPace)) - 5) + '" text-anchor="end">Rata-rata ' + clock(avgPace) + '</text>' +
      '<polyline class="rc-ln" points="' + points + '"/>' +
      dots +
    '</svg>' +
    '<p class="muted" style="margin-top:6px;font-size:12px">Titik lebih tinggi = pace lebih cepat · Titik hijau = rekor tercepat</p>';
}

/* ---------- Kartu & Render Utama ---------- */
function runCard(r) {
  return '<article class="run">' +
    '<div class="run-head"><span>' + fmtDay(r.date) + '</span><button type="button" class="icon-btn danger" data-action="del-run" data-id="' + esc(r.id) + '" aria-label="Delete run">' + icon('x') + '</button></div>' +
    '<div class="run-dist num">' + km(r.distance) + '<small>km</small></div>' +
    '<dl><div><dt>Duration</dt><dd class="num">' + clock(r.duration) + '</dd></div><div><dt>Pace</dt><dd class="num">' + clock(r.pace) + ' /km</dd></div></dl>' +
  '</article>';
}

function renderRuns() {
  syncMonthOptions();
  const periodLabel = formatMonthLabel(selectedMonth);
  const periodRuns = (selectedMonth === 'ALL'
    ? runItems
    : runItems.filter(r => r.date && r.date.slice(0, 7) === selectedMonth)
  ).slice().sort(sortByDate);

  const dist = periodRuns.reduce((s, r) => s + (Number(r.distance) || 0), 0);
  const time = periodRuns.reduce((s, r) => s + (Number(r.duration) || 0), 0);
  const longest = periodRuns.reduce((m, r) => Math.max(m, Number(r.distance) || 0), 0);

  const stats = [
    ['Total distance (' + periodLabel + ')', km(dist) + ' km'],
    ['Runs', String(periodRuns.length)],
    ['Average pace', dist && time ? clock(time / dist) + ' /km' : 'No data yet'],
    ['Longest run', longest ? km(longest) + ' km' : 'No data yet']
  ];
  $('#r-stats').innerHTML = stats.map(s => '<div class="panel stat"><span class="label">' + esc(s[0]) + '</span><span class="value num">' + esc(s[1]) + '</span></div>').join('');
  $('#r-list-title').textContent = 'Run history (' + periodLabel + ')';
  $('#r-count').textContent = periodRuns.length ? periodRuns.length + (periodRuns.length === 1 ? ' run' : ' runs') : '';
  $('#r-list').innerHTML = periodRuns.length
    ? periodRuns.map(runCard).join('')
    : '<p class="empty-box">Belum ada catatan lari pada ' + esc(periodLabel) + '. Lembaran baru siap diisi!</p>';

  renderPrevRecap(dist);
  renderWeeklyGoal();
  renderPaceChart(periodRuns);
}

function autoPace() {
  if (paceManual) return;
  const d = parseFloat($('#r-dist').value);
  const t = parseClock($('#r-dur').value);
  $('#r-pace').value = d > 0 && t > 0 ? clock(t / d) : '';
}

async function addRun() {
  if (!$('#r-form').reportValidity()) return;
  const distance = Math.round(parseFloat($('#r-dist').value) * 100) / 100;
  if (!(distance > 0)) return toast('Enter a distance greater than 0.', 'error');
  let dur = parseClock($('#r-dur').value);
  let pace = parseClock($('#r-pace').value);
  if (Number.isNaN(dur) || Number.isNaN(pace)) return toast('Use mm:ss or h:mm:ss for duration, and m:ss for pace.', 'error');
  if (dur === null && pace === null) return toast('Enter a duration or a pace.', 'error');
  if ((dur !== null && dur <= 0) || (pace !== null && pace <= 0)) return toast('Duration and pace must be greater than 0.', 'error');
  if (pace === null) pace = Math.round(dur / distance);
  if (dur === null) dur = Math.round(pace * distance);

  const dateVal = $('#r-date').value || todayStr();
  try {
    await addDoc(collection(db, "runs"), {
      date: dateVal, distance, duration: dur, pace, ts: Date.now()
    });
    // Otomatis pindah tampilan ke bulan catatan baru jika sedang melihat bulan lain
    if (selectedMonth !== 'ALL' && dateVal.slice(0, 7) !== selectedMonth) {
      selectedMonth = dateVal.slice(0, 7);
    }
    $('#r-dist').value = '';
    $('#r-dur').value = '';
    $('#r-pace').value = '';
    paceManual = false;
    toast('Lari tercatat!');
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

async function saveWeeklyTarget() {
  if (!$('#r-target-form').reportValidity()) return;
  const target = Math.round(parseFloat($('#r-target-input').value) * 100) / 100;
  if (!(target > 0)) return toast('Masukkan target jarak lebih dari 0 km.', 'error');
  try {
    await setDoc(doc(db, "settings", "runs"), { weeklyTarget: target, ts: Date.now() }, { merge: true });
    toast('Target mingguan disimpan: ' + km(target) + ' km');
  } catch (e) {
    console.error(e);
    toast('Gagal menyimpan target mingguan', 'error');
  }
}

export function initRuns() {
  $('#r-date').value = todayStr();
  syncMonthOptions();
  $('#r-month').addEventListener('change', e => {
    selectedMonth = e.target.value;
    renderRuns();
  });
  $('#r-dist').addEventListener('input', autoPace);
  $('#r-dur').addEventListener('input', autoPace);
  $('#r-pace').addEventListener('input', e => { paceManual = e.target.value.trim() !== ''; });
  bindForm('#r-form', addRun);
  bindForm('#r-target-form', saveWeeklyTarget);

  $('#tab-runs').addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action, id = el.dataset.id;
    try {
      if (action === 'del-run') { await deleteDoc(doc(db, "runs", id)); toast('Run deleted'); }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });
}

export function startRuns() {
  onSnapshot(collection(db, "runs"), snapshot => {
    runItems = [];
    snapshot.forEach(docSnap => runItems.push({ id: docSnap.id, ...docSnap.data() }));
    publishData('runs', runItems);
    renderRuns();
  });
  onSnapshot(doc(db, "settings", "runs"), snap => {
    weeklyTargetKm = snap.exists() ? Number(snap.data().weeklyTarget) || 0 : 0;
    const inp = $('#r-target-input');
    if (inp && document.activeElement !== inp && weeklyTargetKm > 0) inp.value = weeklyTargetKm;
    renderWeeklyGoal();
  });
}