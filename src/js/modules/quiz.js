/* ============================================================
   FlameLab · 自适应测评（第四展厅）
   对照提示词 4.4 第四展厅：自适应测评
   - 闯关地图（基础/进阶/挑战三站 SVG 路径）
   - 答题卡（选择/填空/方程式题）
   - 自适应算法（连对3题升级、连错2题引导复习）
   - 即时判分（答对翡翠绿+confetti+翻牌，答错温和摇晃+安慰语）
   - 错题本 + 通关庆祝 + 解锁毕业
   ============================================================ */

import { renderChem } from '@/js/utils/formula.js';
import { bus, EVT } from '@/js/config.js';
import { playSfx } from '@/js/audio-manager.js';
import { ProgressStore, QuizStore, WrongBookStore } from '@/js/utils/storage.js';
import { setState as setMascotState } from '@/js/mascot/mascot-controller.js';
import { navigate } from '@/js/router.js';

let quizData = null;
let rootEl = null;
let currentLevel = 'primary';
let questions = [];        // 当前关卡的题目（抽10题）
let currentIdx = 0;
let correctCount = 0;
let streak = 0;            // 连续答对
let wrongStreak = 0;       // 连续答错
let answered = false;      // 当前题是否已答

const LEVEL_NAMES = { primary: '基础站', junior: '进阶站', advanced: '挑战站' };
const LEVEL_ICONS = { primary: '★', junior: '★★', advanced: '★★★' };
const QUIZ_PER_ROUND = 10;
const PASS_THRESHOLD = 0.7;

/* ---------- 加载题库 ---------- */
async function loadQuizData() {
  if (quizData) return quizData;
  const res = await fetch('/src/assets/data/quiz.json');
  quizData = await res.json();
  return quizData;
}

/* ---------- UI 构建 ---------- */
function buildUI(root) {
  root.innerHTML = `
    <section class="fl-quiz fl-enter">
      <div class="fl-quiz__header">
        <h1 class="fl-h-module">知识挑战</h1>
        <p class="fl-text-aux">走出展馆前的挑战区——不是考试，而是游戏化的闯关</p>
      </div>

      <div class="fl-quiz__map" id="fl-quiz-map">
        <div class="fl-quiz__map-path"></div>
        <div class="fl-quiz__map-path-fill" id="fl-quiz-path-fill"></div>
        <div class="fl-quiz__station" data-level="primary">
          <div class="fl-quiz__station-node">★</div>
          <div class="fl-quiz__station-name">基础站</div>
          <div class="fl-quiz__station-score" id="fl-quiz-score-primary">—</div>
        </div>
        <div class="fl-quiz__station" data-level="junior">
          <div class="fl-quiz__station-node">★★</div>
          <div class="fl-quiz__station-name">进阶站</div>
          <div class="fl-quiz__station-score" id="fl-quiz-score-junior">—</div>
        </div>
        <div class="fl-quiz__station" data-level="advanced">
          <div class="fl-quiz__station-node">★★★</div>
          <div class="fl-quiz__station-name">挑战站</div>
          <div class="fl-quiz__station-score" id="fl-quiz-score-advanced">—</div>
        </div>
      </div>

      <div class="fl-quiz__card" id="fl-quiz-card">
        <div class="fl-quiz__empty" id="fl-quiz-empty">
          <p style="font-size:48px;margin-bottom:16px;">🏆</p>
          <p>选择一个关卡开始挑战</p>
          <p class="fl-text-aux" style="margin-top:8px;">每关10题，答对7题即通关。三关全通触发毕业时刻。</p>
        </div>
      </div>
    </section>

    <div class="fl-quiz__dialog" id="fl-quiz-dialog">
      <div class="fl-quiz__dialog-title" id="fl-quiz-dialog-title"></div>
      <div class="fl-quiz__dialog-text" id="fl-quiz-dialog-text"></div>
      <div id="fl-quiz-dialog-actions"></div>
    </div>

    <div class="fl-quiz__celebrate" id="fl-quiz-celebrate">
      <div class="fl-quiz__celebrate-text" id="fl-quiz-celebrate-text"></div>
    </div>
  `;
}

