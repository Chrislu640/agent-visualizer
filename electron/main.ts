import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'path'
import fs from 'fs'
import os from 'os'

const OPENCLAW_PATH = join(os.homedir(), '.openclaw')
const GATEWAY_WS_URL = 'ws://127.0.0.1:18789/'
const GATEWAY_ALLOWED_ORIGIN = 'http://127.0.0.1:18789'

let mainWindow: BrowserWindow | null = null
let logWatcher: fs.FSWatcher | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // 检查是否在开发模式
  const isDev = !app.isPackaged

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'))
  }

  // OpenClaw gateway rejects file:// origins for its control WebSocket.
  // Rewrite the handshake Origin to the gateway host so the packaged Electron app
  // can subscribe to agent events just like the official control UI.
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: [GATEWAY_WS_URL] },
    (details, callback) => {
      const headers = {
        ...details.requestHeaders,
        Origin: GATEWAY_ALLOWED_ORIGIN
      }
      callback({ requestHeaders: headers })
    }
  )

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

// 读取代理配置
function readAgentConfig() {
  try {
    const configPath = join(OPENCLAW_PATH, 'openclaw.json')
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
    return config.agents?.list || []
  } catch (error) {
    console.error('Failed to read agent config:', error)
    return []
  }
}

// 读取子代理运行数据
function readSubagentRuns() {
  try {
    const runsPath = join(OPENCLAW_PATH, 'subagents', 'runs.json')
    const runs = JSON.parse(fs.readFileSync(runsPath, 'utf-8'))
    return runs.runs || {}
  } catch (error) {
    console.error('Failed to read subagent runs:', error)
    return {}
  }
}

// 解析会话日志
function parseSessionLog(sessionFile: string) {
  try {
    const content = fs.readFileSync(sessionFile, 'utf-8')
    const lines = content.trim().split('\n').map(line => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    }).filter(Boolean)
    return lines
  } catch (error) {
    console.error('Failed to parse session log:', error)
    return []
  }
}

// 获取所有会话文件
function getSessionFiles() {
  const sessions: { agentId: string; file: string; updatedAt: Date }[] = []

  try {
    const agentsPath = join(OPENCLAW_PATH, 'agents')
    const agentIds = fs.readdirSync(agentsPath)

    for (const agentId of agentIds) {
      const sessionsPath = join(agentsPath, agentId, 'sessions')
      try {
        const files = fs.readdirSync(sessionsPath)
        for (const file of files) {
          if (file.endsWith('.jsonl')) {
            const fullPath = join(sessionsPath, file)
            const stats = fs.statSync(fullPath)
            sessions.push({
              agentId,
              file: fullPath,
              updatedAt: stats.mtime,
            })
          }
        }
      } catch {
        // sessions directory may not exist
      }
    }
  } catch (error) {
    console.error('Failed to get session files:', error)
  }

  return sessions
}

// 网关日志解析
function parseGatewayLog(lines: number = 100) {
  try {
    const logPath = join(OPENCLAW_PATH, 'logs', 'gateway.log')
    const content = fs.readFileSync(logPath, 'utf-8')
    const allLines = content.trim().split('\n')
    return allLines.slice(-lines)
  } catch (error) {
    console.error('Failed to parse gateway log:', error)
    return []
  }
}

function readDeviceIdentity() {
  try {
    const devicePath = join(OPENCLAW_PATH, 'identity', 'device.json')
    const deviceAuthPath = join(OPENCLAW_PATH, 'identity', 'device-auth.json')

    const device = JSON.parse(fs.readFileSync(devicePath, 'utf-8'))
    const deviceAuth = JSON.parse(fs.readFileSync(deviceAuthPath, 'utf-8'))
    const operatorToken = deviceAuth.tokens?.operator || {}

    return {
      deviceId: device.deviceId,
      publicKeyPem: device.publicKeyPem,
      privateKeyPem: device.privateKeyPem,
      token: operatorToken.token || '',
      scopes: operatorToken.scopes || ['operator.admin']
    }
  } catch (error) {
    console.error('Failed to read device identity:', error)
    return null
  }
}

// 设置文件监听
function setupWatchers() {
  const logPath = join(OPENCLAW_PATH, 'logs', 'gateway.log')

  // 监听网关日志
  try {
    logWatcher = fs.watch(logPath, { persistent: false }, (eventType) => {
      if (eventType === 'change' && mainWindow) {
        //  debounce: 延迟发送避免频繁更新
        setTimeout(() => {
          mainWindow?.webContents.send('log-changed', { path: logPath })
        }, 500)
      }
    })
  } catch (error) {
    console.error('Failed to setup log watcher:', error)
  }

  // 监听子代理运行文件
  const runsPath = join(OPENCLAW_PATH, 'subagents', 'runs.json')
  try {
    fs.watch(runsPath, { persistent: false }, (eventType) => {
      if (eventType === 'change' && mainWindow) {
        setTimeout(() => {
          mainWindow?.webContents.send('log-changed', { path: runsPath })
        }, 500)
      }
    })
  } catch (error) {
    console.error('Failed to setup runs watcher:', error)
  }
}

