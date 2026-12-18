/* ==========================================================================
   UniPath 3.0 — ES Module (Briefing Hari Ini, Dual-Mode Schedule Board Sekolah/Rumah, SNBT Hub)
   Koleksi Firestore:
     - "unipath" (config/log/doc/tryout/link/journal lama)
     - "unipath_journal"
     - "unipath_notes/canvas"
     - "settings/unipath" (mode, checks, sessionNotes, weekStart, schedule kustom per mode)
     - "settings/unipath_curriculum" (daftar bab 7 subtes & review schedule)
     - "unipath_errors" (Error Log Journey: practice & tryout + SRS)
     - "unipath_weeks" (Arsip rekap mingguan saat Reset Pekan)
   Interface modul: initUniPath() dan startUniPath().
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc, setDoc } from "./core.js";
import { db, $, esc, icon, pad, DATE_RE, todayStr, toDate, daysFrom, toast, publishData, setTab } from './core.js';

/* ---------- Konstanta, Template Jadwal Notion & Daftar Subtes ---------- */
const SUBTESTS = [
  { code: 'PU', name: 'Penalaran Umum', short: 'Penalaran Umum' },
  { code: 'PPU', name: 'Pengetahuan & Pemahaman Umum', short: 'Pengetahuan Umum' },
  { code: 'PBM', name: 'Pemahaman Bacaan & Menulis', short: 'Bacaan & Menulis' },
  { code: 'PK', name: 'Pengetahuan Kuantitatif', short: 'Kuantitatif' },
  { code: 'LBI', name: 'Literasi B. Indonesia', short: 'Literasi Indonesia' },
  { code: 'LBE', name: 'Literasi B. Inggris', short: 'Literasi Inggris' },
  { code: 'PM', name: 'Penalaran Matematika', short: 'Penalaran Mat.' }
];
const SUBTEST_CODES = SUBTESTS.map(s => s.code);
const ERROR_TYPES = ['Conceptual', 'Reading', 'Careless', 'Time', 'Strategy'];
const ERROR_STATUSES = ['Not Understood', 'Understand but Unstable', 'Mastered'];
const CUR_STATUSES = ['Belum', 'Sedang', 'Review', 'Kuasai'];
const ROUTINE_CATS = ['Deep Work', 'Bimbel', 'Eksplorasi', 'Spiritual', 'Sekolah', 'Rutinitas'];
const TIMELINE_CATS = ['Deep Work', 'Bimbel', 'Eksplorasi'];

const DAY_NAMES_SCHOOL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_NAMES_HOLIDAY = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Senin -> Minggu/Ahad
const BIMBEL_SLOTS = [['b', 'Beforenoon'], ['n', 'Noon'], ['a', 'Afternoon']];

// [id, mulai, selesai, aktivitas, tujuan, kategori, tautan]
const routineRows = rows => rows.map(([id, start, end, task, reason, cat, link]) => ({ id, start, end, task, reason, cat, ...(link ? { link } : {}) }));

const DEFAULT_SCHEDULE = {
  school: {
    routine: routineRows([
      ['s01', '04:00', '', 'WakeUp', 'Start your day', 'Rutinitas'],
      ['s02', '04:00', '05:00', 'Pray for Shubuh', 'increase SQ', 'Spiritual'],
      ['s03', '05:00', '05:30', 'TableofDoing', 'waktukosong', 'Deep Work'],
      ['s04', '05:30', '06:00', 'Take a Bath', 'Prep for morning', 'Rutinitas'],
      ['s05', '06:00', '06:30', 'Breakfast', 'supply energon', 'Rutinitas'],
      ['s06', '06:30', '07:00', 'Pray Dhuha (1)', 'Spiritual', 'Spiritual'],
      ['s07', '07:00', '09:40', 'school 1-4', 'Academic for Knowledge', 'Sekolah'],
      ['s08', '09:40', '10:10', 'Pray Dhuha (2)', 'Spiritual', 'Spiritual'],
      ['s09', '10:10', '12:50', 'school 5-8', 'Academic for Knowledge', 'Sekolah'],
      ['s10', '12:50', '13:30', 'Sholat Dhuhur', 'increase SQ', 'Spiritual'],
      ['s11', '13:30', '14:00', 'Lunch', 'supply energon', 'Rutinitas'],
      ['s12', '14:00', '15:00', 'BimbelTime!', 'waktukosong', 'Bimbel'],
      ['s13', '15:00', '15:30', 'Pray Ashar', 'increase SQ', 'Spiritual'],
      ['s14', '15:30', '16:00', 'Take a Bath', 'prep for night', 'Rutinitas'],
      ['s15', '16:00', '16:30', 'BimbelTime!', 'whatever', 'Bimbel'],
      ['s16', '16:30', '17:30', 'Worship', 'Spiritual', 'Spiritual'],
      ['s17', '17:30', '18:00', 'Pray for Maghrib', 'increase SQ', 'Spiritual'],
      ['s18', '18:00', '18:30', 'Dinner', 'supply energon', 'Rutinitas'],
      ['s19', '18:30', '20:00', 'Ngaji', 'Learn in Islam', 'Spiritual'],
      ['s20', '20:00', '20:45', 'Pray for Isya', 'increase SQ', 'Spiritual'],
      ['s21', '20:45', '21:00', 'Journaling', 'Refleksion this day', 'Eksplorasi', 'journal'],
      ['s22', '21:00', '03:00', 'Sleeping well', 'Human Recovery', 'Rutinitas'],
      ['s23', '03:00', '04:00', 'Deep Work SNBT', 'Latihan Soal utama', 'Deep Work']
    ]),
    // b = Beforenoon, n = Noon, a = Afternoon
    bimbel: { 1: { a: 'RuangGuru' }, 2: { a: 'RuangGuru' }, 3: { b: 'RuangGuru' }, 4: { b: 'RuangGuru' }, 5: {}, 6: {}, 0: { n: 'Bahasa Inggris' } },
    doing: {
      1: { morning: 'PK', topic: 'PPU' }, 2: { morning: 'Jogging', topic: 'PK' }, 3: { morning: 'Jogging', topic: 'PU' },
      4: { morning: 'PU', topic: 'TRYOUT mini' }, 5: { morning: 'Jogging', topic: 'LBI & LBE' }, 6: { morning: 'PM', topic: 'PM' },
      0: { morning: 'Random', topic: 'PBM (mix)' }
    }
  },
  holiday: {
    routine: routineRows([
      ['h01', '04:00', '05:00', 'Sholat Shubuh', 'Spiritual', 'Spiritual'],
      ['h02', '05:00', '06:00', 'Reading Hour', 'Menambah insight', 'Eksplorasi'],
      ['h03', '06:00', '08:00', 'Bersih-bersih rumah', 'Home sweet Home', 'Rutinitas'],
      ['h04', '08:00', '10:00', 'whatever do you want', 'Fleksibel', 'Rutinitas'],
      ['h05', '10:00', '12:00', 'Istirahat, mandi, makan', 'Recovery', 'Rutinitas'],
      ['h06', '12:00', '12:30', 'Sholat Dhuhur', 'Spiritual', 'Spiritual'],
      ['h07', '12:30', '15:00', 'SNBT Deep Work Session', 'Fokus Utama', 'Deep Work'],
      ['h08', '15:00', '15:30', 'Sholat Ashar', 'Spiritual', 'Spiritual'],
      ['h09', '15:30', '17:30', 'SNBT Deep Work Session', 'Fokus Utama', 'Deep Work'],
      ['h10', '17:30', '18:00', 'Maghrib', 'Spiritual', 'Spiritual'],
      ['h11', '18:00', '19:00', 'Praying / Worship', 'Spiritual', 'Spiritual'],
      ['h12', '19:00', '19:30', "Sholat Isya'", 'Spiritual', 'Spiritual'],
      ['h13', '19:30', '21:00', 'Eksplorasi minat & Karir', 'Eksplorasi', 'Eksplorasi'],
      ['h14', '21:00', '22:00', 'Evaluasi Harian', 'Review', 'Eksplorasi', 'journal']
    ]),
    rotation: {
      1: { sun: 'PU', moon: 'Accounting' }, 2: { sun: 'LBI', moon: 'Tax' }, 3: { sun: 'LBE', moon: 'Business' },
      4: { sun: 'PK', moon: 'Management' }, 5: { sun: 'PM', moon: 'Publik Policy' },
      6: { sun: 'Try Out bro', moon: 'Communication Science & Debate' }, 0: { sun: 'PPU & PBM', moon: 'Reflection and Journaling' }
    }
  }
};

/* ---------- State & helper lokal modul ---------- */
const uniData = {
  items: [],
  journalEntries: [],
  settings: defaultSettings(),
  curriculum: [],
  errors: [],
  weeks: []
};
const uiState = {
  activeCurSub: 'ALL',
  errKindFilter: 'all',
  errShowMastered: false,
  errDueOnly: false,
  editMode: false,
  scheduleDraft: null,
  lastDay: todayStr()
};
const noteEditor = { blocks: [], dirty: false, saveTimer: null };
let slashMenu = null;
let liveTimer = null;

function defaultSettings() {
  return {
    mode: 'school',
    checkDate: '',
    weekStart: currentWeekStart(),
    routineChecks: { school: {}, holiday: {} },
    weeklyChecks: { school: {}, holiday: {} },
    sessionNotes: { school: {}, holiday: {} },
    microChecks: [false, false, false],
    schedule: { school: null, holiday: null }
  };
}

const collectionRef = name => collection(db, name);
const itemsOfKind = kind => uniData.items.filter(item => item.kind === kind);
const byCreatedAt = (a, b) => (a.ts || 0) - (b.ts || 0);
const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0);
const formatDateId = dateStr => DATE_RE.test(dateStr || '') ? toDate(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const readValue = elementId => ($('#' + elementId)?.value || '').trim();
const isFormValid = formSelector => $(formSelector).reportValidity();
const safeUrl = url => /^https?:\/\//i.test(String(url || '')) ? url : '#';
const cloneJson = value => JSON.parse(JSON.stringify(value));
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const deleteButton = (collectionName, id) =>
  '<button type="button" class="icon-btn danger" data-up="del" data-col="' + collectionName + '" data-id="' + esc(id) + '" aria-label="Hapus">' + icon('x') + '</button>';
const snapshotToList = snapshot => { const list = []; snapshot.forEach(d => list.push({ id: d.id, ...d.data() })); return list; };

function addDays(dateStr, n) {
  const d = DATE_RE.test(dateStr || '') ? toDate(dateStr) : toDate(todayStr());
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function currentWeekStart(dateStr = todayStr()) {
  const d = DATE_RE.test(dateStr) ? toDate(dateStr) : toDate(todayStr());
  const diff = d.getDay() === 0 ? -6 : 1 - d.getDay();
  d.setDate(d.getDate() + diff);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function parseClockMin(str) {
  const parts = String(str || '').split(':').map(Number);
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

// Akurat lintas tengah malam (21:00–03:00, 23:30–00:30). Blok tanpa jam selesai = penanda titik, bukan "Sekarang".
function isRoutineNow(start, end) {
  if (!start || !end) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const s = parseClockMin(start), e = parseClockMin(end);
  if (s === e) return false;
  return s < e ? (cur >= s && cur < e) : (cur >= s || cur < e);
}

function durationMinutes(start, end) {
  if (!start || !end) return null;
  return (parseClockMin(end) - parseClockMin(start) + 1440) % 1440 || null;
}

function runFirestoreAction(action, errorMessage) {
  return Promise.resolve().then(action).catch(error => {
    console.error(error);
    toast(errorMessage || 'Gagal menyimpan ke Cloud', 'error');
  });
}

function sanitizeSchedule(raw, mode) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.routine)) return null;
  const base = DEFAULT_SCHEDULE[mode];
  const routine = raw.routine.map((row, i) => ({
    id: String(row.id || 'r' + i), start: String(row.start || ''), end: String(row.end || ''),
    task: String(row.task || ''), reason: String(row.reason || ''),
    cat: ROUTINE_CATS.includes(row.cat) ? row.cat : 'Rutinitas',
    ...(row.link === 'journal' ? { link: 'journal' } : {})
  }));
  return mode === 'school'
    ? { routine, bimbel: { ...base.bimbel, ...(raw.bimbel || {}) }, doing: { ...base.doing, ...(raw.doing || {}) } }
    : { routine, rotation: { ...base.rotation, ...(raw.rotation || {}) } };
}

function normalizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  return {
    mode: raw.mode === 'holiday' ? 'holiday' : 'school',
    checkDate: raw.checkDate || '',
    weekStart: raw.weekStart || base.weekStart,
    routineChecks: { school: { ...(raw.routineChecks?.school || {}) }, holiday: { ...(raw.routineChecks?.holiday || {}) } },
    weeklyChecks: { school: { ...(raw.weeklyChecks?.school || {}) }, holiday: { ...(raw.weeklyChecks?.holiday || {}) } },
    sessionNotes: { school: { ...(raw.sessionNotes?.school || {}) }, holiday: { ...(raw.sessionNotes?.holiday || {}) } },
    microChecks: Array.isArray(raw.microChecks) ? raw.microChecks : base.microChecks, // dipertahankan agar data lama tidak hilang
    schedule: { school: sanitizeSchedule(raw.schedule?.school, 'school'), holiday: sanitizeSchedule(raw.schedule?.holiday, 'holiday') }
  };
}

