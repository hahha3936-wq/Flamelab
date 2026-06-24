/* ============================================================
   FlameLab · 鼠标涟漪效果控制（背景粒子场交互）
   对照提示词 4.0.1 / 4.7 彩蛋④粒子秘密
   背景粒子场的鼠标推开效果实际在 background-field.js 的着色器中实现，
   本模块仅作为对外开关封装，供彩蛋系统在粒子聚拢期间临时禁用。
   ============================================================ */

import { setRippleEnabled as _setRipple } from '@/js/modules/background-field.js';

let enabled = true;

/** 启用/禁用鼠标涟漪（彩蛋④粒子聚拢时禁用，散开恢复后启用） */
export function setEnabled(on) {
  enabled = on;
  _setRipple(on);
}

export function isEnabled() {
  return enabled;
}