// IPC 处理器
ipcMain.handle('get-agents', () => {
  return readAgentConfig()
})

ipcMain.handle('get-subagent-runs', () => {
  return readSubagentRuns()
})

ipcMain.handle('get-sessions', () => {
  const sessionFiles = getSessionFiles()
  return sessionFiles.map(session => ({
    agentId: session.agentId,
    file: session.file,
    updatedAt: session.updatedAt.toISOString(),
    events: parseSessionLog(session.file).slice(-50),
  }))
})

ipcMain.handle('get-gateway-logs', (_, lines: number = 100) => {
  return parseGatewayLog(lines)
})

ipcMain.handle('watch-logs', () => {
  setupWatchers()
  return true
})

ipcMain.handle('get-device-identity', () => {
  return readDeviceIdentity()
})

// 打开本地文件或目录
ipcMain.handle('open-path', async (_, path: string) => {
  try {
    // 验证路径是否存在
    if (!fs.existsSync(path)) {
      return { success: false, error: '文件或目录不存在' }
    }

    // 使用系统默认应用打开
    await shell.openPath(path)
    return { success: true }
  } catch (error) {
    console.error('Failed to open path:', error)
    return { success: false, error: String(error) }
  }
})

// 在 Finder 中显示
ipcMain.handle('show-in-finder', async (_, path: string) => {
  try {
    if (!fs.existsSync(path)) {
      return { success: false, error: '文件或目录不存在' }
    }

    shell.showItemInFolder(path)
    return { success: true }
  } catch (error) {
    console.error('Failed to show in finder:', error)
    return { success: false, error: String(error) }
  }
})

// ========== 代理管理 IPC 处理器 ==========

// 读取完整配置
function readFullConfig() {
  try {
    const configPath = join(OPENCLAW_PATH, 'openclaw.json')
    const content = fs.readFileSync(configPath, 'utf-8')
    return JSON.parse(content)
  } catch (error) {
    console.error('Failed to read config:', error)
    return null
  }
}

// 写入完整配置
function writeFullConfig(config: any) {
  try {
    const configPath = join(OPENCLAW_PATH, 'openclaw.json')
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))
    return true
  } catch (error) {
    console.error('Failed to write config:', error)
    return false
  }
}

// 生成唯一 ID
function generateAgentId(name: string): string {
  const baseId = name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-')
  const timestamp = Date.now().toString(36)
  return `${baseId}-${timestamp}`
}

// 创建代理
ipcMain.handle('create-agent', async (_, agentConfig: {
  name: string
  model?: string
  workspace?: string
  parentAgentId?: string
}) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const agentId = generateAgentId(agentConfig.name)
    const workspaceDir = join(OPENCLAW_PATH, `workspace-${agentId}`)
    const agentDir = join(OPENCLAW_PATH, 'agents', agentId, 'agent')

    // 创建新代理配置
    const newAgent = {
      id: agentId,
      name: agentConfig.name,
      workspace: workspaceDir,
      agentDir: agentDir,
      model: agentConfig.model || 'bailian/glm-5',
      subagents: {
        allowAgents: []
      },
      tools: {
        profile: 'full'
      }
    }

    // 1. 创建 workspace 目录
    fs.mkdirSync(workspaceDir, { recursive: true })
    fs.mkdirSync(join(workspaceDir, '.openclaw'), { recursive: true })
    fs.writeFileSync(
      join(workspaceDir, '.openclaw', 'workspace-state.json'),
      JSON.stringify({ version: 1, onboardingCompletedAt: new Date().toISOString() }, null, 2)
    )

    // 2. 创建 agentDir 目录
    fs.mkdirSync(agentDir, { recursive: true })

    // config.json
    fs.writeFileSync(join(agentDir, 'config.json'), JSON.stringify({
      name: agentConfig.name,
      model: newAgent.model,
      systemPrompt: 'file://persona.md'
    }, null, 2))

    // models.json - 复制全局配置的 providers
    fs.writeFileSync(join(agentDir, 'models.json'), JSON.stringify({
      providers: config.models?.providers || {}
    }, null, 2))

    // persona.md - 空模板
    fs.writeFileSync(join(agentDir, 'persona.md'), `# ${agentConfig.name}\n\n请编辑此文件设置系统提示词。\n`)

    // 3. 创建 sessions 目录
    fs.mkdirSync(join(OPENCLAW_PATH, 'agents', agentId, 'sessions'), { recursive: true })

    // 4. 添加到代理列表
    if (!config.agents) config.agents = {}
    if (!config.agents.list) config.agents.list = []
    config.agents.list.push(newAgent)

    // 5. 如果指定了父代理，添加关系
    if (agentConfig.parentAgentId) {
      const parentAgent = config.agents.list.find((a: any) => a.id === agentConfig.parentAgentId)
      if (parentAgent) {
        if (!parentAgent.subagents) parentAgent.subagents = {}
        if (!parentAgent.subagents.allowAgents) parentAgent.subagents.allowAgents = []
        parentAgent.subagents.allowAgents.push(newAgent.id)
      }
    }

    // 6. 写入配置文件
    if (writeFullConfig(config)) {
      return { success: true, agent: newAgent }
    } else {
      return { success: false, error: '无法写入配置文件' }
    }
  } catch (error) {
    console.error('Failed to create agent:', error)
    return { success: false, error: String(error) }
  }
})

