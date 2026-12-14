/* ==========================================================================
   goals.js — Modul Goal (koleksi "goals")
   Mendukung Milestone Checklist, Target Angka, Kategori, & Pace Status
   ========================================================================== */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, esc, icon, DATE_RE, toDate, fmtDate, daysFrom, goalSort, fill, bindForm, toast, publishData } from './core.js';

let goalItems = [];
let activeCategory = 'ALL';

const TIMEFRAMES = ['Today', 'Tomorrow', '1 Week', '1 Month', 'Quarterly', 'Semester', '1 Year'];
const CATEGORIES = ['Akademik', 'Keuangan', 'Kesehatan', 'Personal'];
const NUM_FMT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const fmtNum = n => NUM_FMT.format(Number(n) || 0);

/* ---------- Kalkulasi Progres & Pace Status ---------- */
function calcProgress(g) {
  if (g.mode === 'numeric' && Number(g.target) > 0) {
    const cur = Math.max(0, Number(g.current) || 0);
    const tgt = Number(g.target);
    return Math.min(100, Math.round((cur / tgt) * 100));
  }
  if (Array.isArray(g.milestones) && g.milestones.length > 0) {
    const doneCount = g.milestones.filter(m => m.done).length;
    return Math.round((doneCount / g.milestones.length) * 100);
  }
  return g.done ? 100 : 0;
}

function calcPace(g, pct) {
  if (g.done || pct >= 100) return { label: 'Selesai ✓', cls: 'done' };
  if (!DATE_RE.test(g.targetDate || '')) return null;

  const left = daysFrom(g.targetDate);
  if (left < 0) return { label: 'Overdue (' + (-left) + 'h)', cls: 'over' };
  if (left === 0) return { label: 'Hari H', cls: 'risk' };

  const createdMs = g.ts || Date.now();
  const targetMs = toDate(g.targetDate).getTime();
  const totalSpan = targetMs - createdMs;
  if (totalSpan > 864e5) {
    const elapsedPct = Math.min(100, Math.max(0, Math.round(((Date.now() - createdMs) / totalSpan) * 100)));
    if (elapsedPct - pct >= 20 || (left <= 3 && pct < 80)) {
      return { label: 'At Risk · ' + left + 'h lagi', cls: 'risk' };
    }
  } else if (left <= 3 && pct < 75) {
    return { label: 'At Risk · ' + left + 'h lagi', cls: 'risk' };
  }
  return { label: 'On Track · ' + left + 'h lagi', cls: 'track' };
}

/* ---------- Render Ringkasan & Filter ---------- */
function renderSummary() {
  const total = goalItems.length;
  const completed = goalItems.filter(g => g.done).length;
  const active = goalItems.filter(g => !g.done);
  const avgPct = total
    ? Math.round(goalItems.reduce((sum, g) => sum + calcProgress(g), 0) / total)
    : 0;
  const needAttention = active.filter(g => {
    const p = calcPace(g, calcProgress(g));
    return p && (p.cls === 'over' || p.cls === 'risk');
  }).length;

  const stats = [
    ['Goal aktif', String(active.length)],
    ['Rata-rata progres', avgPct + '%'],
    ['Tercapai', completed + ' / ' + total],
    ['At Risk / Overdue', String(needAttention)]
  ];
  $('#g-stats').innerHTML = stats.map(([label, value]) =>
    '<div class="panel stat"><span class="label">' + label + '</span><span class="value num">' + value + '</span></div>'
  ).join('');
}

function renderFilters() {
  const counts = { ALL: goalItems.length };
  CATEGORIES.forEach(c => { counts[c] = 0; });
  goalItems.forEach(g => {
    const c = CATEGORIES.includes(g.category) ? g.category : 'Personal';
    counts[c] = (counts[c] || 0) + 1;
  });

  const tabs = [['ALL', 'Semua']].concat(CATEGORIES.map(c => [c, c]));
  $('#g-filters').innerHTML = tabs.map(([key, label]) =>
    '<button type="button" class="tool-toggle" data-action="filter-cat" data-cat="' + esc(key) + '" aria-pressed="' + (activeCategory === key ? 'true' : 'false') + '">' +
      esc(label) + ' (' + (counts[key] || 0) + ')' +
    '</button>'
  ).join('');
}

/* ---------- Render Kartu Goal ---------- */
function renderMilestoneBody(g) {
  const list = Array.isArray(g.milestones) ? g.milestones : [];
  const itemsHtml = list.length
    ? '<ul class="g-ms-list">' + list.map((m, i) =>
        '<li class="g-ms-item' + (m.done ? ' done' : '') + '">' +
          '<button type="button" class="up-chk' + (m.done ? ' on' : '') + '" data-action="toggle-ms" data-id="' + esc(g.id) + '" data-idx="' + i + '" aria-pressed="' + (m.done ? 'true' : 'false') + '" aria-label="Tandai langkah">' + icon('check') + '</button>' +
          '<span class="g-ms-txt">' + esc(m.text) + '</span>' +
          '<button type="button" class="icon-btn danger" data-action="del-ms" data-id="' + esc(g.id) + '" data-idx="' + i + '" aria-label="Hapus langkah">' + icon('x') + '</button>' +
        '</li>'
      ).join('') + '</ul>'
    : '';

  return itemsHtml +
    '<div class="g-inline-row">' +
      '<input type="text" class="g-ms-input" data-id="' + esc(g.id) + '" maxlength="100" placeholder="+ Tambah langkah / milestone..." autocomplete="off">' +
      '<button type="button" class="btn btn-quiet g-sm-btn" data-action="add-ms" data-id="' + esc(g.id) + '">Tambah</button>' +
    '</div>';
}

