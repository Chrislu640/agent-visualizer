import { useState } from 'react'
import type { SessionData } from './types'

interface EventTimelineProps {
  sessions: SessionData[]
  logs?: string[]
}

function EventTimeline({ sessions }: EventTimelineProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  // 合并所有事件并排序
  const allEvents = sessions.flatMap(session =>
    session.events.map(event => ({
      ...event,
      agentId: session.agentId,
    }))
  ).sort((a, b) =>
    new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  ).slice(0, 20)

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp)
    return date.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const getEventIcon = (type: string) => {
    const icons: { [key: string]: string } = {
      message: '💬',
      toolResult: '🔧',
      model_change: '🔄',
      subagent_spawn: '🤖',
      thinking_level_change: '💭',
      custom: '📋',
    }
    return icons[type] || '📄'
  }

  const getEventContent = (event: typeof allEvents[0]) => {
    if (event.message) {
      const text = event.message.content?.[0]?.text || ''
      return text.slice(0, 60) + (text.length > 60 ? '...' : '')
    }
    if (event.toolName) {
      return `Tool: ${event.toolName}`
    }
    return event.type
  }

  return (
    <div className={`event-timeline-wrapper ${isExpanded ? 'expanded' : ''}`}>
      {/* 折叠/展开按钮 */}
      <button
        className="timeline-toggle-btn"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span className="toggle-icon">{isExpanded ? '▼' : '▲'}</span>
        <span className="toggle-text">
          {isExpanded ? '收起事件' : `📊 ${allEvents.length} 个事件`}
        </span>
      </button>

      {/* 事件面板 */}
      {isExpanded && (
        <div className="timeline-panel">
          <div className="timeline-scroll">
            {allEvents.length === 0 ? (
              <div className="timeline-empty">暂无事件</div>
            ) : (
              allEvents.map(event => (
                <div key={event.id} className="event-mini-item">
                  <span className="event-icon">{getEventIcon(event.type)}</span>
                  <span className="event-mini-time">{formatTime(event.timestamp)}</span>
                  <span className="event-mini-agent">{event.agentId?.split('-')[0]}</span>
                  <span className="event-mini-content">{getEventContent(event)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default EventTimeline