// 更新代理
ipcMain.handle('update-agent', async (_, agentId: string, updates: {
  name?: string
  model?: string
  workspace?: string
}) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const agent = config.agents?.list?.find((a: any) => a.id === agentId)
    if (!agent) {
      return { success: false, error: '代理不存在' }
    }

    if (updates.name) agent.name = updates.name
    if (updates.model) agent.model = updates.model
    if (updates.workspace !== undefined) agent.workspace = updates.workspace

    if (writeFullConfig(config)) {
      return { success: true, agent }
    } else {
      return { success: false, error: '无法写入配置文件' }
    }
  } catch (error) {
    console.error('Failed to update agent:', error)
    return { success: false, error: String(error) }
  }
})

// 删除代理
ipcMain.handle('delete-agent', async (_, agentId: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    // 从列表中移除代理
    const index = config.agents?.list?.findIndex((a: any) => a.id === agentId)
    if (index === undefined || index < 0) {
      return { success: false, error: '代理不存在' }
    }
    config.agents.list.splice(index, 1)

    // 从所有其他代理的 allowAgents 中移除该代理
    for (const agent of (config.agents?.list || [])) {
      if (agent.subagents?.allowAgents) {
        agent.subagents.allowAgents = agent.subagents.allowAgents.filter((id: string) => id !== agentId)
      }
    }

    if (writeFullConfig(config)) {
      return { success: true }
    } else {
      return { success: false, error: '无法写入配置文件' }
    }
  } catch (error) {
    console.error('Failed to delete agent:', error)
    return { success: false, error: String(error) }
  }
})

// 添加子代理关系
ipcMain.handle('add-subagent', async (_, parentId: string, childId: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const parentAgent = config.agents?.list?.find((a: any) => a.id === parentId)
    if (!parentAgent) {
      return { success: false, error: '父代理不存在' }
    }

    if (!parentAgent.subagents) parentAgent.subagents = {}
    if (!parentAgent.subagents.allowAgents) parentAgent.subagents.allowAgents = []

    // 检查是否已存在
    if (parentAgent.subagents.allowAgents.includes(childId)) {
      return { success: true } // 已存在，不需要重复添加
    }

    parentAgent.subagents.allowAgents.push(childId)

    if (writeFullConfig(config)) {
      return { success: true }
    } else {
      return { success: false, error: '无法写入配置文件' }
    }
  } catch (error) {
    console.error('Failed to add subagent:', error)
    return { success: false, error: String(error) }
  }
})

// 移除子代理关系
ipcMain.handle('remove-subagent', async (_, parentId: string, childId: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const parentAgent = config.agents?.list?.find((a: any) => a.id === parentId)
    if (!parentAgent) {
      return { success: false, error: '父代理不存在' }
    }

    if (parentAgent.subagents?.allowAgents) {
      parentAgent.subagents.allowAgents = parentAgent.subagents.allowAgents.filter((id: string) => id !== childId)
    }

    if (writeFullConfig(config)) {
      return { success: true }
    } else {
      return { success: false, error: '无法写入配置文件' }
    }
  } catch (error) {
    console.error('Failed to remove subagent:', error)
    return { success: false, error: String(error) }
  }
})

// ========== 代理文档 API ==========

// 工作空间配置文档列表
const WORKSPACE_DOCS = [
  'AGENTS.md',
  'SOUL.md',
  'IDENTITY.md',
  'USER.md',
  'HEARTBEAT.md',
  'MEMORY.md',
  'TOOLS.md'
]

// 获取可用的模型列表
ipcMain.handle('get-available-models', () => {
  try {
    const config = readFullConfig()
    if (!config || !config.models?.providers) {
      return []
    }

    const models: { id: string; name: string; provider: string }[] = []
    for (const [providerId, provider] of Object.entries(config.models.providers)) {
      const providerData = provider as any
      if (providerData.models && Array.isArray(providerData.models)) {
        for (const model of providerData.models) {
          models.push({
            id: `${providerId}/${model.id}`,
            name: model.name || model.id,
            provider: providerId
          })
        }
      }
    }
    return models
  } catch (error) {
    console.error('Failed to get available models:', error)
    return []
  }
})

