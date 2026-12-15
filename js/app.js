/* app.js — Entry point TrackSite */
import { initCoreAuth, setTab } from './core.js';
import { initFinance, startFinance } from './finance.js';
import { initFinanceCal } from './finance_cal.js';
import { initFinanceAnalytics } from './finance_analytics.js';
import { initFinanceExtra, startFinanceExtra } from './finance_extra.js';
import { initTasks, startTasks } from './tasks.js';
import { initGoals, startGoals } from './goals.js';
import { initRuns, startRuns } from './runs.js';
import { initUniPath, startUniPath } from './unipath.js';
import { initPower } from './power.js';
import { initHome } from './home.js';

// 1. Siapkan UI lokal — tanpa menyentuh Firestore.
initFinance();
initFinanceCal();
initFinanceAnalytics();
initFinanceExtra();
initTasks();
initGoals();
initRuns();
initUniPath();
initPower();
initHome();
setTab('home');

// 2. Listener Firestore baru aktif SEKALI setelah user terverifikasi login.
initCoreAuth(() => {
  startTasks();
  startFinance();
  startFinanceExtra();
  startGoals();
  startRuns();
  startUniPath();
});