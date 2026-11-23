/* UniPath plug-in: logika & Firebase. Skrip klasik (aman dibuka dari file://). Dipakai: UniPath.init(deps) lalu UniPath.start() */
(function () {
'use strict';
var D, S = { items: [], journal: [] }, N = { blocks: [], dirty: false, tm: null, loaded: false }, SL = null;
var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var pad = function (n) { return String(n).padStart(2, '0'); };
var today = function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
var toD = function (s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
var OK = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); };
var fmt = function (s) { return OK(s) ? toD(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
var ic = function (n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + { x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' }[n] + '</svg>'; };
var col = function (n) { return D.collection(D.db, n); };
var kind = function (k) { return S.items.filter(function (x) { return x.kind === k; }); };
var byTs = function (a, b) { return (a.ts || 0) - (b.ts || 0); };
var byDate = function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')) || (b.ts || 0) - (a.ts || 0); };
var toast = function (m, k) { D.toast(m, k); };
function safe(fn, msg) { return Promise.resolve().then(fn).catch(function (e) { console.error(e); toast(msg || 'Gagal menyimpan ke Cloud', 'error'); }); }

var LINKS = [['Pahamify', 'https://pahamify.com', 'Platform Belajar'], ['Skuling', 'https://skuling.id', 'Platform Belajar'], ['Sainsin'], ['Tutorin'], ['Alternatifa'], ['Pintarly'], ['LetStudy'],
  ['TryOut.id', null, 'Tryout & Latihan Soal'], ['tryoutSNBT', null, 'Tryout & Latihan Soal'], ['SNBT (Resmi SNPMB)', 'https://snpmb.id', 'Info Seleksi PTN'], ['masukptn', 'https://masukptn.id', 'Info Seleksi PTN'], ['aimasukptn', null, 'Info Seleksi PTN']];
var DEFAULT_DOCS = [['Akun SNPMB (buat & aktivasi)', 'Akun & Pendaftaran'], ['Pendaftaran KIP-K', 'Akun & Pendaftaran'], ['Dokumen Portofolio & Bukti Karya', 'Prestasi & Portofolio'], ['Sertifikat Pramuka / Pelantikan Bantara', 'Prestasi & Portofolio'], ['Rapor Semester 1–5 (legalisir)', 'Rapor & Ijazah'], ['Ijazah / Surat Keterangan Lulus', 'Rapor & Ijazah'], ['Jadwal UTBK-SNBT (pilih lokasi & sesi)', 'Jadwal Ujian']];

function cfg() {
  var c = kind('config')[0] || {};
  return { id: c.id || null, campus: c.campus || 'S1 Akuntansi — UGM', exam: c.exam || 'UTBK - SNBT', examDate: c.examDate || '2027-04-21', why: c.why || 'Menjadi ahli akuntansi & keuangan yang membanggakan serta bermanfaat luas.', score: Number(c.targetScore) || 0 };
}
function debtCalc() {
  var logs = kind('log').sort(byTs), debt = 0, solved = 0;
  logs.forEach(function (l) { var t = Math.max(0, +l.target || 0), d = Math.max(0, +l.doneCount || 0); solved += d; debt = Math.max(0, debt + t - d); });
  return { debt: debt, solved: solved, logs: logs };
}
function journals() { // jurnal baru (unipath_journal) + jurnal lama (kind 'journal') tetap terbaca
  var old = kind('journal').map(function (j) { return { id: j.id, col: 'unipath', date: j.date, learned: j.reflection, blank: j.obstacle, focus: '', ts: j.ts, legacy: true }; });
  return S.journal.map(function (j) { return Object.assign({ col: 'unipath_journal' }, j); }).concat(old).sort(byDate);
}

/* ---------- Render header + Peta Persiapan + Jurnal + Study Hub ---------- */
function render() {
  var c = cfg(), docs = kind('doc').sort(byTs), js = journals(), dc = debtCalc(), docDone = docs.filter(function (d) { return d.done; }).length;
  $('#up-campus-display').textContent = 'Target: ' + c.campus;
  $('#up-why-display').textContent = '"' + c.why + '"';
  [['campus', c.campus], ['exam', c.exam], ['date', c.examDate], ['why', c.why], ['score', c.score || '']].forEach(function (f) { var el = $('#up-cfg-' + f[0]); if (document.activeElement !== el) el.value = f[1]; });
  var pct = Math.min(100, Math.round((docs.length ? docDone / docs.length : 0) * 35 + Math.min(1, dc.solved / 200) * 45 + Math.min(1, js.length / 7) * 20));
  $('#up-progress-fill').style.width = pct + '%';
  $('#up-hiker-pin').style.left = pct + '%';
  $('#up-hiker-pin').textContent = (pct >= 100 ? '🏛️ ' : '🎒 ') + pct + '%';
  $('#up-rank-badge').textContent = pct >= 90 ? 'Level 4: Penakluk Gerbang Kampus' : pct >= 60 ? 'Level 3: Bantara Pejuang UTBK' : pct >= 25 ? 'Level 2: Pendaki Konsisten' : 'Level 1: Calon Petualang';
  $('#up-map-nodes').innerHTML = [['Start: Pos Persiapan', 'Niat & Target Kampus', 0], ['Pos 1: Administrasi', docDone + '/' + docs.length + ' Berkas Siap', 25], ['Pos 2: Kemah Latihan', dc.solved + ' Soal Tuntas', 60], ['Finish: Gerbang Kampus', c.campus, 95]].map(function (n) {
    return '<div class="up-node' + (pct >= n[2] ? ' reached' : '') + '"><strong>' + (pct >= n[2] ? '✓ ' : '○ ') + esc(n[0]) + '</strong><span>' + esc(n[1]) + '</span></div>'; }).join('');
  var left = OK(c.examDate) ? Math.round((toD(c.examDate) - toD(today())) / 864e5) : null;
  var days = new Set(dc.logs.map(function (l) { return l.date; })).size;
  $('#up-top-stats').innerHTML = [['Countdown ' + c.exam, left === null ? 'Belum diatur' : left > 0 ? left + ' Hari Lagi' : left === 0 ? 'Hari H Ujian!' : 'Selesai'], ['Total Soal Selesai', dc.solved + ' Soal'], ['Utang Belajar Terkunci', dc.debt + ' Soal'], ['Berkas & Hari Belajar', docDone + '/' + docs.length + ' Berkas • ' + days + ' Hari']].map(function (s) {
    return '<div class="panel stat"><span class="label">' + esc(s[0]) + '</span><span class="value num">' + esc(s[1]) + '</span></div>'; }).join('');
  renderMap(c, dc, docs); renderJournal(js); renderLinks();
}
function renderMap(c, dc, docs) {
  $('#up-debt-box').className = 'up-debt-banner ' + (dc.debt > 0 ? 'has-debt' : 'clear');
  $('#up-debt-num').textContent = dc.debt + ' Soal';
  $('#up-debt-desc').textContent = dc.debt > 0 ? 'Otomatis ditambahkan ke target hari ini agar tidak ada utang yang terlupakan.' : 'Tidak ada tunggakan soal. Semua target harian lunas.';
  preview();
  var logs = dc.logs.slice().reverse();
  $('#up-log-count').textContent = logs.length ? logs.length + ' sesi' : '';
  $('#up-log-list').innerHTML = logs.length ? logs.slice(0, 10).map(function (l) {
    var r = +l.debtAfter || 0;
    return '<li class="up-item"><div><b>' + esc(l.subject) + '</b> <span class="muted">(' + fmt(l.date) + ')</span><div class="muted">Target ' + (l.target || 0) + ' • Utang bawaan ' + (l.debtBefore || 0) + ' • Selesai <b>' + (l.doneCount || 0) + '</b></div></div>' +
      '<div class="up-act"><span class="pill ' + (r > 0 ? 'bad' : 'good') + '">' + (r > 0 ? 'Utang +' + r : 'Lunas') + '</span>' + delBtn('unipath', l.id) + '</div></li>'; }).join('') : '<li class="empty">Belum ada setoran soal.</li>';
  // Tryout
  var ts = kind('tryout').filter(function (t) { return isFinite(t.score); }).sort(byDate).reverse(), sc = ts.map(function (t) { return +t.score; });
  var last = sc.length ? sc[sc.length - 1] : null;
  $('#up-to-stats').innerHTML = [['Terbaru', last === null ? '–' : last], ['Tertinggi', sc.length ? Math.max.apply(null, sc) : '–'], ['Rata-rata', sc.length ? Math.round(sc.reduce(function (a, b) { return a + b; }, 0) / sc.length) : '–'], ['Selisih ke target', c.score && last !== null ? (last - c.score >= 0 ? '+' : '') + (last - c.score) : 'Atur target']].map(function (s) {
    return '<div class="up-mini"><span class="muted">' + s[0] + '</span><strong class="num">' + s[1] + '</strong></div>'; }).join('');
  $('#up-to-chart').innerHTML = chart(ts, c.score);
  $('#up-to-list').innerHTML = ts.length ? ts.slice().reverse().slice(0, 8).map(function (t, i, a) {
    var p = a[i + 1], d = p ? t.score - p.score : null;
    return '<li class="up-item"><div><b>' + esc(t.name) + '</b> <span class="muted">(' + fmt(t.date) + ')</span></div><div class="up-act"><span class="pill">' + t.score + '</span>' + (d === null ? '' : '<span class="' + (d >= 0 ? 'pos' : 'neg') + '">' + (d >= 0 ? '▲' : '▼') + Math.abs(d) + '</span>') + delBtn('unipath', t.id) + '</div></li>'; }).join('') : '<li class="empty">Belum ada skor tryout.</li>';
  // Checklist
  var done = docs.filter(function (d) { return d.done; }).length, cats = [];
  docs.forEach(function (d) { if (cats.indexOf(d.category) < 0) cats.push(d.category); });
  $('#up-doc-prog').textContent = done + ' / ' + docs.length + ' siap';
  $('#up-doc-list').innerHTML = docs.length ? cats.map(function (cat) {
    return '<h3 class="up-cat">' + esc(cat) + '</h3><ul>' + docs.filter(function (d) { return d.category === cat; }).map(function (d) {
      return '<li class="up-item up-doc' + (d.done ? ' done' : '') + '"><button type="button" class="up-chk' + (d.done ? ' on' : '') + '" data-up="doc" data-id="' + esc(d.id) + '" aria-pressed="' + !!d.done + '" aria-label="Tandai selesai">' + ic('check') + '</button><span class="up-t">' + esc(d.title) + '</span>' + delBtn('unipath', d.id) + '</li>'; }).join('') + '</ul>'; }).join('') : '<p class="empty">Daftar kosong. Klik "Muat Berkas Standar".</p>';
}
function chart(ts, target) {
  if (ts.length < 2) return '<p class="muted">Tambah minimal 2 tryout untuk melihat grafik tren.</p>';
  var W = 560, H = 150, p = 26, v = ts.map(function (x) { return +x.score; }).concat(target ? [target] : []), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
  if (hi === lo) { hi++; lo--; }
  var X = function (i) { return (p + i * (W - 2 * p) / (ts.length - 1)).toFixed(1); }, Y = function (s) { return (H - p - (s - lo) / (hi - lo) * (H - 2 * p)).toFixed(1); };
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="up-chart" role="img" aria-label="Grafik skor tryout">' +
    (target ? '<line class="tg" x1="' + p + '" x2="' + (W - p) + '" y1="' + Y(target) + '" y2="' + Y(target) + '"/><text class="tgt" x="' + (W - p) + '" y="' + (Y(target) - 5) + '" text-anchor="end">Target ' + target + '</text>' : '') +
    '<polyline class="ln" points="' + ts.map(function (t, i) { return X(i) + ',' + Y(t.score); }).join(' ') + '"/>' +
    ts.map(function (t, i) { return '<circle cx="' + X(i) + '" cy="' + Y(t.score) + '" r="4"><title>' + esc(t.name) + ': ' + t.score + '</title></circle>'; }).join('') + '</svg>';
}
function renderJournal(js) {
  var last = js.filter(function (j) { return j.focus; })[0];
  $('#up-j-focus').textContent = last ? 'Fokus yang kamu tetapkan (' + fmt(last.date) + '): ' + last.focus : 'Belum ada fokus yang ditetapkan.';
  $('#up-j-count').textContent = js.length ? js.length + ' catatan' : '';
  $('#up-j-list').innerHTML = js.length ? js.map(function (j) {
    var sec = function (l, t) { return t ? '<div class="up-j-sec"><span>' + l + '</span><p>' + esc(t) + '</p></div>' : ''; };
    return '<li class="up-jcard"><div class="up-jhead"><b>' + fmt(j.date) + '</b>' + (j.legacy ? '<span class="pill">Jurnal lama</span>' : '') + delBtn(j.col, j.id) + '</div>' + sec('✅ Lancar / dipelajari', j.learned) + sec('🧩 Masih blank / kendala', j.blank) + sec('🎯 Fokus besok', j.focus) + '</li>'; }).join('') : '<li class="empty">Belum ada refleksi malam.</li>';
}
function renderLinks() {
  var all = LINKS.map(function (l) { return { n: l[0], u: l[1] || 'https://www.google.com/search?q=' + encodeURIComponent(l[0] + ' SNBT'), c: l[2] || 'Platform Belajar', s: !l[1] }; })
    .concat(kind('link').sort(byTs).map(function (l) { return { n: l.name, u: l.url, c: 'Link Saya', id: l.id }; }));
  $('#up-links').innerHTML = all.map(function (l) {
    return '<div class="up-link"><a href="' + esc(l.u) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(l.n) + '</strong><span class="muted">' + esc(l.c) + (l.s ? ' • hasil pencarian' : '') + '</span></a>' + (l.id ? delBtn('unipath', l.id) : '') + '</div>'; }).join('');
}
function delBtn(c, id) { return '<button type="button" class="icon-btn danger" data-up="del" data-col="' + c + '" data-id="' + esc(id) + '" aria-label="Hapus">' + ic('x') + '</button>'; }
function preview() {
  var dc = debtCalc(), t = Math.max(0, parseInt($('#up-log-target').value, 10) || 0), d = Math.max(0, parseInt($('#up-log-done').value, 10) || 0);
  $('#up-today-load').textContent = 'Beban Hari Ini: ' + (dc.debt + t) + ' Soal';
  $('#up-calc-preview').textContent = 'Utang lama (' + dc.debt + ') + target baru (' + t + ') = ' + (dc.debt + t) + '. Dikerjakan ' + d + ' → utang terkunci besok: ' + Math.max(0, dc.debt + t - d) + ' soal.';
}

/* ---------- Aksi Firestore ---------- */
function val(id) { return $('#' + id).value.trim(); }
function valid(f) { return $(f).reportValidity(); }
var ACT = {
  cfg: function () { if (!valid('#up-cfg-form')) return; var c = kind('config')[0], p = { kind: 'config', campus: val('up-cfg-campus'), exam: val('up-cfg-exam'), examDate: val('up-cfg-date'), why: val('up-cfg-why'), targetScore: Number(val('up-cfg-score')) || 0, ts: Date.now() };
    return safe(function () { return (c ? D.updateDoc(D.doc(D.db, 'unipath', c.id), p) : D.addDoc(col('unipath'), p)).then(function () { toast('Target UniPath diperbarui!'); }); }); },
  log: function () { if (!valid('#up-log-form')) return; var t = Math.max(0, parseInt($('#up-log-target').value, 10) || 0), d = Math.max(0, parseInt($('#up-log-done').value, 10) || 0); if (!t && !d) return toast('Masukkan jumlah soal.', 'error');
    var debt = debtCalc().debt, after = Math.max(0, debt + t - d);
    return safe(function () { return D.addDoc(col('unipath'), { kind: 'log', date: $('#up-log-date').value || today(), subject: $('#up-log-sub').value, target: t, doneCount: d, debtBefore: debt, debtAfter: after, ts: Date.now() }).then(function () { $('#up-log-target').value = ''; $('#up-log-done').value = ''; toast(after > 0 ? 'Sisa ' + after + ' soal dikunci ke utang besok.' : 'Target tuntas tanpa utang!'); }); }); },
  tryout: function () { if (!valid('#up-to-form')) return; return safe(function () { return D.addDoc(col('unipath'), { kind: 'tryout', date: $('#up-to-date').value || today(), name: val('up-to-name'), score: Number(val('up-to-score')), ts: Date.now() }).then(function () { $('#up-to-name').value = ''; $('#up-to-score').value = ''; toast('Skor tryout tersimpan!'); }); }); },
  doc: function () { if (!valid('#up-doc-form')) return; return safe(function () { return D.addDoc(col('unipath'), { kind: 'doc', title: val('up-doc-title'), category: $('#up-doc-cat').value, done: false, ts: Date.now() }).then(function () { $('#up-doc-title').value = ''; }); }); },
  seed: function () { var have = new Set(kind('doc').map(function (d) { return d.title; })), add = DEFAULT_DOCS.filter(function (d) { return !have.has(d[0]); }); if (!add.length) return toast('Semua berkas standar sudah ada.');
    return safe(function () { return Promise.all(add.map(function (d, i) { return D.addDoc(col('unipath'), { kind: 'doc', title: d[0], category: d[1], done: false, ts: Date.now() + i }); })).then(function () { toast('Berkas standar dimuat!'); }); }); },
  journal: function () { if (!valid('#up-journal-form')) return; return safe(function () { return D.addDoc(col('unipath_journal'), { date: $('#up-j-date').value || today(), learned: val('up-j-learned'), blank: val('up-j-blank'), focus: val('up-j-focus-in'), ts: Date.now() }).then(function () { ['learned', 'blank', 'focus-in'].forEach(function (k) { $('#up-j-' + k).value = ''; }); toast('Refleksi malam tersimpan!'); }); }); },
  link: function () { if (!valid('#up-link-form')) return; var u = val('up-link-url'); if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return safe(function () { return D.addDoc(col('unipath'), { kind: 'link', name: val('up-link-name'), url: u, ts: Date.now() }).then(function () { $('#up-link-name').value = ''; $('#up-link-url').value = ''; toast('Link ditambahkan!'); }); }); }
};

/* ---------- Catatan blok ala Notion (ketik "/" di baris kosong) ---------- */
var CMDS = [['p', 'Teks', 'teks text paragraf'], ['ul', 'Daftar poin', 'list bullet poin'], ['ol', 'Daftar nomor', 'list nomor number'], ['todo', 'Checklist', 'todo centang list'], ['table', 'Tabel', 'tabel table']];
var STARTER = [{ t: 'p', x: 'Ketik / di baris kosong untuk memilih format: teks, daftar, checklist, tabel.' }, { t: 'todo', x: 'Daftar bacaan: …' }, { t: 'ul', x: 'Rumus cepat: …' }, { t: 'table', x: '', r: [['Jam', 'Kegiatan', 'Catatan'], ['05:00', '', ''], ['16:00', '', '']] }, { t: 'p', x: '' }];
function nRender(fi, off) {
  var n = 0;
  $('#up-note').innerHTML = '<div id="up-slash" class="up-slash" hidden></div>' + N.blocks.map(function (b, i) {
    if (b.t === 'table') return '<div class="nb" data-i="' + i + '"><div class="up-tw"><table>' + b.r.map(function (r, ri) { return '<tr>' + r.map(function (c, ci) { var tg = ri ? 'td' : 'th'; return '<' + tg + ' contenteditable data-r="' + ri + '" data-c="' + ci + '">' + esc(c) + '</' + tg + '>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
      '<div class="nb-bar">' + [['r+', '+ Baris'], ['c+', '+ Kolom'], ['r-', '− Baris'], ['c-', '− Kolom'], ['del', 'Hapus tabel']].map(function (o) { return '<button type="button" data-up="t" data-op="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    n = b.t === 'ol' ? n + 1 : 0;
    var pre = b.t === 'ul' ? '<span class="nb-pre">•</span>' : b.t === 'ol' ? '<span class="nb-pre">' + n + '.</span>' : b.t === 'todo' ? '<button type="button" class="up-chk' + (b.c ? ' on' : '') + '" data-up="chk" aria-label="Centang">' + ic('check') + '</button>' : '';
    return '<div class="nb' + (b.c ? ' done' : '') + '" data-i="' + i + '">' + pre + '<div class="nb-in" contenteditable data-ph="' + (i === 0 ? "Ketik '/' untuk perintah…" : '') + '">' + esc(b.x) + '</div></div>';
  }).join('');
  if (fi != null) focusAt(fi, off);
}
function focusAt(i, off) {
  var el = $('#up-note .nb[data-i="' + i + '"] .nb-in'); if (!el) return; el.focus();
  var r = document.createRange(), t = el.firstChild;
  if (t) { r.setStart(t, Math.min(off == null ? t.length : off, t.length)); r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
function caret(el) { var s = getSelection(); if (!s.rangeCount) return 0; var r = s.getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().length; }
function nSave() {
  N.dirty = true; $('#up-note-status').textContent = 'Menyimpan…'; clearTimeout(N.tm);
  N.tm = setTimeout(function () { D.setDoc(D.doc(D.db, 'unipath_notes', 'canvas'), { json: JSON.stringify(N.blocks), ts: Date.now() }).then(function () { N.dirty = false; $('#up-note-status').textContent = 'Tersimpan ✓'; }).catch(function () { $('#up-note-status').textContent = 'Gagal menyimpan'; }); }, 700);
}
function slash(show) {
  var m = $('#up-slash'); if (!show) { SL = null; m.hidden = true; return; }
  var q = show.q.toLowerCase(), list = CMDS.filter(function (c) { return !q || (c[1] + ' ' + c[2]).toLowerCase().indexOf(q) >= 0; });
  if (!list.length) return slash(false);
  SL = { i: show.i, list: list, sel: Math.min(SL ? SL.sel : 0, list.length - 1) };
  m.hidden = false; m.style.top = (document.querySelector('#up-note .nb[data-i="' + show.i + '"]').offsetTop + 34) + 'px';
  m.innerHTML = list.map(function (c, k) { return '<button type="button" class="' + (k === SL.sel ? 'on' : '') + '" data-up="cmd" data-k="' + c[0] + '">' + c[1] + '</button>'; }).join('');
}
function apply(k) {
  var b = N.blocks[SL.i], i = SL.i; slash(false); b.x = ''; b.t = k; b.c = false;
  if (k === 'table') { b.r = [['Kolom 1', 'Kolom 2', 'Kolom 3'], ['', '', ''], ['', '', '']]; if (i === N.blocks.length - 1) N.blocks.push({ t: 'p', x: '' }); nRender(); } else nRender(i, 0);
  nSave();
}
function noteEvents() {
  var root = $('#up-note');
  root.addEventListener('input', function (e) {
    var c = e.target.closest('[data-r]'), el = e.target.closest('.nb-in'); if (!c && !el) return;
    var i = +e.target.closest('.nb').dataset.i, b = N.blocks[i];
    if (c) b.r[+c.dataset.r][+c.dataset.c] = c.textContent; else { b.x = el.textContent; if (b.t !== 'table' && /^\/[^\s]*$/.test(b.x)) slash({ i: i, q: b.x.slice(1) }); else slash(false); }
    nSave();
  });
  root.addEventListener('paste', function (e) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s*\n\s*/g, ' ')); });
  root.addEventListener('keydown', function (e) {
    var cell = e.target.closest('[data-r]'), el = e.target.closest('.nb-in');
    if (cell && e.key === 'Tab') { e.preventDefault(); var cs = Array.prototype.slice.call(cell.closest('table').querySelectorAll('[data-r]')), nx = cs[cs.indexOf(cell) + (e.shiftKey ? -1 : 1)]; if (nx) nx.focus(); return; }
    if (!el) return;
    var i = +el.parentNode.dataset.i, b = N.blocks[i], off = caret(el);
    if (SL && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].indexOf(e.key) >= 0) {
      e.preventDefault();
      if (e.key === 'Enter') apply(SL.list[SL.sel][0]); else if (e.key === 'Escape') slash(false);
      else { SL.sel = (SL.sel + (e.key === 'ArrowDown' ? 1 : SL.list.length - 1)) % SL.list.length; slash({ i: SL.i, q: b.x.slice(1) }); }
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); if (!b.x && b.t !== 'p' && b.t !== 'table') { b.t = 'p'; nRender(i, 0); } else { var rest = b.x.slice(off); b.x = b.x.slice(0, off); N.blocks.splice(i + 1, 0, { t: b.t, x: rest, c: false }); nRender(i + 1, 0); } nSave(); }
    else if (e.key === 'Backspace' && off === 0 && getSelection().isCollapsed) {
      if (b.t !== 'p') { e.preventDefault(); b.t = 'p'; nRender(i, 0); nSave(); }
      else if (i > 0 && N.blocks[i - 1].t !== 'table') { e.preventDefault(); var pv = N.blocks[i - 1], len = pv.x.length; pv.x += b.x; N.blocks.splice(i, 1); nRender(i - 1, len); nSave(); }
    }
    else if (e.key === 'ArrowUp' && off === 0 && i > 0) { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'ArrowDown' && off >= b.x.length && i < N.blocks.length - 1) { e.preventDefault(); focusAt(i + 1, 0); }
  });
}
function noteOp(el0) {
  var op = el0.dataset.op;
  var i = +el0.closest('.nb').dataset.i, b = N.blocks[i], r = b.r;
  if (op === 'r+') r.push(r[0].map(function () { return ''; })); else if (op === 'c+') r.forEach(function (x, k) { x.push(k ? '' : 'Kolom ' + (x.length + 1)); });
  else if (op === 'r-' && r.length > 2) r.pop(); else if (op === 'c-' && r[0].length > 1) r.forEach(function (x) { x.pop(); });
  else if (op === 'del') { N.blocks.splice(i, 1); if (!N.blocks.length) N.blocks.push({ t: 'p', x: '' }); }
  nRender(); nSave();
}
function noteLoad(snap) {
  if (snap.metadata.hasPendingWrites || N.dirty || $('#up-note').contains(document.activeElement)) return;
  try { N.blocks = snap.exists() ? JSON.parse(snap.data().json) : JSON.parse(JSON.stringify(STARTER)); } catch (e) { N.blocks = [{ t: 'p', x: '' }]; }
  nRender();
}

/* ---------- Sub-navigasi, event, start ---------- */
function setPane(p) {
  ['hub', 'map', 'journal'].forEach(function (k) { $('#up-p-' + k).hidden = k !== p; $('[data-uptab="' + k + '"]').setAttribute('aria-selected', k === p); });
  try { localStorage.setItem('tracksite.upTab', p); } catch (e) {}
}
function bind() {
  var root = $('#tab-unipath');
  [['#up-cfg-form', 'cfg'], ['#up-log-form', 'log'], ['#up-to-form', 'tryout'], ['#up-doc-form', 'doc'], ['#up-journal-form', 'journal'], ['#up-link-form', 'link']].forEach(function (f) {
    var form = $(f[0]); form.addEventListener('submit', function (e) { e.preventDefault(); ACT[f[1]](); });
    form.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches('input:not([type="radio"])')) { e.preventDefault(); ACT[f[1]](); } });
    var b = form.querySelector('[data-submit]'); if (b) b.addEventListener('click', function () { ACT[f[1]](); });
  });
  $('#up-log-target').addEventListener('input', preview); $('#up-log-done').addEventListener('input', preview);
  $('#up-seed-docs').addEventListener('click', ACT.seed);
  ['#up-log-date', '#up-to-date', '#up-j-date'].forEach(function (s) { $(s).value = today(); });
  root.addEventListener('click', function (e) {
    var el = e.target.closest('[data-up]'); if (!el) { if (SL && !e.target.closest('#up-slash')) slash(false); return; }
    var a = el.dataset.up, id = el.dataset.id;
    if (a === 'tab') setPane(el.dataset.uptab);
    else if (a === 'cmd') apply(el.dataset.k);
    else if (a === 't') noteOp(el);
    else if (a === 'chk') { var i = +el.closest('.nb').dataset.i; N.blocks[i].c = !N.blocks[i].c; nRender(); nSave(); }
    else if (a === 'del') safe(function () { return D.deleteDoc(D.doc(D.db, el.dataset.col, id)).then(function () { toast('Dihapus'); }); });
    else if (a === 'doc') { var d = S.items.filter(function (x) { return x.id === id; })[0]; if (d) safe(function () { return D.updateDoc(D.doc(D.db, 'unipath', id), { done: !d.done }); }); }
  });
  var saved; try { saved = localStorage.getItem('tracksite.upTab'); } catch (e) {}
  setPane(['hub', 'map', 'journal'].indexOf(saved) >= 0 ? saved : 'hub');
  noteEvents();
}
function mapSnap(snap) { var a = []; snap.forEach(function (d) { a.push(Object.assign({ id: d.id }, d.data())); }); return a; }
window.UniPath = {
  init: function (deps) { D = deps; bind(); },
  start: function () {
    D.onSnapshot(col('unipath'), function (s) { S.items = mapSnap(s); render(); });
    D.onSnapshot(col('unipath_journal'), function (s) { S.journal = mapSnap(s); render(); });
    D.onSnapshot(D.doc(D.db, 'unipath_notes', 'canvas'), noteLoad);
  }
};
})();