/* tasks.js — Modul Task: Eisenhower Matrix + Status List (koleksi "tasks") */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, $$, esc, icon, DATE_RE, toDate, fmtDate, daysFrom, fill, bindForm, toast, publishData } from './core.js';
let taskItems = [];
let taskPrefs = { view: 'matrix', showCompleted: false, completeOpen: false };

const QUADS = [
  { id: 'q1', title: 'Urgent & Important', short: 'Q1 · Do first', hint: 'Do these first', bar: '#2F6FB5', tint: '#E6F0FA', bg: '#FBE8E7', ink: '#A12E28' },
  { id: 'q2', title: 'Important & Not Urgent', short: 'Q2 · Schedule', hint: 'Schedule time for these', bar: '#5B9BD8', tint: '#EDF5FC', bg: '#E3EEF9', ink: '#245A96' },
  { id: 'q3', title: 'Urgent & Not Important', short: 'Q3 · Delegate', hint: 'Keep these short or hand them off', bar: '#8DBBE6', tint: '#F3F8FD', bg: '#FEF3C7', ink: '#8A5208' },
  { id: 'q4', title: 'Neither', short: 'Q4 · Drop', hint: 'Drop or postpone', bar: '#B7C9DA', tint: '#F7F9FB', bg: '#EEF2F6', ink: '#566C84' }
];

const QUAD_ALIASES = { urgent_important: 'q1', not_urgent_important: 'q2', urgent_not_important: 'q3', neither: 'q4' };

const STATUSES = ['TO_DO', 'IN_PROGRESS', 'COMPLETE'];

const STATUS_META = {
  TO_DO: { label: 'TO DO', cls: 's-todo', rank: 1 },
  IN_PROGRESS: { label: 'IN PROGRESS', cls: 's-prog', rank: 0 },
  COMPLETE: { label: 'COMPLETE', cls: 's-done', rank: 2 }
};

const NEXT_STATUS = { TO_DO: 'IN_PROGRESS', IN_PROGRESS: 'COMPLETE', COMPLETE: 'TO_DO' };

// Migrasi fallback: dokumen lama (tanpa status / quad format lama) tetap terbaca.

function normTask(t) {
  const status = STATUSES.includes(t.status) ? t.status : (t.done ? 'COMPLETE' : 'TO_DO');
  const raw = String(t.quad || '').toLowerCase();
  const quad = QUADS.some(q => q.id === raw) ? raw : (QUAD_ALIASES[raw] || 'q4');
  return Object.assign({}, t, { status: status, quad: quad, done: status === 'COMPLETE' });
}

const PREF_KEY = 'tracksite.taskPrefs';

function loadTaskPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return { view: p.view === 'list' ? 'list' : 'matrix', showCompleted: !!p.showCompleted, completeOpen: !!p.completeOpen };
  } catch (e) { return { view: 'matrix', showCompleted: false, completeOpen: false }; }
}

function saveTaskPrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(taskPrefs)); } catch (e) {}
}

const byDeadline = (a, b) => String(a.deadline || '9999-99-99').localeCompare(String(b.deadline || '9999-99-99')) || (a.ts || 0) - (b.ts || 0);

const taskSort = (a, b) => STATUS_META[a.status].rank - STATUS_META[b.status].rank || byDeadline(a, b);

const shortDate = d => d.toLocaleDateString('en-GB', d.getFullYear() === new Date().getFullYear()
  ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });

// Smart Deadline Indicator (dipakai di Matrix View & Status List View)

function deadlineHTML(t) {
  if (!DATE_RE.test(t.deadline || '')) return '';
  const n = daysFrom(t.deadline);
  let cls, text;
  if (t.status === 'COMPLETE') { cls = 'dl-done'; text = shortDate(toDate(t.deadline)); }
  else if (n < 0) { cls = 'dl-late'; text = n === -1 ? 'Yesterday' : (-n) + ' days overdue'; }
  else if (n === 0) { cls = 'dl-today'; text = 'Today'; }
  else { cls = 'dl-future'; text = n === 1 ? 'Tomorrow' : shortDate(toDate(t.deadline)); }
  return '<span class="dl ' + cls + '" title="' + esc(fmtDate(t.deadline)) + '">' + icon('calendar') + '<span>' + esc(text) + '</span></span>';
}

function statusPill(t) {
  const m = STATUS_META[t.status], next = STATUS_META[NEXT_STATUS[t.status]];
  return '<button type="button" class="spill ' + m.cls + '" data-action="cycle-task" data-id="' + esc(t.id) + '" title="Status: ' + m.label + ' (click to set ' + next.label + ')" aria-label="Status: ' + m.label + '. Click to change to ' + next.label + '">' +
    (t.status === 'COMPLETE' ? icon('check') : '<i class="spill-dot"></i>') + '<span>' + m.label + '</span></button>';
}

const delTaskBtn = t => '<button type="button" class="icon-btn danger" data-action="del-task" data-id="' + esc(t.id) + '" aria-label="Delete task">' + icon('x') + '</button>';

function taskRow(t) {
  const dl = deadlineHTML(t);
  return '<li class="trow' + (t.status === 'COMPLETE' ? ' is-done' : '') + '">' +
    '<div class="trow-main"><div class="task-title">' + esc(t.title) + '</div>' + (dl ? '<div class="due">' + dl + '</div>' : '') + '</div>' +
    statusPill(t) + delTaskBtn(t) +
  '</li>';
}

