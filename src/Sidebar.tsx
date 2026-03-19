import { useState } from 'react'
import type { Agent, SessionData, SubagentRun } from './types'
import AgentCreator from './components/AgentCreator'
import AgentEditor from './components/AgentEditor'

interface SidebarProps {
  agents: Agent[]
  sessions: SessionData[]
  subagentRuns: { [key: string]: SubagentRun }
  selectedAgent: string | null
  onAgentSelect: (agentId: string | null) => void
  onAgentCreated: (agent: Agent) => void
}

// 计算代理统计信息
function calculateAgentStats(agentId: string, sessions: SessionData[], subagentRuns: { [key: string]: SubagentRun }) {
  const agentSessions = sessions.filter(s => s.agentId === agentId)
  let totalTokens = 0
  let totalEvents = 0
  let lastActiveTime = 0

  agentSessions.forEach(session => {
    totalEvents += session.events.length
    session.events.forEach(event => {
      const time = new Date(event.timestamp).getTime()
      if (time > lastActiveTime) lastActiveTime = time

      if (event.message?.content) {
        event.message.content.forEach(c => {
          if (c.text) totalTokens += Math.ceil(c.text.length / 4)
        })
      }
    })
  })

  // 计算子代理运行次数
  const subagentRunCount = Object.values(subagentRuns).filter(
    run => run.controllerSessionKey?.includes(`agent:${agentId}:`)
  ).length

  const lastActive = lastActiveTime ? new Date(lastActiveTime) : null
  const minutesAgo = lastActive ? Math.floor((Date.now() - lastActiveTime) / 60000) : null

  return { totalTokens, totalEvents, subagentRunCount, lastActive, minutesAgo }
}

