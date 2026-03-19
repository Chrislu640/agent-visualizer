import { useState } from 'react'
import type { Agent } from '../types'
import './AgentCreator.css'

interface AgentCreatorProps {
  agents: Agent[]
  onClose: () => void
  onCreate: (agent: Agent) => void
}

export default function AgentCreator({ agents, onClose, onCreate }: AgentCreatorProps) {
  const [name, setName] = useState('')
  const [model, setModel] = useState('bailian/glm-5')
  const [workspace, setWorkspace] = useState('')
  const [parentAgentId, setParentAgentId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('请输入代理名称')
      return
    }

    setLoading(true)
    setError('')

    try {
      if (window.electron) {
        const result = await window.electron.createAgent({
          name: name.trim(),
          model,
          workspace: workspace.trim() || undefined,
          parentAgentId: parentAgentId || undefined,
        })

        if (result.success && result.agent) {
          onCreate(result.agent)
          onClose()
        } else {
          setError(result.error || '创建失败')
        }
      } else {
        setError('仅在 Electron 模式下可用')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="agent-creator-overlay" onClick={onClose}>
      <div className="agent-creator" onClick={e => e.stopPropagation()}>
        <div className="creator-header">
          <h3>创建新代理</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>代理名称 *</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="例如：数据分析助手"
              autoFocus
            />
          </div>

          <div className="form-group">
            <label>模型</label>
            <select value={model} onChange={e => setModel(e.target.value)}>
              <option value="bailian/glm-5">bailian/glm-5</option>
              <option value="bailian/qwen-max">bailian/qwen-max</option>
              <option value="claude-3-opus">claude-3-opus</option>
              <option value="gpt-4">gpt-4</option>
            </select>
          </div>

          <div className="form-group">
            <label>工作空间</label>
            <input
              type="text"
              value={workspace}
              onChange={e => setWorkspace(e.target.value)}
              placeholder="可选：指定工作目录"
            />
          </div>

          <div className="form-group">
            <label>父代理（可选）</label>
            <select value={parentAgentId} onChange={e => setParentAgentId(e.target.value)}>
              <option value="">无</option>
              {agents.map(agent => (
                <option key={agent.id} value={agent.id}>{agent.name}</option>
              ))}
            </select>
            <small>选择后，该代理将成为父代理的子代理</small>
          </div>

          {error && <div className="error-message">{error}</div>}

          <div className="form-actions">
            <button type="button" className="cancel-btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="submit-btn" disabled={loading}>
              {loading ? '创建中...' : '创建代理'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}