/* ============================================================
   FlameLab · 首屏火焰开场
   对照提示词 4.0 首屏：火焰开场
   5 段开场序列（约8秒，可跳过）：
   1. 黑暗中的火星（0-2s）
   2. 点燃爆发（2-3s）
   3. 火焰稳定+鼠标拨动（3-5s）
   4. 场景揭示：相机后拉，玻璃平台+装饰分子（5-7s）
   5. 标题凝聚（6-8s）
   首次播放后 IndexedDB 记录，再次访问跳过（保留重播入口）
   火焰作为全局背景持续存在，滚动时缩小移到角落
   ============================================================ */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { createFireSystem, FIRE_COLORS } from '@/js/effects/fire-particles.js';
import { PERF, REDUCE_MOTION } from '@/js/config.js';
import { MetaStore } from '@/js/utils/storage.js';
import { playSfx } from '@/js/audio-manager.js';

let scene, camera, renderer, composer, bloomPass, heatPass;
let fire, marsLight;
let glassPlatform, decorMolecules = [];
let clock;
let rafId = null;
let state = 'idle';        // idle | playing | done | skipped
let phaseStart = 0;
let mouse = { x: 0, y: 0, tx: 0, ty: 0 };
let canvas;
let titleEl, skipBtn, scrollHintEl;
let waveRequested = false;  // 彩蛋⑤挥手
let onCompleted = null;

const HERO_KEY = 'heroPlayed';

