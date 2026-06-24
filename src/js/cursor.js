/* ============================================================
   FlameLab · 自定义光标控制器
   对照提示词 2.6 全局交互细节
   8px 琥珀发光点 + 50ms 延迟跟随（requestAnimationFrame 插值）
   状态：默认 / 可点击圆环 / 3D十字准星 / 文本竖线 / 拖拽实心 / 忙碌脉冲
   磁吸：hover 可点击元素时光标被吸引向元素中心 2-3px
   仅桌面 hover+fine 指针；移动端自动禁用
   ============================================================ */

import { CURSOR_ENABLED } from '@/js/config.js';

const STATES = ['clickable', 'crosshair', 'text', 'dragging', 'busy'];

class CursorController {
  constructor() {
    this.enabled = CURSOR_ENABLED;
    if (!this.enabled) return;

    this.el = document.getElementById('fl-cursor');
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.id = 'fl-cursor';
      document.body.appendChild(this.el);
    }

    // 目标位置（鼠标真实位置）与渲染位置（插值后）
    this.tx = window.innerWidth / 2;
    this.ty = window.innerHeight / 2;
    this.x = this.tx;
    this.y = this.ty;

    // 磁吸目标
    this.magnet = null;        // { el, cx, cy, radius }
    this.lastState = 'default';
    this.raf = null;

    this._onMove = this._onMove.bind(this);
    this._onOver = this._onOver.bind(this);
    this._onOut = this._onOut.bind(this);
    this._onDown = this._onDown.bind(this);
    this._onUp = this._onUp.bind(this);
    this._onLeave = this._onLeave.bind(this);
    this._onEnter = this._onEnter.bind(this);
    this._tick = this._tick.bind(this);

    this._init();
  }

  _init() {
    document.body.classList.add('fl-custom-cursor');
    window.addEventListener('mousemove', this._onMove, { passive: true });
    document.addEventListener('mouseover', this._onOver, { passive: true });
    document.addEventListener('mouseout', this._onOut, { passive: true });
    document.addEventListener('mousedown', this._onDown, { passive: true });
    document.addEventListener('mouseup', this._onUp, { passive: true });
    document.addEventListener('mouseleave', this._onLeave);
    document.addEventListener('mouseenter', this._onEnter);
    this._tick();
  }

  _onMove(e) {
    this.tx = e.clientX;
    this.ty = e.clientY;
  }

  /* 事件委托：根据鼠标下方元素决定光标状态 */
  _onOver(e) {
    const target = e.target;
    if (!(target instanceof Element)) return;

    // 3D 场景容器
    if (target.closest('[data-cursor="crosshair"]')) {
      this.setState('crosshair');
      this.magnet = null;
      return;
    }
    // 文本/输入
    if (target.closest('input, textarea, [contenteditable="true"], [data-cursor="text"]')) {
      this.setState('text');
      this.magnet = null;
      return;
    }
    // 可点击元素
    const clickEl = target.closest('a, button, [data-cursor="clickable"], .fl-tag, .fl-card.is-hoverable, .fl-switch');
    if (clickEl) {
      this.setState('clickable');
      // 磁吸：记录元素中心，半径内吸引
      const r = clickEl.getBoundingClientRect();
      this.magnet = {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        radius: Math.max(r.width, r.height) / 2 + 30,
      };
      return;
    }
    // 默认态
    this.setState('default');
    this.magnet = null;
  }

  _onOut() {
    // mouseout 在元素间移动时频繁触发，重置由 mouseover 重新设定
  }

  _onDown() {
    if (this.lastState === 'clickable' || this.lastState === 'default') {
      this.setState('dragging');
    }
  }

  _onUp(e) {
    // 抬起后根据下方元素恢复
    this._onOver(e);
  }

  _onLeave() {
    this.el.classList.add('fl-cursor--hidden');
  }
  _onEnter() {
    this.el.classList.remove('fl-cursor--hidden');
  }

  /* 公开 API：外部可主动设置/恢复状态 */
  setState(state) {
    if (state === this.lastState) return;
    // 清除所有状态类
    STATES.forEach(s => this.el.classList.remove(`fl-cursor--${s}`));
    if (state !== 'default' && STATES.includes(state)) {
      this.el.classList.add(`fl-cursor--${state}`);
    }
    this.lastState = state;
  }

  /* 渲染循环：插值跟随，制造约 50ms 惯性拖尾 */
  _tick() {
    this.raf = requestAnimationFrame(this._tick);

    let targetX = this.tx;
    let targetY = this.ty;

    // 磁吸：光标在元素磁吸半径内时，向中心吸引 2-3px
    if (this.magnet) {
      const dx = this.magnet.cx - this.tx;
      const dy = this.magnet.cy - this.ty;
      const dist = Math.hypot(dx, dy);
      if (dist < this.magnet.radius && dist > 0.1) {
        // 吸引力随距离衰减，最大吸引 3px
        const pull = Math.min(3, (1 - dist / this.magnet.radius) * 3);
        targetX += (dx / dist) * pull;
        targetY += (dy / dist) * pull;
      }
    }

    // 1:1 实时跟随，无插值延迟
    this.x = targetX;
    this.y = targetY;

    this.el.style.transform = `translate(${this.x}px, ${this.y}px) translate(-50%, -50%)`;
  }

  /* 公共：临时禁用（如全屏视频等），传 false 恢复 */
  setEnabled(on) {
    if (!this.enabled) return;
    document.body.classList.toggle('fl-custom-cursor', on);
  }

  destroy() {
    if (this.raf) cancelAnimationFrame(this.raf);
    window.removeEventListener('mousemove', this._onMove);
    document.removeEventListener('mouseover', this._onOver);
    document.removeEventListener('mouseout', this._onOut);
    document.removeEventListener('mousedown', this._onDown);
    document.removeEventListener('mouseup', this._onUp);
    document.removeEventListener('mouseleave', this._onLeave);
    document.removeEventListener('mouseenter', this._onEnter);
    document.body.classList.remove('fl-custom-cursor');
  }
}

// 单例
let instance = null;
export function initCursor() {
  if (!instance) instance = new CursorController();
  return instance;
}
export function getCursor() { return instance; }
