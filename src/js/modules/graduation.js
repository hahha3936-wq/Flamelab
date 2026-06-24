/* ============================================================
   FlameLab · 毕业时刻（情感共鸣层）
   对照提示词 4.5 毕业时刻
   三关全通触发，约15秒序列：
   1. 画面回溯（0-3s）：背景粒子加速聚拢
   2. 旅程回顾（3-10s）：火焰重现 + 星轨物件环绕
   3. 文字浮现（8-12s）：逐行淡入
   4. 凝聚成徽章（12-15s）：火焰+物件凝聚成毕业徽章
   5. 回归平静：徽章收入个人中心
   首尾呼应：开场火星→火焰，结尾火焰→徽章
   ============================================================ */

import gsap from 'gsap';
import { bus, EVT } from '@/js/config.js';
import { playSfx } from '@/js/audio-manager.js';
import { ProgressStore } from '@/js/utils/storage.js';
import { setState as setMascotState } from '@/js/mascot/mascot-controller.js';
import { expandMask, collapseMask } from '@/js/effects/transitions.js';

let overlay = null;
let isRunning = false;

const GRAD_TEXTS = [
  '你刚刚完成了一段化学探索之旅。',
  '从好奇的问题开始，到亲手验证结束。',
  '火焰从未消失，它只是换了一种形式存在——',
  '就像知识一旦点燃了好奇心，就永远不会熄灭。',
];

/* ---------- 构建毕业场景 ---------- */
function buildScene() {
  overlay = document.createElement('div');
  overlay.className = 'fl-graduation';
  overlay.innerHTML = `
    <!-- 中央火焰（SVG 简笔） -->
    <svg class="fl-grad-flame" viewBox="0 0 100 140" width="120" height="168" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);">
      <defs>
        <radialGradient id="fl-grad-flame-grad" cx="50%" cy="60%" r="50%">
          <stop offset="0%" stop-color="#fff8e7"/>
          <stop offset="40%" stop-color="#f0c27f"/>
          <stop offset="100%" stop-color="#8b2500"/>
        </radialGradient>
      </defs>
      <path d="M50 10 C 56 30, 75 45, 75 75 C 75 100, 63 120, 50 120 C 37 120, 25 100, 25 75 C 25 50, 35 40, 40 25 C 41 30, 46 28, 50 10 Z"
            fill="url(#fl-grad-flame-grad)" opacity="0" id="fl-grad-flame-body"/>
      <ellipse cx="50" cy="85" rx="10" ry="20" fill="#fff8e7" opacity="0" id="fl-grad-flame-core"/>
    </svg>

    <!-- 星轨物件容器 -->
    <div class="fl-grad-orbit" id="fl-grad-orbit" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:600px;height:600px;"></div>

    <!-- 文字容器 -->
    <div class="fl-grad-text" id="fl-grad-text" style="position:absolute;top:20%;left:50%;transform:translateX(-50%);width:100%;text-align:center;"></div>

    <!-- 徽章容器 -->
    <div class="fl-grad-badge" id="fl-grad-badge" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(0);opacity:0;"></div>

    <!-- 提示文字 -->
    <div id="fl-grad-hint" style="position:absolute;bottom:15%;left:50%;transform:translateX(-50%);color:var(--fl-text-secondary);font-size:14px;opacity:0;"></div>
  `;
  document.body.appendChild(overlay);
}

