import { useState, useEffect } from 'react'
import type { Agent } from '../types'
import './AgentEditor.css'

interface AvailableModel {
  id: string
  name: string
  provider: string
}

interface AgentDocument {
  name: string
  path: string
  size: number
  exists: boolean
}

interface AgentEditorProps {
  agent: Agent
  onClose: () => void
  onSave: () => void
}

export default function AgentEditor({ agent, onClose, onSave }: AgentEditorProps) {
  const [name, setName] = useState(agent.name)
  const [model, setModel] = useState(agent.model || '')
  const [availableModels, setAvailableModels] = useState<AvailableModel[]>([])
  const [documents, setDocuments] = useState<AgentDocument[]>([])
  const [selectedDoc, setSelectedDoc] = useState<string | null>(null)
  const [docContent, setDocContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // 加载可用模型列表
  useEffect(() => {
    loadAvailableModels()
  }, [])

  const loadAvailableModels = async () => {
    if (!window.electron) return
    try {
      const models = await window.electron.getAvailableModels()
      setAvailableModels(models)
      // 如果当前模型为空，设置默认值
      if (!model && models.length > 0) {
        setModel(models[0].id)
      }
    } catch (err) {
      console.error('Failed to load models:', err)
    }
  }

  // 加载文档列表
  useEffect(() => {
    loadDocuments()
  }, [agent.id])

  const loadDocuments = async () => {
    if (!window.electron) return
    setLoading(true)
    try {
      const result = await window.electron.getAgentDocuments(agent.id)
      if (result.success && result.documents) {
        setDocuments(result.documents)
        // 默认选中 persona.md
        const defaultDoc = result.documents.find(d => d.name === 'persona.md')
        if (defaultDoc) {
          selectDocument(defaultDoc.name)
        } else if (result.documents.length > 0) {
          selectDocument(result.documents[0].name)
        }
      }
    } catch (err) {
      console.error('Failed to load documents:', err)
    } finally {
      setLoading(false)
    }
  }

  const selectDocument = async (docName: string) => {
    if (!window.electron) return
    setSelectedDoc(docName)
    setLoading(true)
    try {
      const result = await window.electron.getAgentDocument(agent.id, docName)
      if (result.success && result.content !== undefined) {
        setDocContent(result.content)
      } else {
        setDocContent('')
      }
    } catch (err) {
      console.error('Failed to load document:', err)
      setDocContent('')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveBasic = async () => {
    if (!window.electron) return
    setSaving(true)
    setError('')
    try {
      const result = await window.electron.updateAgent(agent.id, { name, model })
      if (result.success) {
        onSave()
      } else {
        setError(result.error || '保存失败')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleSaveDocument = async () => {
    if (!window.electron || !selectedDoc) return
    setSaving(true)
    setError('')
    try {
      const result = await window.electron.setAgentDocument(agent.id, selectedDoc, docContent)
      if (result.success) {
        loadDocuments()
      } else {
        setError(result.error || '保存失败')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  // Document creation removed - only edit existing workspace docs

  return (
    <div className="agent-editor-overlay" onClick={onClose}>
      <div className="agent-editor" onClick={e => e.stopPropagation()}>
        <div className="editor-header">
          <h3>代理设置 - {agent.name}</h3>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <div className="editor-content">
          {/* 基本设置 */}
          <div className="editor-section">
            <h4>基本设置</h4>
            <div className="form-group">
              <label>名称</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>模型</label>
              <select value={model} onChange={e => setModel(e.target.value)}>
                {availableModels.length === 0 ? (
                  <option value="">加载中...</option>
                ) : (
                  availableModels.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.provider})
                    </option>
                  ))
                )}
              </select>
            </div>
            <button className="save-btn" onClick={handleSaveBasic} disabled={saving}>
              {saving ? '保存中...' : '保存基本设置'}
            </button>
          </div>

          {/* 文档编辑 */}
          <div className="editor-section">
            <h4>系统提示词文档</h4>
            <div className="document-list">
              {documents.map(doc => (
                <button
                  key={doc.name}
                  className={`doc-item ${selectedDoc === doc.name ? 'active' : ''} ${!doc.exists ? 'not-exists' : ''}`}
                  onClick={() => selectDocument(doc.name)}
                  title={doc.exists ? `${doc.name} (${Math.round(doc.size / 1024 * 10) / 10}KB)` : `${doc.name} (未创建)`}
                >
                  {doc.name}
                  {doc.exists && doc.size > 0 && <span className="doc-size">({Math.round(doc.size / 1024 * 10) / 10}KB)</span>}
                  {!doc.exists && <span className="doc-size">(空)</span>}
                </button>
              ))}
            </div>

            {selectedDoc && (
              <div className="document-editor">
                <div className="doc-header">
                  <span>{selectedDoc}</span>
                </div>
                <textarea
                  value={docContent}
                  onChange={e => setDocContent(e.target.value)}
                  placeholder="编辑文档内容..."
                  disabled={loading}
                />
                <button className="save-btn" onClick={handleSaveDocument} disabled={saving || loading}>
                  {saving ? '保存中...' : '保存文档'}
                </button>
              </div>
            )}
          </div>

          {error && <div className="error-message">{error}</div>}
        </div>
      </div>
    </div>
  )
}