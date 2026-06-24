/* ============================================================
   FlameLab · 伊林空闲行为调度
   对照提示词 2.7 情绪状态机（困倦/敲窗/看书）
   检测用户无交互时长，触发对应事件：
   - 90s 无交互 → 困倦打盹
   - 3min 无交互 → 敲窗（仅触发一次）
   - 5min 无交互 → 假装看书
   任何用户输入重置计时
   ============================================================ */

import { bus, EVT } from '@/js/config.js';

let lastActivity = Date.now();
let knockTriggered = false;
let timer = null;

function resetActivity() {
  lastActivity = Date.now();
}

function tick() {
  const idle = Date.now() - lastActivity;
  if (idle >= 5 * 60 * 1000) {
    bus.emit(EVT.IDLE_5MIN);
  } else if (idle >= 3 * 60 * 1000) {
    if (!knockTriggered) {
      knockTriggered = true;
      bus.emit(EVT.IDLE_3MIN);
    }
  } else if (idle >= 90 * 1000) {
    bus.emit(EVT.IDLE_90S);
  }
}

export function initMascotIdle() {
  ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(evt => {
    window.addEventListener(evt, resetActivity, { passive: true });
  });
  // 每 15s 检查一次
  timer = setInterval(tick, 15000);
}

export function stopMascotIdle() {
  if (timer) clearInterval(timer);
}