/* 徽章 SVG */
function badgeSVG() {
  return `
    <svg viewBox="0 0 240 240" width="160" height="160">
      <defs>
        <linearGradient id="fl-badge-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f0c27f"/>
          <stop offset="100%" stop-color="#d4a574"/>
        </linearGradient>
      </defs>
      <!-- 外圈月桂叶环 -->
      <circle cx="120" cy="120" r="110" fill="none" stroke="url(#fl-badge-grad)" stroke-width="3" opacity="0.8"/>
      <!-- 月桂叶装饰 -->
      <g fill="url(#fl-badge-grad)" opacity="0.7">
        ${Array.from({length: 16}, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const x = 120 + Math.cos(a) * 110;
          const y = 120 + Math.sin(a) * 110;
          return `<ellipse cx="${x}" cy="${y}" rx="4" ry="8" transform="rotate(${a * 180 / Math.PI} ${x} ${y})"/>`;
        }).join('')}
      </g>
      <!-- 内圈 -->
      <circle cx="120" cy="120" r="85" fill="rgba(19,19,31,0.8)" stroke="url(#fl-badge-grad)" stroke-width="1.5"/>
      <!-- 火焰+分子融合图案 -->
      <path d="M120 60 C 126 80, 138 92, 138 115 C 138 140, 128 155, 120 155 C 112 155, 102 140, 102 115 C 102 95, 112 85, 116 70 C 117 75, 120 72, 120 60 Z"
            fill="url(#fl-badge-grad)"/>
      <!-- 分子结构装饰 -->
      <circle cx="120" cy="125" r="6" fill="#6c8ebf" opacity="0.8"/>
      <circle cx="100" cy="140" r="4" fill="#6c8ebf" opacity="0.6"/>
      <circle cx="140" cy="140" r="4" fill="#6c8ebf" opacity="0.6"/>
      <line x1="120" y1="125" x2="100" y2="140" stroke="#6c8ebf" stroke-width="1.5" opacity="0.5"/>
      <line x1="120" y1="125" x2="140" y2="140" stroke="#6c8ebf" stroke-width="1.5" opacity="0.5"/>
      <!-- 底部弧形文字 -->
      <path id="fl-badge-text-path" d="M 50 120 A 70 70 0 0 0 190 120" fill="none"/>
      <text font-family="serif" font-size="14" fill="#f0c27f" letter-spacing="3">
        <textPath href="#fl-badge-text-path" startOffset="50%" text-anchor="middle">FlameLab 探索者</textPath>
      </text>
    </svg>
  `;
}

/* 星轨物件 */
function buildOrbitItems() {
  const orbit = document.getElementById('fl-grad-orbit');
  const items = [
    { type: 'formula', content: 'C + O₂ → CO₂', color: '#f0c27f' },
    { type: 'formula', content: 'Ca(OH)₂ + CO₂', color: '#a3c4f3' },
    { type: 'icon', content: '◇', color: '#6c8ebf' },  // 分子
    { type: 'icon', content: '⚗', color: '#5e9e8b' },  // 实验
    { type: 'icon', content: '★', color: '#d4a574' },  // 测评
    { type: 'formula', content: '2C + O₂ → 2CO', color: '#f0c27f' },
    { type: 'icon', content: '✦', color: '#a3c4f3' },
    { type: 'icon', content: '🔥', color: '#f0c27f' },
  ];
  items.forEach((item, i) => {
    const el = document.createElement('div');
    el.style.cssText = `
      position:absolute; top:50%; left:50%;
      font-family: ${item.type === 'formula' ? 'monospace' : 'serif'};
      font-size: ${item.type === 'icon' ? '28px' : '15px'};
      color: ${item.color}; opacity:0;
      transform-origin: 0 0;
      white-space: nowrap;
      text-shadow: 0 0 10px ${item.color}66;
    `;
    el.textContent = item.content;
    el.dataset.angle = (i / items.length) * 360;
    el.dataset.radius = 200 + (i % 2) * 40;
    el.classList.add('fl-grad-orbit-item');
    orbit.appendChild(el);
  });
}

