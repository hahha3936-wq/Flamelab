/* ============================================================
   FlameLab · 伊林情绪状态机控制器
   对照提示词 2.7 情绪状态机
   接收各模块事件（chat:correct / quiz:wrong / idle:90s 等），
   映射到对应情绪状态，驱动 mascot-view 切换
   第1块：建骨架 + 事件绑定；第2块：完整9态动画
   ============================================================ */

import { bus, EVT, MASCOT_STATES } from '@/js/config.js';
import { setMascotState, showHint } from './mascot-view.js';

let currentState = 'idle';
let stateTimeout = null;

const STATE_MESSAGES = {
  happy: ['漂亮！', '不错哦～', '继续保持！'],
  encourage: ['没关系，再想想～', '换个角度试试？'],
  surprised: ['哇，有趣的问题！'],
  graduation: ['你完成了一段了不起的旅程。'],
};

/* 切换状态；transient 状态会在 duration 后回到 idle */
export function setState(state, { duration = 0, message } = {}) {
  if (!MASCOT_STATES.includes(state)) return;
  currentState = state;
  bus.emit(EVT.MASCOT_STATE, { state });

  // 驱动 SVG 情绪切换
  setMascotState(state);

  // 气泡提示
  if (message) {
    showHint(message, duration || 3000);
  } else if (STATE_MESSAGES[state]) {
    const msgs = STATE_MESSAGES[state];
    showHint(msgs[Math.floor(Math.random() * msgs.length)], 3000);
  }

  if (stateTimeout) clearTimeout(stateTimeout);
  if (duration > 0 && state !== 'idle') {
    stateTimeout = setTimeout(() => setState('idle'), duration);
  }
}

export function getState() { return currentState; }

/* 绑定全局事件 → 情绪映射 */
export function initMascotController() {
  bus.on(EVT.QUIZ_CORRECT, () => setState('happy', { duration: 2500 }));
  bus.on(EVT.QUIZ_WRONG,   () => setState('encourage', { duration: 2500 }));
  bus.on(EVT.CHAT_SEND,    () => setState('thinking', { duration: 0 }));
  bus.on(EVT.CHAT_RECEIVE, () => setState('idle'));
  bus.on(EVT.GRADUATION,   () => setState('graduation', { duration: 0 }));

  bus.on(EVT.IDLE_90S,   () => setState('sleepy', { duration: 0 }));
  bus.on(EVT.IDLE_3MIN,  () => setState('knock', { duration: 4000, message: '笃笃…还在吗？' }));
  bus.on(EVT.IDLE_5MIN,  () => setState('reading', { duration: 0 }));
}
