/* ============================================================
   FlameLab · 个人中心 / 进度面板（侧边抽屉）
   对照提示词 4.6 个人中心
   第1块：抽屉打开/关闭 + 基础占位结构
   第4块：完整 SVG 环形进度 + 数据卡 + 成就 + 错题本 + 词云 + 相册 + 声音设置
   ============================================================ */

import { ProgressStore, PrefStore, WrongBookStore, WordCloudStore, AlbumStore } from '@/js/utils/storage.js';
import { bus, EVT } from '@/js/config.js';
import { navigate } from '@/js/router.js';

let drawer = null;
let isOpen = false;

export function initProgressPanel() {
  drawer = document.getElementById('fl-profile-drawer');
  const btn = document.getElementById('fl-profile-btn');
  if (!drawer || !btn) return;

  btn.addEventListener('click', () => toggle());

  // 点击抽屉外关闭
  document.addEventListener('click', (e) => {
    if (!isOpen) return;
    if (drawer.contains(e.target) || btn.contains(e.target)) return;
    close();
  });

  // ESC 关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) close();
  });

  render();
  // 进度更新时刷新
  bus.on(EVT.PROGRESS_UPDATE, () => { if (isOpen) render(); });
}

export function open() {
  if (!drawer) return;
  render();
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  isOpen = true;
}

export function close() {
  if (!drawer) return;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  isOpen = false;
}

export function toggle() {
  isOpen ? close() : open();
}

