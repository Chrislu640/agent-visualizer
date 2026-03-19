import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import type { Message } from '../types'

interface MessageBubbleProps {
  message: Message
  agentName?: string
}

// 检测是否为本地路径（更宽松的匹配）
function isLocalPath(text: string): boolean {
  // macOS/Linux 绝对路径
  if (/^\/(Users|home|var|tmp|etc|opt|usr)\//.test(text)) return true
  // 以 / 开头的路径
  if (/^\/[\w.\-]+(\/[\w.\-]+)+/.test(text)) return true
  // Windows 路径
  if (/^[a-zA-Z]:\\/.test(text)) return true
  // ~/ 开头的路径
  if (/^~\//.test(text)) return true
  // file:// 协议
  if (/^file:\/\//.test(text)) return true
  return false
}

// 从文本中提取路径
function extractPath(text: string): string {
  // 移除可能的标点符号
  return text.replace(/[.,;:!?)]+$/, '').trim()
}

// 打开本地路径
async function openLocalPath(path: string): Promise<void> {
  // 标准化路径
  let normalizedPath = path.replace(/^file:\/\//, '')

  // 处理 URL 编码
  try {
    normalizedPath = decodeURIComponent(normalizedPath)
  } catch {
    // ignore
  }

  // 提取干净的路径
  normalizedPath = extractPath(normalizedPath)

  console.log('Attempting to open path:', normalizedPath)
  console.log('Electron available:', !!window.electron)
  console.log('openPath available:', !!window.electron?.openPath)

  // Electron 环境
  if (window.electron?.openPath) {
    try {
      const result = await window.electron.openPath(normalizedPath)
      console.log('openPath result:', result)
      if (!result.success) {
        alert(`❌ 无法打开文件\n\n路径: ${normalizedPath}\n\n错误: ${result.error || '文件不存在'}`)
      }
    } catch (error) {
      console.error('openPath error:', error)
      alert(`❌ 打开失败: ${error}`)
    }
    return
  }

  // 浏览器环境 - 提供复制和手动打开的选项
  const action = confirm(
    `⚠️ 浏览器模式无法直接打开文件\n\n路径: ${normalizedPath}\n\n点击"确定"复制路径到剪贴板\n点击"取消"关闭`
  )

  if (action) {
    try {
      await navigator.clipboard.writeText(normalizedPath)
      alert('✅ 路径已复制到剪贴板！\n\n你可以在 Finder 中按 Cmd+Shift+G 粘贴打开')
    } catch {
      alert('复制失败，请手动复制路径:\n' + normalizedPath)
    }
  }
}

// 自定义文本渲染，识别路径
function TextWithPaths({ children }: { children: string }) {
  // 匹配路径的正则：以 / 开头的路径，或 Windows 路径，或 ~/
  const pathRegex = /(\/[\w.\-\/]+|(?:[a-zA-Z]:\\[\w.\-\\]+)|~\/[\w.\-\/]+)/g

  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let key = 0

  children.replace(pathRegex, (match, offset) => {
    // 添加匹配前的文本
    if (offset > lastIndex) {
      parts.push(children.slice(lastIndex, offset))
    }

    // 检查是否是有效路径
    const cleanPath = extractPath(match)
    if (isLocalPath(cleanPath)) {
      // 渲染为可点击链接
      parts.push(
        <a
          key={key++}
          href="#"
          onClick={(e) => {
            e.preventDefault()
            openLocalPath(cleanPath)
          }}
          className="local-path-link"
          title={`点击打开: ${cleanPath}`}
        >
          📂 {cleanPath}
        </a>
      )
    } else {
      parts.push(match)
    }

    lastIndex = offset + match.length
    return match
  })

  // 添加剩余文本
  if (lastIndex < children.length) {
    parts.push(children.slice(lastIndex))
  }

  return <>{parts}</>
}

export default function MessageBubble({ message, agentName }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const isUser = message.role === 'user'
  const isStreaming = message.status === 'streaming'

  return (
    <div className={`message-container ${isUser ? 'user' : 'assistant'}`}>
      <div className={`message-bubble ${isUser ? 'user' : 'agent'} ${isStreaming ? 'streaming' : ''}`}>
        {!isUser && (
          <div className="message-agent-header">
            <span className="agent-icon">🤖</span>
            <span className="agent-name">{agentName || message.agentName || 'Agent'}</span>
          </div>
        )}

        <div className="message-content">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              // 自定义段落渲染，处理纯文本中的路径
              p({ children }) {
                if (typeof children === 'string') {
                  return <p><TextWithPaths>{children}</TextWithPaths></p>
                }
                return <p>{children}</p>
              },
              // 自定义链接渲染
              a({ href, children, node, ...props }) {
                if (!href) return <a {...props}>{children}</a>

                const isLocal = isLocalPath(href)

                if (isLocal) {
                  return (
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault()
                        openLocalPath(extractPath(href))
                      }}
                      className="local-path-link"
                      title={`点击打开: ${href}`}
                    >
                      📂 {children}
                    </a>
                  )
                }

                // 外部链接
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    {...props}
                  >
                    {children}
                  </a>
                )
              },
              code({ node, inline, className, children, ...props }: any) {
                const match = /language-(\w+)/.exec(className || '')
                const codeString = String(children).replace(/\n$/, '')

                if (!inline && match) {
                  return (
                    <div className="code-block">
                      <div className="code-header">
                        <span className="code-lang">{match[1]}</span>
                        <button
                          className="code-copy-btn"
                          onClick={async () => {
                            await navigator.clipboard.writeText(codeString)
                          }}
                        >
                          复制
                        </button>
                      </div>
                      <SyntaxHighlighter
                        style={oneDark}
                        language={match[1]}
                        PreTag="div"
                        {...props}
                      >
                        {codeString}
                      </SyntaxHighlighter>
                    </div>
                  )
                }

                // 内联代码：检查是否是路径
                if (inline && isLocalPath(codeString)) {
                  return (
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault()
                        openLocalPath(extractPath(codeString))
                      }}
                      className="local-path-link"
                      title={`点击打开: ${codeString}`}
                    >
                      📂 {codeString}
                    </a>
                  )
                }

                return (
                  <code className="inline-code" {...props}>
                    {children}
                  </code>
                )
              }
            }}
          >
            {message.content}
          </ReactMarkdown>
        </div>

        <div className="message-footer">
          {isUser && (
            <button className="copy-btn" onClick={handleCopy}>
              {copied ? '✓ 已复制' : '📋 复制'}
            </button>
          )}
          <span className="message-time">{formatTime(message.timestamp)}</span>
        </div>
      </div>
    </div>
  )
}