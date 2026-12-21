/* ==========================================================================
   power.js — Quick Command (Ctrl + K) & Export Backup (JSON / CSV)
   ========================================================================== */
import { $, esc, icon, todayStr, money, sortByDate, setTab, getStore, toggleTheme, logoutMaster, toast, db, collection, doc, getDoc, getDocs } from './core.js';

let results = [];
let selectedIdx = 0;

/* ---------- Export Backup ---------- */
function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Cakupan backup penuh. Koleksi/dokumen yang belum pernah dibuat dilewati dengan aman (tidak menggagalkan backup).
const BACKUP_COLLECTIONS = ['finance', 'tasks', 'goals', 'runs', 'unipath', 'unipath_journal', 'unipath_errors', 'unipath_weeks'];
const BACKUP_DOCS = [
  ['unipath_notes', 'canvas'],
  ['settings', 'finance'], ['settings', 'runs'], ['settings', 'unipath'],
  ['settings', 'unipath_curriculum'], ['settings', 'unipath_prodi']
];

async function collectFirestoreBackup() {
  const collections = {}, documents = {}, skipped = [];
  await Promise.all(BACKUP_COLLECTIONS.map(async name => {
    try {
      const snap = await getDocs(collection(db, name));
      collections[name] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.warn('Backup: koleksi ' + name + ' dilewati.', err);
      skipped.push(name);
    }
  }));
  await Promise.all(BACKUP_DOCS.map(async ([col, id]) => {
    try {
      const snap = await getDoc(doc(db, col, id));
      if (snap.exists()) documents[col + '/' + id] = snap.data(); // dokumen yang belum ada tidak dianggap error
    } catch (err) {
      console.warn('Backup: dokumen ' + col + '/' + id + ' dilewati.', err);
      skipped.push(col + '/' + id);
    }
  }));
  return { collections, documents, skipped };
}