/* ---------- 启动毕业序列 ---------- */
export async function startGraduation() {
  if (isRunning) return;
  isRunning = true;

  const progress = await ProgressStore.get();
  if (progress.graduationDone) {
    // 已毕业，不再触发
    isRunning = false;
    return;
  }

  playSfx('level_pass');
  setMascotState('graduation');

  buildScene();
  buildOrbitItems();

  await expandMask(window.innerWidth / 2, window.innerHeight / 2, 800);
  overlay.classList.add('is-active');

  const tl = gsap.timeline();

  // 阶段1：火焰重现（0-3s）
  tl.to('#fl-grad-flame-body', { opacity: 1, duration: 1.5, ease: 'power2.out' }, 0);
  tl.to('#fl-grad-flame-core', { opacity: 0.9, duration: 1.5, ease: 'power2.out' }, 0.3);
  tl.to('#fl-grad-flame-body', { scale: 1.1, duration: 1, ease: 'sine.inOut', yoyo: true, repeat: 1, transformOrigin: '50% 80%' }, 1.5);

  // 阶段2：星轨物件依次出现并环绕（3-10s）
  const orbitItems = document.querySelectorAll('.fl-grad-orbit-item');
  orbitItems.forEach((item, i) => {
    tl.to(item, { opacity: 0.8, duration: 0.8, ease: 'power2.out' }, 3 + i * 0.3);
  });
  // 旋转
  const orbit = document.getElementById('fl-grad-orbit');
  let orbitAngle = 0;
  const rotateOrbit = () => {
    orbitAngle += 0.3;
    orbitItems.forEach(item => {
      const baseAngle = parseFloat(item.dataset.angle) + orbitAngle;
      const radius = parseFloat(item.dataset.radius);
      const x = Math.cos(baseAngle * Math.PI / 180) * radius;
      const y = Math.sin(baseAngle * Math.PI / 180) * radius;
      item.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
    if (isRunning) requestAnimationFrame(rotateOrbit);
  };
  rotateOrbit();

  // 阶段3：文字逐行浮现（8-12s）
  const textContainer = document.getElementById('fl-grad-text');
  GRAD_TEXTS.forEach((line, i) => {
    const lineEl = document.createElement('div');
    lineEl.textContent = line;
    lineEl.style.cssText = `
      opacity: 0; margin-bottom: 16px;
      font-size: ${i === GRAD_TEXTS.length - 1 ? 'clamp(24px, 3vw, 32px)' : 'clamp(18px, 2.2vw, 26px)'};
      text-shadow: 0 0 ${i === GRAD_TEXTS.length - 1 ? '40px' : '20px'} var(--fl-amber-glow);
    `;
    textContainer.appendChild(lineEl);
    tl.to(lineEl, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 8 + i * 0.6);
  });

  // 阶段4：凝聚成徽章（12-15s）
  tl.to(['#fl-grad-flame-body', '#fl-grad-flame-core'], {
    opacity: 0, scale: 0.3, duration: 1, ease: 'power2.in',
    transformOrigin: '50% 80%',
  }, 12);
  tl.to('.fl-grad-orbit-item', {
    opacity: 0, scale: 0.3, duration: 1, ease: 'power2.in',
  }, 12);
  tl.to('#fl-grad-text > div', { opacity: 0, duration: 0.6 }, 12);

  const badge = document.getElementById('fl-grad-badge');
  badge.innerHTML = badgeSVG();
  tl.to(badge, {
    opacity: 1, scale: 1, duration: 1.2, ease: 'back.out(1.2)',
    onComplete: () => playSfx('level_pass'),
  }, 12.5);

  // 提示文字
  const hint = document.getElementById('fl-grad-hint');
  tl.to(hint, { opacity: 1, duration: 0.8, onComplete: () => {
    hint.textContent = '已收入你的个人中心';
  }}, 14);

  // 阶段5：回归平静
  tl.to({}, { duration: 2, onComplete: async () => {
    await ProgressStore.patch({ graduationDone: true, achievements: { graduate: true } });
    bus.emit(EVT.PROGRESS_UPDATE);

    // 徽章飘向个人中心
    const profileBtn = document.getElementById('fl-profile-btn');
    if (profileBtn && badge) {
      const btnRect = profileBtn.getBoundingClientRect();
      const badgeRect = badge.getBoundingClientRect();
      gsap.to(badge, {
        x: btnRect.left + btnRect.width/2 - (badgeRect.left + badgeRect.width/2),
        y: btnRect.top + btnRect.height/2 - (badgeRect.top + badgeRect.height/2),
        scale: 0.2, opacity: 0, duration: 1, ease: 'power2.in',
        onComplete: () => {
          profileBtn.classList.add('fl-glow-pulse');
          overlay.remove();
          overlay = null;
          isRunning = false;
          collapseMask(600);
        }
      });
    } else {
      overlay.remove();
      overlay = null;
      isRunning = false;
      collapseMask(600);
    }
  }}, 15);
}

export function isGraduationRunning() { return isRunning; }