/* ---------- 更新闯关地图 ---------- */
async function updateMap() {
  const progress = await ProgressStore.get();
  const levels = ['primary', 'junior', 'advanced'];
  let passedCount = 0;
  levels.forEach(level => {
    const station = document.querySelector(`.fl-quiz__station[data-level="${level}"]`);
    const scoreEl = document.getElementById(`fl-quiz-score-${level}`);
    const passed = progress.quizPassed[level];
    if (passed) passedCount++;
    station.classList.toggle('is-passed', passed);
    station.classList.toggle('is-current', level === currentLevel && !passed);
    // 锁定逻辑：进阶站需基础站通过，挑战站需进阶站通过
    const locked = (level === 'junior' && !progress.quizPassed.primary) ||
                   (level === 'advanced' && !progress.quizPassed.junior);
    station.classList.toggle('is-locked', locked);
    scoreEl.textContent = passed ? `${progress.quizBestScore[level]}/10` : (locked ? '🔒' : '—');
  });
  // 路径填充
  document.getElementById('fl-quiz-path-fill').style.width = (passedCount / 3 * 70) + '%';
}

/* ---------- 开始一关 ---------- */
async function startLevel(level) {
  const progress = await ProgressStore.get();
  if (progress.quizPassed[level]) {
    showDialog('已通关', `${LEVEL_NAMES[level]}你已经通关啦，去挑战下一关或回错题本复习吧。`, [
      { text: '好的', action: closeDialog }
    ]);
    return;
  }
  // 锁定检查
  if (level === 'junior' && !progress.quizPassed.primary) {
    showDialog('关卡未解锁', '先通过基础站，才能挑战进阶站哦。', [{ text: '知道了', action: closeDialog }]);
    return;
  }
  if (level === 'advanced' && !progress.quizPassed.junior) {
    showDialog('关卡未解锁', '先通过进阶站，才能挑战挑战站哦。', [{ text: '知道了', action: closeDialog }]);
    return;
  }

  currentLevel = level;
  await updateMap();

  // 随机抽10题
  const allQuestions = quizData.levels[level].questions;
  questions = shuffle([...allQuestions]).slice(0, Math.min(QUIZ_PER_ROUND, allQuestions.length));
  currentIdx = 0;
  correctCount = 0;
  streak = 0;
  wrongStreak = 0;
  renderQuestion();
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ---------- 渲染题目 ---------- */
function renderQuestion() {
  answered = false;
  const q = questions[currentIdx];
  const card = document.getElementById('fl-quiz-card');
  card.className = 'fl-quiz__card';

  let optionsHtml = '';
  if (q.type === 'choice') {
    const labels = ['A', 'B', 'C', 'D'];
    optionsHtml = q.options.map((opt, i) => `
      <button class="fl-quiz__option" data-idx="${i}">
        <span class="fl-quiz__option-label">${labels[i]}</span>
        <span>${renderInlineFormula(opt)}</span>
      </button>
    `).join('');
  } else if (q.type === 'fill') {
    optionsHtml = `
      <div style="margin:16px 0;">
        <input class="fl-quiz__fill-input" id="fl-quiz-fill-answer" type="text" placeholder="输入答案…" autocomplete="off"/>
      </div>
    `;
  } else if (q.type === 'equation') {
    optionsHtml = `
      <div style="margin:16px 0;">
        <input class="fl-quiz__fill-input" id="fl-quiz-eq-answer" style="width:280px;" type="text" placeholder="如：2C + O2 -> 2CO" autocomplete="off"/>
      </div>
      <div class="fl-quiz__equation-toolbar">
        ${['C','O','H','N','2','3','4','->','v','^'].map(s =>
          `<button class="fl-quiz__eq-btn" data-insert="${s}">${s}</button>`
        ).join('')}
      </div>
    `;
  }

  card.innerHTML = `
    <div class="fl-quiz__progress">
      <span>${LEVEL_NAMES[currentLevel]} · 第 <span class="fl-quiz__progress-num">${currentIdx + 1}</span> / ${questions.length} 题</span>
      <span>已答对 <span class="fl-quiz__progress-num">${correctCount}</span> 题</span>
    </div>
    <div class="fl-quiz__question">${renderInlineFormula(q.question)}</div>
    <div id="fl-quiz-options">${optionsHtml}</div>
    <div class="fl-quiz__explanation" id="fl-quiz-explanation">
      <div class="fl-quiz__explanation-label">💡 解析</div>
      <div id="fl-quiz-explanation-text"></div>
    </div>
    <div class="fl-quiz__actions" id="fl-quiz-actions"></div>
  `;

  bindQuestionEvents(q);
}

function renderInlineFormula(text) {
  if (!text) return '';
  let html = String(text);
  // 下标数字转 KaTeX
  html = html.replace(/([A-Za-z)])(\d+)/g, (m, letter, num) => {
    return renderChem(letter + '_' + num);
  });
  return html;
}

