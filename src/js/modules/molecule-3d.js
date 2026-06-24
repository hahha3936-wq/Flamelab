/* ============================================================
   FlameLab · 3D分子模拟（第二展厅）
   对照提示词 4.2 第二展厅：3D分子模拟
   - PBR材质原子模型（MeshPhysicalMaterial）
   - 化学键（单/双/三键）+ 电子云
   - 完全燃烧 5 阶段动画 + 不完全燃烧
   - OrbitControls + Raycaster 点选 + CSS2DRenderer 标签
   - 左右悬浮面板 + 底部方程式栏 + 截图
   - UnrealBloomPass 辉光后处理
   ============================================================ */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import gsap from 'gsap';
import { loadAtomsData, buildMolecule, buildReactionActants, createAtom, setAtomEmissive, setBondOpacity, createElectronCloud } from './molecule-builder.js';
import { renderChem, renderChemCard } from '@/js/utils/formula.js';
import { PERF, REDUCE_MOTION, bus, EVT } from '@/js/config.js';
import { playSfx } from '@/js/audio-manager.js';
import { playBondBreak, playBondForm } from '@/js/ambient-sound.js';
import { ProgressStore, AlbumStore } from '@/js/utils/storage.js';

let scene, camera, renderer, composer, bloomPass, controls, labelRenderer;
let canvas, container;
let rafId = null;
let clock;
let raycaster, mouse;
let currentMolecule = null;     // { group, atoms, bonds, info }
let currentReaction = null;     // 'complete_combustion' | 'incomplete_combustion' | null
let reactionTimeline = null;
let isPlaying = false;
let reactionDuration = 10;       // 秒
let reactionProgress = 0;
let selectedAtom = null;
let showLabels = true;
let showBondLength = false;
let showElectronCloud = false;
let atomsData = null;
let dirLight, ambientLight, fillLight;
let shockwave = null;
let decorAtoms = [];             // 反应动画中的原子引用

const CONTAINER_ID = 'fl-molecule-root';

/* ---------- 场景初始化 ---------- */
function initScene() {
  scene = new THREE.Scene();
  // 深蓝展台背景（与 CSS 背景融合）
  scene.background = new THREE.Color('#c8d0dc');

  camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 100);
  camera.position.set(0, 1, 8);

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !PERF.lowPerf,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, PERF.pixelRatioCap));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  // CSS2D 标签渲染器
  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(container.clientWidth, container.clientHeight);
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.top = '0';
  labelRenderer.domElement.style.left = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  container.appendChild(labelRenderer.domElement);

  // 后处理
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(container.clientWidth, container.clientHeight),
    PERF.enableBloom ? 0.5 : 0,    // 亮色主题下调低辉光
    0.5, 0.15
  );
  composer.addPass(bloomPass);

  // 半透明展台地面（制造"展台"质感）
  const groundGeo = new THREE.CircleGeometry(8, 64);
  const groundMat = new THREE.MeshPhysicalMaterial({
    color: 0x16162a,
    metalness: 0.3,
    roughness: 0.6,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.2;
  scene.add(ground);

  // 地面网格（微弱参考线）
  const gridHelper = new THREE.GridHelper(16, 32, 0x2a2a4a, 0x1a1a3a);
  gridHelper.position.y = -1.19;
  gridHelper.material.opacity = 0.25;
  gridHelper.material.transparent = true;
  scene.add(gridHelper);

  // 灯光：环境光 + 冷暖双光源
  ambientLight = new THREE.AmbientLight(0xd0d8ff, 0.35);  // 偏冷环境光，提升整体可见度
  scene.add(ambientLight);

  dirLight = new THREE.DirectionalLight(0xfff5e6, 0.8); // 暖色主光，左上45°
  dirLight.position.set(5, 8, 5);
  scene.add(dirLight);

  fillLight = new THREE.DirectionalLight(0xc8d8ff, 0.35); // 冷色补光，右下
  fillLight.position.set(-5, -3, -2);
  scene.add(fillLight);

  // 展台聚光灯
  const spot = new THREE.SpotLight(0xd4a57f, 0.8, 20, Math.PI / 5, 0.5);
  spot.position.set(0, 8, 0);
  spot.target.position.set(0, 0, 0);
  scene.add(spot);
  scene.add(spot.target);

  // OrbitControls
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.minDistance = 3;
  controls.maxDistance = 15;
  controls.target.set(0, 0, 0);

  raycaster = new THREE.Raycaster();
  mouse = new THREE.Vector2();
  clock = new THREE.Clock();

  // 事件
  renderer.domElement.addEventListener('click', onCanvasClick);
  renderer.domElement.addEventListener('mousemove', onCanvasMove);
  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!renderer || !container) return;
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
  composer.setSize(container.clientWidth, container.clientHeight);
  labelRenderer.setSize(container.clientWidth, container.clientHeight);
}

