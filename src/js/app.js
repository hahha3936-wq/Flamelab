/* ============================================================
   FlameLab · 应用入口
   对照提示词 三·技术栈 / 全局初始化顺序
   1. CSS 导入
   2. 标记访问（首次/回访）
   3. 背景粒子场（Three.js，尽早启动渲染）
   4. 自定义光标
   5. 滚动观察器、路由
   6. 伊林（形象+控制器+空闲）、音频、个人中心
   7. 问候语
   ============================================================ */

// ---------- CSS（顺序：变量 → 重置 → 字体 → 组件 → 动画 → 光标 → 布局 → 各模块）----------
import '@/css/variables.css';
import '@/css/reset.css';
import '@/css/typography.css';
import '@/css/components.css';
import '@/css/animations.css';
import '@/css/cursor.css';
import '@/css/modules/layout.css';
import '@/css/modules/hero.css';
import '@/css/modules/corridors.css';
import '@/css/modules/chat.css';
import '@/css/modules/molecule.css';
import '@/css/modules/experiment.css';
import '@/css/modules/quiz.css';
import '@/css/modules/quiz-explain.css';
import '@/css/modules/graduation.css';
import '@/css/modules/profile.css';
import '@/css/modules/video-showcase.css';

import { bus, EVT } from '@/js/config.js';
import { MetaStore, ProgressStore } from '@/js/utils/storage.js';
import { initBackgroundField, pauseBackgroundField, resumeBackgroundField } from '@/js/modules/background-field.js';
import { initCursor } from '@/js/cursor.js';
import { initScrollObserver } from '@/js/utils/scroll-observer.js';
import { initRouter, getCurrentPath } from '@/js/router.js';
import { startHeroIntro } from '@/js/modules/hero-scene.js';
import { initMascotGlobal } from '@/js/mascot/mascot-view.js';
import { initMascotController } from '@/js/mascot/mascot-controller.js';
import { initMascotIdle } from '@/js/mascot/mascot-idle.js';
import { initAudioManager } from '@/js/audio-manager.js';
import { initProgressPanel } from '@/js/modules/progress.js';
import { buildGreeting, showGreetingBubble } from '@/js/utils/greeting.js';
import { setModuleAmbience } from '@/js/ambient-sound.js';
import { initEasterEggs } from '@/js/easter-eggs/eggs.js';

async function main() {
  // 1. 标记本次访问（首次/回访判断）
  const visitInfo = await MetaStore.markVisited();

  // 2. 全局背景粒子场（尽早启动，但首屏开场期间暂停以省 GPU）
  initBackgroundField();
  const isFirstVisit = visitInfo.firstVisit === visitInfo.lastVisit;
  if (isFirstVisit) pauseBackgroundField();

  // 3. 自定义光标
  initCursor();

  // 4. 滚动观察器（进场动画）
  const so = initScrollObserver();

  // 5. 路由（挂载首页）
  initRouter();

  // 6. 伊林
  initMascotGlobal();
  initMascotController();
  initMascotIdle();

  // 7. 音频管理 + 个人中心
  initAudioManager();
  initProgressPanel();

  // 8. 彩蛋系统
  initEasterEggs();

  // 8. 首屏火焰开场（首次访问播放，回访跳过）
  await startHeroIntro(() => {
    // 开场结束后：恢复背景粒子场
    resumeBackgroundField();
  });

  // 9. 路由变化 → 调整环境音 + 重新观察进场元素
  bus.on(EVT.ROUTE_CHANGE, ({ id }) => {
    setModuleAmbience(id);
    setTimeout(() => so.refresh?.(), 100);
  });

  // 10. 问候语（伊林就绪后）
  setTimeout(async () => {
    try {
      const g = await buildGreeting();
      await showGreetingBubble(g.text);
      const progress = await ProgressStore.get();
      if (!progress.lastKnowledgeName) {
        await ProgressStore.patch({ lastKnowledgeName: '燃烧的奥秘' });
      }
    } catch (e) {
      console.warn('[app] greeting failed', e);
    }
  }, 1500);

  // 调试入口
  if (import.meta.env.DEV) {
    window.__flameLab = { bus, EVT, getCurrentPath };
    console.log('%c火焰实验室 FlameLab %c已启动 🔥',
      'color:#f0c27f;font-size:16px;font-weight:bold;',
      'color:#8a8690;');
  }
}

main().catch(e => console.error('[app] init failed', e));
