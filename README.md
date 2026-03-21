# OpenClaw Agent Visualizer

<p align="center">
  <strong>可视化创建、管理、监控多 Agent 协作系统</strong>
</p>

<p align="center">
  <em>所见即所得的 Agent 编排工具 — 用像素小人直观展示 Agent 之间的关系与交互</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-blue.svg" alt="Version">
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License">
  <img src="https://img.shields.io/badge/platform-macOS-lightgrey.svg" alt="Platform">
</p>

---

## 🚀 核心功能

### 🆕 文生图工作台
新增独立的文生图页面工作台，不再是弹窗：
- **中文主编辑流** - 先输入原始中文需求，再由 Agent 生成可继续修改的中文优化稿
- **英文出图提示词** - 基于当前中文稿自动生成英文出图提示词，发送给出图后端
- **历史图片管理** - 查看、打开、删除历史生成图片
- **独立工作台视图** - 从主界面一键切入文生图页，并支持返回主工作台

### 🔄 更稳定的 Agent 连接
增强了与 OpenClaw Gateway 的连接稳定性：
- **自动连接** - 应用启动后自动连接本地 Gateway
- **静默重连** - 掉线后自动退避重连，不打断主界面和文生图流程
- **流式会话隔离** - 文生图提示词优化与普通聊天分离，避免消息串台

### 🎨 Gemini 网页自动化出图
新增 Gemini 网页自动化出图链路：
- **专用 Chrome 会话** - 使用独立的 Gemini Chrome 配置目录完成登录和出图
- **后台优先执行** - 已登录状态下默认后台运行，只有需要人工介入时才拉到前台
- **自动下载与回显** - 生成后自动下载图片并写入本地历史列表
- **错误诊断** - 页面异常时记录诊断信息，便于后续排查选择器和流程问题

### 🆕 可视化创建 Agent
无需手写配置文件，点击 **"+"** 按钮即可创建新 Agent：
- 设置 Agent 名称和描述
- 选择模型（支持百炼、OpenAI 等）
- 配置系统提示词
- 设置工具和权限

### 🔗 可视化关联 Agent
通过直观的拖拽和连线，建立 Agent 之间的协作关系：
- 将 Agent 设为另一个 Agent 的子代理
- 定义调用权限和工作流程
- 实时预览协作拓扑结构

### 🧑‍🤝‍🧑 像素小人可视化
每个 Agent 以独特的像素风格小人形象呈现，协作关系一目了然：
- **动态表情动画** - 思考、说话、待机等状态变化
- **协作连线** - 可视化 Agent 之间的调用关系
- **实时气泡** - 显示 Agent 正在处理的内容
- **交互操作** - 点击选中、拖拽布局

### 💬 智能对话面板
直接与任意 Agent 对话，测试和调试：
- **流式响应** - 打字机效果，实时显示回复
- **Markdown 渲染** - 支持代码高亮、表格、列表
- **历史记录** - 按日期分组，支持搜索

### 📊 实时监控看板
掌握系统运行状态：
- **Token 消耗** - 各 Agent 使用量统计
- **会话统计** - 总会话数、消息数
- **调用链追踪** - 查看子代理运行记录

---

## 🎯 使用场景

| 场景 | 描述 |
|------|------|
| **快速原型** | 可视化搭建多 Agent 系统，无需编写配置文件 |
| **协作编排** | 拖拽连线，建立 Agent 之间的调用关系 |
| **调试测试** | 实时对话，验证 Agent 行为是否符合预期 |
| **运行监控** | Token 消耗、响应时间、调用链一目了然 |

---

## 📸 截图

### 主界面
![主界面](screenshots/main.png)

**核心交互：**
- 点击左侧 **"+"** 按钮创建新 Agent
- 点击 Agent 卡片选中，查看详情和子代理关系
- 中央像素小人直观展示协作拓扑
- 右侧面板直接与 Agent 对话测试

---

## 🛠 技术栈

| 技术 | 用途 |
|------|------|
| **React 18** | UI 框架 |
| **TypeScript** | 类型安全 |
| **Vite** | 构建工具 |
| **Canvas API** | 像素小人渲染与动画 |
| **D3.js** | 数据处理与布局计算 |
| **Electron** | 桌面应用封装 |
| **WebSocket** | 实时通信 |

---

## 📦 安装与运行

### 前置要求
- Node.js 18+
- npm 9+

### 安装依赖
```bash
npm install
```

### 开发模式

**Web 版本（推荐用于开发调试）**
```bash
npm run dev
```
然后在浏览器中打开 `http://localhost:5173`

**Electron 桌面版本**
```bash
npm run electron:dev
```

### 构建发布

**构建 Web 版本**
```bash
npm run build
```

**构建 macOS 桌面应用**
```bash
npm run electron:build
```
构建产物位于 `release/` 目录。

---

## 📝 最近更新

### 当前分支新增内容
- 将原有文生图弹窗升级为独立页面工作台
- 增加“中文优化稿 -> 英文出图稿 -> Gemini 出图”的完整链路
- 增加图片本地存储、历史管理和删除能力
- 优化 OpenClaw Gateway 的自动连接与掉线重连
- 增加页面级 `返回主工作台` 入口
- Gemini 专用 Chrome 改为后台优先，不再默认抢前台

---

## 📁 数据源

应用从 `~/.openclaw/` 目录读取以下数据：

| 文件路径 | 说明 |
|----------|------|
| `openclaw.json` | 主代理配置 |
| `subagents/runs.json` | 子代理运行记录 |
| `agents/*/sessions/*.jsonl` | 会话日志 |
| `logs/gateway.log` | 网关日志 |

---

## 🎨 界面说明

### 左侧边栏：Agent 管理
- **➕ 创建 Agent** - 点击 "+" 按钮可视化创建新 Agent
- **📋 Agent 列表** - 显示所有代理及其模型、Token 消耗、消息数
- **📊 系统统计** - 总 Token 使用量、子代理运行次数、总会话数
- **🔗 关联管理** - 点击 Agent 查看和编辑子代理关系

### 中央可视化区域：协作舞台
像素小人直观展示 Agent 协作拓扑：
- 🧑 **像素小人** - 每个 Agent 以独特形象呈现
- ➡️ **协作连线** - 箭头指向子代理，可视化调用关系
- 💬 **对话气泡** - 显示 Agent 正在处理的内容
- 🎭 **状态动画** - 思考、说话、待机等动态表情

### 右侧对话面板：交互测试
- **Agent 选择器** - 切换对话的 Agent
- **指令输入** - 输入消息，Cmd+Enter 发送
- **响应区域** - 流式显示 Agent 回复，支持 Markdown
- **历史记录** - 查看过往对话，支持搜索和筛选

---

## 🤝 贡献

欢迎贡献代码、报告问题或提出建议！

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

---

## 📄 License

本项目采用 MIT License 开源协议 - 详见 [LICENSE](LICENSE) 文件。

---

## 🙏 致谢

- [D3.js](https://d3js.org/) - 数据可视化库
- [Electron](https://www.electronjs.org/) - 跨平台桌面应用框架
- [React](https://react.dev/) - UI 框架

---

<p align="center">
  Made with ❤️ by <a href="https://github.com/Chrislu640">OpenClaw Team</a>
</p>
