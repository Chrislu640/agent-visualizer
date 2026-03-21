// OpenClaw Gateway WebSocket 客户端
import { ClientResponse } from './types'
import * as ed from '@noble/ed25519'

const GATEWAY_URL = 'ws://127.0.0.1:18789'

// 设备身份信息（从 API 动态获取）
interface DeviceIdentity {
  deviceId: string
  publicKeyPem: string
  privateKeyPem: string
  token: string
  scopes?: string[]
}

let deviceIdentity: DeviceIdentity | null = null

function mergeStreamText(currentText: string, incomingText: string): string {
  if (!incomingText) return currentText
  if (!currentText) return incomingText

  if (incomingText.startsWith(currentText)) {
    return incomingText
  }

  if (currentText.endsWith(incomingText)) {
    return currentText
  }

  const maxOverlap = Math.min(currentText.length, incomingText.length)
  for (let overlap = maxOverlap; overlap > 0; overlap -= 1) {
    if (currentText.slice(-overlap) === incomingText.slice(0, overlap)) {
      return currentText + incomingText.slice(overlap)
    }
  }

  return currentText + incomingText
}

// 从 API 获取设备身份信息
async function fetchDeviceIdentity(): Promise<DeviceIdentity | null> {
  try {
    if (window.electron?.getDeviceIdentity) {
      const data = await window.electron.getDeviceIdentity()
      if (data) {
        return {
          deviceId: data.deviceId,
          publicKeyPem: data.publicKeyPem,
          privateKeyPem: data.privateKeyPem,
          token: data.token,
          scopes: data.scopes || ['operator.admin']
        }
      }
    }

    const response = await fetch('/api/identity')
    if (response.ok) {
      const data = await response.json()
      // 也返回 scopes 信息
      return {
        deviceId: data.deviceId,
        publicKeyPem: data.publicKeyPem,
        privateKeyPem: data.privateKeyPem,
        token: data.token,
        scopes: data.scopes || ['operator.admin']
      }
    }
  } catch (error) {
    console.error('Failed to fetch device identity:', error)
  }
  return null
}

// Ed25519 SPKI prefix for extracting raw public key
const ED25519_SPKI_PREFIX = new Uint8Array([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00])

// Derive raw public key (base64url) from PEM - extracts 32-byte Ed25519 key from SPKI
function derivePublicKeyRaw(publicKeyPem: string): string {
  const pem = publicKeyPem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\n/g, '')
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0))

  // Extract raw 32-byte key from SPKI structure
  let rawKey: Uint8Array
  if (der.length === ED25519_SPKI_PREFIX.length + 32 &&
      der.slice(0, ED25519_SPKI_PREFIX.length).every((b, i) => b === ED25519_SPKI_PREFIX[i])) {
    rawKey = der.slice(ED25519_SPKI_PREFIX.length)
  } else {
    rawKey = der
  }

  return base64UrlEncode(rawKey.buffer)
}

// Base64url encode without padding
function base64UrlEncode(buffer: ArrayBufferLike | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

// Sign payload with Ed25519 private key using @noble/ed25519
async function signPayload(privateKeyPem: string, payload: string): Promise<string> {
  // Extract raw 32-byte private key from PKCS#8 PEM
  const pem = privateKeyPem.trim()
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\n/g, '')
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0))

  // PKCS#8 structure for Ed25519: prefix (16 bytes) + raw private key (32 bytes)
  // The raw key starts at offset 16
  const rawPrivateKey = der.slice(-32)

  // Sign using @noble/ed25519
  const message = new TextEncoder().encode(payload)
  const signature = await ed.signAsync(message, rawPrivateKey)

  return base64UrlEncode(signature)
}

