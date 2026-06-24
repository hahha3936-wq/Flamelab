/* ============================================================
   FlameLab · 虚拟实验交互（第三展厅）
   对照提示词 4.3 第三展厅：虚拟实验交互
   2D SVG + CSS动画 + GSAP，线条画风格器材
   实验一：CO₂使澄清石灰水变浑浊
   实验二：CO₂熄灭蜡烛
   含"化学烟花"谢幕仪式 + 观察记录笔记本
   ============================================================ */

import gsap from 'gsap';
import { renderChem } from '@/js/utils/formula.js';
import { bus, EVT } from '@/js/config.js';
import { playSfx } from '@/js/audio-manager.js';
import { ProgressStore } from '@/js/utils/storage.js';
import { setState as setMascotState } from '@/js/mascot/mascot-controller.js';

let currentExp = 'exp1';
let isRunning = false;
let rootEl = null;

/* ---------- UI 构建 ---------- */
function buildUI(root) {
  root.innerHTML = `
    <section class="fl-experiment fl-enter">
      <div class="fl-experiment__header">
        <h1 class="fl-experiment__title fl-h-module">动手实验</h1>
        <p class="fl-experiment__subtitle">走到操作台前，亲手做实验，验证二氧化碳的性质</p>
      </div>

      <div class="fl-experiment__tabs">
        <button class="fl-experiment__tab is-active" data-exp="exp1">实验一：CO₂使石灰水变浑浊</button>
        <button class="fl-experiment__tab" data-exp="exp2">实验二：CO₂熄灭蜡烛</button>
      </div>

      <div class="fl-experiment__stage" id="fl-exp-stage">
        <!-- SVG 装置由 JS 注入 -->
      </div>

      <div class="fl-experiment__controls" id="fl-exp-controls">
        <button class="fl-btn fl-btn--primary fl-btn--lg" id="fl-exp-action">点燃</button>
        <button class="fl-btn fl-btn--ghost" id="fl-exp-reset">重置</button>
        <button class="fl-btn fl-btn--ghost" id="fl-exp-notebook-btn">📝 观察记录</button>
      </div>
    </section>

    <!-- 观察记录笔记本 -->
    <div class="fl-experiment__notebook" id="fl-exp-notebook">
      <div class="fl-experiment__notebook-title">
        <span>观察记录</span>
        <button class="fl-icon-btn" id="fl-exp-notebook-close" aria-label="关闭">✕</button>
      </div>
      <div class="fl-experiment__notebook-paper">
        <textarea class="fl-experiment__notebook-textarea" id="fl-exp-note"
          placeholder="在这里记录你观察到的现象…&#10;例如：火焰是什么颜色？&#10;石灰水发生了什么变化？"></textarea>
      </div>
      <p class="fl-text-aux" style="margin-top:12px;text-align:center;">记录会自动保存</p>
    </div>
  `;
}

