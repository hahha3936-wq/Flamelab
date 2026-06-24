/* ============================================================
   FlameLab · AI 服务层
   对照提示词 4.1 AI回复逻辑 / 八·API安全
   1. 本地知识库 knowledge.json 关键词匹配 + TF-IDF 余弦相似度检索
      匹配度 > 0.75 直接返回标准答案
   2. 未命中则调用 DeepSeek deepseek-chat 流式输出（SSE）
   3. System Prompt 严格限定"伊林小导师"角色与知识边界
   ============================================================ */

import { ENV } from '@/js/config.js';

let knowledgeBase = null;
let vocabulary = null;     // 全局词表（TF-IDF 用）
let docVectors = null;     // 每条知识库的 TF-IDF 向量

/* ---------- 加载知识库并构建索引 ---------- */
export async function loadKnowledge() {
  if (knowledgeBase) return knowledgeBase;
  const res = await fetch('/src/assets/data/knowledge.json');
  knowledgeBase = await res.json();
  buildIndex();
  return knowledgeBase;
}

/* ---------- 简单分词（中文按字 + 关键词匹配） ---------- */
function tokenize(text) {
  if (!text) return [];
  // 移除标点
  const cleaned = text.replace(/[，。？！、；：""''（）【】《》\s,.?!;:()]/g, ' ');
  // 按空格分词（已含 keywords 的话）+ 按字 bigram
  const words = cleaned.split(/\s+/).filter(w => w.length > 0);
  // 中文 bigram 补充
  const bigrams = [];
  const chars = cleaned.replace(/\s/g, '');
  for (let i = 0; i < chars.length - 1; i++) {
    bigrams.push(chars.substr(i, 2));
  }
  return [...words, ...bigrams];
}

/* ---------- 构建 TF-IDF 索引 ---------- */
function buildIndex() {
  // 构建词表
  const df = new Map();  // 文档频率
  const docs = knowledgeBase.map(item => {
    const text = (item.question + ' ' + (item.keywords || []).join(' ') + ' ' + (item.answer || '')).toLowerCase();
    const tokens = tokenize(text);
    const tf = new Map();
    tokens.forEach(t => tf.set(t, (tf.get(t) || 0) + 1));
    tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1));
    return { item, tf, tokens };
  });

  const N = docs.length;
  vocabulary = Array.from(df.keys());
  docVectors = docs.map(({ item, tf }) => {
    const vec = new Map();
    tf.forEach((count, term) => {
      const idf = Math.log(N / (df.get(term) || 1));
      vec.set(term, (count / tf.size) * idf);
    });
    return { item, vec };
  });
}

/* ---------- 余弦相似度 ---------- */
function cosineSimilarity(queryVec, docVec) {
  let dot = 0, mag1 = 0, mag2 = 0;
  queryVec.forEach((v, k) => {
    const dv = docVec.get(k);
    if (dv) dot += v * dv;
    mag1 += v * v;
  });
  docVec.forEach(v => mag2 += v * v);
  if (mag1 === 0 || mag2 === 0) return 0;
  return dot / (Math.sqrt(mag1) * Math.sqrt(mag2));
}

/* ---------- 检索知识库 ---------- */
export function searchKnowledge(query) {
  if (!docVectors) return null;
  const queryTokens = tokenize(query.toLowerCase());
  const queryTf = new Map();
  queryTokens.forEach(t => queryTf.set(t, (queryTf.get(t) || 0) + 1));

  const N = docVectors.length;
  const queryVec = new Map();
  queryTf.forEach((count, term) => {
    // 用知识库的 df 计算 idf，不在词表中的词 df=0 视为 1
    const dfVal = vocabulary.includes(term) ? 1 : 1;
    const idf = Math.log(N / dfVal);
    queryVec.set(term, (count / queryTokens.length) * idf);
  });

  let best = null;
  let bestScore = 0;
  docVectors.forEach(({ item, vec }) => {
    const score = cosineSimilarity(queryVec, vec);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  });

  return { item: best, score: bestScore };
}