// Reset harian dilakukan secara visual dulu (0 silent write ke Firestore)
function getEffectiveRoutineChecks(mode) {
  return uniData.settings.checkDate === todayStr() ? { ...(uniData.settings.routineChecks[mode] || {}) } : {};
}

const getSavedSchedule = mode => uniData.settings.schedule?.[mode] || DEFAULT_SCHEDULE[mode];
const getSchedule = mode => (uiState.editMode && uiState.scheduleDraft ? uiState.scheduleDraft[mode] : getSavedSchedule(mode));

function saveSettings(next) {
  const payload = { ...next, ts: Date.now() };
  return runFirestoreAction(() => setDoc(doc(db, 'settings', 'unipath'), payload));
}

function saveCurriculum(items) {
  return runFirestoreAction(() => setDoc(doc(db, 'settings', 'unipath_curriculum'), { items, ts: Date.now() }));
}

function getConfig() {
  const saved = itemsOfKind('config')[0] || {};
  return {
    id: saved.id || null,
    campus: saved.campus || 'S1 Akuntansi — UGM',
    exam: saved.exam || 'UTBK - SNBT',
    examDate: saved.examDate || '2027-04-21',
    why: saved.why || 'Menjadi ahli akuntansi & keuangan yang membanggakan serta bermanfaat luas.',
    targetScore: Number(saved.targetScore) || 0
  };
}

function calculateDebt() {
  const logs = itemsOfKind('log').sort(byCreatedAt);
  let debt = 0, totalSolved = 0;
  logs.forEach(log => {
    const target = Math.max(0, +log.target || 0), solved = Math.max(0, +log.doneCount || 0);
    totalSolved += solved;
    debt = Math.max(0, debt + target - solved);
  });
  return { debt, totalSolved, logs };
}

function getDueItems() {
  const today = todayStr();
  const dueErrors = uniData.errors.filter(e => e.status !== 'Mastered' && DATE_RE.test(e.nextReviewDate || '') && e.nextReviewDate <= today);
  const dueCur = uniData.curriculum.filter(c => c.status === 'Review' && DATE_RE.test(c.nextReviewDate || '') && c.nextReviewDate <= today);
  return { dueErrors, dueCur, total: dueErrors.length + dueCur.length };
}

/* ==========================================================================
   BLOK 1 — Header, Config, Target Gap & Peta Progres
   ========================================================================== */
function renderHeader(config, debtSummary, docs, journalEntries) {
  const docsDone = docs.filter(d => d.done).length;
  $('#up-campus-display').textContent = 'Target: ' + config.campus;
  $('#up-why-display').textContent = '"' + config.why + '"';
  [['campus', config.campus], ['exam', config.exam], ['date', config.examDate], ['why', config.why], ['score', config.targetScore || '']].forEach(([field, value]) => {
    const input = $('#up-cfg-' + field);
    if (input && document.activeElement !== input) input.value = value;
  });

  const progressPct = Math.min(100, Math.round(
    (docs.length ? docsDone / docs.length : 0) * 35 +
    Math.min(1, debtSummary.totalSolved / 200) * 45 +
    Math.min(1, journalEntries.length / 7) * 20));
  $('#up-progress-fill').style.width = progressPct + '%';
  $('#up-hiker-pin').style.left = progressPct + '%';
  $('#up-hiker-pin').textContent = (progressPct >= 100 ? '🏛️ ' : '🎒 ') + progressPct + '%';
  $('#up-rank-badge').textContent =
    progressPct >= 90 ? 'Level 4: Penakluk Gerbang Kampus' :
    progressPct >= 60 ? 'Level 3: Bantara Pejuang UTBK' :
    progressPct >= 25 ? 'Level 2: Pendaki Konsisten' : 'Level 1: Calon Petualang';

  const checkpoints = [
    ['Start: Pos Persiapan', 'Niat & Target Kampus', 0],
    ['Pos 1: Administrasi', docsDone + '/' + docs.length + ' Berkas Siap', 25],
    ['Pos 2: Kemah Latihan', debtSummary.totalSolved + ' Soal Tuntas', 60],
    ['Finish: Gerbang Kampus', config.campus, 95]
  ];
  $('#up-map-nodes').innerHTML = checkpoints.map(([label, sub, min]) =>
    '<div class="up-node' + (progressPct >= min ? ' reached' : '') + '"><strong>' + (progressPct >= min ? '✓ ' : '○ ') + esc(label) + '</strong><span>' + esc(sub) + '</span></div>').join('');

  const tryouts = itemsOfKind('tryout').filter(t => isFinite(t.score) && +t.score > 0);
  const avgScore = tryouts.length ? Math.round(tryouts.reduce((a, b) => a + (+b.score), 0) / tryouts.length) : null;
  const targetGapText = config.targetScore
    ? (avgScore === null ? 'Target ' + config.targetScore : (avgScore >= config.targetScore ? 'Aman (+' + (avgScore - config.targetScore) + ')' : avgScore + '/' + config.targetScore + ' (' + (avgScore - config.targetScore) + ')'))
    : (avgScore === null ? 'Atur Target' : 'Rata-rata ' + avgScore);

  const daysLeft = DATE_RE.test(config.examDate) ? daysFrom(config.examDate) : null;
  const topStats = [
    ['Countdown ' + config.exam, daysLeft === null ? 'Belum diatur' : daysLeft > 0 ? daysLeft + ' Hari Lagi' : daysLeft === 0 ? 'Hari H Ujian!' : 'Selesai'],
    ['Target Gap Tryout', targetGapText],
    ['Total Soal Selesai', debtSummary.totalSolved + ' Soal'],
    ['Utang Belajar Terkunci', debtSummary.debt + ' Soal']
  ];
  $('#up-top-stats').innerHTML = topStats.map(([label, value]) =>
    '<div class="panel stat"><span class="label">' + esc(label) + '</span><span class="value num">' + esc(value) + '</span></div>').join('');
}

function saveConfig() {
  if (!isFormValid('#up-cfg-form')) return;
  const existing = itemsOfKind('config')[0];
  const payload = {
    kind: 'config', campus: readValue('up-cfg-campus'), exam: readValue('up-cfg-exam'), examDate: readValue('up-cfg-date'),
    why: readValue('up-cfg-why'), targetScore: Number(readValue('up-cfg-score')) || 0, ts: Date.now()
  };
  return runFirestoreAction(() =>
    (existing ? updateDoc(doc(db, 'unipath', existing.id), payload) : addDoc(collectionRef('unipath'), payload))
      .then(() => toast('Target UniPath diperbarui!')));
}

/* ==========================================================================
   BLOK 2 — Briefing Hari Ini & Dual-Mode Schedule Board (Sekolah / Rumah, editable)
   ========================================================================== */
const MODE_LABEL = { school: 'Sekolah', holiday: 'Rumah' };

function applyModeTheme() {
  $('#tab-unipath').dataset.upMode = uniData.settings.mode;
}

// Kode subtes dari teks sel ("PK", "LBI & LBE", "PBM (mix)") — selain itu pill netral.
function subtestOf(text) {
  const first = String(text || '').trim().split(/[^A-Za-z]+/)[0].toUpperCase();
  return SUBTEST_CODES.includes(first) ? first : '';
}

function pillHtml(label, attrs = '') {
  const code = subtestOf(label);
  return '<span class="up-sp"' + (code ? ' data-sub="' + code + '"' : '') + attrs + '>' + esc(label) + '</span>';
}

// Fokus wajib hari ini = isi sel rotasi (Morning/Topic atau Sun/Moon), dipecah per "&".
function focusPills(mode, day) {
  const schedule = getSchedule(mode);
  const cells = mode === 'school'
    ? [schedule.doing[day]?.morning, schedule.doing[day]?.topic]
    : [schedule.rotation[day]?.sun, schedule.rotation[day]?.moon];
  const seen = new Set(), pills = [];
  cells.forEach(text => String(text || '').split(/\s*&\s*/).map(part => part.trim()).filter(Boolean).forEach(part => {
    if (seen.has(part.toLowerCase())) return;
    seen.add(part.toLowerCase());
    pills.push({ label: part, code: subtestOf(part) });
  }));
  return pills;
}

function sessionTopic(row, mode, day, pills, rincian) {
  if (row.cat === 'Bimbel') {
    const slots = getSchedule(mode).bimbel?.[day] || {};
    const text = BIMBEL_SLOTS.filter(([key]) => slots[key]).map(([key, label]) => slots[key] + ' (' + label + ')').join(', ');
    return text || 'Tidak ada bimbel hari ini';
  }
  if (row.cat === 'Deep Work') return rincian || pills.map(p => p.label).join(' • ') || row.reason;
  return row.reason || '';
}

function motivationLine(sessionCount, totalMinutes) {
  const config = getConfig();
  const scores = itemsOfKind('tryout').filter(t => isFinite(t.score) && +t.score > 0).map(t => +t.score);
  if (config.targetScore && scores.length) {
    const average = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const gap = config.targetScore - average;
    return gap > 0
      ? 'Rata-rata TO ' + average + ' — tinggal ' + gap + ' poin menuju ' + config.targetScore + '. Cicil lewat ' + sessionCount + ' sesi hari ini.'
      : 'Rata-rata TO ' + average + ' sudah di atas target ' + config.targetScore + '. Jaga ritme!';
  }
  return sessionCount
    ? sessionCount + ' sesi fokus hari ini · total ' + totalMinutes + ' menit. Selesaikan satu per satu.'
    : 'Tidak ada sesi fokus terjadwal — pakai hari ini untuk review.';
}

