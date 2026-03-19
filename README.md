# OpenClaw Agent Visualizer

一个用于可视化 OpenClaw 多代理协作系统的桌面应用。

## 功能

- 🤖 **代理关系可视化**: 使用力导向图显示代理之间的协作关系
- 📊 **实时数据**: 监听日志文件变化，实时更新可视化
- 📝 **事件时间线**: 查看所有代理的事件历史
- 🔍 **详细信息**: 点击代理查看详细配置和状态

## 技术栈

- **前端**: React + TypeScript + Vite
- **可视化**: D3.js 力导向图
- **桌面**: Electron
- **样式**: 原生 CSS

## 安装

```bash
npm install
```

## 运行

### Web 开发模式（推荐）
```bash
npm run dev
```

然后在浏览器中打开 `http://localhost:5173`

### Electron 桌面模式
```bash
npm run electron:dev
```

## 构建

```bash
npm run build            # 构建 Web 版本
npm run electron:build   # 构建 Electron 桌面应用
```

## 数据源

应用从以下位置读取数据：
- `~/.openclaw/openclaw.json` - 代理配置
- `~/.openclaw/subagents/runs.json` - 子代理运行记录
- `~/.openclaw/agents/*/sessions/*.jsonl` - 会话日志
- `~/.openclaw/logs/gateway.log` - 网关日志

## 界面说明

### 主可视化区域
显示所有代理的力导向图：
- 👤 蓝色节点 = 主代理
- 🤖 橙色节点 = 子代理
- 实线 = 实际子代理调用
- 虚线 = 允许的子代理关系

### 侧边栏
显示所有代理列表和详细信息

### 事件时间线
显示最近的事件和网关日志
