/* app.js — Entry point TrackSite */
import { initCoreAuth, setTab } from './core.js';
import { initFinance, startFinance } from './finance.js';
import { initTasks, startTasks } from './tasks.js';
import { initGoals, startGoals } from './goals.js';
import { initRuns, startRuns } from './runs.js';
import { initUniPath, startUniPath } from './unipath.js';

// 1. Siapkan UI lokal (dropdown, tanggal default, form, event listener) — tanpa menyentuh Firestore.
initFinance();
initTasks();
initGoals();
initRuns();
initUniPath();
setTab('home');

// 2. Listener Firestore baru aktif SEKALI setelah user terverifikasi login.
initCoreAuth(() => {
  startTasks();
  startFinance();
  startGoals();
  startRuns();
  startUniPath();
});