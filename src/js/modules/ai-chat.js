/* ============================================================
   FlameLab · AI对话"伊林小导师"（第一展厅）
   对照提示词 4.1 第一展厅：AI对话
   - 左右分栏 30:70：左侧知识导航手风琴 + 右侧对话区
   - 玻璃态气泡 + KaTeX 化学方程式卡片
   - 知识库 TF-IDF 检索 + DeepSeek 流式 SSE 打字机
   - 追问建议标签 + 词云模式 + 对话存储
   - 伊林情绪联动（思考中/开心）
   ============================================================ */

import { loadKnowledge, searchKnowledge, streamDeepSeek, answerQuery } from '@/js/utils/ai-service.js';
import { renderChem, renderChemCard } from '@/js/utils/formula.js';
import { bus, EVT, ENV } from '@/js/config.js';
import { ChatStore, ProgressStore, WordCloudStore } from '@/js/utils/storage.js';
import { buildMascotAvatarSVG } from '@/js/mascot/mascot-view.js';
import { setState as setMascotState } from '@/js/mascot/mascot-controller.js';
import { playSfx } from '@/js/audio-manager.js';
import { randomPrompt } from '@/js/utils/greeting.js';

let knowledgeBase = null;
let chatHistory = [];      // {role, content}
let messagesEl = null;
let inputEl = null;
let sendBtn = null;
let isResponding = false;
let abortController = null;
let mode = 'chat';          // 'chat' | 'wordcloud'
let wordcloudWords = [];    // 词云收集的词

/* 知识导航主题分组 */
const TOPIC_ICONS = {
  '燃烧条件': '🔥',
  '化学变化': '⚗',
  '燃烧产物': '💨',
  '物质性质': '🔬',
  '生活应用': '💡',
};

/* ---------- UI 构建 ---------- */
function buildUI(root) {
  root.innerHTML = `
    <section class="fl-chat fl-enter">
      <!-- 左侧知识导航 -->
      <aside class="fl-chat__nav">
        <h2 class="fl-chat__nav-title">知识主题</h2>
        <div id="fl-chat-topics"></div>
        <hr class="fl-divider" style="margin: 16px 0;"/>
        <button class="fl-btn fl-btn--ghost" id="fl-chat-clear" style="width:100%;">清空对话</button>
      </aside>

      <!-- 右侧对话区 -->
      <div class="fl-chat__main">
        <div class="fl-chat__header">
          <div class="fl-chat__avatar" id="fl-chat-avatar"></div>
          <div class="fl-chat__header-info">
            <div class="fl-chat__header-name">伊林小导师</div>
            <div class="fl-chat__header-status">
              <span class="fl-chat__status-dot"></span>
              <span>在线 · 燃烧与化学变化</span>
            </div>
          </div>
        </div>

        <div class="fl-chat__messages" id="fl-chat-messages"></div>

        <div class="fl-chat__input-area">
          <div class="fl-chat__input-hint" id="fl-chat-hint">试试问：${randomPrompt()}</div>
          <div class="fl-chat__input-row">
            <button class="fl-chat__mode-btn" id="fl-chat-mode" title="切换词云模式">☁ 词云</button>
            <input class="fl-chat__input" id="fl-chat-input" type="text"
                   placeholder="问伊林任何关于燃烧的问题…" autocomplete="off"/>
            <button class="fl-chat__send-btn" id="fl-chat-send" aria-label="发送">↑</button>
          </div>
        </div>
      </div>
    </section>
  `;
}