function bindQuestionEvents(q) {
  if (q.type === 'choice') {
    document.querySelectorAll('.fl-quiz__option').forEach(opt => {
      opt.addEventListener('click', () => {
        if (answered) return;
        const idx = parseInt(opt.dataset.idx);
        submitAnswer(q, String.fromCharCode(65 + idx), opt);
      });
    });
  } else {
    // 方程式工具栏插入
    document.querySelectorAll('.fl-quiz__eq-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('fl-quiz-eq-answer');
        if (input) {
          input.value += btn.dataset.insert;
          input.focus();
        }
      });
    });
    // 提交按钮
    document.getElementById('fl-quiz-actions').innerHTML = `
      <button class="fl-btn fl-btn--primary" id="fl-quiz-submit">提交答案</button>
    `;
    document.getElementById('fl-quiz-submit').addEventListener('click', () => {
      if (answered) return;
      const inputId = q.type === 'fill' ? 'fl-quiz-fill-answer' : 'fl-quiz-eq-answer';
      const val = document.getElementById(inputId).value.trim();
      submitAnswer(q, val, null);
    });
    // 回车提交
    const input = document.getElementById(q.type === 'fill' ? 'fl-quiz-fill-answer' : 'fl-quiz-eq-answer');
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') document.getElementById('fl-quiz-submit').click();
    });
    input?.focus();
  }
}

/* ---------- 提交答案与判分 ---------- */
async function submitAnswer(q, userAnswer, clickedOption) {
  answered = true;
  const card = document.getElementById('fl-quiz-card');
  const isCorrect = checkAnswer(q, userAnswer);

  if (isCorrect) {
    correctCount++;
    streak++;
    wrongStreak = 0;
    card.classList.add('is-correct');
    if (clickedOption) clickedOption.classList.add('fl-quiz__option--correct');
    playSfx('level_pass');
    bus.emit(EVT.QUIZ_CORRECT);
    // confetti
    spawnConfetti();
    setMascotState('happy', { duration: 2000 });
  } else {
    streak = 0;
    wrongStreak++;
    card.classList.add('is-wrong', 'fl-shake');
    setTimeout(() => card.classList.remove('fl-shake'), 500);
    if (clickedOption) clickedOption.classList.add('fl-quiz__option--wrong');
    // 标出正确答案
    if (q.type === 'choice') {
      const correctIdx = q.answer.charCodeAt(0) - 65;
      const correctOpt = document.querySelector(`.fl-quiz__option[data-idx="${correctIdx}"]`);
      correctOpt?.classList.add('fl-quiz__option--correct');
    }
    playSfx('knock');
    bus.emit(EVT.QUIZ_WRONG);
    setMascotState('encourage', { duration: 2500 });
    // 加入错题本
    await WrongBookStore.add({
      level: currentLevel,
      question: q.question,
      userAnswer,
      correctAnswer: q.answer,
      explanation: q.explanation,
    });
  }

  // 显示解析
  document.getElementById('fl-quiz-explanation-text').innerHTML = renderInlineFormula(q.explanation);
  document.getElementById('fl-quiz-explanation').classList.add('is-visible');

  // 操作按钮
  document.getElementById('fl-quiz-actions').innerHTML = `
    <button class="fl-btn fl-btn--ghost" id="fl-quiz-ai-explain">🤖 AI讲解</button>
    <button class="fl-btn fl-btn--primary" id="fl-quiz-next">${currentIdx + 1 < questions.length ? '下一题 →' : '查看结果'}</button>
  `;
  document.getElementById('fl-quiz-next').addEventListener('click', nextQuestion);
  document.getElementById('fl-quiz-ai-explain').addEventListener('click', () => {
    showExplainPanel(q, userAnswer);
  });

  // 自适应：连对3题 / 连错2题
  if (streak === 3) {
    streak = 0;
    setTimeout(() => showAdaptiveDialog('up'), 500);
  } else if (wrongStreak === 2) {
    wrongStreak = 0;
    setTimeout(() => showAdaptiveDialog('review'), 500);
  }
}

