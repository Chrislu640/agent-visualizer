// 消息持久化存储

import type { Message, AgentCall } from './types'

const STORAGE_KEY = 'openclaw_chat_messages'
const CALLS_STORAGE_KEY = 'openclaw_agent_calls'
const AGENT_HISTORY_KEY = 'openclaw_agent_history' // 按agent存储历史
const MAX_MESSAGES = 200 // 最多保存200条消息
const MAX_MESSAGES_PER_AGENT = 100 // 每个agent最多保存100条消息

export interface StoredConversation {
  messages: Message[]
  agentCalls: AgentCall[]
  selectedAgent: string
  selectedAgents: string[]
  teamMode: boolean
  conversationMode: string
  savedAt: number
}

// 按agentId保存对话历史
export function saveAgentConversation(agentId: string, messages: Message[]): void {
  try {
    const allHistory = loadAllAgentHistory()
    const messagesToSave = messages.slice(-MAX_MESSAGES_PER_AGENT)

    allHistory[agentId] = {
      messages: messagesToSave,
      savedAt: Date.now()
    }

    localStorage.setItem(AGENT_HISTORY_KEY, JSON.stringify(allHistory))
  } catch (error) {
    console.error('Failed to save agent conversation:', error)
  }
}

// 加载指定agent的对话历史
export function loadAgentConversation(agentId: string): { messages: Message[], savedAt: number } | null {
  try {
    const allHistory = loadAllAgentHistory()
    const history = allHistory[agentId]

    if (!history || !history.messages || history.messages.length === 0) {
      return null
    }

    // 检查是否过期（7天）
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
    if (Date.now() - history.savedAt > SEVEN_DAYS) {
      delete allHistory[agentId]
      localStorage.setItem(AGENT_HISTORY_KEY, JSON.stringify(allHistory))
      return null
    }

    return history
  } catch (error) {
    console.error('Failed to load agent conversation:', error)
    return null
  }
}

// 加载所有agent的历史
export function loadAllAgentHistory(): Record<string, { messages: Message[], savedAt: number }> {
  try {
    const data = localStorage.getItem(AGENT_HISTORY_KEY)
    if (!data) return {}
    return JSON.parse(data)
  } catch {
    return {}
  }
}

// 清除指定agent的对话历史
export function clearAgentConversation(agentId: string): void {
  try {
    const allHistory = loadAllAgentHistory()
    delete allHistory[agentId]
    localStorage.setItem(AGENT_HISTORY_KEY, JSON.stringify(allHistory))
  } catch (error) {
    console.error('Failed to clear agent conversation:', error)
  }
}

// 删除指定agent的单条消息
export function deleteMessageFromAgent(agentId: string, messageId: string): void {
  try {
    const allHistory = loadAllAgentHistory()
    const history = allHistory[agentId]
    if (history && history.messages) {
      history.messages = history.messages.filter(m => m.id !== messageId)
      allHistory[agentId] = history
      localStorage.setItem(AGENT_HISTORY_KEY, JSON.stringify(allHistory))
    }
  } catch (error) {
    console.error('Failed to delete message from agent:', error)
  }
}

// 清除所有agent的对话历史
export function clearAllAgentConversations(): void {
  try {
    localStorage.removeItem(AGENT_HISTORY_KEY)
  } catch (error) {
    console.error('Failed to clear all agent conversations:', error)
  }
}

// 保存对话到 localStorage
export function saveConversation(data: {
  messages: Message[]
  agentCalls: AgentCall[]
  selectedAgent: string
  selectedAgents: string[]
  teamMode: boolean
  conversationMode: string
}): void {
  try {
    // 只保存最近的消息
    const messagesToSave = data.messages.slice(-MAX_MESSAGES)

    const conversation: StoredConversation = {
      messages: messagesToSave,
      agentCalls: data.agentCalls,
      selectedAgent: data.selectedAgent,
      selectedAgents: data.selectedAgents,
      teamMode: data.teamMode,
      conversationMode: data.conversationMode,
      savedAt: Date.now()
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversation))
  } catch (error) {
    console.error('Failed to save conversation:', error)
  }
}

// 从 localStorage 加载对话
export function loadConversation(): StoredConversation | null {
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    if (!data) return null

    const conversation = JSON.parse(data) as StoredConversation

    // 检查是否过期（7天）
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
    if (Date.now() - conversation.savedAt > SEVEN_DAYS) {
      clearConversation()
      return null
    }

    return conversation
  } catch (error) {
    console.error('Failed to load conversation:', error)
    return null
  }
}

// 清除保存的对话
export function clearConversation(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(CALLS_STORAGE_KEY)
  } catch (error) {
    console.error('Failed to clear conversation:', error)
  }
}

// 检查是否有保存的对话
export function hasStoredConversation(): boolean {
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    if (!data) return false

    const conversation = JSON.parse(data) as StoredConversation
    return conversation.messages && conversation.messages.length > 0
  } catch {
    return false
  }
}

// 获取保存时间
export function getSavedTime(): Date | null {
  try {
    const data = localStorage.getItem(STORAGE_KEY)
    if (!data) return null

    const conversation = JSON.parse(data) as StoredConversation
    return new Date(conversation.savedAt)
  } catch {
    return null
  }
}

// 格式化保存时间
export function formatSavedTime(): string {
  const savedAt = getSavedTime()
  if (!savedAt) return ''

  return formatTimeDiff(savedAt)
}

// 格式化指定agent的保存时间
export function formatAgentSavedTime(agentId: string): string {
  const history = loadAgentConversation(agentId)
  if (!history) return ''

  return formatTimeDiff(new Date(history.savedAt))
}

// 格式化时间差
function formatTimeDiff(savedAt: Date): string {
  const now = new Date()
  const diff = now.getTime() - savedAt.getTime()

  // 小于1分钟
  if (diff < 60 * 1000) {
    return '刚刚'
  }

  // 小于1小时
  if (diff < 60 * 60 * 1000) {
    const minutes = Math.floor(diff / (60 * 1000))
    return `${minutes}分钟前`
  }

  // 小于24小时
  if (diff < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(diff / (60 * 60 * 1000))
    return `${hours}小时前`
  }

  // 超过24小时
  return savedAt.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// 导出对话为 Markdown 格式
export function exportToMarkdown(agentName: string, messages: Message[]): string {
  const lines: string[] = [
    `# ${agentName} 对话记录`,
    '',
    `> 导出时间: ${new Date().toLocaleString('zh-CN')}`,
    '',
    '---',
    ''
  ]

  messages.forEach(msg => {
    const time = new Date(msg.timestamp).toLocaleString('zh-CN')
    const roleLabel = msg.role === 'user' ? '👤 用户' : `🤖 ${msg.agentName || 'Agent'}`

    lines.push(`## ${roleLabel}`)
    lines.push(`*${time}*`)
    lines.push('')
    lines.push(msg.content)
    lines.push('')
    lines.push('---')
    lines.push('')
  })

  return lines.join('\n')
}

// 导出对话为 JSON 格式
export function exportToJSON(agentName: string, messages: Message[]): string {
  const data = {
    agentName,
    exportedAt: new Date().toISOString(),
    messageCount: messages.length,
    messages: messages.map(msg => ({
      role: msg.role,
      content: msg.content,
      timestamp: new Date(msg.timestamp).toISOString(),
      agentName: msg.agentName,
      status: msg.status
    }))
  }

  return JSON.stringify(data, null, 2)
}

// 下载文件
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}