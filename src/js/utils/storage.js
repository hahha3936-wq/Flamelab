/* ============================================================
   FlameLab · 本地存储封装（localForage / IndexedDB）
   对照提示词 三·数据存储
   统一管理：进度 / 对话 / 测评 / 错题本 / 词云 / 截图 / 彩蛋 / 徽章 / 偏好
   每个数据域独立 store 实例，避免 key 冲突
   ============================================================ */

import localforage from 'localforage';

// 配置统一驱动顺序：优先 IndexedDB，回退 localStorage
localforage.config({
  name: 'FlameLab',
  storeName: 'flamelab_core',
  description: '火焰实验室本地数据',
});

/* 各数据域独立 store */
const stores = {
  progress: localforage.createInstance({ name: 'FlameLab', storeName: 'progress' }),
  chat:     localforage.createInstance({ name: 'FlameLab', storeName: 'chat' }),
  quiz:     localforage.createInstance({ name: 'FlameLab', storeName: 'quiz' }),
  wrong:    localforage.createInstance({ name: 'FlameLab', storeName: 'wrong_book' }),
  wordcloud:localforage.createInstance({ name: 'FlameLab', storeName: 'wordcloud' }),
  album:    localforage.createInstance({ name: 'FlameLab', storeName: 'album' }),
  eggs:     localforage.createInstance({ name: 'FlameLab', storeName: 'easter_eggs' }),
  prefs:    localforage.createInstance({ name: 'FlameLab', storeName: 'prefs' }),
  meta:     localforage.createInstance({ name: 'FlameLab', storeName: 'meta' }),
};

/* ---------- 通用异步读写 ---------- */
async function get(store, key, fallback = null) {
  try {
    const v = await store.getItem(key);
    return v === null ? fallback : v;
  } catch (e) {
    console.warn('[storage:get]', key, e);
    return fallback;
  }
}
async function set(store, key, value) {
  try {
    await store.setItem(key, value);
    return value;
  } catch (e) {
    console.warn('[storage:set]', key, e);
    return null;
  }
}
async function remove(store, key) {
  try { await store.removeItem(key); } catch (e) { console.warn('[storage:remove]', key, e); }
}
async function keys(store) {
  try { return await store.keys(); } catch { return []; }
}
async function clear(store) {
  try { await store.clear(); } catch (e) { console.warn('[storage:clear]', e); }
}

/* ============================================================
   进度域 progress
   结构: {
     lastVisit, lastKnowledgeId, lastKnowledgeName,
     chatQuestionsAsked, moleculesWatched, experimentsDone,
     quizPassed: { primary, junior, advanced },
     graduationDone, achievements: { ... }
   }
   ============================================================ */
const PROGRESS_KEY = 'progress';
const DEFAULT_PROGRESS = {
  lastVisit: null,
  lastKnowledgeId: null,
  lastKnowledgeName: null,
  chatQuestionsAsked: 0,
  moleculesWatched: 0,
  experimentsDone: 0,
  quizPassed: { primary: false, junior: false, advanced: false },
  quizBestScore: { primary: 0, junior: 0, advanced: 0 },
  graduationDone: false,
  achievements: {
    curious: false,      // 好奇提问者
    observer: false,     // 分子观察者
    experimenter: false, // 实验能手
    challenger: false,   // 知识挑战者
    graduate: false,     // 毕业生
  },
};

export const ProgressStore = {
  async get() { return get(stores.progress, PROGRESS_KEY, { ...DEFAULT_PROGRESS }); },
  async set(p) { return set(stores.progress, PROGRESS_KEY, p); },
  async patch(partial) {
    const cur = await this.get();
    const next = { ...cur, ...partial,
      quizPassed: { ...cur.quizPassed, ...(partial.quizPassed||{}) },
      quizBestScore: { ...cur.quizBestScore, ...(partial.quizBestScore||{}) },
      achievements: { ...cur.achievements, ...(partial.achievements||{}) },
    };
    return this.set(next);
  },
  async reset() { return this.set({ ...DEFAULT_PROGRESS }); },
};

/* ============================================================
   元信息域 meta（访问时间、彩蛋触发等轻量记录）
   ============================================================ */