function checkAnswer(q, userAnswer) {
  if (q.type === 'choice') {
    return userAnswer.toUpperCase() === q.answer.toUpperCase();
  }
  // 填空/方程式：去除空格、统一大小写、统一符号
  const normalize = (s) => s.replace(/\s+/g, '').toLowerCase()
    .replace(/→/g, '->').replace(/=/g, '->').replace(/↓/g, 'v').replace(/↑/g, '^');
  return normalize(userAnswer) === normalize(q.answer);
}

function nextQuestion() {
  currentIdx++;
  if (currentIdx >= questions.length) {
    finishLevel();
  } else {
    renderQuestion();
  }
}

/* ---------- 自适应对话框 ---------- */
function showAdaptiveDialog(type) {
  if (type === 'up') {
    showDialog('势头很好！', '连续答对3题，要不要挑战更高难度？', [
      { text: '继续当前', action: closeDialog },
      { text: '挑战更高', action: () => {
        closeDialog();
        const next = currentLevel === 'primary' ? 'junior' : 'advanced';
        const progress = ProgressStore.get().then(p => {
          if ((next === 'junior' && p.quizPassed.primary) || (next === 'advanced' && p.quizPassed.junior)) {
            startLevel(next);
          } else {
            showDialog('提示', '更高难度还未解锁，先完成当前关卡吧。', [{ text: '好的', action: closeDialog }]);
          }
        });
      }}
    ]);
  } else {
    showDialog('要不要先复习一下？', '连续答错2题，去和伊林聊聊这个知识点可能有帮助。', [
      { text: '继续答题', action: closeDialog },
      { text: '去找伊林', action: () => { closeDialog(); navigate('/chat'); } }
    ]);
  }
}

function showDialog(title, text, actions) {
  document.getElementById('fl-quiz-dialog-title').textContent = title;
  document.getElementById('fl-quiz-dialog-text').textContent = text;
  const actionsEl = document.getElementById('fl-quiz-dialog-actions');
  actionsEl.innerHTML = actions.map((a, i) =>
    `<button class="fl-btn ${i === actions.length - 1 ? 'fl-btn--primary' : 'fl-btn--ghost'}" data-i="${i}">${a.text}</button>`
  ).join(' ');
  actionsEl.querySelectorAll('button').forEach((btn, i) => {
    btn.addEventListener('click', actions[i].action);
  });
  document.getElementById('fl-quiz-dialog').classList.add('is-visible');
}
function closeDialog() {
  document.getElementById('fl-quiz-dialog').classList.remove('is-visible');
}