/* ---------- 实验一：CO₂使石灰水变浑浊 ---------- */
function renderExp1SVG() {
  const stage = document.getElementById('fl-exp-stage');
  stage.innerHTML = `
    <svg class="fl-experiment__svg" viewBox="0 0 800 450" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="fl-glass-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="rgba(255,255,255,0.15)"/>
          <stop offset="50%" stop-color="rgba(255,255,255,0.05)"/>
          <stop offset="100%" stop-color="rgba(255,255,255,0.15)"/>
        </linearGradient>
      </defs>

      <!-- 左：圆底烧瓶 -->
      <g id="fl-exp-flask" stroke="#8a8690" stroke-width="2" fill="none">
        <!-- 瓶颈 -->
        <line x1="180" y1="100" x2="180" y2="180"/>
        <line x1="220" y1="100" x2="220" y2="180"/>
        <!-- 瓶身（圆底） -->
        <path d="M 180 180 Q 140 200 140 260 Q 140 320 200 330 Q 260 320 260 260 Q 260 200 220 180"
              fill="url(#fl-glass-grad)"/>
        <!-- 木柴/碳粒简笔 -->
        <g id="fl-exp-wood" stroke="#6c8ebf" stroke-width="1.5" opacity="0.7">
          <line x1="170" y1="310" x2="195" y2="315"/>
          <line x1="175" y1="320" x2="210" y2="318"/>
          <line x1="165" y1="325" x2="190" y2="328"/>
        </g>
      </g>

      <!-- 火焰位置（烧瓶底部下方） -->
      <g id="fl-exp-flame-group" transform="translate(200, 340)" style="display:none;">
        <foreignObject x="-20" y="-50" width="40" height="60">
          <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-flame" style="position:relative;width:40px;height:60px;">
            <div class="fl-exp-flame__layer fl-exp-flame__layer--outer"></div>
            <div class="fl-exp-flame__layer fl-exp-flame__layer--mid"></div>
            <div class="fl-exp-flame__layer fl-exp-flame__layer--core"></div>
          </div>
        </foreignObject>
      </g>

      <!-- 导管（弯曲贝塞尔曲线） -->
      <path id="fl-exp-tube" d="M 200 100 Q 200 60 280 60 Q 400 60 480 120 Q 520 150 540 220"
            stroke="#8a8690" stroke-width="2" fill="none"/>

      <!-- 右：锥形瓶 -->
      <g id="fl-exp-conical" stroke="#8a8690" stroke-width="2" fill="none">
        <path d="M 500 180 L 460 320 L 620 320 L 580 180 Q 580 170 540 170 Q 500 170 500 180 Z"
              fill="url(#fl-glass-grad)"/>
        <!-- 石灰水（液面） -->
        <path id="fl-exp-limewater" class="fl-exp-limewater"
              d="M 475 270 L 460 320 L 620 320 L 605 270 Z"
              fill="rgba(163,196,243,0.15)"/>
        <!-- 液面线 -->
        <line x1="475" y1="270" x2="605" y2="270" stroke="rgba(163,196,243,0.4)" stroke-width="1"/>
        <!-- 标签 -->
        <text x="540" y="350" text-anchor="middle" fill="#8a8690" font-size="13" font-family="sans-serif">澄清石灰水</text>
      </g>

      <!-- 气泡容器（由 JS 动态添加） -->
      <g id="fl-exp-bubbles"></g>

      <!-- 沉淀层（谢幕时显示） -->
      <rect id="fl-exp-sediment" x="460" y="312" width="160" height="8" fill="rgba(255,255,255,0.6)" opacity="0"/>

      <!-- 方程式卡片（谢幕） -->
      <foreignObject x="100" y="140" width="600" height="180">
        <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-finale" id="fl-exp-finale">
          <div id="fl-exp-finale-formula"></div>
          <div class="fl-exp-finale__comment" id="fl-exp-finale-comment"></div>
        </div>
      </foreignObject>
    </svg>
  `;
}

/* 实验一动画序列 */
async function runExp1() {
  if (isRunning) return;
  isRunning = true;
  playSfx('ignite');

  const flameGroup = document.getElementById('fl-exp-flame-group');
  const bubblesG = document.getElementById('fl-exp-bubbles');
  const limewater = document.getElementById('fl-exp-limewater');
  const sediment = document.getElementById('fl-exp-sediment');

  // 1. 火焰出现
  flameGroup.style.display = 'block';
  await wait(1000);

  // 2. 烧瓶内气泡
  for (let i = 0; i < 6; i++) {
    spawnBubble(bubblesG, 195, 300, 'flask');
    await wait(300);
  }

  // 3. 气泡沿导管移动
  const tubePath = document.getElementById('fl-exp-tube');
  const pathLength = tubePath.getTotalLength();
  for (let i = 0; i < 4; i++) {
    spawnBubbleAlongPath(bubblesG, tubePath, pathLength);
    await wait(400);
  }

  // 4. 气泡进入锥形瓶
  for (let i = 0; i < 5; i++) {
    spawnBubble(bubblesG, 540, 280, 'conical');
    await wait(300);
  }

  // 5. 石灰水变浑浊（3秒匀速变色）
  gsap.to(limewater, {
    attr: { fill: 'rgba(220, 215, 200, 0.5)' },
    duration: 3, ease: 'none',
  });
  await wait(3000);

  // 6. 沉淀出现
  gsap.to(sediment, { opacity: 1, duration: 1 });

  // 7. 谢幕仪式
  await wait(500);
  await exp1Finale();
}