function renderTodayStrip() {
  const el = $('#up-today-strip');
  if (!el) return;
  applyModeTheme();
  const { mode } = uniData.settings;
  const today = new Date(), day = today.getDay();
  const pills = focusPills(mode, day);
  const rincian = uniData.settings.sessionNotes[mode]?.['d' + day] || '';
  const sessions = getSchedule(mode).routine.filter(row => TIMELINE_CATS.includes(row.cat));
  const totalMinutes = sessions.reduce((sum, row) => sum + (durationMinutes(row.start, row.end) || 0), 0);
  const due = getDueItems();
  const suggestions = uniData.curriculum
    .filter(c => pills.some(p => p.code === c.sub) && (c.status === 'Belum' || c.status === 'Sedang')).slice(0, 2);
  const isRunDay = pills.some(p => /jogging/i.test(p.label));

  const sessionCards = sessions.map(row => {
    const minutes = durationMinutes(row.start, row.end);
    return '<div class="up-tl-card' + (isRoutineNow(row.start, row.end) ? ' is-now' : '') + '" data-cat="' + slug(row.cat) + '" data-rstart="' + esc(row.start) + '" data-rend="' + esc(row.end) + '">' +
      '<span class="up-tl-time num">' + esc(row.start) + (row.end ? '–' + esc(row.end) : '') + (minutes ? '<small>' + minutes + ' mnt</small>' : '') + '</span>' +
      '<b>' + esc(row.task) + '</b><span class="muted">' + esc(sessionTopic(row, mode, day, pills, rincian)) + '</span></div>';
  }).join('');

  el.innerHTML =
    '<div class="up-hero-top">' +
      '<div class="up-hero-title">' +
        '<span class="up-mode-badge">' + MODE_LABEL[mode] + '</span>' +
        '<h2>' + esc(today.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + '</h2>' +
        '<p>' + esc(motivationLine(sessions.length, totalMinutes)) + '</p>' +
      '</div>' +
      '<div class="up-hero-actions">' +
        (isRunDay ? '<button type="button" class="up-chip-btn" data-up="go-runs">🏃 Daily Run</button>' : '') +
        '<button type="button" class="up-chip-btn" data-up="tab" data-uptab="journal">🌙 Jurnal</button>' +
        (due.total > 0 ? '<button type="button" class="up-chip-btn is-due" data-up="jump-due">⏰ Waktunya Review (' + due.total + ')</button>' : '') +
      '</div>' +
    '</div>' +
    '<div class="up-hero-body">' +
      '<div class="up-hero-focus">' +
        '<span class="up-eyebrow">Fokus Utama Hari Ini</span>' +
        '<div class="up-pills">' + (pills.length ? pills.map(p => pillHtml(p.label)).join('') : '<span class="muted">Belum ada rotasi untuk hari ini</span>') + '</div>' +
        '<p class="up-rincian">' + (rincian ? esc(rincian) : '<span class="muted">Belum ada rincian materi. Isi di tabel jadwal atau pilih saran bab.</span>') + '</p>' +
        (suggestions.length
          ? '<div class="up-sugg-row">' + suggestions.map(c =>
            '<button type="button" class="up-sugg-chip" data-sub="' + c.sub + '" data-up="pick-topic" data-topic="' + esc(c.sub + ' — ' + c.title) + '">+ ' + esc(c.sub + ': ' + c.title) + '</button>').join('') + '</div>'
          : '') +
      '</div>' +
      '<div class="up-hero-tl">' +
        '<span class="up-eyebrow">Sesi Belajar Hari Ini</span>' +
        (sessionCards ? '<div class="up-tl-grid">' + sessionCards + '</div>' : '<p class="muted">Belum ada blok Deep Work / Bimbel / Eksplorasi di jadwal.</p>') +
      '</div>' +
    '</div>';
}

/* --- Papan jadwal: builder per tabel --- */
const editInput = (table, attrs, value, type = 'text') =>
  '<input class="up-in" type="' + type + '" data-up-ed="' + table + '" ' + attrs + ' value="' + esc(value || '') + '"' + (type === 'text' ? ' maxlength="60"' : '') + '>';
const dayCell = (dayName, isToday) => '<div class="up-t-day"><b>' + dayName + '</b>' + (isToday ? '<span class="up-today-dot">Hari Ini</span>' : '') + '</div>';
const plainCell = value => value ? esc(value) : '<span class="muted">—</span>';

function routineCardHtml(schedule, checks, editing) {
  const done = schedule.routine.filter(row => checks[row.id]).length;
  const head = '<div class="up-card-head"><strong>Daily Routine</strong>' +
    (editing ? '<span class="muted">' + schedule.routine.length + ' baris</span>' : '<span class="pill">' + done + ' / ' + schedule.routine.length + ' hari ini</span>') + '</div>';
  if (editing) {
    return '<section class="up-card">' + head + '<div class="up-rows">' + schedule.routine.map((row, i) => {
      const field = (name, type, label) => editInput('routine', 'data-i="' + i + '" data-f="' + name + '" aria-label="' + label + '"', row[name], type);
      return '<div class="up-r-row is-edit" data-cat="' + slug(row.cat) + '">' + field('start', 'time', 'Jam mulai') + field('end', 'time', 'Jam selesai') +
        field('task', 'text', 'Aktivitas') + field('reason', 'text', 'Tujuan') +
        '<select class="up-in" data-up-ed="routine" data-i="' + i + '" data-f="cat" aria-label="Kategori">' +
          ROUTINE_CATS.map(cat => '<option' + (row.cat === cat ? ' selected' : '') + '>' + cat + '</option>').join('') + '</select>' +
        '<button type="button" class="icon-btn danger" data-up="row-del" data-i="' + i + '" aria-label="Hapus baris">' + icon('x') + '</button></div>';
    }).join('') + '</div><button type="button" class="btn btn-quiet up-tool-btn up-add-row" data-up="row-add">+ Tambah Baris</button></section>';
  }
  return '<section class="up-card">' + head + '<div class="up-t-head up-r-head"><span></span><span>Jam</span><span>Aktivitas</span><span>Tujuan</span></div><div class="up-rows">' +
    schedule.routine.map(row => {
      const checked = !!checks[row.id], now = isRoutineNow(row.start, row.end);
      return '<div class="up-r-row' + (now ? ' is-now' : '') + (checked ? ' done' : '') + '" data-cat="' + slug(row.cat) + '" data-rstart="' + esc(row.start) + '" data-rend="' + esc(row.end) + '">' +
        '<button type="button" class="up-chk up-r-chk' + (checked ? ' on' : '') + '" data-up="rchk" data-rid="' + esc(row.id) + '" aria-pressed="' + checked + '" aria-label="Centang ' + esc(row.task) + '">' + icon('check') + '</button>' +
        '<span class="up-r-time num">' + esc(row.start) + (row.end ? '–' + esc(row.end) : '') + '</span>' +
        '<span class="up-r-task"><b>' + esc(row.task) + '</b>' + (now ? '<span class="up-now-badge">Sekarang</span>' : '') +
          (row.link === 'journal' ? '<button type="button" class="up-inline-link" data-up="tab" data-uptab="journal">Buka →</button>' : '') + '</span>' +
        '<span class="up-r-why muted">' + esc(row.reason) + '</span></div>';
    }).join('') + '</div></section>';
}

// Satu kartu tabel generik: kolom, baris per hari. cells(d) -> array HTML sel setelah kolom hari.
function tableCardHtml(title, cls, headings, cellsOf, extraHead = '') {
  return '<section class="up-card"><div class="up-card-head"><strong>' + title + '</strong>' + extraHead + '</div>' +
    '<div class="up-scroll"><div class="up-t ' + cls + '"><div class="up-t-head">' + headings.map(h => '<span>' + h + '</span>').join('') + '</div><div class="up-rows">' +
    DAY_ORDER.map(d => '<div class="up-t-row' + (d === new Date().getDay() ? ' is-today' : '') + '">' + cellsOf(d).join('') + '</div>').join('') +
    '</div></div></div></section>';
}

function renderScheduleBoard() {
  const board = $('#up-schedule-board');
  if (!board) return;
  if (board.contains(document.activeElement) && document.activeElement.matches('input, select')) return;
  applyModeTheme();

  const { mode } = uniData.settings, isSchool = mode === 'school', editing = uiState.editMode;
  const schedule = getSchedule(mode);
  const checks = getEffectiveRoutineChecks(mode);
  const weekly = uniData.settings.weeklyChecks[mode] || {};
  const notes = uniData.settings.sessionNotes[mode] || {};
  const todayIdx = new Date().getDay();
  const dayName = d => (isSchool ? DAY_NAMES_SCHOOL : DAY_NAMES_HOLIDAY)[d];
  const noteInput = d => '<input class="up-in up-note-in" type="text" data-up-slot-note="d' + d + '" maxlength="160" placeholder="Rincian materi ' + dayName(d) + '..." value="' + esc(notes['d' + d] || '') + '" aria-label="Rincian materi ' + dayName(d) + '">';
  const toggle = (text, key) => text ? '<button type="button" class="up-sp up-toggle' + (weekly[key] ? ' on' : '') + '"' + (subtestOf(text) ? ' data-sub="' + subtestOf(text) + '"' : '') + ' data-up="wtog" data-key="' + key + '" aria-pressed="' + !!weekly[key] + '">' + esc(text) + '</button>' : '<span class="muted">—</span>';
  const cell = (table, d, field, value) => editing ? editInput(table, 'data-d="' + d + '" data-f="' + field + '" aria-label="' + dayName(d) + ' ' + field + '"', value) : plainCell(value);
  const toggleOrEdit = (table, d, field, value, key) => editing ? cell(table, d, field, value) : toggle(value, key);

  let weeklyDone = 0;
  DAY_ORDER.forEach(d => { if (weekly['d' + d + '_a']) weeklyDone++; if (weekly['d' + d + '_b']) weeklyDone++; });
  const weeklyPill = '<span class="pill">' + weeklyDone + ' / 14 sesi</span>';

  let sideHtml;
  if (isSchool) {
    sideHtml =
      tableCardHtml('BimbelTime!', 'up-t-bimbel', ['Day', 'Beforenoon', 'Noon', 'Afternoon'],
        d => [dayCell(dayName(d), d === todayIdx)].concat(BIMBEL_SLOTS.map(([key]) => '<div>' + cell('bimbel', d, key, schedule.bimbel?.[d]?.[key]) + '</div>'))) +
      tableCardHtml('TableofDoing', 'up-t-doing', ['Day', 'Morning', 'Topic', 'Rincian Materi'],
        d => [dayCell(dayName(d), d === todayIdx),
          '<div>' + toggleOrEdit('doing', d, 'morning', schedule.doing?.[d]?.morning, 'd' + d + '_a') + '</div>',
          '<div>' + toggleOrEdit('doing', d, 'topic', schedule.doing?.[d]?.topic, 'd' + d + '_b') + '</div>',
          '<div>' + noteInput(d) + '</div>'], weeklyPill);
  } else {
    sideHtml = tableCardHtml('All-Day Rotation', 'up-t-rotation', ['Hari', '☀️ Sun (SNBT)', '🌙 Moon (Karir)', 'Rincian Materi'],
      d => [dayCell(dayName(d), d === todayIdx),
        '<div>' + toggleOrEdit('rotation', d, 'sun', schedule.rotation?.[d]?.sun, 'd' + d + '_a') + '</div>',
        '<div>' + toggleOrEdit('rotation', d, 'moon', schedule.rotation?.[d]?.moon, 'd' + d + '_b') + '</div>',
        '<div>' + noteInput(d) + '</div>'], weeklyPill);
  }

  $('#up-sched-title').textContent = isSchool ? 'Road TO UGM — Mode Sekolah' : 'Schedule at Home — Mode Rumah';
  $('#up-sched-sub').textContent = isSchool
    ? 'Rutinitas harian + rotasi BimbelTime! & TableofDoing. Ketuk pill subtes untuk menandai sesi selesai.'
    : 'Dua sesi Deep Work SNBT & Eksplorasi Karir malam. Ketuk pill Sun / Moon untuk menandai selesai.';
  document.querySelectorAll('#tab-unipath [data-up="mode"]').forEach(btn => {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const editBtn = $('#up-edit-btn');
  editBtn.textContent = editing ? 'Selesai Edit' : 'Edit Jadwal';
  editBtn.setAttribute('aria-pressed', editing ? 'true' : 'false');
  $('#up-edit-tools').hidden = !editing;

  board.innerHTML = '<div class="up-board-grid' + (editing ? ' is-edit' : '') + '">' + routineCardHtml(schedule, checks, editing) + '<div class="up-board-side">' + sideHtml + '</div></div>';
}

// Sorotan "Sekarang" pasif (tanpa timer/notifikasi): cek ulang tiap menit & saat tanggal berganti.
function updateLiveHighlight() {
  if (uiState.lastDay !== todayStr()) {
    uiState.lastDay = todayStr();
    renderTodayStrip();
    renderScheduleBoard();
    return;
  }
  document.querySelectorAll('#tab-unipath [data-rstart]').forEach(node => {
    const active = isRoutineNow(node.dataset.rstart, node.dataset.rend);
    node.classList.toggle('is-now', active);
    const host = node.querySelector('.up-r-task');
    if (!host) return;
    let badge = host.querySelector('.up-now-badge');
    if (active && !badge) {
      badge = document.createElement('span');
      badge.className = 'up-now-badge';
      badge.textContent = 'Sekarang';
      host.appendChild(badge);
    } else if (!active && badge) badge.remove();
  });
}

/* --- Mode Edit Jadwal --- */
function setEditMode(on) {
  uiState.editMode = on;
  uiState.scheduleDraft = on ? { school: cloneJson(getSavedSchedule('school')), holiday: cloneJson(getSavedSchedule('holiday')) } : null;
  renderTodayStrip();
  renderScheduleBoard();
}

// Setiap ketikan langsung masuk draft & menyinkronkan Briefing Hari Ini (tanpa render ulang papan agar fokus tidak hilang).
function applyScheduleEdit(input) {
  const schedule = uiState.scheduleDraft?.[uniData.settings.mode];
  if (!schedule) return;
  const { upEd: table, f: field, i, d } = input.dataset;
  if (table === 'routine') schedule.routine[+i][field] = input.value;
  else { schedule[table][d] = schedule[table][d] || {}; schedule[table][d][field] = input.value; }
  renderTodayStrip();
}

function saveScheduleDraft() {
  const mode = uniData.settings.mode, next = normalizeSettings(uniData.settings);
  next.schedule[mode] = sanitizeSchedule(cloneJson(uiState.scheduleDraft[mode]), mode);
  return saveSettings(next).then(() => { toast('Jadwal ' + MODE_LABEL[mode] + ' disimpan'); setEditMode(false); });
}

function resetScheduleToDefault() {
  const mode = uniData.settings.mode, next = normalizeSettings(uniData.settings);
  next.schedule[mode] = null;
  return saveSettings(next).then(() => {
    uiState.scheduleDraft[mode] = cloneJson(DEFAULT_SCHEDULE[mode]);
    toast('Jadwal ' + MODE_LABEL[mode] + ' dikembalikan ke template bawaan');
    renderTodayStrip();
    renderScheduleBoard();
  });
}

function resetWeek() {
  const mode = uniData.settings.mode;
  const wChecks = uniData.settings.weeklyChecks[mode] || {};
  let weeklyDone = 0;
  DAY_ORDER.forEach(d => {
    if (wChecks['d' + d + '_a']) weeklyDone++;
    if (wChecks['d' + d + '_b']) weeklyDone++;
  });
  const ws = uniData.settings.weekStart || currentWeekStart();
  const today = todayStr();
  const masteredThisWeek = uniData.errors.filter(e => e.status === 'Mastered' && (e.masteredAt ? e.masteredAt >= ws : false)).length;
  const weekTryouts = itemsOfKind('tryout').filter(t => t.date >= ws && isFinite(t.score) && +t.score > 0);
  const tryoutAvg = weekTryouts.length ? Math.round(weekTryouts.reduce((a, b) => a + (+b.score), 0) / weekTryouts.length) : null;
  const studySolved = itemsOfKind('log').filter(l => l.date >= ws).reduce((a, b) => a + Math.max(0, +b.doneCount || 0), 0);

  const archivePayload = {
    weekStart: ws,
    weekEnd: today,
    mode,
    weeklyDone,
    weeklyTotal: 14,
    masteredErrors: masteredThisWeek,
    tryoutAvg,
    studySolved,
    ts: Date.now()
  };

  const nextSettings = normalizeSettings(uniData.settings);
  nextSettings.weeklyChecks[mode] = {};
  nextSettings.routineChecks[mode] = {};
  nextSettings.weekStart = currentWeekStart();
  nextSettings.checkDate = today;

  return runFirestoreAction(() =>
    Promise.all([
      addDoc(collectionRef('unipath_weeks'), archivePayload),
      setDoc(doc(db, 'settings', 'unipath'), { ...nextSettings, ts: Date.now() })
    ]).then(() => toast('Pekan diarsipkan & centang direset!')));
}

function renderWeeks() {
  const list = uniData.weeks.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  $('#up-weeks-count').textContent = list.length + ' pekan';
  $('#up-weeks-list').innerHTML = list.length
    ? list.map(w =>
      '<li class="up-item"><div><b>' + esc(formatDateId(w.weekStart)) + ' – ' + esc(formatDateId(w.weekEnd)) + '</b> ' +
      '<span class="pill">' + MODE_LABEL[w.mode === 'holiday' ? 'holiday' : 'school'] + '</span>' +
      '<div class="muted">Sesi: <b>' + (w.weeklyDone || 0) + '/' + (w.weeklyTotal || 14) + '</b> • Soal: <b>' + (w.studySolved || 0) +
      '</b> • Error Mastered: <b>' + (w.masteredErrors || 0) + '</b>' + (w.tryoutAvg ? ' • Avg TO: <b>' + w.tryoutAvg + '</b>' : '') + '</div></div>' +
      '<div class="up-act">' + deleteButton('unipath_weeks', w.id) + '</div></li>').join('')
    : '<li class="empty">Belum ada arsip pekan. Gunakan tombol <b>Reset Pekan</b> di akhir minggu.</li>';
}

/* ==========================================================================
   BLOK 3 — Kurikulum & Tracker Bab 7 Subtes (Multi-Baris Polos)
   ========================================================================== */
function renderCurriculum() {
  const all = uniData.curriculum, active = uiState.activeCurSub, today = todayStr();
  $('#up-cur-prog').textContent = all.filter(c => c.status === 'Kuasai').length + ' / ' + all.length + ' dikuasai';

  $('#up-cur-cards').innerHTML = SUBTESTS.map(sub => {
    const items = all.filter(c => c.sub === sub.code), mastered = items.filter(c => c.status === 'Kuasai').length;
    const percent = items.length ? Math.round(mastered / items.length * 100) : 0;
    return '<button type="button" class="up-sub-card' + (active === sub.code ? ' active' : '') + '" data-sub="' + sub.code + '" data-up="cur-sub" aria-pressed="' + (active === sub.code) + '">' +
      '<span class="up-sc-code">' + sub.code + '</span><span class="up-sc-name">' + esc(sub.short) + '</span>' +
      '<span class="up-sc-count num">' + mastered + '/' + items.length + '</span><span class="up-sc-bar"><i style="width:' + percent + '%"></i></span></button>';
  }).join('');

  const list = (active === 'ALL' ? all : all.filter(c => c.sub === active))
    .slice().sort((a, b) => SUBTEST_CODES.indexOf(a.sub) - SUBTEST_CODES.indexOf(b.sub));
  const addButton = '<button type="button" class="up-chip-btn" data-up="cur-form-open">+ Tambah Bab</button>';
  $('#up-cur-list').innerHTML = list.length ? list.map(item => {
    const isDue = item.status === 'Review' && DATE_RE.test(item.nextReviewDate || '') && item.nextReviewDate <= today;
    const reviewBadge = item.status === 'Review' && item.nextReviewDate
      ? '<span class="pill ' + (isDue ? 'bad' : '') + '">' + (isDue ? 'Review Sekarang' : 'Rev ' + formatDateId(item.nextReviewDate)) + '</span>' : '';
    return '<li class="up-item up-cur-item' + (item.status === 'Kuasai' ? ' done' : '') + '">' +
      '<div class="up-cur-main"><span class="up-sp" data-sub="' + item.sub + '">' + item.sub + '</span><b>' + esc(item.title) + '</b>' + reviewBadge + '</div>' +
      '<div class="up-act">' +
        (isDue ? '<button type="button" class="up-mini-act" data-up="cur-rev" data-id="' + esc(item.id) + '" data-op="next">Mantap</button>' : '') +
        '<select class="up-inline-sel st-cur-' + slug(item.status) + '" data-up-cur-status="' + esc(item.id) + '" aria-label="Status materi">' +
          CUR_STATUSES.map(st => '<option value="' + st + '"' + (item.status === st ? ' selected' : '') + '>' + st + '</option>').join('') + '</select>' +
        '<button type="button" class="icon-btn danger" data-up="cur-del" data-id="' + esc(item.id) + '" aria-label="Hapus">' + icon('x') + '</button>' +
      '</div></li>';
  }).join('') : '<li class="empty">' + (all.length ? 'Belum ada bab untuk <b>' + active + '</b>. ' : 'Kurikulum masih kosong. ') + addButton + '</li>';
}

function submitCurriculumBulk() {
  const lines = ($('#up-cur-bulk-text').value || '').split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  if (!lines.length) return toast('Masukkan minimal 1 nama bab.', 'error');

  const sub = $('#up-cur-add-sub').value;
  const existing = new Set(uniData.curriculum.filter(c => c.sub === sub).map(c => c.title.toLowerCase()));
  const added = [];
  lines.forEach((title, i) => {
    const key = title.toLowerCase();
    if (existing.has(key)) return;
    existing.add(key);
    added.push({ id: 'c_' + Date.now().toString(36) + '_' + i + '_' + Math.random().toString(36).slice(2, 5), sub, title: title.slice(0, 120), status: 'Belum', nextReviewDate: '' });
  });
  if (!added.length) return toast('Semua bab tersebut sudah ada di ' + sub + '.');
  return saveCurriculum(uniData.curriculum.concat(added)).then(() => {
    $('#up-cur-bulk-text').value = '';
    toast(added.length + ' bab ditambahkan ke ' + sub + '!');
  });
}

// Drawer collapsible (form Tambah Bab / Catat Error)
function setDrawer(formId, buttonId, open) {
  const form = $('#' + formId), button = $('#' + buttonId);
  form.hidden = !open;
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) form.querySelector('textarea, input:not([type="date"])')?.focus();
}
const toggleDrawer = (formId, buttonId) => setDrawer(formId, buttonId, $('#' + formId).hidden);

/* ==========================================================================
   BLOK 4 — Error Log Journey (PRACTICE & TRYOUT) + Spaced Repetition
   ========================================================================== */
function renderErrors() {
  const today = todayStr();
  const notUnderstood = uniData.errors.filter(e => e.status === 'Not Understood').length;
  const unstable = uniData.errors.filter(e => e.status === 'Understand but Unstable').length;
  const mastered = uniData.errors.filter(e => e.status === 'Mastered').length;
  const dueCount = uniData.errors.filter(e => e.status !== 'Mastered' && DATE_RE.test(e.nextReviewDate || '') && e.nextReviewDate <= today).length;

  $('#up-err-summary').innerHTML =
    '<span class="up-tag st-not-understood">' + notUnderstood + ' Not Understood</span>' +
    '<span class="up-tag st-understand-but-unstable">' + unstable + ' Unstable</span>' +
    '<span class="up-tag st-mastered">' + mastered + ' Mastered</span>';

  $('#up-err-filters').innerHTML =
    '<div class="up-seg">' +
      [['all', 'Semua'], ['practice', 'Practice'], ['tryout', 'Try Out']].map(([k, label]) =>
        '<button type="button" class="' + (uiState.errKindFilter === k ? 'active' : '') + '" data-up="err-kind" data-kind="' + k + '">' + label + '</button>').join('') +
    '</div>' +
    '<div class="up-err-toggles">' +
      '<button type="button" class="up-chip-btn' + (uiState.errDueOnly ? ' is-due active' : '') + '" data-up="err-due">Jatuh Tempo (' + dueCount + ')</button>' +
      '<button type="button" class="up-chip-btn' + (uiState.errShowMastered ? ' active' : '') + '" data-up="err-mastered">Arsip Mastered (' + mastered + ')</button>' +
    '</div>';

  const filtered = uniData.errors
    .filter(e => uiState.errKindFilter === 'all' || e.kind === uiState.errKindFilter)
    .filter(e => uiState.errShowMastered || e.status !== 'Mastered')
    .filter(e => !uiState.errDueOnly || (e.status !== 'Mastered' && DATE_RE.test(e.nextReviewDate || '') && e.nextReviewDate <= today))
    .sort((a, b) => String(b.when || '').localeCompare(String(a.when || '')) || (b.ts || 0) - (a.ts || 0));

  $('#up-err-list').innerHTML = filtered.length ? filtered.map(err => {
    const isDue = err.status !== 'Mastered' && DATE_RE.test(err.nextReviewDate || '') && err.nextReviewDate <= today;
    const revText = err.status === 'Mastered'
      ? 'Selesai'
      : (err.nextReviewDate ? (isDue ? 'Waktunya review' : 'Rev ' + formatDateId(err.nextReviewDate)) : '');
    const stage = Number(err.reviewStage) || 0;
    return '<li class="up-err-row' + (isDue ? ' is-due' : '') + (err.status === 'Mastered' ? ' is-mastered' : '') + '">' +
      '<div class="up-err-main">' +
        '<div class="up-err-meta">' +
          '<span class="up-sp" data-sub="' + esc(err.subtest || 'PU') + '">' + esc(err.subtest || 'PU') + '</span>' +
          '<span class="up-kind-pill ' + esc(err.kind || 'practice') + '">' + (err.kind === 'tryout' ? 'Try Out' : 'Practice') + '</span>' +
          (err.when ? '<span class="muted up-err-date">' + formatDateId(err.when) + '</span>' : '') +
          (revText ? '<span class="up-rev-tag' + (isDue ? ' due' : '') + '">' + revText + '</span>' : '') +
        '</div>' +
        '<p class="up-err-note">' + esc(err.note || '') + '</p>' +
      '</div>' +
      '<div class="up-err-controls">' +
        '<select class="up-tag-sel tp-' + slug(err.errorType || 'Conceptual') + '" data-up-err-type="' + esc(err.id) + '" aria-label="Tipe Error">' +
          ERROR_TYPES.map(t => '<option value="' + t + '"' + (err.errorType === t ? ' selected' : '') + '>' + t + '</option>').join('') +
        '</select>' +
        '<select class="up-tag-sel st-' + slug(err.status || 'Not Understood') + '" data-up-err-status="' + esc(err.id) + '" aria-label="Status Pemahaman">' +
          ERROR_STATUSES.map(st => '<option value="' + st + '"' + (err.status === st ? ' selected' : '') + '>' + st + '</option>').join('') +
        '</select>' +
        (err.status !== 'Mastered' && isDue
          ? '<div class="up-srs-btns">' +
              '<button type="button" class="up-mini-act ok" data-up="err-srs" data-id="' + esc(err.id) + '" data-op="pass">' + (stage >= 1 ? 'Mantap ✓' : 'Paham (+7h)') + '</button>' +
              '<button type="button" class="up-mini-act" data-up="err-srs" data-id="' + esc(err.id) + '" data-op="retry">Ulang (+3h)</button>' +
            '</div>'
          : '') +
        deleteButton('unipath_errors', err.id) +
      '</div>' +
    '</li>';
  }).join('') : '<li class="empty">' + (uiState.errDueOnly ? 'Tidak ada error yang jatuh tempo hari ini!' : 'Belum ada catatan error pada filter ini. <button type="button" class="up-chip-btn" data-up="err-form-open">+ Catat Error</button>') + '</li>';
}

function submitErrorLog() {
  if (!isFormValid('#up-err-form')) return;
  const status = $('#up-err-status').value;
  const when = $('#up-err-when').value || todayStr();
  const isMastered = status === 'Mastered';
  const payload = {
    kind: $('#up-err-kind').value,
    subtest: $('#up-err-sub').value,
    errorType: $('#up-err-type').value,
    when,
    status,
    note: readValue('up-err-note'),
    reviewStage: isMastered ? 2 : 0,
    nextReviewDate: isMastered ? '' : addDays(when, 3),
    masteredAt: isMastered ? todayStr() : '',
    ts: Date.now()
  };
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath_errors'), payload).then(() => {
      $('#up-err-note').value = '';
      toast(isMastered ? 'Error tersimpan ke arsip Mastered.' : 'Error dicatat! Jadwal review otomatis +3 hari.');
    }));
}