/* ---------- 通关 ---------- */
async function finishLevel() {
  const passed = correctCount / questions.length >= PASS_THRESHOLD;
  const progress = await ProgressStore.get();
  const bestScore = Math.max(progress.quizBestScore[currentLevel] || 0, correctCount);

  await ProgressStore.patch({
    quizBestScore: { [currentLevel]: bestScore },
  });

  if (passed) {
    await ProgressStore.patch({
      quizPassed: { [currentLevel]: true },
    });
    if (!progress.achievements.challenger) {
      await ProgressStore.patch({ achievements: { challenger: true } });
    }
    await celebrate();
    await updateMap();

    // 检查是否三关全通 → 触发毕业
    const updated = await ProgressStore.get();
    if (updated.quizPassed.primary && updated.quizPassed.junior && updated.quizPassed.advanced) {
      bus.emit(EVT.QUIZ_PASS);
      setTimeout(() => {
        import('@/js/modules/graduation.js').then(m => m.startGraduation?.());
      }, 2000);
    }
  } else {
    showDialog('再接再厉', `这次答对了 ${correctCount}/${questions.length} 题，差一点点就通关了。错题已收录到错题本，复习后可以再战！`, [
      { text: '再试一次', action: () => { closeDialog(); startLevel(currentLevel); } },
      { text: '回错题本', action: () => { closeDialog(); document.getElementById('fl-profile-btn').click(); } }
    ]);
  }
  bus.emit(EVT.PROGRESS_UPDATE);
}

/* ---------- AI讲解悬浮面板（接入 DeepSeek API） ---------- */
let explainPanel = null;
let explainAbort = null;

function showExplainPanel(q, userAnswer) {
  // 移除旧面板
  if (explainPanel) {
    explainPanel.remove();
    explainPanel = null;
  }
  if (explainAbort) explainAbort.abort();

  explainPanel = document.createElement('div');
  explainPanel.className = 'fl-quiz-explain-panel';
  explainPanel.innerHTML = `
    <div class="fl-quiz-explain-header" id="fl-explain-drag">
      <span class="fl-quiz-explain-title">🤖 AI讲解</span>
      <button class="fl-quiz-explain-close" id="fl-explain-close" aria-label="关闭">✕</button>
    </div>
    <div class="fl-quiz-explain-body" id="fl-explain-body">
      <div class="fl-quiz-explain-question">
        <div class="fl-quiz-explain-question-label">题目</div>
        <div>${q.question}</div>
      </div>
      <div class="fl-quiz-explain-answer ${checkAnswer(q, userAnswer) ? 'fl-quiz-explain-answer--correct' : 'fl-quiz-explain-answer--wrong'}">
        <div class="fl-quiz-explain-answer-label" style="color:${checkAnswer(q, userAnswer) ? 'var(--fl-success)' : 'var(--fl-error)'};">
          ${checkAnswer(q, userAnswer) ? '✓ 回答正确' : '✗ 回答有误'}
        </div>
        <div>正确答案：<strong style="color:var(--fl-success);">${q.answer}</strong></div>
      </div>
      <div id="fl-explain-ai-msgs" style="margin-top:12px;"></div>
      <div id="fl-explain-thinking" class="fl-chat__thinking" style="display:none;">
        <span>伊林正在讲解</span>
        <span class="fl-chat__thinking-dots"><span></span><span></span><span></span></span>
      </div>
    </div>
    <div style="padding:12px 18px; border-top:1px solid var(--fl-border); display:flex; gap:8px;">
      <input class="fl-chat__input" id="fl-explain-input" type="text" placeholder="追问更多…" autocomplete="off" style="font-size:13px; padding:10px 14px;"/>
      <button class="fl-chat__send-btn" id="fl-explain-send" aria-label="发送" style="width:40px;height:40px;font-size:16px;">↑</button>
    </div>
  `;
  document.body.appendChild(explainPanel);
  requestAnimationFrame(() => explainPanel.classList.add('is-visible'));

  // 关闭
  explainPanel.querySelector('#fl-explain-close').addEventListener('click', closeExplainPanel);

  // 拖拽
  makeDraggable(explainPanel, explainPanel.querySelector('#fl-explain-drag'));

  // ESC 关闭
  const onEsc = (e) => { if (e.key === 'Escape') { closeExplainPanel(); document.removeEventListener('keydown', onEsc); } };
  document.addEventListener('keydown', onEsc);

  // 发送/追问
  const input = explainPanel.querySelector('#fl-explain-input');
  const sendBtn = explainPanel.querySelector('#fl-explain-send');
  sendBtn.addEventListener('click', () => sendExplainMessage(q, userAnswer, input));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendExplainMessage(q, userAnswer, input); } });

  // 首次自动请求AI讲解
  requestAIExplain(q, userAnswer);
}