function onCanvasMove(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function onCanvasClick(e) {
  raycaster.setFromCamera(mouse, camera);
  const meshes = [];
  scene.traverse(o => { if (o.isMesh && o.userData.type === 'atom') meshes.push(o); });
  const hits = raycaster.intersectObjects(meshes);
  if (hits.length > 0) {
    selectAtom(hits[0].object);
  }
}

/* ---------- 加载并展示分子 ---------- */
async function showMolecule(key) {
  clearScene();
  currentReaction = null;
  frontFacingTriggered = false;  // 重置彩蛋①
  frontFacingTimer = 0;
  currentMolecule = buildMolecule(key);
  scene.add(currentMolecule.group);

  // 添加标签
  if (showLabels) addLabelsToMolecule(currentMolecule);
  // 电子云
  if (showElectronCloud) addElectronClouds(currentMolecule);

  // 入场动画
  currentMolecule.group.scale.setScalar(0);
  gsap.to(currentMolecule.group.scale, { x: 1, y: 1, z: 1, duration: 0.8, ease: 'power2.out' });

  updateInfoPanel(currentMolecule.info);
  updateEquationBar(null);
  updateStageLabel('');
  playSfx('module_switch');

  // 更新进度
  const progress = await ProgressStore.get();
  if (key !== 'C' && !progress.achievements.observer) {
    // 观察分子计为观看反应（简化：观看任意分子+1）
  }
}

function addLabelsToMolecule(mol) {
  mol.atoms.forEach(atom => {
    const div = document.createElement('div');
    div.className = 'fl-molecule__label';
    div.textContent = `${atom.userData.symbol}${atom.userData.atomicNumber ? ' · ' + atom.userData.atomicNumber : ''}`;
    const label = new CSS2DObject(div);
    label.position.set(0, atom.userData.baseRadius + 0.2, 0);
    atom.add(label);
    atom.userData.label = label;
  });
}

function addElectronClouds(mol) {
  mol.atoms.forEach(atom => {
    const cloud = createElectronCloud(atom);
    mol.group.add(cloud);
    atom.userData.cloud = cloud;
  });
}

function clearScene() {
  // 移除当前静态分子
  if (currentMolecule) {
    scene.remove(currentMolecule.group);
    disposeGroup(currentMolecule.group);
    currentMolecule = null;
  }
  // 移除反应动画中添加到场景的所有对象（原子、键组、冲击波）
  decorAtoms.forEach(a => {
    // 移除原子上的 CSS2D 标签
    a.traverse?.(child => {
      if (child.element && child.element.parentNode) {
        child.element.parentNode.removeChild(child.element);
      }
    });
    scene.remove(a);
    if (a.geometry) a.geometry.dispose();
    if (a.material) {
      if (Array.isArray(a.material)) a.material.forEach(m => m.dispose());
      else a.material.dispose();
    }
  });
  // 移除场景中遗留的键组（由 buildReactionTimeline 的 .call() 创建）
  const bondsToRemove = [];
  scene.traverse(o => { if (o.userData?.type === 'bond') bondsToRemove.push(o); });
  bondsToRemove.forEach(o => { scene.remove(o); disposeGroup(o); });
  decorAtoms = [];
  if (reactionTimeline) {
    reactionTimeline.kill();
    reactionTimeline = null;
  }
  if (shockwave) { scene.remove(shockwave); shockwave = null; }
  selectedAtom = null;
  isPlaying = false;
  reactionProgress = 0;
  updateTimelineUI(0);
}

function disposeGroup(group) {
  group.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
      else o.material.dispose();
    }
    if (o.element && o.element.parentNode) o.element.parentNode.removeChild(o.element);
  });
}

/* ---------- 选中原子 ---------- */
function selectAtom(atom) {
  // 取消上一个选中
  if (selectedAtom && selectedAtom !== atom) {
    setAtomEmissive(selectedAtom, 0);
  }
  selectedAtom = atom;
  gsap.to(atom.material, { emissiveIntensity: 0.5, duration: 0.4 });
  playSfx('button_click');
  updateAtomInfo(atom);
}

