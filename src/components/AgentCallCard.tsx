import type { AgentCall } from '../types'

interface AgentCallCardProps {
  call: AgentCall
}

export default function AgentCallCard({ call }: AgentCallCardProps) {
  const getStatusColor = () => {
    switch (call.status) {
      case 'pending': return 'var(--warning-color, #ffa502)'
      case 'running': return 'var(--info-color, #00d9ff)'
      case 'complete': return 'var(--success-color, #00ff88)'
      case 'error': return 'var(--error-color, #ff4757)'
      default: return 'var(--text-muted, #888)'
    }
  }

  const getStatusIcon = () => {
    switch (call.status) {
      case 'pending': return '⏳'
      case 'running': return '🔄'
      case 'complete': return '✅'
      case 'error': return '❌'
      default: return '❓'
    }
  }

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const formatDuration = () => {
    if (!call.startedAt) return null

    const end = call.completedAt || Date.now()
    const duration = Math.floor((end - call.startedAt) / 1000)

    if (duration < 60) return `${duration}s`
    if (duration < 3600) return `${Math.floor(duration / 60)}m ${duration % 60}s`
    return `${Math.floor(duration / 3600)}h ${Math.floor((duration % 3600) / 60)}m`
  }

  return (
    <div className="agent-call-card">
      <div className="call-card-header">
        <div className="call-relation">
          <span className="caller-badge">{call.callerAgentName}</span>
          <span className="call-arrow">→</span>
          <span className="target-badge">{call.targetAgentName}</span>
        </div>
        <div className="call-status" style={{ color: getStatusColor() }}>
          <span className="status-icon">{getStatusIcon()}</span>
          <span className="status-text">{call.status}</span>
        </div>
      </div>

      <div className="call-task">
        <div className="task-label">任务:</div>
        <div className="task-content">{call.task}</div>
      </div>

      {call.result && (
        <div className="call-result">
          <div className="result-label">结果:</div>
          <div className="result-content">{call.result}</div>
        </div>
      )}

      <div className="call-footer">
        <span className="call-time">{formatTime(call.createdAt)}</span>
        {formatDuration() && (
          <span className="call-duration">⏱️ {formatDuration()}</span>
        )}
        {call.runId && (
          <span className="call-run-id">#{call.runId.slice(0, 8)}</span>
        )}
      </div>
    </div>
  )
}