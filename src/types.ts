/// <reference types="vite/client" />

interface Agent {
  id: string
  name: string
  workspace?: string
  agentDir?: string
  model?: string
  subagents?: {
    allowAgents?: string[]
  }
  tools?: {
    profile?: string
  }
}

interface SubagentRun {
  runId: string
  childSessionKey: string
  controllerSessionKey: string
  requesterSessionKey: string
  task?: string
  createdAt: number
  startedAt?: number
  endedAt?: number
  outcome?: {
    status: string
  }
  endedReason?: string
  frozenResultText?: string
}

interface SessionEvent {
  type: string
  id: string
  parentId?: string
  timestamp: string
  message?: {
    role: string
    content: Array<{ type: string; text: string }>
  }
  toolName?: string
}

interface SessionData {
  agentId: string
  file: string
  updatedAt: string
  events: SessionEvent[]
}

interface ElectronAPI {
  getAgents: () => Promise<Agent[]>
  getSubagentRuns: () => Promise<{ [key: string]: SubagentRun }>
  getSessions: () => Promise<SessionData[]>
  getGatewayLogs: (lines?: number) => Promise<string[]>
  watchLogs: () => Promise<boolean>
  getDeviceIdentity: () => Promise<{
    deviceId: string
    publicKeyPem: string
    privateKeyPem: string
    token: string
    scopes?: string[]
  } | null>
  onLogChanged: (callback: (data: { path: string }) => void) => void
  openPath: (path: string) => Promise<{ success: boolean; error?: string }>
  showInFinder: (path: string) => Promise<{ success: boolean; error?: string }>
  // 代理管理
  createAgent: (config: {
    name: string
    model?: string
    workspace?: string
    parentAgentId?: string
  }) => Promise<{ success: boolean; agent?: Agent; error?: string }>
  updateAgent: (agentId: string, updates: {
    name?: string
    model?: string
    workspace?: string
  }) => Promise<{ success: boolean; agent?: Agent; error?: string }>
  deleteAgent: (agentId: string) => Promise<{ success: boolean; error?: string }>
  addSubagent: (parentId: string, childId: string) => Promise<{ success: boolean; error?: string }>
  removeSubagent: (parentId: string, childId: string) => Promise<{ success: boolean; error?: string }>
  // 代理文档
  getAvailableModels: () => Promise<{ id: string; name: string; provider: string }[]>
  getAgentDocuments: (agentId: string) => Promise<{ success: boolean; documents?: { name: string; path: string; size: number; exists: boolean }[]; error?: string }>
  getAgentDocument: (agentId: string, docName: string) => Promise<{ success: boolean; content?: string; exists?: boolean; error?: string }>
  setAgentDocument: (agentId: string, docName: string, content: string) => Promise<{ success: boolean; error?: string }>
  // 文生图
  textToImageOptimize: (agentId: string, description: string) => Promise<{ success: boolean; optimizedPrompt?: string; error?: string }>
  textToImageGenerate: (prompt: string, originalDescription: string) => Promise<{ success: boolean; image?: GeneratedImage; error?: string }>
  textToImageList: () => Promise<GeneratedImage[]>
  textToImageDelete: (id: string) => Promise<{ success: boolean; error?: string }>
  textToImageCheckAuth: () => Promise<{ isAuthenticated: boolean; error?: string }>
  textToImageOpenLogin: () => Promise<{ success: boolean; error?: string }>
  onTextToImageProgress: (callback: (message: string) => void) => () => void
}

declare global {
  interface Window {
    electron?: ElectronAPI
  }
}

export interface ClientRequest {
  agentId: string
  instruction: string
}

export interface ClientResponse {
  success: boolean
  sessionId?: string
  message?: any
  error?: string
}

// 对话模式
export type ConversationMode = 'user-agent' | 'hierarchical' | 'parallel' | 'chain'

// Agent 角色
export type AgentRole = 'user' | 'assistant' | 'system' | 'agent' | 'tool' | 'subagent'

// 聊天相关类型
export interface Message {
  id: string
  role: AgentRole
  content: string
  timestamp: number
  agentId?: string
  agentName?: string
  status: 'pending' | 'streaming' | 'complete' | 'error'
  favorited?: boolean            // 是否收藏
  // Agent-to-Agent 相关字段
  parentMessageId?: string      // 父消息 ID（用于层级嵌套）
  depth?: number                // 嵌套深度
  callType?: 'request' | 'response' | 'delegation' | 'handoff'
  targetAgentId?: string        // 目标 agent（当 agent 向另一个 agent 发送消息时）
  sourceAgentId?: string        // 来源 agent
}

// Agent 之间的调用关系
export interface AgentCall {
  id: string
  callerAgentId: string         // 调用者 agent
  callerAgentName: string
  targetAgentId: string         // 被调用 agent
  targetAgentName: string
  task: string                  // 分配的任务
  status: 'pending' | 'running' | 'complete' | 'error'
  createdAt: number
  startedAt?: number
  completedAt?: number
  result?: string               // 执行结果
  runId?: string                // 关联的 runId
}

// Agent 对话线程
export interface AgentThread {
  id: string
  rootMessageId: string         // 根消息 ID
  participants: string[]        // 参与的 agent IDs
  messages: Message[]
  mode: ConversationMode
  createdAt: number
  updatedAt: number
}

export interface Conversation {
  id: string
  agentId: string
  messages: Message[]
  createdAt: number
  updatedAt: number
}

// ========== 文生图相关类型 ==========

export interface GeneratedImage {
  id: string
  prompt: string
  originalDescription: string
  filePath: string
  createdAt: number
  status: 'generating' | 'complete' | 'error'
  error?: string
}

export interface TextToImageStatus {
  phase: 'idle' | 'optimizing' | 'generating' | 'downloading' | 'complete' | 'error'
  message: string
  progress?: number
}

export type { Agent, SubagentRun, SessionEvent, SessionData, ElectronAPI }