/* ---------- 燃烧反应动画 ---------- */
async function playReaction(reaction) {
  try {
    clearScene();
    currentReaction = reaction;
    const data = await loadAtomsData();
    const reactionCfg = data.reactions[reaction];
    const { reactants } = buildReactionActants(reaction);

    if (!reactants || reactants.length === 0) {
      throw new Error('反应物数据为空，无法启动动画');
    }

    // 添加反应物到场景
    const allAtoms = [];
    reactants.forEach(r => {
      if (r.atom) {
        scene.add(r.atom);
        allAtoms.push(r.atom);
        decorAtoms.push(r.atom);
      }
      if (r.group) {
        scene.add(r.group);
        decorAtoms.push(r.group);  // 关键：组本身也要加入清理列表
        r.atoms.forEach(a => { allAtoms.push(a); decorAtoms.push(a); });
      }
    });

    if (showLabels) {
      allAtoms.forEach(atom => {
        const div = document.createElement('div');
        div.className = 'fl-molecule__label';
        div.textContent = atom.userData.symbol;
        const label = new CSS2DObject(div);
        label.position.set(0, atom.userData.baseRadius + 0.2, 0);
        atom.add(label);
        atom.userData.label = label;
      });
    }

    // 更新方程式栏
    updateEquationBar(reactionCfg.equation);
    updateInfoPanel({ name: reactionCfg.name, formula: reactionCfg.equation, description: reactionCfg.warning || '观察反应过程中化学键的断裂与形成。' });

    isPlaying = true;
    reactionProgress = 0;

    // 构建 5 阶段时间轴
    buildReactionTimeline(reaction, reactants, reactionCfg);
    playSfx('ignite');
  } catch (err) {
    console.error('[molecule-3d] playReaction failed:', err);
    isPlaying = false;
    // 在信息面板显示错误
    const infoEl = document.getElementById('fl-mol-info');
    if (infoEl) {
      infoEl.innerHTML = `
        <div style="padding:20px; text-align:center;">
          <p style="color:var(--fl-error); font-size:16px; margin-bottom:12px;">⚠ 动画加载失败</p>
          <p class="fl-text-aux">${err.message}</p>
          <button class="fl-btn fl-btn--ghost" style="margin-top:16px;" onclick="location.reload()">刷新重试</button>
        </div>
      `;
    }
  }
}