/* 实验一谢幕：装置消散 + 方程式浮现 */
async function exp1Finale() {
  playSfx('level_pass');
  setMascotState('happy', { duration: 3000 });

  // 装置线条变为虚线
  const lines = document.querySelectorAll('#fl-exp-stage svg [stroke="#8a8690"]');
  lines.forEach(el => {
    gsap.to(el, { attr: { 'stroke-dasharray': '4 4' }, duration: 0.8 });
  });

  // 提取关键点生成光点
  const stage = document.getElementById('fl-exp-stage');
  const rect = stage.getBoundingClientRect();
  await wait(800);

  // 装置淡出
  gsap.to('#fl-exp-flask, #fl-exp-tube, #fl-exp-conical, #fl-exp-flame-group, #fl-exp-bubbles', {
    opacity: 0, duration: 1, onComplete: () => {
      // 生成光点飘散
      for (let i = 0; i < 30; i++) {
        const p = document.createElement('div');
        p.className = 'fl-exp-particle';
        p.style.left = (Math.random() * 100) + '%';
        p.style.top = (30 + Math.random() * 40) + '%';
        stage.appendChild(p);
        gsap.to(p, {
          x: (Math.random() - 0.5) * 300,
          y: (Math.random() - 0.5) * 200,
          opacity: 0,
          duration: 1.5,
          ease: 'power2.out',
          onComplete: () => p.remove(),
        });
      }
    }
  });

  // 方程式浮现
  await wait(500);
  const finale = document.getElementById('fl-exp-finale');
  document.getElementById('fl-exp-finale-formula').innerHTML = renderChem('Ca(OH)_2 + CO_2 -> CaCO_3 v + H_2O', { displayMode: true });
  document.getElementById('fl-exp-finale-comment').innerHTML = '<strong>漂亮的实验。</strong>你刚刚亲眼证明了二氧化碳的存在——它让澄清的石灰水变浑浊了。';
  finale.classList.add('is-visible');

  // 进度
  await updateProgress();
  isRunning = false;
}

/* ---------- 实验二：CO₂熄灭蜡烛 ---------- */
function renderExp2SVG() {
  const stage = document.getElementById('fl-exp-stage');
  stage.innerHTML = `
    <svg class="fl-experiment__svg" viewBox="0 0 800 450" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="fl-glass-grad2" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="rgba(255,255,255,0.15)"/>
          <stop offset="100%" stop-color="rgba(255,255,255,0.05)"/>
        </linearGradient>
      </defs>

      <!-- 阶梯架 -->
      <g stroke="#8a8690" stroke-width="2" fill="none">
        <path d="M 250 350 L 250 320 L 380 320 L 380 280 L 510 280 L 510 240 L 640 240 L 640 200"/>
        <line x1="250" y1="350" x2="640" y2="350"/>
      </g>

      <!-- 蜡烛1（最低） -->
      <g id="fl-exp-candle1">
        <rect x="245" y="290" width="14" height="30" fill="#d4a574" stroke="#8a8690" stroke-width="1"/>
        <line x1="252" y1="290" x2="252" y2="284" stroke="#4a4650" stroke-width="1.5"/>
        <foreignObject x="240" y="263" width="24" height="21">
          <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-candle-flame" id="fl-exp-flame1">
            <div class="fl-exp-candle-flame__inner"></div>
          </div>
        </foreignObject>
      </g>

      <!-- 蜡烛2（中间） -->
      <g id="fl-exp-candle2">
        <rect x="375" y="250" width="14" height="30" fill="#d4a574" stroke="#8a8690" stroke-width="1"/>
        <line x1="382" y1="250" x2="382" y2="244" stroke="#4a4650" stroke-width="1.5"/>
        <foreignObject x="370" y="223" width="24" height="21">
          <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-candle-flame" id="fl-exp-flame2">
            <div class="fl-exp-candle-flame__inner"></div>
          </div>
        </foreignObject>
      </g>

      <!-- 蜡烛3（最高） -->
      <g id="fl-exp-candle3">
        <rect x="505" y="210" width="14" height="30" fill="#d4a574" stroke="#8a8690" stroke-width="1"/>
        <line x1="512" y1="210" x2="512" y2="204" stroke="#4a4650" stroke-width="1.5"/>
        <foreignObject x="500" y="183" width="24" height="21">
          <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-candle-flame" id="fl-exp-flame3">
            <div class="fl-exp-candle-flame__inner"></div>
          </div>
        </foreignObject>
      </g>

      <!-- 集气瓶（左侧） -->
      <g id="fl-exp-jar" stroke="#8a8690" stroke-width="2" fill="none">
        <path d="M 100 200 L 100 340 Q 100 350 110 350 L 180 350 Q 190 350 190 340 L 190 200"
              fill="rgba(200,200,200,0.1)"/>
        <line x1="95" y1="200" x2="195" y2="200" stroke="#8a8690" stroke-width="2"/>
        <text x="145" y="275" text-anchor="middle" fill="#8a8690" font-size="13" font-family="sans-serif">CO₂</text>
      </g>

      <!-- 方程式/原理卡片 -->
      <foreignObject x="100" y="80" width="600" height="220">
        <div xmlns="http://www.w3.org/1999/xhtml" class="fl-exp-finale" id="fl-exp-finale">
          <div id="fl-exp-finale-formula"></div>
          <div class="fl-exp-principle" id="fl-exp-finale-principle"></div>
          <div class="fl-exp-finale__comment" id="fl-exp-finale-comment"></div>
        </div>
      </foreignObject>
    </svg>
  `;

  // 气体粒子容器放在 stage 层（SVG 外），坐标系与 stage 一致
  const gasC = document.createElement('div');
  gasC.id = 'fl-exp-gas-container';
  gasC.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  stage.appendChild(gasC);
}