/* ==========================================================================
   BLOK 5 — Peta Kekuatan 7 Subtes SNBT & Peta Persiapan
   ========================================================================== */
function renderSubtestRadar(config, tryouts) {
  const target = config.targetScore > 0 ? config.targetScore : 650;
  const stats = SUBTESTS.map(s => {
    const vals = tryouts.map(t => Number(t.scores?.[s.code])).filter(v => isFinite(v) && v > 0);
    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    const latest = vals.length ? vals[vals.length - 1] : null;
    const errs = uniData.errors.filter(e => e.subtest === s.code && e.status !== 'Mastered');
    const typeCounts = {};
    errs.forEach(e => { typeCounts[e.errorType] = (typeCounts[e.errorType] || 0) + 1; });
    const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    return { ...s, avg, latest, count: vals.length, errCount: errs.length, topType };
  });

  // Tentukan 2 subtes terendah di bawah target sebagai Prioritas
  const scored = stats.filter(s => s.avg !== null).sort((a, b) => a.avg - b.avg);
  const priorityCodes = new Set(scored.filter(s => s.avg < target).slice(0, 2).map(s => s.code));

  const topErrSub = stats.slice().sort((a, b) => b.errCount - a.errCount)[0];
  const insightParts = [];
  if (priorityCodes.size) {
    insightParts.push('Prioritas utama: <b>' + Array.from(priorityCodes).join(' & ') + '</b> (rata-rata terendah di bawah ' + target + ')');
  } else if (scored.length) {
    insightParts.push('Seluruh subtes yang tercatat sudah mencapai/melewati patokan <b>' + target + '</b>.');
  } else {
    insightParts.push('Isi <b>Rincian skor 7 subtes</b> pada form Tryout di bawah untuk mengaktifkan radar kekuatan.');
  }
  if (topErrSub && topErrSub.errCount > 0) {
    insightParts.push('Error aktif terbanyak: <b>' + topErrSub.code + '</b> (' + topErrSub.errCount + ' kasus' + (topErrSub.topType ? ' • Dominan: ' + esc(topErrSub.topType) : '') + ')');
  }
  $('#up-radar-insight').innerHTML = insightParts.join(' <span class="up-dot">•</span> ');

  $('#up-subtest-radar').innerHTML = stats.map(s => {
    let label = 'Belum Ada Skor', cls = 'none';
    if (s.avg !== null) {
      if (s.avg >= target) { label = 'Aman'; cls = 'good'; }
      else if (priorityCodes.has(s.code)) { label = 'Prioritas'; cls = 'bad'; }
      else { label = 'Rawan'; cls = 'warn'; }
    }
    const pct = s.avg !== null ? Math.min(100, Math.round((s.avg / Math.max(target, 1000)) * 100)) : 0;
    const gap = s.avg !== null ? s.avg - target : null;
    return '<div class="up-radar-card ' + cls + '" data-sub="' + s.code + '">' +
      '<div class="up-rc-head"><strong>' + s.code + '</strong><span class="up-rc-badge ' + cls + '">' + label + '</span></div>' +
      '<div class="muted up-rc-name">' + esc(s.name) + '</div>' +
      '<div class="up-rc-score num">' + (s.avg !== null ? s.avg : '–') +
        (gap !== null ? ' <small>(' + (gap >= 0 ? '+' : '') + gap + ')</small>' : '') +
      '</div>' +
      '<div class="up-rc-bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="muted up-rc-foot">' + (s.errCount ? s.errCount + ' error aktif (' + esc(s.topType) + ')' : '0 error aktif') + '</div>' +
    '</div>';
  }).join('');
}

