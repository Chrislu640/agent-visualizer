import { useState, useEffect, useRef, useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { buildAgentSessionKey, getGatewayClient } from '../websocket-client'
import { loadAgentConversation, saveAgentConversation, clearAgentConversation, formatAgentSavedTime, deleteMessageFromAgent, exportToMarkdown, exportToJSON, downloadFile } from '../message-storage'
import type { Agent, Message } from '../types'
import './ChatPanel.css'

interface ChatPanelProps {
  agents: Agent[]
  selectedAgentId: string | null
  onSelectAgent: (agentId: string | null) => void
}

// 检测是否为本地路径
function isLocalPath(text: string): boolean {
  return /^(\/[\w.\-\/]+|(?:[a-zA-Z]:\\[\w.\-\\]+)|~\/[\w.\-\/]+)/.test(text)
}

// 提取路径
function extractPath(text: string): string {
  return text.replace(/[.,;:!?)]+$/, '').trim()
}

// 打开本地路径
async function openLocalPath(path: string): Promise<void> {
  let normalizedPath = extractPath(path)

  if (window.electron?.openPath) {
    const result = await window.electron.openPath(normalizedPath)
    if (!result.success) {
      alert(`无法打开: ${result.error || '文件不存在'}`)
    }
    return
  }

  try {
    await navigator.clipboard.writeText(normalizedPath)
    alert(`路径已复制: ${normalizedPath}`)
  } catch {
    alert(`请在 Finder 中打开: ${normalizedPath}`)
  }
}

// 消息分组接口
interface MessageGroup {
  label: string
  messages: Message[]
}

// 按日期分组消息
function groupMessagesByDate(messages: Message[]): MessageGroup[] {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 86400000)
  const weekAgo = new Date(today.getTime() - 7 * 86400000)

  const groups: Record<string, Message[]> = {
    '今天': [],
    '昨天': [],
    '本周': [],
    '更早': []
  }

  messages.forEach(msg => {
    const msgDate = new Date(msg.timestamp)
    if (msgDate >= today) groups['今天'].push(msg)
    else if (msgDate >= yesterday) groups['昨天'].push(msg)
    else if (msgDate >= weekAgo) groups['本周'].push(msg)
    else groups['更早'].push(msg)
  })

  return [
    { label: '今天', messages: groups['今天'] },
    { label: '昨天', messages: groups['昨天'] },
    { label: '本周', messages: groups['本周'] },
    { label: '更早', messages: groups['更早'] }
  ].filter(g => g.messages.length > 0)
}

// 导出对话
function useExportHandler(
  selectedAgentId: string | null,
  messages: Message[],
  agents: Agent[]
) {
  return (format: 'md' | 'json') => {
    if (!selectedAgentId || messages.length === 0) return

    const agent = agents.find(a => a.id === selectedAgentId)
    const agentName = agent?.name || 'Agent'
    const timestamp = new Date().toISOString().slice(0, 10)

    if (format === 'md') {
      const content = exportToMarkdown(agentName, messages)
      downloadFile(content, `${agentName}_对话_${timestamp}.md`, 'text/markdown')
    } else {
      const content = exportToJSON(agentName, messages)
      downloadFile(content, `${agentName}_对话_${timestamp}.json`, 'application/json')
    }
  }
}

