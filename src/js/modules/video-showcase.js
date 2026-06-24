/* ============================================================
   FlameLab · 视频课堂（沉浸式单视频展示）
   全屏视频为主 + 底部悬浮控制栏 + 标题自动淡出
   ============================================================ */

import { playSfx } from '@/js/audio-manager.js';

export async function mount(container) {
  container.innerHTML = `
    <section class="fl-video-showcase">
      <!-- 视频 -->
      <div class="fl-video-bg">
        <video id="fl-video" class="fl-video"
          src="/src/video/video.mp4"
          loop muted playsinline preload="metadata"
        ></video>
        <div class="fl-video-overlay"></div>
      </div>

      <!-- 标题（2秒后自动淡出） -->
      <div class="fl-video-hero" id="fl-video-hero">
        <p class="fl-video-hero__label fl-enter">FlameLab Documentary</p>
        <h1 class="fl-video-hero__title fl-enter fl-enter--delay-1">化学探索之旅</h1>
        <p class="fl-video-hero__subtitle fl-enter fl-enter--delay-2">火焰实验室 · 化学科普动画</p>
      </div>

      <!-- 底部悬浮控制栏 -->
      <div class="fl-video-controls" id="fl-video-controls">
        <div class="fl-video-controls__row">
          <button class="fl-video-ctrl-btn" id="fl-v-play" aria-label="播放">
            <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>
          </button>
          <div class="fl-video-progress-track" id="fl-v-track">
            <div class="fl-video-progress-fill" id="fl-v-fill"></div>
          </div>
          <span class="fl-video-time" id="fl-v-time">0:00 / 0:00</span>
          <button class="fl-video-ctrl-icon" id="fl-v-mute" aria-label="静音">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z"/>
              <path id="fl-v-mute-icon" d="M15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14"/>
            </svg>
          </button>
          <button class="fl-video-ctrl-icon" id="fl-v-fullscreen" aria-label="全屏">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3"/>
            </svg>
          </button>
        </div>
      </div>

      <!-- 底部信息栏 -->
      <div class="fl-video-info fl-enter fl-enter--delay-3">
        <div class="fl-video-info__content">
          <div class="fl-video-info__text">
            <h3 class="fl-h-card">关于这部动画</h3>
            <p class="fl-text-aux" style="margin-top:8px;">
              跟随火焰实验室的脚步，探索燃烧与物质变化的奥秘——
              从木柴燃烧的微观世界到二氧化碳灭火的科学原理，
              用视觉化的方式呈现看不见的化学反应。
            </p>
          </div>
          <div class="fl-video-info__meta">
            <span class="fl-tag fl-tag--success">科普教育</span>
            <span class="fl-tag" style="background:var(--fl-blue-soft);color:var(--fl-blue);border-color:var(--fl-blue);">火焰实验室</span>
          </div>
        </div>
      </div>
    </section>
  `;

  const video = document.getElementById('fl-video');
  const hero = document.getElementById('fl-video-hero');
  const playBtn = document.getElementById('fl-v-play');
  const track = document.getElementById('fl-v-track');
  const fill = document.getElementById('fl-v-fill');
  const timeEl = document.getElementById('fl-v-time');
  const muteBtn = document.getElementById('fl-v-mute');
  const muteIcon = document.getElementById('fl-v-mute-icon');
  const fsBtn = document.getElementById('fl-v-fullscreen');

  let isPlaying = false;
  let isMuted = true;

  // 标题 2.5 秒后自动淡出
  setTimeout(() => hero?.classList.add('is-hidden'), 2500);

  // 播放/暂停
  function togglePlay() {
    if (isPlaying) {
      video.pause();
      playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
      isPlaying = false;
    } else {
      video.play().catch(() => {});
      playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16"/><rect x="14" y="4" width="5" height="16"/></svg>';
      isPlaying = true;
    }
    playSfx('button_click');
  }
  playBtn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);

  // 进度条
  video.addEventListener('timeupdate', () => {
    if (video.duration) {
      fill.style.width = (video.currentTime / video.duration * 100) + '%';
      timeEl.textContent = fmt(video.currentTime) + ' / ' + fmt(video.duration);
    }
  });
  track.addEventListener('click', (e) => {
    const rect = track.getBoundingClientRect();
    video.currentTime = (e.clientX - rect.left) / rect.width * video.duration;
  });

  // 静音切换
  muteBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    video.muted = isMuted;
    muteIcon.setAttribute('d', isMuted
      ? 'M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07M19.07 4.93a10 10 0 010 14.14'
      : 'M11 5L6 9H2v6h4l5 4V5zM19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07');
  });

  // 全屏
  fsBtn.addEventListener('click', () => {
    const el = container.querySelector('.fl-video-showcase');
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      el.requestFullscreen().catch(() => {});
    }
  });

  // 视频结束重置
  video.addEventListener('ended', () => {
    isPlaying = false;
    playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
  });

  function fmt(s) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return m + ':' + String(sec).padStart(2, '0');
  }

  return {
    unmount() {
      video.pause();
      video.src = '';
      if (document.fullscreenElement) document.exitFullscreen();
    }
  };
}