const DEFAULT_CHECKLIST = [
  ['Akun SNPMB (buat & aktivasi)', 'Akun & Pendaftaran'], ['Pendaftaran KIP-K', 'Akun & Pendaftaran'],
  ['Dokumen Portofolio & Bukti Karya', 'Prestasi & Portofolio'], ['Sertifikat Pramuka / Pelantikan Bantara', 'Prestasi & Portofolio'],
  ['Rapor Semester 1–5 (legalisir)', 'Rapor & Ijazah'], ['Ijazah / Surat Keterangan Lulus', 'Rapor & Ijazah'],
  ['Jadwal UTBK-SNBT (pilih lokasi & sesi)', 'Jadwal Ujian']
];

function updateDebtPreview() {
  const targetEl = $('#up-log-target'), doneEl = $('#up-log-done');
  if (!targetEl || !doneEl) return;
  const { debt } = calculateDebt();
  const newTarget = Math.max(0, parseInt(targetEl.value, 10) || 0);
  const solvedToday = Math.max(0, parseInt(doneEl.value, 10) || 0);
  $('#up-today-load').textContent = 'Beban Hari Ini: ' + (debt + newTarget) + ' Soal';
  $('#up-calc-preview').textContent = 'Utang lama (' + debt + ') + target baru (' + newTarget + ') = ' + (debt + newTarget) +
    '. Dikerjakan ' + solvedToday + ' → utang terkunci besok: ' + Math.max(0, debt + newTarget - solvedToday) + ' soal.';
}

