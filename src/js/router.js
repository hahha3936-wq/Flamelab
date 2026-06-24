/* ============================================================
   FlameLab · SPA 路由
   对照提示词 三·技术栈 / 2.6 页面转场
   hash 路由 + 懒加载模块 + 导航主动跳转时触发转场
   每个模块导出 { mount(container, params), unmount() }
   ============================================================ */

import { ROUTES, bus, EVT, REDUCE_MOTION } from '@/js/config.js';
import { transition } from '@/js/effects/transitions.js';
import { observeIn, triggerEnter } from '@/js/utils/scroll-observer.js';

const app = () => document.getElementById('fl-app');

let currentModule = null;   // { unmount }
let currentPath = null;
let navigating = false;

/* 解析当前 hash 为路径 */
function parseHash() {
  let h = location.hash.replace(/^#/, '');
  if (!h || h === '') h = '/';
  // 仅取首段
  return h.split('?')[0];
}

/* 模块未实现时的占位渲染（第1块阶段，多数模块尚未实现） */
function renderPlaceholder(route) {
  const titles = {
    chat: '对话伊林',
    molecule: '分子之舞',
    experiment: '动手实验',
    quiz: '知识挑战',
    video: '视频课堂',
  };
  const icons = { chat: '✦', molecule: '◇', experiment: '⚗', quiz: '★', video: '▶' };
  const hints = {
    chat: '与伊林小导师对话，提问关于燃烧与化学变化的任何问题。',
    molecule: '在3D空间中观察原子如何跳舞、化学键如何断裂与形成。',
    experiment: '亲手操作虚拟实验台，验证二氧化碳的性质。',
    quiz: '通过自适应闯关，检验你在这场旅程中的收获。',
    video: '观看火焰实验室化学科普动画，用视觉化的方式理解化学反应。',
  };
  const t = titles[route.id] || route.title;
  return `
    <section class="fl-module fl-placeholder">
      <div class="fl-placeholder__icon fl-enter">${icons[route.id] || '✦'}</div>
      <h1 class="fl-h-module fl-enter fl-enter--delay-1">${t}</h1>
      <p class="fl-placeholder__hint fl-text-body fl-enter fl-enter--delay-2">${hints[route.id] || '即将开放，敬请期待。'}</p>
      <p class="fl-text-aux fl-enter fl-enter--delay-3">此展厅正在筹备中 · FlameLab</p>
    </section>
  `;
}

/* 首页（走廊式总览，第1块提供一个有质感的引导页） */
async function mountHome(container) {
  container.innerHTML = `
    <section class="fl-module">
      <div class="fl-container" style="text-align:center; padding-top: 12vh;">
        <p class="fl-text-decor fl-enter">Welcome to FlameLab</p>
        <h1 class="fl-h-hero fl-enter fl-enter--delay-1" style="margin-top: 16px;">
          看不见的化学反应<span style="color: var(--fl-amber-bright);">，</span>用技术让它被看见
        </h1>
        <p class="fl-text-body fl-mute-text fl-enter fl-enter--delay-2" style="max-width: 640px; margin: 32px auto 0;">
          一座数字化学博物馆。四个展厅，一段从好奇到验证的旅程——
          问问题、看分子跳舞、亲手做实验、闯关挑战，最后收获属于你的探索者徽章。
        </p>
        <div class="fl-enter fl-enter--delay-3" style="margin-top: 48px; display:flex; gap:16px; justify-content:center; flex-wrap:wrap;">
          <a class="fl-btn fl-btn--primary fl-btn--lg" href="#/chat">开始探索</a>
          <a class="fl-btn fl-btn--ghost fl-btn--lg" href="#/molecule">直奔分子之舞</a>
        </div>
      </div>

      <div class="fl-container" style="margin-top: 10vh;">
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px;">
          ${[
            { href:'#/chat', icon:'✦', title:'对话伊林', desc:'问任何关于燃烧的问题' },
            { href:'#/molecule', icon:'◇', title:'分子之舞', desc:'3D空间里的原子之舞' },
            { href:'#/experiment', icon:'⚗', title:'动手实验', desc:'验证二氧化碳的性质' },
            { href:'#/quiz', icon:'★', title:'知识挑战', desc:'自适应闯关测评' },
            { href:'#/video', icon:'▶', title:'视频课堂', desc:'化学科普动画' },
          ].map((c, i) => `
            <a class="fl-card is-hoverable fl-enter fl-enter--delay-${i+1}" href="${c.href}" style="text-decoration:none;">
              <div class="fl-text-decor" style="font-size:28px;">${c.icon}</div>
              <h3 class="fl-h-card" style="margin-top:12px;">${c.title}</h3>
              <p class="fl-text-aux" style="margin-top:8px;">${c.desc}</p>
            </a>
          `).join('')}
        </div>
      </div>
    </section>
  `;
  observeIn(container);
  return { unmount() {} };
}

/* 路由模块挂载 */
async function mountRoute(path, { withTransition = false } = {}) {
  if (navigating) return;
  navigating = true;

  const route = ROUTES[path];
  if (!route) {
    // 未知路由回首页
    navigating = false;
    location.hash = '#/';
    return;
  }

  const doMount = async () => {
    // 卸载旧模块
    if (currentModule?.unmount) {
      try { await currentModule.unmount(); } catch (e) { console.warn('[router] unmount', e); }
    }
    currentModule = null;
    const c = app();
    c.innerHTML = '';

    try {
      // 首页特殊处理
      if (path === '/') {
        currentModule = await mountHome(c);
      } else {
        // 尝试加载模块；若模块未实现，回退占位
        try {
          const mod = await route.loader();
          if (mod && typeof mod.mount === 'function') {
            currentModule = await mod.mount(c);
            observeIn(c);
          } else {
            throw new Error('module not ready');
          }
        } catch {
          c.innerHTML = renderPlaceholder(route);
          observeIn(c);
          currentModule = { unmount() {} };
        }
      }
    } catch (e) {
      console.error('[router] mount error', e);
    }

    // 更新导航高亮
    updateNavActive(path);
    document.title = `${route.title} · 火焰实验室`;
    currentPath = path;
    bus.emit(EVT.ROUTE_CHANGE, { path, id: route.id });
    navigating = false;
  };

  if (withTransition && !REDUCE_MOTION) {
    await transition(doMount);
  } else {
    await doMount();
    // 滚动到顶
    window.scrollTo({ top: 0, behavior: REDUCE_MOTION ? 'auto' : 'smooth' });
  }
}

/* 导航高亮 */
function updateNavActive(path) {
  document.querySelectorAll('.fl-nav__links a').forEach(a => {
    const route = a.getAttribute('data-route');
    const targetPath = route ? `/${route}` : '/';
    a.classList.toggle('is-active', targetPath === path);
  });
}

/* 拦截导航链接点击，触发转场后再跳转 */
function bindNavLinks() {
  document.querySelectorAll('.fl-nav__links a').forEach(a => {
    a.addEventListener('click', (e) => {
      const href = a.getAttribute('href') || '';
      const target = href.replace(/^#/, '') || '/';
      if (target === currentPath) { e.preventDefault(); return; }
      e.preventDefault();
      location.hash = '#' + target;
    });
  });
}

/* 导航栏滚动隐藏 */
function bindNavScroll() {
  const nav = document.getElementById('fl-nav');
  if (!nav) return;
  let lastY = window.scrollY;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (y > lastY && y > 80) {
        nav.classList.add('is-hidden');
      } else {
        nav.classList.remove('is-hidden');
      }
      lastY = y;
      ticking = false;
    });
  }, { passive: true });
}

export function initRouter() {
  bindNavLinks();
  bindNavScroll();

  // hash 变化 → 路由
  window.addEventListener('hashchange', () => {
    const path = parseHash();
    // 是否由导航链接触发（带转场）：检测是否用户主动点击
    // 简化：所有 hashchange 都带轻转场（首次进入首页除外）
    const isFirstLoad = currentPath === null;
    mountRoute(path, { withTransition: !isFirstLoad });
  });

  // 初始加载
  const path = parseHash();
  mountRoute(path, { withTransition: false });
}

/** 程序化跳转 */
export function navigate(path, { transition: withTransition = true } = {}) {
  location.hash = '#' + path;
}

export function getCurrentPath() { return currentPath; }