function renderNumericBody(g) {
  const cur = Number(g.current) || 0;
  const tgt = Number(g.target) || 1;
  const unit = g.unit ? ' ' + esc(g.unit) : '';
  return '<div class="g-num-meta num"><strong>' + fmtNum(cur) + unit + '</strong> <span class="muted">dari ' + fmtNum(tgt) + unit + '</span></div>' +
    '<div class="g-inline-row">' +
      '<input type="number" class="g-num-input" data-id="' + esc(g.id) + '" step="any" inputmode="decimal" placeholder="Tambah progres (misal: 1 atau 50000)">' +
      '<button type="button" class="btn btn-quiet g-sm-btn" data-action="add-num" data-id="' + esc(g.id) + '">+ Update</button>' +
      '<button type="button" class="btn btn-quiet g-sm-btn" data-action="quick-one" data-id="' + esc(g.id) + '" title="Tambah 1">+1</button>' +
    '</div>';
}

function goalCard(g) {
  const pct = calcProgress(g);
  const pace = calcPace(g, pct);
  const cat = CATEGORIES.includes(g.category) ? g.category : 'Personal';
  const fillCls = g.done || pct >= 100 ? 'done' : pace && pace.cls === 'over' ? 'over' : pace && pace.cls === 'risk' ? 'risk' : '';

  const bodyHtml = g.mode === 'numeric' && Number(g.target) > 0
    ? renderNumericBody(g)
    : renderMilestoneBody(g);

  return '<article class="goal' + (g.done ? ' done' : '') + '">' +
    '<div class="g-badges">' +
      '<span class="pill g-cat-pill">' + esc(cat) + '</span>' +
      '<span class="pill">' + esc(g.timeframe || '1 Week') + '</span>' +
      (pace ? '<span class="g-pace ' + pace.cls + '">' + esc(pace.label) + '</span>' : '') +
    '</div>' +
    '<div class="goal-top"><h3>' + esc(g.title) + '</h3><strong class="num g-pct">' + pct + '%</strong></div>' +
    (g.desc ? '<p>' + esc(g.desc) + '</p>' : '') +
    (DATE_RE.test(g.targetDate || '') ? '<div class="muted g-date-line">' + icon('calendar') + '<span>Target: ' + fmtDate(g.targetDate) + '</span></div>' : '') +
    '<div class="g-prog-track"><div class="g-prog-fill ' + fillCls + '" style="width:' + pct + '%"></div></div>' +
    bodyHtml +
    '<div class="goal-actions">' +
      '<button type="button" class="btn btn-quiet" data-action="toggle-goal" data-id="' + esc(g.id) + '">' + (g.done ? 'Reopen' : 'Mark as done') + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="del-goal" data-id="' + esc(g.id) + '" aria-label="Delete goal">' + icon('x') + '</button>' +
    '</div>' +
  '</article>';
}

function renderGoals() {
  renderSummary();
  renderFilters();

  const filtered = activeCategory === 'ALL'
    ? goalItems
    : goalItems.filter(g => (CATEGORIES.includes(g.category) ? g.category : 'Personal') === activeCategory);

  const groups = [
    ['short', 'Short-term goals', 'Belum ada short-term goal pada kategori ini.'],
    ['long', 'Long-term goals', 'Belum ada long-term goal pada kategori ini.']
  ];
  $('#g-groups').innerHTML = groups.map(([type, title, emptyMsg]) => {
    const items = filtered.filter(x => x.type === type).sort(goalSort);
    return '<section class="group" aria-label="' + title + '">' +
      '<div class="group-head"><h2>' + title + '</h2><span class="count">' + items.length + '</span></div>' +
      (items.length ? '<div class="goal-grid">' + items.map(goalCard).join('') + '</div>' : '<p class="empty-box">' + emptyMsg + '</p>') +
    '</section>';
  }).join('');
}

/* ---------- Aksi Firestore ---------- */
function syncModeFields() {
  const isNum = $('#g-mode').value === 'numeric';
  $('#g-num-fields').hidden = !isNum;
  $('#g-target').required = isNum;
}

