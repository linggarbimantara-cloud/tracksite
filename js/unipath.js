/* ==========================================================================
   UniPath 3.0 — ES Module (Briefing, Schedule Board, SNBT Hub, Peta Persiapan, Arena & Misi, Jurnal Energi)
   Koleksi Firestore:
     - "unipath" (config/log/doc/tryout/link/journal lama)
     - "unipath_journal"
     - "unipath_notes/canvas"
     - "settings/unipath" (mode, checks, sessionNotes, weekStart, schedules kustom, targetMode, weeklyQuota, streak freeze, bossFight, vision, roadmapStart)
     - "settings/unipath_prodi" (Matriks Rasionalisasi Pilihan Prodi)
     - "settings/unipath_curriculum" (daftar bab 7 subtes & review schedule)
     - "unipath_errors" (Error Log Journey: practice & tryout + SRS)
     - "unipath_weeks" (Arsip rekap mingguan saat Reset Pekan)
   Interface modul: initUniPath() dan startUniPath().
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc, setDoc, getDoc, deleteField } from "./core.js";
import { db, $, esc, icon, pad, DATE_RE, todayStr, toDate, daysFrom, toast, publishData, setTab, safeUrl } from './core.js';

/* ---------- Konstanta, Template Jadwal Notion & Daftar Subtes ---------- */
const MODE_LABEL = { school: 'Sekolah', holiday: 'Rumah' };
const SUBTESTS = [
  { code: 'PU', name: 'Penalaran Umum', short: 'Penalaran Umum', group: 'TPS', questions: 30, minutes: 30 },
  { code: 'PPU', name: 'Pengetahuan & Pemahaman Umum', short: 'Pengetahuan Umum', group: 'TPS', questions: 20, minutes: 15 },
  { code: 'PBM', name: 'Pemahaman Bacaan & Menulis', short: 'Bacaan & Menulis', group: 'TPS', questions: 20, minutes: 25 },
  { code: 'PK', name: 'Pengetahuan Kuantitatif', short: 'Kuantitatif', group: 'TPS', questions: 20, minutes: 20 },
  { code: 'LBI', name: 'Literasi Bahasa Indonesia', short: 'Literasi Indonesia', group: 'LIT', questions: 30, minutes: 42.5 },
  { code: 'LBE', name: 'Literasi Bahasa Inggris', short: 'Literasi Inggris', group: 'LIT', questions: 20, minutes: 20 },
  { code: 'PM', name: 'Penalaran Matematika', short: 'Penalaran Mat.', group: 'LIT', questions: 20, minutes: 42.5 }
];
const SUBTEST_GROUPS = [{ key: 'TPS', label: 'TPS' }, { key: 'LIT', label: 'Tes Literasi' }];
const SUBTEST_CODES = SUBTESTS.map(s => s.code);
const ERROR_TYPES = ['Conceptual', 'Reading', 'Careless', 'Time', 'Strategy'];
const ERROR_STATUSES = ['Not Understood', 'Understand but Unstable', 'Mastered'];
const CUR_STATUSES = ['Belum', 'Sedang', 'Review', 'Kuasai'];
const ROUTINE_CATS = ['Deep Work', 'Bimbel', 'Eksplorasi', 'Spiritual', 'Sekolah', 'Rutinitas'];
const TIMELINE_CATS = ['Deep Work', 'Bimbel', 'Eksplorasi'];

const DAY_NAMES_SCHOOL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_NAMES_HOLIDAY = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Senin -> Minggu/Ahad
const ENERGY_LEVELS = { high: '⚡ Tinggi', mid: '⚖️ Sedang', low: '🪫 Lelah' };
const PRESTUDY_ITEMS = ['HP silent', 'Target jelas', 'Air minum siap'];
const BOSS_METRICS = { questions: 'Soal selesai', errors: 'Error Mastered', chapters: 'Bab Kuasai', tryout: 'Tryout selesai' };
const ROADMAP_PHASES = [['Pondasi Materi', 0.4], ['Drill & Bedah Soal', 0.3], ['Full Try Out & Kecepatan', 0.2], ['Tapering & Mental', 0.1]];
const ERROR_DIAGNOSIS = {
  Careless: 'Penyebab #1 Careless — latih cek ulang 2 menit di akhir tiap blok soal.',
  Conceptual: 'Penyebab #1 Conceptual — kembali ke bab terkait di Kurikulum, kuasai konsep sebelum drill.',
  Time: 'Penyebab #1 Time — latih pacing dengan paket mini berwaktu.',
  Reading: 'Penyebab #1 Reading — biasakan menandai kata kunci & tujuan paragraf sebelum menjawab.',
  Strategy: 'Penyebab #1 Strategy — atur urutan: kerjakan soal mudah dulu, tandai yang sulit.'
};
const RANK_TITLES = [[9, 'Legenda UGM'], [6, 'Penakluk Gerbang Kampus'], [4, 'Bantara Pejuang UTBK'], [2, 'Pendaki Konsisten'], [1, 'Calon Petualang']];
const PENDAKIAN_POS = [['Start: Pos Persiapan', 'Niat & target kampus', 0], ['Pos 1: Fondasi', 'Bab & error mulai terkuasai', 500], ['Pos 2: Kemah Latihan', 'Soal & tryout rutin', 1250], ['Finish: Gerbang Kampus', 'Siap tempur UTBK', 2500]];
// 4 Kuadran Prioritas UTBK 2027. Urutan tampil: sulit dulu (P3 → P4), mudah sebagai penutup (P1 → P2).
const PRIORITY_ORDER = [3, 4, 1, 2];
const PRIORITY_CHOICES = [3, 1, 2, 4];
const PRIORITY_LABEL = { 3: 'P3 — Sulit & Sering Keluar', 4: 'P4 — Sulit & Jarang Keluar', 1: 'P1 — Mudah & Sering Keluar', 2: 'P2 — Mudah & Jarang Keluar' };
const CURRICULUM_FILTERS = [['ALL', 'Semua'], ['Belum', 'Belum'], ['Review', 'Review'], ['Kuasai', 'Kuasai']];

// Dataset resmi 149 materi: { subtes: { prioritas: [judul...] } }
const CURRICULUM_PRESET = {
  PU: {
    1: ['Menentukan Simpulan', 'Menentukan Pernyataan Benar - Salah', 'Menentukan Pernyataan Memperkuat & Memperlemah', 'Analisis Penyajian Data Berupa Grafik', 'Deret Pola Bilangan', 'Persentase', 'Operasi Bilangan Dasar'],
    2: ['Logika Analitik', 'Rasio dan Perbandingan', 'Modus Ponens dan Tollens', 'Perbandingan Senilai dan Berbalik Nilai', 'Aritmetika Sosial'],
    3: ['Silogisme', 'Pernyataan Mungkin Benar Mungkin Salah', 'Menentukan Kualitas Simpulan', 'Kesesuaian Pernyataan', 'Peluang Dasar', 'Hubungan Kausalitas']
  },
  PPU: {
    1: ['Makna Kata', 'Sinonim dan Antonim', 'Tata Kalimat', 'Perumpamaan', 'Makna Imbuhan', 'Melengkapi Kalimat Rumpang', 'Pola Kalimat', 'Frasa dan Klausa', 'Hubungan Antar Kata', 'Bahasa Panda', 'Kalimat Aktif dan Pasif', 'Menentukan Ungkapan yang Tepat', 'Tujuan Penulisan Kalimat'],
    2: ['Hiponim - Hipernim', 'Menentukan Pesan Tersirat', 'Kata Konotatif dan Denotatif', 'Kalimat Fakta dan Kalimat Opini', 'Sikap dan Tujuan Penulis'],
    3: ['Gagasan Utama dan Kalimat Utama', 'Menentukan Simpulan Teks', 'Hubungan Antar Paragraf', 'Kalimat Logis dan Tidak Logis', 'Melengkapi Gagasan Menjadi Padu']
  },
  PBM: {
    1: ['Aturan Tanda Baca', 'Penulisan Huruf Kapital dan Huruf Miring', 'Kata Baku dan Kata Serapan', 'Frasa dan Klausa', 'Kalimat Inti dan Inti Kalimat', 'Menentukan Judul Bacaan', 'Kata Rujukan', 'Aturan Penulisan Kata Asing'],
    2: ['Imbuhan', 'Aturan Penulisan Angka dan Bilangan', 'Kata Depan dan Partikel', 'Aturan Penulisan Kata Ulang', 'Struktur Kalimat', 'Penulisan Akronim dan Singkatan', 'Aturan Penulisan Kata Pemerinci'],
    3: ['Kalimat Utama dan Gagasan Utama', 'Kalimat Efektif', 'Konjungsi dan Kalimat Majemuk', 'Menyempurnakan Kalimat', 'Melengkapi Kalimat dan Menentukan Sisipan', 'Menyusun Kalimat Menjadi Paragraf Logis', 'Menentukan Makna Kalimat', 'Perluasan Kalimat dan Paragraf Padu', 'Makna Kata dan Bentuk Kalimat']
  },
  PK: {
    1: ['Fungsi Komposisi dan Invers', 'Matriks', 'Barisan Aritmatika', 'Barisan Geometri', 'Statistika', 'Operasi Bilangan', 'Operasi Aljabar Terdefinisi', 'Aturan Bilangan dan KPK FPB', 'Trigonometri', 'SPLDV dan SPLTV', 'Flow Chart', 'Mengurutkan Bilangan', 'Sudut dan Segitiga', 'Perbandingan dan Rasio'],
    2: ['Himpunan dan Diagram Venn', 'Kaidah Pencacahan', 'Limit', 'Turunan', 'Nilai Mutlak', 'Eksponen dan Bentuk Akar'],
    3: ['Persamaan Kuadrat', 'Peluang', 'Permutasi dan Kombinasi', 'Grafik Fungsi Linear', 'Grafik Fungsi Kuadrat', 'Bangun Datar dan Koordinat', 'Logaritma', 'Transformasi Geometri', 'Aritmetika Sosial'],
    4: ['Integral', 'Lingkaran']
  },
  LBI: {
    1: ['Menentukan Makna Kontekstual Kata', 'Sebab dan Akibat dalam Teks Eksplanasi', 'Mengidentifikasi Tujuan Penulis dan Sikap Penulis', 'Kesesuaian Pernyataan'],
    2: ['Menafsirkan Diagram Grafik / Tabel', 'Kelemahan Sebuah Paragraf', 'Pernyataan Implisit dan Eksplisit'],
    3: ['Analisis Unsur Teks', 'Mencari Info Relevan', 'Menyimpulkan Isi Bacaan', 'Gagasan Utama dan Gagasan Penjelas']
  },
  LBE: {
    1: ['True / False / Not Given Statement', "Author's Attitude or Opinion", 'Diagram / Chart', 'Restating Sentence / Phrase', 'Identifying Purpose', 'Identifying Tone and Style'],
    2: ['Gap Filling Exercise', 'Determining The Meaning of a Sentence in Context', 'Identifying the Theme of a Literary Text', 'Distinguishing Facts from Opinions'],
    3: ['Identifying Main Idea', 'Summary and Paraphrasing', 'Finding Synonyms or Antonyms', 'Comparing 2 Paragraphs or Text', 'Words Meaning', 'Determining The Relevance of Statements'],
    4: ['Predicting Outcomes', 'Identifying Cause and Effect Relationships']
  },
  PM: {
    1: ['Statistika', 'Peluang', 'Analisis Penyajian Data Berupa Grafik', 'Jarak, Kecepatan, dan Waktu', 'Koordinat Kartesius', 'Barisan dan Deret'],
    2: ['Bunga Majemuk', 'Soal Cerita KPK', 'Perbandingan dan Rasio', 'SPLTV'],
    3: ['Permutasi dan Kombinasi', 'Kaidah Pencacahan', 'Segitiga dan Kesebangunan', 'Aritmetika Sosial', 'Kesesuaian Pernyataan', 'Geometri Bangun Datar dan Ruang', 'Geometri Analitik', 'Menentukan Domain Fungsi', 'Analisis Soal Cerita Flowchart', 'Skala', 'Sistem Pertidaksamaan', 'Ruang Spasial'],
    4: ['Lingkaran dan Gerak Melingkar', 'Grafik Fungsi Kuadrat']
  }
};
const PRESET_ITEMS = Object.entries(CURRICULUM_PRESET).flatMap(([sub, byPriority]) =>
  Object.entries(byPriority).flatMap(([priority, titles]) => titles.map(title => ({ sub, priority: Number(priority), title }))));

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
    table: {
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
  weeks: [],
  prodi: []
};
const uiState = {
  activeCurSub: 'PU',
  curStatusFilter: 'ALL',
  curFocus: false,
  curOpen: {},
  presetBusy: false,
  errKindFilter: 'all',
  errShowMastered: false,
  errDueOnly: false,
  editMode: false,
  scheduleDraft: null,
  errChapterFilter: '',
  errBreakAll: false,
  balanceDays: 7,
  sim: null,
  simSig: '',
  preStudyOpen: false,
  preStudyChecks: [false, false, false],
  preDay: todayStr(),
  journalEnergy: '',
  prodiEditId: ''
};
const noteEditor = { blocks: [], dirty: false, saveTimer: null };
let slashMenu = null;
let liveTimer = null;
let lastRenderedDate = todayStr();

