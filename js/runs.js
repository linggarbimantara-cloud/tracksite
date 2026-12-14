/* runs.js — Modul Daily Run (koleksi "runs") */
import { collection, addDoc, onSnapshot, deleteDoc, doc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { db, $, esc, icon, todayStr, fmtDay, km, clock, parseClock, sortByDate, bindForm, toast } from './core.js';

let runItems = [];
let paceManual = false;

function runCard(r) {
  return '<article class="run">' +
    '<div class="run-head"><span>' + fmtDay(r.date) + '</span><button type="button" class="icon-btn danger" data-action="del-run" data-id="' + esc(r.id) + '" aria-label="Delete run">' + icon('x') + '</button></div>' +
    '<div class="run-dist num">' + km(r.distance) + '<small>km</small></div>' +
    '<dl><div><dt>Duration</dt><dd class="num">' + clock(r.duration) + '</dd></div><div><dt>Pace</dt><dd class="num">' + clock(r.pace) + ' /km</dd></div></dl>' +
  '</article>';
}

function renderRuns() {
  const runs = runItems.slice().sort(sortByDate);
  const dist = runs.reduce((s, r) => s + (Number(r.distance) || 0), 0);
  const time = runs.reduce((s, r) => s + (Number(r.duration) || 0), 0);
  const longest = runs.reduce((m, r) => Math.max(m, Number(r.distance) || 0), 0);
  const stats = [
    ['Total distance', km(dist) + ' km'],
    ['Runs', String(runs.length)],
    ['Average pace', dist && time ? clock(time / dist) + ' /km' : 'No data yet'],
    ['Longest run', longest ? km(longest) + ' km' : 'No data yet']
  ];
  $('#r-stats').innerHTML = stats.map(s => '<div class="panel stat"><span class="label">' + s[0] + '</span><span class="value num">' + s[1] + '</span></div>').join('');
  $('#r-count').textContent = runs.length ? runs.length + (runs.length === 1 ? ' run' : ' runs') : '';
  $('#r-list').innerHTML = runs.length ? runs.map(runCard).join('') : '<p class="empty-box">No runs yet. Log your first run with the form.</p>';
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
  
  try {
    await addDoc(collection(db, "runs"), {
      date: $('#r-date').value || todayStr(), distance, duration: dur, pace, ts: Date.now()
    });
    $('#r-dist').value = '';
    $('#r-dur').value = '';
    $('#r-pace').value = '';
    paceManual = false;
  } catch (e) { toast('Error saving to cloud', 'error'); }
}

export function initRuns() {
  $('#r-date').value = todayStr();
  $('#r-dist').addEventListener('input', autoPace);
  $('#r-dur').addEventListener('input', autoPace);
  $('#r-pace').addEventListener('input', e => { paceManual = e.target.value.trim() !== ''; });
  bindForm('#r-form', addRun);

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
    renderRuns();
  });
}