async function addGoal() {
  if (!$('#g-form').reportValidity()) return;
  const title = $('#g-title').value.trim();
  if (!title) return toast('Masukkan judul goal.', 'error');

  const mode = $('#g-mode').value === 'numeric' ? 'numeric' : 'milestone';
  const payload = {
    title,
    category: $('#g-cat').value,
    type: $('#g-type').value,
    timeframe: $('#g-time').value,
    targetDate: $('#g-date').value || '',
    desc: $('#g-desc').value.trim(),
    mode,
    done: false,
    ts: Date.now()
  };

  if (mode === 'numeric') {
    const target = parseFloat($('#g-target').value);
    const current = Math.max(0, parseFloat($('#g-current').value) || 0);
    if (!(target > 0)) return toast('Target angka harus lebih dari 0.', 'error');
    payload.target = target;
    payload.current = current;
    payload.unit = $('#g-unit').value.trim();
    payload.done = current >= target;
  } else {
    payload.milestones = [];
  }

  try {
    await addDoc(collection(db, "goals"), payload);
    $('#g-title').value = '';
    $('#g-desc').value = '';
    $('#g-date').value = '';
    $('#g-target').value = '';
    $('#g-unit').value = '';
    $('#g-current').value = '0';
    toast('Goal ditambahkan!');
  } catch (e) {
    console.error(e);
    toast('Error saving to cloud', 'error');
  }
}

async function addMilestone(id) {
  const input = $('.g-ms-input[data-id="' + id + '"]');
  const text = input ? input.value.trim() : '';
  if (!text) return toast('Tulis nama langkah dulu.', 'error');
  const item = goalItems.find(x => x.id === id);
  if (!item) return;
  const next = (Array.isArray(item.milestones) ? item.milestones : []).concat([{ text, done: false }]);
  await updateDoc(doc(db, "goals", id), { milestones: next, done: false });
}

async function addNumericProgress(id, delta) {
  const item = goalItems.find(x => x.id === id);
  if (!item) return;
  const cur = Number(item.current) || 0;
  const tgt = Number(item.target) || 1;
  const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
  const done = next >= tgt;
  await updateDoc(doc(db, "goals", id), { current: next, done });
  toast(done ? 'Target tercapai! Goal selesai.' : 'Progres diperbarui: ' + fmtNum(next) + (item.unit ? ' ' + item.unit : ''));
}

export function initGoals() {
  fill($('#g-cat'), CATEGORIES);
  fill($('#g-time'), TIMEFRAMES);
  $('#g-time').value = '1 Month';
  syncModeFields();

  $('#g-mode').addEventListener('change', syncModeFields);
  bindForm('#g-form', addGoal);

  const section = $('#tab-goals');

  // Dukungan tekan Enter di input milestone / tambah progres angka di dalam kartu
  section.addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    if (e.target.matches('.g-ms-input')) {
      e.preventDefault();
      try { await addMilestone(e.target.dataset.id); }
      catch (err) { console.error(err); toast('Gagal menambah langkah', 'error'); }
    } else if (e.target.matches('.g-num-input')) {
      e.preventDefault();
      const val = parseFloat(e.target.value);
      if (!val) return toast('Masukkan angka perubahan progres.', 'error');
      try { await addNumericProgress(e.target.dataset.id, val); }
      catch (err) { console.error(err); toast('Gagal memperbarui progres', 'error'); }
    }
  });

  section.addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action, id = el.dataset.id;

    try {
      if (action === 'filter-cat') {
        activeCategory = el.dataset.cat;
        renderGoals();
      } else if (action === 'del-goal') {
        await deleteDoc(doc(db, "goals", id));
        toast('Goal deleted');
      } else if (action === 'toggle-goal') {
        const item = goalItems.find(x => x.id === id);
        if (item) {
          await updateDoc(doc(db, "goals", id), { done: !item.done });
          toast(item.done ? 'Goal reopened' : 'Goal marked as done');
        }
      } else if (action === 'add-ms') {
        await addMilestone(id);
      } else if (action === 'toggle-ms') {
        const item = goalItems.find(x => x.id === id);
        const idx = Number(el.dataset.idx);
        if (item && Array.isArray(item.milestones) && item.milestones[idx]) {
          const next = item.milestones.map((m, i) => i === idx ? { ...m, done: !m.done } : m);
          const allDone = next.length > 0 && next.every(m => m.done);
          await updateDoc(doc(db, "goals", id), { milestones: next, done: allDone });
          if (allDone) toast('Semua milestone tuntas! Goal selesai.');
        }
      } else if (action === 'del-ms') {
        const item = goalItems.find(x => x.id === id);
        const idx = Number(el.dataset.idx);
        if (item && Array.isArray(item.milestones)) {
          const next = item.milestones.filter((_, i) => i !== idx);
          const allDone = next.length > 0 && next.every(m => m.done);
          await updateDoc(doc(db, "goals", id), { milestones: next, done: allDone });
        }
      } else if (action === 'add-num') {
        const input = $('.g-num-input[data-id="' + id + '"]');
        const val = input ? parseFloat(input.value) : NaN;
        if (!val) return toast('Masukkan angka perubahan progres.', 'error');
        await addNumericProgress(id, val);
      } else if (action === 'quick-one') {
        await addNumericProgress(id, 1);
      }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });
}

export function startGoals() {
  onSnapshot(collection(db, "goals"), snapshot => {
    goalItems = [];
    snapshot.forEach(docSnap => goalItems.push({ id: docSnap.id, ...docSnap.data() }));
    publishData('goals', goalItems);
    renderGoals();
  });
}