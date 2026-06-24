/* ============================================================
   FlameLab · 页面/模块转场动画
   对照提示词 2.6 页面转场
   用户主动导航（点击导航项）时触发：中心扩散暗色圆形遮罩
   clip-path: circle() 从 0% 到 150%，约 600ms
   滚动浏览不触发
   ============================================================ */

import { REDUCE_MOTION } from '@/js/config.js';

let mask = null;

function getMask() {
  if (mask) return mask;
  mask = document.getElementById('fl-transition-mask');
  if (!mask) {
    mask = document.createElement('div');
    mask.id = 'fl-transition-mask';
    mask.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mask);
  }
  return mask;
}

/**
 * 执行一次转场：从中心扩散遮罩覆盖，执行回调后收缩
 * @param {Function} mid 回调：在遮罩完全覆盖时执行（替换内容）
 * @returns {Promise<void>}
 */
export function transition(mid) {
  return new Promise((resolve) => {
    // 减少动画：直接执行回调
    if (REDUCE_MOTION) {
      mid?.();
      resolve();
      return;
    }

    const m = getMask();
    const expand = 600;
    const collapse = 500;

    // 阶段1：扩散覆盖
    m.style.transition = 'none';
    m.style.clipPath = 'circle(0% at 50% 50%)';
    m.style.opacity = '1';
    m.style.pointerEvents = 'auto';
    // 强制重排，使 transition 生效
    void m.offsetWidth;

    m.style.transition = `clip-path ${expand}ms var(--fl-ease-inout)`;
    m.style.clipPath = 'circle(150% at 50% 50%)';

    setTimeout(() => {
      // 阶段2：在覆盖态执行内容替换
      mid?.();

      // 阶段3：收缩消失
      m.style.transition = `clip-path ${collapse}ms var(--fl-ease-inout)`;
      m.style.clipPath = 'circle(0% at 50% 50%)';

      setTimeout(() => {
        m.style.pointerEvents = 'none';
        m.style.opacity = '0';
        resolve();
      }, collapse);
    }, expand);
  });
}

/**
 * 仅扩散（不收缩），用于全屏沉浸场景进入（如毕业时刻）
 */
export function expandMask(fromX = window.innerWidth/2, fromY = window.innerHeight/2, duration = 600) {
  return new Promise((resolve) => {
    const m = getMask();
    m.style.transition = 'none';
    m.style.clipPath = `circle(0% at ${fromX}px ${fromY}px)`;
    m.style.opacity = '1';
    m.style.pointerEvents = 'auto';
    void m.offsetWidth;
    m.style.transition = `clip-path ${duration}ms var(--fl-ease-inout)`;
    m.style.clipPath = `circle(150% at ${fromX}px ${fromY}px)`;
    setTimeout(resolve, duration);
  });
}

/**
 * 收缩消失，配合 expandMask 使用
 */
export function collapseMask(duration = 500) {
  return new Promise((resolve) => {
    const m = getMask();
    m.style.transition = `clip-path ${duration}ms var(--fl-ease-inout)`;
    m.style.clipPath = 'circle(0% at 50% 50%)';
    setTimeout(() => {
      m.style.pointerEvents = 'none';
      m.style.opacity = '0';
      resolve();
    }, duration);
  });
}