// Build device auth payload (v3 format)
function buildDeviceAuthPayload(params: {
  deviceId: string
  clientId: string
  clientMode: string
  role: string
  scopes: string[]
  signedAtMs: number
  token: string | null
  nonce: string
  platform: string
}): string {
  const scopes = params.scopes.join(',')
  const token = params.token ?? ''
  const platform = params.platform.toLowerCase()
  const deviceFamily = 'unknown'

  return [
    'v3',
    params.deviceId,
    params.clientId,
    params.clientMode,
    params.role,
    scopes,
    String(params.signedAtMs),
    token,
    params.nonce,
    platform,
    deviceFamily
  ].join('|')
}

export interface WSMessage {
  type: string
  sessionKey?: string
  message?: {
    role: string
    content: string
  }
}

// Agent 事件类型
export interface AgentEvent {
  type: 'agent' | 'chat' | 'lifecycle' | 'subagent_call' | 'agent_message' | 'agent_handoff'
  runId: string
  sessionKey: string
  text?: string
  delta?: string
  phase?: string
  timestamp: number
  // Agent-to-Agent 相关字段
  callerAgentId?: string
  callerAgentName?: string
  targetAgentId?: string
  targetAgentName?: string
  task?: string
  status?: 'pending' | 'running' | 'complete' | 'error'
  result?: string
  sourceAgentId?: string
  sourceAgentName?: string
  // 层级关系
  parentRunId?: string
  depth?: number
}

// 事件监听器类型
type EventListener = (event: AgentEvent) => void

// 网关协议帧类型
interface GatewayRequest {
  type: 'req'
  id: string
  method: string
  params?: any
}

interface SendChatOptions {
  sessionKey: string
  instruction: string
  idempotencyKey?: string
}

interface AwaitAgentResponseOptions {
  sessionId?: string
  timeoutMs?: number
}

interface AwaitAgentResponseResult {
  success: boolean
  sessionId?: string
  runId?: string
  text?: string
  error?: string
}

export function buildAgentSessionKey(agentId: string, sessionId: string = agentId): string {
  return `agent:${agentId}:${sessionId}`
}

export class GatewayClient {
  private ws: WebSocket | null = null
  private connected: boolean = false
  private authenticated: boolean = false
  private messageQueue: WSMessage[] = []
  private resolveQueue: Map<string, (value: any) => void> = new Map()
  private rejectQueue: Map<string, (error: Error) => void> = new Map()
  private messageId: number = 0
  private connectResolve: ((value: void) => void) | null = null
  private connectReject: ((error: Error) => void) | null = null
  private connectPromise: Promise<void> | null = null
  private connectTimeout: ReturnType<typeof setTimeout> | null = null
  private challengeNonce: string | null = null
  private eventListeners: Set<EventListener> = new Set()
  private responseText: Map<string, string> = new Map() // runId -> accumulated text
  private reconnectDelayMs: number = 1000
  private reconnectAvailableAt: number = 0