// 获取代理的文档列表
ipcMain.handle('get-agent-documents', async (_, agentId: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const agent = config.agents?.list?.find((a: any) => a.id === agentId)
    if (!agent || !agent.workspace) {
      return { success: false, error: '代理不存在或没有工作空间' }
    }

    const workspaceDir = agent.workspace
    if (!fs.existsSync(workspaceDir)) {
      return { success: false, error: '工作空间目录不存在' }
    }

    const documents: { name: string; path: string; size: number; exists: boolean }[] = []
    for (const docName of WORKSPACE_DOCS) {
      const filePath = join(workspaceDir, docName)
      const exists = fs.existsSync(filePath)
      documents.push({
        name: docName,
        path: filePath,
        size: exists ? fs.statSync(filePath).size : 0,
        exists
      })
    }

    return { success: true, documents }
  } catch (error) {
    console.error('Failed to get agent documents:', error)
    return { success: false, error: String(error) }
  }
})

// 读取代理文档
ipcMain.handle('get-agent-document', async (_, agentId: string, docName: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const agent = config.agents?.list?.find((a: any) => a.id === agentId)
    if (!agent || !agent.workspace) {
      return { success: false, error: '代理不存在' }
    }

    // 只允许读取工作空间文档列表中的文件
    if (!WORKSPACE_DOCS.includes(docName)) {
      return { success: false, error: '不允许读取此文件' }
    }

    const filePath = join(agent.workspace, docName)
    if (!fs.existsSync(filePath)) {
      return { success: true, content: '', exists: false }
    }

    const content = fs.readFileSync(filePath, 'utf-8')
    return { success: true, content, exists: true }
  } catch (error) {
    console.error('Failed to get agent document:', error)
    return { success: false, error: String(error) }
  }
})

// 写入代理文档
ipcMain.handle('set-agent-document', async (_, agentId: string, docName: string, content: string) => {
  try {
    const config = readFullConfig()
    if (!config) {
      return { success: false, error: '无法读取配置文件' }
    }

    const agent = config.agents?.list?.find((a: any) => a.id === agentId)
    if (!agent || !agent.workspace) {
      return { success: false, error: '代理不存在' }
    }

    // 只允许写入工作空间文档列表中的文件
    if (!WORKSPACE_DOCS.includes(docName)) {
      return { success: false, error: '不允许写入此文件' }
    }

    const filePath = join(agent.workspace, docName)
    fs.writeFileSync(filePath, content, 'utf-8')
    return { success: true }
  } catch (error) {
    console.error('Failed to set agent document:', error)
    return { success: false, error: String(error) }
  }
})

// ========== 文生图 API ==========

import { listImages, deleteImage, GeneratedImage } from './image-storage'
import {
  checkAuth,
  openLoginWindow,
  generateImage
} from './gemini-automation'

// 优化提示词（通过 Agent）
ipcMain.handle('text-to-image:optimize', async (_, agentId: string, description: string) => {
  try {
    // 这里需要调用 Agent 来优化提示词
    // 由于这需要通过 WebSocket 与 Agent 通信，我们暂时返回一个简单的优化版本
    // 实际实现中应该调用 Agent 的 API

    // 简单的提示词优化
    const optimizedPrompt = `Create an image: ${description}. High quality, detailed, professional.`

    return { success: true, optimizedPrompt }
  } catch (error) {
    console.error('Failed to optimize prompt:', error)
    return { success: false, error: String(error) }
  }
})

// 执行图片生成
ipcMain.handle('text-to-image:generate', async (_, prompt: string, originalDescription: string) => {
  try {
    const result = await generateImage(prompt, originalDescription, (message) => {
      // 发送进度更新到渲染进程
      if (mainWindow) {
        mainWindow.webContents.send('text-to-image:progress', message)
      }
    })

    return result
  } catch (error) {
    console.error('Failed to generate image:', error)
    return { success: false, error: String(error) }
  }
})

// 获取历史图片列表
ipcMain.handle('text-to-image:list', async () => {
  return listImages()
})

// 删除图片
ipcMain.handle('text-to-image:delete', async (_, id: string) => {
  return deleteImage(id)
})

// 检查 Gemini 登录状态
ipcMain.handle('text-to-image:check-auth', async () => {
  return await checkAuth()
})

// 准备受控 Chrome 会话
ipcMain.handle('text-to-image:open-login', async () => {
  return await openLoginWindow()
})

app.whenReady().then(() => {
  createWindow()
  setupWatchers()
})

app.on('window-all-closed', () => {
  if (logWatcher) {
    logWatcher.close()
  }
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
