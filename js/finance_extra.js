/* ==========================================================================
   finance_extra.js — Finance 2.0 Tahap 4: Subscriptions, Wishlist & Utang
   Koleksi Firestore: "finance_subs", "finance_wishlist", "finance_debts"
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  db, $, pad, esc, icon, DATE_RE, todayStr, toDate, fmtDate, daysFrom,
  money, fill, bindForm, toast, publishData, getStore, subscribeStore
} from './core.js';

const DEFAULT_ACCOUNTS = ['Cash', 'Bank BRI', 'Bank Jatim', 'SeaBank', 'GoPay'];
const SUB_CATS = ['Music', 'Streaming', 'Productivity', 'Internet & Data', 'Cloud', 'Other'];

let subs = [];
let wishlist = [];
let debts = [];

/* ---------- Helper Akun & Tanggal Renewal ---------- */
function getAccounts() {
  const s = getStore().finance_settings;
  return (s && Array.isArray(s.accounts) && s.accounts.length) ? s.accounts : DEFAULT_ACCOUNTS;
}

function syncAccountSelects() {
  const accts = getAccounts();
  ['#fe-sub-acct', '#fe-wish-acct', '#fe-debt-acct'].forEach(selId => {
    const sel = $(selId);
    if (!sel) return;
    const prev = sel.value;
    fill(sel, accts);
    if (accts.includes(prev)) sel.value = prev;
  });
}

function advanceRenewalDate(dateStr, freq) {
  const base = DATE_RE.test(dateStr || '') ? toDate(dateStr) : new Date();
  const y = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const next = freq === 'yearly'
    ? new Date(y + 1, m, d)
    : new Date(y, m + 1, d);
  // Cegah loncatan bulan (misal 31 Jan -> 3 Mar)
  if (freq !== 'yearly' && next.getMonth() !== (m + 1) % 12) {
    next.setDate(0);
  }
  return next.getFullYear() + '-' + pad(next.getMonth() + 1) + '-' + pad(next.getDate());
}

/* ---------- 1. Render Subscription Tracker ---------- */
function renderSubs() {
  const sumEl = $('#fe-sub-sum');
  const listEl = $('#fe-sub-list');
  if (!sumEl || !listEl) return;

  const curMonth = todayStr().slice(0, 7);
  let monthlyEst = 0, dueThisMonth = 0;
  subs.forEach(s => {
    const amt = Number(s.amount) || 0;
    monthlyEst += s.frequency === 'yearly' ? Math.round(amt / 12) : amt;
    if (s.renewalDate && s.renewalDate.slice(0, 7) === curMonth) dueThisMonth += amt;
  });

  sumEl.innerHTML =
    '<span class="pill">Beban/bln: ' + money(monthlyEst) + '</span>' +
    '<span class="pill ' + (dueThisMonth > 0 ? 'bad' : 'good') + '">Tagihan bln ini: ' + money(dueThisMonth) + '</span>';

  const sorted = subs.slice().sort((a, b) => String(a.renewalDate || '9999-99-99').localeCompare(String(b.renewalDate || '9999-99-99')));
  if (!sorted.length) {
    listEl.innerHTML = '<li class="empty">Belum ada langganan rutin (misal Spotify, paket data, iCloud).</li>';
    return;
  }

  listEl.innerHTML = sorted.map(s => {
    let dueBadge = '';
    if (DATE_RE.test(s.renewalDate || '')) {
      const n = daysFrom(s.renewalDate);
      if (n < 0) dueBadge = '<span class="pill bad">Lewat ' + (-n) + 'h</span>';
      else if (n === 0) dueBadge = '<span class="pill bad">Jatuh tempo hari ini</span>';
      else if (n <= 7) dueBadge = '<span class="pill fe-warn-pill">' + n + 'h lagi</span>';
      else dueBadge = '<span class="muted">Renewal: ' + fmtDate(s.renewalDate) + '</span>';
    }
    const freqLbl = s.frequency === 'yearly' ? 'Tahunan' : 'Bulanan';
    return '<li class="fe-row">' +
      '<div class="fe-row-main">' +
        '<div class="fe-row-title"><strong>' + esc(s.name) + '</strong> <span class="pill">' + esc(s.category || 'Other') + '</span></div>' +
        '<div class="fe-row-meta"><span>' + freqLbl + ' · ' + esc(s.account || 'Cash') + '</span>' + dueBadge + '</div>' +
      '</div>' +
      '<div class="fe-row-right">' +
        '<strong class="num neg">' + money(s.amount) + '</strong>' +
        '<button type="button" class="btn btn-quiet g-sm-btn" data-fe="pay-sub" data-id="' + esc(s.id) + '" title="Catat pengeluaran & geser tanggal renewal otomatis">Catat Bayar</button>' +
        '<button type="button" class="icon-btn danger" data-fe="del-sub" data-id="' + esc(s.id) + '" aria-label="Hapus langganan">' + icon('x') + '</button>' +
      '</div>' +
    '</li>';
  }).join('');
}