export default function ChatPanel({ agents, selectedAgentId, onSelectAgent }: ChatPanelProps) {
  const [instruction, setInstruction] = useState('')
  // 每个agent的消息历史
  const [messagesByAgent, setMessagesByAgent] = useState<Map<string, Message[]>>(new Map())
  const [isStreaming, setIsStreaming] = useState(false)
  const [streamingContent, setStreamingContent] = useState('')
  const [loadedFromStorage, setLoadedFromStorage] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showExportMenu, setShowExportMenu] = useState(false)
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  const [isScrolledUp, setIsScrolledUp] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const streamingContentRef = useRef('')
  const lastRunIdRef = useRef<string | null>(null)
  const responseContentRef = useRef<HTMLDivElement>(null)
  const userScrolledRef = useRef(false)
  const skipNextScrollRef = useRef(false)
  const activeSessionKeyRef = useRef<string | null>(null)

  // 当前agent的消息
  const messages = selectedAgentId ? (messagesByAgent.get(selectedAgentId) || []) : []

  // 导出处理
  const handleExport = useExportHandler(selectedAgentId, messages, agents)

  // 保持 ref 同步
  useEffect(() => {
    streamingContentRef.current = streamingContent
  }, [streamingContent])

  useEffect(() => {
    activeSessionKeyRef.current = selectedAgentId ? buildAgentSessionKey(selectedAgentId) : null
  }, [selectedAgentId])

  // 加载所有agent的历史对话
  useEffect(() => {
    const allMessages = new Map<string, Message[]>()
    agents.forEach(agent => {
      const saved = loadAgentConversation(agent.id)
      if (saved && saved.messages.length > 0) {
        const fixedMessages = saved.messages.map(m => ({
          ...m,
          status: m.status === 'streaming' ? 'complete' : m.status
        }))
        allMessages.set(agent.id, fixedMessages)
      }
    })
    setMessagesByAgent(allMessages)

    // 如果当前选中的agent有历史消息，设置标记
    if (selectedAgentId && allMessages.has(selectedAgentId)) {
      setLoadedFromStorage(true)
    }
  }, [agents])

  // 切换agent时加载历史
  useEffect(() => {
    if (selectedAgentId) {
      const saved = loadAgentConversation(selectedAgentId)
      if (saved && saved.messages.length > 0) {
        setLoadedFromStorage(true)
        // 如果内存中没有这个agent的消息，从存储加载
        if (!messagesByAgent.has(selectedAgentId)) {
          const fixedMessages = saved.messages.map(m => ({
            ...m,
            status: m.status === 'streaming' ? 'complete' : m.status
          }))
          setMessagesByAgent(prev => new Map(prev).set(selectedAgentId, fixedMessages))
        }
      } else {
        setLoadedFromStorage(false)
      }
      // 切换 agent 时重置滚动状态，跳过自动滚动
      userScrolledRef.current = false
      setIsScrolledUp(false)
      skipNextScrollRef.current = true
    }
  }, [selectedAgentId])

  // 自动保存当前agent的消息
  useEffect(() => {
    if (selectedAgentId && messages.length > 0) {
      const timer = setTimeout(() => {
        saveAgentConversation(selectedAgentId, messages)
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [messages, selectedAgentId])

  // 监听 WebSocket 事件
  useEffect(() => {
    const client = getGatewayClient()

    const removeListener = client.addEventListener((event) => {
      if (!activeSessionKeyRef.current || event.sessionKey !== activeSessionKeyRef.current) {
        return
      }

      // lifecycle 事件
      if (event.type === 'lifecycle') {
        if (event.phase === 'complete' || event.phase === 'error' || event.phase === 'end') {
          // 完成 streaming，保存到消息列表
          const content = streamingContentRef.current

          if (content && selectedAgentId) {
            const agent = agents.find(a => a.id === selectedAgentId)
            const agentMessage: Message = {
              id: `agent_${Date.now()}`,
              role: 'assistant',
              content: content,
              timestamp: Date.now(),
              agentId: selectedAgentId,
              agentName: agent?.name,
              status: 'complete'
            }

            setMessagesByAgent(prev => {
              const newMap = new Map(prev)
              const currentMessages = newMap.get(selectedAgentId) || []
              const newMessages = [...currentMessages, agentMessage]
              newMap.set(selectedAgentId, newMessages)
              // 立即保存到 localStorage
              saveAgentConversation(selectedAgentId, newMessages)
              return newMap
            })
          }
          setIsStreaming(false)
          setStreamingContent('')
          lastRunIdRef.current = null
          client.clearResponseText(event.runId)
        }
        return
      }

      // agent 事件 - 流式输出
      if (event.type === 'agent' && event.text) {
        // 记录 runId
        if (event.runId) {
          lastRunIdRef.current = event.runId
        }

        setStreamingContent(event.text)
        setIsStreaming(event.phase !== 'complete' && event.phase !== 'end')
      }
    })

    return () => {
      removeListener()
    }
  }, [selectedAgentId, agents])

  // 滚动到底部（仅在用户未手动滚动时）
  useEffect(() => {
    const container = responseContentRef.current
    if (!container) return

    // 如果是切换 agent 后的第一次，跳过滚动
    if (skipNextScrollRef.current) {
      skipNextScrollRef.current = false
      return
    }

    // 只在用户没有手动滚动时自动滚动
    if (!userScrolledRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, streamingContent])

  // 监听用户滚动行为
  useEffect(() => {
    const container = responseContentRef.current
    if (!container) return

    const handleScroll = () => {
      // 检查是否在底部附近
      const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100
      // 如果不在底部，标记为用户手动滚动
      if (!isNearBottom) {
        userScrolledRef.current = true
        setIsScrolledUp(true)
      } else {
        // 用户滚动回底部时，重置标记
        userScrolledRef.current = false
        setIsScrolledUp(false)
      }
    }

    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [])

  // 滚动到底部
  const scrollToBottom = () => {
    userScrolledRef.current = false
    setIsScrolledUp(false)
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // 发送指令
  const handleSend = async () => {
    if (!instruction.trim() || !selectedAgentId || isStreaming) return

    // 发送消息时重置滚动状态，允许自动滚动
    userScrolledRef.current = false
    setIsScrolledUp(false)
    skipNextScrollRef.current = false

    // 添加用户消息
    const userMessage: Message = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: instruction,
      timestamp: Date.now(),
      status: 'complete'
    }

    setMessagesByAgent(prev => {
      const newMap = new Map(prev)
      const currentMessages = newMap.get(selectedAgentId) || []
      newMap.set(selectedAgentId, [...currentMessages, userMessage])
      return newMap
    })

    setIsStreaming(true)
    setStreamingContent('')

    // 发送给 agent
    try {
      const client = getGatewayClient()
      await client.sendMessageToAgent(selectedAgentId, instruction)
    } catch (error) {
      console.error('Failed to send:', error)
      setIsStreaming(false)
      setStreamingContent('')
    }

    setInstruction('')
  }

  // 清除当前agent的对话
  const handleClear = () => {
    if (selectedAgentId) {
      setMessagesByAgent(prev => {
        const newMap = new Map(prev)
        newMap.set(selectedAgentId, [])
        return newMap
      })
      clearAgentConversation(selectedAgentId)
    }
    setIsStreaming(false)
    setStreamingContent('')
  }

  // 取消当前streaming
  const handleCancel = () => {
    setIsStreaming(false)
    setStreamingContent('')
  }

  // 删除单条消息
  const handleDeleteMessage = (messageId: string) => {
    if (!selectedAgentId) return
    setMessagesByAgent(prev => {
      const newMap = new Map(prev)
      const currentMessages = newMap.get(selectedAgentId) || []
      newMap.set(selectedAgentId, currentMessages.filter(m => m.id !== messageId))
      return newMap
    })
    deleteMessageFromAgent(selectedAgentId, messageId)
  }

  // 切换收藏状态
  const handleToggleFavorite = (messageId: string) => {
    if (!selectedAgentId) return
    setMessagesByAgent(prev => {
      const newMap = new Map(prev)
      const currentMessages = newMap.get(selectedAgentId) || []
      const updatedMessages = currentMessages.map(m =>
        m.id === messageId ? { ...m, favorited: !m.favorited } : m
      )
      newMap.set(selectedAgentId, updatedMessages)
      // 保存到 localStorage
      saveAgentConversation(selectedAgentId, updatedMessages)
      return newMap
    })
  }

  // 键盘发送
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSend()
    }
  }

  // 获取最后一条 agent 消息（用于当前显示）
  const lastAgentMessage = [...messages].reverse().find(m => m.role === 'assistant')

  // 显示的内容：streaming 时显示 streamingContent，否则显示最后一条消息
  const displayContent = isStreaming ? streamingContent : (lastAgentMessage?.content || '')

  // 获取所有历史消息（排除当前正在显示的最后一条agent响应）
  const allMessages = messages.slice(0, lastAgentMessage ? messages.indexOf(lastAgentMessage) : undefined)

  // 检查是否有任何内容可显示
  const hasContent = messages.length > 0 || displayContent

  // 过滤后的历史消息
  const filteredHistoryMessages = useMemo(() => {
    let result = messages

    // 先按收藏筛选
    if (showFavoritesOnly) {
      result = result.filter(m => m.favorited)
    }

    // 再按搜索词筛选
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      result = result.filter(m =>
        m.content.toLowerCase().includes(query) ||
        m.agentName?.toLowerCase().includes(query)
      )
    }

    return result
  }, [messages, searchQuery, showFavoritesOnly])

  // 按日期分组的历史消息
  const groupedHistory = useMemo(() => {
    return groupMessagesByDate(filteredHistoryMessages)
  }, [filteredHistoryMessages])

  return (
    <div className="chat-panel">
      {/* Agent 选择器 */}
      <div className="chat-panel-header">
        <select
          value={selectedAgentId || ''}
          onChange={(e) => onSelectAgent(e.target.value)}
          className="agent-select"
        >
          <option value="">选择 Agent</option>
          {agents.map(agent => (
            <option key={agent.id} value={agent.id}>
              {agent.name} {messagesByAgent.get(agent.id)?.length ? `(${messagesByAgent.get(agent.id)!.filter(m => m.role === 'user').length}条)` : ''}
            </option>
          ))}
        </select>

        <div className="header-actions">
          {messages.length > 0 && (
            <div className="export-dropdown">
              <button
                className="export-btn"
                onClick={() => setShowExportMenu(!showExportMenu)}
                title="导出对话"
              >
                📤
              </button>
              {showExportMenu && (
                <div className="export-menu">
                  <button onClick={() => { handleExport('md'); setShowExportMenu(false) }}>
                    📄 Markdown
                  </button>
                  <button onClick={() => { handleExport('json'); setShowExportMenu(false) }}>
                    📋 JSON
                  </button>
                </div>
              )}
            </div>
          )}

          <button className="clear-btn" onClick={handleClear} title="清除当前Agent对话">
            🗑️
          </button>
        </div>
      </div>

      {/* 指令输入框 */}
      <div className="instruction-box">
        <div className="box-header">
          <span className="box-icon">📝</span>
          <span className="box-title">指令内容</span>
        </div>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入指令，按 Cmd+Enter 发送..."
          disabled={isStreaming}
        />
        <div className="box-footer">
          <span className="hint">Cmd+Enter 发送</span>
          {isStreaming ? (
            <button className="send-btn" onClick={handleCancel} style={{ background: '#e74c3c' }}>
              ⏹️ 取消
            </button>
          ) : (
            <button
              className="send-btn"
              onClick={handleSend}
              disabled={!instruction.trim() || !selectedAgentId}
            >
              🚀 发送
            </button>
          )}
        </div>
      </div>

      {/* Agent 响应框 */}
      <div className="response-box">
        <div className="box-header">
          <span className="box-icon">🤖</span>
          <span className="box-title">
            Agent 响应
            {isStreaming && selectedAgentId && (
              <span className="agent-badge">{agents.find(a => a.id === selectedAgentId)?.name}</span>
            )}
            {lastAgentMessage?.agentName && !isStreaming && (
              <span className="agent-badge">{lastAgentMessage.agentName}</span>
            )}
          </span>
          {isStreaming && <span className="streaming-indicator">正在输出...</span>}
        </div>

        <div className="response-content" ref={responseContentRef}>
          {loadedFromStorage && messages.length > 0 && (
            <div className="restored-hint">
              📂 已恢复历史对话 ({formatAgentSavedTime(selectedAgentId!)})
              <button onClick={() => setLoadedFromStorage(false)}>×</button>
            </div>
          )}

          {/* 完整的对话历史 */}
          {allMessages.map((msg, idx) => (
            <div key={msg.id || idx} className={`conversation-item ${msg.role} ${msg.favorited ? 'favorited' : ''}`}>
              <div className="message-header">
                <span className="message-role">
                  {msg.role === 'user' ? '👤 你' : `🤖 ${msg.agentName || 'Agent'}`}
                </span>
                <div className="message-actions">
                  <button
                    className={`favorite-btn ${msg.favorited ? 'active' : ''}`}
                    onClick={() => handleToggleFavorite(msg.id)}
                    title={msg.favorited ? '取消收藏' : '收藏此消息'}
                  >
                    {msg.favorited ? '⭐' : '☆'}
                  </button>
                  <span className="message-time">
                    {new Date(msg.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
              <div className="message-content">
                {msg.role === 'user' ? (
                  <div className="user-message">{msg.content}</div>
                ) : (
                  <div className="markdown-body">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        a({ href, children }) {
                          if (href && isLocalPath(href)) {
                            return (
                              <a href="#" onClick={(e) => { e.preventDefault(); openLocalPath(href) }} className="path-link">
                                📂 {children}
                              </a>
                            )
                          }
                          return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
                        },
                        code({ inline, className, children, ...props }: any) {
                          const match = /language-(\w+)/.exec(className || '')
                          const codeString = String(children).replace(/\n$/, '')

                          if (!inline && match) {
                            return (
                              <div className="code-block">
                                <div className="code-header">
                                  <span>{match[1]}</span>
                                  <button onClick={() => navigator.clipboard.writeText(codeString)}>复制</button>
                                </div>
                                <SyntaxHighlighter style={oneDark} language={match[1]} PreTag="div" {...props}>
                                  {codeString}
                                </SyntaxHighlighter>
                              </div>
                            )
                          }

                          if (inline && isLocalPath(codeString)) {
                            return (
                              <a href="#" onClick={(e) => { e.preventDefault(); openLocalPath(codeString) }} className="path-link">
                                📂 {codeString}
                              </a>
                            )
                          }

                          return <code className="inline-code" {...props}>{children}</code>
                        }
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* 当前正在显示/流式输出的响应 */}
          {displayContent && (
            <div className={`conversation-item assistant current ${lastAgentMessage?.favorited ? 'favorited' : ''}`}>
              <div className="message-header">
                <span className="message-role">🤖 {lastAgentMessage?.agentName || 'Agent'}</span>
                {isStreaming && <span className="streaming-indicator">正在输出...</span>}
                {!isStreaming && lastAgentMessage && (
                  <div className="message-actions">
                    <button
                      className={`favorite-btn ${lastAgentMessage.favorited ? 'active' : ''}`}
                      onClick={() => handleToggleFavorite(lastAgentMessage.id)}
                      title={lastAgentMessage.favorited ? '取消收藏' : '收藏此消息'}
                    >
                      {lastAgentMessage.favorited ? '⭐' : '☆'}
                    </button>
                    <span className="message-time">
                      {new Date(lastAgentMessage.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}
              </div>
              <div className="message-content">
                <div className={`markdown-body ${isStreaming ? 'streaming' : ''}`}>
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      a({ href, children }) {
                        if (href && isLocalPath(href)) {
                          return (
                            <a href="#" onClick={(e) => { e.preventDefault(); openLocalPath(href) }} className="path-link">
                              📂 {children}
                            </a>
                          )
                        }
                        return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
                      },
                      code({ inline, className, children, ...props }: any) {
                        const match = /language-(\w+)/.exec(className || '')
                        const codeString = String(children).replace(/\n$/, '')

                        if (!inline && match) {
                          return (
                            <div className="code-block">
                              <div className="code-header">
                                <span>{match[1]}</span>
                                <button onClick={() => navigator.clipboard.writeText(codeString)}>复制</button>
                              </div>
                              <SyntaxHighlighter style={oneDark} language={match[1]} PreTag="div" {...props}>
                                {codeString}
                              </SyntaxHighlighter>
                            </div>
                          )
                        }

                        if (inline && isLocalPath(codeString)) {
                          return (
                            <a href="#" onClick={(e) => { e.preventDefault(); openLocalPath(codeString) }} className="path-link">
                              📂 {codeString}
                            </a>
                          )
                        }

                        return <code className="inline-code" {...props}>{children}</code>
                      }
                    }}
                  >
                    {displayContent}
                  </ReactMarkdown>
                </div>
              </div>
            </div>
          )}

          {!hasContent && (
            <div className="empty-response">
              <div className="empty-icon">💬</div>
              <div className="empty-text">等待 Agent 响应</div>
            </div>
          )}

          {/* 滚动到底部按钮 */}
          {isScrolledUp && (
            <button className="scroll-to-bottom-btn" onClick={scrollToBottom}>
              ↓ 新消息
            </button>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 历史对话 */}
      {messages.length > 0 && (
        <div className="history-box">
          <div className="box-header">
            <span className="box-icon">📚</span>
            <span className="box-title">历史对话</span>
            <span className="history-count">({messages.length}条)</span>
            {messages.some(m => m.favorited) && (
              <button
                className={`filter-favorites-btn ${showFavoritesOnly ? 'active' : ''}`}
                onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
                title={showFavoritesOnly ? '显示全部' : '仅显示收藏'}
              >
                {showFavoritesOnly ? '⭐ 已收藏' : '☆ 收藏'}
              </button>
            )}
          </div>

          {/* 搜索框 */}
          <div className="history-search">
            <input
              type="text"
              placeholder={showFavoritesOnly ? '搜索收藏消息...' : '搜索消息...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="clear-search" onClick={() => setSearchQuery('')}>×</button>
            )}
          </div>

          <div className="history-list">
            {groupedHistory.map(group => (
              <div key={group.label} className="date-group">
                <div className="date-group-header">{group.label}</div>
                {group.messages.map((msg, idx) => (
                  <div
                    key={msg.id || idx}
                    className={`history-item ${msg.role} ${msg.favorited ? 'favorited' : ''}`}
                    onClick={() => msg.role === 'user' && setInstruction(msg.content)}
                  >
                    <span className="history-role">
                      {msg.favorited ? '⭐' : (msg.role === 'user' ? '👤' : '🤖')}
                    </span>
                    <span className="history-text">{msg.content.slice(0, 80)}{msg.content.length > 80 ? '...' : ''}</span>
                    <button
                      className={`favorite-btn-small ${msg.favorited ? 'active' : ''}`}
                      onClick={(e) => { e.stopPropagation(); handleToggleFavorite(msg.id) }}
                      title={msg.favorited ? '取消收藏' : '收藏'}
                    >
                      {msg.favorited ? '⭐' : '☆'}
                    </button>
                    {msg.role === 'user' && <span className="history-action">点击复用</span>}
                    <button
                      className="delete-message-btn"
                      onClick={(e) => { e.stopPropagation(); handleDeleteMessage(msg.id) }}
                      title="删除此消息"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ))}

            {filteredHistoryMessages.length === 0 && searchQuery && (
              <div className="empty-search">没有找到匹配的消息</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