function buildReactionTimeline(reaction, reactants, cfg) {
  const stages = cfg.stages || [];
  const tl = gsap.timeline({
    onUpdate: () => {
      reactionProgress = tl.progress();
      updateTimelineUI(reactionProgress);
      updateStageLabel(stages[Math.min(stages.length - 1, Math.floor(reactionProgress * stages.length))]?.label || '');
    },
    onComplete: () => { isPlaying = false; }
  });

  if (reaction === 'complete_combustion') {
    // C + O2 -> CO2
    const c = reactants[0].atom;
    const o2group = reactants[1].group;
    const o1 = reactants[1].atoms[0];
    const o2 = reactants[1].atoms[1];
    const o2bond = reactants[1].bond;

    // 阶段1（0-2s）：各自悬浮
    tl.to(c.position, { x: c.position.x, duration: 2, ease: 'none' }, 0);
    tl.to(c.rotation, { y: Math.PI * 2, duration: 2, ease: 'none' }, 0);

    // 阶段2（2-4s）：接近与活化
    tl.to(c.position, { x: -1, duration: 2, ease: 'power2.inOut' }, 2);
    tl.to(o2group.position, { x: -0.5, duration: 2, ease: 'power2.inOut' }, 2);
    tl.to(c.material, { emissiveIntensity: 0.3, duration: 2 }, 2);
    tl.to(o1.material, { emissiveIntensity: 0.3, duration: 2 }, 2);
    tl.to(o2.material, { emissiveIntensity: 0.3, duration: 2 }, 2);
    // O2 双键拉伸
    tl.to(o2bond.scale, { x: 1.3, z: 1.3, duration: 2 }, 2);

    // 阶段3（4-6s）：键断裂 + 闪光
    tl.to(o2bond.children.map(c => c.material), { opacity: 0, duration: 0.5, onComplete: () => playBondBreak() }, 4);
    tl.to(o2bond.scale, { y: 0, duration: 0.5 }, 4);
    tl.to(bloomPass, { strength: 2.5, duration: 0.3, yoyo: true, repeat: 1 }, 4);
    tl.to(dirLight, { intensity: 1.5, duration: 0.3, yoyo: true, repeat: 1, onComplete: () => dirLight.intensity = 0.7 }, 4);
    // 氧原子分离
    tl.to(o1.position, { x: -0.8, duration: 1.5, ease: 'power2.out' }, 4.3);
    tl.to(o2.position, { x: 0.8, duration: 1.5, ease: 'power2.out' }, 4.3);

    // 阶段4（6-8s）：新键形成
    tl.to(c.position, { x: 0, duration: 1, ease: 'power2.inOut' }, 6);
    tl.to(o1.position, { x: 1.16, duration: 1, ease: 'power2.inOut' }, 6);
    tl.to(o2.position, { x: -1.16, duration: 1, ease: 'power2.inOut' }, 6);
    // 创建新键
    tl.call(() => {
      const bond1 = createBond(c, o1, 'double');
      const bond2 = createBond(c, o2, 'double');
      bond1.scale.y = 0; bond2.scale.y = 0;
      scene.add(bond1); scene.add(bond2);
      gsap.to(bond1.scale, { y: 1, duration: 0.8, ease: 'power2.out' });
      gsap.to(bond2.scale, { y: 1, duration: 0.8, ease: 'power2.out' });
      playBondForm();
      // 冲击波
      createShockwave(0x5e9e8b);
    }, [], 6.8);

    // 阶段5（8-10s）：产物展示
    tl.to(c.rotation, { y: '+=6.28', duration: 2, ease: 'none' }, 8);

  } else if (reaction === 'incomplete_combustion') {
    // 2C + O2 -> 2CO
    const c1 = reactants[0].atom;
    const c2 = reactants[1].atom;
    const o2group = reactants[2].group;
    const o1 = reactants[2].atoms[0];
    const o2 = reactants[2].atoms[1];
    const o2bond = reactants[2].bond;

    // 阶段1：悬浮
    tl.to(c1.rotation, { y: Math.PI * 2, duration: 2, ease: 'none' }, 0);

    // 阶段2：接近
    tl.to(c1.position, { x: -1.2, duration: 2, ease: 'power2.inOut' }, 2);
    tl.to(c2.position, { x: 0.5, duration: 2, ease: 'power2.inOut' }, 2);
    tl.to(o2group.position, { x: -0.3, duration: 2, ease: 'power2.inOut' }, 2);
    tl.to(c1.material, { emissiveIntensity: 0.25, duration: 2 }, 2);
    tl.to(c2.material, { emissiveIntensity: 0.25, duration: 2 }, 2);

    // 阶段3：键断裂
    tl.to(o2bond.children.map(c => c.material), { opacity: 0, duration: 0.5, onComplete: () => playBondBreak() }, 4);
    tl.to(o2bond.scale, { y: 0, duration: 0.5 }, 4);
    tl.to(bloomPass, { strength: 2, duration: 0.3, yoyo: true, repeat: 1 }, 4);

    // 阶段4：形成两个 CO（三键）
    tl.to(c1.position, { x: -0.6, duration: 1, ease: 'power2.inOut' }, 6);
    tl.to(o1.position, { x: 0.6, duration: 1, ease: 'power2.inOut' }, 6);
    tl.to(c2.position, { x: 1.8, duration: 1, ease: 'power2.inOut' }, 6);
    tl.to(o2.position, { x: 3, duration: 1, ease: 'power2.inOut' }, 6);
    tl.call(() => {
      const bond1 = createBond(c1, o1, 'triple');
      const bond2 = createBond(c2, o2, 'triple');
      bond1.scale.y = 0; bond2.scale.y = 0;
      scene.add(bond1); scene.add(bond2);
      gsap.to(bond1.scale, { y: 1, duration: 0.8 });
      gsap.to(bond2.scale, { y: 1, duration: 0.8 });
      playBondForm();
      createShockwave(0xc46b6b);
    }, [], 6.8);

    tl.to(c1.rotation, { y: '+=6.28', duration: 2, ease: 'none' }, 8);
  }

  reactionTimeline = tl;
}