/* ---------- 2. Render Wishlist Tracker ---------- */
function renderWishlist() {
  const sumEl = $('#fe-wish-sum');
  const listEl = $('#fe-wish-list');
  if (!sumEl || !listEl) return;

  const active = wishlist.filter(w => !w.bought);
  const totalSaved = active.reduce((s, w) => s + (Number(w.saved) || 0), 0);
  const totalTarget = active.reduce((s, w) => s + (Number(w.target) || 0), 0);

  sumEl.innerHTML =
    '<span class="pill">Terkumpul: ' + money(totalSaved) + '</span>' +
    '<span class="muted">Target aktif: ' + money(totalTarget) + '</span>';

  const prioRank = { high: 0, med: 1, low: 2 };
  const prioLabel = { high: 'Prioritas Tinggi', med: 'Sedang', low: 'Santai' };
  const sorted = wishlist.slice().sort((a, b) =>
    (a.bought ? 1 : 0) - (b.bought ? 1 : 0) ||
    (prioRank[a.priority] ?? 1) - (prioRank[b.priority] ?? 1) ||
    (b.ts || 0) - (a.ts || 0)
  );

  if (!sorted.length) {
    listEl.innerHTML = '<p class="empty-box">Belum ada wishlist. Tambahkan barang impian untuk mulai menyisihkan dana.</p>';
    return;
  }

  listEl.innerHTML = sorted.map(w => {
    const target = Math.max(1, Number(w.target) || 1);
    const saved = Math.max(0, Number(w.saved) || 0);
    const pct = w.bought ? 100 : Math.min(100, Math.round((saved / target) * 100));
    const prio = prioRank[w.priority] !== undefined ? w.priority : 'med';

    return '<article class="fe-wish' + (w.bought ? ' is-bought' : '') + '">' +
      '<div class="fe-wish-top">' +
        '<span class="fe-prio ' + prio + '">' + (w.bought ? 'Terbeli ✓' : prioLabel[prio]) + '</span>' +
        '<button type="button" class="icon-btn danger" data-fe="del-wish" data-id="' + esc(w.id) + '" aria-label="Hapus wishlist">' + icon('x') + '</button>' +
      '</div>' +
      '<h3>' + esc(w.name) + '</h3>' +
      (w.note ? '<p class="muted">' + esc(w.note) + '</p>' : '') +
      '<div class="fe-wish-nums num">' +
        '<strong>' + money(saved) + '</strong>' +
        '<span class="muted">dari ' + money(target) + ' (' + pct + '%)</span>' +
      '</div>' +
      '<div class="g-prog-track"><div class="g-prog-fill' + (pct >= 100 ? ' done' : '') + '" style="width:' + pct + '%"></div></div>' +
      (!w.bought
        ? '<div class="g-inline-row">' +
            '<input type="number" class="fe-save-in" data-id="' + esc(w.id) + '" min="1" step="any" inputmode="numeric" placeholder="Tambah tabungan (IDR)">' +
            '<button type="button" class="btn btn-quiet g-sm-btn" data-fe="save-wish" data-id="' + esc(w.id) + '">+ Tabung</button>' +
          '</div>' +
          '<div class="fe-wish-foot">' +
            '<span class="muted">Akun beli: ' + esc(w.account || 'Cash') + '</span>' +
            '<button type="button" class="btn g-sm-btn" data-fe="buy-wish" data-id="' + esc(w.id) + '">Beli Sekarang</button>' +
          '</div>'
        : '<div class="fe-wish-foot"><span class="pos" style="font-size:12.5px;font-weight:600">Sudah dibeli &amp; tercatat di Cash Flow</span></div>') +
    '</article>';
  }).join('');
}

