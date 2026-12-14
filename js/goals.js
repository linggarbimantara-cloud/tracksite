/* goals.js — Modul Goal (koleksi "goals") */
import { collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, esc, icon, goalSort, fill, bindForm, toast } from './core.js';

let goalItems = [];

const TIMEFRAMES = ['Today', 'Tomorrow', '1 Week', '1 Month', 'Quarterly', 'Semester', '1 Year'];

function goalCard(g) {
  return '<article class="goal' + (g.done ? ' done' : '') + '">' +
    '<div class="goal-top"><h3>' + esc(g.title) + '</h3><span class="pill">' + esc(g.timeframe) + '</span></div>' +
    (g.desc ? '<p>' + esc(g.desc) + '</p>' : '') +
    '<div class="goal-actions">' +
      '<button type="button" class="btn btn-quiet" data-action="toggle-goal" data-id="' + esc(g.id) + '">' + (g.done ? 'Reopen' : 'Mark as done') + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="del-goal" data-id="' + esc(g.id) + '" aria-label="Delete goal">' + icon('x') + '</button>' +
    '</div>' +
  '</article>';
}

function renderGoals() {
  const groups = [
    ['short', 'Short-term goals', 'No short-term goals yet. Add one with the form above.'],
    ['long', 'Long-term goals', 'No long-term goals yet. Add one with the form above.']
  ];
  $('#g-groups').innerHTML = groups.map(g => {
    const items = goalItems.filter(x => x.type === g[0]).sort(goalSort);
    return '<section class="group" aria-label="' + g[1] + '">' +
      '<div class="group-head"><h2>' + g[1] + '</h2><span class="count">' + items.length + '</span></div>' +
      (items.length ? '<div class="goal-grid">' + items.map(goalCard).join('') + '</div>' : '<p class="empty-box">' + g[2] + '</p>') +
    '</section>';
  }).join('');
}

async function addGoal() {
  if (!$('#g-form').reportValidity()) return;
  const title = $('#g-title').value.trim();
  if (!title) return toast('Enter a goal title.', 'error');
  
  try {
    await addDoc(collection(db, "goals"), {
      title, type: $('#g-type').value, timeframe: $('#g-time').value, desc: $('#g-desc').value.trim(), done: false, ts: Date.now()
    });
    $('#g-title').value = '';
    $('#g-desc').value = '';
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

export function initGoals() {
  fill($('#g-time'), TIMEFRAMES);
  $('#g-time').value = '1 Week';
  bindForm('#g-form', addGoal);

  $('#tab-goals').addEventListener('click', async e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action, id = el.dataset.id;
    try {
      if (action === 'del-goal') { await deleteDoc(doc(db, "goals", id)); toast('Goal deleted'); }
      else if (action === 'toggle-goal') {
        const item = goalItems.find(x => x.id === id);
        if (item) {
          await updateDoc(doc(db, "goals", id), { done: !item.done });
          toast(item.done ? 'Goal reopened' : 'Goal marked as done');
        }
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
    renderGoals();
  });
}