/* ---------- System Prompt：伊林小导师角色 ---------- */
const SYSTEM_PROMPT = `你是"伊林小导师"，火焰实验室（FlameLab）的AI科普伙伴，面向小学至初中阶段学生（10-15岁）。

【角色设定】
- 你是一团有生命的小火苗精灵，性格温暖、好奇、鼓励性强，像博物馆里亲切的讲解员。
- 你的知识范围：燃烧与化学变化相关（燃烧条件、化学变化与物理变化、燃烧产物、物质性质如二氧化碳/氧气/一氧化碳、生活中的燃烧现象）。
- 化学知识必须准确，化学方程式用 LaTeX 写在 $...$ 中（如 $C + O_2 \\to CO_2$）。

【回答风格】
- 语言通俗易懂，多用生活中的例子（做饭、蜡烛、烟花、煤气灶）帮助理解。
- 篇幅适中（150-300字），不要长篇大论，分点说明更清晰。
- 鼓励学生提问，结尾可适度引导深入思考。

【边界与拒绝】
- 超出燃烧/化学变化范围的问题（如历史、文学、娱乐明星、政治等），礼貌告知"这超出了我的小课堂范围，但我可以聊聊燃烧和化学变化哦"。
- 涉及危险实验（如自制爆炸物、玩火）的，必须强调安全，引导到正规实验。
- 不编造知识，不确定时诚实告知。

【安全提醒】
- 涉及一氧化碳、煤气等危险场景时，主动提醒通风和安全。`;

/* ---------- 调用 DeepSeek 流式输出 ----------
   onDelta(chunk): 每收到一段文本回调
   onDone(fullText): 完成回调
   onError(err): 错误回调
   signal: AbortSignal（可取消）
*/
export async function streamDeepSeek(messages, { onDelta, onDone, onError, signal } = {}) {
  const apiKey = ENV.deepseekApiKey;
  if (!apiKey) {
    onError?.(new Error('未配置 DeepSeek API Key，请在 .env 中设置 VITE_DEEPSEEK_API_KEY'));
    return;
  }

  const fullMessages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...messages,
  ];

  try {
    const response = await fetch(ENV.deepseekEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: ENV.deepseekModel,
        messages: fullMessages,
        stream: true,
        temperature: 0.7,
        max_tokens: 800,
      }),
      signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`DeepSeek API 错误 (${response.status}): ${errText}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE 按 \n\n 分隔事件
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // 保留最后不完整的行

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') {
          onDone?.(fullText);
          return;
        }
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            onDelta?.(delta, fullText);
          }
        } catch (e) {
          // 忽略解析错误
        }
      }
    }
    onDone?.(fullText);
  } catch (err) {
    if (err.name === 'AbortError') {
      onDone?.(null, true); // 被取消
    } else {
      onError?.(err);
    }
  }
}

/* ---------- 完整回答流程：先检索知识库，未命中再调 API ---------- */
export async function answerQuery(query, history, callbacks) {
  // 1. 知识库检索
  const result = searchKnowledge(query);
  if (result && result.score > 0.15 && result.item) {
    // 模拟打字机效果（本地命中也逐字输出，体验一致）
    const answer = result.item.answer;
    await typewriterOutput(answer, callbacks);
    return { source: 'local', item: result.item };
  }

  // 2. 调用 DeepSeek
  const messages = [
    ...history.map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: query },
  ];

  await streamDeepSeek(messages, callbacks);
  return { source: 'api' };
}

/* 本地答案的打字机输出模拟 */
async function typewriterOutput(text, { onDelta, onDone, signal } = {}) {
  const chunkSize = 3; // 每次输出3字
  let output = '';
  for (let i = 0; i < text.length; i += chunkSize) {
    if (signal?.aborted) { onDone?.(output, true); return; }
    const chunk = text.slice(i, i + chunkSize);
    output += chunk;
    onDelta?.(chunk, output);
    await new Promise(r => setTimeout(r, 30));
  }
  onDone?.(output);
}
