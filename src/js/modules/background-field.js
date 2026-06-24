/* ============================================================
   FlameLab · 全局背景粒子场
   对照提示词 4.0.1 全局背景粒子场
   数百微小发光粒子漂浮深色空间（70%琥珀金 30%实验室蓝）
   鼠标涟漪推开（ripple-field.js 实现）
   BufferGeometry + Points 单次 draw call，着色器计算位移
   低性能降级到 100 粒子并关涟漪
   按需渲染：静态时停止 render loop，交互时启动
   ============================================================ */

import * as THREE from 'three';
import { PERF, REDUCE_MOTION } from '@/js/config.js';

let scene, camera, renderer, geometry, material, points;
let rafId = null;
let lastRenderTime = 0;
let mouse = { x: 0, y: 0, active: false };
let particlesCount = 0;
let enabled = false;
let rippleEnabled = true; // 彩蛋④期间会临时禁用
let needsRender = true;   // 是否需要持续渲染
let initialized = false;

/* 着色器：粒子缓慢漂移 + 鼠标力场推开 */
const vertexShader = /* glsl */`
  uniform float uTime;
  uniform vec2  uMouse;        // 屏幕空间鼠标 (-1~1)
  uniform float uMouseActive;
  uniform float uRippleEnabled;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute vec3  aColor;
  attribute vec3  aSeed;       // 每粒子随机种子

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;

    // 基础位置 + 缓慢漂移（用 seed 生成各异的正弦运动）
    vec3 pos = position;
    float t = uTime * 0.15;
    pos.x += sin(t + aSeed.x * 6.28) * 0.6;
    pos.y += cos(t * 0.8 + aSeed.y * 6.28) * 0.6;
    pos.z += sin(t * 0.6 + aSeed.z * 6.28) * 0.4;

    // 鼠标力场推开（屏幕空间近似）
    if (uRippleEnabled > 0.5 && uMouseActive > 0.5) {
      vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
      vec4 proj = projectionMatrix * mvPos;
      vec2 ndc = proj.xy / proj.w;
      vec2 toMouse = ndc - uMouse;
      float dist = length(toMouse);
      float radius = 0.25;       // 力场半径（NDC 空间）
      if (dist < radius && dist > 0.001) {
        float force = (1.0 - dist / radius) * 0.6;
        // 沿背离鼠标方向推开
        vec2 dir = normalize(toMouse);
        pos.x += dir.x * force * 1.2;
        pos.y += dir.y * force * 1.2;
      }
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (300.0 / -mvPosition.z);

    // 距离衰减透明度
    float depth = clamp(-mvPosition.z / 30.0, 0.0, 1.0);
    vAlpha = (1.0 - depth) * 0.9 + 0.1;
  }
`;

const fragmentShader = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // 圆形粒子带柔和边缘
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.0, d) * vAlpha;
    // 中心更亮
    vec3 col = vColor + vec3(smoothstep(0.35, 0.0, d) * 0.4);
    gl_FragColor = vec4(col, alpha);
  }