/* ---------- 3. Render Utang & Piutang ---------- */
function renderDebts() {
  const sumEl = $('#fe-debt-sum');
  const listEl = $('#fe-debt-list');
  if (!sumEl || !listEl) return;

  let totalReceivable = 0, totalPayable = 0;
  debts.forEach(d => {
    if (d.settled) return;
    const amt = Number(d.amount) || 0;
    if (d.type === 'receivable') totalReceivable += amt;
    else totalPayable += amt;
  });

  sumEl.innerHTML =
    '<span class="pill good">Piutang: ' + money(totalReceivable) + '</span>' +
    '<span class="pill bad">Utang: ' + money(totalPayable) + '</span>';

  const sorted = debts.slice().sort((a, b) => (a.settled ? 1 : 0) - (b.settled ? 1 : 0) || (b.ts || 0) - (a.ts || 0));
  if (!sorted.length) {
    listEl.innerHTML = '<li class="empty">Tidak ada catatan utang atau talangan piutang saat ini.</li>';
    return;
  }

  listEl.innerHTML = sorted.map(d => {
    const isRec = d.type === 'receivable';
    const typeTag = isRec
      ? '<span class="pill good">Piutang</span>'
      : '<span class="pill bad">Utang</span>';
    return '<li class="fe-row' + (d.settled ? ' is-settled' : '') + '">' +
      '<div class="fe-row-main">' +
        '<div class="fe-row-title">' + typeTag + ' <strong>' + esc(d.person) + '</strong>' + (d.note ? ' <span class="tx-note">' + esc(d.note) + '</span>' : '') + '</div>' +
        '<div class="fe-row-meta"><span>Rekening: ' + esc(d.account || 'Cash') + '</span>' +
          (DATE_RE.test(d.dueDate || '') ? '<span>Jatuh tempo: ' + fmtDate(d.dueDate) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="fe-row-right">' +
        '<strong class="num ' + (isRec ? 'pos' : 'neg') + '">' + (isRec ? '+' : '−') + money(d.amount) + '</strong>' +
        (!d.settled
          ? '<button type="button" class="btn btn-quiet g-sm-btn" data-fe="settle-debt" data-id="' + esc(d.id) + '" title="Tandai lunas & catat otomatis ke transaksi">Lunas ✓</button>'
          : '<span class="muted" style="font-size:12px">Lunas</span>') +
        '<button type="button" class="icon-btn danger" data-fe="del-debt" data-id="' + esc(d.id) + '" aria-label="Hapus catatan">' + icon('x') + '</button>' +
      '</div>' +
    '</li>';
  }).join('');
}

/* ---------- Aksi Firestore ---------- */
async function addSub() {
  if (!$('#fe-sub-form').reportValidity()) return;
  const amount = Math.round(parseFloat($('#fe-sub-amt').value));
  if (!(amount > 0)) return toast('Nominal harus lebih dari 0.', 'error');
  try {
    await addDoc(collection(db, "finance_subs"), {
      name: $('#fe-sub-name').value.trim(),
      category: $('#fe-sub-cat').value,
      amount,
      frequency: $('#fe-sub-freq').value,
      renewalDate: $('#fe-sub-date').value || todayStr(),
      account: $('#fe-sub-acct').value,
      active: true,
      ts: Date.now()
    });
    $('#fe-sub-name').value = '';
    $('#fe-sub-amt').value = '';
    toast('Langganan ditambahkan!');
  } catch (e) { console.error(e); toast('Gagal menyimpan langganan', 'error'); }
}

async function paySub(id) {
  const s = subs.find(x => x.id === id);
  if (!s) return;
  const nextDate = advanceRenewalDate(s.renewalDate, s.frequency);
  await addDoc(collection(db, "finance"), {
    type: 'expense',
    amount: Number(s.amount) || 0,
    category: 'Bills & data',
    account: s.account || getAccounts()[0],
    to: '',
    date: todayStr(),
    note: 'Langganan ' + s.name,
    tags: ['subscription'],
    ts: Date.now()
  });
  await updateDoc(doc(db, "finance_subs", id), { renewalDate: nextDate });
  toast('Dibayar! Renewal berikutnya: ' + fmtDate(nextDate));
}

async function addWishlist() {
  if (!$('#fe-wish-form').reportValidity()) return;
  const target = Math.round(parseFloat($('#fe-wish-target').value));
  const saved = Math.max(0, Math.round(parseFloat($('#fe-wish-saved').value) || 0));
  if (!(target > 0)) return toast('Target harga harus lebih dari 0.', 'error');
  try {
    await addDoc(collection(db, "finance_wishlist"), {
      name: $('#fe-wish-name').value.trim(),
      target,
      saved,
      priority: $('#fe-wish-prio').value,
      account: $('#fe-wish-acct').value,
      note: $('#fe-wish-note').value.trim(),
      bought: false,
      ts: Date.now()
    });
    $('#fe-wish-name').value = '';
    $('#fe-wish-target').value = '';
    $('#fe-wish-saved').value = '0';
    $('#fe-wish-note').value = '';
    toast('Wishlist ditambahkan!');
  } catch (e) { console.error(e); toast('Gagal menyimpan wishlist', 'error'); }
}

async function addWishSaving(id) {
  const input = $('.fe-save-in[data-id="' + id + '"]');
  const delta = input ? Math.round(parseFloat(input.value)) : 0;
  if (!(delta > 0)) return toast('Masukkan nominal tabungan lebih dari 0.', 'error');
  const w = wishlist.find(x => x.id === id);
  if (!w) return;
  const next = (Number(w.saved) || 0) + delta;
  await updateDoc(doc(db, "finance_wishlist", id), { saved: next });
  toast('Tabungan ' + w.name + ' +' + money(delta));
}

async function buyWishlist(id) {
  const w = wishlist.find(x => x.id === id);
  if (!w || w.bought) return;
  const acct = w.account || getAccounts()[0];
  await addDoc(collection(db, "finance"), {
    type: 'expense',
    amount: Number(w.target) || 0,
    category: 'Shopping',
    account: acct,
    to: '',
    date: todayStr(),
    note: 'Wishlist: ' + w.name,
    tags: ['wishlist'],
    ts: Date.now()
  });
  await updateDoc(doc(db, "finance_wishlist", id), { bought: true, saved: Number(w.target) || 0 });
  toast('Selamat! ' + w.name + ' tercatat sebagai transaksi di ' + acct);
}

async function addDebt() {
  if (!$('#fe-debt-form').reportValidity()) return;
  const amount = Math.round(parseFloat($('#fe-debt-amt').value));
  if (!(amount > 0)) return toast('Nominal harus lebih dari 0.', 'error');
  try {
    await addDoc(collection(db, "finance_debts"), {
      type: $('#fe-debt-type').value,
      person: $('#fe-debt-person').value.trim(),
      amount,
      account: $('#fe-debt-acct').value,
      dueDate: $('#fe-debt-date').value || '',
      note: $('#fe-debt-note').value.trim(),
      settled: false,
      ts: Date.now()
    });
    $('#fe-debt-person').value = '';
    $('#fe-debt-amt').value = '';
    $('#fe-debt-date').value = '';
    $('#fe-debt-note').value = '';
    toast('Catatan utang/piutang tersimpan!');
  } catch (e) { console.error(e); toast('Gagal menyimpan catatan', 'error'); }
}

async function settleDebt(id) {
  const d = debts.find(x => x.id === id);
  if (!d || d.settled) return;
  const isRec = d.type === 'receivable';
  await addDoc(collection(db, "finance"), {
    type: isRec ? 'income' : 'expense',
    amount: Number(d.amount) || 0,
    category: isRec ? 'Refund' : 'Other',
    account: d.account || getAccounts()[0],
    to: '',
    date: todayStr(),
    note: (isRec ? 'Piutang lunas: ' : 'Bayar utang: ') + d.person + (d.note ? ' (' + d.note + ')' : ''),
    tags: [isRec ? 'piutang' : 'utang'],
    ts: Date.now()
  });
  await updateDoc(doc(db, "finance_debts", id), { settled: true });
  toast((isRec ? 'Piutang ' : 'Utang ') + d.person + ' lunas & masuk ke Cash Flow!');
}

/* ---------- Kerangka HTML Statis (dibangun 1x di init) ---------- */
function buildSkeleton(root) {
  root.className = 'fe-wrap';
  root.innerHTML =
    /* Baris Atas: Subscription Tracker + Utang & Piutang */
    '<div class="fe-top-grid">' +
      /* Panel 1: Subscriptions */
      '<section class="panel">' +
        '<div class="list-head"><h2>Subscription Tracker</h2><div class="fe-sum" id="fe-sub-sum"></div></div>' +
        '<ul class="fe-list" id="fe-sub-list"></ul>' +
        '<details class="f-budget-cfg">' +
          '<summary>+ Tambah langganan rutin</summary>' +
          '<form class="form-stack" id="fe-sub-form" style="margin-top:12px">' +
            '<div class="field"><label for="fe-sub-name">Nama layanan</label><input id="fe-sub-name" type="text" maxlength="40" placeholder="misal: Spotify" required></div>' +
            '<div class="field"><label for="fe-sub-cat">Kategori</label><select id="fe-sub-cat"></select></div>' +
            '<div class="field"><label for="fe-sub-amt">Biaya (IDR)</label><input id="fe-sub-amt" type="number" min="1" step="any" inputmode="numeric" placeholder="59000" required></div>' +
            '<div class="field"><label for="fe-sub-freq">Frekuensi</label><select id="fe-sub-freq"><option value="monthly">Bulanan</option><option value="yearly">Tahunan</option></select></div>' +
            '<div class="field"><label for="fe-sub-date">Renewal date</label><input id="fe-sub-date" type="date" required></div>' +
            '<div class="field"><label for="fe-sub-acct">Rekening bayar</label><select id="fe-sub-acct"></select></div>' +
            '<button type="button" class="btn full" data-submit>Simpan Langganan</button>' +
          '</form>' +
        '</details>' +
      '</section>' +

      /* Panel 2: Utang & Piutang */
      '<section class="panel">' +
        '<div class="list-head"><h2>Utang &amp; Piutang (Talangan)</h2><div class="fe-sum" id="fe-debt-sum"></div></div>' +
        '<ul class="fe-list" id="fe-debt-list"></ul>' +
        '<details class="f-budget-cfg">' +
          '<summary>+ Catat utang / talangan baru</summary>' +
          '<form class="form-stack" id="fe-debt-form" style="margin-top:12px">' +
            '<div class="field"><label for="fe-debt-type">Jenis</label><select id="fe-debt-type"><option value="receivable">Piutang (teman pinjam)</option><option value="payable">Utang (saya pinjam)</option></select></div>' +
            '<div class="field"><label for="fe-debt-person">Nama orang</label><input id="fe-debt-person" type="text" maxlength="40" placeholder="misal: Andi" required></div>' +
            '<div class="field"><label for="fe-debt-amt">Nominal (IDR)</label><input id="fe-debt-amt" type="number" min="1" step="any" inputmode="numeric" placeholder="50000" required></div>' +
            '<div class="field"><label for="fe-debt-acct">Rekening terkait</label><select id="fe-debt-acct"></select></div>' +
            '<div class="field"><label for="fe-debt-date">Jatuh tempo (opsional)</label><input id="fe-debt-date" type="date"></div>' +
            '<div class="field"><label for="fe-debt-note">Catatan (opsional)</label><input id="fe-debt-note" type="text" maxlength="60" placeholder="misal: Talangan makan"></div>' +
            '<button type="button" class="btn full" data-submit>Simpan Catatan</button>' +
          '</form>' +
        '</details>' +
      '</section>' +
    '</div>' +

    /* Panel 3: Wishlist Tracker (Lebar Penuh) */
    '<section class="panel">' +
      '<div class="list-head"><h2>Wishlist &amp; Target Beli</h2><div class="fe-sum" id="fe-wish-sum"></div></div>' +
      '<p class="muted" style="margin-bottom:14px">Dana yang ditabung ke Wishlist otomatis dikunci dan dikurangkan dari <b>Safe-to-Spend</b> agar tidak terpakai jajan.</p>' +
      '<div class="fe-wish-grid" id="fe-wish-list"></div>' +
      '<details class="f-budget-cfg">' +
        '<summary>+ Tambah wishlist baru</summary>' +
        '<form class="form-grid fe-wish-form" id="fe-wish-form" style="margin-top:12px">' +
          '<div class="field"><label for="fe-wish-name">Nama barang / target</label><input id="fe-wish-name" type="text" maxlength="60" placeholder="misal: Repair laptopscreen" required></div>' +
          '<div class="field"><label for="fe-wish-target">Harga target (IDR)</label><input id="fe-wish-target" type="number" min="1" step="any" inputmode="numeric" placeholder="1500000" required></div>' +
          '<div class="field"><label for="fe-wish-saved">Dana terkumpul awal</label><input id="fe-wish-saved" type="number" min="0" step="any" inputmode="numeric" value="0"></div>' +
          '<div class="field"><label for="fe-wish-prio">Prioritas</label><select id="fe-wish-prio"><option value="high">Tinggi</option><option value="med" selected>Sedang</option><option value="low">Santai</option></select></div>' +
          '<div class="field"><label for="fe-wish-acct">Rekening beli</label><select id="fe-wish-acct"></select></div>' +
          '<div class="field"><label for="fe-wish-note">Catatan (opsional)</label><input id="fe-wish-note" type="text" maxlength="80" placeholder="Link toko / spesifikasi"></div>' +
          '<button type="button" class="btn fe-wish-btn" data-submit>Simpan Wishlist</button>' +
        '</form>' +
      '</details>' +
    '</section>';
}

/* ---------- Init & Start ---------- */
export function initFinanceExtra() {
  const root = $('#f-extra-root');
  if (!root) return;

  buildSkeleton(root);
  fill($('#fe-sub-cat'), SUB_CATS);
  $('#fe-sub-date').value = todayStr();
  syncAccountSelects();

  bindForm('#fe-sub-form', addSub);
  bindForm('#fe-wish-form', addWishlist);
  bindForm('#fe-debt-form', addDebt);

  root.addEventListener('keydown', async e => {
    if (e.key === 'Enter' && e.target.matches('.fe-save-in')) {
      e.preventDefault();
      try { await addWishSaving(e.target.dataset.id); }
      catch (err) { console.error(err); toast('Gagal menyimpan tabungan', 'error'); }
    }
  });

  root.addEventListener('click', async e => {
    const el = e.target.closest('[data-fe]');
    if (!el) return;
    const act = el.dataset.fe, id = el.dataset.id;
    try {
      if (act === 'pay-sub') await paySub(id);
      else if (act === 'del-sub') { await deleteDoc(doc(db, "finance_subs", id)); toast('Langganan dihapus'); }
      else if (act === 'save-wish') await addWishSaving(id);
      else if (act === 'buy-wish') await buyWishlist(id);
      else if (act === 'del-wish') { await deleteDoc(doc(db, "finance_wishlist", id)); toast('Wishlist dihapus'); }
      else if (act === 'settle-debt') await settleDebt(id);
      else if (act === 'del-debt') { await deleteDoc(doc(db, "finance_debts", id)); toast('Catatan dihapus'); }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });

  subscribeStore(key => {
    if (key === 'finance_settings') syncAccountSelects();
  });

  renderSubs();
  renderWishlist();
  renderDebts();
}

export function startFinanceExtra() {
  onSnapshot(collection(db, "finance_subs"), snap => {
    subs = [];
    snap.forEach(d => subs.push({ id: d.id, ...d.data() }));
    publishData('finance_subs', subs);
    renderSubs();
  });
  onSnapshot(collection(db, "finance_wishlist"), snap => {
    wishlist = [];
    snap.forEach(d => wishlist.push({ id: d.id, ...d.data() }));
    publishData('finance_wishlist', wishlist);
    renderWishlist();
  });
  onSnapshot(collection(db, "finance_debts"), snap => {
    debts = [];
    snap.forEach(d => debts.push({ id: d.id, ...d.data() }));
    publishData('finance_debts', debts);
    renderDebts();
  });
}