/* 实验二动画序列 */
async function runExp2() {
  if (isRunning) return;
  isRunning = true;
  playSfx('ignite');

  const jar = document.getElementById('fl-exp-jar');
  const stage = document.getElementById('fl-exp-stage');

  // 创建 CO₂ 液体式填充层
  const co2Layer = document.createElement('div');
  co2Layer.className = 'fl-exp-co2-layer';
  stage.appendChild(co2Layer);

  // 1. 集气瓶倾斜（rotate，原点瓶底）
  gsap.to(jar, {
    rotation: 35,
    transformOrigin: '145px 350px',
    duration: 1.5,
    ease: 'power2.inOut',
  });
  await wait(1500);

  // 2. 粒子流从瓶口倾泻（保留瓶口倾倒视觉）
  const gasContainer = document.getElementById('fl-exp-gas-container');
  const gasInterval = setInterval(() => {
    spawnGasParticle(gasContainer, stage);
  }, 200);

  // 3. CO₂ 气体层连续上升，到达火焰位置时自动熄灭（丝滑无停顿）
  //    阶梯底部 SVG y=350（bottom:22.2%），烛芯顶端 y=283/243/203
  //    CO₂ 层 height：火焰1≈15%, 火焰2≈24%, 火焰3≈33%
  let c1done = false, c2done = false, c3done = false;
  const co2Tl = gsap.timeline({
    onUpdate: () => {
      const h = co2Tl.progress() * 42;
      if (h >= 15 && !c1done) { c1done = true; extinguishCandle(1); }
      if (h >= 24 && !c2done) { c2done = true; extinguishCandle(2); }
      if (h >= 33 && !c3done) { c3done = true; extinguishCandle(3); }
    },
  });
  // 总时长 8 秒，缓慢上升，给用户充分时间看到气体淹没火焰
  co2Tl.to(co2Layer, { height: '42%', duration: 8, ease: 'none' });

  clearInterval(gasInterval);

  // 等待 CO₂ 上升完成（8秒）
  await wait(8500);

  await wait(500);

  // 5. 谢幕
  await exp2Finale(co2Layer);
}