// Nama file: tracksite-backup-YYYY-MM-DD.json (diabaikan Git lewat .gitignore)
export async function exportFullJson() {
  toast('Menyiapkan backup lengkap...');
  const firestore = await collectFirestoreBackup();
  const payload = {
    app: 'TrackSite',
    version: 2,
    exportedAt: new Date().toISOString(),
    data: getStore(),                    // format lama tetap ada (kompatibel)
    firestore: { collections: firestore.collections, documents: firestore.documents },
    skipped: firestore.skipped           // item yang gagal dibaca (kosong bila semuanya sukses)
  };
  triggerDownload('tracksite-backup-' + todayStr() + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  toast(firestore.skipped.length
    ? 'Backup (.json) diunduh, ' + firestore.skipped.length + ' item dilewati (cek console).'
    : 'Full backup (.json) berhasil diunduh!', firestore.skipped.length ? 'error' : undefined);
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function exportFinanceCsv() {
  const rows = (getStore().finance || []).slice().sort(sortByDate);
  if (!rows.length) return toast('Belum ada data transaksi Finance.', 'error');
  const header = ['Date', 'Type', 'Category', 'Account', 'To Account', 'Amount (IDR)', 'Note'];
  const lines = [header.join(',')].concat(
    rows.map(t => [t.date || '', t.type || '', t.category || '', t.account || '', t.to || '', Number(t.amount) || 0, t.note || ''].map(csvCell).join(','))
  );
  triggerDownload('tracksite-finance-' + todayStr() + '.csv', '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  toast('Pembukuan Finance (.csv) berhasil diunduh!');
}

/* ---------- Quick Command Palette (Ctrl + K) ---------- */
function buildCommandList(rawQuery) {
  const q = rawQuery.trim().toLowerCase();
  const s = getStore();
  const list = [];

  const navItems = [
    { group: 'Navigasi', title: 'Home', sub: 'Kembali ke beranda', ico: 'compass', run: () => setTab('home') },
    { group: 'Navigasi', title: 'Finance', sub: 'Arus kas & rekening', ico: 'cash', run: () => setTab('finance') },
    { group: 'Navigasi', title: 'Task', sub: 'Eisenhower Matrix & Status List', ico: 'grid', run: () => setTab('tasks') },
    { group: 'Navigasi', title: 'Goal', sub: 'Target jangka pendek & panjang', ico: 'target', run: () => setTab('goals') },
    { group: 'Navigasi', title: 'Daily Run', sub: 'Log jarak & pace lari', ico: 'route', run: () => setTab('runs') },
    { group: 'Navigasi', title: 'UniPath', sub: 'Study Hub, Peta Persiapan & Jurnal', ico: 'compass', run: () => setTab('unipath') }
  ];

  const actions = [
    { group: 'Aksi Cepat', title: 'Toggle Dark / Light Mode', sub: 'Ubah tema tampilan TrackSite', ico: 'moon', run: () => toggleTheme() },
    { group: 'Aksi Cepat', title: 'Export Full Backup (.json)', sub: 'Unduh seluruh data TrackSite', ico: 'download', run: () => exportFullJson() },
    { group: 'Aksi Cepat', title: 'Export Finance (.csv)', sub: 'Unduh transaksi Finance untuk Excel', ico: 'download', run: () => exportFinanceCsv() },
    { group: 'Aksi Cepat', title: 'Logout / Kunci Brankas', sub: 'Akhiri sesi login sekarang', ico: 'logout', run: () => logoutMaster() }
  ];

  navItems.concat(actions).forEach(item => {
    if (!q || (item.title + ' ' + item.sub + ' ' + item.group).toLowerCase().includes(q)) list.push(item);
  });

  // Cari di data live jika pengguna mulai mengetik
  if (q) {
    (s.tasks || []).filter(t => (t.title || '').toLowerCase().includes(q)).slice(0, 5).forEach(t => {
      list.push({ group: 'Task', title: t.title, sub: (t.status || 'TO_DO') + (t.deadline ? ' · ' + t.deadline : ''), ico: 'grid', run: () => setTab('tasks') });
    });
    (s.goals || []).filter(g => ((g.title || '') + ' ' + (g.desc || '')).toLowerCase().includes(q)).slice(0, 4).forEach(g => {
      list.push({ group: 'Goal', title: g.title, sub: g.timeframe || '', ico: 'target', run: () => setTab('goals') });
    });
    (s.finance || []).filter(f => ((f.category || '') + ' ' + (f.note || '') + ' ' + (f.account || '')).toLowerCase().includes(q)).slice(0, 4).forEach(f => {
      list.push({ group: 'Finance', title: f.category + (f.note ? ' — ' + f.note : ''), sub: money(f.amount) + ' · ' + (f.account || ''), ico: 'cash', run: () => setTab('finance') });
    });
    (s.unipath || []).filter(u => ((u.title || '') + ' ' + (u.name || '') + ' ' + (u.subject || '')).toLowerCase().includes(q)).slice(0, 4).forEach(u => {
      list.push({ group: 'UniPath', title: u.title || u.name || u.subject, sub: u.kind || '', ico: 'compass', run: () => setTab('unipath') });
    });
  }

  return list;
}

function renderResults() {
  const ul = $('#cmd-list');
  if (!results.length) {
    ul.innerHTML = '<li class="empty" style="padding:14px 12px">Tidak ada hasil yang cocok.</li>';
    return;
  }
  ul.innerHTML = results.map((r, i) =>
    '<li><button type="button" class="cmd-item' + (i === selectedIdx ? ' on' : '') + '" data-cmd-idx="' + i + '">' +
      '<span class="ico">' + icon(r.ico) + '</span>' +
      '<span class="cmd-text"><strong>' + esc(r.title) + '</strong><small>' + esc(r.sub) + '</small></span>' +
      '<span class="cmd-tag">' + esc(r.group) + '</span>' +
    '</button></li>'
  ).join('');
  const active = ul.querySelector('.cmd-item.on');
  if (active) active.scrollIntoView({ block: 'nearest' });
}

export function openCommandPalette() {
  const modal = $('#cmd-modal');
  if (!modal) return;
  modal.hidden = false;
  const input = $('#cmd-input');
  input.value = '';
  selectedIdx = 0;
  results = buildCommandList('');
  renderResults();
  input.focus();
}

export function closeCommandPalette() {
  const modal = $('#cmd-modal');
  if (modal) modal.hidden = true;
}

function runSelected(idx) {
  const item = results[idx];
  if (!item) return;
  closeCommandPalette();
  item.run();
}

export function initPower() {
  const modal = $('#cmd-modal');
  const input = $('#cmd-input');
  if (!modal || !input) return;

  const cmdBtn = $('#btn-cmd');
  if (cmdBtn) cmdBtn.addEventListener('click', openCommandPalette);

  const backupBtn = $('#btn-backup');
  if (backupBtn) backupBtn.addEventListener('click', exportFullJson);

  // Pintasan keyboard global Ctrl+K / Cmd+K
  document.addEventListener('keydown', e => {
    const loginOpen = $('#login-overlay') && $('#login-overlay').style.display !== 'none';
    if (loginOpen) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (modal.hidden) openCommandPalette(); else closeCommandPalette();
    } else if (e.key === 'Escape' && !modal.hidden) {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  input.addEventListener('input', () => {
    selectedIdx = 0;
    results = buildCommandList(input.value);
    renderResults();
  });

  input.addEventListener('keydown', e => {
    if (!results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIdx = (selectedIdx + 1) % results.length;
      renderResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIdx = (selectedIdx - 1 + results.length) % results.length;
      renderResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runSelected(selectedIdx);
    }
  });

  modal.addEventListener('click', e => {
    if (e.target === modal) return closeCommandPalette();
    const btn = e.target.closest('[data-cmd-idx]');
    if (btn) runSelected(Number(btn.dataset.cmdIdx));
  });
}