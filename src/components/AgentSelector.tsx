import { useState } from 'react'
import type { Agent } from '../types'

interface AgentSelectorProps {
  agents: Agent[]
  selectedAgent: string
  onSelect: (agentId: string) => void
  selectedAgents?: string[]
  onMultiSelect?: (agentIds: string[]) => void
  teamMode?: boolean
  onToggleTeamMode?: () => void
}

export default function AgentSelector({
  agents,
  selectedAgent,
  onSelect,
  selectedAgents = [],
  onMultiSelect,
  teamMode = false,
  onToggleTeamMode
}: AgentSelectorProps) {
  const [showDropdown, setShowDropdown] = useState(false)

  const selectedAgentData = agents.find(a => a.id === selectedAgent)

  const handleAgentClick = (agentId: string) => {
    if (teamMode && onMultiSelect) {
      if (selectedAgents.includes(agentId)) {
        onMultiSelect(selectedAgents.filter(id => id !== agentId))
      } else {
        onMultiSelect([...selectedAgents, agentId])
      }
    } else {
      onSelect(agentId)
      setShowDropdown(false)
    }
  }

  return (
    <div className="agent-selector">
      <div className="agent-selector-main">
        {/* Team Mode Toggle */}
        {onToggleTeamMode && (
          <button
            className={`team-mode-btn ${teamMode ? 'active' : ''}`}
            onClick={onToggleTeamMode}
            title={teamMode ? '切换到单Agent模式' : '切换到团队模式'}
          >
            {teamMode ? '👥 团队' : '👤 单人'}
          </button>
        )}

        {/* Agent Selection */}
        {teamMode ? (
          <div className="team-agents">
            {agents.map(agent => (
              <button
                key={agent.id}
                className={`team-agent-btn ${selectedAgents.includes(agent.id) ? 'selected' : ''}`}
                onClick={() => handleAgentClick(agent.id)}
              >
                {selectedAgents.includes(agent.id) ? '✓ ' : ''}{agent.name}
              </button>
            ))}
          </div>
        ) : (
          <div className="single-agent-selector">
            <button
              className="agent-dropdown-btn"
              onClick={() => setShowDropdown(!showDropdown)}
            >
              <span className="agent-icon">🤖</span>
              <span className="agent-name">{selectedAgentData?.name || '选择Agent'}</span>
              <span className="dropdown-arrow">{showDropdown ? '▲' : '▼'}</span>
            </button>

            {showDropdown && (
              <div className="agent-dropdown">
                {agents.map(agent => (
                  <button
                    key={agent.id}
                    className={`agent-option ${agent.id === selectedAgent ? 'selected' : ''}`}
                    onClick={() => handleAgentClick(agent.id)}
                  >
                    <span className="agent-option-name">{agent.name}</span>
                    <span className="agent-option-id">{agent.id}</span>
                    {agent.subagents?.allowAgents && agent.subagents.allowAgents.length > 0 && (
                      <span className="agent-subagents">
                        {agent.subagents.allowAgents.length} 子Agent
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}