/* 热浪折射后处理着色器（开场第1段用，UV 噪声偏移） */
const heatShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime:    { value: 0 },
    uAmount:  { value: 0 },   // 0=关闭，1=强
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAmount;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 off = vec2(
        sin(uTime*2.0 + uv.y*30.0)*0.002,
        cos(uTime*1.7 + uv.x*20.0)*0.002
      ) * uAmount;
      vec4 c = texture2D(tDiffuse, uv + off);
      gl_FragColor = c;
    }
  `,
};

/* ---------- 装饰分子（场景揭示段） ---------- */
function createDecorMolecule(type) {
  const group = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color: type === 'CO2' ? 0x6c8ebf : 0xd4a574,
    transparent: true,
    opacity: 0.25,
    roughness: 0.2,
    transmission: 0.5,
    thickness: 0.5,
  });
  const sphereGeo = new THREE.SphereGeometry(0.25, 24, 24);
  const bondGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8);

  if (type === 'CO2') {
    const c = new THREE.Mesh(sphereGeo, mat); group.add(c);
    const o1 = new THREE.Mesh(sphereGeo, mat); o1.position.x = 1; group.add(o1);
    const o2 = new THREE.Mesh(sphereGeo, mat); o2.position.x = -1; group.add(o2);
    [o1, o2].forEach(o => {
      const b = new THREE.Mesh(bondGeo, mat);
      b.rotation.z = Math.PI / 2;
      b.position.x = o.position.x * 0.5;
      group.add(b);
    });
  } else { // O2
    const o1 = new THREE.Mesh(sphereGeo, mat); o1.position.x = 0.5; group.add(o1);
    const o2 = new THREE.Mesh(sphereGeo, mat); o2.position.x = -0.5; group.add(o2);
    const b = new THREE.Mesh(bondGeo, mat);
    b.rotation.z = Math.PI / 2; group.add(b);
  }
  return group;
}

/* ---------- 初始化场景 ---------- */
function initScene() {
  canvas = document.getElementById('fl-hero-canvas');

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 1.5, 7);
  camera.lookAt(0, 1, 0);

  renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !PERF.lowPerf,
    powerPreference: 'high-performance',
  });
  // 注意：background-field 也用同一 canvas，hero 期间接管渲染；结束后交还
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, PERF.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x0c0c14, 1);

  // 后处理
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    PERF.enableBloom ? 1.2 : 0,   // strength
    0.6,   // radius
    0.2    // threshold
  );
  composer.addPass(bloomPass);
  heatPass = new ShaderPass(heatShader);
  composer.addPass(heatPass);

  // 火焰
  fire = createFireSystem({
    count: PERF.lowPerf ? 500 : 1400,
    intensity: 1.0,
  });
  fire.points.position.y = 0;
  scene.add(fire.points);

  // 火星点光（点燃前的微光）
  marsLight = new THREE.PointLight(0xf0c27f, 0, 5);
  marsLight.position.set(0, 0.5, 0);
  scene.add(marsLight);

  // 玻璃平台（场景揭示段显示）
  const platformGeo = new THREE.CircleGeometry(3, 64);
  const platformMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a1a2e,
    metalness: 0.1,
    roughness: 0.1,
    transmission: 0.3,
    transparent: true,
    opacity: 0,
  });
  glassPlatform = new THREE.Mesh(platformGeo, platformMat);
  glassPlatform.rotation.x = -Math.PI / 2;
  glassPlatform.position.y = -0.1;
  scene.add(glassPlatform);

  // 装饰分子
  const m1 = createDecorMolecule('CO2'); m1.position.set(-2.5, 1.5, -1); m1.scale.setScalar(0.5); scene.add(m1); decorMolecules.push(m1);
  const m2 = createDecorMolecule('O2');  m2.position.set(2.8, 2, -1.5);   m2.scale.setScalar(0.5); scene.add(m2); decorMolecules.push(m2);
  decorMolecules.forEach(m => m.children.forEach(c => c.material.opacity = 0));

  clock = new THREE.Clock();

  // 鼠标拨动
  window.addEventListener('mousemove', onMouseMove, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
}

function onMouseMove(e) {
  mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ty = -(e.clientY / window.innerHeight) * 2 + 1;
}

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

/* ---------- 开场序列 ---------- */
const PHASES = [
  { name: 'spark',   start: 0,   end: 2   },  // 黑暗火星
  { name: 'ignite',  start: 2,   end: 3   },  // 点燃爆发
  { name: 'stable',  start: 3,   end: 5   },  // 火焰稳定
  { name: 'reveal',  start: 5,   end: 7   },  // 场景揭示
  { name: 'title',   start: 6,   end: 8   },  // 标题凝聚
];

function getPhase(elapsed) {
  let current = PHASES[0];
  for (const p of PHASES) {
    if (elapsed >= p.start) current = p;
  }
  return current;
}

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOut(t) { return t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2, 2)/2; }

function updateSequence(elapsed) {
  const phase = getPhase(elapsed);
  const t = clock.getElapsedTime();
  fire.update(t);

  // 火星 + 点燃
  if (phase.name === 'spark') {
    const p = elapsed / 2;
    fire.setPhase(p * 0.15);  // 微弱
    marsLight.intensity = p * 0.8;
    heatPass.uniforms.uAmount.value = p * 0.5;
    heatPass.uniforms.uTime.value = t;
    bloomPass.strength = 0.3 + p * 0.4;
  } else if (phase.name === 'ignite') {
    const p = (elapsed - 2) / 1;
    fire.setPhase(easeOutCubic(p));
    marsLight.intensity = 2 - p;
    heatPass.uniforms.uAmount.value = 0.5 - p * 0.3;
    bloomPass.strength = 0.7 + p * 1.0;
    // 点燃瞬间闪光
    if (elapsed > 2.1 && elapsed < 2.4) {
      const flash = (elapsed - 2.1) / 0.3;
      bloomPass.strength = 1.7 + (1 - flash) * 0.8;
    }
  } else {
    fire.setPhase(1);
    marsLight.intensity = 0.5;
    heatPass.uniforms.uAmount.value = Math.max(0, 0.2 - (elapsed - 3) * 0.1);
    bloomPass.strength = 1.2;
  }

  // 鼠标拨动（稳定段起生效）
  if (elapsed > 2.5) {
    mouse.x += (mouse.tx - mouse.x) * 0.08;
    mouse.y += (mouse.ty - mouse.y) * 0.08;
    // 鼠标在火焰左侧 → 火焰向右倾斜
    const force = Math.min(0.6, Math.abs(mouse.x) * 0.8);
    fire.setMouse(force, -mouse.x, 0);
  }

  // 场景揭示：相机后拉 + 平台/分子显现
  if (phase.name === 'reveal' || phase.name === 'title') {
    const p = Math.min(1, (elapsed - 5) / 2);
    const e = easeInOut(p);
    camera.position.z = 7 + e * 3;
    camera.position.y = 1.5 + e * 1.5;
    camera.lookAt(0, 1, 0);
    glassPlatform.material.opacity = e * 0.6;
    decorMolecules.forEach((m, i) => {
      m.children.forEach(c => { c.material.opacity = e * 0.25; });
      m.rotation.y = t * 0.3 + i;
      m.position.y = (i === 0 ? 1.5 : 2) + Math.sin(t * 0.5 + i) * 0.1;
    });
  }

  // 标题凝聚（6-8s）
  if (phase.name === 'title') {
    const p = Math.min(1, (elapsed - 6) / 2);
    if (p > 0.1 && titleEl && titleEl.style.opacity === '0') {
      titleEl.style.transition = 'opacity 1.2s var(--fl-ease-out), transform 1.2s var(--fl-ease-out)';
      titleEl.style.opacity = '1';
      titleEl.style.transform = 'translate(-50%, -50%) scale(1)';
    }
  }

  // 完成
  if (elapsed >= 8) {
    completeSequence();
  }
}

/* ---------- 静态渲染（开场结束后，火焰持续作为背景） ---------- */
function renderStatic(t) {
  fire.update(t);
  // 缓慢呼吸 + 鼠标拨动（火焰消失后仅微弱响应）
  mouse.x += (mouse.tx - mouse.x) * 0.05;
  const fadeProgress = 1 - (fire.material.uniforms.uIntensity.value / 1.0);
  const force = Math.min(0.15, Math.abs(mouse.x) * 0.2 * (1 - fadeProgress));
  fire.setMouse(force, -mouse.x, 0);
  // 彩蛋⑤挥手
  if (waveRequested) {
    const wave = Math.sin(t * 3) * 0.4;
    fire.setMouse(0.3 + Math.abs(wave), wave, 0);
    if (t - waveStartTime > 2) waveRequested = false;
  }
  composer.render();
}

let waveStartTime = 0;

/* ---------- 主循环 ---------- */
function loop() {
  rafId = requestAnimationFrame(loop);
  const t = clock.getElapsedTime();

  if (state === 'playing') {
    const elapsed = t - phaseStart;
    updateSequence(elapsed);
    composer.render();
  } else if (state === 'done') {
    renderStatic(t);
  }
}

/* ---------- 完成 / 跳过 ---------- */
function completeSequence() {
  if (state === 'done' || state === 'skipped') return;
  state = 'done';
  MetaStore.set(HERO_KEY, Date.now());

  // 显示滚动提示
  if (scrollHintEl) {
    scrollHintEl.style.opacity = '0.6';
  }
  if (skipBtn) skipBtn.classList.remove('is-visible');

  // 淡出遮罩，显示主界面
  const overlay = document.getElementById('fl-hero-overlay');
  if (overlay) overlay.classList.add('is-hidden');

  // 火焰优雅淡出消失（2秒平滑过渡，不再缩小移角落）
  setTimeout(() => {
    fadeOutFire();
  }, 600);

  onCompleted?.();
}

/* 开场结束后：火焰优雅淡出消失（smoothstep 缓动，最终 display:none 彻底隐藏） */
function fadeOutFire() {
  if (!fire || !bloomPass || !canvas) return;
  const startIntensity = fire.material.uniforms.uIntensity.value;
  const startBloom = bloomPass.strength;
  const duration = 2000;
  const t0 = performance.now();
  const tween = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const e = p * p * (3 - 2 * p); // smoothstep
    fire.material.uniforms.uIntensity.value = startIntensity * (1 - e);
    bloomPass.strength = startBloom * (1 - e);
    canvas.style.opacity = String(1 - e);
    if (p < 1) requestAnimationFrame(tween);
    else {
      canvas.style.display = 'none'; // 彻底隐藏，停止渲染
    }
  };
  requestAnimationFrame(tween);
}

function skipSequence() {
  if (state === 'done') return;
  state = 'skipped';
  // 快速把火焰推到稳定态（跳过开场时直接用较低的辉光，避免闪一下大亮光）
  fire.setPhase(1);
  bloomPass.strength = 0.6;
  camera.position.set(0, 3, 10);
  camera.lookAt(0, 1, 0);
  glassPlatform.material.opacity = 0.6;
  decorMolecules.forEach(m => m.children.forEach(c => c.material.opacity = 0.25));
  completeSequence();
}

/* ---------- UI 元素 ---------- */
function buildUI() {
  const overlay = document.getElementById('fl-hero-overlay');
  if (!overlay) return;

  // 标题
  titleEl = document.createElement('div');
  titleEl.className = 'fl-hero-title';
  titleEl.innerHTML = `
    <div class="fl-hero-title__main fl-breathe">火焰实验室</div>
    <div class="fl-hero-title__sub">看不见的化学反应，用技术让它被看见。</div>
  `;
  titleEl.style.opacity = '0';
  titleEl.style.transform = 'translate(-50%, -50%) scale(0.9)';
  overlay.appendChild(titleEl);

  // 跳过按钮
  skipBtn = document.createElement('button');
  skipBtn.className = 'fl-hero-skip';
  skipBtn.textContent = '跳过开场 ›';
  skipBtn.setAttribute('aria-label', '跳过开场动画');
  skipBtn.addEventListener('click', skipSequence);
  overlay.appendChild(skipBtn);
  setTimeout(() => skipBtn.classList.add('is-visible'), 500);

  // 滚动提示
  scrollHintEl = document.createElement('div');
  scrollHintEl.className = 'fl-hero-scroll-hint';
  scrollHintEl.innerHTML = `
    <svg viewBox="0 0 24 40" width="24" height="40">
      <rect x="2" y="2" width="20" height="36" rx="10" fill="none" stroke="#8a8690" stroke-width="1.5"/>
      <circle class="fl-bounce-down" cx="12" cy="12" r="3" fill="#f0c27f"/>
    </svg>
  `;
  scrollHintEl.style.opacity = '0';
  scrollHintEl.style.transition = 'opacity 0.8s var(--fl-ease-out)';
  scrollHintEl.style.cursor = 'pointer';
  scrollHintEl.addEventListener('click', () => {
    location.hash = '#/chat';
  });
  document.body.appendChild(scrollHintEl);
}

/* ---------- 公共 API ---------- */

/**
 * 启动首屏开场（若已播放过则跳过，直接进入稳定态）
 */
export async function startHeroIntro(callback) {
  onCompleted = callback || null;

  const played = await MetaStore.get(HERO_KEY, null);
  const isReturnVisit = played !== null;

  initScene();
  buildUI();

  if (REDUCE_MOTION || isReturnVisit) {
    // 跳过开场，直接稳定态
    fire.setPhase(1);
    camera.position.set(0, 3, 10);
    camera.lookAt(0, 1, 0);
    glassPlatform.material.opacity = 0.6;
    decorMolecules.forEach(m => m.children.forEach(c => c.material.opacity = 0.25));
    bloomPass.strength = 0.6;
    state = 'done';
    if (titleEl) {
      titleEl.style.transition = 'opacity 1s var(--fl-ease-out)';
      titleEl.style.opacity = '1';
      titleEl.style.transform = 'translate(-50%, -50%) scale(1)';
    }
    const overlay = document.getElementById('fl-hero-overlay');
    setTimeout(() => overlay?.classList.add('is-hidden'), 600);
    if (scrollHintEl) scrollHintEl.style.opacity = '0.6';
    // 回访也淡出火焰 + 绑定滚动淡出
    setTimeout(() => {
      fadeOutFire();
    }, 600);
    onCompleted?.();
  } else {
    state = 'playing';
    phaseStart = clock.getElapsedTime();
    // 点燃音效在第2秒触发
    setTimeout(() => { if (state === 'playing') playSfx('ignite'); }, 2000);
  }

  if (!rafId) loop();
}

/**
 * 彩蛋⑤"挥手"：火焰短暂偏向一侧再回正
 */
export function playWave() {
  waveRequested = true;
  waveStartTime = clock ? clock.getElapsedTime() : 0;
}

/**
 * 滚动时缩小火焰并移到角落（作为全局背景持续存在）
 * @param {number} progress 0~1 滚动进度
 */
export function setHeroScrollProgress(progress) {
  if (!fire || !camera) return;
  const p = Math.min(1, Math.max(0, progress));
  // 火焰缩小并右下移
  fire.points.scale.setScalar(1 - p * 0.6);
  fire.points.position.x = p * 3;
  fire.points.position.y = -p * 1;
  fire.setIntensity(1 - p * 0.4);
}

/**
 * 重新播放开场（个人中心"重播"入口）
 */
export async function replayIntro(callback) {
  // 清除记录
  await MetaStore.set(HERO_KEY, null);
  // 重置
  state = 'idle';
  if (titleEl) { titleEl.style.opacity = '0'; titleEl.style.transform = 'translate(-50%, -50%) scale(0.9)'; }
  const overlay = document.getElementById('fl-hero-overlay');
  overlay?.classList.remove('is-hidden');
  fire.setPhase(0);
  camera.position.set(0, 1.5, 7);
  camera.lookAt(0, 1, 0);
  glassPlatform.material.opacity = 0;
  decorMolecules.forEach(m => m.children.forEach(c => c.material.opacity = 0));
  state = 'playing';
  phaseStart = clock.getElapsedTime();
  setTimeout(() => { if (state === 'playing') playSfx('ignite'); }, 2000);
  onCompleted = callback || null;
}

export function isHeroPlaying() { return state === 'playing'; }
export function isHeroDone() { return state === 'done' || state === 'skipped'; }