/* 冲击波效果（成键时扩散的半透明球体） */
function createShockwave(color) {
  const geo = new THREE.SphereGeometry(0.3, 32, 32);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false,
  });
  shockwave = new THREE.Mesh(geo, mat);
  scene.add(shockwave);
  gsap.to(shockwave.scale, { x: 6, y: 6, z: 6, duration: 1, ease: 'power2.out' });
  gsap.to(mat, { opacity: 0, duration: 1, ease: 'power2.out', onComplete: () => {
    scene.remove(shockwave); geo.dispose(); mat.dispose(); shockwave = null;
  }});
}

/* ---------- 渲染循环 ---------- */
let frontFacingTimer = 0;
let frontFacingTriggered = false;
function animate() {
  rafId = requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  // 当前分子缓慢自转
  if (currentMolecule && !currentReaction) {
    currentMolecule.group.rotation.y += 0.003;

    // 彩蛋①：旋转到正面朝向相机（±10°）持续1秒触发
    const rot = currentMolecule.group.rotation.y % (Math.PI * 2);
    const normalized = Math.abs(((rot + Math.PI) % (Math.PI * 2)) - Math.PI);
    if (normalized < 0.175) { // 约10°
      frontFacingTimer += 1/60;
      if (frontFacingTimer > 1 && !frontFacingTriggered) {
        frontFacingTriggered = true;
        bus.emit('molecule:front-facing');
      }
    } else {
      frontFacingTimer = 0;
    }
  }

  // 电子云缓慢旋转
  if (currentMolecule) {
    currentMolecule.atoms.forEach(a => {
      if (a.userData.cloud) {
        a.userData.cloud.rotation.y = t * 0.2;
        a.userData.cloud.rotation.x = t * 0.15;
      }
    });
  }

  controls.update();
  composer.render();
  labelRenderer.render(scene, camera);
}

/* ---------- UI 构建 ---------- */
function buildUI(root) {
  root.innerHTML = `
    <div class="fl-molecule" id="fl-molecule-root">
      <canvas id="fl-molecule-canvas" data-cursor="crosshair"></canvas>

      <!-- 左侧控制面板 -->
      <aside class="fl-molecule__panel fl-molecule__panel--left">
        <div class="fl-molecule__panel-section">
          <h3>模型选择</h3>
          <select class="fl-molecule__select" id="fl-mol-select">
            <option value="CO2">二氧化碳 (CO₂)</option>
            <option value="O2">氧气 (O₂)</option>
            <option value="CO">一氧化碳 (CO)</option>
            <option value="H2O">水 (H₂O)</option>
            <option value="C">碳原子 (C)</option>
          </select>
        </div>

        <div class="fl-molecule__panel-section">
          <h3>反应动画</h3>
          <div class="fl-molecule__reaction-btns">
            <button class="fl-molecule__reaction-btn" data-reaction="complete_combustion">完全燃烧 C + O₂ → CO₂</button>
            <button class="fl-molecule__reaction-btn" data-reaction="incomplete_combustion">不完全燃烧 2C + O₂ → 2CO</button>
          </div>
        </div>

        <div class="fl-molecule__panel-section">
          <h3>播放控制</h3>
          <div class="fl-molecule__play-controls">
            <button class="fl-molecule__ctrl-btn" id="fl-mol-play" aria-label="播放/暂停">▶</button>
            <button class="fl-molecule__ctrl-btn" id="fl-mol-reset" aria-label="重置">↺</button>
          </div>
          <div class="fl-molecule__timeline" id="fl-mol-timeline">
            <div class="fl-molecule__timeline-progress" id="fl-mol-progress"></div>
            <div class="fl-molecule__timeline-handle" id="fl-mol-handle" style="left:0%"></div>
          </div>
        </div>

        <div class="fl-molecule__panel-section">
          <h3>显示选项</h3>
          <label class="fl-molecule__option">
            <span>原子标签</span>
            <span class="fl-switch"><input type="checkbox" id="fl-mol-labels" checked><span class="fl-switch__slider"></span></span>
          </label>
          <label class="fl-molecule__option">
            <span>键长数值</span>
            <span class="fl-switch"><input type="checkbox" id="fl-mol-bondlen"><span class="fl-switch__slider"></span></span>
          </label>
          <label class="fl-molecule__option">
            <span>电子云</span>
            <span class="fl-switch"><input type="checkbox" id="fl-mol-cloud"><span class="fl-switch__slider"></span></span>
          </label>
        </div>

        <div class="fl-molecule__panel-section">
          <button class="fl-btn fl-btn--ghost" id="fl-mol-screenshot" style="width:100%;">📷 截图保存</button>
        </div>
      </aside>

      <!-- 右侧信息面板 -->
      <aside class="fl-molecule__panel fl-molecule__panel--right" id="fl-mol-info">
        <div class="fl-molecule__loading">选择一个分子开始观察…</div>
      </aside>

      <!-- 阶段标签 -->
      <div class="fl-molecule__stage-label" id="fl-mol-stage"></div>

      <!-- 底部方程式栏 -->
      <div class="fl-molecule__equation-bar" id="fl-mol-equation">
        <span class="fl-text-aux">选择反应动画查看方程式</span>
      </div>
    </div>
  `;
}

