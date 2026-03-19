# OpenClaw Agent Visualizer

<p align="center">
  <strong>可爱的像素风格多代理协作可视化桌面应用</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-1.0.0-blue.svg" alt="Version">
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License">
  <img src="https://img.shields.io/badge/platform-macOS-lightgrey.svg" alt="Platform">
</p>

---

## 🎮 核心亮点

### 🧑‍🤝‍🧑 像素小人可视化
每个 Agent 以独特的像素风格小人形象呈现：
- **动态表情动画** - 思考、说话、待机等多种状态
- **气泡对话** - 实时显示 Agent 正在说什么
- **协作连线** - 可视化 Agent 之间的调用关系
- **互动拖拽** - 点击选中，拖拽调整位置

### 💬 智能对话面板
与任意 Agent 进行实时对话：
- **流式响应** - 打字机效果，实时显示回复
- **Markdown 渲染** - 支持代码高亮、表格、列表
- **消息历史** - 按日期分组，支持搜索
- **多 Agent 切换** - 一键切换对话对象

### 📊 数据统计看板
一目了然的系统概览：
- **Token 消耗** - 实时统计各 Agent 使用量
- **会话计数** - 总会话数和消息数
- **Agent 状态** - 模型、配置、活跃度

---

## ✨ 功能特性

| 功能 | 描述 |
|------|------|
| 🤖 **像素小人可视化** | 每个代理以可爱的像素艺术形象呈现，带有表情动画和状态变化 |
| 💬 **实时对话** | 与任意代理进行对话，支持流式响应和 Markdown 渲染 |
| 📊 **性能监控** | Token 使用统计、响应时间追踪、成本分析 |
| 📝 **事件时间线** | 查看所有代理的活动历史和网关日志 |
| 🔍 **详细信息** | 点击代理查看配置、状态、子代理关系 |
| 📁 **文件监听** | 实时监听日志文件变化，自动更新可视化 |

---

## 📸 截图

### 主界面
![主界面](screenshots/main.png)

界面展示：
- 左侧：Agent 列表与系统统计
- 中央：像素小人协作舞台
- 右侧：对话面板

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

### 中央可视化区域
像素小人舞台，展示所有 Agent 及其协作关系：
- 🧑 **像素小人** - 每个 Agent 以独特的像素形象呈现
- 💬 **对话气泡** - 显示 Agent 正在处理或输出的内容
- ➡️ **协作连线** - Agent 之间的调用关系
- 🎭 **状态动画** - 思考、说话、待机等动态表情

### 左侧边栏
- **Agent 列表** - 显示所有代理及其模型、Token 消耗、消息数
- **系统统计** - 总 Token 使用量、子代理运行次数、总会话数
- 点击 Agent 卡片可选中并查看详情

### 右侧对话面板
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
