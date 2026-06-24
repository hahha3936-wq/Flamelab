/* ============================================================
   FlameLab · 彩蛋系统
   对照提示词 4.7 彩蛋系统
   5 个彩蛋：
   ① 戳分子（3D模块旋转到正面1s）
   ② 喘口气（对话3秒内发3条）
   ③ Konami Code（↑↑↓↓←→←→BA，全局反色3s+伊林墨镜）
   ④ 粒子秘密（静止5min，背景粒子聚拢成心形/分子）
   ⑤ 又见面了（24h内回访，温暖问候+火焰挥手）
   统一 triggerEgg(id)，已触发状态存 IndexedDB
   ============================================================ */

import { bus, EVT } from '@/js/config.js';
import { EggStore, MetaStore } from '@/js/utils/storage.js';
import { setEnabled as setRippleEnabled } from '@/js/effects/ripple-field.js';

const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
let konamiBuffer = [];
let idleTimer = null;
let lastActivity = Date.now();
let chatRapidBuffer = [];

/* ---------- 统一触发入口 ---------- */
export async function triggerEgg(id, payload) {
  const config = await loadEggConfig();
  const egg = config.eggs.find(e => e.id === id);
  if (!egg) return;

  // 一次性检查
  if (egg.response.once_ever && await EggStore.isTriggered(id)) return;
  if (egg.response.once_per_session && await EggStore.getSessionFlag(id)) {
    await EggStore.setSessionFlag(id);
    return;
  }

  bus.emit(EVT.EGG_TRIGGER, { id, egg });

  // 执行响应
  switch (egg.response.type) {
    case 'shake-bubble':       return eggPokeMolecule(egg.response.text);
    case 'mascot-smoke':       return eggChatRapid(egg.response.text);
    case 'invert-colors':      return eggKonami(egg.response.duration_ms);
    case 'particles-shape':    return eggIdleParticles(egg.response.shapes);
    case 'warm-greeting':      return eggReturnVisit();
  }
}

async function loadEggConfig() {
  const res = await fetch('/src/assets/data/easter-eggs.json');
  return res.json();
}

/* ---------- ① 戳分子 ---------- */
async function eggPokeMolecule(text) {
  const mol = document.getElementById('fl-molecule-root');
  if (!mol) return;
  await EggStore.markTriggered('poke-molecule', false);
  await EggStore.setSessionFlag('poke-molecule');
  // 抖动
  mol.style.animation = 'fl-shake 0.4s';
  setTimeout(() => mol.style.animation = '', 400);
  bus.emit('mascot:hint', { text, duration: 2000 });
}

/* ---------- ② 喘口气 ---------- */
async function eggChatRapid(text) {
  await EggStore.setSessionFlag('chat-rapid-fire');
  bus.emit('mascot:hint', { text, duration: 1500 });
  // 伊林冒烟（通过状态扩展）
  bus.emit(EVT.MASCOT_STATE, { state: 'thinking' });
}

/* ---------- ③ Konami Code ---------- */
async function eggKonami(duration) {
  if (await EggStore.isTriggered('konami')) return;
  await EggStore.markTriggered('konami', true);
  // 反色模式
  document.documentElement.style.filter = 'invert(1) hue-rotate(180deg)';
  document.documentElement.style.transition = 'filter 0.5s';
  bus.emit('mascot:hint', { text: '彩蛋解锁：亮色模式！（3秒）', duration: 3000 });
  setTimeout(() => {
    document.documentElement.style.filter = '';
  }, duration);
}

/* ---------- ④ 粒子秘密 ---------- */
async function eggIdleParticles(shapes) {
  const shape = shapes[Math.floor(Math.random() * shapes.length)];
  // 禁用鼠标涟漪
  setRippleEnabled(false);
  bus.emit('mascot:hint', { text: '…', duration: 10000 });

  // 通过事件请求背景粒子聚拢（background-field 的 morphParticlesToShape）
  const { morphParticlesToShape, restoreParticles } = await import('@/js/modules/background-field.js');
  const positions = generateShapePositions(shape);
  await morphParticlesToShape(positions);

  // 保持5秒后恢复
  await new Promise(r => setTimeout(r, 5000));
  restoreParticles();
  // 恢复涟漪
  setRippleEnabled(true);
}

function generateShapePositions(shape) {
  // 生成心形或分子形状的目标位置数组
  const positions = [];
  const count = 100;
  if (shape === 'heart') {
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2*t) - 2 * Math.cos(3*t) - Math.cos(4*t);
      positions.push({ x: x * 0.3, y: y * 0.3, z: 0 });
    }
  } else {
    // 分子形状（简化为六边形排列）
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = i % 3 === 0 ? 2 : 1;
      positions.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0 });
    }
  }
  return positions;
}

/* ---------- ⑤ 又见面了 ---------- */
async function eggReturnVisit() {
  // 火焰挥手
  try {
    const { playWave } = await import('@/js/modules/hero-scene.js');
    playWave?.();
  } catch {}
  // 温暖问候已在 greeting.js 处理
}

/* ---------- 检测器初始化 ---------- */
export function initEasterEggs() {
  // Konami Code 检测
  window.addEventListener('keydown', (e) => {
    konamiBuffer.push(e.key);
    if (konamiBuffer.length > KONAMI.length) konamiBuffer.shift();
    if (konamiBuffer.join(',').toLowerCase() === KONAMI.join(',').toLowerCase()) {
      konamiBuffer = [];
      triggerEgg('konami');
    }
  });

  // 空闲检测（5分钟静止 → 粒子秘密）
  ['mousemove','keydown','click','touchstart','scroll'].forEach(evt => {
    window.addEventListener(evt, () => { lastActivity = Date.now(); }, { passive: true });
  });
  idleTimer = setInterval(() => {
    if (Date.now() - lastActivity > 5 * 60 * 1000) {
      triggerEgg('idle-particles');
      lastActivity = Date.now(); // 避免重复触发
    }
  }, 30000);

  // 对话连发检测
  bus.on(EVT.CHAT_SEND, () => {
    const now = Date.now();
    chatRapidBuffer = chatRapidBuffer.filter(t => now - t < 3000);
    chatRapidBuffer.push(now);
    if (chatRapidBuffer.length >= 3) {
      triggerEgg('chat-rapid-fire');
      chatRapidBuffer = [];
    }
  });

  // 回访检测（24h内）
  checkReturnVisit();

  // 3D 模块旋转检测由 molecule-3d 通过事件触发
  bus.on('molecule:front-facing', () => triggerEgg('poke-molecule'));
}

async function checkReturnVisit() {
  const visitInfo = await MetaStore.getVisitInfo();
  if (visitInfo.prevVisit && Date.now() - visitInfo.prevVisit < 24 * 60 * 60 * 1000) {
    // 24h内回访，触发温暖问候（替代普通回访）
    setTimeout(() => triggerEgg('return-visit'), 2000);
  }
}

export function stopEasterEggs() {
  if (idleTimer) clearInterval(idleTimer);
}