function closeExplainPanel() {
  if (explainAbort) explainAbort.abort();
  if (explainPanel) {
    explainPanel.classList.remove('is-visible');
    setTimeout(() => { explainPanel?.remove(); explainPanel = null; }, 350);
  }
}

function makeDraggable(panel, handle) {
  let isDragging = false, startX, startY, origX, origY;
  handle.addEventListener('mousedown', (e) => {
    isDragging = true;
    const rect = panel.getBoundingClientRect();
    startX = e.clientX; startY = e.clientY;
    origX = rect.left; origY = rect.top;
    panel.style.transition = 'none';
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    panel.style.left = (origX + e.clientX - startX) + 'px';
    panel.style.top = (origY + e.clientY - startY) + 'px';
    panel.style.right = 'auto';
    panel.style.transform = 'none';
  });
  window.addEventListener('mouseup', () => { isDragging = false; panel.style.transition = ''; });
}

async function requestAIExplain(q, userAnswer) {
  const msgsEl = explainPanel?.querySelector('#fl-explain-ai-msgs');
  const thinkingEl = explainPanel?.querySelector('#fl-explain-thinking');
  if (!msgsEl || !thinkingEl) return;

  thinkingEl.style.display = 'flex';
  const bubble = document.createElement('div');
  bubble.className = 'fl-chat__bubble--ai';
  bubble.style.cssText = 'background:rgba(255,255,255,0.04);border:1px solid var(--fl-border);border-left:3px solid var(--fl-amber);border-radius:var(--fl-radius-md);padding:12px 16px;font-size:13px;line-height:1.8;color:var(--fl-text-primary);';
  msgsEl.appendChild(bubble);

  explainAbort = new AbortController();
  let fullText = '';

  const sysMsg = `你是"伊林小导师"，火焰实验室的AI科普伙伴。请用通俗易懂的语言讲解这道化学题，举生活中的例子帮助理解，篇幅100-200字。`;
  const userMsg = `题目：${q.question}\n正确答案：${q.answer}\n原始解析：${q.explanation}\n请详细讲解这道题的知识点，帮助学生理解为什么选这个答案。`;

  try {
    const { streamDeepSeek } = await import('@/js/utils/ai-service.js');
    await streamDeepSeek([{ role: 'user', content: userMsg }], {
      onDelta: (chunk, full) => {
        fullText = full;
        thinkingEl.style.display = 'none';
        bubble.innerHTML = fullText + '<span class="fl-chat__cursor"></span>';
        bubble.parentElement.scrollTop = bubble.parentElement.scrollHeight;
      },
      onDone: (final) => {
        bubble.innerHTML = final || fullText;
      },
      onError: (err) => {
        thinkingEl.style.display = 'none';
        bubble.innerHTML = `<span style="color:var(--fl-error);">讲解加载失败：${err.message}</span><br><span class="fl-text-aux" style="font-size:12px;">请检查 .env 中的 VITE_DEEPSEEK_API_KEY 配置。</span>`;
      },
      signal: explainAbort.signal,
    });
  } catch (e) {
    thinkingEl.style.display = 'none';
    bubble.innerHTML = `<span style="color:var(--fl-error);">讲解加载失败</span>`;
  }
}

