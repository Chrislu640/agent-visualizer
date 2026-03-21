import { useEffect, useState, useCallback } from 'react'
import PixelAgentGraph from './PixelAgentGraph'
import Sidebar from './Sidebar'
import ChatPanel from './components/ChatPanel'
import Dashboard from './components/Dashboard'
import TextToImage from './components/TextToImage'
import { browserAPI } from './browser-api'
import { getGatewayClient, AgentEvent } from './websocket-client'
import type { Agent, SessionData, SubagentRun } from './types'
import './App.css'

type AppView = 'workspace' | 'text-to-image'

function App() {
  const [agents, setAgents] = useState<Agent[]>([])
  const [sessions, setSessions] = useState<SessionData[]>([])
  const [subagentRuns, setSubagentRuns] = useState<{ [key: string]: SubagentRun }>({})
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null)
  const [isElectron, setIsElectron] = useState(false)
  const [showDashboard, setShowDashboard] = useState(false)
  const [currentView, setCurrentView] = useState<AppView>('workspace')

  const loadData = useCallback(async () => {
    try {
      if (isElectron && window.electron) {
        const [agentsData, sessionsData, subagentRunsData] = await Promise.all([
          window.electron.getAgents(),
          window.electron.getSessions(),
          window.electron.getSubagentRuns(),
        ])
        setAgents(agentsData)
        setSessions(sessionsData)
        setSubagentRuns(subagentRunsData)
      } else {
        const [agentsData, sessionsData, subagentRunsData] = await Promise.all([
          browserAPI.getAgents(),
          browserAPI.getSessions(),
          browserAPI.getSubagentRuns(),
        ])
        setAgents(agentsData)
        setSessions(sessionsData)
        setSubagentRuns(subagentRunsData)
      }
    } catch (error) {
      console.error('Failed to load data:', error)
    }
  }, [isElectron])

  useEffect(() => {
    const hasElectron = !!window.electron
    setIsElectron(hasElectron)

    const loadDataDirect = async () => {
      try {
        if (hasElectron && window.electron) {
          const [agentsData, sessionsData, subagentRunsData] = await Promise.all([
            window.electron.getAgents(),
            window.electron.getSessions(),
            window.electron.getSubagentRuns(),
          ])
          setAgents(agentsData)
          setSessions(sessionsData)
          setSubagentRuns(subagentRunsData)
        } else {
          const [agentsData, sessionsData, subagentRunsData] = await Promise.all([
            browserAPI.getAgents(),
            browserAPI.getSessions(),
            browserAPI.getSubagentRuns(),
          ])
          setAgents(agentsData)
          setSessions(sessionsData)
          setSubagentRuns(subagentRunsData)
        }
      } catch (error) {
        console.error('Failed to load data:', error)
      }
    }

    loadDataDirect()

    if (window.electron) {
      window.electron.watchLogs()
      window.electron.onLogChanged(() => {
        loadData()
      })
    }

    const client = getGatewayClient()
    let reconnectTimer: ReturnType<typeof setInterval> | null = null

    const ensureGatewayConnection = async () => {
      if (client.isConnected()) {
        return
      }

      try {
        await client.connect()
      } catch (error) {
        console.error('Failed to connect to OpenClaw gateway:', error)
      }
    }

    ensureGatewayConnection()
    reconnectTimer = setInterval(() => {
      ensureGatewayConnection()
    }, 5000)

    // 监听 agent 事件用于通知
    const removeListener = client.addEventListener((event: AgentEvent) => {
      if (event.type === 'lifecycle' && event.phase === 'complete') {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('任务完成', {
            body: 'Agent 已完成响应',
            icon: '/icon.png',
          })
        }
      }
    })

    return () => {
      if (reconnectTimer) {
        clearInterval(reconnectTimer)
      }
      removeListener()
    }
  }, [loadData])

  const handleAgentSelect = (agentId: string | null) => {
    setSelectedAgent(agentId)
  }

  const handleAgentCreated = (agent: Agent) => {
    // 刷新代理列表
    loadData()
    // 选中新创建的代理
    setSelectedAgent(agent.id)
  }

  return (
    <div className="app-container">
      <header className="header">
        <div className="header-title-group">
          {currentView === 'text-to-image' && (
            <button
              className="header-back-btn"
              onClick={() => setCurrentView('workspace')}
              title="返回主工作台"
            >
              ← 返回主工作台
            </button>
          )}
          <h1>🤖 OpenClaw Agent Visualizer</h1>
        </div>
        <div className="header-stats">
          <div className="stat-item">
            <span className="stat-value">{agents.length}</span>
            <span className="stat-label">Agents</span>
          </div>
          <div className="stat-item">
            <span className="stat-value">{Object.keys(subagentRuns).length}</span>
            <span className="stat-label">Subagent Runs</span>
          </div>
          <div className="stat-item">
            <span className="stat-value">{sessions.length}</span>
            <span className="stat-label">Sessions</span>
          </div>
          <button
            className="dashboard-btn"
            onClick={() => setShowDashboard(true)}
            title="打开性能监控面板"
          >
            📊
          </button>
          <button
            className="dashboard-btn"
            onClick={() => setCurrentView('text-to-image')}
            title="文生图"
          >
            🎨
          </button>
        </div>
        {!isElectron && (
          <span className="browser-mode-badge">Browser Mode</span>
        )}
      </header>

      <div className={`main-content ${currentView === 'text-to-image' ? 'main-content-text-to-image' : ''}`}>
        <Sidebar
          agents={agents}
          sessions={sessions}
          subagentRuns={subagentRuns}
          selectedAgent={selectedAgent}
          onAgentSelect={handleAgentSelect}
          onAgentCreated={handleAgentCreated}
        />

        {currentView === 'workspace' ? (
          <>
            <div className="visualization-area">
              <PixelAgentGraph
                agents={agents}
                subagentRuns={subagentRuns}
                sessions={sessions}
                selectedAgent={selectedAgent}
                onAgentSelect={handleAgentSelect}
              />
            </div>

            <ChatPanel
              agents={agents}
              selectedAgentId={selectedAgent}
              onSelectAgent={handleAgentSelect}
            />
          </>
        ) : (
          <div className="page-panel">
            <TextToImage
              agents={agents}
              selectedAgentId={selectedAgent}
              onSelectAgent={handleAgentSelect}
              onBack={() => setCurrentView('workspace')}
            />
          </div>
        )}
      </div>

      {/* 性能监控面板 */}
      <Dashboard
        isOpen={showDashboard}
        onClose={() => setShowDashboard(false)}
      />

    </div>
  )
}

export default App