function defaultSettings() {
  return {
    mode: 'school',
    checkDate: '',
    weekStart: currentWeekStart(),
    routineChecks: { school: {}, holiday: {} },
    weeklyChecks: { school: {}, holiday: {} },
    sessionNotes: { school: {}, holiday: {} },
    microChecks: [false, false, false],
    schedules: { school: null, holiday: null },
    targetMode: 'weekly',
    weeklyQuota: 150,
    streakFreezeUsedWeek: '',
    streakFreezeDate: '',
    bossFight: null,
    visionPhotoUrl: '',
    visionDropNote: '',
    roadmapStart: ''
  };
}

// Guard angka: tidak pernah NaN/Infinity/negatif (bila min = 0) di tampilan maupun yang disimpan ke Firestore.
const toSafeNum = (value, fallback = 0, min = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, n) : fallback;
};

const MAX_URL_LENGTH = 2000;
// Validasi URL eksternal: tolak data:/javascript: (XSS & bengkak dokumen), hanya http(s).
function checkExternalUrl(raw, autoPrefix) {
  const text = String(raw || '').trim();
  if (/^(data|javascript|vbscript|file):/i.test(text)) return { error: 'Protokol data:/javascript: ditolak. Gunakan tautan http(s).' };
  if (text.length > MAX_URL_LENGTH) return { error: 'URL terlalu panjang (maks. ' + MAX_URL_LENGTH + ' karakter).' };
  const candidate = autoPrefix && !/^https?:\/\//i.test(text) ? 'https://' + text : text;
  const url = safeUrl(candidate);
  return url ? { url } : { error: 'URL tidak valid. Gunakan format https://...' };
}

const collectionRef = name => collection(db, name);
const itemsOfKind = kind => uniData.items.filter(item => item.kind === kind);
const byCreatedAt = (a, b) => (a.ts || 0) - (b.ts || 0);
const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0);
const formatDateId = dateStr => DATE_RE.test(dateStr || '') ? toDate(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const readValue = elementId => ($('#' + elementId)?.value || '').trim();
const isFormValid = formSelector => $(formSelector).reportValidity();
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
    ? { routine, bimbel: { ...base.bimbel, ...(raw.bimbel || {}) }, table: { ...base.table, ...(raw.table || raw.doing || {}) } }
    : { routine, rotation: { ...base.rotation, ...(raw.rotation || {}) } };
}

function sanitizeBoss(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    title: String(raw.title || '').slice(0, 80),
    metric: BOSS_METRICS[raw.metric] ? raw.metric : 'questions',
    target: Math.max(1, Math.round(toSafeNum(raw.target, 1))),
    weekStart: String(raw.weekStart || '')
  };
}

// Membaca skema baru (schedules/table) sekaligus skema lama (schedule/doing) agar data lama tidak hilang.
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
    schedules: {
      school: sanitizeSchedule(raw.schedules?.school, 'school') || sanitizeSchedule(raw.schedule?.school, 'school'),
      holiday: sanitizeSchedule(raw.schedules?.holiday, 'holiday') || sanitizeSchedule(raw.schedule?.holiday, 'holiday')
    },
    targetMode: raw.targetMode === 'daily' ? 'daily' : 'weekly',
    weeklyQuota: Math.max(1, Math.round(toSafeNum(raw.weeklyQuota)) || base.weeklyQuota),
    streakFreezeUsedWeek: String(raw.streakFreezeUsedWeek || ''),
    streakFreezeDate: String(raw.streakFreezeDate || ''),
    bossFight: sanitizeBoss(raw.bossFight),
    visionPhotoUrl: String(raw.visionPhotoUrl || ''),
    visionDropNote: String(raw.visionDropNote || ''),
    roadmapStart: DATE_RE.test(raw.roadmapStart || '') ? raw.roadmapStart : ''
  };
}

// Reset harian dilakukan secara visual dulu (0 silent write ke Firestore)
function getEffectiveRoutineChecks(mode) {
  return uniData.settings.checkDate === todayStr() ? { ...(uniData.settings.routineChecks[mode] || {}) } : {};
}

const getSavedSchedule = mode => uniData.settings.schedules?.[mode] || DEFAULT_SCHEDULE[mode];
const getSchedule = mode => (uiState.editMode && uiState.scheduleDraft ? uiState.scheduleDraft[mode] : getSavedSchedule(mode));

// Peta perubahan -> hanya field yang berubah ditulis (updateDoc dot-notation), agar laptop & HP tidak saling menimpa.
// Key yang dihapus (mis. Reset Pekan) memakai deleteField() — { merge: true } dengan {} tidak menghapus key lama.
const SETTINGS_LEAF_MAPS = ['routineChecks', 'weeklyChecks', 'sessionNotes'];

function buildSettingsPatch(base, next) {
  const patch = {}, differs = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  Object.keys(next).forEach(key => {
    if (SETTINGS_LEAF_MAPS.includes(key)) {
      ['school', 'holiday'].forEach(mode => {
        const before = base[key]?.[mode] || {}, after = next[key]?.[mode] || {};
        Object.keys(after).forEach(leaf => { if (differs(after[leaf], before[leaf])) patch[key + '.' + mode + '.' + leaf] = after[leaf]; });
        Object.keys(before).forEach(leaf => { if (!(leaf in after)) patch[key + '.' + mode + '.' + leaf] = deleteField(); });
      });
    } else if (key === 'schedules') {
      ['school', 'holiday'].forEach(mode => { if (differs(next.schedules[mode], base.schedules[mode])) patch['schedules.' + mode] = next.schedules[mode]; });
    } else if (differs(next[key], base[key])) patch[key] = next[key];
  });
  return patch;
}

function saveSettings(next) {
  const patch = buildSettingsPatch(normalizeSettings(uniData.settings), next);
  if (!Object.keys(patch).length) return Promise.resolve();
  patch.ts = Date.now();
  const ref = doc(db, 'settings', 'unipath');
  return runFirestoreAction(async () => {
    try {
      await updateDoc(ref, patch);
    } catch (error) {
      if (!error || error.code !== 'not-found') throw error;
      await setDoc(ref, { ...next, ts: patch.ts }, { merge: true }); // dokumen belum pernah dibuat
    }
  });
}

// Daftar item per-id (kurikulum, prodi): hanya perubahan lokal (tambah/ubah/hapus) yang digabung ke data terbaru di server.
async function saveItemList(docId, baseItems, nextItems) {
  const idOf = item => item && item.id, ref = doc(db, 'settings', docId);
  const baseJson = new Map(baseItems.map(item => [idOf(item), JSON.stringify(item)]));
  const nextIds = new Set(nextItems.map(idOf));
  const removed = new Set(baseItems.filter(item => !nextIds.has(idOf(item))).map(idOf));
  const upserts = nextItems.filter(item => baseJson.get(idOf(item)) !== JSON.stringify(item));
  if (!removed.size && !upserts.length) return;
  let remote = baseItems;
  try {
    const snap = await getDoc(ref);
    if (snap.exists() && Array.isArray(snap.data().items)) remote = snap.data().items;
  } catch (error) { console.warn('UniPath: gagal membaca ' + docId + ' sebelum merge, memakai data lokal.', error); }
  const merged = remote.filter(item => !removed.has(idOf(item)));
  upserts.forEach(item => {
    const index = merged.findIndex(existing => idOf(existing) === idOf(item));
    if (index >= 0) merged[index] = item; else merged.push(item);
  });
  await setDoc(ref, { items: merged, ts: Date.now() }, { merge: true });
}

function saveCurriculum(items) {
  return runFirestoreAction(() => saveItemList('unipath_curriculum', uniData.curriculum, items));
}

