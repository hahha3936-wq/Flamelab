/* ============================================================
   FlameLab · 展厅过渡走廊
   对照提示词 4.0.3 展厅过渡走廊
   模块之间 50vh 全幅场景，两侧粒子光带缓慢流动，
   中央浮现预告下一展厅主题的文字（衬线体、琥珀金、居中）
   文字滚入视口时从模糊到清晰，停留1-2秒后随滚动淡出
   作用：调节叙事节奏，暗示下一段旅程方向
   ============================================================ */

/* 各展厅入口前的预告文字 */
export const CORRIDOR_TEXTS = {
  chat:       '每个伟大的发现，都始于一个好奇的问题。',
  molecule:   '准备好了吗？让我们亲眼看看，原子是如何跳舞的。',
  experiment: '理论之后，是动手的时刻。',
  quiz:       '最后，验证你在这场旅程中收获的一切。',
};

/**
 * 生成一段走廊 DOM
 * @param {string} key CORRIDOR_TEXTS 的 key
 * @returns {HTMLElement}
 */
export function createCorridor(key) {
  const text = CORRIDOR_TEXTS[key] || '继续探索。';
  const el = document.createElement('section');
  el.className = 'fl-corridor fl-enter';
  el.setAttribute('aria-label', '展厅过渡');
  el.innerHTML = `
    <div class="fl-corridor__lights" aria-hidden="true">
      <div class="fl-corridor__light fl-corridor__light--left"></div>
      <div class="fl-corridor__light fl-corridor__light--right"></div>
    </div>
    <p class="fl-corridor__text">${text}</p>
  `;
  return el;
}

/**
 * 在两个模块内容之间插入走廊
 * @param {HTMLElement} container 容器
 * @param {...string} keys 顺序的走廊 key
 */
export function appendCorridors(container, ...keys) {
  keys.forEach(key => {
    container.appendChild(createCorridor(key));
  });
}
