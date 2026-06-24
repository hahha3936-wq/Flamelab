# 火焰实验室 FlameLab

> 看不见的化学反应，用技术让它被看见。

面向小学至初中学生（10-15岁）的纯前端化学科普交互学习平台，主题"燃烧与物质变化"。以"伊林小导师"AI助手为核心引导角色，融合 3D 分子模拟、虚拟实验交互、自适应测评为一体。

## 技术栈

- **构建**：Vite 6（路径别名 `@/` → `src/`）
- **3D**：Three.js（背景粒子场、首屏火焰、3D分子）
- **动画**：GSAP（ScrollTrigger / MotionPath / Flip）
- **公式**：KaTeX + mhchem（`\ce{}` 化学方程式）
- **音频**：Tone.js（环境音合成）+ Howler.js（操作音效）
- **存储**：localForage（IndexedDB 封装）
- **其他**：D3.js（知识图谱）、wordcloud2.js（词云）、html2canvas（截图）、tsParticles confetti（庆祝）
- **AI**：DeepSeek `deepseek-chat`（流式 SSE）
- **框架**：原生 HTML5 + CSS3 + ES6 Modules（不引入 React/Vue）

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（复制模板并填入 DeepSeek API Key）
cp .env.example .env
#   编辑 .env，填入 VITE_DEEPSEEK_API_KEY

# 3. 启动开发服务器
npm run dev

# 4. 构建生产版本
npm run build

# 5. 预览构建产物
npm run preview
```

## 环境变量

| 变量 | 说明 |
|------|------|
| `VITE_DEEPSEEK_API_KEY` | DeepSeek API Key（获取：https://platform.deepseek.com/） |
| `VITE_DEEPSEEK_MODEL` | 模型 ID，默认 `deepseek-chat` |

> ⚠️ **安全提示**：前端直连会暴露 API Key 到构建产物，仅限开发期使用。生产部署请改用 Cloudflare Worker 等代理隐藏真实 Key。

## 项目结构

```
flame-lab/
├── index.html              # 主入口
├── vite.config.js          # Vite 配置 + 别名 + 分块
├── .env(.example)          # 环境变量
├── public/                 # 静态资源（favicon、音频）
└── src/
    ├── css/                # 设计语言系统 + 各模块样式
    │   ├── variables.css / reset.css / typography.css
    │   ├── components.css / animations.css / cursor.css
    │   └── modules/        # layout / hero / corridors / chat / molecule / experiment / quiz / graduation / profile
    ├── js/
    │   ├── app.js          # 应用入口
    │   ├── config.js       # 配置 / 性能检测 / 事件总线
    │   ├── router.js       # hash 路由 + 转场 + 懒加载
    │   ├── cursor.js       # 自定义光标
    │   ├── audio-manager.js / ambient-sound.js   # 音频
    │   ├── modules/        # hero-scene / background-field / corridor / ai-chat / molecule-3d / experiment / quiz / graduation / progress
    │   ├── mascot/         # 伊林 SVG 形象 + 情绪状态机 + 空闲行为
    │   ├── easter-eggs/    # 彩蛋系统
    │   ├── effects/        # fire-particles / ripple-field / transitions
    │   └── utils/          # storage / formula / wordcloud / greeting / scroll-observer
    └── assets/data/        # knowledge / quiz / atoms / encouragements / easter-eggs
```

## 设计语言

- **色彩**：有温度的深色基底（`#0c0c14`）+ 琥珀金主光色（`#d4a574`）+ 实验室蓝冷色点缀（`#6c8ebf`）
- **字体**：思源宋体（标题）/ 思源黑体（正文）/ JetBrains Mono（数字化学式）/ Playfair Display（英文装饰）
- **动效**：缓入-匀速-缓出物理节奏，进场统一 `blur(8px)→0 + translateY(20px)→0 + opacity 0→1`
- **交互**：自定义琥珀发光光标（磁悬浮）、磁悬浮卡片、毛玻璃面板

## 四大展厅

1. **对话伊林** — AI小导师，本地知识库 + DeepSeek 流式问答 + 词云
2. **分子之舞** — Three.js 3D分子，PBR材质原子，5阶段燃烧反应动画
3. **动手实验** — SVG+GSAP虚拟实验（CO₂使石灰水变浑浊 / CO₂熄灭蜡烛）
4. **知识挑战** — 自适应闯关测评，三关卡 + 错题本 + 知识图谱

## 里程碑

- [x] P0 基座层（设计语言/路由/光标/背景粒子/导航问候）
- [x] P1-P3 首屏火焰 + 伊林 + 声音
- [x] P4-P5 3D分子 + AI对话
- [x] P6-P10 实验 + 测评 + 毕业 + 彩蛋 + 打磨

## 功能全景

| 展厅 | 功能 |
|------|------|
| 首屏 | Three.js 火焰粒子开场（5段序列，可跳过/重播），首次播放后回访自动跳过 |
| 对话伊林 | 本地知识库 TF-IDF 检索 + DeepSeek 流式 SSE，化学方程式 KaTeX+mhchem 渲染，词云模式 |
| 分子之舞 | PBR材质原子 + 化学键 + 电子云，完全/不完全燃烧5阶段动画，OrbitControls + 截图 |
| 动手实验 | SVG装置 + GSAP：CO₂使石灰水变浑浊 / CO₂熄灭蜡烛，"化学烟花"谢幕仪式 |
| 知识挑战 | 三关闯关 + 自适应算法 + 即时判分 + confetti庆祝 + 错题本 |
| 毕业时刻 | 三关全通触发15秒序列：火焰星轨 → 文字 → 徽章凝聚（首尾呼应） |

**全局特性**：伊林小导师9态情绪、Tone.js环境音、自定义琥珀光标、5个彩蛋（戳分子/喘口气/Konami/粒子秘密/又见面了）、个人中心（进度环+成就+错题本+词云+相册+声音设置）、响应式+无障碍+减少动画偏好。

## AI 配置

对话模块默认先用本地知识库（25条Q&A）检索，未命中才调用 DeepSeek。即使不配置 API Key，本地知识库覆盖的常见问题仍可正常回答。

在 `.env` 中设置：
```
VITE_DEEPSEEK_API_KEY=sk-your-key
VITE_DEEPSEEK_MODEL=deepseek-chat
```

> 安全提醒：前端直连会暴露 Key，生产部署请用 Cloudflare Worker 代理。

## 浏览器兼容

Chrome 90+、Edge 90+、Firefox 88+、Safari 15+（需 WebGL2）