`;

function init() {
  if (initialized) return;
  initialized = true;

  const canvas = document.getElementById('fl-bg-canvas');
  if (!canvas) return;

  // WebGL 不可用则放弃
  if (!PERF.webgl2 && !window.WebGLRenderingContext) return;

  renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !PERF.lowPerf,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, PERF.pixelRatioCap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0xf8f6f3, 0); // 透明，显示 CSS 亮色背景

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.z = 14;

  particlesCount = PERF.particleCount;
  geometry = new THREE.BufferGeometry();

  const positions = new Float32Array(particlesCount * 3);
  const sizes = new Float32Array(particlesCount);
  const colors = new Float32Array(particlesCount * 3);
  const seeds = new Float32Array(particlesCount * 3);

  const warmColor = new THREE.Color('#f5a623'); // 鲜艳橙金（亮色背景用）
  const coolColor = new THREE.Color('#818cf8'); // 活泼紫蓝（亮色背景用）

  for (let i = 0; i < particlesCount; i++) {
    // 分布在一个椭球空间内
    positions[i*3]   = (Math.random() - 0.5) * 40;
    positions[i*3+1] = (Math.random() - 0.5) * 26;
    positions[i*3+2] = (Math.random() - 0.5) * 20 - 4;

    sizes[i] = Math.random() * 2.5 + 0.5;

    // 70% 暖色 30% 冷色
    const c = Math.random() < 0.7 ? warmColor : coolColor;
    colors[i*3]   = c.r;
    colors[i*3+1] = c.g;
    colors[i*3+2] = c.b;

    seeds[i*3]   = Math.random();
    seeds[i*3+1] = Math.random();
    seeds[i*3+2] = Math.random();
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize',    new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aColor',   new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSeed',    new THREE.BufferAttribute(seeds, 3));

  material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime:         { value: 0 },
      uMouse:        { value: new THREE.Vector2(0, 0) },
      uMouseActive:  { value: 0 },
      uRippleEnabled:{ value: rippleEnabled ? 1 : 0 },
      uPixelRatio:   { value: Math.min(window.devicePixelRatio, PERF.pixelRatioCap) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  points = new THREE.Points(geometry, material);
  scene.add(points);

  enabled = true;

  // 事件
  window.addEventListener('resize', onResize, { passive: true });
  if (!PERF.lowPerf && !REDUCE_MOTION) {
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseout', () => { mouse.active = false; });
    window.addEventListener('mouseenter', () => { mouse.active = true; });
    mouse.active = true;
  }

  // 启动渲染循环
  startLoop();
}

function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  needsRender = true;
}

function onMouseMove(e) {
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  mouse.active = true;
  needsRender = true;
}

function render(now) {
  if (!enabled) return;
  rafId = requestAnimationFrame(render);

  // 节流：低性能设备降低帧率到 ~30fps
  if (PERF.lowPerf && now - lastRenderTime < 33) return;
  lastRenderTime = now;

  const t = now * 0.001;
  material.uniforms.uTime.value = t;
  material.uniforms.uMouse.value.set(mouse.x, mouse.y);
  material.uniforms.uMouseActive.value = mouse.active ? 1 : 0;

  // 缓慢自转，增加空间感
  points.rotation.y = Math.sin(t * 0.05) * 0.1;
  points.rotation.x = Math.cos(t * 0.04) * 0.05;

  renderer.render(scene, camera);
}

function startLoop() {
  if (rafId || !enabled) return;
  rafId = requestAnimationFrame(render);
}
function stopLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
}

/* ---------- 公共 API ---------- */
export function initBackgroundField() {
  init();
}

/** 临时禁用/启用鼠标涟漪（彩蛋④期间禁用，避免打断粒子聚拢） */
export function setRippleEnabled(on) {
  rippleEnabled = on;
  if (material) material.uniforms.uRippleEnabled.value = on ? 1 : 0;
}

/** 暂停背景粒子场渲染（首屏开场期间，节省 GPU） */
export function pauseBackgroundField() {
  stopLoop();
}

/** 恢复背景粒子场渲染（首屏开场结束后） */
export function resumeBackgroundField() {
  if (enabled) startLoop();
}

/** 彩蛋④：粒子聚拢成形状 / 恢复（外部驱动粒子目标位置） */
export async function morphParticlesToShape(shapePositions) {
  if (!geometry || !shapePositions?.length) return;
  const positions = geometry.attributes.position.array;
  const original = new Float32Array(positions); // 保存原始位置
  // 为每个粒子分配一个目标位置（循环复用）
  const targets = [];
  for (let i = 0; i < particlesCount; i++) {
    const t = shapePositions[i % shapePositions.length];
    targets.push({ x: t.x, y: t.y, z: t.z });
  }
  // 平滑过渡（10秒到位）
  const start = performance.now();
  const duration = 10000;
  return new Promise((resolve) => {
    const animate = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = p < 0.5 ? 2*p*p : 1 - Math.pow(-2*p+2, 2)/2;
      for (let i = 0; i < particlesCount; i++) {
        positions[i*3]   = original[i*3] + (targets[i].x - original[i*3]) * eased;
        positions[i*3+1] = original[i*3+1] + (targets[i].y - original[i*3+1]) * eased;
        positions[i*3+2] = original[i*3+2] + (targets[i].z - original[i*3+2]) * eased;
      }
      geometry.attributes.position.needsUpdate = true;
      if (p < 1) requestAnimationFrame(animate);
      else resolve();
    };
    requestAnimationFrame(animate);
  });
}

/** 彩蛋④结束：粒子恢复原始位置 */
export function restoreParticles() {
  // morphParticlesToShape 修改了 position，恢复需要重新随机化
  if (!geometry) return;
  const positions = geometry.attributes.position.array;
  for (let i = 0; i < particlesCount; i++) {
    positions[i*3]   = (Math.random() - 0.5) * 40;
    positions[i*3+1] = (Math.random() - 0.5) * 26;
    positions[i*3+2] = (Math.random() - 0.5) * 20 - 4;
  }
  geometry.attributes.position.needsUpdate = true;
}

export function isBackgroundFieldEnabled() { return enabled; }