export const MetaStore = {
  async get(key, fallback = null) { return get(stores.meta, key, fallback); },
  async set(key, value) { return set(stores.meta, key, value); },
  // 首次访问判断
  async isFirstVisit() { return (await get(stores.meta, 'firstVisit', null)) === null; },
  async markVisited() {
    const now = Date.now();
    const last = await get(stores.meta, 'lastVisit', null);
    await set(stores.meta, 'firstVisit', await get(stores.meta, 'firstVisit', now));
    await set(stores.meta, 'lastVisit', now);
    await set(stores.meta, 'prevVisit', last);
    return { firstVisit: await get(stores.meta, 'firstVisit', now), lastVisit: now, prevVisit: last };
  },
  async getVisitInfo() {
    return {
      firstVisit: await get(stores.meta, 'firstVisit', null),
      lastVisit: await get(stores.meta, 'lastVisit', null),
      prevVisit: await get(stores.meta, 'prevVisit', null),
    };
  },
};

/* ============================================================
   对话域 chat
   ============================================================ */
export const ChatStore = {
  async getAll() {
    const ks = await keys(stores.chat);
    const arr = await Promise.all(ks.map(k => get(stores.chat, k)));
    return arr.filter(Boolean).sort((a,b) => (a.ts||0) - (b.ts||0));
  },
  async add(msg) {
    const id = msg.id || `m_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    const record = { id, ts: Date.now(), ...msg };
    await set(stores.chat, id, record);
    return record;
  },
  async clearAll() { return clear(stores.chat); },
};

/* ============================================================
   测评 / 错题本 / 词云 / 截图 / 彩蛋 / 偏好
   ============================================================ */
export const QuizStore = {
  async get(key) { return get(stores.quiz, key, null); },
  async set(key, value) { return set(stores.quiz, key, value); },
};

export const WrongBookStore = {
  async getAll() {
    const ks = await keys(stores.wrong);
    const arr = await Promise.all(ks.map(k => get(stores.wrong, k)));
    return arr.filter(Boolean).sort((a,b) => (b.ts||0) - (a.ts||0));
  },
  async add(item) {
    const id = item.id || `w_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
    await set(stores.wrong, id, { id, ts: Date.now(), ...item });
  },
  async remove(id) { return remove(stores.wrong, id); },
  async clear() { return clear(stores.wrong); },
};

export const WordCloudStore = {
  async getAll() {
    const ks = await keys(stores.wordcloud);
    const arr = await Promise.all(ks.map(k => get(stores.wordcloud, k)));
    return arr.filter(Boolean).sort((a,b) => (b.ts||0) - (a.ts||0));
  },
  async add(dataUrl, words) {
    const id = `wc_${Date.now()}`;
    await set(stores.wordcloud, id, { id, ts: Date.now(), dataUrl, words });
    return id;
  },
};

export const AlbumStore = {
  async getAll() {
    const ks = await keys(stores.album);
    const arr = await Promise.all(ks.map(k => get(stores.album, k)));
    return arr.filter(Boolean).sort((a,b) => (b.ts||0) - (a.ts||0));
  },
  async add(dataUrl, label) {
    const id = `shot_${Date.now()}`;
    await set(stores.album, id, { id, ts: Date.now(), dataUrl, label });
    return id;
  },
};

export const EggStore = {
  async isTriggered(id) { return get(stores.eggs, id, false); },
  async markTriggered(id, onceEver = false) {
    // onceEver: 永久记录；否则仅本次会话记录到内存（彩蛋④可重复）
    if (onceEver) await set(stores.eggs, id, Date.now());
  },
  async getSessionFlag(id) { return get(stores.eggs, `session_${id}`, false); },
  async setSessionFlag(id) { return set(stores.eggs, `session_${id}`, true); },
};

export const PrefStore = {
  async getAll() {
    return get(stores.prefs, 'prefs', {
      soundEnabled: false,       // 默认静音（尊重首次体验）
      ambientEnabled: true,
      sfxEnabled: true,
      volume: 0.6,
    });
  },
  async set(prefs) { return set(stores.prefs, 'prefs', prefs); },
  async patch(partial) {
    const cur = await this.getAll();
    const next = { ...cur, ...partial };
    await this.set(next);
    return next;
  },
};

/* 调试入口 */
export function _debugStores() { return stores; }
