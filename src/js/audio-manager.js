/* ============================================================
   FlameLab · 音频管理器（操作音效 Howler.js）
   对照提示词 2.8 声音景观系统
   第1块：仅建骨架 + 静音控制 + 首次交互初始化
   第3/4块：填充具体操作音效与模块差异化
   默认静音，状态存 IndexedDB；首次交互后才初始化（Autoplay Policy）
   ============================================================ */

import { PrefStore } from '@/js/utils/storage.js';
import { bus, EVT } from '@/js/config.js';

let prefs = null;
let initialized = false;
let howls = {}; // 音效实例池

/* 静音按钮状态控制 */
async function initMuteToggle() {
  prefs = await PrefStore.getAll();
  const btn = document.getElementById('fl-sound-toggle');
  if (!btn) return;

  updateButtonUI();

  btn.addEventListener('click', async () => {
    if (!initialized) {
      await ensureInitialized();
    }
    prefs = await PrefStore.patch({ soundEnabled: !prefs.soundEnabled });
    updateButtonUI();
    bus.emit(EVT.SOUND_TOGGLE, { enabled: prefs.soundEnabled });
  });
}

function updateButtonUI() {
  const btn = document.getElementById('fl-sound-toggle');
  if (!btn) return;
  const icon = btn.querySelector('span');
  if (!icon) return;
  if (!prefs || !prefs.soundEnabled) {
    icon.className = 'fl-nav__icon--sound-off';
    btn.setAttribute('aria-label', '点击启用声音');
    btn.setAttribute('title', '点击启用声音');
  } else {
    icon.className = 'fl-nav__icon--sound-on';
    btn.setAttribute('aria-label', '关闭声音');
    btn.setAttribute('title', '关闭声音');
  }
}

/* 首次用户交互后初始化音频上下文 */
async function ensureInitialized() {
  if (initialized) return;
  initialized = true;

  // 动态加载 Howler（懒加载，不阻塞首屏）
  try {
    const HowlerMod = await import('howler');
    howls.Howl = HowlerMod.Howl || HowlerMod.default?.Howl || HowlerMod.default;
    howls.Howler = HowlerMod.Howler || HowlerMod.default?.Howler;
    bus.emit(EVT.SOUND_READY, { initialized: true });

    // 触发 ambient-sound 初始化
    const { initAmbient } = await import('@/js/ambient-sound.js');
    initAmbient?.();
  } catch (e) {
    console.warn('[audio] Howler 加载失败，操作音效降级', e);
  }
}

/** 绑定首次交互监听 */
export function initAudioManager() {
  initMuteToggle();

  const onFirstInteraction = () => {
    ensureInitialized();
    window.removeEventListener('click', onFirstInteraction);
    window.removeEventListener('touchstart', onFirstInteraction);
    window.removeEventListener('keydown', onFirstInteraction);
  };
  window.addEventListener('click', onFirstInteraction, { passive: true });
  window.addEventListener('touchstart', onFirstInteraction, { passive: true });
  window.addEventListener('keydown', onFirstInteraction, { passive: true });
}

/* ---------- 操作音效播放 API（供各模块调用） ---------- */
/**
 * 播放一个操作音效
 * @param {string} name button_click | module_switch | ignite | bubble | level_pass | knock
 * 第1块暂用 WebAudio 合成兜底，真实音频文件后续补入 public/audio/
 */
export async function playSfx(name) {
  if (!prefs) prefs = await PrefStore.getAll();
  if (!prefs.soundEnabled || !prefs.sfxEnabled) return;
  if (!initialized) await ensureInitialized();

  // 第1块：用 WebAudio 合成简短音效兜底（避免依赖音频文件）
  try {
    synthShort(name);
  } catch (e) { /* 静默失败 */ }
}

/* WebAudio 简短合成兜底 */
let audioCtx = null;
function getCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function synthShort(name) {
  const ctx = getCtx();
  const now = ctx.currentTime;
  const presets = {
    button_click:  { freq: 440, dur: 0.05, type: 'sine',     vol: 0.08 },
    module_switch: { freq: 220, dur: 0.3,  type: 'triangle', vol: 0.06, sweep: 110 },
    ignite:        { freq: 180, dur: 0.4,  type: 'sawtooth', vol: 0.05, sweep: 80 },
    bubble:        { freq: 660, dur: 0.08, type: 'sine',     vol: 0.05, sweep: 880 },
    level_pass:    { freq: 523, dur: 0.4,  type: 'triangle', vol: 0.08, arp: [523, 659, 784] },
    knock:         { freq: 300, dur: 0.06, type: 'square',   vol: 0.06, knock: true },
  };
  const p = presets[name] || presets.button_click;

  const playTone = (freq, start, dur, vol) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(freq, start);
    if (p.sweep) osc.frequency.exponentialRampToValueAtTime(p.sweep, start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur);
  };

  if (p.arp) {
    p.arp.forEach((f, i) => playTone(f, now + i * 0.08, 0.2, p.vol));
  } else if (p.knock) {
    playTone(p.freq, now, p.dur, p.vol);
    playTone(p.freq, now + 0.12, p.dur, p.vol);
  } else {
    playTone(p.freq, now, p.dur, p.vol);
  }
}

export function isSoundEnabled() {
  return prefs?.soundEnabled ?? false;
}