/* ---------- 知识导航手风琴 ---------- */
function renderTopics() {
  const container = document.getElementById('fl-chat-topics');
  if (!container || !knowledgeBase) return;

  // 按类别分组
  const groups = {};
  knowledgeBase.forEach(item => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });

  container.innerHTML = Object.entries(groups).map(([cat, items], i) => `
    <div class="fl-chat__topic ${i === 0 ? 'is-open' : ''}">
      <button class="fl-chat__topic-header">
        <span class="fl-chat__topic-icon">${TOPIC_ICONS[cat] || '✦'}</span>
        <span>${cat}</span>
        <span class="fl-chat__topic-arrow">›</span>
      </button>
      <div class="fl-chat__questions">
        ${items.map(item => `
          <div class="fl-chat__question" data-q="${escapeAttr(item.question)}">${item.question}</div>
        `).join('')}
      </div>
    </div>
  `).join('');

  // 绑定手风琴展开
  container.querySelectorAll('.fl-chat__topic-header').forEach(header => {
    header.addEventListener('click', () => {
      header.parentElement.classList.toggle('is-open');
    });
  });

  // 绑定问题点击
  container.querySelectorAll('.fl-chat__question').forEach(q => {
    q.addEventListener('click', () => {
      const question = q.getAttribute('data-q');
      inputEl.value = question;
      sendMessage();
    });
  });
}

