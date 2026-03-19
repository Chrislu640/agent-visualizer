import { useState, useEffect } from 'react'
import type { SessionData } from './types'

interface TaskPanelProps {
  agents: { id: string; name: string }[]
  sessions: SessionData[]
  onTaskSubmit: (task: { agentId: string; instruction: string }) => void
  submittedTask?: { agentId: string; instruction: string; time: number } | null
}

export default function TaskPanel({ agents, sessions, onTaskSubmit, submittedTask }: TaskPanelProps) {
  const [selectedAgent, setSelectedAgent] = useState('')
  const [instruction, setInstruction] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // 当 agents 加载后自动选择第一个
  useEffect(() => {
    if (!selectedAgent && agents.length > 0) {
      setSelectedAgent(agents[0].id)
    }
  }, [agents, selectedAgent])

  const handleSubmit = async () => {
    if (!instruction.trim() || !selectedAgent) return

    setIsSubmitting(true)
    try {
      await onTaskSubmit({ agentId: selectedAgent, instruction })
      setInstruction('')
    } catch (error) {
      console.error('Failed to submit task:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleExport = (format: 'json' | 'csv') => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')

    if (format === 'json') {
      const data = JSON.stringify(sessions, null, 2)
      const blob = new Blob([data], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `openclaw-sessions-${timestamp}.json`
      a.click()
      URL.revokeObjectURL(url)
    } else {
      // CSV export
      const headers = ['Agent ID', 'Event ID', 'Type', 'Timestamp', 'Content']
      const rows = sessions.flatMap(session =>
        session.events.map(event => [
          session.agentId,
          event.id,
          event.type,
          event.timestamp,
          event.message?.content?.[0]?.text?.replace(/[\n\r,]/g, ' ').slice(0, 200) || ''
        ])
      )

      const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
      const blob = new Blob([csv], { type: 'text/csv' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `openclaw-sessions-${timestamp}.csv`
      a.click()
      URL.revokeObjectURL(url)
    }
  }

  return (
    <div className="task-panel">
      <div className="task-panel-header">
        <h3>📋 任务指令</h3>
        <div className="export-buttons">
          <button onClick={() => handleExport('json')} className="export-btn">
            导出 JSON
          </button>
          <button onClick={() => handleExport('csv')} className="export-btn">
            导出 CSV
          </button>
        </div>
      </div>

      <div className="task-form">
        <label>
          <span>选择代理:</span>
          <select value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}>
            {agents.map(agent => (
              <option key={agent.id} value={agent.id}>
                {agent.name} ({agent.id})
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>指令内容:</span>
          <textarea
            value={instruction}
            onChange={e => setInstruction(e.target.value)}
            placeholder="输入要执行的任务..."
            rows={4}
          />
        </label>

        <button
          onClick={handleSubmit}
          disabled={isSubmitting || !instruction.trim() || !selectedAgent}
          className="submit-btn"
        >
          {isSubmitting ? '提交中...' : '发送指令'}
        </button>
      </div>

      {submittedTask && (
        <div className="task-status">
          <div className="task-status-header">
            <span className="status-badge pending">⏳ 等待执行</span>
            <span className="task-time">
              {new Date(submittedTask.time).toLocaleTimeString()}
            </span>
          </div>
          <div className="task-info">
            <span className="task-agent">代理：{submittedTask.agentId}</span>
            <p className="task-instruction">{submittedTask.instruction}</p>
          </div>
          <div className="task-notification-hint">
            💡 任务完成后会在系统通知栏显示提示
          </div>
        </div>
      )}

      <div className="task-help">
        <h4>💡 使用说明</h4>
        <ul>
          <li>选择要执行任务的代理</li>
          <li>输入清晰的指令内容</li>
          <li>点击"发送指令"提交任务</li>
          <li>任务完成后会收到通知</li>
          <li>可以导出所有会话数据为 JSON 或 CSV</li>
        </ul>
      </div>
    </div>
  )
}
