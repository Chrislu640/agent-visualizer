// 浏览器环境下的 API - 连接本地 API 服务器获取真实数据
// 开发环境使用 Vite 代理，生产环境使用绝对路径

const API_BASE = '/api'

async function fetchAPI(endpoint: string) {
  try {
    const res = await fetch(`${API_BASE}${endpoint}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch (error) {
    console.warn(`API fetch failed for ${endpoint}:`, error)
    return null
  }
}

export const browserAPI = {
  getAgents: async () => {
    const data = await fetchAPI('/agents')
    return data || []
  },

  getSubagentRuns: async () => {
    const data = await fetchAPI('/subagent-runs')
    return data || {}
  },

  getSessions: async () => {
    const data = await fetchAPI('/sessions')
    return data || []
  },

  getGatewayLogs: async (lines = 100) => {
    const data = await fetchAPI(`/logs?lines=${lines}`)
    return data || []
  },

  watchLogs: async () => {
    console.log('Log watching requires Electron')
    return false
  },

  onLogChanged: (_callback: () => void) => {
    console.log('Log watching requires Electron')
  },

  // 浏览器环境下的 openPath（功能有限）
  openPath: async (path: string) => {
    // 尝试打开 file:// URL
    try {
      const fileUrl = path.startsWith('/') ? `file://${path}` : path
      window.open(fileUrl, '_blank')
      return { success: true }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  },

  showInFinder: async (_path: string) => {
    return { success: false, error: '浏览器环境不支持此功能' }
  }
}

// 自动轮询更新（每 5 秒）
let pollInterval: ReturnType<typeof setInterval> | null = null
export function startPolling(callback: () => void, intervalMs = 5000) {
  if (pollInterval) clearInterval(pollInterval)
  pollInterval = setInterval(callback, intervalMs)
  return () => {
    if (pollInterval) clearInterval(pollInterval)
  }
}