/* ---------- 渲染气泡内容（含化学式处理） ---------- */
function renderBubbleContent(text) {
  if (!text) return '';
  // 将 $...$ 或 $$...$$ 包裹的化学式用 KaTeX 渲染
  let html = escapeHtml(text);
  // 化学方程式：$...$ 包裹
  html = html.replace(/\$([^$]+)\$/g, (m, formula) => {
    // 尝试 mhchem 渲染（如果含 -> 等化学符号）
    if (/->|<->|<=>|v|\^|^[A-Z]/.test(formula)) {
      return renderChemCard(formula.trim());
    }
    return renderChemCard(formula.trim());
  });
  // 换行
  html = html.replace(/\n/g, '<br>');
  return html;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function escapeAttr(s) {
  return String(s).replace(/"/g, '&quot;');
}

/* ---------- 添加消息到界面 ---------- */
function appendMessage(role, content, opts = {}) {
  const msg = document.createElement('div');
  msg.className = `fl-chat__msg fl-chat__msg--${role === 'user' ? 'user' : 'ai'}`;

  const bubble = document.createElement('div');
  bubble.className = `fl-chat__bubble fl-chat__bubble--${role === 'user' ? 'user' : 'ai'}`;

  if (role === 'user') {
    bubble.textContent = content;
  } else {
    bubble.innerHTML = renderBubbleContent(content);
  }
  msg.appendChild(bubble);

  // 追问建议
  if (opts.suggestions && opts.suggestions.length) {
    const sugg = document.createElement('div');
    sugg.className = 'fl-chat__suggestions';
    opts.suggestions.forEach(q => {
      const tag = document.createElement('button');
      tag.className = 'fl-tag';
      tag.textContent = q;
      tag.addEventListener('click', () => {
        inputEl.value = q;
        sendMessage();
      });
      sugg.appendChild(tag);
    });
    msg.appendChild(sugg);
  }

  messagesEl.appendChild(msg);
  scrollToBottom();
  return { msg, bubble };
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

/* ---------- 思考中指示 ---------- */
function showThinking() {
  const t = document.createElement('div');
  t.className = 'fl-chat__thinking';
  t.id = 'fl-chat-thinking';
  t.innerHTML = `
    <span>伊林正在思考</span>
    <span class="fl-chat__thinking-dots"><span></span><span></span><span></span></span>
  `;
  messagesEl.appendChild(t);
  scrollToBottom();
}
function hideThinking() {
  document.getElementById('fl-chat-thinking')?.remove();
}

/* ---------- 发送消息 ---------- */
async function sendMessage() {
  const text = inputEl.value.trim();
  if (!text || isResponding) return;

  // 词云模式
  if (mode === 'wordcloud') {
    wordcloudWords.push(text);
    inputEl.value = '';
    updateWordcloudHint();
    if (wordcloudWords.length >= 10) {
      generateWordcloud();
    }
    return;
  }

  inputEl.value = '';
  isResponding = true;
  sendBtn.disabled = true;
  playSfx('button_click');

  // 用户消息
  appendMessage('user', text);
  chatHistory.push({ role: 'user', content: text });
  await ChatStore.add({ role: 'user', content: text });

  // 伊林思考中
  setMascotState('thinking');
  bus.emit(EVT.CHAT_SEND, { text });
  showThinking();

  abortController = new AbortController();

  // AI 回复气泡（先创建空的，流式填充）
  const { bubble } = appendMessage('assistant', '');
  let fullText = '';

  // 检索知识库获取追问建议
  const searchResult = searchKnowledge(text);

  await answerQuery(text, chatHistory.slice(0, -1), {
    onDelta: (chunk, full) => {
      hideThinking();
      fullText = full;
      bubble.innerHTML = renderBubbleContent(full) + '<span class="fl-chat__cursor"></span>';
      scrollToBottom();
    },
    onDone: async (finalText, aborted) => {
      hideThinking();
      isResponding = false;
      sendBtn.disabled = false;
      bubble.innerHTML = renderBubbleContent(finalText || fullText);

      if (!aborted && (finalText || fullText)) {
        chatHistory.push({ role: 'assistant', content: finalText || fullText });
        await ChatStore.add({ role: 'assistant', content: finalText || fullText });

        // 追问建议
        if (searchResult?.item?.related) {
          const related = searchResult.item.related
            .map(id => knowledgeBase.find(k => k.id === id))
            .filter(Boolean)
            .slice(0, 3)
            .map(k => k.question);
          if (related.length) {
            const msg = bubble.parentElement;
            const sugg = document.createElement('div');
            sugg.className = 'fl-chat__suggestions';
            related.forEach(q => {
              const tag = document.createElement('button');
              tag.className = 'fl-tag';
              tag.textContent = q;
              tag.addEventListener('click', () => { inputEl.value = q; sendMessage(); });
              sugg.appendChild(tag);
            });
            msg.appendChild(sugg);
          }
        }

        // 伊林恢复 + 进度
        setMascotState('idle');
        bus.emit(EVT.CHAT_RECEIVE);
        const progress = await ProgressStore.get();
        await ProgressStore.patch({
          chatQuestionsAsked: progress.chatQuestionsAsked + 1,
          lastKnowledgeId: searchResult?.item?.id || null,
          lastKnowledgeName: searchResult?.item?.category || '燃烧的奥秘',
        });
        if (progress.chatQuestionsAsked + 1 >= 5 && !progress.achievements.curious) {
          await ProgressStore.patch({ achievements: { curious: true } });
          bus.emit('mascot:hint', { text: '成就解锁：好奇提问者！🌟', duration: 3000 });
        }
        bus.emit(EVT.PROGRESS_UPDATE);
        setMascotState('happy', { duration: 1500 });
      }
    },
    onError: (err) => {
      hideThinking();
      isResponding = false;
      sendBtn.disabled = false;
      bubble.innerHTML = `<span style="color:var(--fl-error);">抱歉，连接出了一点问题：${escapeHtml(err.message)}</span>
        <br><span class="fl-text-aux">提示：请在 .env 配置 VITE_DEEPSEEK_API_KEY。本地知识库的问题仍可正常回答。</span>`;
      setMascotState('encourage', { duration: 2000 });
    },
    signal: abortController.signal,
  });
}

/* ---------- 词云模式 ---------- */
function toggleMode() {
  mode = mode === 'chat' ? 'wordcloud' : 'chat';
  const btn = document.getElementById('fl-chat-mode');
  const hint = document.getElementById('fl-chat-hint');
  btn.classList.toggle('is-active', mode === 'wordcloud');

  if (mode === 'wordcloud') {
    hint.innerHTML = '<span class="fl-chat__wordcloud-hint" style="display:block;">☁ 词云模式：输入的猜想会被收集，满10条生成词云图。</span>';
    inputEl.placeholder = '写下你的猜想…';
    wordcloudWords = [];
  } else {
    hint.textContent = '试试问：' + randomPrompt();
    inputEl.placeholder = '问伊林任何关于燃烧的问题…';
  }
}

function updateWordcloudHint() {
  const hint = document.getElementById('fl-chat-hint');
  hint.innerHTML = `<span class="fl-chat__wordcloud-hint" style="display:block;">☁ 已收集 ${wordcloudWords.length}/10 条猜想，继续输入…</span>`;
}

async function generateWordcloud() {
  const WordCloud = (await import('wordcloud')).default;
  const container = document.createElement('div');
  container.className = 'fl-chat__wordcloud-container';
  const canvas = document.createElement('canvas');
  canvas.id = 'fl-wordcloud-canvas';
  canvas.width = 800;
  canvas.height = 400;
  container.appendChild(canvas);

  // 统计词频
  const freq = {};
  wordcloudWords.forEach(w => {
    w.split('').forEach(c => {
      if (c.trim()) freq[c] = (freq[c] || 0) + 1;
    });
    freq[w] = (freq[w] || 0) + 2;
  });
  const list = Object.entries(freq).map(([word, count]) => [word, count]);

  const msg = document.createElement('div');
  msg.className = 'fl-chat__msg fl-chat__msg--ai';
  msg.appendChild(container);
  messagesEl.appendChild(msg);

  // 琥珀金→实验室蓝渐变色板
  const colors = ['#f0c27f', '#d4a574', '#a3c4f3', '#6c8ebf', '#5e9e8b'];
  WordCloud(canvas, {
    list,
    fontFamily: 'Noto Sans SC, sans-serif',
    color: (word, weight) => colors[Math.floor(Math.random() * colors.length)],
    backgroundColor: 'transparent',
    weightFactor: function (size) { return Math.max(14, size * 8); },
    rotateRatio: 0.3,
    shuffle: true,
  });

  // 保存按钮
  const saveBtn = document.createElement('button');
  saveBtn.className = 'fl-btn fl-btn--primary';
  saveBtn.textContent = '💾 保存词云';
  saveBtn.style.marginTop = '12px';
  saveBtn.addEventListener('click', async () => {
    const html2canvas = (await import('html2canvas')).default;
    const dataUrl = canvas.toDataURL('image/png');
    await WordCloudStore.add(dataUrl, wordcloudWords);
    bus.emit('mascot:hint', { text: '词云已保存到个人中心～', duration: 2500 });
    playSfx('level_pass');
  });
  container.appendChild(saveBtn);

  scrollToBottom();
  wordcloudWords = [];
  toggleMode(); // 回到对话模式
}

/* ---------- 加载历史对话 ---------- */
async function loadHistory() {
  const history = await ChatStore.getAll();
  if (!history.length) {
    // 欢迎语
    appendMessage('assistant', '你好呀！我是伊林小导师 🔥\n\n欢迎来到火焰实验室。我可以回答你关于燃烧和化学变化的任何问题——比如"木柴燃烧后物质去哪了？""为什么二氧化碳能灭火？"\n\n左边是知识主题，点开就能看到推荐问题。或者直接在下面输入你想问的吧！');
    return;
  }
  history.forEach(h => appendMessage(h.role, h.content));
}

/* ---------- 模块挂载 ---------- */
export async function mount(container) {
  knowledgeBase = await loadKnowledge();
  buildUI(container);
  messagesEl = document.getElementById('fl-chat-messages');
  inputEl = document.getElementById('fl-chat-input');
  sendBtn = document.getElementById('fl-chat-send');

  // 伊林头像
  const avatarSlot = document.getElementById('fl-chat-avatar');
  const { svg } = buildMascotAvatarSVG();
  avatarSlot.appendChild(svg);

  renderTopics();
  await loadHistory();

  // 事件绑定
  sendBtn.addEventListener('click', sendMessage);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  document.getElementById('fl-chat-mode').addEventListener('click', toggleMode);
  document.getElementById('fl-chat-clear').addEventListener('click', async () => {
    if (confirm('确定清空所有对话记录吗？')) {
      await ChatStore.clearAll();
      chatHistory = [];
      messagesEl.innerHTML = '';
      loadHistory();
    }
  });

  // 设置模块环境音
  import('@/js/ambient-sound.js').then(m => m.setModuleAmbience?.('chat'));

  return {
    unmount() {
      if (abortController) abortController.abort();
    }
  };
}