function listRow(t) {
  const q = QUADS.find(x => x.id === t.quad) || QUADS[3];
  return '<li class="lrow' + (t.status === 'COMPLETE' ? ' is-done' : '') + '">' +
    statusPill(t) +
    '<div class="task-title">' + esc(t.title) + '</div>' +
    '<div class="lrow-meta"><span class="qbadge" style="--qbg:' + q.bg + ';--qink:' + q.ink + '" title="' + esc(q.title) + '">' + esc(q.short) + '</span>' +
    (deadlineHTML(t) || '<span class="dl dl-none">No deadline</span>') + '</div>' +
    delTaskBtn(t) +
  '</li>';
}

function renderTaskMatrix() {
  const showDone = taskPrefs.showCompleted;
  $('#t-matrix').innerHTML = QUADS.map(q => {
    const all = taskItems.filter(t => t.quad === q.id).sort(taskSort);
    const active = all.filter(t => t.status !== 'COMPLETE').length;
    const items = showDone ? all : all.filter(t => t.status !== 'COMPLETE');
    const empty = all.length ? 'No active tasks here.' : 'No tasks yet. Add one above.';
    return '<section class="quad" style="--bar:' + q.bar + ';--tint:' + q.tint + '" aria-label="' + esc(q.title) + '">' +
      '<header><div><h2>' + esc(q.title) + '</h2><p>' + esc(q.hint) + '</p></div><span class="count" title="Active tasks (To do + In progress)">' + active + '</span></header>' +
      '<ul>' + (items.length ? items.map(taskRow).join('') : '<li class="empty">' + empty + '</li>') + '</ul>' +
    '</section>';
  }).join('');
}

function renderTaskList() {
  const emptyText = { IN_PROGRESS: 'Nothing in progress.', TO_DO: 'Nothing to do. Add a task above.', COMPLETE: 'No completed tasks yet.' };
  $('#t-list').innerHTML = STATUSES.slice().sort((a, b) => STATUS_META[a].rank - STATUS_META[b].rank).map(st => {
    const m = STATUS_META[st];
    const items = taskItems.filter(t => t.status === st).sort(byDeadline);
    const collapsible = st === 'COMPLETE';
    const open = !collapsible || taskPrefs.completeOpen;
    const inner = '<span class="sg-badge ' + m.cls + '">' + m.label + '</span><span class="count">' + items.length + '</span>';
    const head = collapsible
      ? '<button type="button" class="sg-head" data-action="toggle-complete-group" aria-expanded="' + open + '">' + inner + '<span class="sg-chev">' + icon('chev') + '</span></button>'
      : '<div class="sg-head">' + inner + '</div>';
    const body = open ? '<ul class="sg-body">' + (items.length ? items.map(listRow).join('') : '<li class="empty">' + emptyText[st] + '</li>') + '</ul>' : '';
    return '<section class="sgroup" aria-label="' + m.label + '">' + head + body + '</section>';
  }).join('');
}

function renderTasks() {
  const p = taskPrefs, listMode = p.view === 'list';
  $('#t-matrix').hidden = listMode;
  $('#t-list').hidden = !listMode;
  $$('#t-view-switch [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === p.view ? 'true' : 'false'));
  const tog = $('#t-show-done');
  tog.hidden = listMode;
  tog.setAttribute('aria-pressed', p.showCompleted ? 'true' : 'false');
  tog.textContent = (p.showCompleted ? 'Hide' : 'Show') + ' completed (' + taskItems.filter(t => t.status === 'COMPLETE').length + ')';
  if (listMode) renderTaskList(); else renderTaskMatrix();
}

async function addTask() {
  if (!$('#t-form').reportValidity()) return;
  const title = $('#t-title').value.trim();
  if (!title) return toast('Enter a task name.', 'error');

  try {
    await addDoc(collection(db, "tasks"), {
      title: title,
      deadline: $('#t-deadline').value,
      quad: $('#t-quad').value,
      status: 'TO_DO',
      done: false,
      ts: Date.now()
    });
    $('#t-title').value = '';
    $('#t-deadline').value = '';
    toast('Task added to Cloud!');
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

export function initTasks() {
  taskPrefs = loadTaskPrefs();
  fill($('#t-quad'), QUADS.map(q => [q.id, q.title]));
  bindForm('#t-form', addTask);

  $('#tab-tasks').addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action, id = el.dataset.id;
    try {
      if (action === 'del-task') { await deleteDoc(doc(db, "tasks", id)); toast('Task deleted'); }
      else if (action === 'cycle-task') {
        const item = taskItems.find(x => x.id === id);
        if (item) {
          const next = NEXT_STATUS[item.status];
          await updateDoc(doc(db, "tasks", id), { status: next, done: next === 'COMPLETE' });
          toast('Status: ' + STATUS_META[next].label);
        }
      }
      else if (action === 'set-task-view') {
        taskPrefs.view = el.dataset.view === 'list' ? 'list' : 'matrix';
        saveTaskPrefs(); renderTasks();
      }
      else if (action === 'toggle-show-done') {
        taskPrefs.showCompleted = !taskPrefs.showCompleted;
        saveTaskPrefs(); renderTasks();
      }
      else if (action === 'toggle-complete-group') {
        taskPrefs.completeOpen = !taskPrefs.completeOpen;
        saveTaskPrefs(); renderTasks();
      }
    } catch (err) {
      console.error(err);
      toast('Error communicating with Cloud', 'error');
    }
  });
}

export function startTasks() {
  onSnapshot(collection(db, "tasks"), snapshot => {
    taskItems = [];
    snapshot.forEach(docSnap => taskItems.push(normTask({ id: docSnap.id, ...docSnap.data() })));
    publishData('tasks', taskItems);
    renderTasks();
  });
}