async function render() {
  if (!drawer) return;
  const p = await ProgressStore.get();
  const prefs = await PrefStore.getAll();
  const wrongItems = await WrongBookStore.getAll();
  const wordclouds = await WordCloudStore.getAll();
  const album = await AlbumStore.getAll();

  // 总体完成度（粗略计算）
  const total =
    (p.quizPassed.primary ? 1 : 0) +
    (p.quizPassed.junior ? 1 : 0) +
    (p.quizPassed.advanced ? 1 : 0) +
    (p.graduationDone ? 1 : 0);
  const pct = Math.round(
    (Math.min(p.chatQuestionsAsked, 5) / 5) * 25 +
    (Math.min(p.moleculesWatched, 3) / 3) * 25 +
    (Math.min(p.experimentsDone, 2) / 2) * 25 +
    (total / 4) * 25
  );

  drawer.innerHTML = `
    <div class="fl-profile">
      <div class="fl-profile__header">
        <h2 class="fl-h-card">个人中心</h2>
        <button class="fl-icon-btn" id="fl-profile-close" aria-label="关闭">✕</button>
      </div>

      <div style="text-align:center;">
        <div class="fl-profile__ring">
          ${renderRing(pct)}
        </div>
        <p class="fl-text-aux" style="margin-top:8px;">总体完成度</p>
      </div>

      <div class="fl-profile__grid">
        <div class="fl-profile__stat">
          <div class="fl-profile__stat-num">${p.chatQuestionsAsked}</div>
          <div class="fl-profile__stat-label">已探索问题</div>
        </div>
        <div class="fl-profile__stat">
          <div class="fl-profile__stat-num">${p.moleculesWatched}</div>
          <div class="fl-profile__stat-label">已观看反应</div>
        </div>
        <div class="fl-profile__stat">
          <div class="fl-profile__stat-num">${p.experimentsDone}</div>
          <div class="fl-profile__stat-label">已完成实验</div>
        </div>
        <div class="fl-profile__stat">
          <div class="fl-profile__stat-num">${total}/3</div>
          <div class="fl-profile__stat-label">通关数</div>
        </div>
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">成就徽章</h3>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; text-align:center;">
          ${renderBadge('好奇提问者', p.achievements.curious)}
          ${renderBadge('分子观察者', p.achievements.observer)}
          ${renderBadge('实验能手', p.achievements.experimenter)}
          ${renderBadge('知识挑战者', p.achievements.challenger)}
          ${renderBadge('毕业生', p.achievements.graduate)}
        </div>
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">声音设置</h3>
        <label class="fl-text-body" style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <span>启用声音</span>
          <span class="fl-switch">
            <input type="checkbox" id="fl-pref-sound" ${prefs.soundEnabled ? 'checked' : ''}/>
            <span class="fl-switch__slider"></span>
          </span>
        </label>
        <label class="fl-text-body" style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <span>环境音</span>
          <span class="fl-switch">
            <input type="checkbox" id="fl-pref-ambient" ${prefs.ambientEnabled ? 'checked' : ''}/>
            <span class="fl-switch__slider"></span>
          </span>
        </label>
        <label class="fl-text-body" style="display:flex; align-items:center; justify-content:space-between;">
          <span>操作音效</span>
          <span class="fl-switch">
            <input type="checkbox" id="fl-pref-sfx" ${prefs.sfxEnabled ? 'checked' : ''}/>
            <span class="fl-switch__slider"></span>
          </span>
        </label>
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">错题本 (${wrongItems.length})</h3>
        ${wrongItems.length === 0
          ? '<p class="fl-text-aux">还没有错题，继续保持！</p>'
          : `<div style="display:flex; flex-direction:column; gap:8px; max-height:240px; overflow-y:auto;">
              ${wrongItems.slice(0, 10).map(w => `
                <details style="padding:10px; background:var(--fl-bg-glass); border:1px solid var(--fl-border); border-radius:8px;">
                  <summary style="cursor:pointer; font-size:13px; color:var(--fl-text-primary);">${escapeHtml(w.question)}</summary>
                  <div style="margin-top:8px; font-size:12px; line-height:1.7;">
                    <div style="color:var(--fl-error);">你的答案：${escapeHtml(String(w.userAnswer))}</div>
                    <div style="color:var(--fl-success);">正确答案：${escapeHtml(String(w.correctAnswer))}</div>
                    <div style="color:var(--fl-text-secondary); margin-top:6px;">${escapeHtml(w.explanation || '')}</div>
                  </div>
                </details>
              `).join('')}
            </div>`}
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">词云收藏 (${wordclouds.length})</h3>
        ${wordclouds.length === 0
          ? '<p class="fl-text-aux">在对话模块切换词云模式，收集猜想生成词云。</p>'
          : `<div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px;">
              ${wordclouds.slice(0, 6).map(w => `
                <img src="${w.dataUrl}" style="width:100%; border-radius:8px; border:1px solid var(--fl-border); cursor:pointer;" onclick="window.open('${w.dataUrl}')"/>
              `).join('')}
            </div>`}
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">截图相册 (${album.length})</h3>
        ${album.length === 0
          ? '<p class="fl-text-aux">在3D分子模块点击"截图保存"按钮。</p>'
          : `<div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px;">
              ${album.slice(0, 6).map(a => `
                <img src="${a.dataUrl}" style="width:100%; border-radius:8px; border:1px solid var(--fl-border); cursor:pointer;" onclick="window.open('${a.dataUrl}')" alt="${escapeHtml(a.label || '截图')}"/>
              `).join('')}
            </div>`}
      </div>

      <hr class="fl-divider"/>

      <div>
        <h3 class="fl-h-card" style="font-size:18px; margin-bottom:12px;">其他</h3>
        <button class="fl-btn fl-btn--ghost" id="fl-replay-intro" style="width:100%; margin-bottom:8px;">重播开场动画</button>
        <button class="fl-btn fl-btn--ghost" id="fl-reset-progress" style="width:100%; color:var(--fl-error);">重置所有进度</button>
      </div>

      <p class="fl-text-aux" style="text-align:center; margin-top:16px;">FlameLab · 探索者档案</p>
    </div>
  `;

  // 绑定关闭与偏好切换
  drawer.querySelector('#fl-profile-close')?.addEventListener('click', close);
  drawer.querySelector('#fl-pref-sound')?.addEventListener('change', async (e) => {
    await PrefStore.patch({ soundEnabled: e.target.checked });
    bus.emit(EVT.SOUND_TOGGLE, { enabled: e.target.checked });
  });
  drawer.querySelector('#fl-pref-ambient')?.addEventListener('change', (e) => {
    PrefStore.patch({ ambientEnabled: e.target.checked });
  });
  drawer.querySelector('#fl-pref-sfx')?.addEventListener('change', (e) => {
    PrefStore.patch({ sfxEnabled: e.target.checked });
  });

  // 重播开场
  drawer.querySelector('#fl-replay-intro')?.addEventListener('click', async () => {
    close();
    const { replayIntro } = await import('@/js/modules/hero-scene.js');
    replayIntro?.();
  });

  // 重置进度
  drawer.querySelector('#fl-reset-progress')?.addEventListener('click', async () => {
    if (confirm('确定重置所有学习进度吗？此操作不可恢复。')) {
      await ProgressStore.reset();
      bus.emit(EVT.PROGRESS_UPDATE);
      render();
    }
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

/* SVG 环形进度图 */
function renderRing(pct) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  return `
    <svg viewBox="0 0 180 180" width="180" height="180">
      <circle cx="90" cy="90" r="${r}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="10"/>
      <circle cx="90" cy="90" r="${r}" fill="none"
              stroke="url(#fl-ring-grad)" stroke-width="10" stroke-linecap="round"
              stroke-dasharray="${c}" stroke-dashoffset="${offset}"
              transform="rotate(-90 90 90)"
              style="transition: stroke-dashoffset 1s var(--fl-ease-out);"/>
      <defs>
        <linearGradient id="fl-ring-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f0c27f"/>
          <stop offset="100%" stop-color="#d4a574"/>
        </linearGradient>
      </defs>
      <text x="90" y="98" text-anchor="middle" font-family="var(--fl-font-mono)"
            font-size="34" font-weight="700" fill="#f0c27f">${pct}%</text>
    </svg>
  `;
}

function renderBadge(label, earned) {
  const color = earned ? '#f0c27f' : '#4a4650';
  const bg = earned ? 'rgba(212,165,116,0.1)' : 'rgba(255,255,255,0.02)';
  return `
    <div style="padding:10px 6px; border-radius:12px; background:${bg}; border:1px solid ${earned ? 'rgba(212,165,116,0.3)' : 'rgba(255,255,255,0.05)'};">
      <svg viewBox="0 0 40 40" width="36" height="36" style="margin:0 auto;">
        <circle cx="20" cy="20" r="16" fill="none" stroke="${color}" stroke-width="2"/>
        <text x="20" y="26" text-anchor="middle" font-size="16" fill="${color}">${earned ? '★' : '🔒'}</text>
      </svg>
      <div class="fl-text-aux" style="font-size:11px; margin-top:6px; color:${earned ? 'var(--fl-text-primary)' : 'var(--fl-text-disabled)'};">${label}</div>
    </div>
  `;
}
