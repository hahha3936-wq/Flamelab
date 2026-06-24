/* ============================================================
   FlameLab · 伊林小导师 —— SVG 形象 + 9 态情绪系统
   对照提示词 2.7 伊林小导师
   纯 SVG 滴形火苗精灵，琥珀金渐变，圆点眼睛，无嘴
   9 种情绪状态：
     idle(待机) thinking(思考) happy(开心) encourage(鼓励)
     surprised(惊讶) sleepy(困倦) knock(敲窗) reading(看书) graduation(毕业感动)
   眼睛形态用 SVG path d 过渡，附加元素淡入
   出现位置：①对话气泡头像(40×50) ②右下角全局悬浮(60×75)
   ============================================================ */

import { bus } from '@/js/config.js';
import { playSfx } from '@/js/audio-manager.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/* ---------- 眼睛形态 path 定义（不同情绪） ----------
   左眼中心 (32,56) 右眼中心 (48,56)，半径 3.2
   - normal: 实心圆点（默认）
   - happy: 月牙笑眼（弧线）
   - sleepy: 半闭（上眼睑下移）
   - thinking: 向上看（瞳孔上移）
   - surprised: 放大1.5倍
   - encourage: 倾斜（歪头）
*/
const EYE_PATHS = {
  normal: {
    // 实心圆点用 circle
    left:  { type: 'circle', cx: 32, cy: 56, r: 3.2 },
    right: { type: 'circle', cx: 48, cy: 56, r: 3.2 },
  },
  happy: {
    // 月牙笑眼：弧形 path
    left:  { type: 'path', d: 'M 28 56 Q 32 50 36 56' },
    right: { type: 'path', d: 'M 44 56 Q 48 50 52 56' },
  },
  sleepy: {
    // 半闭：扁椭圆
    left:  { type: 'ellipse', cx: 32, cy: 58, rx: 3.2, ry: 1.2 },
    right: { type: 'ellipse', cx: 48, cy: 58, rx: 3.2, ry: 1.2 },
  },
  thinking: {
    // 向上看：小圆点上移
    left:  { type: 'circle', cx: 32, cy: 53, r: 2.8 },
    right: { type: 'circle', cx: 48, cy: 53, r: 3.4 }, // 一只稍大
  },
  surprised: {
    // 放大1.5倍
    left:  { type: 'circle', cx: 32, cy: 56, r: 4.8 },
    right: { type: 'circle', cx: 48, cy: 56, r: 4.8 },
  },
  encourage: {
    // 正常圆点，由身体倾斜表达
    left:  { type: 'circle', cx: 32, cy: 56, r: 3.2 },
    right: { type: 'circle', cx: 48, cy: 56, r: 3.2 },
  },
  knock: {
    // 正常，身体转向
    left:  { type: 'circle', cx: 32, cy: 56, r: 3.2 },
    right: { type: 'circle', cx: 48, cy: 56, r: 3.2 },
  },
  reading: {
    // 向下看
    left:  { type: 'circle', cx: 32, cy: 59, r: 2.8 },
    right: { type: 'circle', cx: 48, cy: 59, r: 2.8 },
  },
  graduation: {
    // 月牙笑眼（同 happy）
    left:  { type: 'path', d: 'M 28 56 Q 32 50 36 56' },
    right: { type: 'path', d: 'M 44 56 Q 48 50 52 56' },
  },
};

