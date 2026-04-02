# English Sprint ⚡

AI 驱动的**个人英语突击训练生成器**。输入你即将面对的英语场景，AI 通过对话收集信息，自动生成专属的 **7 天训练计划**，包含词汇卡片、场景对话、实用句式、TTS 朗读。

## 使用方法

1. 直接用浏览器打开 `index.html`（无需服务器、无需安装）
2. 输入 **Gemini API Key** 或 **MiniMax API Key**（二选一即可）
3. 用中文描述你的场景，AI 会通过 3-5 轮对话收集细节
4. 等待约 2 分钟，7 天训练计划自动生成
5. 点击 🔊 按钮听发音，点击词汇卡片看例句，勾选自检清单

## 功能

- **AI 场景收集**：多轮对话了解你的角色、对手、担忧、必聊话题
- **7 天专属计划**：逐天生成，生成好一天即可立即使用
- **词汇卡片**：英文 + 音标 + 中文 + 例句，点击展开
- **场景对话**：完整对话稿，关键句式高亮，每句可朗读
- **实用句式**：点击展示中文翻译
- **TTS 朗读**：支持 Gemini TTS、MiniMax T2A（speech-02-hd）、浏览器内置，自动根据可用 Key 选择
- **AI 自定义练习**：输入任意话题，即时生成对话和句式
- **进度持久化**：自检清单勾选进度、已生成课程自动保存到本地

## API Keys

两个提供商**功能完全等价**，填一个即可：

| Key | 文本模型 | TTS 模型 |
|-----|---------|---------|
| Gemini API Key | gemini-2.5-pro | gemini-2.5-flash-preview-tts |
| MiniMax API Key | MiniMax-M2.7 | speech-02-hd |

- 若两个都填，优先使用 Gemini
- 所有 Key 仅存储在你的浏览器 `localStorage`，不会上传任何服务器

## 技术栈

纯前端单页应用，无需打包工具：

- `index.html` — 页面结构
- `style.css` — 样式
- `app.js` — 主逻辑与状态管理
- `tts.js` — TTS 引擎封装（Gemini / MiniMax / 浏览器，自动选择）
- `ai.js` — AI 文本生成封装（Gemini / MiniMax，自动选择）
- `components.js` — UI 组件渲染

## License

MIT