async function extinguishCandle(n) {
  const flame = document.getElementById(`fl-exp-flame${n}`);
  if (!flame) return;
  flame.classList.add('is-dying');
  playSfx('bubble');

  // 升起一缕烟
  const stage = document.getElementById('fl-exp-stage');
  const candle = document.getElementById(`fl-exp-candle${n}`);
  const smoke = document.createElement('div');
  smoke.className = 'fl-exp-smoke';
  const rect = candle.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  smoke.style.left = (rect.left - stageRect.left + 6) + 'px';
  smoke.style.top = (rect.top - stageRect.top - 20) + 'px';
  stage.appendChild(smoke);
  gsap.to(smoke, { y: -40, opacity: 0, duration: 2, onComplete: () => smoke.remove() });

  await wait(500);
}

/* 实验二谢幕 */
async function exp2Finale(co2Layer) {
  playSfx('level_pass');
  setMascotState('happy', { duration: 3000 });

  // 装置消散（包括 CO₂ 气体层）
  const fadeTargets = '#fl-exp-jar, #fl-exp-candle1, #fl-exp-candle2, #fl-exp-candle3';
  gsap.to(fadeTargets, {
    opacity: 0, duration: 1, onComplete: () => {
      const stage = document.getElementById('fl-exp-stage');
      for (let i = 0; i < 25; i++) {
        const p = document.createElement('div');
        p.className = 'fl-exp-particle';
        p.style.left = (Math.random() * 100) + '%';
        p.style.top = (30 + Math.random() * 40) + '%';
        stage.appendChild(p);
        gsap.to(p, {
          x: (Math.random() - 0.5) * 300, y: (Math.random() - 0.5) * 200,
          opacity: 0, duration: 1.5, onComplete: () => p.remove(),
        });
      }
    }
  });
  // CO₂ 气体层也淡出
  if (co2Layer) {
    gsap.to(co2Layer, { opacity: 0, duration: 1.2, onComplete: () => co2Layer.remove() });
  }

  await wait(500);
  const finale = document.getElementById('fl-exp-finale');
  document.getElementById('fl-exp-finale-principle').innerHTML = `
    <div class="fl-exp-principle-item"><span class="fl-exp-principle-icon">🚫</span>不可燃——CO₂本身不能燃烧</div>
    <div class="fl-exp-principle-item"><span class="fl-exp-principle-icon">⭕</span>不助燃——CO₂不支持其他物质燃烧</div>
    <div class="fl-exp-principle-item"><span class="fl-exp-principle-icon">⬇</span>密度大于空气——CO₂从下往上填充空间</div>
  `;
  document.getElementById('fl-exp-finale-comment').innerHTML = '<strong>三根蜡烛依次熄灭</strong>，你看到了CO₂从下往上填充空间的过程——因为它比空气重。';
  finale.classList.add('is-visible');

  await updateProgress();
  isRunning = false;
}

/* ---------- 辅助：气泡/粒子生成 ---------- */
function spawnBubble(container, x, y, type) {
  const NS = 'http://www.w3.org/2000/svg';
  const circle = document.createElementNS(NS, 'circle');
  circle.setAttribute('cx', x);
  circle.setAttribute('cy', y);
  circle.setAttribute('r', 3 + Math.random() * 2);
  circle.setAttribute('class', 'fl-exp-bubble');
  container.appendChild(circle);

  const targetY = type === 'flask' ? y - 60 : y - 40;
  gsap.to(circle, {
    attr: { cy: targetY, r: 1 },
    opacity: 0,
    duration: 1.2,
    ease: 'power1.out',
    onComplete: () => circle.remove(),
  });
}

function spawnBubbleAlongPath(container, path, pathLength) {
  const NS = 'http://www.w3.org/2000/svg';
  const circle = document.createElementNS(NS, 'circle');
  circle.setAttribute('r', 3);
  circle.setAttribute('class', 'fl-exp-bubble');
  container.appendChild(circle);

  const obj = { t: 0 };
  gsap.to(obj, {
    t: 1, duration: 1.5, ease: 'none',
    onUpdate: () => {
      const pt = path.getPointAtLength(obj.t * pathLength);
      circle.setAttribute('cx', pt.x);
      circle.setAttribute('cy', pt.y);
    },
    onComplete: () => circle.remove(),
  });
}