function buildTryoutChartSvg(tryouts, targetScore) {
  if (tryouts.length < 2) return '<p class="muted">Tambah minimal 2 tryout untuk melihat grafik tren.</p>';
  const width = 560, height = 150, padding = 26;
  const values = tryouts.map(t => +t.score).concat(targetScore ? [targetScore] : []);
  let low = Math.min(...values), high = Math.max(...values);
  if (high === low) { high++; low--; }
  const xAt = i => (padding + i * (width - 2 * padding) / (tryouts.length - 1)).toFixed(1);
  const yAt = score => (height - padding - (score - low) / (high - low) * (height - 2 * padding)).toFixed(1);
  return '<svg viewBox="0 0 ' + width + ' ' + height + '" class="up-chart" role="img" aria-label="Grafik skor tryout">' +
    (targetScore ? '<line class="tg" x1="' + padding + '" x2="' + (width - padding) + '" y1="' + yAt(targetScore) + '" y2="' + yAt(targetScore) + '"/>' +
      '<text class="tgt" x="' + (width - padding) + '" y="' + (yAt(targetScore) - 5) + '" text-anchor="end">Target ' + targetScore + '</text>' : '') +
    '<polyline class="ln" points="' + tryouts.map((t, i) => xAt(i) + ',' + yAt(t.score)).join(' ') + '"/>' +
    tryouts.map((t, i) => '<circle cx="' + xAt(i) + '" cy="' + yAt(t.score) + '" r="4"><title>' + esc(t.name) + ': ' + t.score + '</title></circle>').join('') + '</svg>';
}

function renderPreparationMap(config, debtSummary, docs) {
  const tryouts = itemsOfKind('tryout').filter(t => isFinite(t.score)).sort(byDateDesc).reverse();
  renderSubtestRadar(config, tryouts);

  $('#up-debt-box').className = 'up-debt-banner ' + (debtSummary.debt > 0 ? 'has-debt' : 'clear');
  $('#up-debt-num').textContent = debtSummary.debt + ' Soal';
  $('#up-debt-desc').textContent = debtSummary.debt > 0
    ? 'Otomatis ditambahkan ke target hari ini agar tidak ada utang yang terlupakan.'
    : 'Tidak ada tunggakan soal. Semua target harian lunas.';
  updateDebtPreview();
  const recentLogs = debtSummary.logs.slice().reverse();
  $('#up-log-count').textContent = recentLogs.length ? recentLogs.length + ' sesi' : '';
  $('#up-log-list').innerHTML = recentLogs.length ? recentLogs.slice(0, 10).map(log => {
    const remaining = +log.debtAfter || 0;
    return '<li class="up-item"><div><b>' + esc(log.subject) + '</b> <span class="muted">(' + formatDateId(log.date) + ')</span>' +
      '<div class="muted">Target ' + (log.target || 0) + ' • Utang bawaan ' + (log.debtBefore || 0) + ' • Selesai <b>' + (log.doneCount || 0) + '</b></div></div>' +
      '<div class="up-act"><span class="pill ' + (remaining > 0 ? 'bad' : 'good') + '">' + (remaining > 0 ? 'Utang +' + remaining : 'Lunas') + '</span>' + deleteButton('unipath', log.id) + '</div></li>';
  }).join('') : '<li class="empty">Belum ada setoran soal.</li>';

  const scores = tryouts.map(t => +t.score);
  const latest = scores.length ? scores[scores.length - 1] : null;
  const gapToTarget = config.targetScore && latest !== null ? (latest - config.targetScore >= 0 ? '+' : '') + (latest - config.targetScore) : 'Atur target';
  $('#up-to-stats').innerHTML = [
    ['Terbaru', latest === null ? '–' : latest],
    ['Tertinggi', scores.length ? Math.max(...scores) : '–'],
    ['Rata-rata', scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : '–'],
    ['Selisih ke target', gapToTarget]
  ].map(([label, value]) => '<div class="up-mini"><span class="muted">' + label + '</span><strong class="num">' + value + '</strong></div>').join('');
  $('#up-to-chart').innerHTML = buildTryoutChartSvg(tryouts, config.targetScore);
  $('#up-to-list').innerHTML = tryouts.length ? tryouts.slice().reverse().slice(0, 8).map((t, i, newestFirst) => {
    const previous = newestFirst[i + 1], delta = previous ? t.score - previous.score : null;
    const subTag = t.scores && Object.keys(t.scores).length ? ' <span class="muted" style="font-size:11px">• ' + Object.keys(t.scores).length + ' subtes</span>' : '';
    return '<li class="up-item"><div><b>' + esc(t.name) + '</b> <span class="muted">(' + formatDateId(t.date) + ')</span>' + subTag + '</div>' +
      '<div class="up-act"><span class="pill">' + t.score + '</span>' +
      (delta === null ? '' : '<span class="' + (delta >= 0 ? 'pos' : 'neg') + '">' + (delta >= 0 ? '▲' : '▼') + Math.abs(delta) + '</span>') + deleteButton('unipath', t.id) + '</div></li>';
  }).join('') : '<li class="empty">Belum ada skor tryout.</li>';

  const categories = [];
  docs.forEach(d => { if (!categories.includes(d.category)) categories.push(d.category); });
  $('#up-doc-prog').textContent = docs.filter(d => d.done).length + ' / ' + docs.length + ' siap';
  $('#up-doc-list').innerHTML = docs.length ? categories.map(category =>
    '<h3 class="up-cat">' + esc(category) + '</h3><ul>' + docs.filter(d => d.category === category).map(d =>
      '<li class="up-item up-doc' + (d.done ? ' done' : '') + '"><button type="button" class="up-chk' + (d.done ? ' on' : '') + '" data-up="doc" data-id="' + esc(d.id) + '" aria-pressed="' + !!d.done + '" aria-label="Tandai selesai">' + icon('check') + '</button>' +
      '<span class="up-t">' + esc(d.title) + '</span>' + deleteButton('unipath', d.id) + '</li>').join('') + '</ul>').join('')
    : '<p class="empty">Daftar kosong. Klik "Muat Berkas Standar".</p>';
}

function submitStudyLog() {
  if (!isFormValid('#up-log-form')) return;
  const target = Math.max(0, parseInt($('#up-log-target').value, 10) || 0);
  const doneCount = Math.max(0, parseInt($('#up-log-done').value, 10) || 0);
  if (!target && !doneCount) return toast('Masukkan jumlah soal.', 'error');
  const debtBefore = calculateDebt().debt, debtAfter = Math.max(0, debtBefore + target - doneCount);
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'log', date: $('#up-log-date').value || todayStr(), subject: $('#up-log-sub').value, target, doneCount, debtBefore, debtAfter, ts: Date.now() })
      .then(() => {
        $('#up-log-target').value = ''; $('#up-log-done').value = '';
        toast(debtAfter > 0 ? 'Sisa ' + debtAfter + ' soal dikunci ke utang besok.' : 'Target tuntas tanpa utang!');
      }));
}

function submitTryout() {
  if (!isFormValid('#up-to-form')) return;
  const subScores = {};
  SUBTEST_CODES.forEach(code => {
    const val = Number(readValue('up-to-sub-' + code.toLowerCase()));
    if (isFinite(val) && val > 0) subScores[code] = val;
  });
  const subKeys = Object.keys(subScores);
  let totalScore = Number(readValue('up-to-score'));
  if (!totalScore && subKeys.length) {
    totalScore = Math.round(subKeys.reduce((sum, k) => sum + subScores[k], 0) / subKeys.length);
  }
  if (!totalScore) return toast('Isi skor total atau minimal 1 skor subtes.', 'error');

  const payload = { kind: 'tryout', date: $('#up-to-date').value || todayStr(), name: readValue('up-to-name'), score: totalScore, ts: Date.now() };
  if (subKeys.length) payload.scores = subScores;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), payload).then(() => {
      $('#up-to-name').value = '';
      $('#up-to-score').value = '';
      SUBTEST_CODES.forEach(code => { const inp = $('#up-to-sub-' + code.toLowerCase()); if (inp) inp.value = ''; });
      toast('Skor tryout tersimpan!');
    }));
}

function submitChecklistItem() {
  if (!isFormValid('#up-doc-form')) return;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'doc', title: readValue('up-doc-title'), category: $('#up-doc-cat').value, done: false, ts: Date.now() })
      .then(() => { $('#up-doc-title').value = ''; }));
}

function seedStandardChecklist() {
  const existingTitles = new Set(itemsOfKind('doc').map(d => d.title));
  const missing = DEFAULT_CHECKLIST.filter(([title]) => !existingTitles.has(title));
  if (!missing.length) return toast('Semua berkas standar sudah ada.');
  return runFirestoreAction(() =>
    Promise.all(missing.map(([title, category], i) => addDoc(collectionRef('unipath'), { kind: 'doc', title, category, done: false, ts: Date.now() + i })))
      .then(() => toast('Berkas standar dimuat!')));
}

/* ==========================================================================
   BLOK 6 — Sumber Belajar & Block Editor (di bawah Study Hub)
   ========================================================================== */
const STUDY_LINKS = [
  ['Pahamify', 'https://pahamify.com', 'Platform Belajar'], ['Skuling', 'https://skuling.id', 'Platform Belajar'],
  ['Sainsin'], ['Tutorin'], ['Alternatifa'], ['Pintarly'], ['LetStudy'],
  ['TryOut.id', null, 'Tryout & Latihan Soal'], ['tryoutSNBT', null, 'Tryout & Latihan Soal'],
  ['SNBT (Resmi SNPMB)', 'https://snpmb.id', 'Info Seleksi PTN'], ['masukptn', 'https://masukptn.id', 'Info Seleksi PTN'], ['aimasukptn', null, 'Info Seleksi PTN']
];

function renderLinks() {
  const builtIn = STUDY_LINKS.map(([name, url, category]) => ({
    name, url: url || 'https://www.google.com/search?q=' + encodeURIComponent(name + ' SNBT'),
    category: category || 'Platform Belajar', isSearch: !url
  }));
  const custom = itemsOfKind('link').sort(byCreatedAt).map(link => ({ name: link.name, url: safeUrl(link.url), category: 'Link Saya', id: link.id }));
  $('#up-links').innerHTML = builtIn.concat(custom).map(link =>
    '<div class="up-link"><a href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(link.name) + '</strong>' +
    '<span class="muted">' + esc(link.category) + (link.isSearch ? ' • hasil pencarian' : '') + '</span></a>' +
    (link.id ? deleteButton('unipath', link.id) : '') + '</div>').join('');
}

function submitLink() {
  if (!isFormValid('#up-link-form')) return;
  let url = readValue('up-link-url');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'link', name: readValue('up-link-name'), url, ts: Date.now() })
      .then(() => { $('#up-link-name').value = ''; $('#up-link-url').value = ''; toast('Link ditambahkan!'); }));
}

const SLASH_COMMANDS = [
  ['p', 'Teks', 'teks text paragraf'], ['ul', 'Daftar poin', 'list bullet poin'], ['ol', 'Daftar nomor', 'list nomor number'],
  ['todo', 'Checklist', 'todo centang list'], ['table', 'Tabel', 'tabel table']
];
const NOTE_STARTER_BLOCKS = [
  { t: 'p', x: 'Ketik / di baris kosong untuk memilih format: teks, daftar, checklist, tabel.' },
  { t: 'todo', x: 'Daftar bacaan: …' }, { t: 'ul', x: 'Rumus cepat: …' },
  { t: 'p', x: '' }
];