/* ---------- 附加元素显隐映射 ---------- */
const EXTRAS = {
  idle:        { dots: 0, halo: 0, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  thinking:    { dots: 1, halo: 0, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  happy:       { dots: 0, halo: 1, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  encourage:   { dots: 0, halo: 0, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  surprised:   { dots: 0, halo: 1, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  sleepy:      { dots: 0, halo: 0, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  knock:       { dots: 0, halo: 0, smoke: 0, book: 0, tears: 0, rainbow: 0 },
  reading:     { dots: 0, halo: 0, smoke: 0, book: 1, tears: 0, rainbow: 0 },
  graduation:  { dots: 0, halo: 1, smoke: 0, book: 0, tears: 1, rainbow: 1 },
};

/* 构建伊林 SVG（含所有情绪元素，默认隐藏） */
function buildMascotSVG() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 80 100');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.innerHTML = `
    <defs>
      <linearGradient id="fl-mascot-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%"  stop-color="#f0c27f"/>
        <stop offset="60%" stop-color="#d4a574"/>
        <stop offset="100%" stop-color="#b8865a"/>
      </linearGradient>
      <linearGradient id="fl-mascot-rainbow" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%"   stop-color="#c46b6b"/>
        <stop offset="25%"  stop-color="#c9a84c"/>
        <stop offset="50%"  stop-color="#5e9e8b"/>
        <stop offset="75%"  stop-color="#6c8ebf"/>
        <stop offset="100%" stop-color="#a06cc4"/>
      </linearGradient>
      <filter id="fl-mascot-blur"><feGaussianBlur stdDeviation="1.2"/></filter>
    </defs>

    <!-- 地面反光阴影 -->
    <ellipse class="fl-mascot__shadow" cx="40" cy="92" rx="18" ry="3.5"
             fill="#d4a574" opacity="0.25" filter="url(#fl-mascot-blur)"/>

    <!-- 主体组（用于整体倾斜/摇摆） -->
    <g class="fl-mascot__body-group">
      <!-- 主体：水滴/火焰融合形状 -->
      <path class="fl-mascot__body" d="M40 8
               C 44 24, 60 34, 60 58
               C 60 76, 51 90, 40 90
               C 29 90, 20 76, 20 58
               C 20 36, 28 30, 32 22
               C 33 26, 37 24, 40 8 Z"
            fill="url(#fl-mascot-grad)"
            stroke="#f0c27f" stroke-width="0.5" stroke-opacity="0.6"/>

      <!-- 内层高光 -->
      <path d="M40 18 C 42 30, 52 38, 52 56 C 52 68, 47 78, 40 80"
            fill="none" stroke="#fff8e7" stroke-width="2" stroke-opacity="0.4" stroke-linecap="round"/>

      <!-- 眼睛容器（动态切换形态） -->
      <g class="fl-mascot__eyes">
        <g class="fl-mascot__eye fl-mascot__eye--left"></g>
        <g class="fl-mascot__eye fl-mascot__eye--right"></g>
      </g>

      <!-- 附加元素：思考小点 -->
      <g class="fl-mascot__extras fl-mascot__dots" opacity="0">
        <circle class="fl-mascot__dot" cx="34" cy="20" r="1.6" fill="#f0c27f"/>
        <circle class="fl-mascot__dot" cx="40" cy="16" r="1.6" fill="#f0c27f"/>
        <circle class="fl-mascot__dot" cx="46" cy="20" r="1.6" fill="#f0c27f"/>
      </g>

      <!-- 附加元素：光晕（开心/惊讶/毕业） -->
      <ellipse class="fl-mascot__extras fl-mascot__halo" cx="40" cy="48" rx="28" ry="34"
               fill="none" stroke="#f0c27f" stroke-width="1" opacity="0"/>

      <!-- 附加元素：冒烟（彩蛋②） -->
      <g class="fl-mascot__extras fl-mascot__smoke" opacity="0">
        <path d="M40 14 Q 38 8 42 4 Q 46 8 44 14" fill="none" stroke="#8a8690" stroke-width="1.5" opacity="0.6"/>
      </g>

      <!-- 附加元素：小书（看书态） -->
      <g class="fl-mascot__extras fl-mascot__book" opacity="0">
        <rect x="30" y="72" width="20" height="12" rx="1" fill="#1a1a2e" stroke="#6c8ebf" stroke-width="0.8"/>
        <line x1="40" y1="72" x2="40" y2="84" stroke="#6c8ebf" stroke-width="0.6"/>
      </g>

      <!-- 附加元素：感动泪（毕业态） -->
      <g class="fl-mascot__extras fl-mascot__tears" opacity="0">
        <path d="M30 64 Q 28 70 30 72" fill="none" stroke="#a3c4f3" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M50 64 Q 52 70 50 72" fill="none" stroke="#a3c4f3" stroke-width="1.5" stroke-linecap="round"/>
      </g>
    </g>

    <!-- 彩虹火苗（毕业态，覆盖主体上方） -->
    <path class="fl-mascot__rainbow-flame" d="M40 4 C 42 10, 44 12, 44 16 C 44 18, 42 18, 40 14 Z"
          fill="url(#fl-mascot-rainbow)" opacity="0"/>
  `;
  return svg;
}

/* ---------- 状态机控制器（每个实例独立） ---------- */
class MascotInstance {
  constructor(svg, opts = {}) {
    this.svg = svg;
    this.opts = opts;
    this.state = 'idle';
    this.bodyGroup = svg.querySelector('.fl-mascot__body-group');
    this.body = svg.querySelector('.fl-mascot__body');
    this.leftEyeG = svg.querySelector('.fl-mascot__eye--left');
    this.rightEyeG = svg.querySelector('.fl-mascot__eye--right');
    this.idleLookRaf = null;
    this.wobbleRaf = null;
    this.dotsRaf = null;

    // 设置身体呼吸
    if (this.body) {
      this.body.style.transformOrigin = '40px 90px';
      this.body.style.animation = 'fl-breathe 4s var(--fl-ease-sine) infinite';
    }

    // 初始态
    this.setState('idle');
    // 默认待机：眼睛缓慢左右看
    this.startIdleLook();
  }

  /* 渲染眼睛形态 */
  renderEye(eyeG, eyeDef) {
    eyeG.innerHTML = '';
    let el;
    if (eyeDef.type === 'circle') {
      el = document.createElementNS(SVG_NS, 'circle');
      el.setAttribute('cx', eyeDef.cx);
      el.setAttribute('cy', eyeDef.cy);
      el.setAttribute('r', eyeDef.r);
    } else if (eyeDef.type === 'ellipse') {
      el = document.createElementNS(SVG_NS, 'ellipse');
      el.setAttribute('cx', eyeDef.cx);
      el.setAttribute('cy', eyeDef.cy);
      el.setAttribute('rx', eyeDef.rx);
      el.setAttribute('ry', eyeDef.ry);
    } else if (eyeDef.type === 'path') {
      el = document.createElementNS(SVG_NS, 'path');
      el.setAttribute('d', eyeDef.d);
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke', '#fff8e7');
      el.setAttribute('stroke-width', '2');
      el.setAttribute('stroke-linecap', 'round');
    }
    if (el && eyeDef.type !== 'path') {
      el.setAttribute('fill', '#fff8e7');
    }
    if (el) eyeG.appendChild(el);
  }

  setState(state) {
    if (!EYE_PATHS[state]) return;
    const prev = this.state;
    this.state = state;

    // 眼睛形态（0.3s 交叉淡入）
    const eyes = EYE_PATHS[state];
    this.leftEyeG.style.transition = 'opacity 0.3s';
    this.rightEyeG.style.transition = 'opacity 0.3s';
    this.leftEyeG.style.opacity = '0';
    this.rightEyeG.style.opacity = '0';
    setTimeout(() => {
      this.renderEye(this.leftEyeG, eyes.left);
      this.renderEye(this.rightEyeG, eyes.right);
      this.leftEyeG.style.opacity = '1';
      this.rightEyeG.style.opacity = '1';
    }, 150);

    // 附加元素显隐
    const extras = EXTRAS[state] || EXTRAS.idle;
    this.setExtra('dots', extras.dots);
    this.setExtra('halo', extras.halo);
    this.setExtra('smoke', extras.smoke);
    this.setExtra('book', extras.book);
    this.setExtra('tears', extras.tears);

    // 彩虹火苗（毕业态）
    const rainbow = svg => svg.querySelector('.fl-mascot__rainbow-flame');
    const rf = rainbow(this.svg);
    if (rf) rf.style.transition = 'opacity 0.6s';
    if (rf) rf.style.opacity = extras.rainbow ? '0.9' : '0';

    // 各状态专属动画
    this.stopStateAnimations();
    if (state === 'thinking') this.startDotsBounce();
    if (state === 'encourage') this.startWobble();
    if (state === 'sleepy') this.startDrowse();
    if (state === 'knock') this.startKnock();
    if (state === 'happy' || state === 'surprised') this.startHaloPulse(extras.halo);
    if (state === 'idle') this.startIdleLook();
  }

  setExtra(name, opacity) {
    const el = this.svg.querySelector(`.fl-mascot__${name}`);
    if (el) {
      el.style.transition = 'opacity 0.4s var(--fl-ease-out)';
      el.style.opacity = opacity ? '1' : '0';
    }
  }

  stopStateAnimations() {
    if (this.idleLookRaf) { cancelAnimationFrame(this.idleLookRaf); this.idleLookRaf = null; }
    if (this.wobbleRaf) { cancelAnimationFrame(this.wobbleRaf); this.wobbleRaf = null; }
    if (this.dotsRaf) { cancelAnimationFrame(this.dotsRaf); this.dotsRaf = null; }
    if (this.bodyGroup) this.bodyGroup.style.transform = '';
  }

  /* 默认待机：眼睛缓慢左右看（4秒周期 sin 波） */
  startIdleLook() {
    if (this.state !== 'idle') return;
    const animate = (t) => {
      if (this.state !== 'idle') return;
      const offset = Math.sin(t * 0.001 * Math.PI / 2) * 1.5;
      const leftCircle = this.leftEyeG.querySelector('circle, ellipse');
      const rightCircle = this.rightEyeG.querySelector('circle, ellipse');
      if (leftCircle) leftCircle.setAttribute('cx', 32 + offset);
      if (rightCircle) rightCircle.setAttribute('cx', 48 + offset);
      this.idleLookRaf = requestAnimationFrame(animate);
    };
    this.idleLookRaf = requestAnimationFrame(animate);
  }

  /* 思考态：三个小点依次跳动 */
  startDotsBounce() {
    const dots = this.svg.querySelectorAll('.fl-mascot__dot');
    if (!dots.length) return;
    let phase = 0;
    const animate = (t) => {
      if (this.state !== 'thinking') return;
      dots.forEach((d, i) => {
        const offset = Math.max(0, Math.sin(t * 0.005 - i * 0.8)) * 3;
        d.setAttribute('cy', [20, 16, 20][i] - offset);
      });
      this.dotsRaf = requestAnimationFrame(animate);
    };
    this.dotsRaf = requestAnimationFrame(animate);
  }

  /* 鼓励态：身体轻微左右摇摆（2°振幅） */
  startWobble() {
    const animate = (t) => {
      if (this.state !== 'encourage') return;
      const angle = Math.sin(t * 0.003) * 2;
      if (this.bodyGroup) {
        this.bodyGroup.style.transformOrigin = '40px 90px';
        this.bodyGroup.style.transform = `rotate(${angle}deg)`;
      }
      this.wobbleRaf = requestAnimationFrame(animate);
    };
    this.wobbleRaf = requestAnimationFrame(animate);
  }

  /* 困倦态：身体缓慢下沉再弹回（打盹） */
  startDrowse() {
    const animate = (t) => {
      if (this.state !== 'sleepy') return;
      const dip = Math.sin(t * 0.0015) * 2 + 2;
      if (this.bodyGroup) {
        this.bodyGroup.style.transform = `translateY(${dip}px)`;
      }
      this.wobbleRaf = requestAnimationFrame(animate);
    };
    this.wobbleRaf = requestAnimationFrame(animate);
  }

  /* 敲窗态：身体转向左侧，手敲气泡边框 */
  startKnock() {
    if (this.bodyGroup) {
      this.bodyGroup.style.transformOrigin = '40px 90px';
      this.bodyGroup.style.transform = 'rotate(-8deg)';
    }
    // 敲击音效（两声笃笃）
    playSfx('knock');
    setTimeout(() => { if (this.state === 'knock') playSfx('knock'); }, 400);
  }

  /* 光晕脉动（开心/惊讶） */
  startHaloPulse(intensity) {
    const halo = this.svg.querySelector('.fl-mascot__halo');
    if (!halo) return;
    const animate = (t) => {
      if (this.state !== 'happy' && this.state !== 'surprised') return;
      const scale = 1 + Math.sin(t * 0.003) * 0.08;
      const op = (0.3 + Math.sin(t * 0.003) * 0.2) * intensity;
      halo.setAttribute('transform', `scale(${scale})`);
      halo.style.opacity = op;
      this.wobbleRaf = requestAnimationFrame(animate);
    };
    this.wobbleRaf = requestAnimationFrame(animate);
  }
}

/* ---------- 全局悬浮伊林 ---------- */
let globalWrap = null;
let bubbleEl = null;
let bubbleTimer = null;
let globalInstance = null;

export function initMascotGlobal() {
  const slot = document.getElementById('fl-mascot-global');
  if (!slot) return;
  slot.innerHTML = '';
  slot.style.pointerEvents = 'auto';

  globalWrap = document.createElement('div');
  globalWrap.className = 'fl-mascot-global__inner';
  globalWrap.style.cssText = 'position:relative;width:60px;height:75px;cursor:grab;';
  const svg = buildMascotSVG();
  globalWrap.appendChild(svg);

  bubbleEl = document.createElement('div');
  bubbleEl.className = 'fl-mascot-bubble';
  bubbleEl.style.cssText = `
    position:absolute; right:72px; bottom:30px;
    max-width:240px; padding:10px 14px;
    background: var(--fl-bg-secondary, #fff); border:1px solid var(--fl-border-amber, rgba(245,166,35,0.5));
    border-radius:12px; box-shadow: var(--fl-shadow-md, 0 4px 12px rgba(0,0,0,0.08));
    color: var(--fl-text-primary, #1a1a2e); font-size:14px; line-height:1.6;
    opacity:0; transform: translateY(8px); transition: all .4s var(--fl-ease-out);
    pointer-events:none; white-space:normal;
  `;
  globalWrap.appendChild(bubbleEl);

  slot.appendChild(globalWrap);

  globalInstance = new MascotInstance(svg);

  // 拖拽移动
  let isDragging = false, startX, startY, origX, origY, moved = false;
  slot.addEventListener('mousedown', (e) => {
    isDragging = true;
    moved = false;
    const rect = slot.getBoundingClientRect();
    startX = e.clientX; startY = e.clientY;
    origX = rect.left; origY = rect.top;
    slot.style.cursor = 'grabbing';
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    slot.style.left = (origX + dx) + 'px';
    slot.style.top = (origY + dy) + 'px';
    slot.style.right = 'auto';
    slot.style.bottom = 'auto';
  });
  window.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      slot.style.cursor = 'pointer';
    }
  });

  // 点击：非拖拽时弹出迷你对话
  slot.addEventListener('click', (e) => {
    if (moved) return; // 拖拽过就不触发
    toggleMascotChat();
  });

  bus.on('mascot:hint', ({ text, duration = 3000 }) => {
    showHint(text, duration);
  });
}

/* 伊林迷你对话面板 */
let mascotChatOpen = false;
let mascotChatEl = null;

function toggleMascotChat() {
  if (mascotChatOpen) {
    mascotChatEl?.classList.remove('is-visible');
    mascotChatOpen = false;
    return;
  }

  if (!mascotChatEl) {
    mascotChatEl = document.createElement('div');
    mascotChatEl.className = 'fl-mascot-chat';
    mascotChatEl.style.cssText = `
      position:fixed; bottom:115px; right:28px; width:320px; max-height:450px;
      background:var(--fl-bg-secondary, #fff); border:1px solid var(--fl-border-amber, rgba(245,166,35,0.5));
      border-radius:var(--fl-radius-lg, 20px); box-shadow:var(--fl-shadow-lg, 0 8px 24px rgba(0,0,0,0.1));
      z-index:300; display:flex; flex-direction:column; overflow:hidden;
      opacity:0; transform:translateY(10px); transition: all .35s var(--fl-ease-out);
      pointer-events:none;
    `;
    mascotChatEl.innerHTML = `
      <div style="padding:12px 16px; border-bottom:1px solid var(--fl-border); display:flex; align-items:center; gap:8px; cursor:move;" id="fl-mascot-chat-drag">
        <span style="font-size:16px;">🔥</span>
        <span style="flex:1; font-family:var(--fl-font-serif); font-size:14px; color:var(--fl-amber-bright);">伊林小导师</span>
        <button class="fl-quiz-explain-close" id="fl-mascot-chat-close" aria-label="关闭">✕</button>
      </div>
      <div id="fl-mascot-chat-msgs" style="flex:1; overflow-y:auto; padding:12px; display:flex; flex-direction:column; gap:8px; min-height:200px;">
        <div style="background:rgba(255,255,255,0.04); border:1px solid var(--fl-border); border-left:3px solid var(--fl-amber); border-radius:var(--fl-radius-md); padding:10px 14px; font-size:13px; line-height:1.7; color:var(--fl-text-primary);">
          你好！我是伊林小导师 🔥 有什么化学问题想问吗？
        </div>
      </div>
      <div style="padding:10px 12px; border-top:1px solid var(--fl-border); display:flex; gap:6px;">
        <input class="fl-chat__input" id="fl-mascot-chat-input" type="text" placeholder="问伊林…" autocomplete="off" style="font-size:13px; padding:8px 12px;"/>
        <button class="fl-chat__send-btn" id="fl-mascot-chat-send" aria-label="发送" style="width:36px;height:36px;font-size:14px;">↑</button>
      </div>
    `;
    document.body.appendChild(mascotChatEl);

    // 关闭
    mascotChatEl.querySelector('#fl-mascot-chat-close').addEventListener('click', toggleMascotChat);

    // 发送
    const chatInput = mascotChatEl.querySelector('#fl-mascot-chat-input');
    const chatSend = mascotChatEl.querySelector('#fl-mascot-chat-send');
    chatSend.addEventListener('click', () => sendMascotChat(chatInput));
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMascotChat(chatInput); }
    });

    // 拖拽
    const dragHandle = mascotChatEl.querySelector('#fl-mascot-chat-drag');
    let dIsDragging = false, dStartX, dStartY, dOrigX, dOrigY;
    dragHandle.addEventListener('mousedown', (e) => {
      dIsDragging = true;
      const r = mascotChatEl.getBoundingClientRect();
      dStartX = e.clientX; dStartY = e.clientY;
      dOrigX = r.left; dOrigY = r.top;
      mascotChatEl.style.transition = 'none';
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dIsDragging) return;
      mascotChatEl.style.left = (dOrigX + e.clientX - dStartX) + 'px';
      mascotChatEl.style.top = (dOrigY + e.clientY - dStartY) + 'px';
      mascotChatEl.style.right = 'auto';
      mascotChatEl.style.bottom = 'auto';
    });
    window.addEventListener('mouseup', () => { dIsDragging = false; mascotChatEl.style.transition = ''; });
  }

  mascotChatEl.classList.add('is-visible');
  mascotChatOpen = true;
  setTimeout(() => mascotChatEl.querySelector('#fl-mascot-chat-input')?.focus(), 400);
}

async function sendMascotChat(inputEl) {
  const text = inputEl.value.trim();
  if (!text) return;
  inputEl.value = '';
  const msgsEl = mascotChatEl.querySelector('#fl-mascot-chat-msgs');

  // 用户消息
  const ub = document.createElement('div');
  ub.style.cssText = 'background:var(--fl-amber-soft); border:1px solid var(--fl-border-amber); border-radius:var(--fl-radius-md); padding:8px 12px; font-size:13px; color:var(--fl-text-primary); align-self:flex-end; max-width:85%;';
  ub.textContent = text;
  msgsEl.appendChild(ub);

  // AI回复
  const ab = document.createElement('div');
  ab.style.cssText = 'background:rgba(255,255,255,0.04); border:1px solid var(--fl-border); border-left:3px solid var(--fl-amber); border-radius:var(--fl-radius-md); padding:10px 14px; font-size:13px; line-height:1.7; color:var(--fl-text-primary);';
  msgsEl.appendChild(ab);
  msgsEl.scrollTop = msgsEl.scrollHeight;

  try {
    const { streamDeepSeek } = await import('@/js/utils/ai-service.js');
    let full = '';
    await streamDeepSeek([{ role: 'user', content: text }], {
      onDelta: (chunk, f) => { full = f; ab.innerHTML = full + '<span class="fl-chat__cursor"></span>'; msgsEl.scrollTop = msgsEl.scrollHeight; },
      onDone: (final) => { ab.innerHTML = final || full; },
      onError: (err) => { ab.innerHTML = `<span style="color:var(--fl-error);">连接失败：${err.message}</span>`; },
    });
  } catch (e) {
    ab.innerHTML = `<span style="color:var(--fl-error);">连接失败</span>`;
  }
}

/* 全局伊林状态切换（供 mascot-controller 调用） */
export function setMascotState(state, opts) {
  globalInstance?.setState(state, opts);
}

/* 显示气泡提示 */
export function showHint(text, duration = 3000) {
  if (!bubbleEl) return;
  bubbleEl.textContent = text;
  bubbleEl.style.opacity = '1';
  bubbleEl.style.transform = 'translateY(0)';
  if (bubbleTimer) clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    bubbleEl.style.opacity = '0';
    bubbleEl.style.transform = 'translateY(8px)';
  }, duration);
}

/** 为对话气泡头像生成小号伊林 SVG（40×50）+ 实例 */
export function buildMascotAvatarSVG() {
  const svg = buildMascotSVG();
  svg.setAttribute('width', '40');
  svg.setAttribute('height', '50');
  const instance = new MascotInstance(svg);
  return { svg, instance };
}

export function getGlobalMascot() { return globalInstance; }
