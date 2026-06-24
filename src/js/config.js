/* ============================================================
   FlameLab · 全局配置
   API Key / 模型参数 / 性能检测 / 路由表 / 全局事件总线
   对照提示词 三·技术栈 / 六·性能与兼容性
   ============================================================ */

/* ---------- 环境变量（Vite 注入） ---------- */
export const ENV = {
  deepseekApiKey: import.meta.env.VITE_DEEPSEEK_API_KEY || '',
  deepseekModel:  import.meta.env.VITE_DEEPSEEK_MODEL || 'deepseek-chat',
  deepseekEndpoint: 'https://api.deepseek.com/chat/completions',
  isDev: import.meta.env.DEV,
  isProd: import.meta.env.PROD,
};

/* ---------- 性能检测（决定降级策略） ---------- */
function detectPerformance() {
  const cores = navigator.hardwareConcurrency || 4;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  // WebGL 能力检测
  let webgl2 = false;
  try {
    const c = document.createElement('canvas');
    webgl2 = !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch { webgl2 = false; }

  const lowPerf = cores < 4 || isMobile;

  return {
    cores,
    isMobile,
    webgl2,
    lowPerf,
    // 低性能设备降级参数
    particleCount: lowPerf ? 100 : 420,
    enableBloom: !lowPerf,
    enableBlur: !lowPerf,
    enableAmbient: !lowPerf,
    pixelRatioCap: lowPerf ? 1.5 : 2,
    maxFps: lowPerf ? 30 : 60,
  };
}

export const PERF = detectPerformance();

/* ---------- 减少动画偏好 ---------- */
export const REDUCE_MOTION =
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 自定义光标可用性（仅 hover+fine 指针） ---------- */
export const CURSOR_ENABLED =
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ---------- 路由表 ----------
   四大展厅 + 首页 + 个人中心（抽屉，非路由）
   key = hash 片段，component = 懒加载的模块
*/
export const ROUTES = {
  '/':           { id: 'home',       title: '火焰实验室',        loader: () => import('@/js/modules/home.js') },
  '/chat':       { id: 'chat',       title: '对话伊林 · AI小导师', loader: () => import('@/js/modules/ai-chat.js') },
  '/molecule':   { id: 'molecule',   title: '分子之舞 · 3D模拟',   loader: () => import('@/js/modules/molecule-3d.js') },
  '/experiment': { id: 'experiment', title: '动手实验 · 虚拟实验台', loader: () => import('@/js/modules/experiment.js') },
  '/quiz':       { id: 'quiz',       title: '知识挑战 · 自适应测评', loader: () => import('@/js/modules/quiz.js') },
  '/video':      { id: 'video',      title: '视频课堂 · 化学动画', loader: () => import('@/js/modules/video-showcase.js') },
};

/* ---------- 伊林情绪状态枚举 ---------- */
export const MASCOT_STATES = [
  'idle',        // 默认/待机
  'thinking',    // 思考中
  'happy',       // 开心/赞赏
  'encourage',   // 鼓励
  'surprised',   // 惊讶
  'sleepy',      // 困倦
  'knock',       // 敲窗
  'reading',     // 假装看书
  'graduation',  // 毕业感动
];

/* ---------- 全局事件总线（轻量发布订阅） ---------- */
class EventBus {
  constructor() { this._map = new Map(); }
  on(evt, fn) {
    if (!this._map.has(evt)) this._map.set(evt, new Set());
    this._map.get(evt).add(fn);
    return () => this.off(evt, fn);
  }
  off(evt, fn) { this._map.get(evt)?.delete(fn); }
  emit(evt, payload) {
    this._map.get(evt)?.forEach(fn => {
      try { fn(payload); } catch (e) { console.warn('[EventBus]', evt, e); }
    });
  }
}
export const bus = new EventBus();

/* ---------- 全局事件名常量 ---------- */
export const EVT = {
  // 伊林情绪
  MASCOT_STATE: 'mascot:state',
  // 对话
  CHAT_SEND: 'chat:send',
  CHAT_RECEIVE: 'chat:receive',
  CHAT_CORRECT: 'chat:correct',
  // 测评
  QUIZ_CORRECT: 'quiz:correct',
  QUIZ_WRONG: 'quiz:wrong',
  QUIZ_PASS: 'quiz:pass',
  // 路由
  ROUTE_CHANGE: 'route:change',
  // 空闲
  IDLE_90S: 'idle:90s',
  IDLE_3MIN: 'idle:3min',
  IDLE_5MIN: 'idle:5min',
  // 声音
  SOUND_TOGGLE: 'sound:toggle',
  SOUND_READY: 'sound:ready',
  // 彩蛋
  EGG_TRIGGER: 'egg:trigger',
  // 进度
  PROGRESS_UPDATE: 'progress:update',
  GRADUATION: 'graduation:trigger',
};