function getConfig() {
  const saved = itemsOfKind('config')[0] || {};
  return {
    id: saved.id || null,
    campus: saved.campus || 'S1 Akuntansi — UGM',
    exam: saved.exam || 'UTBK - SNBT',
    examDate: saved.examDate || '2027-04-21',
    why: saved.why || 'Menjadi ahli akuntansi & keuangan yang membanggakan serta bermanfaat luas.',
    targetScore: toSafeNum(saved.targetScore)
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
const subjectCode = text => {
  const t = String(text || '');
  const m = t.match(/\((PU|PPU|PBM|PK|LBI|LBE|PM)\)/) || t.match(/^(PU|PPU|PBM|PK|LBI|LBE|PM)\b/);
  return m ? m[1] : (SUBTESTS.find(s => t.includes(s.name))?.code || '');
};
const rankTitle = level => RANK_TITLES.find(([min]) => level >= min)[1];

// XP otomatis dari data yang sudah ter-load (tanpa input manual).
function computeXp() {
  const tryouts = itemsOfKind('tryout').filter(t => isFinite(t.score) && +t.score > 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.ts || 0) - (b.ts || 0));
  let best = 0, records = 0;
  tryouts.forEach((t, i) => { if (+t.score > best) { if (i > 0) records++; best = +t.score; } });
  const counts = {
    chapters: uniData.curriculum.filter(c => c.status === 'Kuasai').length,
    mastered: uniData.errors.filter(e => e.status === 'Mastered').length,
    errors: uniData.errors.length,
    solved: calculateDebt().totalSolved,
    journals: getAllJournals().length,
    docs: itemsOfKind('doc').filter(d => d.done).length,
    tryouts: tryouts.length,
    records
  };
  const parts = [
    ['Bab Kuasai', counts.chapters * 50], ['Error Mastered', counts.mastered * 25], ['Error tercatat', counts.errors * 10],
    ['Soal selesai', Math.floor(counts.solved / 10) * 15], ['Refleksi malam', counts.journals * 20],
    ['Berkas admission', counts.docs * 30], ['Tryout & rekor skor', counts.tryouts * 40 + counts.records * 50]
  ];
  const total = parts.reduce((sum, [, xp]) => sum + xp, 0);
  const level = Math.floor(total / 250) + 1, into = total % 250;
  return { total, parts, level, into, pct: into / 250 * 100, title: rankTitle(level), counts };
}

function computeActiveDates() {
  const dates = new Set(), add = d => { if (DATE_RE.test(d || '')) dates.add(d); };
  itemsOfKind('log').forEach(l => add(l.date));
  getAllJournals().forEach(j => add(j.date));
  uniData.errors.forEach(e => { add(e.when); add(e.masteredAt); });
  uniData.curriculum.forEach(c => add(c.lastTouched));
  if (uniData.settings.checkDate === todayStr() && Object.values(getEffectiveRoutineChecks(uniData.settings.mode)).some(Boolean)) add(todayStr());
  add(uniData.settings.streakFreezeDate); // hari bolong yang dijembatani Freeze
  return dates;
}

function computeStreak() {
  const active = computeActiveDates(), today = todayStr(), yesterday = addDays(today, -1);
  let current = 0, cursor = active.has(today) ? today : yesterday;
  while (active.has(cursor)) { current++; cursor = addDays(cursor, -1); }
  let best = 0, run = 0;
  const first = Array.from(active).sort()[0];
  if (first) for (let d = first; d <= today; d = addDays(d, 1)) { if (active.has(d)) { run++; best = Math.max(best, run); } else run = 0; }
  const freezeUsed = uniData.settings.streakFreezeUsedWeek === currentWeekStart();
  const canFreeze = !freezeUsed && !active.has(yesterday) && active.has(addDays(today, -2));
  return { active, current, best, freezeUsed, canFreeze };
}

function renderHeader(config, debtSummary) {
  const xp = computeXp(), streak = computeStreak();
  $('#up-campus-display').textContent = 'Target: ' + config.campus;
  $('#up-why-display').textContent = '"' + config.why + '"';
  [['campus', config.campus], ['exam', config.exam], ['date', config.examDate], ['why', config.why], ['score', config.targetScore || '']].forEach(([field, value]) => {
    const input = $('#up-cfg-' + field);
    if (input && document.activeElement !== input) input.value = value;
  });
  $('#up-rank-badge').textContent = 'Lv ' + xp.level + ' · ' + xp.title;
  $('#up-xp-fill').style.width = xp.pct.toFixed(1) + '%';
  $('#up-xp-text').textContent = xp.into + ' / 250 XP · total ' + xp.total;
  $('#up-streak-pill').textContent = '🔥 ' + streak.current + ' hari' + (streak.freezeUsed ? ' · ❄ Freeze terpakai' : streak.canFreeze ? ' · ❄ Freeze siap' : '');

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
    ['Mode Aktif', MODE_LABEL[uniData.settings.mode]]
  ];
  $('#up-top-stats').innerHTML = topStats.map(([label, value]) =>
    '<div class="panel stat"><span class="label">' + esc(label) + '</span><span class="value num">' + esc(value) + '</span></div>').join('');
}

function saveConfig() {
  if (!isFormValid('#up-cfg-form')) return;
  const existing = itemsOfKind('config')[0];
  const payload = {
    kind: 'config', campus: readValue('up-cfg-campus'), exam: readValue('up-cfg-exam'), examDate: readValue('up-cfg-date'),
    why: readValue('up-cfg-why'), targetScore: toSafeNum(readValue('up-cfg-score')), ts: Date.now()
  };
  return runFirestoreAction(() =>
    (existing ? updateDoc(doc(db, 'unipath', existing.id), payload) : addDoc(collectionRef('unipath'), payload))
      .then(() => toast('Target UniPath diperbarui!')));
}

/* ==========================================================================
   BLOK 2 — Briefing Hari Ini & Dual-Mode Schedule Board (Sekolah / Rumah, editable)
   ========================================================================== */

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
    ? [schedule.table[day]?.morning, schedule.table[day]?.topic]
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
  if (uiState.preDay !== todayStr()) { uiState.preDay = todayStr(); uiState.preStudyChecks = [false, false, false]; uiState.preStudyOpen = false; }
  const { mode } = uniData.settings;
  const today = new Date(), day = today.getDay();
  const preDone = uiState.preStudyChecks.filter(Boolean).length;
  const preStudyHtml = '<span class="up-pre-wrap"><button type="button" class="up-chip-btn' + (preDone === 3 ? ' is-ready' : '') + '" data-up="prestudy-toggle" aria-expanded="' + uiState.preStudyOpen + '">✓ Pre-Study ' + preDone + '/3</button>' +
    (uiState.preStudyOpen ? '<div class="up-pop" role="dialog" aria-label="Pre-Study">' + PRESTUDY_ITEMS.map((label, i) =>
      '<label class="up-pop-row"><input type="checkbox" data-up-pre="' + i + '"' + (uiState.preStudyChecks[i] ? ' checked' : '') + '><span>' + label + '</span></label>').join('') + '</div>' : '') + '</span>';
  const pills = focusPills(mode, day);
  const rincian = uniData.settings.sessionNotes[mode]?.['d' + day] || '';
  const sessions = getSchedule(mode).routine.filter(row => TIMELINE_CATS.includes(row.cat));
  const totalMinutes = sessions.reduce((sum, row) => sum + (durationMinutes(row.start, row.end) || 0), 0);
  const due = getDueItems();
  const suggestions = uniData.curriculum
    .filter(c => pills.some(p => p.code === c.sub) && (c.status === 'Belum' || c.status === 'Sedang'))
    .sort((a, b) => PRIORITY_ORDER.indexOf(priorityOf(a)) - PRIORITY_ORDER.indexOf(priorityOf(b))) // sulit dulu, mudah belakangan
    .slice(0, 2);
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
        preStudyHtml +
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
          '<div>' + toggleOrEdit('table', d, 'morning', schedule.table?.[d]?.morning, 'd' + d + '_a') + '</div>',
          '<div>' + toggleOrEdit('table', d, 'topic', schedule.table?.[d]?.topic, 'd' + d + '_b') + '</div>',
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
// Pergantian hari saat tab dibiarkan terbuka: segarkan default tanggal & semua tampilan berbasis hari (tanpa write ke Firestore).
function refreshForNewDay() {
  const previous = lastRenderedDate, today = todayStr();
  lastRenderedDate = today;
  ['#up-log-date', '#up-to-date', '#up-j-date', '#up-err-when'].forEach(selector => {
    const input = $(selector);
    if (input && document.activeElement !== input && (!input.value || input.value === previous)) input.value = today;
  });
  renderAll(); // Strip Hari Ini, Schedule Board, Kurikulum/Decay, Error Log jatuh tempo, dst.
}

