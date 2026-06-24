/* ============================================================
   FlameLab · 环境音底层（Tone.js 实时合成）
   对照提示词 2.8 声音景观系统
   Amaj7 Pad 铺底 + 各模块差异化（风铃/嗡鸣/白噪/更静）
   第1块：建骨架 + 初始化守卫，第2块完整合成
   不加载音频文件，减少资源体积；用户首次交互后才启动
   ============================================================ */

import { PrefStore } from '@/js/utils/storage.js';
import { PERF, bus, EVT } from '@/js/config.js';

let Tone = null;
let initialized = false;
let started = false;
let padSynth = null;
let padReverb = null;
let currentModule = 'default';
let prefs = null;

/* 当前模块的环境音配置 */
const MODULE_AMBIENCE = {
  default:    { padVol: -24, extra: null },
  chat:       { padVol: -24, extra: 'chime' },    // 每15-30s 随机风铃
  molecule:   { padVol: -24, extra: 'drone' },    // 60Hz 低频嗡鸣
  experiment: { padVol: -24, extra: 'noise' },    // 白噪声通风
  quiz:       { padVol: -26, extra: null },       // 更安静
};

let extraNodes = {};

export async function initAmbient() {
  if (initialized) return;
  if (!PERF.enableAmbient) return; // 低性能设备不合成

  initialized = true;
  prefs = await PrefStore.getAll();

  try {
    Tone = (await import('tone')).default ?? (await import('tone'));
  } catch (e) {
    console.warn('[ambient] Tone.js 加载失败，环境音不可用', e);
    return;
  }

  if (!prefs.soundEnabled || !prefs.ambientEnabled) return;
  await start();

  // 监听静音切换
  bus.on(EVT.SOUND_TOGGLE, async ({ enabled }) => {
    if (enabled && prefs.ambientEnabled) {
      await start();
    } else {
      stop();
    }
  });
}

/** 停止环境音 */
export function stop() {
  if (!started) return;
  started = false;
  disposeExtra();
  try {
    padSynth?.releaseAll();
    padSynth?.dispose();
    padReverb?.dispose();
  } catch {}
  padSynth = null;
  padReverb = null;
}

async function start() {
  if (!Tone || started) return;
  started = true;

  await Tone.start();

  // Pad 铺底：Amaj7 开放 voicing (A2 C#3 E3 G#3)
  padReverb = new Tone.Freeverb({ roomSize: 0.8, dampening: 3000 }).toDestination();
  padReverb.volume.value = -6;
  padSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sine' },
    envelope: { attack: 8, decay: 2, sustain: 0.8, release: 8 },
  }).connect(padReverb);
  padSynth.volume.value = MODULE_AMBIENCE[currentModule].padVol;

  // 持续和弦
  padSynth.triggerAttack(['A2', 'C#3', 'E3', 'G#3']);
}

/* 切换模块时调整环境音 */
export async function setModuleAmbience(module) {
  currentModule = module;
  if (!started || !Tone) return;
  const cfg = MODULE_AMBIENCE[module] || MODULE_AMBIENCE.default;
  // 平滑过渡音量
  padSynth?.volume.rampTo(cfg.padVol, 1.5);

  // 清理旧 extra
  disposeExtra();
  // 启动新 extra
  if (cfg.extra === 'drone') {
    extraNodes.drone = new Tone.Oscillator(60, 'sine').toDestination();
    extraNodes.drone.volume.value = -28;
    extraNodes.drone.start();
  } else if (cfg.extra === 'noise') {
    const noise = new Tone.Noise('white').start();
    const filter = new Tone.Filter(400, 'lowpass').toDestination();
    filter.volume.value = -32;
    noise.connect(filter);
    extraNodes.noise = noise;
    extraNodes.filter = filter;
  } else if (cfg.extra === 'chime') {
    // 每 15-30s 随机风铃
    scheduleChime();
  }
}

function scheduleChime() {
  if (!Tone) return;
  const delay = 15 + Math.random() * 15;
  extraNodes.chimeTimer = setTimeout(() => {
    if (!started || currentModule !== 'chat') return;
    const chime = new Tone.MetalSynth({
      frequency: 800 + Math.random() * 600,
      envelope: { attack: 0.001, decay: 2, release: 1 },
      volume: -30,
    }).toDestination();
    chime.triggerAttackRelease('C6', 1);
    scheduleChime();
  }, delay * 1000);
}

function disposeExtra() {
  Object.values(extraNodes).forEach(n => {
    try {
      if (n && typeof n.dispose === 'function') n.dispose();
      if (typeof n === 'number') clearTimeout(n);
    } catch {}
  });
  extraNodes = {};
}

/* 键断裂/形成等一次性音效，供3D模块调用 */
export function playBondBreak() {
  if (!started || !Tone) return;
  const osc = new Tone.Oscillator(200, 'sine').toDestination();
  osc.volume.value = -16;
  osc.start();
  osc.frequency.rampTo(80, 0.3);
  setTimeout(() => osc.stop(), 400);
}

export function playBondForm() {
  if (!started || !Tone) return;
  const chime = new Tone.MetalSynth({
    frequency: 1200, envelope: { attack: 0.001, decay: 1, release: 0.5 }, volume: -22,
  }).toDestination();
  chime.triggerAttackRelease('C7', 0.5);
}
