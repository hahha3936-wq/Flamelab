/* ============================================================
   FlameLab · 化学公式渲染工具（KaTeX + mhchem 扩展）
   对照提示词 三·化学公式渲染 / 4.1 化学方程式卡片
   使用 \ce{} 自然语法书写化学方程式，自动处理下标/箭头/状态标记
   支持：内联渲染、块级渲染、包裹展品说明牌卡片
   ============================================================ */

import katex from 'katex';
import 'katex/dist/contrib/mhchem.mjs';
import 'katex/dist/katex.min.css';

let throwOnError = false;

/**
 * 将 mhchem 化学式字符串渲染为 HTML
 * @param {string} chem 如 "C + O_2 -> CO_2" 或 "Ca(OH)_2 + CO_2 -> CaCO_3 v + H_2O"
 * @param {object} opts { displayMode: false }
 * @returns {string} HTML 字符串
 */
export function renderChem(chem, opts = {}) {
  if (!chem) return '';
  // 统一用 \ce{} 包裹，mhchem 自动识别箭头/下标
  const tex = `\\ce{${chem}}`;
  try {
    return katex.renderToString(tex, {
      displayMode: !!opts.displayMode,
      throwOnError,
      output: 'html',
    });
  } catch (e) {
    console.warn('[formula] render failed:', chem, e);
    return `<span class="fl-formula-error">${escapeHtml(chem)}</span>`;
  }
}

/**
 * 渲染普通 LaTeX（非化学式，如分数、数学符号）
 */
export function renderTex(tex, opts = {}) {
  if (!tex) return '';
  try {
    return katex.renderToString(tex, {
      displayMode: !!opts.displayMode,
      throwOnError,
      output: 'html',
    });
  } catch (e) {
    return `<span>${escapeHtml(tex)}</span>`;
  }
}

/**
 * 渲染并包裹成"展品说明牌"卡片样式
 * 用于对话气泡、实验谢幕、方程式栏
 */
export function renderChemCard(chem, opts = {}) {
  return `<span class="fl-formula-card">${renderChem(chem, opts)}</span>`;
}

/**
 * 直接渲染到指定 DOM 元素
 * @param {HTMLElement} el
 * @param {string} chem
 * @param {object} opts
 */
export function renderChemInto(el, chem, opts = {}) {
  if (!el) return;
  el.innerHTML = renderChem(chem, opts);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

/* ---------- 化学式预处理工具 ----------
   atoms.json 中的 formula 字段使用 "CO_2" 写法（提示词原文），
   mhchem 也能识别，但为统一我们提供转换：
*/
export function normalizeFormula(s) {
  if (!s) return '';
  // mhchem 原生支持 CO_2 -> CO₂，无需额外处理
  return s;
}