function spawnGasParticle(container, stage, angleDeg = 35) {
  const p = document.createElement('div');
  p.className = 'fl-exp-gas-particle';

  // 直接从旋转后的 jar 元素获取实际屏幕位置
  const jar = document.getElementById('fl-exp-jar');
  const stageRect = stage.getBoundingClientRect();
  if (!jar || !stageRect.width) return;

  const jarRect = jar.getBoundingClientRect();

  // jar 旋转后，瓶口在右上方
  // jar 底部中心是旋转原点 (145,350 in SVG)
  // jar 总高度 ~150px (SVG 200→350)，宽度 ~95px (SVG 100→195)
  // 旋转35°后，瓶口偏移到 jarRect 的右上角附近
  // 直接用 jarRect 的 right + 小偏移作为 X，top + 一定比例作为 Y
  const mouthX = jarRect.right - 15 + (Math.random() - 0.5) * 20;
  const mouthY = jarRect.top + jarRect.height * 0.25 + (Math.random() - 0.5) * 10;

  p.style.left = (mouthX - stageRect.left) + 'px';
  p.style.top = (mouthY - stageRect.top) + 'px';
  container.appendChild(p);

  // 粒子向下飘（CO₂ 密度大于空气，向下沉）
  gsap.to(p, {
    y: 80 + Math.random() * 60,
    x: 30 + Math.random() * 50,
    opacity: 0,
    duration: 1.2,
    ease: 'power1.in',
    onComplete: () => p.remove(),
  });
}

/* ---------- 工具 ---------- */
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function updateProgress() {
  const progress = await ProgressStore.get();
  await ProgressStore.patch({ experimentsDone: progress.experimentsDone + 1 });
  if (progress.experimentsDone + 1 >= 2 && !progress.achievements.experimenter) {
    await ProgressStore.patch({ achievements: { experimenter: true } });
    bus.emit('mascot:hint', { text: '成就解锁：实验能手！⚗️', duration: 3000 });
  }
  bus.emit(EVT.PROGRESS_UPDATE);
}

/* ---------- 实验切换 ---------- */
function switchExperiment(exp) {
  currentExp = exp;
  isRunning = false;
  document.querySelectorAll('.fl-experiment__tab').forEach(t => {
    t.classList.toggle('is-active', t.dataset.exp === exp);
  });
  const actionBtn = document.getElementById('fl-exp-action');
  if (exp === 'exp1') {
    renderExp1SVG();
    actionBtn.textContent = '点燃';
  } else {
    renderExp2SVG();
    actionBtn.textContent = '倾倒 CO₂';
  }
}

/* ---------- 模块挂载 ---------- */
export async function mount(container) {
  rootEl = container;
  buildUI(container);
  renderExp1SVG();

  // 标签切换
  document.querySelectorAll('.fl-experiment__tab').forEach(tab => {
    tab.addEventListener('click', () => switchExperiment(tab.dataset.exp));
  });

  // 操作按钮
  document.getElementById('fl-exp-action').addEventListener('click', () => {
    if (currentExp === 'exp1') runExp1();
    else runExp2();
  });
  document.getElementById('fl-exp-reset').addEventListener('click', () => {
    switchExperiment(currentExp);
  });

  // 观察记录笔记本
  const notebook = document.getElementById('fl-exp-notebook');
  const noteTextarea = document.getElementById('fl-exp-note');
  document.getElementById('fl-exp-notebook-btn').addEventListener('click', () => {
    notebook.classList.add('is-open');
  });
  document.getElementById('fl-exp-notebook-close').addEventListener('click', () => {
    notebook.classList.remove('is-open');
  });
  // 自动保存
  let saveTimer;
  noteTextarea.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      localStorage.setItem('fl-exp-note', noteTextarea.value);
    }, 500);
  });
  noteTextarea.value = localStorage.getItem('fl-exp-note') || '';

  // 环境音
  import('@/js/ambient-sound.js').then(m => m.setModuleAmbience?.('experiment'));

  return {
    unmount() {}
  };
}
