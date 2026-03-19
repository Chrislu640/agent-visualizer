import { useState, useMemo } from 'react'
import { loadAllAgentHistory } from '../message-storage'
import './Dashboard.css'

interface DashboardProps {
  isOpen: boolean
  onClose: () => void
}

interface AgentStats {
  agentId: string
  agentName: string
  messageCount: number
  userMessages: number
  agentMessages: number
  avgResponseLength: number
  favoriteCount: number
  lastActive: number | null
}

interface DailyStats {
  date: string
  messages: number
  userMessages: number
  agentMessages: number
}

export default function Dashboard({ isOpen, onClose }: DashboardProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'messages' | 'trends'>('overview')

  // 从 localStorage 加载所有 agent 的历史
  const allHistory = useMemo(() => loadAllAgentHistory(), [])

  // 计算统计数据
  const stats = useMemo(() => {
    const agentStatsList: AgentStats[] = []
    let totalMessages = 0
    let totalUserMessages = 0
    let totalAgentMessages = 0
    let totalFavorites = 0
    const dailyStatsMap: Record<string, DailyStats> = {}

    Object.entries(allHistory).forEach(([agentId, history]) => {
      const messages = history.messages
      if (messages.length === 0) return

      const userMsgs = messages.filter(m => m.role === 'user')
      const agentMsgs = messages.filter(m => m.role === 'assistant')
      const favorites = messages.filter(m => m.favorited)
      const agentMsgLengths = agentMsgs.map(m => m.content.length)

      totalMessages += messages.length
      totalUserMessages += userMsgs.length
      totalAgentMessages += agentMsgs.length
      totalFavorites += favorites.length

      // 按日期统计
      messages.forEach(msg => {
        const date = new Date(msg.timestamp).toLocaleDateString('zh-CN')
        if (!dailyStatsMap[date]) {
          dailyStatsMap[date] = { date, messages: 0, userMessages: 0, agentMessages: 0 }
        }
        dailyStatsMap[date].messages++
        if (msg.role === 'user') dailyStatsMap[date].userMessages++
        else dailyStatsMap[date].agentMessages++
      })

      agentStatsList.push({
        agentId,
        agentName: messages[0]?.agentName || agentId,
        messageCount: messages.length,
        userMessages: userMsgs.length,
        agentMessages: agentMsgs.length,
        avgResponseLength: agentMsgLengths.length > 0
          ? Math.round(agentMsgLengths.reduce((a, b) => a + b, 0) / agentMsgLengths.length)
          : 0,
        favoriteCount: favorites.length,
        lastActive: history.savedAt
      })
    })

    // 按消息数量排序
    agentStatsList.sort((a, b) => b.messageCount - a.messageCount)

    // 日期统计转数组并排序
    const dailyStatsList = Object.values(dailyStatsMap).sort((a, b) =>
      new Date(b.date).getTime() - new Date(a.date).getTime()
    ).slice(0, 14) // 最近14天

    return {
      agentStats: agentStatsList,
      totalMessages,
      totalUserMessages,
      totalAgentMessages,
      totalFavorites,
      dailyStats: dailyStatsList,
      agentCount: agentStatsList.length
    }
  }, [allHistory])

  if (!isOpen) return null

  const maxDailyMessages = Math.max(...stats.dailyStats.map(d => d.messages), 1)

  return (
    <div className="dashboard-overlay" onClick={onClose}>
      <div className="dashboard" onClick={e => e.stopPropagation()}>
        <div className="dashboard-header">
          <h2>📊 性能监控面板</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="dashboard-tabs">
          <button
            className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            概览
          </button>
          <button
            className={`tab-btn ${activeTab === 'messages' ? 'active' : ''}`}
            onClick={() => setActiveTab('messages')}
          >
            消息统计
          </button>
          <button
            className={`tab-btn ${activeTab === 'trends' ? 'active' : ''}`}
            onClick={() => setActiveTab('trends')}
          >
            趋势
          </button>
        </div>

        <div className="dashboard-content">
          {activeTab === 'overview' && (
            <div className="overview-tab">
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-icon">💬</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.totalMessages}</div>
                    <div className="stat-label">总消息数</div>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon">👤</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.totalUserMessages}</div>
                    <div className="stat-label">用户消息</div>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon">🤖</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.totalAgentMessages}</div>
                    <div className="stat-label">Agent 回复</div>
                  </div>
                </div>
                <div className="stat-card">
                  <div className="stat-icon">⭐</div>
                  <div className="stat-info">
                    <div className="stat-value">{stats.totalFavorites}</div>
                    <div className="stat-label">收藏消息</div>
                  </div>
                </div>
              </div>

              <div className="recent-section">
                <h3>活跃 Agent</h3>
                <div className="agent-list">
                  {stats.agentStats.slice(0, 5).map(agent => (
                    <div key={agent.agentId} className="agent-item">
                      <div className="agent-info">
                        <span className="agent-name">{agent.agentName}</span>
                        <span className="agent-count">{agent.messageCount} 条消息</span>
                      </div>
                      <div className="agent-bar-container">
                        <div
                          className="agent-bar"
                          style={{
                            width: `${(agent.messageCount / Math.max(stats.agentStats[0]?.messageCount || 1, 1)) * 100}%`
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {stats.agentStats.length === 0 && (
                    <div className="empty-state">暂无数据</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'messages' && (
            <div className="messages-tab">
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Agent</th>
                    <th>用户</th>
                    <th>回复</th>
                    <th>平均长度</th>
                    <th>收藏</th>
                    <th>最后活动</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.agentStats.map(agent => (
                    <tr key={agent.agentId}>
                      <td className="agent-cell">{agent.agentName}</td>
                      <td>{agent.userMessages}</td>
                      <td>{agent.agentMessages}</td>
                      <td>{agent.avgResponseLength} 字符</td>
                      <td>{agent.favoriteCount}</td>
                      <td className="time-cell">
                        {agent.lastActive
                          ? new Date(agent.lastActive).toLocaleDateString('zh-CN')
                          : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {stats.agentStats.length === 0 && (
                <div className="empty-state">暂无消息数据</div>
              )}
            </div>
          )}

          {activeTab === 'trends' && (
            <div className="trends-tab">
              <h3>最近 14 天消息趋势</h3>
              <div className="chart-container">
                {stats.dailyStats.map(day => (
                  <div key={day.date} className="chart-bar-wrapper">
                    <div className="chart-bar-group">
                      <div
                        className="chart-bar user"
                        style={{ height: `${(day.userMessages / maxDailyMessages) * 100}%` }}
                        title={`用户: ${day.userMessages}`}
                      />
                      <div
                        className="chart-bar agent"
                        style={{ height: `${(day.agentMessages / maxDailyMessages) * 100}%` }}
                        title={`Agent: ${day.agentMessages}`}
                      />
                    </div>
                    <div className="chart-label">
                      {day.date.slice(5)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="chart-legend">
                <span className="legend-item"><span className="legend-color user"></span> 用户消息</span>
                <span className="legend-item"><span className="legend-color agent"></span> Agent回复</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}