function renderNoteBlocks(focusIndex, focusOffset) {
  let orderedNumber = 0;
  $('#up-note').innerHTML = '<div id="up-slash" class="up-slash" hidden></div>' + noteEditor.blocks.map((block, index) => {
    if (block.t === 'table') {
      const rows = block.r.map((row, rowIndex) => '<tr>' + row.map((cell, colIndex) => {
        const tag = rowIndex ? 'td' : 'th';
        return '<' + tag + ' contenteditable data-r="' + rowIndex + '" data-c="' + colIndex + '">' + esc(cell) + '</' + tag + '>';
      }).join('') + '</tr>').join('');
      const toolbar = [['r+', '+ Baris'], ['c+', '+ Kolom'], ['r-', '− Baris'], ['c-', '− Kolom'], ['del', 'Hapus tabel']]
        .map(([op, label]) => '<button type="button" data-up="t" data-op="' + op + '">' + label + '</button>').join('');
      return '<div class="nb" data-i="' + index + '"><div class="up-tw"><table>' + rows + '</table></div><div class="nb-bar">' + toolbar + '</div></div>';
    }
    orderedNumber = block.t === 'ol' ? orderedNumber + 1 : 0;
    const prefix =
      block.t === 'ul' ? '<span class="nb-pre">•</span>' :
      block.t === 'ol' ? '<span class="nb-pre">' + orderedNumber + '.</span>' :
      block.t === 'todo' ? '<button type="button" class="up-chk' + (block.c ? ' on' : '') + '" data-up="chk" aria-label="Centang">' + icon('check') + '</button>' : '';
    return '<div class="nb' + (block.c ? ' done' : '') + '" data-i="' + index + '">' + prefix +
      '<div class="nb-in" contenteditable data-ph="' + (index === 0 ? "Ketik '/' untuk perintah…" : '') + '">' + esc(block.x) + '</div></div>';
  }).join('');
  if (focusIndex != null) focusBlockAt(focusIndex, focusOffset);
}

function focusBlockAt(index, offset) {
  const editable = $('#up-note .nb[data-i="' + index + '"] .nb-in');
  if (!editable) return;
  editable.focus();
  const textNode = editable.firstChild;
  if (!textNode) return;
  const range = document.createRange();
  range.setStart(textNode, Math.min(offset == null ? textNode.length : offset, textNode.length));
  range.collapse(true);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function getCaretOffset(editable) {
  const selection = getSelection();
  if (!selection.rangeCount) return 0;
  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(editable);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  return range.toString().length;
}

function scheduleNoteSave() {
  noteEditor.dirty = true;
  $('#up-note-status').textContent = 'Menyimpan…';
  clearTimeout(noteEditor.saveTimer);
  noteEditor.saveTimer = setTimeout(() => {
    setDoc(doc(db, 'unipath_notes', 'canvas'), { json: JSON.stringify(noteEditor.blocks), ts: Date.now() })
      .then(() => { noteEditor.dirty = false; $('#up-note-status').textContent = 'Tersimpan ✓'; })
      .catch(() => { $('#up-note-status').textContent = 'Gagal menyimpan'; });
  }, 700);
}

function showSlashMenu(request) {
  const menu = $('#up-slash');
  if (!request) { slashMenu = null; menu.hidden = true; return; }
  const query = request.query.toLowerCase();
  const matches = SLASH_COMMANDS.filter(([, label, keywords]) => !query || (label + ' ' + keywords).toLowerCase().includes(query));
  if (!matches.length) return showSlashMenu(null);
  slashMenu = { index: request.index, matches, selected: Math.min(slashMenu ? slashMenu.selected : 0, matches.length - 1) };
  menu.hidden = false;
  menu.style.top = ($('#up-note .nb[data-i="' + request.index + '"]').offsetTop + 34) + 'px';
  menu.innerHTML = matches.map(([key, label], position) =>
    '<button type="button" class="' + (position === slashMenu.selected ? 'on' : '') + '" data-up="cmd" data-k="' + key + '">' + label + '</button>').join('');
}

function applySlashCommand(blockType) {
  const index = slashMenu.index, block = noteEditor.blocks[index];
  showSlashMenu(null);
  block.x = ''; block.t = blockType; block.c = false;
  if (blockType === 'table') {
    block.r = [['Kolom 1', 'Kolom 2', 'Kolom 3'], ['', '', ''], ['', '', '']];
    if (index === noteEditor.blocks.length - 1) noteEditor.blocks.push({ t: 'p', x: '' });
    renderNoteBlocks();
  } else renderNoteBlocks(index, 0);
  scheduleNoteSave();
}

function applyTableOperation(button) {
  const op = button.dataset.op, index = +button.closest('.nb').dataset.i, rows = noteEditor.blocks[index].r;
  if (op === 'r+') rows.push(rows[0].map(() => ''));
  else if (op === 'c+') rows.forEach((row, rowIndex) => row.push(rowIndex ? '' : 'Kolom ' + (row.length + 1)));
  else if (op === 'r-' && rows.length > 2) rows.pop();
  else if (op === 'c-' && rows[0].length > 1) rows.forEach(row => row.pop());
  else if (op === 'del') { noteEditor.blocks.splice(index, 1); if (!noteEditor.blocks.length) noteEditor.blocks.push({ t: 'p', x: '' }); }
  renderNoteBlocks();
  scheduleNoteSave();
}

function bindNoteEditorEvents() {
  const root = $('#up-note');
  root.addEventListener('input', e => {
    const cell = e.target.closest('[data-r]'), editable = e.target.closest('.nb-in');
    if (!cell && !editable) return;
    const index = +e.target.closest('.nb').dataset.i, block = noteEditor.blocks[index];
    if (cell) block.r[+cell.dataset.r][+cell.dataset.c] = cell.textContent;
    else {
      block.x = editable.textContent;
      if (block.t !== 'table' && /^\/[^\s]*$/.test(block.x)) showSlashMenu({ index, query: block.x.slice(1) });
      else showSlashMenu(null);
    }
    scheduleNoteSave();
  });
  root.addEventListener('paste', e => {
    e.preventDefault();
    document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s*\n\s*/g, ' '));
  });
  root.addEventListener('keydown', e => {
    const cell = e.target.closest('[data-r]'), editable = e.target.closest('.nb-in');
    if (cell && e.key === 'Tab') {
      e.preventDefault();
      const cells = Array.from(cell.closest('table').querySelectorAll('[data-r]'));
      const next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
      if (next) next.focus();
      return;
    }
    if (!editable) return;
    const index = +editable.parentNode.dataset.i, block = noteEditor.blocks[index], offset = getCaretOffset(editable);
    if (slashMenu && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Enter') applySlashCommand(slashMenu.matches[slashMenu.selected][0]);
      else if (e.key === 'Escape') showSlashMenu(null);
      else {
        slashMenu.selected = (slashMenu.selected + (e.key === 'ArrowDown' ? 1 : slashMenu.matches.length - 1)) % slashMenu.matches.length;
        showSlashMenu({ index: slashMenu.index, query: block.x.slice(1) });
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!block.x && block.t !== 'p' && block.t !== 'table') { block.t = 'p'; renderNoteBlocks(index, 0); }
      else {
        const rest = block.x.slice(offset);
        block.x = block.x.slice(0, offset);
        noteEditor.blocks.splice(index + 1, 0, { t: block.t, x: rest, c: false });
        renderNoteBlocks(index + 1, 0);
      }
      scheduleNoteSave();
    } else if (e.key === 'Backspace' && offset === 0 && getSelection().isCollapsed) {
      if (block.t !== 'p') { e.preventDefault(); block.t = 'p'; renderNoteBlocks(index, 0); scheduleNoteSave(); }
      else if (index > 0 && noteEditor.blocks[index - 1].t !== 'table') {
        e.preventDefault();
        const previous = noteEditor.blocks[index - 1], previousLength = previous.x.length;
        previous.x += block.x;
        noteEditor.blocks.splice(index, 1);
        renderNoteBlocks(index - 1, previousLength);
        scheduleNoteSave();
      }
    } else if (e.key === 'ArrowUp' && offset === 0 && index > 0) { e.preventDefault(); focusBlockAt(index - 1); }
    else if (e.key === 'ArrowDown' && offset >= block.x.length && index < noteEditor.blocks.length - 1) { e.preventDefault(); focusBlockAt(index + 1, 0); }
  });
}

function loadNoteSnapshot(snapshot) {
  if (snapshot.metadata.hasPendingWrites || noteEditor.dirty || $('#up-note').contains(document.activeElement)) return;
  try { noteEditor.blocks = snapshot.exists() ? JSON.parse(snapshot.data().json) : JSON.parse(JSON.stringify(NOTE_STARTER_BLOCKS)); }
  catch (e) { noteEditor.blocks = [{ t: 'p', x: '' }]; }
  publishData('unipath_notes', noteEditor.blocks);
  renderNoteBlocks();
}

/* ==========================================================================
   BLOK 7 — Jurnal Evaluasi (Refleksi Malam)
   ========================================================================== */
function getAllJournals() {
  const legacy = itemsOfKind('journal').map(j => ({ id: j.id, col: 'unipath', date: j.date, learned: j.reflection, blank: j.obstacle, focus: '', ts: j.ts, legacy: true }));
  return uniData.journalEntries.map(entry => ({ col: 'unipath_journal', ...entry })).concat(legacy).sort(byDateDesc);
}

function renderJournal(journalEntries) {
  const latestWithFocus = journalEntries.find(entry => entry.focus);
  $('#up-j-focus').textContent = latestWithFocus ? 'Fokus yang kamu tetapkan (' + formatDateId(latestWithFocus.date) + '): ' + latestWithFocus.focus : 'Belum ada fokus yang ditetapkan.';
  $('#up-j-count').textContent = journalEntries.length ? journalEntries.length + ' catatan' : '';
  const section = (label, text) => text ? '<div class="up-j-sec"><span>' + label + '</span><p>' + esc(text) + '</p></div>' : '';
  $('#up-j-list').innerHTML = journalEntries.length ? journalEntries.map(entry =>
    '<li class="up-jcard"><div class="up-jhead"><b>' + formatDateId(entry.date) + '</b>' + (entry.legacy ? '<span class="pill">Jurnal lama</span>' : '') + deleteButton(entry.col, entry.id) + '</div>' +
    section('✅ Lancar / dipelajari', entry.learned) + section('🧩 Masih blank / kendala', entry.blank) + section('🎯 Fokus besok', entry.focus) + '</li>').join('')
    : '<li class="empty">Belum ada refleksi malam.</li>';
}

function submitJournal() {
  if (!isFormValid('#up-journal-form')) return;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath_journal'), { date: $('#up-j-date').value || todayStr(), learned: readValue('up-j-learned'), blank: readValue('up-j-blank'), focus: readValue('up-j-focus-in'), ts: Date.now() })
      .then(() => { ['learned', 'blank', 'focus-in'].forEach(field => { $('#up-j-' + field).value = ''; }); toast('Refleksi malam tersimpan!'); }));
}

/* ==========================================================================
   Orkestrasi: render gabungan, sub-navigasi, event, init & start
   ========================================================================== */
function renderAll() {
  const config = getConfig(), debtSummary = calculateDebt();
  const docs = itemsOfKind('doc').sort(byCreatedAt), journalEntries = getAllJournals();
  renderHeader(config, debtSummary, docs, journalEntries);
  renderTodayStrip();
  renderScheduleBoard();
  renderCurriculum();
  renderErrors();
  renderWeeks();
  renderPreparationMap(config, debtSummary, docs);
  renderJournal(journalEntries);
  renderLinks();
}