async function sendExplainMessage(q, userAnswer, inputEl) {
  const text = inputEl.value.trim();
  if (!text) return;
  inputEl.value = '';

  const msgsEl = explainPanel?.querySelector('#fl-explain-ai-msgs');
  const thinkingEl = explainPanel?.querySelector('#fl-explain-thinking');
  if (!msgsEl || !thinkingEl) return;

  // 用户消息
  const userBubble = document.createElement('div');
  userBubble.className = 'fl-chat__bubble--user';
  userBubble.style.cssText = 'background:var(--fl-amber-soft);border:1px solid var(--fl-border-amber);border-radius:var(--fl-radius-md);padding:10px 14px;font-size:13px;color:var(--fl-text-primary);margin:8px 0;align-self:flex-end;max-width:90%;';
  userBubble.textContent = text;
  msgsEl.appendChild(userBubble);

  // AI回复
  thinkingEl.style.display = 'flex';
  const aiBubble = document.createElement('div');
  aiBubble.className = 'fl-chat__bubble--ai';
  aiBubble.style.cssText = 'background:rgba(255,255,255,0.04);border:1px solid var(--fl-border);border-left:3px solid var(--fl-amber);border-radius:var(--fl-radius-md);padding:12px 16px;font-size:13px;line-height:1.8;color:var(--fl-text-primary);margin:8px 0;';
  msgsEl.appendChild(aiBubble);

  if (explainAbort) explainAbort.abort();
  explainAbort = new AbortController();

  try {
    const { streamDeepSeek } = await import('@/js/utils/ai-service.js');
    let full = '';
    await streamDeepSeek([
      { role: 'user', content: `关于这道化学题：${q.question}（正确答案：${q.answer}），学生追问：${text}` },
    ], {
      onDelta: (chunk, f) => {
        full = f;
        thinkingEl.style.display = 'none';
        aiBubble.innerHTML = full + '<span class="fl-chat__cursor"></span>';
        msgsEl.scrollTop = msgsEl.scrollHeight;
      },
      onDone: (final) => { aiBubble.innerHTML = final || full; },
      onError: (err) => {
        thinkingEl.style.display = 'none';
        aiBubble.innerHTML = `<span style="color:var(--fl-error);">回复失败：${err.message}</span>`;
      },
      signal: explainAbort.signal,
    });
  } catch (e) {
    thinkingEl.style.display = 'none';
  }
}

/* ---------- 通关庆祝 ---------- */
async function celebrate() {
  playSfx('level_pass');
  setMascotState('happy', { duration: 4000 });
  const celebrate = document.getElementById('fl-quiz-celebrate');
  document.getElementById('fl-quiz-celebrate-text').textContent = `通关！${correctCount}/${questions.length}`;
  celebrate.classList.add('is-visible');

  // confetti
  spawnConfetti(true);

  await new Promise(r => setTimeout(r, 3000));
  celebrate.classList.remove('is-visible');
}

/* ---------- confetti 庆祝纸屑 ---------- */
async function spawnConfetti(big = false) {
  try {
    const { confetti } = await import('@tsparticles/confetti');
    const colors = ['#f0c27f', '#d4a574', '#6c8ebf', '#a3c4f3', '#5e9e8b'];
    confetti('fl-quiz-card', {
      particleCount: big ? 80 : 30,
      spread: big ? 90 : 60,
      origin: { y: 0.6 },
      colors,
      scalar: 0.8,
    });
  } catch (e) { /* 静默 */ }
}

/* ---------- 模块挂载 ---------- */
export async function mount(container) {
  rootEl = container;
  await loadQuizData();
  buildUI(container);
  await updateMap();

  // 关卡选择
  document.querySelectorAll('.fl-quiz__station').forEach(station => {
    station.addEventListener('click', () => {
      startLevel(station.dataset.level);
    });
  });

  // 环境音
  import('@/js/ambient-sound.js').then(m => m.setModuleAmbience?.('quiz'));

  return { unmount() {} };
}
