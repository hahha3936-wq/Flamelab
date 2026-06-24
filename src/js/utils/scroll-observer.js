/* ============================================================
   FlameLab · 滚动/进场观察器
   对照提示词 2.5 / 2.6 进场动画统一语言
   进入视口时为 .fl-enter 添加 .is-visible，触发
   blur(8px)→0 + translateY(20px)→0 + opacity 0→1
   支持一次性触发与 stagger
   ============================================================ */

import { REDUCE_MOTION } from '@/js/config.js';

let io = null;

/**
 * 初始化全局 IntersectionObserver，观察所有 .fl-enter 元素
 * 进入视口 15% 即触发；一次性（触发后停止观察）
 */
export function initScrollObserver() {
  if (REDUCE_MOTION) {
    // 减少动画：直接全部可见
    document.querySelectorAll('.fl-enter').forEach(el => el.classList.add('is-visible'));
    return { refresh: () => {} };
  }

  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.fl-enter').forEach(el => el.classList.add('is-visible'));
    return { refresh: () => {} };
  }

  io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.15,
    rootMargin: '0px 0px -8% 0px',
  });

  observeAll();

  return { refresh: observeAll };
}

function observeAll() {
  if (!io) return;
  document.querySelectorAll('.fl-enter:not(.is-visible)').forEach(el => io.observe(el));
}

/** 对动态插入的容器内的 .fl-enter 元素重新挂载观察 */
export function observeIn(container) {
  if (!io || !container) {
    // 无 observer（reduce motion）时直接可见
    container?.querySelectorAll('.fl-enter').forEach(el => el.classList.add('is-visible'));
    return;
  }
  container.querySelectorAll('.fl-enter:not(.is-visible)').forEach(el => io.observe(el));
}

/** 立即触发某元素进场（用于转场后已进入视口的元素） */
export function triggerEnter(el) {
  if (!el) return;
  el.classList.add('is-visible');
}