  private clearConnectTimeout() {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout)
      this.connectTimeout = null
    }
  }

  private resetSocketState() {
    if (this.ws) {
      this.ws.onopen = null
      this.ws.onclose = null
      this.ws.onerror = null
      this.ws.onmessage = null
    }

    this.ws = null
    this.connected = false
    this.authenticated = false
    this.challengeNonce = null
    this.clearConnectTimeout()
  }

  private resolveActiveConnect() {
    this.clearConnectTimeout()
    this.reconnectDelayMs = 1000
    this.reconnectAvailableAt = 0

    if (this.connectResolve) {
      this.connectResolve()
    }

    this.connectResolve = null
    this.connectReject = null
    this.connectPromise = null
  }

  private rejectActiveConnect(error: Error) {
    this.clearConnectTimeout()
    this.connected = false
    this.authenticated = false
    this.challengeNonce = null
    this.reconnectAvailableAt = Date.now() + this.reconnectDelayMs
    this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, 30000)

    if (this.connectReject) {
      this.connectReject(error)
    }

    this.connectResolve = null
    this.connectReject = null
    this.connectPromise = null
  }

  private armConnectTimeout() {
    this.clearConnectTimeout()
    this.connectTimeout = setTimeout(() => {
      if (!this.authenticated) {
        const socket = this.ws
        this.resetSocketState()
        socket?.close()
        this.rejectActiveConnect(new Error('Gateway connect timeout'))
      }
    }, 15000)
  }

  connect(): Promise<void> {
    if (this.connected && this.authenticated) {
      console.log('Already connected and authenticated')
      return Promise.resolve()
    }

    if (this.connectPromise) {
      return this.connectPromise
    }

    const waitMs = this.reconnectAvailableAt - Date.now()
    if (waitMs > 0) {
      return Promise.reject(new Error(`Gateway reconnect backoff in progress (${Math.ceil(waitMs / 1000)}s)`))
    }

    this.connectPromise = new Promise((resolve, reject) => {
      this.connectResolve = resolve
      this.connectReject = reject

      try {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.close()
        }

        this.ws = new WebSocket(GATEWAY_URL)
        this.armConnectTimeout()

        this.ws.onopen = () => {
          console.log('Gateway WebSocket connected')
          this.connected = true
          this.authenticated = false
          this.challengeNonce = null
          // 等待网关发送 connect.challenge 事件
        }

        this.ws.onerror = (error) => {
          console.error('Gateway WebSocket error:', error)
          this.resetSocketState()
          this.rejectActiveConnect(new Error('WebSocket connection failed'))
        }

        this.ws.onclose = (event) => {
          console.log('Gateway WebSocket disconnected:', event.code, event.reason)
          this.resetSocketState()
          if (this.connectPromise) {
            this.rejectActiveConnect(new Error(`Gateway WebSocket disconnected: ${event.code}`))
          }
        }

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)
            console.log('Received from Gateway:', data)
            this.handleMessage(data)
          } catch (error) {
            console.error('Failed to parse WebSocket message:', error)
          }
        }
      } catch (error) {
        this.resetSocketState()
        this.rejectActiveConnect(error as Error)
      }
    })

    return this.connectPromise
  }

  private handleMessage(data: any) {
    // 挑战事件 - 保存 nonce
    if (data.type === 'event' && data.event === 'connect.challenge' && data.payload) {
      const { nonce } = data.payload
      if (nonce) {
        this.challengeNonce = nonce
        console.log('Received challenge nonce:', nonce)
        // 收到挑战后发送 connect 请求
        this.sendConnectRequest()
      }
      return
    }

    // 认证成功
    if (data.type === 'res' && data.id === 'connect_1' && data.ok) {
      console.log('Gateway authenticated successfully')
      this.authenticated = true
      this.resolveActiveConnect()
      // 处理队列中的消息
      this.messageQueue.forEach(msg => this.sendMessage(msg))
      this.messageQueue = []
      return
    }

    // 认证失败或其他错误
    if (data.type === 'res' && data.id === 'connect_1' && !data.ok) {
      console.error('Gateway authentication error:', data.error)
      this.resetSocketState()
      this.rejectActiveConnect(new Error(data.error?.message || 'Gateway authentication failed'))
      return
    }

    // 处理 JSON-RPC 响应
    if (data.type === 'res' && data.id && this.resolveQueue.has(data.id)) {
      const resolve = this.resolveQueue.get(data.id)!
      const reject = this.rejectQueue.get(data.id)
      this.resolveQueue.delete(data.id)
      this.rejectQueue.delete(data.id)

      if (data.error) {
        reject?.(new Error(data.error.message || data.error))
      } else {
        resolve(data.payload || {})
      }
      return
    }

    // 处理 agent 事件 - 包含 assistant 的流式响应
    if (data.type === 'event' && data.event === 'agent' && data.payload) {
      const payload = data.payload
      if (payload.stream === 'assistant' && payload.data) {
        const runId = payload.runId
        const delta = payload.data.delta || ''

        // 累积文本
        const currentText = this.responseText.get(runId) || ''
        const newText = mergeStreamText(currentText, delta)
        this.responseText.set(runId, newText)

        // 通知监听器
        this.notifyListeners({
          type: 'agent',
          runId,
          sessionKey: payload.sessionKey,
          text: newText,
          delta,
          timestamp: payload.ts
        })
      }
      // lifecycle 事件
      if (payload.stream === 'lifecycle' && payload.data) {
        this.notifyListeners({
          type: 'lifecycle',
          runId: payload.runId,
          sessionKey: payload.sessionKey,
          phase: payload.data.phase,
          timestamp: payload.ts
        })
      }
      return
    }

    // 处理 chat 事件
    if (data.type === 'event' && data.event === 'chat' && data.payload) {
      const payload = data.payload
      if (payload.message && payload.message.role === 'assistant') {
        const content = payload.message.content
        let text = ''
        if (Array.isArray(content)) {
          text = content.map((c: any) => c.text || '').join('')
        } else if (typeof content === 'string') {
          text = content
        }

        if (text) {
          this.notifyListeners({
            type: 'chat',
            runId: payload.runId,
            sessionKey: payload.sessionKey,
            text,
            timestamp: payload.message.timestamp || payload.ts
          })
        }
      }
      return
    }

    // 处理 subagent_call 事件 - Agent 调用 Subagent
    if (data.type === 'event' && data.event === 'subagent_call' && data.payload) {
      const payload = data.payload
      this.notifyListeners({
        type: 'subagent_call',
        runId: payload.runId,
        sessionKey: payload.sessionKey,
        callerAgentId: payload.callerAgentId,
        callerAgentName: payload.callerAgentName,
        targetAgentId: payload.targetAgentId,
        targetAgentName: payload.targetAgentName,
        task: payload.task,
        status: payload.status || 'pending',
        timestamp: payload.ts
      })
      return
    }

    // 处理 agent_message 事件 - Agent 之间的消息传递
    if (data.type === 'event' && data.event === 'agent_message' && data.payload) {
      const payload = data.payload
      this.notifyListeners({
        type: 'agent_message',
        runId: payload.runId,
        sessionKey: payload.sessionKey,
        sourceAgentId: payload.sourceAgentId,
        sourceAgentName: payload.sourceAgentName,
        targetAgentId: payload.targetAgentId,
        targetAgentName: payload.targetAgentName,
        text: payload.text || payload.message,
        timestamp: payload.ts,
        parentRunId: payload.parentRunId,
        depth: payload.depth
      })
      return
    }

    // 处理 agent_handoff 事件 - Agent 之间的任务交接
    if (data.type === 'event' && data.event === 'agent_handoff' && data.payload) {
      const payload = data.payload
      this.notifyListeners({
        type: 'agent_handoff',
        runId: payload.runId,
        sessionKey: payload.sessionKey,
        sourceAgentId: payload.sourceAgentId,
        sourceAgentName: payload.sourceAgentName,
        targetAgentId: payload.targetAgentId,
        targetAgentName: payload.targetAgentName,
        text: payload.summary || payload.text,
        result: payload.result,
        timestamp: payload.ts
      })
      return
    }
  }

  // 添加事件监听器
  addEventListener(listener: EventListener): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  // 移除事件监听器
  removeEventListener(listener: EventListener): void {
    this.eventListeners.delete(listener)
  }

  // 通知所有监听器
  private notifyListeners(event: AgentEvent): void {
    this.eventListeners.forEach(listener => {
      try {
        listener(event)
      } catch (error) {
        console.error('Error in event listener:', error)
      }
    })
  }

  // 清除指定 runId 的响应文本
  clearResponseText(runId: string): void {
    this.responseText.delete(runId)
  }

  private async sendConnectRequest() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.challengeNonce) {
      return
    }

    // 获取设备身份信息
    if (!deviceIdentity) {
      deviceIdentity = await fetchDeviceIdentity()
    }

    if (!deviceIdentity) {
      console.error('Failed to get device identity')
      if (this.connectReject) {
        this.connectReject(new Error('Failed to get device identity'))
      }
      return
    }

    const scopes = deviceIdentity.scopes || ['operator.admin']
    const signedAtMs = Date.now()
    const role = 'operator'
    const platform = 'darwin'  // 使用 darwin 与 openclaw 一致

    // Build device auth payload and sign it
    const payload = buildDeviceAuthPayload({
      deviceId: deviceIdentity.deviceId,
      clientId: 'cli',
      clientMode: 'cli',
      role,
      scopes,
      signedAtMs,
      token: deviceIdentity.token,
      nonce: this.challengeNonce,
      platform
    })

    const signature = await signPayload(deviceIdentity.privateKeyPem, payload)
    const publicKeyRaw = derivePublicKeyRaw(deviceIdentity.publicKeyPem)

    const request: GatewayRequest = {
      type: 'req',
      id: 'connect_1',
      method: 'connect',
      params: {
        minProtocol: 3,
        maxProtocol: 3,
        client: {
          id: 'cli',
          displayName: 'Agent Visualizer',
          version: '1.0.0',
          platform,
          mode: 'cli',
          deviceFamily: 'unknown'
        },
        scopes,
        auth: {
          token: deviceIdentity.token
        },
        device: {
          id: deviceIdentity.deviceId,
          publicKey: publicKeyRaw,
          signature,
          signedAt: signedAtMs,
          nonce: this.challengeNonce
        }
      }
    }

    this.ws.send(JSON.stringify(request))
  }

  private async sendChatRequest({ sessionKey, instruction, idempotencyKey }: SendChatOptions): Promise<any> {
    await this.connect()

    return new Promise((resolve, reject) => {
      const id = `msg_${++this.messageId}`

      const payload: GatewayRequest = {
        type: 'req',
        id,
        method: 'chat.send',
        params: {
          sessionKey,
          message: instruction,
          idempotencyKey: idempotencyKey || `msg_${Date.now()}`
        }
      }

      if (this.ws?.readyState === WebSocket.OPEN) {
        console.log('Sending chat.send request:', payload)
        this.ws.send(JSON.stringify(payload))
        this.resolveQueue.set(id, resolve)
        this.rejectQueue.set(id, reject)

        setTimeout(() => {
          if (this.resolveQueue.has(id)) {
            console.log('Request timeout for:', id)
            this.resolveQueue.delete(id)
            this.rejectQueue.delete(id)
            reject(new Error('Request timeout'))
          }
        }, 60000)
      } else {
        console.error('WebSocket not open, readyState:', this.ws?.readyState)
        reject(new Error('WebSocket not open'))
      }
    })
  }

  private sendMessage(message: WSMessage): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = `msg_${++this.messageId}`

      const payload: GatewayRequest = {
        type: 'req',
        id,
        method: 'send',
        params: {
          sessionKey: message.sessionKey,
          message: {
            role: 'user',
            content: message.message?.content || ''
          }
        }
      }

      if (this.connected && this.authenticated && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(payload))
        this.resolveQueue.set(id, resolve)
        this.rejectQueue.set(id, reject)

        // 设置超时
        setTimeout(() => {
          if (this.resolveQueue.has(id)) {
            this.resolveQueue.delete(id)
            this.rejectQueue.delete(id)
            reject(new Error('Request timeout'))
          }
        }, 60000) // 60 秒超时
      } else {
        // 加入队列
        if (!this.connected || !this.authenticated) {
          this.messageQueue.push(message)
          if (!this.connected) {
            this.connect()
          }
        }
        reject(new Error('Not connected or not authenticated'))
      }
    })
  }

  async sendMessageToAgent(agentId: string, instruction: string, sessionId?: string): Promise<ClientResponse> {
    const sessionKey = buildAgentSessionKey(agentId, sessionId)
    const idempotencyKey = `msg_${Date.now()}`

    console.log('sendMessageToAgent called:', { agentId, sessionKey, instruction })

    try {
      const response = await this.sendChatRequest({ sessionKey, instruction, idempotencyKey })

      console.log('chat.send response:', response)

      return {
        success: true,
        sessionId: sessionKey,
        message: response
      }
    } catch (error) {
      console.error('Failed to send message to agent:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  async awaitAgentResponse(
    agentId: string,
    instruction: string,
    options: AwaitAgentResponseOptions = {}
  ): Promise<AwaitAgentResponseResult> {
    const sessionId = options.sessionId || `${agentId}-${Date.now().toString(36)}`
    const sessionKey = buildAgentSessionKey(agentId, sessionId)
    const timeoutMs = options.timeoutMs ?? 90000

    return new Promise(async (resolve) => {
      let latestText = ''
      let resolvedRunId: string | undefined
      let sawLifecycle = false
      let finished = false
      let chatFallbackTimer: ReturnType<typeof setTimeout> | null = null

      const cleanup = () => {
        if (chatFallbackTimer) {
          clearTimeout(chatFallbackTimer)
          chatFallbackTimer = null
        }
        clearTimeout(timeoutTimer)
        removeListener()
      }

      const finish = (result: AwaitAgentResponseResult) => {
        if (finished) return
        finished = true
        cleanup()
        resolve(result)
      }

      const armChatFallback = () => {
        if (chatFallbackTimer) {
          clearTimeout(chatFallbackTimer)
        }

        if (sawLifecycle) {
          return
        }

        chatFallbackTimer = setTimeout(() => {
          const text = latestText.trim()
          finish({
            success: text.length > 0,
            sessionId: sessionKey,
            runId: resolvedRunId,
            text,
            error: text.length > 0 ? undefined : 'Agent 未返回可用内容'
          })
        }, 1200)
      }

      const timeoutTimer = setTimeout(() => {
        finish({
          success: false,
          sessionId: sessionKey,
          runId: resolvedRunId,
          text: latestText.trim() || undefined,
          error: '等待 Agent 优化提示词超时'
        })
      }, timeoutMs)

      const removeListener = this.addEventListener((event) => {
        if (event.sessionKey !== sessionKey) {
          return
        }

        if (resolvedRunId && event.runId !== resolvedRunId) {
          return
        }

        if (!resolvedRunId && event.runId) {
          resolvedRunId = event.runId
        }

        if ((event.type === 'agent' || event.type === 'chat') && event.text) {
          latestText = event.text
          armChatFallback()
          return
        }

        if (event.type === 'lifecycle') {
          sawLifecycle = true

          if (event.phase === 'error') {
            finish({
              success: false,
              sessionId: sessionKey,
              runId: resolvedRunId,
              text: latestText.trim() || undefined,
              error: latestText.trim() || 'Agent 优化提示词失败'
            })
            return
          }

          if (event.phase === 'complete' || event.phase === 'end') {
            const text = latestText.trim()
            finish({
              success: text.length > 0,
              sessionId: sessionKey,
              runId: resolvedRunId,
              text,
              error: text.length > 0 ? undefined : 'Agent 未返回可用内容'
            })
          }
        }
      })

      try {
        const response = await this.sendChatRequest({
          sessionKey,
          instruction,
          idempotencyKey: `await_${Date.now()}`
        })

        if (response?.runId) {
          resolvedRunId = response.runId
        }
      } catch (error) {
        finish({
          success: false,
          sessionId: sessionKey,
          error: error instanceof Error ? error.message : '发送优化请求失败'
        })
      }
    })
  }

  disconnect() {
    const socket = this.ws
    this.resetSocketState()
    this.connectResolve = null
    this.connectReject = null
    this.connectPromise = null
    this.messageQueue = []
    socket?.close()
  }

  isConnected(): boolean {
    return this.connected && this.authenticated && this.ws?.readyState === WebSocket.OPEN
  }
}

// 单例实例
let gatewayClient: GatewayClient | null = null

export function getGatewayClient(): GatewayClient {
  if (!gatewayClient) {
    gatewayClient = new GatewayClient()
  }
  return gatewayClient
}
