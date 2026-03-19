// 本地 API 服务器 - 为浏览器提供真实的 OpenClaw 数据
import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const OPENCLAW_PATH = '/Users/lujinchun/.openclaw'
const PORT = 3888

// 任务队列文件
const TASKS_FILE = path.join(__dirname, 'tasks.json')

// 读取任务
function readTasks() {
  try {
    if (fs.existsSync(TASKS_FILE)) {
      return JSON.parse(fs.readFileSync(TASKS_FILE, 'utf-8'))
    }
  } catch (error) {
    console.error('Failed to read tasks:', error)
  }
  return []
}

// 保存任务
function saveTask(task) {
  try {
    const tasks = readTasks()
    tasks.push({ ...task, id: Date.now().toString(), status: 'pending', createdAt: new Date().toISOString() })
    fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2))
    return tasks[tasks.length - 1]
  } catch (error) {
    console.error('Failed to save task:', error)
    return null
  }
}

// 读取代理配置
function readAgentConfig() {
  try {
    const configPath = path.join(OPENCLAW_PATH, 'openclaw.json')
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
    const runsPath = path.join(OPENCLAW_PATH, 'subagents', 'runs.json')
    const runs = JSON.parse(fs.readFileSync(runsPath, 'utf-8'))
    return runs.runs || {}
  } catch (error) {
    console.error('Failed to read subagent runs:', error)
    return {}
  }
}

// 获取所有会话文件
function getSessionFiles() {
  const sessions = []
  try {
    const agentsPath = path.join(OPENCLAW_PATH, 'agents')
    const agentIds = fs.readdirSync(agentsPath)
    for (const agentId of agentIds) {
      const sessionsPath = path.join(agentsPath, agentId, 'sessions')
      try {
        const files = fs.readdirSync(sessionsPath)
        for (const file of files) {
          if (file.endsWith('.jsonl')) {
            const fullPath = path.join(sessionsPath, file)
            const stats = fs.statSync(fullPath)
            sessions.push({ agentId, file: fullPath, updatedAt: stats.mtime })
          }
        }
      } catch {}
    }
  } catch (error) {
    console.error('Failed to get session files:', error)
  }
  return sessions
}

// 解析会话日志
function parseSessionLog(sessionFile) {
  try {
    const content = fs.readFileSync(sessionFile, 'utf-8')
    return content.trim().split('\n').map(line => {
      try { return JSON.parse(line) } catch { return null }
    }).filter(Boolean)
  } catch (error) {
    console.error('Failed to parse session log:', error)
    return []
  }
}

// 获取设备身份信息
function getDeviceIdentity() {
  try {
    const devicePath = path.join(OPENCLAW_PATH, 'identity', 'device.json')
    const deviceAuthPath = path.join(OPENCLAW_PATH, 'identity', 'device-auth.json')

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

// 获取网关日志
function getGatewayLog(lines = 100) {
  try {
    const logPath = path.join(OPENCLAW_PATH, 'logs', 'gateway.log')
    const content = fs.readFileSync(logPath, 'utf-8')
    return content.trim().split('\n').slice(-lines)
  } catch (error) {
    console.error('Failed to read gateway log:', error)
    return []
  }
}

// CORS 头
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
}

const server = http.createServer((req, res) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`)

  // CORS 预检请求
  if (req.method === 'OPTIONS') {
    res.writeHead(200, corsHeaders)
    res.end()
    return
  }

  // POST 请求处理
  if (req.method === 'POST') {
    const url = new URL(req.url, `http://localhost:${PORT}`)

    if (url.pathname === '/api/tasks') {
      let body = ''
      req.on('data', chunk => { body += chunk.toString() })
      req.on('end', () => {
        try {
          const task = JSON.parse(body)
          const savedTask = saveTask(task)
          if (savedTask) {
            res.writeHead(201, corsHeaders)
            res.end(JSON.stringify(savedTask))
          } else {
            res.writeHead(500, corsHeaders)
            res.end(JSON.stringify({ error: 'Failed to save task' }))
          }
        } catch (error) {
          console.error('Failed to parse task:', error)
          res.writeHead(400, corsHeaders)
          res.end(JSON.stringify({ error: 'Invalid JSON' }))
        }
      })
      return
    }

    res.writeHead(405, corsHeaders)
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  // 只允许 GET 请求
  if (req.method !== 'GET') {
    res.writeHead(405, corsHeaders)
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  const url = new URL(req.url, `http://localhost:${PORT}`)

  try {
    switch (url.pathname) {
      case '/api/agents':
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify(readAgentConfig()))
        break

      case '/api/subagent-runs':
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify(readSubagentRuns()))
        break

      case '/api/sessions': {
        const sessionFiles = getSessionFiles()
        const sessions = sessionFiles.map(session => ({
          agentId: session.agentId,
          file: path.basename(session.file),
          updatedAt: session.updatedAt.toISOString(),
          events: parseSessionLog(session.file).slice(-50)
        }))
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify(sessions))
        break
      }

      case '/api/logs': {
        const lines = parseInt(url.searchParams.get('lines') || '100')
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify(getGatewayLog(lines)))
        break
      }

      case '/api/tasks':
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify(readTasks()))
        break

      case '/api/identity': {
        const identity = getDeviceIdentity()
        if (identity) {
          res.writeHead(200, corsHeaders)
          res.end(JSON.stringify(identity))
        } else {
          res.writeHead(404, corsHeaders)
          res.end(JSON.stringify({ error: 'Device identity not found' }))
        }
        break
      }

      case '/health':
        res.writeHead(200, corsHeaders)
        res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }))
        break

      default:
        res.writeHead(404, corsHeaders)
        res.end(JSON.stringify({ error: 'Not found' }))
    }
  } catch (error) {
    console.error('Request error:', error)
    res.writeHead(500, corsHeaders)
    res.end(JSON.stringify({ error: 'Internal server error' }))
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n✅ OpenClaw API Server running at http://localhost:${PORT}`)
  console.log(`   Health check: http://localhost:${PORT}/health`)
  console.log(`   Agents:       http://localhost:${PORT}/api/agents`)
  console.log(`   Sessions:     http://localhost:${PORT}/api/sessions`)
  console.log(`   Logs:         http://localhost:${PORT}/api/logs`)
  console.log(`   Identity:     http://localhost:${PORT}/api/identity\n`)
})