function Sidebar({ agents, sessions, subagentRuns, selectedAgent, onAgentSelect, onAgentCreated }: SidebarProps) {
  const [showCreator, setShowCreator] = useState(false)
  const [showSubagentSelector, setShowSubagentSelector] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showEditor, setShowEditor] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleAddSubagent = async (childId: string) => {
    if (!selectedAgent || !window.electron) return
    setLoading(true)
    try {
      const result = await window.electron.addSubagent(selectedAgent, childId)
      if (result.success) {
        // 刷新数据
        window.location.reload()
      }
    } catch (err) {
      console.error('Failed to add subagent:', err)
    } finally {
      setLoading(false)
      setShowSubagentSelector(false)
    }
  }

  const handleRemoveSubagent = async (childId: string) => {
    if (!selectedAgent || !window.electron) return
    setLoading(true)
    try {
      const result = await window.electron.removeSubagent(selectedAgent, childId)
      if (result.success) {
        window.location.reload()
      }
    } catch (err) {
      console.error('Failed to remove subagent:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteAgent = async () => {
    if (!selectedAgent || !window.electron) return
    setLoading(true)
    try {
      const result = await window.electron.deleteAgent(selectedAgent)
      if (result.success) {
        onAgentSelect(null)
        window.location.reload()
      } else {
        alert(result.error || '删除失败')
      }
    } catch (err) {
      console.error('Failed to delete agent:', err)
      alert('删除失败')
    } finally {
      setLoading(false)
      setShowDeleteConfirm(false)
    }
  }

  // 获取可添加为子代理的代理列表（排除自己和已经是子代理的）
  const getAvailableSubagents = (agent: Agent) => {
    const existingSubagents = agent.subagents?.allowAgents || []
    return agents.filter(a =>
      a.id !== agent.id && // 不能添加自己
      !existingSubagents.includes(a.id) // 不能重复添加
    )
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="section-header">
          <h3>Agents ({agents.length})</h3>
          <button className="add-agent-btn" onClick={() => setShowCreator(true)} title="创建新代理">
            +
          </button>
        </div>
        {agents.map(agent => {
          const stats = calculateAgentStats(agent.id, sessions, subagentRuns)
          return (
            <div
              key={agent.id}
              className={`agent-card ${selectedAgent === agent.id ? 'selected' : ''}`}
              onClick={() => onAgentSelect(agent.id)}
            >
              <div className="agent-card-header">
                <span className="agent-name">{agent.name || agent.id}</span>
                <span className="agent-id">{agent.id}</span>
              </div>
              {agent.model && (
                <div className="agent-model">{agent.model}</div>
              )}
              <div className="agent-stats-row">
                <span className="stat-mini" title="Token 使用">
                  📊 {Math.round(stats.totalTokens / 100) / 10}k
                </span>
                <span className="stat-mini" title="事件数">
                  💬 {stats.totalEvents}
                </span>
                <span className="stat-mini" title="子代理调用">
                  🤖 {stats.subagentRunCount}
                </span>
              </div>
              {agent.subagents?.allowAgents && agent.subagents.allowAgents.length > 0 && (
                <div className="subagent-list">
                  {agent.subagents.allowAgents.map(allowedId => (
                    <span key={allowedId} className="subagent-tag">
                      {allowedId}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {selectedAgent && (() => {
        const agent = agents.find(a => a.id === selectedAgent)
        const stats = calculateAgentStats(selectedAgent, sessions, subagentRuns)

        if (!agent) return null
        return (
          <div className="sidebar-section">
            <h3>Agent 详情</h3>
            <div className="agent-detail-card">
              <div className="detail-row">
                <span className="detail-label">名称:</span>
                <span className="detail-value">{agent.name}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">模型:</span>
                <span className="detail-value model">{agent.model || '默认'}</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">最后活跃:</span>
                <span className="detail-value">
                  {stats.minutesAgo !== null
                    ? stats.minutesAgo < 1 ? '刚刚' : `${stats.minutesAgo} 分钟前`
                    : '无活动'}
                </span>
              </div>

              <div className="stats-grid">
                <div className="stat-box">
                  <div className="stat-box-value">{Math.round(stats.totalTokens / 100) / 10}k</div>
                  <div className="stat-box-label">Token 使用</div>
                </div>
                <div className="stat-box">
                  <div className="stat-box-value">{stats.totalEvents}</div>
                  <div className="stat-box-label">事件数</div>
                </div>
                <div className="stat-box">
                  <div className="stat-box-value">{stats.subagentRunCount}</div>
                  <div className="stat-box-label">子代理调用</div>
                </div>
              </div>

              <div className="detail-section">
                <div className="detail-label">工作空间:</div>
                <code className="workspace-path" title={agent.workspace}>
                  {agent.workspace}
                </code>
              </div>

              {agent.tools?.profile && (
                <div className="detail-section">
                  <div className="detail-label">工具配置:</div>
                  <span className="detail-value">{agent.tools.profile}</span>
                </div>
              )}

              {agent.subagents?.allowAgents && agent.subagents.allowAgents.length > 0 && (
                <div className="detail-section">
                  <div className="detail-label">可调用的子代理:</div>
                  <div className="subagent-list editable">
                    {agent.subagents.allowAgents.map(allowedId => (
                      <span key={allowedId} className="subagent-tag removable" onClick={() => handleRemoveSubagent(allowedId)}>
                        {allowedId}
                        <button className="remove-subagent-btn" title="移除">×</button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* 添加子代理按钮 */}
              <div className="detail-section">
                <button
                  className="add-subagent-btn"
                  onClick={() => setShowSubagentSelector(true)}
                  disabled={loading || getAvailableSubagents(agent).length === 0}
                >
                  + 添加子代理
                </button>
              </div>

              {/* 设置按钮 */}
              <div className="detail-section">
                <button
                  className="settings-btn"
                  onClick={() => setShowEditor(true)}
                  disabled={loading}
                >
                  ⚙️ 设置
                </button>
              </div>

              {/* 删除代理按钮 */}
              <div className="detail-section">
                <button
                  className="delete-agent-btn"
                  onClick={() => setShowDeleteConfirm(true)}
                  disabled={loading}
                >
                  🗑️ 删除代理
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* 删除确认弹窗 */}
      {showDeleteConfirm && selectedAgent && (() => {
        const agent = agents.find(a => a.id === selectedAgent)
        if (!agent) return null

        return (
          <div className="agent-creator-overlay" onClick={() => setShowDeleteConfirm(false)}>
            <div className="agent-creator" onClick={e => e.stopPropagation()}>
              <div className="creator-header">
                <h3>确认删除</h3>
                <button className="close-btn" onClick={() => setShowDeleteConfirm(false)}>×</button>
              </div>
              <div className="delete-confirm-content">
                <p>确定要删除代理 <strong>{agent.name}</strong> 吗？</p>
                <p className="delete-warning">此操作不可撤销，将从配置文件中移除该代理。</p>
              </div>
              <div className="form-actions">
                <button type="button" className="cancel-btn" onClick={() => setShowDeleteConfirm(false)}>
                  取消
                </button>
                <button type="button" className="submit-btn delete-confirm-btn" onClick={handleDeleteAgent} disabled={loading}>
                  {loading ? '删除中...' : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      <div className="sidebar-section">
        <h3>系统统计</h3>
        <div className="system-stats">
          {(() => {
            const totalTokens = agents.reduce((sum, agent) => {
              const stats = calculateAgentStats(agent.id, sessions, subagentRuns)
              return sum + stats.totalTokens
            }, 0)
            const totalRuns = Object.keys(subagentRuns).length
            const totalSessions = sessions.length

            return (
              <>
                <div className="system-stat-item">
                  <span className="stat-label">总 Token 使用</span>
                  <span className="stat-value">{Math.round(totalTokens / 100) / 10}k</span>
                </div>
                <div className="system-stat-item">
                  <span className="stat-label">子代理运行</span>
                  <span className="stat-value">{totalRuns}</span>
                </div>
                <div className="system-stat-item">
                  <span className="stat-label">总会话</span>
                  <span className="stat-value">{totalSessions}</span>
                </div>
              </>
            )
          })()}
        </div>
      </div>

      {showCreator && (
        <AgentCreator
          agents={agents}
          onClose={() => setShowCreator(false)}
          onCreate={(agent) => {
            onAgentCreated(agent)
            setShowCreator(false)
          }}
        />
      )}

      {/* 子代理选择器弹窗 */}
      {showSubagentSelector && selectedAgent && (() => {
        const agent = agents.find(a => a.id === selectedAgent)
        if (!agent) return null
        const availableAgents = getAvailableSubagents(agent)

        return (
          <div className="agent-creator-overlay" onClick={() => setShowSubagentSelector(false)}>
            <div className="agent-creator" onClick={e => e.stopPropagation()}>
              <div className="creator-header">
                <h3>添加子代理</h3>
                <button className="close-btn" onClick={() => setShowSubagentSelector(false)}>×</button>
              </div>
              <div className="subagent-selector-content">
                {availableAgents.length === 0 ? (
                  <div className="no-agents-hint">没有可添加的代理</div>
                ) : (
                  <div className="available-agents-list">
                    {availableAgents.map(a => (
                      <div
                        key={a.id}
                        className="available-agent-item"
                        onClick={() => handleAddSubagent(a.id)}
                      >
                        <span className="agent-item-name">{a.name}</span>
                        <span className="agent-item-id">{a.id}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {/* 代理设置编辑器 */}
      {showEditor && selectedAgent && (() => {
        const agent = agents.find(a => a.id === selectedAgent)
        if (!agent) return null

        return (
          <AgentEditor
            agent={agent}
            onClose={() => setShowEditor(false)}
            onSave={() => {
              window.location.reload()
            }}
          />
        )
      })()}
    </aside>
  )
}

export default Sidebar