function bindUI(root) {
  // 模型选择
  root.querySelector('#fl-mol-select').addEventListener('change', (e) => {
    showMolecule(e.target.value);
  });

  // 反应按钮
  root.querySelectorAll('.fl-molecule__reaction-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.fl-molecule__reaction-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      playReaction(btn.dataset.reaction);
    });
  });

  // 播放/暂停
  root.querySelector('#fl-mol-play').addEventListener('click', () => {
    if (!reactionTimeline) return;
    if (isPlaying) {
      reactionTimeline.pause();
      isPlaying = false;
      root.querySelector('#fl-mol-play').textContent = '▶';
    } else {
      if (reactionProgress >= 0.99) {
        reactionTimeline.restart();
      } else {
        reactionTimeline.play();
      }
      isPlaying = true;
      root.querySelector('#fl-mol-play').textContent = '❚❚';
    }
  });

  // 重置
  root.querySelector('#fl-mol-reset').addEventListener('click', () => {
    if (currentReaction) {
      playReaction(currentReaction);
    }
  });

  // 时间轴拖拽
  const timeline = root.querySelector('#fl-mol-timeline');
  let dragging = false;
  const seek = (e) => {
    if (!reactionTimeline) return;
    const rect = timeline.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    reactionTimeline.pause();
    isPlaying = false;
    root.querySelector('#fl-mol-play').textContent = '▶';
    reactionTimeline.progress(p);
    reactionProgress = p;
  };
  timeline.addEventListener('mousedown', (e) => { dragging = true; seek(e); });
  window.addEventListener('mousemove', (e) => { if (dragging) seek(e); });
  window.addEventListener('mouseup', () => { dragging = false; });

  // 显示选项
  root.querySelector('#fl-mol-labels').addEventListener('change', (e) => {
    showLabels = e.target.checked;
    refreshDisplay();
  });
  root.querySelector('#fl-mol-bondlen').addEventListener('change', (e) => {
    showBondLength = e.target.checked;
    refreshDisplay();
  });
  root.querySelector('#fl-mol-cloud').addEventListener('change', (e) => {
    showElectronCloud = e.target.checked;
    refreshDisplay();
  });

  // 截图
  root.querySelector('#fl-mol-screenshot').addEventListener('click', () => {
    takeScreenshot();
  });
}

function refreshDisplay() {
  if (currentReaction) {
    if (currentReaction) playReaction(currentReaction);
  } else if (currentMolecule) {
    const key = currentMolecule.info ? Object.keys(currentMolecule).length : null;
    // 重新加载当前分子
    const sel = document.querySelector('#fl-mol-select');
    if (sel) showMolecule(sel.value);
  }
}

function updateTimelineUI(progress) {
  const p = Math.round(progress * 100);
  const progEl = document.getElementById('fl-mol-progress');
  const handleEl = document.getElementById('fl-mol-handle');
  if (progEl) progEl.style.width = p + '%';
  if (handleEl) handleEl.style.left = p + '%';
}

function updateStageLabel(text) {
  const el = document.getElementById('fl-mol-stage');
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.classList.add('is-visible');
  } else {
    el.classList.remove('is-visible');
  }
}

function updateEquationBar(equation) {
  const el = document.getElementById('fl-mol-equation');
  if (!el) return;
  if (equation) {
    el.innerHTML = renderChem(equation, { displayMode: true });
  } else {
    el.innerHTML = '<span class="fl-text-aux">选择反应动画查看方程式</span>';
  }
}

