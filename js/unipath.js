/* ==========================================================================
   UniPath — ES Module
   Koleksi Firestore: "unipath" (config/log/doc/tryout/link/journal lama),
                      "unipath_journal", "unipath_notes/canvas".
   Interface modul: initUniPath() (UI lokal) dan startUniPath() (listener).
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, esc, icon, DATE_RE, todayStr, toDate, daysFrom, toast, publishData } from './core.js';
/* ---------- State & helper lokal modul ---------- */
const uniData = { items: [], journalEntries: [] };
const noteEditor = { blocks: [], dirty: false, saveTimer: null };
let slashMenu = null;

// Satu pintu akses koleksi: mudah diganti ke path per-pengguna nanti.
const collectionRef = name => collection(db, name);
const itemsOfKind = kind => uniData.items.filter(item => item.kind === kind);
const byCreatedAt = (a, b) => (a.ts || 0) - (b.ts || 0);
const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0);
// UniPath memakai format tanggal Indonesia (berbeda dari fmtDate bersama).
const formatDateId = dateStr => DATE_RE.test(dateStr || '') ? toDate(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const readValue = elementId => $('#' + elementId).value.trim();
const isFormValid = formSelector => $(formSelector).reportValidity();
const deleteButton = (collectionName, id) =>
  '<button type="button" class="icon-btn danger" data-up="del" data-col="' + collectionName + '" data-id="' + esc(id) + '" aria-label="Hapus">' + icon('x') + '</button>';
const snapshotToList = snapshot => { const list = []; snapshot.forEach(d => list.push({ id: d.id, ...d.data() })); return list; };

function runFirestoreAction(action, errorMessage) {
  return Promise.resolve().then(action).catch(error => { console.error(error); toast(errorMessage || 'Gagal menyimpan ke Cloud', 'error'); });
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

// Utang belajar = akumulasi (target - dikerjakan) per sesi, tidak pernah negatif.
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

/* ==========================================================================
   BLOK 1 — Header, Config & Peta Progres
   ========================================================================== */
function renderHeader(config, debtSummary, docs, journalEntries) {
  const docsDone = docs.filter(d => d.done).length;
  $('#up-campus-display').textContent = 'Target: ' + config.campus;
  $('#up-why-display').textContent = '"' + config.why + '"';
  [['campus', config.campus], ['exam', config.exam], ['date', config.examDate], ['why', config.why], ['score', config.targetScore || '']].forEach(([field, value]) => {
    const input = $('#up-cfg-' + field);
    if (document.activeElement !== input) input.value = value;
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

  const daysLeft = DATE_RE.test(config.examDate) ? daysFrom(config.examDate) : null;
  const studyDays = new Set(debtSummary.logs.map(log => log.date)).size;
  const topStats = [
    ['Countdown ' + config.exam, daysLeft === null ? 'Belum diatur' : daysLeft > 0 ? daysLeft + ' Hari Lagi' : daysLeft === 0 ? 'Hari H Ujian!' : 'Selesai'],
    ['Total Soal Selesai', debtSummary.totalSolved + ' Soal'],
    ['Utang Belajar Terkunci', debtSummary.debt + ' Soal'],
    ['Berkas & Hari Belajar', docsDone + '/' + docs.length + ' Berkas • ' + studyDays + ' Hari']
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
   BLOK 2 — Study Hub: Direktori Link + Block Editor ala Notion
   ========================================================================== */
// [nama, url (null = hasil pencarian), kategori]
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
  const custom = itemsOfKind('link').sort(byCreatedAt).map(link => ({ name: link.name, url: link.url, category: 'Link Saya', id: link.id }));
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

/* --- Block editor: tipe blok p | ul | ol | todo | table. Dokumen: unipath_notes/canvas (field json) --- */
const SLASH_COMMANDS = [
  ['p', 'Teks', 'teks text paragraf'], ['ul', 'Daftar poin', 'list bullet poin'], ['ol', 'Daftar nomor', 'list nomor number'],
  ['todo', 'Checklist', 'todo centang list'], ['table', 'Tabel', 'tabel table']
];
const NOTE_STARTER_BLOCKS = [
  { t: 'p', x: 'Ketik / di baris kosong untuk memilih format: teks, daftar, checklist, tabel.' },
  { t: 'todo', x: 'Daftar bacaan: …' }, { t: 'ul', x: 'Rumus cepat: …' },
  { t: 'table', x: '', r: [['Jam', 'Kegiatan', 'Catatan'], ['05:00', '', ''], ['16:00', '', '']] },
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

// Autosave debounce 700ms ke unipath_notes/canvas (blok disimpan sebagai JSON string, Firestore tidak mendukung array bersarang).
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
  // Abaikan echo tulisan lokal & jangan timpa saat pengguna sedang mengetik.
  if (snapshot.metadata.hasPendingWrites || noteEditor.dirty || $('#up-note').contains(document.activeElement)) return;
  try { noteEditor.blocks = snapshot.exists() ? JSON.parse(snapshot.data().json) : JSON.parse(JSON.stringify(NOTE_STARTER_BLOCKS)); }
  catch (e) { noteEditor.blocks = [{ t: 'p', x: '' }]; }
  publishData('unipath_notes', noteEditor.blocks);
  renderNoteBlocks();
}

/* ==========================================================================
   BLOK 3 — Peta Persiapan: Target Soal, Tryout & Admission Checklist
   ========================================================================== */
const DEFAULT_CHECKLIST = [
  ['Akun SNPMB (buat & aktivasi)', 'Akun & Pendaftaran'], ['Pendaftaran KIP-K', 'Akun & Pendaftaran'],
  ['Dokumen Portofolio & Bukti Karya', 'Prestasi & Portofolio'], ['Sertifikat Pramuka / Pelantikan Bantara', 'Prestasi & Portofolio'],
  ['Rapor Semester 1–5 (legalisir)', 'Rapor & Ijazah'], ['Ijazah / Surat Keterangan Lulus', 'Rapor & Ijazah'],
  ['Jadwal UTBK-SNBT (pilih lokasi & sesi)', 'Jadwal Ujian']
];

function updateDebtPreview() {
  const { debt } = calculateDebt();
  const newTarget = Math.max(0, parseInt($('#up-log-target').value, 10) || 0);
  const solvedToday = Math.max(0, parseInt($('#up-log-done').value, 10) || 0);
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
  // Target soal harian & utang terkunci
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

  // Tryout: statistik, grafik tren, riwayat (urut tanggal naik)
  const tryouts = itemsOfKind('tryout').filter(t => isFinite(t.score)).sort(byDateDesc).reverse();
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
    return '<li class="up-item"><div><b>' + esc(t.name) + '</b> <span class="muted">(' + formatDateId(t.date) + ')</span></div>' +
      '<div class="up-act"><span class="pill">' + t.score + '</span>' +
      (delta === null ? '' : '<span class="' + (delta >= 0 ? 'pos' : 'neg') + '">' + (delta >= 0 ? '▲' : '▼') + Math.abs(delta) + '</span>') + deleteButton('unipath', t.id) + '</div></li>';
  }).join('') : '<li class="empty">Belum ada skor tryout.</li>';

  // Admission checklist dikelompokkan per kategori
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
  return runFirestoreAction(() =>
    addDoc(collectionRef('unipath'), { kind: 'tryout', date: $('#up-to-date').value || todayStr(), name: readValue('up-to-name'), score: Number(readValue('up-to-score')), ts: Date.now() })
      .then(() => { $('#up-to-name').value = ''; $('#up-to-score').value = ''; toast('Skor tryout tersimpan!'); }));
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
   BLOK 4 — Jurnal Evaluasi (Refleksi Malam)
   ========================================================================== */
// Jurnal baru (unipath_journal) digabung dengan jurnal lama (kind 'journal' di koleksi unipath).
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
  renderPreparationMap(config, debtSummary, docs);
  renderJournal(journalEntries);
  renderLinks();
}

const UNIPATH_PANES = ['hub', 'map', 'journal'];
function setActivePane(pane) {
  UNIPATH_PANES.forEach(name => { $('#up-p-' + name).hidden = name !== pane; $('[data-uptab="' + name + '"]').setAttribute('aria-selected', name === pane); });
  try { localStorage.setItem('tracksite.upTab', pane); } catch (e) {}
}

export function initUniPath() {
  const section = $('#tab-unipath');
  const formActions = [['#up-cfg-form', saveConfig], ['#up-log-form', submitStudyLog], ['#up-to-form', submitTryout],
    ['#up-doc-form', submitChecklistItem], ['#up-journal-form', submitJournal], ['#up-link-form', submitLink]];
  formActions.forEach(([selector, handler]) => {
    const form = $(selector);
    form.addEventListener('submit', e => { e.preventDefault(); handler(); });
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input:not([type="radio"])')) { e.preventDefault(); handler(); } });
    const submitButton = form.querySelector('[data-submit]');
    if (submitButton) submitButton.addEventListener('click', handler);
  });
  $('#up-log-target').addEventListener('input', updateDebtPreview);
  $('#up-log-done').addEventListener('input', updateDebtPreview);
  $('#up-seed-docs').addEventListener('click', seedStandardChecklist);
  ['#up-log-date', '#up-to-date', '#up-j-date'].forEach(selector => { $(selector).value = todayStr(); });

  // Satu listener klik, terisolasi di #tab-unipath
  section.addEventListener('click', e => {
    const el = e.target.closest('[data-up]');
    if (!el) { if (slashMenu && !e.target.closest('#up-slash')) showSlashMenu(null); return; }
    const action = el.dataset.up, id = el.dataset.id;
    if (action === 'tab') setActivePane(el.dataset.uptab);
    else if (action === 'cmd') applySlashCommand(el.dataset.k);
    else if (action === 't') applyTableOperation(el);
    else if (action === 'chk') { const block = noteEditor.blocks[+el.closest('.nb').dataset.i]; block.c = !block.c; renderNoteBlocks(); scheduleNoteSave(); }
    else if (action === 'del') runFirestoreAction(() => deleteDoc(doc(db, el.dataset.col, id)).then(() => toast('Dihapus')));
    else if (action === 'doc') {
      const item = uniData.items.find(x => x.id === id);
      if (item) runFirestoreAction(() => updateDoc(doc(db, 'unipath', id), { done: !item.done }));
    }
  });

  let savedPane; try { savedPane = localStorage.getItem('tracksite.upTab'); } catch (e) {}
  setActivePane(UNIPATH_PANES.includes(savedPane) ? savedPane : 'hub');
  bindNoteEditorEvents();
}

export function startUniPath() {
  onSnapshot(collectionRef('unipath'), snapshot => {
    uniData.items = snapshotToList(snapshot);
    publishData('unipath', uniData.items);
    renderAll();
  });
  onSnapshot(collectionRef('unipath_journal'), snapshot => {
    uniData.journalEntries = snapshotToList(snapshot);
    publishData('unipath_journal', uniData.journalEntries);
    renderAll();
  });
  onSnapshot(doc(db, 'unipath_notes', 'canvas'), loadNoteSnapshot);
}