const UNIPATH_PANES = ['hub', 'map', 'journal'];
function setActivePane(pane) {
  UNIPATH_PANES.forEach(name => {
    $('#up-p-' + name).hidden = name !== pane;
    document.querySelector('[data-uptab="' + name + '"]')?.setAttribute('aria-selected', name === pane);
  });
  try { localStorage.setItem('tracksite.upTab', pane); } catch (e) {}
}

export function initUniPath() {
  const section = $('#tab-unipath');
  const formActions = [
    ['#up-cfg-form', saveConfig],
    ['#up-log-form', submitStudyLog],
    ['#up-to-form', submitTryout],
    ['#up-doc-form', submitChecklistItem],
    ['#up-journal-form', submitJournal],
    ['#up-link-form', submitLink],
    ['#up-cur-bulk-form', submitCurriculumBulk],
    ['#up-err-form', submitErrorLog]
  ];
  formActions.forEach(([selector, handler]) => {
    const form = $(selector);
    if (!form) return;
    form.addEventListener('submit', e => { e.preventDefault(); handler(); });
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input:not([type="radio"])')) { e.preventDefault(); handler(); } });
    const submitButton = form.querySelector('[data-submit]');
    if (submitButton) submitButton.addEventListener('click', handler);
  });

  $('#up-log-target').addEventListener('input', updateDebtPreview);
  $('#up-log-done').addEventListener('input', updateDebtPreview);
  $('#up-seed-docs').addEventListener('click', seedStandardChecklist);
  applyModeTheme();
  ['#up-log-date', '#up-to-date', '#up-j-date', '#up-err-when'].forEach(selector => { $(selector).value = todayStr(); });

  // Delegasi klik tunggal di #tab-unipath
  section.addEventListener('click', e => {
    const el = e.target.closest('[data-up]');
    if (!el) { if (slashMenu && !e.target.closest('#up-slash')) showSlashMenu(null); return; }
    const action = el.dataset.up, id = el.dataset.id;

    if (action === 'tab') {
      setActivePane(el.dataset.uptab);
    } else if (action === 'go-runs') {
      setTab('runs');
      window.scrollTo({ top: 0 });
    } else if (action === 'mode') {
      const next = normalizeSettings(uniData.settings);
      next.mode = el.dataset.mode === 'holiday' ? 'holiday' : 'school';
      saveSettings(next).then(() => toast('Mode ' + MODE_LABEL[next.mode] + ' aktif'));
    } else if (action === 'rchk') {
      const next = normalizeSettings(uniData.settings);
      const curChecks = getEffectiveRoutineChecks(next.mode);
      curChecks[el.dataset.rid] = !curChecks[el.dataset.rid];
      next.routineChecks[next.mode] = curChecks;
      next.checkDate = todayStr();
      saveSettings(next);
    } else if (action === 'pick-topic') {
      const next = normalizeSettings(uniData.settings);
      const key = 'd' + new Date().getDay();
      next.sessionNotes[next.mode][key] = el.dataset.topic;
      saveSettings(next).then(() => toast('Fokus hari ini diatur: ' + el.dataset.topic));
    } else if (action === 'reset-week') {
      resetWeek();
    } else if (action === 'edit-toggle') {
      if (uiState.editMode) toast('Mode Edit ditutup. Perubahan yang belum disimpan dibuang.');
      setEditMode(!uiState.editMode);
    } else if (action === 'sched-save') {
      saveScheduleDraft();
    } else if (action === 'sched-default') {
      resetScheduleToDefault();
    } else if (action === 'row-add') {
      uiState.scheduleDraft[uniData.settings.mode].routine.push({ id: 'r' + Date.now().toString(36), start: '08:00', end: '09:00', task: 'Aktivitas baru', reason: '', cat: 'Rutinitas' });
      renderTodayStrip();
      renderScheduleBoard();
    } else if (action === 'row-del') {
      uiState.scheduleDraft[uniData.settings.mode].routine.splice(+el.dataset.i, 1);
      renderTodayStrip();
      renderScheduleBoard();
    } else if (action === 'wtog') {
      const next = normalizeSettings(uniData.settings), checks = next.weeklyChecks[next.mode];
      checks[el.dataset.key] = !checks[el.dataset.key];
      saveSettings(next);
    } else if (action === 'cur-form-toggle') {
      toggleDrawer('up-cur-bulk-form', 'up-cur-add-toggle');
    } else if (action === 'cur-form-open') {
      if (uiState.activeCurSub !== 'ALL') $('#up-cur-add-sub').value = uiState.activeCurSub;
      setDrawer('up-cur-bulk-form', 'up-cur-add-toggle', true);
    } else if (action === 'err-form-toggle') {
      toggleDrawer('up-err-form', 'up-err-add-toggle');
    } else if (action === 'err-form-open') {
      setDrawer('up-err-form', 'up-err-add-toggle', true);
    } else if (action === 'jump-due') {
      setActivePane('hub');
      const due = getDueItems();
      if (due.dueErrors.length) {
        uiState.errDueOnly = true;
        renderErrors();
        $('#up-error-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (due.dueCur.length) {
        uiState.activeCurSub = due.dueCur[0].sub;
        renderCurriculum();
        $('#up-curriculum-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else if (action === 'cur-sub') {
      uiState.activeCurSub = uiState.activeCurSub === el.dataset.sub ? 'ALL' : el.dataset.sub;
      renderCurriculum();
    } else if (action === 'cur-del') {
      const next = uniData.curriculum.filter(c => c.id !== id);
      saveCurriculum(next).then(() => toast('Bab dihapus'));
    } else if (action === 'cur-rev') {
      const next = uniData.curriculum.map(c => c.id === id
        ? { ...c, status: 'Kuasai', nextReviewDate: '' }
        : c);
      saveCurriculum(next).then(() => toast('Bab dikuasai!'));
    } else if (action === 'err-kind') {
      uiState.errKindFilter = el.dataset.kind;
      renderErrors();
    } else if (action === 'err-due') {
      uiState.errDueOnly = !uiState.errDueOnly;
      renderErrors();
    } else if (action === 'err-mastered') {
      uiState.errShowMastered = !uiState.errShowMastered;
      renderErrors();
    } else if (action === 'err-srs') {
      const err = uniData.errors.find(x => x.id === id);
      if (!err) return;
      const stage = Number(err.reviewStage) || 0;
      const op = el.dataset.op;
      const update = op === 'pass'
        ? (stage >= 1
          ? { status: 'Mastered', reviewStage: 2, nextReviewDate: '', masteredAt: todayStr() }
          : { status: 'Understand but Unstable', reviewStage: 1, nextReviewDate: addDays(todayStr(), 7), masteredAt: '' })
        : { status: 'Not Understood', reviewStage: 0, nextReviewDate: addDays(todayStr(), 3), masteredAt: '' };
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', id), update)
        .then(() => toast(op === 'pass' ? (stage >= 1 ? 'Mantap! Masuk arsip Mastered.' : 'Lanjut tahap 2: review +7 hari.') : 'Dijadwalkan ulang +3 hari.')));
    } else if (action === 'cmd') {
      applySlashCommand(el.dataset.k);
    } else if (action === 't') {
      applyTableOperation(el);
    } else if (action === 'chk') {
      const block = noteEditor.blocks[+el.closest('.nb').dataset.i];
      block.c = !block.c;
      renderNoteBlocks();
      scheduleNoteSave();
    } else if (action === 'del') {
      runFirestoreAction(() => deleteDoc(doc(db, el.dataset.col, id)).then(() => toast('Dihapus')));
    } else if (action === 'doc') {
      const item = uniData.items.find(x => x.id === id);
      if (item) runFirestoreAction(() => updateDoc(doc(db, 'unipath', id), { done: !item.done }));
    }
  });

  // Delegasi perubahan inline (sesi harian, checkbox mingguan, status kurikulum & error log)
  section.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-up-slot-note]')) {
      const next = normalizeSettings(uniData.settings);
      next.sessionNotes[next.mode][t.dataset.upSlotNote] = t.value.trim();
      saveSettings(next);
    } else if (t.matches('[data-up-cur-status]')) {
      const id = t.dataset.upCurStatus;
      const status = t.value;
      const next = uniData.curriculum.map(c => c.id === id
        ? { ...c, status, nextReviewDate: status === 'Review' ? addDays(todayStr(), 3) : '' }
        : c);
      saveCurriculum(next).then(() => { if (status === 'Review') toast('Review dijadwalkan +3 hari.'); });
    } else if (t.matches('[data-up-err-type]')) {
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', t.dataset.upErrType), { errorType: t.value }));
    } else if (t.matches('[data-up-err-status]')) {
      const status = t.value;
      const isMastered = status === 'Mastered';
      const patch = isMastered
        ? { status, reviewStage: 2, nextReviewDate: '', masteredAt: todayStr() }
        : { status, reviewStage: 0, nextReviewDate: addDays(todayStr(), 3), masteredAt: '' };
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', t.dataset.upErrStatus), patch));
    }
  });

  // Mode Edit Jadwal: setiap ketikan masuk draft & menyinkronkan Briefing Hari Ini secara real-time
  section.addEventListener('input', e => { if (e.target.matches('[data-up-ed]')) applyScheduleEdit(e.target); });

  // Simpan inline note saat menekan Enter lalu lepas fokus
  section.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('[data-up-slot-note]')) {
      e.preventDefault();
      e.target.blur();
    }
  });

  let savedPane; try { savedPane = localStorage.getItem('tracksite.upTab'); } catch (e) {}
  setActivePane(UNIPATH_PANES.includes(savedPane) ? savedPane : 'hub');
  bindNoteEditorEvents();

  clearInterval(liveTimer);
  liveTimer = setInterval(updateLiveHighlight, 60000);
}

export function startUniPath() {
  const onErr = label => err => console.warn('UniPath listener (' + label + '):', err.message || err);

  onSnapshot(collectionRef('unipath'), snapshot => {
    uniData.items = snapshotToList(snapshot);
    publishData('unipath', uniData.items);
    renderAll();
  }, onErr('unipath'));

  onSnapshot(collectionRef('unipath_journal'), snapshot => {
    uniData.journalEntries = snapshotToList(snapshot);
    publishData('unipath_journal', uniData.journalEntries);
    renderAll();
  }, onErr('unipath_journal'));

  onSnapshot(doc(db, 'unipath_notes', 'canvas'), loadNoteSnapshot, onErr('unipath_notes'));

  onSnapshot(doc(db, 'settings', 'unipath'), snapshot => {
    uniData.settings = normalizeSettings(snapshot.exists() ? snapshot.data() : null);
    publishData('unipath_settings', uniData.settings);
    renderTodayStrip();
    renderScheduleBoard();
  }, onErr('settings/unipath'));

  onSnapshot(doc(db, 'settings', 'unipath_curriculum'), snapshot => {
    const raw = snapshot.exists() ? snapshot.data().items : [];
    uniData.curriculum = Array.isArray(raw) ? raw : [];
    renderTodayStrip();
    renderCurriculum();
  }, onErr('settings/unipath_curriculum'));

  onSnapshot(collectionRef('unipath_errors'), snapshot => {
    uniData.errors = snapshotToList(snapshot);
    publishData('unipath_errors', uniData.errors);
    renderTodayStrip();
    renderErrors();
    renderSubtestRadar(getConfig(), itemsOfKind('tryout').filter(t => isFinite(t.score)).sort(byDateDesc).reverse());
  }, onErr('unipath_errors'));

  onSnapshot(collectionRef('unipath_weeks'), snapshot => {
    uniData.weeks = snapshotToList(snapshot);
    renderWeeks();
  }, onErr('unipath_weeks'));
}