function updateInfoPanel(info) {
  const el = document.getElementById('fl-mol-info');
  if (!el || !info) return;

  const isReaction = !info.geometry; // 反应动画没有 geometry 字段
  let html = '';

  if (isReaction) {
    html = `
      <h3>${info.name || '反应'}</h3>
      <div class="fl-molecule__info-formula">${renderChem(info.formula, { displayMode: true })}</div>
      <p class="fl-molecule__info-desc">${info.description || ''}</p>
      ${info.description && info.description.includes('有毒') ? `
        <div class="fl-molecule__warning">
          <span>⚠</span>
          <span>不完全燃烧会产生有毒的一氧化碳，注意通风！</span>
        </div>` : ''}
    `;
  } else {
    html = `
      <h3>分子信息</h3>
      <div class="fl-molecule__info-formula">${renderChem(info.formula, { displayMode: true })}</div>
      <div class="fl-molecule__info-name">${info.name}</div>
      <div class="fl-molecule__info-grid">
        <div class="fl-molecule__info-cell">
          <div class="fl-molecule__info-cell-label">构型</div>
          <div class="fl-molecule__info-cell-value">${info.geometry || '—'}</div>
        </div>
        <div class="fl-molecule__info-cell">
          <div class="fl-molecule__info-cell-label">键角</div>
          <div class="fl-molecule__info-cell-value">${info.bondAngle !== null ? info.bondAngle + '°' : '—'}</div>
        </div>
      </div>
      <p class="fl-molecule__info-desc">${info.description || ''}</p>
    `;
  }
  el.innerHTML = html;
}

function updateAtomInfo(atom) {
  const el = document.getElementById('fl-mol-info');
  if (!el || !atom) return;
  el.innerHTML = `
    <h3>原子信息</h3>
    <div class="fl-molecule__info-formula">${atom.userData.symbol}</div>
    <div class="fl-molecule__info-name">${atom.userData.name}</div>
    <div class="fl-molecule__info-grid">
      <div class="fl-molecule__info-cell">
        <div class="fl-molecule__info-cell-label">原子序数</div>
        <div class="fl-molecule__info-cell-value">${atom.userData.atomicNumber}</div>
      </div>
      <div class="fl-molecule__info-cell">
        <div class="fl-molecule__info-cell-label">相对原子质量</div>
        <div class="fl-molecule__info-cell-value">${atom.userData.atomicMass}</div>
      </div>
    </div>
    <p class="fl-molecule__info-desc">点击空白处取消选中，或从左侧选择其他分子。</p>
  `;
}

async function takeScreenshot() {
  // 确保渲染最新帧
  composer.render();
  labelRenderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  await AlbumStore.add(dataUrl, currentMolecule?.info?.name || '分子截图');
  playSfx('level_pass');
  bus.emit('mascot:hint', { text: '截图已保存到个人中心相册～', duration: 2500 });
  bus.emit(EVT.PROGRESS_UPDATE);
}

/* ---------- 模块挂载/卸载 ---------- */
export async function mount(mountContainer) {
  // 预加载原子数据（确保反应动画可用）
  try {
    atomsData = await loadAtomsData();
  } catch (e) {
    console.warn('[molecule-3d] atoms data preload failed:', e);
  }

  buildUI(mountContainer);
  bindUI(mountContainer);

  canvas = document.getElementById('fl-molecule-canvas');
  container = document.getElementById('fl-molecule-root');

  initScene();
  animate();

  // 默认展示 CO2
  await showMolecule('CO2');

  // 更新进度：观看反应
  const progress = await ProgressStore.get();
  await ProgressStore.patch({ moleculesWatched: progress.moleculesWatched + 1 });
  if (progress.moleculesWatched + 1 >= 3 && !progress.achievements.observer) {
    await ProgressStore.patch({ achievements: { observer: true } });
    bus.emit('mascot:hint', { text: '成就解锁：分子观察者！🧪', duration: 3000 });
    bus.emit(EVT.PROGRESS_UPDATE);
  }
  bus.emit(EVT.PROGRESS_UPDATE);

  return {
    unmount() {
      if (rafId) cancelAnimationFrame(rafId);
      clearScene();
      controls?.dispose();
      renderer?.dispose();
      window.removeEventListener('resize', onResize);
      if (labelRenderer?.domElement?.parentNode) {
        labelRenderer.domElement.parentNode.removeChild(labelRenderer.domElement);
      }
    }
  };
}

// 用于设置模块环境音
bus.on(EVT.ROUTE_CHANGE, ({ id }) => {
  if (id === 'molecule') {
    import('@/js/ambient-sound.js').then(m => m.setModuleAmbience?.('molecule'));
  }
});
