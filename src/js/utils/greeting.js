/* ============================================================
   FlameLab · 时间问候 + 回访识别
   对照提示词 4.0.2 主导航与问候 / 彩蛋⑤"又见面了"
   - 根据当前时间生成问候语
   - 识别回访：非首次访问则带"上次学到 XX"提示
   - 24h 内再次访问触发更亲切的"又见面了"问候（彩蛋⑤）
   ============================================================ */

import { MetaStore, ProgressStore } from '@/js/utils/storage.js';
import { bus } from '@/js/config.js';

/* 基础时间问候（首次访问） */
function timeGreetingText() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12)  return '早上好，今天想探索什么？';
  if (h >= 12 && h < 18) return '下午好，准备好做实验了吗？';
  return '晚上好，夜猫子科学家。';
}

/**
 * 生成本次访问的问候信息
 * @returns {Promise<{
 *   type: 'first'|'return'|'warm-return',
 *   text: string,
 *   isWarmReturn: boolean
 * }>}
 */
export async function buildGreeting() {
  const isFirst = await MetaStore.isFirstVisit();

  // 首次访问：基础时间问候
  if (isFirst) {
    return {
      type: 'first',
      text: timeGreetingText(),
      isWarmReturn: false,
    };
  }

  // 回访：判断是否在 24h 内
  const visitInfo = await MetaStore.getVisitInfo();
  const progress = await ProgressStore.get();
  const lastKnowledgeName = progress.lastKnowledgeName || '燃烧的奥秘';
  const prev = visitInfo.prevVisit || visitInfo.lastVisit;
  const within24h = prev && (Date.now() - prev < 24 * 60 * 60 * 1000);

  if (within24h) {
    // 彩蛋⑤：温暖回访
    return {
      type: 'warm-return',
      text: `又见面了！「${lastKnowledgeName}」还记得吗？`,
      isWarmReturn: true,
    };
  }

  // 普通回访
  return {
    type: 'return',
    text: `又回来了！上次你学到了「${lastKnowledgeName}」，要继续吗？`,
    isWarmReturn: false,
  };
}

/**
 * 在伊林气泡中显示问候语，3 秒后自动收起
 * @param {string} text 问候文本
 * @param {Function} onShow 可选，气泡显示时回调
 */
export async function showGreetingBubble(text, onShow) {
  // 伊林气泡由 mascot-view 提供；通过事件总线请求显示
  bus.emit('mascot:hint', { text, duration: 3000 });
  onShow?.();
}

/* 随机推荐问题（输入框上方提示） */
const RECOMMENDED_PROMPTS = [
  '木柴燃烧后物质去哪了？',
  '为什么有些火烧得蓝，有些烧得黄？',
  '二氧化碳为什么能灭火？',
  '燃烧需要哪三个条件？',
  '蜡烛燃烧是物理变化还是化学变化？',
];

export function randomPrompt() {
  return RECOMMENDED_PROMPTS[Math.floor(Math.random() * RECOMMENDED_PROMPTS.length)];
}