function updateLiveHighlight() {
  if (lastRenderedDate !== todayStr()) {
    refreshForNewDay();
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
  next.schedules[mode] = sanitizeSchedule(cloneJson(uiState.scheduleDraft[mode]), mode);
  return saveSettings(next).then(() => { toast('Jadwal ' + MODE_LABEL[mode] + ' disimpan'); setEditMode(false); });
}

function resetScheduleToDefault() {
  const mode = uniData.settings.mode, next = normalizeSettings(uniData.settings);
  next.schedules[mode] = null;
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
      saveSettings(nextSettings)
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
const chapterOf = err => err.chapterId ? uniData.curriculum.find(c => c.id === err.chapterId) : null;

function touchChapter(chapterId) {
  if (!uniData.curriculum.some(c => c.id === chapterId)) return;
  return saveCurriculum(uniData.curriculum.map(c => c.id === chapterId ? { ...c, lastTouched: todayStr() } : c));
}

// Decay Indicator: <7 hari Segar, 7–14 Mulai pudar, >14 Perlu review.
function decayInfo(item) {
  if (item.status === 'Belum') return null;
  if (!DATE_RE.test(item.lastTouched || '')) return { cls: 'none', label: 'Belum disentuh', title: 'Belum ada catatan sentuhan' };
  const days = Math.max(0, -daysFrom(item.lastTouched));
  if (days < 7) return { cls: 'fresh', label: 'Segar', title: 'Segar · ' + days + ' hari lalu' };
  if (days <= 14) return { cls: 'warn', label: 'Mulai pudar', title: 'Mulai pudar · ' + days + ' hari lalu' };
  return { cls: 'stale', label: 'Perlu review · ' + days + ' hari lalu', title: 'Perlu review · ' + days + ' hari lalu' };
}

// Item lama tanpa field priority tetap aman: fallback ke P1.
const priorityOf = item => [1, 2, 3, 4].includes(Number(item.priority)) ? Number(item.priority) : 1;
const curKey = item => item.sub + '|' + String(item.title || '').toLowerCase().trim();
const formatMinutes = value => String(value).replace('.', ',');

function selectCurriculumSub(code) {
  uiState.activeCurSub = SUBTEST_CODES.includes(code) ? code : 'PU';
  PRIORITY_ORDER.forEach(p => { delete uiState.curOpen[uiState.activeCurSub + ':' + p]; }); // default: P3 terbuka, lainnya terlipat
  renderCurriculum();
}

function curriculumRowHtml(item, today) {
  const priority = priorityOf(item);
  const isDue = item.status === 'Review' && DATE_RE.test(item.nextReviewDate || '') && item.nextReviewDate <= today;
  const reviewBadge = item.status === 'Review' && item.nextReviewDate
    ? '<span class="pill ' + (isDue ? 'bad' : '') + '">' + (isDue ? 'Review Sekarang' : 'Rev ' + formatDateId(item.nextReviewDate)) + '</span>' : '';
  const decay = decayInfo(item);
  const errCount = uniData.errors.filter(e => e.chapterId === item.id && e.status !== 'Mastered').length;
  return '<div class="up-item up-cur-item' + (item.status === 'Kuasai' ? ' done' : '') + '">' +
    '<div class="up-cur-main"><b>' + esc(item.title) + '</b>' + reviewBadge +
      (decay ? '<span class="up-decay ' + decay.cls + '" title="' + esc(decay.title) + '"><i></i>' + esc(decay.label) + '</span>' : '') +
      (errCount ? '<button type="button" class="up-bl" data-up="chap-errors" data-id="' + esc(item.id) + '" title="Lihat error bab ini">⚠ ' + errCount + ' error</button>' : '') + '</div>' +
    '<div class="up-act">' +
      (isDue ? '<button type="button" class="up-mini-act" data-up="cur-rev" data-id="' + esc(item.id) + '" data-op="next">Mantap</button>' : '') +
      (item.status !== 'Belum' && !isDue ? '<button type="button" class="up-mini-act" data-up="cur-touch" data-id="' + esc(item.id) + '">' + (item.status === 'Review' ? 'Review ✓' : 'Sentuh') + '</button>' : '') +
      '<select class="up-prio-sel" data-prio="' + priority + '" data-up-cur-prio="' + esc(item.id) + '" aria-label="Prioritas">' +
        PRIORITY_CHOICES.map(n => '<option value="' + n + '"' + (n === priority ? ' selected' : '') + '>P' + n + '</option>').join('') + '</select>' +
      '<select class="up-inline-sel st-cur-' + slug(item.status) + '" data-up-cur-status="' + esc(item.id) + '" aria-label="Status materi">' +
        CUR_STATUSES.map(st => '<option value="' + st + '"' + (item.status === st ? ' selected' : '') + '>' + st + '</option>').join('') + '</select>' +
      '<button type="button" class="icon-btn danger" data-up="cur-del" data-id="' + esc(item.id) + '" aria-label="Hapus">' + icon('x') + '</button>' +
    '</div></div>';
}

function renderCurriculum() {
  const all = uniData.curriculum, today = todayStr();
  const active = SUBTEST_CODES.includes(uiState.activeCurSub) ? uiState.activeCurSub : 'PU';
  $('#up-cur-prog').textContent = all.filter(c => c.status === 'Kuasai').length + ' / ' + all.length + ' dikuasai';

  // 7 kartu subtes, dikelompokkan TPS & Tes Literasi
  $('#up-cur-cards').innerHTML = SUBTEST_GROUPS.map(group => {
    const subs = SUBTESTS.filter(sub => sub.group === group.key);
    const questions = subs.reduce((sum, sub) => sum + sub.questions, 0), minutes = subs.reduce((sum, sub) => sum + sub.minutes, 0);
    return '<div class="up-sub-group"><div class="up-sub-group-label">' + group.label + ' (' + questions + ' soal · ' + formatMinutes(minutes) + ' mnt)</div><div class="up-sub-cards">' +
      subs.map(sub => {
        const items = all.filter(c => c.sub === sub.code), mastered = items.filter(c => c.status === 'Kuasai').length;
        const percent = items.length ? Math.round(mastered / items.length * 100) : 0;
        return '<button type="button" class="up-sub-card' + (active === sub.code ? ' active' : '') + '" data-sub="' + sub.code + '" data-up="cur-sub" aria-pressed="' + (active === sub.code) + '">' +
          '<span class="up-sc-code">' + sub.code + '</span><span class="up-sc-name">' + esc(sub.short) + '</span>' +
          '<span class="up-sc-meta num">' + sub.questions + ' soal · ' + formatMinutes(sub.minutes) + ' mnt</span>' +
          '<span class="up-sc-count num">' + mastered + '/' + items.length + '</span><span class="up-sc-bar"><i style="width:' + percent + '%"></i></span></button>';
      }).join('') + '</div></div>';
  }).join('');

  // Filter cepat
  $('#up-cur-filters').innerHTML = CURRICULUM_FILTERS.map(([key, label]) =>
    '<button type="button" class="up-chip-btn' + (uiState.curStatusFilter === key ? ' active' : '') + '" data-up="cur-filter" data-f="' + key + '" aria-pressed="' + (uiState.curStatusFilter === key) + '">' + label + '</button>').join('') +
    '<span class="up-filter-sep"></span>' +
    '<button type="button" class="up-chip-btn' + (uiState.curFocus ? ' active' : '') + '" data-up="cur-focus" aria-pressed="' + uiState.curFocus + '">Fokus P3 & P1</button>';

  // Akordeon 4 kuadran untuk subtes terpilih (P3 terbuka otomatis)
  const forSub = all.filter(c => c.sub === active);
  const statusFilter = uiState.curStatusFilter;
  const passes = item => statusFilter === 'ALL' || (statusFilter === 'Belum' ? (item.status === 'Belum' || item.status === 'Sedang') : item.status === statusFilter);
  const addButton = '<button type="button" class="up-chip-btn" data-up="cur-form-open">+ Tambah Bab</button>';
  if (!forSub.length) {
    $('#up-cur-list').innerHTML = '<p class="empty">' + (all.length ? 'Belum ada bab untuk <b>' + active + '</b>. ' : 'Kurikulum masih kosong. ') +
      '<button type="button" class="up-chip-btn" data-up="cur-preset">Muat Kurikulum UTBK 2027</button> ' + addButton + '</p>';
    return;
  }
  $('#up-cur-list').innerHTML = PRIORITY_ORDER.filter(p => !(uiState.curFocus && (p === 2 || p === 4))).map(p => {
    const group = forSub.filter(c => priorityOf(c) === p);
    if (p === 4 && !group.length) return '';
    const mastered = group.filter(c => c.status === 'Kuasai').length, shown = group.filter(passes);
    const key = active + ':' + p, open = key in uiState.curOpen ? uiState.curOpen[key] : p === 3;
    return '<details class="up-prio" data-prio="' + p + '" data-cur-key="' + key + '"' + (open ? ' open' : '') + '>' +
      '<summary><span class="up-prio-title">' + PRIORITY_LABEL[p] + '</span><span class="up-prio-badge num">' + mastered + ' / ' + group.length + ' dikuasai</span></summary>' +
      '<div class="up-prio-body">' + (shown.length ? shown.map(item => curriculumRowHtml(item, today)).join('')
        : '<p class="muted up-prio-empty">' + (group.length ? 'Tidak ada bab pada filter ini.' : 'Belum ada bab di kuadran ini. ' + addButton) + '</p>') + '</div></details>';
  }).join('');
}

// Preset 1-klik: 149 materi, anti-duplikat sub + judul (huruf kecil, trim). Progres yang sudah ada tidak tertimpa.
async function loadCurriculumPreset() {
  if (uiState.presetBusy) return;
  uiState.presetBusy = true;
  try {
    const ref = doc(db, 'settings', 'unipath_curriculum');
    let current = uniData.curriculum;
    try {
      const snap = await getDoc(ref);
      if (snap.exists() && Array.isArray(snap.data().items)) current = snap.data().items;
    } catch (error) { console.warn('UniPath: gagal membaca kurikulum sebelum preset, memakai data lokal.', error); }
    const existing = new Set(current.map(curKey));
    const stamp = Date.now().toString(36);
    const fresh = [];
    PRESET_ITEMS.forEach((item, index) => {
      if (existing.has(curKey(item))) return;
      existing.add(curKey(item));
      fresh.push({ id: 'k_' + stamp + '_' + index, sub: item.sub, title: item.title, status: 'Belum', priority: item.priority, nextReviewDate: '', lastTouched: '' });
    });
    if (!fresh.length) return toast('Semua materi preset sudah ada.');
    await setDoc(ref, { items: current.concat(fresh), ts: Date.now() }, { merge: true });
    toast(fresh.length + ' materi baru ditambahkan (dari ' + PRESET_ITEMS.length + ').');
  } catch (error) {
    console.error(error);
    toast('Gagal memuat kurikulum ke Cloud', 'error');
  } finally {
    uiState.presetBusy = false;
  }
}

function submitCurriculumBulk() {
  const lines = ($('#up-cur-bulk-text').value || '').split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  if (!lines.length) return toast('Masukkan minimal 1 nama bab.', 'error');

  const sub = $('#up-cur-add-sub').value;
  const priority = [1, 2, 3, 4].includes(Number($('#up-cur-add-prio').value)) ? Number($('#up-cur-add-prio').value) : 1;
  const existing = new Set(uniData.curriculum.filter(c => c.sub === sub).map(c => c.title.toLowerCase()));
  const added = [];
  lines.forEach((title, i) => {
    const key = title.toLowerCase();
    if (existing.has(key)) return;
    existing.add(key);
    added.push({ id: 'c_' + Date.now().toString(36) + '_' + i + '_' + Math.random().toString(36).slice(2, 5), sub, title: title.slice(0, 120), status: 'Belum', priority, nextReviewDate: '', lastTouched: '' });
  });
  if (!added.length) return toast('Semua bab tersebut sudah ada di ' + sub + '.');
  return saveCurriculum(uniData.curriculum.concat(added)).then(() => {
    $('#up-cur-bulk-text').value = '';
    toast(added.length + ' bab ditambahkan ke ' + sub + ' (P' + priority + ')!');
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

  const filterChapter = uniData.curriculum.find(c => c.id === uiState.errChapterFilter);
  $('#up-err-filters').innerHTML =
    '<div class="up-seg">' +
      [['all', 'Semua'], ['practice', 'Practice'], ['tryout', 'Try Out']].map(([k, label]) =>
        '<button type="button" class="' + (uiState.errKindFilter === k ? 'active' : '') + '" data-up="err-kind" data-kind="' + k + '">' + label + '</button>').join('') +
    '</div>' +
    '<div class="up-err-toggles">' +
      (filterChapter ? '<button type="button" class="up-chip-btn active" data-up="err-chap-clear">Bab: ' + esc(filterChapter.title) + ' ✕</button>' : '') +
      '<button type="button" class="up-chip-btn' + (uiState.errDueOnly ? ' is-due active' : '') + '" data-up="err-due">Jatuh Tempo (' + dueCount + ')</button>' +
      '<button type="button" class="up-chip-btn' + (uiState.errShowMastered ? ' active' : '') + '" data-up="err-mastered">Arsip Mastered (' + mastered + ')</button>' +
    '</div>';

  const filtered = uniData.errors
    .filter(e => uiState.errKindFilter === 'all' || e.kind === uiState.errKindFilter)
    .filter(e => !uiState.errChapterFilter || e.chapterId === uiState.errChapterFilter)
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
          (chapterOf(err) ? '<span class="up-ch-tag" title="Bab terkait">📎 ' + esc(chapterOf(err).title) + '</span>' : '') +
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
  fillErrChapterOptions();
}

// Dropdown "Tautkan Bab" terfilter otomatis sesuai SubTest terpilih
function fillErrChapterOptions() {
  const select = $('#up-err-chapter'), sub = $('#up-err-sub')?.value;
  if (!select) return;
  const previous = select.value;
  const chapters = uniData.curriculum.filter(c => c.sub === sub);
  select.innerHTML = '<option value="">— tanpa tautan —</option>' + chapters.map(c => '<option value="' + esc(c.id) + '">' + esc(c.title) + '</option>').join('');
  if (chapters.some(c => c.id === previous)) select.value = previous;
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
  const chapterId = $('#up-err-chapter')?.value || '';
  if (chapterId) payload.chapterId = chapterId;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath_errors'), payload).then(() => {
      if (isMastered && chapterId) touchChapter(chapterId);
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

function weeklyQuotaSummary() {
  const ws = [uniData.settings.weekStart, currentWeekStart()].sort().pop();
  const done = itemsOfKind('log').filter(l => (l.date || '') >= ws).reduce((sum, l) => sum + Math.max(0, +l.doneCount || 0), 0);
  const quota = uniData.settings.weeklyQuota;
  return { ws, done, quota, left: Math.max(0, quota - done) };
}

function updateDebtPreview() {
  const targetEl = $('#up-log-target'), doneEl = $('#up-log-done');
  if (!targetEl || !doneEl) return;
  const solvedToday = Math.max(0, parseInt(doneEl.value, 10) || 0);
  if (uniData.settings.targetMode === 'weekly') {
    const q = weeklyQuotaSummary();
    $('#up-today-load').textContent = 'Kuota Pekan: ' + q.done + ' / ' + q.quota;
    $('#up-calc-preview').textContent = 'Setoran ' + solvedToday + ' soal → sisa kuota pekan ini: ' + Math.max(0, q.left - solvedToday) + ' soal.';
    return;
  }
  const { debt } = calculateDebt();
  const newTarget = Math.max(0, parseInt(targetEl.value, 10) || 0);
  $('#up-today-load').textContent = 'Beban Hari Ini: ' + (debt + newTarget) + ' Soal';
  $('#up-calc-preview').textContent = 'Utang lama (' + debt + ') + target baru (' + newTarget + ') = ' + (debt + newTarget) +
    '. Dikerjakan ' + solvedToday + ' → utang terkunci besok: ' + Math.max(0, debt + newTarget - solvedToday) + ' soal.';
}

// Satu form, dua mode: Kuota Mingguan (default) / Utang Harian
function renderTargetSoal(debtSummary) {
  const weekly = uniData.settings.targetMode === 'weekly';
  document.querySelectorAll('#tab-unipath [data-up="tmode"]').forEach(btn => {
    const on = btn.dataset.tm === uniData.settings.targetMode;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('#up-quota-box').hidden = !weekly;
  $('#up-quota-form').hidden = !weekly;
  $('#up-debt-box').hidden = weekly;
  $('#up-log-target-field').hidden = weekly;
  if (weekly) {
    const q = weeklyQuotaSummary();
    const daysLeft = 7 - ((new Date().getDay() + 6) % 7); // hari tersisa pekan ini (termasuk hari ini)
    $('#up-quota-bar').style.width = Math.min(100, Math.round(q.done / q.quota * 100)) + '%';
    $('#up-quota-text').textContent = q.done + ' / ' + q.quota + ' soal pekan ini';
    $('#up-quota-sub').textContent = q.left > 0
      ? 'Sisa ' + q.left + ' soal fleksibel · ≈ ' + Math.ceil(q.left / daysLeft) + ' soal/hari untuk ' + daysLeft + ' hari tersisa'
      : 'Kuota pekan ini tuntas! Soal berikutnya jadi bonus.';
    const input = $('#up-quota-input');
    if (input && document.activeElement !== input) input.value = q.quota;
  }
  updateDebtPreview();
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
  const weekly = uniData.settings.targetMode === 'weekly';
  const target = weekly ? 0 : Math.max(0, parseInt($('#up-log-target').value, 10) || 0);
  const doneCount = Math.max(0, parseInt($('#up-log-done').value, 10) || 0);
  if (!target && !doneCount) return toast('Masukkan jumlah soal.', 'error');
  const debtBefore = calculateDebt().debt, debtAfter = Math.max(0, debtBefore + target - doneCount);
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'log', date: $('#up-log-date').value || todayStr(), subject: $('#up-log-sub').value, target, doneCount, debtBefore, debtAfter, ts: Date.now() })
      .then(() => {
        $('#up-log-target').value = ''; $('#up-log-done').value = '';
        toast(weekly ? 'Setoran ' + doneCount + ' soal tercatat.' : debtAfter > 0 ? 'Sisa ' + debtAfter + ' soal dikunci ke utang besok.' : 'Target tuntas tanpa utang!');
      }));
}

function submitTryout() {
  if (!isFormValid('#up-to-form')) return;
  const subScores = {};
  SUBTEST_CODES.forEach(code => {
    const val = toSafeNum(readValue('up-to-sub-' + code.toLowerCase()));
    if (val > 0) subScores[code] = val;
  });
  const subKeys = Object.keys(subScores);
  let totalScore = toSafeNum(readValue('up-to-score'));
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
  const custom = itemsOfKind('link').sort(byCreatedAt).map(link => ({ name: link.name, url: safeUrl(link.url) || '#', category: 'Link Saya', id: link.id }));
  $('#up-links').innerHTML = builtIn.concat(custom).map(link =>
    '<div class="up-link"><a href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(link.name) + '</strong>' +
    '<span class="muted">' + esc(link.category) + (link.isSearch ? ' • hasil pencarian' : '') + '</span></a>' +
    (link.id ? deleteButton('unipath', link.id) : '') + '</div>').join('');
}

function submitLink() {
  if (!isFormValid('#up-link-form')) return;
  const checked = checkExternalUrl(readValue('up-link-url'), true);
  if (checked.error) return toast(checked.error, 'error');
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'link', name: readValue('up-link-name'), url: checked.url, ts: Date.now() })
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
  const selection = getSelection();
  if (!selection) return;
  const range = document.createRange();
  const textNode = editable.firstChild;
  if (textNode && textNode.nodeType === 3) {
    range.setStart(textNode, Math.min(offset == null ? textNode.length : offset, textNode.length));
    range.collapse(true);
  } else { // blok kosong / hanya <br>: tidak ada text node
    range.selectNodeContents(editable);
    range.collapse(false);
  }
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
    const text = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/\s*\n\s*/g, ' ');
    if (!text) return;
    let inserted = false;
    try { inserted = document.execCommand('insertText', false, text); } catch (error) { inserted = false; }
    if (inserted) return;
    // Fallback Selection/Range bila execCommand gagal/tidak didukung
    const selection = getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    const host = e.target.closest ? e.target.closest('.nb-in, [data-r]') : null;
    if (host) host.dispatchEvent(new Event('input', { bubbles: true })); // sinkronkan model & autosave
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
   BLOK 8 — Peta Persiapan lanjutan: Roadmap, Error Breakdown, Subject Balance, Simulator, Prodi
   ========================================================================== */
function renderRoadmap(config) {
  const el = $('#up-roadmap'), startInput = $('#up-roadmap-start');
  if (startInput && document.activeElement !== startInput) startInput.value = uniData.settings.roadmapStart || '';
  if (!DATE_RE.test(config.examDate || '')) {
    el.innerHTML = '<p class="empty">Atur tanggal ujian di Pengaturan Target untuk mengaktifkan roadmap.</p>';
    $('#up-roadmap-sub').textContent = '';
    return;
  }
  const end = config.examDate;
  let start = uniData.settings.roadmapStart || addDays(end, -182); // default ±6 bulan sebelum hari-H
  if (start >= end) start = addDays(end, -182);
  const dayMs = 864e5;
  const total = Math.max(1, Math.round((toDate(end) - toDate(start)) / dayMs));
  const elapsed = Math.min(total, Math.max(0, Math.round((toDate(todayStr()) - toDate(start)) / dayMs)));
  let cumulative = 0;
  const phases = ROADMAP_PHASES.map(([name, share], i) => {
    const from = cumulative * total, to = (cumulative + share) * total;
    cumulative += share;
    return { i, name, share, from, to, fill: Math.min(100, Math.max(0, (elapsed - from) / (to - from) * 100)) };
  });
  const current = phases.findIndex(p => elapsed < p.to);
  el.innerHTML = phases.map(p => {
    const isNow = p.i === current;
    const state = isNow ? '<span class="up-phase-now">Sekarang · sisa ' + Math.max(0, Math.ceil(p.to - elapsed)) + ' hari</span>'
      : '<span class="up-phase-state">' + (p.fill >= 100 ? 'Selesai ✓' : 'Mendatang') + '</span>';
    return '<div class="up-phase' + (isNow ? ' current' : '') + (p.fill >= 100 ? ' done' : '') + '" style="flex:' + (p.share * 100) + ' 1 0">' +
      '<div class="up-phase-bar"><i style="width:' + p.fill.toFixed(0) + '%"></i></div>' +
      '<b>' + (p.i + 1) + '. ' + esc(p.name) + '</b>' +
      '<span class="muted num">' + formatDateId(addDays(start, Math.round(p.from))) + ' – ' + formatDateId(addDays(start, Math.round(p.to))) + '</span>' + state + '</div>';
  }).join('');
  $('#up-roadmap-sub').textContent = 'Mulai ' + formatDateId(start) + ' → Hari-H ' + formatDateId(end) + ' · ' + (total - elapsed) + ' hari tersisa';
}

function renderErrorBreakdown() {
  const list = uniData.errors.filter(e => uiState.errBreakAll || e.status !== 'Mastered');
  const counts = Object.fromEntries(ERROR_TYPES.map(type => [type, list.filter(e => e.errorType === type).length]));
  const total = list.length, top = ERROR_TYPES.slice().sort((a, b) => counts[b] - counts[a])[0];
  $('#up-break-toggle').textContent = uiState.errBreakAll ? 'Semua error' : 'Error aktif';
  $('#up-err-break').innerHTML = total ? ERROR_TYPES.map(type => {
    const pct = Math.round(counts[type] / total * 100);
    return '<div class="up-hbar" data-type="' + type + '"><span class="up-hbar-label">' + type + '</span><span class="up-hbar-track"><i style="width:' + pct + '%"></i></span><span class="up-hbar-val num">' + counts[type] + ' · ' + pct + '%</span></div>';
  }).join('') : '<p class="empty">Belum ada error ' + (uiState.errBreakAll ? '' : 'aktif ') + 'tercatat.</p>';
  $('#up-err-diagnosis').textContent = total ? ERROR_DIAGNOSIS[top] : '';
}

// Aktivitas per subtes = soal selesai + 3×error + 5×bab disentuh dalam jendela hari terpilih.
function computeBalance(days) {
  const from = addDays(todayStr(), -(days - 1)), tally = {};
  SUBTESTS.forEach(sub => { tally[sub.code] = { solved: 0, errors: 0, touched: 0 }; });
  itemsOfKind('log').filter(l => (l.date || '') >= from).forEach(l => { const code = subjectCode(l.subject); if (tally[code]) tally[code].solved += Math.max(0, +l.doneCount || 0); });
  uniData.errors.filter(e => (e.when || '') >= from).forEach(e => { if (tally[e.subtest]) tally[e.subtest].errors++; });
  uniData.curriculum.filter(c => (c.lastTouched || '') >= from).forEach(c => { if (tally[c.sub]) tally[c.sub].touched++; });
  return SUBTESTS.map(sub => ({ ...sub, ...tally[sub.code], points: tally[sub.code].solved + tally[sub.code].errors * 3 + tally[sub.code].touched * 5 }));
}

function renderBalance() {
  document.querySelectorAll('#tab-unipath [data-up="balance-days"]').forEach(btn => {
    const on = +btn.dataset.days === uiState.balanceDays;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const rows = computeBalance(uiState.balanceDays), max = Math.max(1, ...rows.map(r => r.points));
  $('#up-balance').innerHTML = rows.map(r =>
    '<div class="up-hbar up-bal' + (r.points === 0 ? ' blind' : '') + '" data-sub="' + r.code + '" title="' + r.solved + ' soal · ' + r.errors + ' error · ' + r.touched + ' bab disentuh">' +
    '<span class="up-sp" data-sub="' + r.code + '">' + r.code + '</span><span class="up-hbar-track"><i style="width:' + Math.round(r.points / max * 100) + '%"></i></span>' +
    '<span class="up-hbar-val num">' + (r.points === 0 ? 'Blind spot' : r.points + ' poin') + '</span></div>').join('');
}

function simBaseline() {
  const latest = itemsOfKind('tryout').filter(t => t.scores && Object.keys(t.scores).length).sort(byDateDesc)[0];
  const base = {};
  SUBTEST_CODES.forEach(code => { base[code] = (v => v > 0 ? v : 550)(toSafeNum(latest?.scores?.[code])); });
  return { base, sig: JSON.stringify(base) + (latest ? latest.id : '') };
}

function updateSimResult() {
  const config = getConfig(), values = SUBTEST_CODES.map(code => uiState.sim[code]);
  const average = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const gap = config.targetScore ? average - config.targetScore : null;
  $('#up-sim-result').innerHTML = '<strong class="num">' + average + '</strong><span class="muted">proyeksi rata-rata</span>' +
    (gap === null ? '<span class="pill">Atur target skor</span>' : gap >= 0 ? '<span class="pill good">Tembus +' + gap + '</span>' : '<span class="pill bad">Kurang ' + (-gap) + ' poin</span>');
}

// Murni di memori: 0 Firestore write. Slider hanya dibangun ulang bila baseline berubah.
function renderSimulator() {
  const { base, sig } = simBaseline();
  if (uiState.simSig !== sig) {
    uiState.sim = { ...base };
    uiState.simSig = sig;
    $('#up-sim-sliders').innerHTML = SUBTESTS.map(sub =>
      '<label class="up-sim-row" data-sub="' + sub.code + '"><span class="up-sp" data-sub="' + sub.code + '">' + sub.code + '</span>' +
      '<input type="range" min="300" max="1000" step="5" value="' + base[sub.code] + '" data-up-sim="' + sub.code + '" aria-label="Skor ' + sub.code + '">' +
      '<output class="num">' + base[sub.code] + '</output></label>').join('');
  }
  updateSimResult();
}

function recentTryoutAvg() {
  const recent = itemsOfKind('tryout').filter(t => isFinite(t.score) && +t.score > 0).sort(byDateDesc).slice(0, 3);
  return recent.length ? Math.round(recent.reduce((a, t) => a + (+t.score), 0) / recent.length) : null;
}

function saveProdi(items) {
  return runFirestoreAction(() => saveItemList('unipath_prodi', uniData.prodi, items));
}

function renderProdi() {
  const avg = recentTryoutAvg();
  const items = uniData.prodi.slice().sort((a, b) => (+a.priority || 99) - (+b.priority || 99));
  $('#up-prodi-count').textContent = items.length ? items.length + ' pilihan' : '';
  $('#up-prodi-avg').textContent = avg === null ? '' : 'Rata-rata 3 TO terakhir: ' + avg;
  $('#up-prodi-list').innerHTML = items.length
    ? '<div class="up-scroll"><div class="up-prodi-t"><div class="up-t-head up-prodi-row">' +
      ['#', 'Jalur', 'Kampus & Prodi', 'Daya Tampung', 'Keketatan', 'Skor Aman', 'Deadline', 'Gap vs Avg TO', 'Catatan', ''].map(h => '<span>' + h + '</span>').join('') + '</div>' +
      items.map(p => {
        const gap = avg !== null && +p.safeScore > 0 ? avg - +p.safeScore : null;
        return '<div class="up-prodi-row"><b class="num">' + esc(p.priority) + '</b><span class="up-track-pill" data-track="' + esc(p.track) + '">' + esc(p.track) + '</span>' +
          '<span><b>' + esc(p.prodi) + '</b><br><span class="muted">' + esc(p.campus) + '</span></span><span class="num">' + esc(p.quota || '—') + '</span><span>' + esc(p.tightness || '—') + '</span>' +
          '<span class="num">' + (+p.safeScore > 0 ? esc(p.safeScore) : '—') + '</span><span class="num">' + (p.deadline ? formatDateId(p.deadline) : '—') + '</span>' +
          '<span class="num ' + (gap === null ? 'muted' : gap >= 0 ? 'pos' : 'neg') + '">' + (gap === null ? '—' : (gap >= 0 ? 'Aman +' : 'Kurang ') + Math.abs(gap)) + '</span>' +
          '<span class="muted">' + esc(p.notes || '') + '</span>' +
          '<span class="up-act"><button type="button" class="up-mini-act" data-up="prodi-edit" data-id="' + esc(p.id) + '">Edit</button>' +
          '<button type="button" class="icon-btn danger" data-up="prodi-del" data-id="' + esc(p.id) + '" aria-label="Hapus pilihan">' + icon('x') + '</button></span></div>';
      }).join('') + '</div></div>'
    : '<p class="empty">Belum ada pilihan prodi. <button type="button" class="up-chip-btn" data-up="prodi-form-open">+ Tambah Pilihan</button></p>';
}

function resetProdiForm() {
  uiState.prodiEditId = '';
  ['priority', 'campus', 'prodi', 'quota', 'tight', 'safe', 'deadline', 'notes'].forEach(f => { $('#up-prodi-' + f).value = ''; });
  $('#up-prodi-submit').textContent = 'Simpan Pilihan';
}

function submitProdi() {
  if (!isFormValid('#up-prodi-form')) return;
  const item = {
    id: uiState.prodiEditId || 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    priority: toSafeNum(readValue('up-prodi-priority')) || uniData.prodi.length + 1, track: $('#up-prodi-track').value,
    campus: readValue('up-prodi-campus'), prodi: readValue('up-prodi-prodi'), quota: readValue('up-prodi-quota'),
    tightness: readValue('up-prodi-tight'), safeScore: toSafeNum(readValue('up-prodi-safe')),
    deadline: $('#up-prodi-deadline').value || '', notes: readValue('up-prodi-notes')
  };
  const items = uiState.prodiEditId ? uniData.prodi.map(p => p.id === item.id ? item : p) : uniData.prodi.concat(item);
  return saveProdi(items).then(() => { resetProdiForm(); toast('Pilihan prodi tersimpan!'); });
}

/* ==========================================================================
   BLOK 9 — Arena & Misi: Streak, Boss Fight, Pendakian + XP, Badges, Vision Wall
   ========================================================================== */
function renderStreakCard() {
  const streak = computeStreak(), today = todayStr();
  let cells = '';
  for (let i = 27; i >= 0; i--) {
    const d = addDays(today, -i), on = streak.active.has(d);
    cells += '<span class="up-hm' + (on ? ' on' : '') + (d === today ? ' today' : '') + '" title="' + esc(formatDateId(d) + (on ? ' · aktif' : '')) + '"></span>';
  }
  $('#up-streak-body').innerHTML =
    '<div class="up-streak-stats"><div><strong class="num">' + streak.current + '</strong><span class="muted">streak saat ini</span></div>' +
    '<div><strong class="num">' + streak.best + '</strong><span class="muted">streak terbaik</span></div></div>' +
    '<div class="up-hm-grid" role="img" aria-label="Aktivitas 28 hari terakhir">' + cells + '</div>' +
    '<div class="up-freeze-row"><button type="button" class="btn btn-quiet up-tool-btn" data-up="streak-freeze"' + (streak.canFreeze ? '' : ' disabled') + '>❄ Gunakan Freeze</button>' +
    '<span class="muted">' + (streak.freezeUsed ? 'Freeze pekan ini sudah terpakai.' : streak.canFreeze ? 'Jembatani hari kemarin yang bolong (1× per pekan).' : 'Freeze aktif bila kemarin bolong setelah ada aktivitas.') + '</span></div>';
}

function getBoss() {
  const boss = uniData.settings.bossFight || {};
  return { title: boss.title || 'Boss Pekan Ini', metric: BOSS_METRICS[boss.metric] ? boss.metric : 'questions', target: Math.max(1, toSafeNum(boss.target) || uniData.settings.weeklyQuota || 150) };
}

function bossProgress(boss) {
  const ws = currentWeekStart();
  if (boss.metric === 'errors') return uniData.errors.filter(e => e.status === 'Mastered' && (e.masteredAt || '') >= ws).length;
  if (boss.metric === 'chapters') return uniData.curriculum.filter(c => c.status === 'Kuasai' && (c.lastTouched || '') >= ws).length;
  if (boss.metric === 'tryout') return itemsOfKind('tryout').filter(t => (t.date || '') >= ws).length;
  return itemsOfKind('log').filter(l => (l.date || '') >= ws).reduce((sum, l) => sum + Math.max(0, +l.doneCount || 0), 0);
}

function renderBossCard() {
  const boss = getBoss(), progress = bossProgress(boss), hp = Math.max(0, boss.target - progress);
  const dealt = Math.min(100, Math.round(progress / boss.target * 100));
  $('#up-boss-card').innerHTML =
    '<div class="up-boss-head"><b>👹 ' + esc(boss.title) + '</b><span class="pill' + (hp === 0 ? ' good' : '') + '">' + (hp === 0 ? 'Boss Tumbang!' : 'HP ' + hp + ' / ' + boss.target) + '</span></div>' +
    '<div class="up-boss-hp"><i style="width:' + (100 - dealt) + '%"></i></div>' +
    '<p class="muted">' + BOSS_METRICS[boss.metric] + ': <b class="num">' + progress + '</b> dari ' + boss.target + ' pekan ini (sejak ' + formatDateId(currentWeekStart()) + ')</p>';
  const form = $('#up-boss-form');
  if (!form.contains(document.activeElement)) {
    $('#up-boss-title').value = uniData.settings.bossFight?.title || '';
    $('#up-boss-metric').value = boss.metric;
    $('#up-boss-target').value = boss.target;
  }
}

function saveBoss() {
  if (!isFormValid('#up-boss-form')) return;
  const next = normalizeSettings(uniData.settings);
  next.bossFight = { title: readValue('up-boss-title'), metric: $('#up-boss-metric').value, target: Math.max(1, toSafeNum(readValue('up-boss-target')) || 1), weekStart: currentWeekStart() };
  return saveSettings(next).then(() => { setDrawer('up-boss-form', 'up-boss-toggle', false); toast('Boss Fight diperbarui!'); });
}

function renderPendakian(xp) {
  const finish = PENDAKIAN_POS[PENDAKIAN_POS.length - 1][2];
  const pct = Math.min(100, Math.round(xp.total / finish * 100));
  $('#up-progress-fill').style.width = pct + '%';
  $('#up-hiker-pin').style.left = pct + '%';
  $('#up-hiker-pin').textContent = (pct >= 100 ? '🏛️ ' : '🎒 ') + pct + '%';
  $('#up-map-nodes').innerHTML = PENDAKIAN_POS.map(([label, sub, min]) =>
    '<div class="up-node' + (xp.total >= min ? ' reached' : '') + '"><strong>' + (xp.total >= min ? '✓ ' : '○ ') + esc(label) + '</strong><span>' + esc(sub) + (min ? ' · ' + min + ' XP' : '') + '</span></div>').join('');
  $('#up-xp-list').innerHTML = xp.parts.map(([label, value]) =>
    '<li><span>' + esc(label) + '</span><b class="num">+' + value + ' XP</b></li>').join('') +
    '<li class="up-xp-total"><span>Total · Lv ' + xp.level + ' ' + esc(xp.title) + '</span><b class="num">' + xp.total + ' XP</b></li>';
}

function renderBadges(xp) {
  const streak = computeStreak(), c = xp.counts, docs = itemsOfKind('doc');
  const sweep = SUBTEST_CODES.every(code => uniData.curriculum.some(ch => ch.sub === code && ch.status === 'Kuasai'));
  const badges = [
    ['🩸', 'First Blood', '1 error Mastered', c.mastered >= 1], ['✨', 'XP 500', 'Kumpulkan 500 XP', xp.total >= 500],
    ['🔥', 'Streak 7 Hari', 'Streak terbaik ≥ 7', streak.best >= 7], ['🌋', 'Streak 30 Hari', 'Streak terbaik ≥ 30', streak.best >= 30],
    ['💯', '100 Soal Club', '100 soal selesai', c.solved >= 100], ['⚔️', '500 Soal Warrior', '500 soal selesai', c.solved >= 500],
    ['🎯', 'Tryout Hunter', '≥ 3 tryout tercatat', c.tryouts >= 3], ['🧩', 'Subtest Sweep', '≥ 1 bab Kuasai di 7 subtes', sweep],
    ['📁', 'Admin Ready', 'Semua berkas selesai', docs.length > 0 && docs.every(d => d.done)], ['📓', 'Reflection Keeper', '≥ 7 refleksi malam', c.journals >= 7]
  ];
  const unlocked = badges.filter(b => b[3]).length;
  $('#up-badge-count').textContent = unlocked + ' / ' + badges.length;
  $('#up-badges').innerHTML = badges.map(([ico, name, hint, ok]) =>
    '<div class="up-badge' + (ok ? ' on' : '') + '" title="' + esc(hint) + '"><span class="up-badge-ico">' + (ok ? ico : '🔒') + '</span><b>' + esc(name) + '</b><small class="muted">' + esc(hint) + '</small></div>').join('');
}

function renderVision(config) {
  const url = safeUrl(uniData.settings.visionPhotoUrl), banner = $('#up-vision-banner'), hasPhoto = url !== '';
  banner.style.backgroundImage = hasPhoto
    ? 'linear-gradient(180deg, rgba(15,23,42,.1), rgba(15,23,42,.7)), url("' + url.replace(/["'()\\\s]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + '")'
    : '';
  banner.classList.toggle('has-photo', hasPhoto);
  $('#up-vision-campus').textContent = config.campus;
  $('#up-vision-why').textContent = '"' + config.why + '"';
  $('#up-vision-drop').textContent = uniData.settings.visionDropNote || 'Belum ada catatan. Tulis pengingat untuk dirimu saat skor sedang drop (klik Edit Vision).';
  const form = $('#up-vision-form');
  if (!form.contains(document.activeElement)) {
    $('#up-vision-url').value = uniData.settings.visionPhotoUrl;
    $('#up-vision-note').value = uniData.settings.visionDropNote;
  }
}

function saveVision() {
  const rawPhoto = readValue('up-vision-url');
  const checked = rawPhoto ? checkExternalUrl(rawPhoto, true) : { url: '' };
  if (checked.error) return toast(checked.error, 'error');
  const next = normalizeSettings(uniData.settings);
  next.visionPhotoUrl = checked.url;
  next.visionDropNote = readValue('up-vision-note');
  return saveSettings(next).then(() => { setDrawer('up-vision-form', 'up-vision-toggle', false); toast('Vision Wall diperbarui!'); });
}

function renderArena(config) {
  const xp = computeXp();
  renderStreakCard();
  renderBossCard();
  renderPendakian(xp);
  renderBadges(xp);
  renderVision(config);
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
    '<li class="up-jcard"><div class="up-jhead"><b>' + formatDateId(entry.date) + '</b>' + (entry.legacy ? '<span class="pill">Jurnal lama</span>' : '') +
    (ENERGY_LEVELS[entry.energy] ? '<span class="up-energy-badge" data-e="' + entry.energy + '">' + ENERGY_LEVELS[entry.energy] + '</span>' : '') + deleteButton(entry.col, entry.id) + '</div>' +
    section('✅ Lancar / dipelajari', entry.learned) + section('🧩 Masih blank / kendala', entry.blank) + section('🎯 Fokus besok', entry.focus) + '</li>').join('')
    : '<li class="empty">Belum ada refleksi malam.</li>';
}

// Pola Energi 14 hari: bar mini per hari + kalimat pola.
function renderEnergyPattern(journalEntries) {
  const today = todayStr(), days = [];
  for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
  const byDay = {};
  journalEntries.filter(j => ENERGY_LEVELS[j.energy]).forEach(j => { if (!byDay[j.date]) byDay[j.date] = j.energy; });
  const height = { high: 100, mid: 62, low: 30 };
  $('#up-energy-bars').innerHTML = days.map(d => {
    const e = byDay[d];
    return '<span class="up-eb' + (d === today ? ' today' : '') + '" data-e="' + (e || 'none') + '" title="' + esc(formatDateId(d) + ': ' + (e ? ENERGY_LEVELS[e] : 'tanpa tag')) + '"><i style="height:' + (e ? height[e] : 8) + '%"></i></span>';
  }).join('');
  const weekday = d => toDate(d).toLocaleDateString('id-ID', { weekday: 'long' });
  const tally = level => {
    const counts = {};
    days.filter(d => byDay[d] === level).forEach(d => { counts[weekday(d)] = (counts[weekday(d)] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  };
  const high = tally('high'), low = tally('low');
  $('#up-energy-text').textContent = high ? 'Kamu paling sering tajam di hari ' + high[0] + ' (' + high[1] + '×) — taruh sesi tersulit di sana.'
    : low ? 'Energi paling sering turun di hari ' + low[0] + ' (' + low[1] + '×) — jadwalkan review ringan.'
    : 'Beri tag energi di Refleksi Malam untuk melihat pola 14 harimu.';
}

function syncEnergyButtons() {
  document.querySelectorAll('#tab-unipath [data-up="energy"]').forEach(btn => {
    const on = btn.dataset.v === uiState.journalEnergy;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function submitJournal() {
  if (!isFormValid('#up-journal-form')) return;
  const payload = { date: $('#up-j-date').value || todayStr(), learned: readValue('up-j-learned'), blank: readValue('up-j-blank'), focus: readValue('up-j-focus-in'), ts: Date.now() };
  if (uiState.journalEnergy) payload.energy = uiState.journalEnergy;
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath_journal'), payload).then(() => {
      ['learned', 'blank', 'focus-in'].forEach(field => { $('#up-j-' + field).value = ''; });
      document.querySelectorAll('#tab-unipath [data-up-sd]').forEach(box => { box.checked = false; });
      uiState.journalEnergy = '';
      syncEnergyButtons();
      toast('Refleksi malam tersimpan!');
    }));
}

/* ==========================================================================
   Orkestrasi: render gabungan, sub-navigasi, event, init & start
   ========================================================================== */
function renderAll() {
  const config = getConfig(), debtSummary = calculateDebt();
  const docs = itemsOfKind('doc').sort(byCreatedAt), journalEntries = getAllJournals();
  renderHeader(config, debtSummary);
  renderTodayStrip();
  renderScheduleBoard();
  renderCurriculum();
  renderErrors();
  renderWeeks();
  renderRoadmap(config);
  renderPreparationMap(config, debtSummary, docs);
  renderTargetSoal(debtSummary);
  renderErrorBreakdown();
  renderBalance();
  renderSimulator();
  renderProdi();
  renderArena(config);
  renderJournal(journalEntries);
  renderEnergyPattern(journalEntries);
  renderLinks();
}

const UNIPATH_PANES = ['hub', 'map', 'arena', 'journal'];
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
    ['#up-err-form', submitErrorLog],
    ['#up-prodi-form', submitProdi],
    ['#up-boss-form', saveBoss],
    ['#up-vision-form', saveVision]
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
    if (!el) {
      if (slashMenu && !e.target.closest('#up-slash')) showSlashMenu(null);
      if (uiState.preStudyOpen && !e.target.closest('.up-pop')) { uiState.preStudyOpen = false; renderTodayStrip(); }
      return;
    }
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
      selectCurriculumSub(el.dataset.sub);
    } else if (action === 'cur-del') {
      const next = uniData.curriculum.filter(c => c.id !== id);
      saveCurriculum(next).then(() => toast('Bab dihapus'));
    } else if (action === 'cur-rev') {
      const next = uniData.curriculum.map(c => c.id === id
        ? { ...c, status: 'Kuasai', nextReviewDate: '', lastTouched: todayStr() }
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
      if (err.chapterId) touchChapter(err.chapterId);
      const stage = Number(err.reviewStage) || 0;
      const op = el.dataset.op;
      const update = op === 'pass'
        ? (stage >= 1
          ? { status: 'Mastered', reviewStage: 2, nextReviewDate: '', masteredAt: todayStr() }
          : { status: 'Understand but Unstable', reviewStage: 1, nextReviewDate: addDays(todayStr(), 7), masteredAt: '' })
        : { status: 'Not Understood', reviewStage: 0, nextReviewDate: addDays(todayStr(), 3), masteredAt: '' };
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', id), update)
        .then(() => toast(op === 'pass' ? (stage >= 1 ? 'Mantap! Masuk arsip Mastered.' : 'Lanjut tahap 2: review +7 hari.') : 'Dijadwalkan ulang +3 hari.')));
    } else if (action === 'tmode') {
      const next = normalizeSettings(uniData.settings);
      next.targetMode = el.dataset.tm === 'daily' ? 'daily' : 'weekly';
      saveSettings(next);
    } else if (action === 'quota-save') {
      const value = toSafeNum(readValue('up-quota-input'));
      if (!(value > 0)) return toast('Kuota harus lebih dari 0.', 'error');
      const next = normalizeSettings(uniData.settings);
      next.weeklyQuota = Math.round(value);
      saveSettings(next).then(() => toast('Kuota mingguan: ' + next.weeklyQuota + ' soal'));
    } else if (action === 'prestudy-toggle') {
      uiState.preStudyOpen = !uiState.preStudyOpen;
      renderTodayStrip();
    } else if (action === 'streak-freeze') {
      const streak = computeStreak();
      if (!streak.canFreeze) return;
      const next = normalizeSettings(uniData.settings);
      next.streakFreezeUsedWeek = currentWeekStart();
      next.streakFreezeDate = addDays(todayStr(), -1);
      saveSettings(next).then(() => toast('Freeze dipakai — streak aman!'));
    } else if (action === 'boss-form-toggle') {
      toggleDrawer('up-boss-form', 'up-boss-toggle');
    } else if (action === 'vision-toggle') {
      toggleDrawer('up-vision-form', 'up-vision-toggle');
    } else if (action === 'roadmap-save' || action === 'roadmap-clear') {
      const next = normalizeSettings(uniData.settings);
      next.roadmapStart = action === 'roadmap-save' ? ($('#up-roadmap-start').value || '') : '';
      saveSettings(next).then(() => toast('Roadmap diperbarui'));
    } else if (action === 'balance-days') {
      uiState.balanceDays = +el.dataset.days === 30 ? 30 : 7;
      renderBalance();
    } else if (action === 'breakdown-toggle') {
      uiState.errBreakAll = !uiState.errBreakAll;
      renderErrorBreakdown();
    } else if (action === 'sim-reset') {
      uiState.simSig = '';
      renderSimulator();
    } else if (action === 'prodi-form-toggle') {
      toggleDrawer('up-prodi-form', 'up-prodi-toggle');
    } else if (action === 'prodi-form-open') {
      setDrawer('up-prodi-form', 'up-prodi-toggle', true);
    } else if (action === 'prodi-edit') {
      const p = uniData.prodi.find(x => x.id === id);
      if (!p) return;
      uiState.prodiEditId = p.id;
      $('#up-prodi-priority').value = p.priority; $('#up-prodi-track').value = p.track; $('#up-prodi-campus').value = p.campus;
      $('#up-prodi-prodi').value = p.prodi; $('#up-prodi-quota').value = p.quota || ''; $('#up-prodi-tight').value = p.tightness || '';
      $('#up-prodi-safe').value = p.safeScore || ''; $('#up-prodi-deadline').value = p.deadline || ''; $('#up-prodi-notes').value = p.notes || '';
      $('#up-prodi-submit').textContent = 'Update Pilihan';
      setDrawer('up-prodi-form', 'up-prodi-toggle', true);
    } else if (action === 'prodi-del') {
      saveProdi(uniData.prodi.filter(p => p.id !== id)).then(() => toast('Pilihan dihapus'));
    } else if (action === 'tryout-form-toggle') {
      toggleDrawer('up-to-form', 'up-to-toggle');
    } else if (action === 'doc-form-toggle') {
      toggleDrawer('up-doc-form', 'up-doc-toggle');
    } else if (action === 'cur-filter') {
      uiState.curStatusFilter = CURRICULUM_FILTERS.some(([key]) => key === el.dataset.f) ? el.dataset.f : 'ALL';
      renderCurriculum();
    } else if (action === 'cur-focus') {
      uiState.curFocus = !uiState.curFocus;
      renderCurriculum();
    } else if (action === 'cur-preset') {
      loadCurriculumPreset();
    } else if (action === 'cur-touch') {
      touchChapter(id);
    } else if (action === 'chap-errors') {
      uiState.errChapterFilter = id;
      uiState.errShowMastered = true;
      setActivePane('hub');
      renderErrors();
      $('#up-error-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (action === 'err-chap-clear') {
      uiState.errChapterFilter = '';
      renderErrors();
    } else if (action === 'energy') {
      uiState.journalEnergy = uiState.journalEnergy === el.dataset.v ? '' : el.dataset.v;
      syncEnergyButtons();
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
    } else if (t.matches('[data-up-cur-prio]')) {
      const id = t.dataset.upCurPrio, priority = Number(t.value) || 1;
      saveCurriculum(uniData.curriculum.map(c => c.id === id ? { ...c, priority } : c));
    } else if (t.matches('[data-up-cur-status]')) {
      const id = t.dataset.upCurStatus;
      const status = t.value;
      const next = uniData.curriculum.map(c => c.id === id
        ? { ...c, status, nextReviewDate: status === 'Review' ? addDays(todayStr(), 3) : '', lastTouched: status === 'Belum' ? (c.lastTouched || '') : todayStr() }
        : c);
      saveCurriculum(next).then(() => { if (status === 'Review') toast('Review dijadwalkan +3 hari.'); });
    } else if (t.matches('[data-up-pre]')) {
      uiState.preStudyChecks[+t.dataset.upPre] = t.checked;
      renderTodayStrip();
    } else if (t.id === 'up-err-sub') {
      fillErrChapterOptions();
    } else if (t.matches('[data-up-err-type]')) {
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', t.dataset.upErrType), { errorType: t.value }));
    } else if (t.matches('[data-up-err-status]')) {
      const status = t.value;
      const isMastered = status === 'Mastered';
      const patch = isMastered
        ? { status, reviewStage: 2, nextReviewDate: '', masteredAt: todayStr() }
        : { status, reviewStage: 0, nextReviewDate: addDays(todayStr(), 3), masteredAt: '' };
      const errRow = uniData.errors.find(x => x.id === t.dataset.upErrStatus);
      if (isMastered && errRow?.chapterId) touchChapter(errRow.chapterId);
      runFirestoreAction(() => updateDoc(doc(db, 'unipath_errors', t.dataset.upErrStatus), patch));
    }
  });

  // Mode Edit Jadwal: setiap ketikan masuk draft & menyinkronkan Briefing Hari Ini secara real-time
  section.addEventListener('input', e => {
    if (e.target.matches('[data-up-ed]')) applyScheduleEdit(e.target);
    else if (e.target.matches('[data-up-sim]')) {
      uiState.sim[e.target.dataset.upSim] = +e.target.value;
      e.target.nextElementSibling.textContent = e.target.value;
      updateSimResult();
    }
  });

  // Ingat buka/tutup akordeon kuadran agar tidak reset saat data di-render ulang (event toggle tidak bubble -> capture)
  section.addEventListener('toggle', e => {
    const details = e.target;
    if (details && details.matches && details.matches('details[data-cur-key]')) uiState.curOpen[details.dataset.curKey] = details.open;
  }, true);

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
  syncEnergyButtons();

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
    renderAll();
  }, onErr('settings/unipath'));

  onSnapshot(doc(db, 'settings', 'unipath_curriculum'), snapshot => {
    const raw = snapshot.exists() ? snapshot.data().items : [];
    uniData.curriculum = Array.isArray(raw) ? raw : [];
    renderAll();
  }, onErr('settings/unipath_curriculum'));

  onSnapshot(doc(db, 'settings', 'unipath_prodi'), snapshot => {
    const raw = snapshot.exists() ? snapshot.data().items : [];
    uniData.prodi = Array.isArray(raw) ? raw : [];
    renderProdi();
  }, onErr('settings/unipath_prodi'));

  onSnapshot(collectionRef('unipath_errors'), snapshot => {
    uniData.errors = snapshotToList(snapshot);
    publishData('unipath_errors', uniData.errors);
    renderAll();
  }, onErr('unipath_errors'));

  onSnapshot(collectionRef('unipath_weeks'), snapshot => {
    uniData.weeks = snapshotToList(snapshot);
    renderWeeks();
  }, onErr('unipath_weeks'));
}