import { useState, useEffect, useCallback, useMemo } from 'react'
import type { Agent, GeneratedImage, TextToImageStatus } from '../types'
import { getGatewayClient } from '../websocket-client'
import './TextToImage.css'

interface TextToImageProps {
  agents: Agent[]
  selectedAgentId: string | null
  onSelectAgent: (agentId: string | null) => void
  onBack: () => void
}

interface AgentPromptResult {
  success: boolean
  prompt?: string
  error?: string
}

function inferProgressPhase(message: string): TextToImageStatus['phase'] {
  if (message.includes('下载')) return 'downloading'
  if (
    message.includes('准备 Chrome') ||
    message.includes('等待关闭旧 Chrome') ||
    message.includes('进入 Create image') ||
    message.includes('等待出图')
  ) {
    return 'generating'
  }

  return 'idle'
}

function buildChineseOptimizationInstruction(description: string): string {
  return [
    '你是一名专业的文生图提示词优化师。',
    '请把下面这段用户需求改写成适合继续编辑和确认的中文文生图提示词。',
    '要求：',
    '1. 输出必须是中文。',
    '2. 保留用户核心意图，不要跑题，不要加入用户没要求的主体设定。',
    '3. 补足画面主体、场景、构图、镜头、光线、材质、风格等关键视觉信息。',
    '4. 语气自然，适合人继续手动修改。',
    '5. 只输出最终中文提示词，不要解释，不要加标题，不要使用 Markdown，不要使用代码块。',
    '',
    '用户原始需求：',
    description.trim()
  ].join('\n')
}

function buildEnglishGenerationInstruction(chinesePrompt: string): string {
  return [
    'You are a professional image prompt writer for Gemini image generation.',
    'Convert the following Chinese image prompt into a fluent, high-quality English image prompt for Gemini web image generation.',
    'Requirements:',
    '1. Output must be English only.',
    '2. Preserve the exact intent of the Chinese prompt.',
    '3. Make the prompt visually clear and generation-ready, but do not add unrelated ideas.',
    '4. Do not explain, do not add labels, do not use Markdown, do not use code fences.',
    '',
    'Chinese prompt:',
    chinesePrompt.trim()
  ].join('\n')
}

function normalizePrompt(text: string): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, match => match.replace(/```/g, '').trim())
    .replace(/^prompt\s*[:：]\s*/i, '')
    .replace(/^optimized prompt\s*[:：]\s*/i, '')
    .replace(/^中文提示词\s*[:：]\s*/i, '')
    .replace(/^英文提示词\s*[:：]\s*/i, '')
    .trim()

  return cleaned.replace(/^["'\n]+|["'\n]+$/g, '').trim()
}

export default function TextToImage({ agents, selectedAgentId, onSelectAgent, onBack }: TextToImageProps) {
  const [rawDescription, setRawDescription] = useState('')
  const [optimizedChinesePrompt, setOptimizedChinesePrompt] = useState('')
  const [generatedEnglishPrompt, setGeneratedEnglishPrompt] = useState('')
  const [englishPromptPreview, setEnglishPromptPreview] = useState('')
  const [status, setStatus] = useState<TextToImageStatus>({ phase: 'idle', message: '' })
  const [images, setImages] = useState<GeneratedImage[]>([])
  const [optimizedSourceDescription, setOptimizedSourceDescription] = useState('')
  const [optimizedByAgentId, setOptimizedByAgentId] = useState('')
  const [englishSourceChinesePrompt, setEnglishSourceChinesePrompt] = useState('')
  const [englishByAgentId, setEnglishByAgentId] = useState('')

  const currentAgentId = selectedAgentId || ''

  const selectedAgentName = useMemo(() => {
    return agents.find(agent => agent.id === currentAgentId)?.name || ''
  }, [agents, currentAgentId])

  const loadImages = useCallback(async () => {
    if (window.electron) {
      const result = await window.electron.textToImageList()
      setImages(result)
    }
  }, [])

  useEffect(() => {
    loadImages()
  }, [loadImages])

  useEffect(() => {
    if (window.electron?.onTextToImageProgress) {
      const unsubscribe = window.electron.onTextToImageProgress((message: string) => {
        setStatus(prev => ({ ...prev, phase: inferProgressPhase(message), message }))
      })
      return unsubscribe
    }
  }, [])

  const runAgentPrompt = useCallback(async (agentId: string, instruction: string, sessionPrefix: string): Promise<AgentPromptResult> => {
    const client = getGatewayClient()
    const result = await client.awaitAgentResponse(agentId, instruction, {
      sessionId: `${sessionPrefix}-${Date.now().toString(36)}`,
      timeoutMs: 90000
    })

    const prompt = normalizePrompt(result.text || '')
    if (result.success && prompt) {
      return { success: true, prompt }
    }

    return { success: false, error: result.error || 'Agent 未返回有效内容' }
  }, [])

  const createChinesePrompt = useCallback(async (description: string, agentId: string): Promise<AgentPromptResult> => {
    return runAgentPrompt(agentId, buildChineseOptimizationInstruction(description), 'text-to-image-zh')
  }, [runAgentPrompt])

  const createEnglishPrompt = useCallback(async (chinesePrompt: string, agentId: string): Promise<AgentPromptResult> => {
    return runAgentPrompt(agentId, buildEnglishGenerationInstruction(chinesePrompt), 'text-to-image-en')
  }, [runAgentPrompt])

  const chinesePromptIsFresh =
    optimizedChinesePrompt.trim().length > 0 &&
    optimizedSourceDescription === rawDescription.trim() &&
    optimizedByAgentId === currentAgentId

  const englishPromptIsFresh =
    generatedEnglishPrompt.trim().length > 0 &&
    englishSourceChinesePrompt === optimizedChinesePrompt.trim() &&
    englishByAgentId === currentAgentId

  const handleOptimize = async () => {
    const description = rawDescription.trim()
    if (!description || !currentAgentId) {
      setStatus({ phase: 'error', message: '请选择一个 Agent 并输入原始需求' })
      return
    }

    setStatus({ phase: 'optimizing', message: '正在生成中文优化稿...' })

    try {
      const result = await createChinesePrompt(description, currentAgentId)
      if (!result.success || !result.prompt) {
        setStatus({ phase: 'error', message: result.error || 'Agent 未返回有效中文提示词' })
        return
      }

      setOptimizedChinesePrompt(result.prompt)
      setOptimizedSourceDescription(description)
      setOptimizedByAgentId(currentAgentId)
      setGeneratedEnglishPrompt('')
      setEnglishPromptPreview('')
      setEnglishSourceChinesePrompt('')
      setEnglishByAgentId('')
      setStatus({ phase: 'idle', message: '中文优化稿已生成，可继续修改后再生图' })
    } catch (error) {
      setStatus({ phase: 'error', message: '优化失败: ' + String(error) })
    }
  }

  const handleGenerate = async () => {
    const description = rawDescription.trim()
    if (!description) {
      setStatus({ phase: 'error', message: '请输入原始需求' })
      return
    }

    if (!currentAgentId) {
      setStatus({ phase: 'error', message: '请先选择一个 Agent' })
      return
    }

    try {
      let chinesePrompt = optimizedChinesePrompt.trim()

      if (!chinesePromptIsFresh) {
        setStatus({ phase: 'optimizing', message: '正在生成中文优化稿...' })
        const zhResult = await createChinesePrompt(description, currentAgentId)

        if (!zhResult.success || !zhResult.prompt) {
          setStatus({ phase: 'error', message: zhResult.error || 'Agent 未返回有效中文提示词' })
          return
        }

        chinesePrompt = zhResult.prompt
        setOptimizedChinesePrompt(chinesePrompt)
        setOptimizedSourceDescription(description)
        setOptimizedByAgentId(currentAgentId)
      }

      let englishPrompt = generatedEnglishPrompt.trim()
      if (!(englishPromptIsFresh && englishSourceChinesePrompt === chinesePrompt)) {
        setStatus({ phase: 'optimizing', message: '正在生成英文出图提示词...' })
        const enResult = await createEnglishPrompt(chinesePrompt, currentAgentId)

        if (!enResult.success || !enResult.prompt) {
          setStatus({ phase: 'error', message: enResult.error || 'Agent 未返回有效英文提示词' })
          return
        }

        englishPrompt = enResult.prompt
        setGeneratedEnglishPrompt(englishPrompt)
        setEnglishPromptPreview(englishPrompt)
        setEnglishSourceChinesePrompt(chinesePrompt)
        setEnglishByAgentId(currentAgentId)
      } else {
        setEnglishPromptPreview(englishPrompt)
      }

      setStatus({ phase: 'generating', message: '正在启动浏览器...' })
      const result = await window.electron!.textToImageGenerate(englishPrompt, chinesePrompt)

      if (result.success && result.image) {
        setStatus({ phase: 'complete', message: '图片生成成功!' })
        setImages(prev => [result.image!, ...prev])
      } else {
        setStatus({ phase: 'error', message: result.error || '生成失败' })
      }
    } catch (error) {
      setStatus({ phase: 'error', message: '生成失败: ' + String(error) })
    }
  }

  const handleChinesePromptChange = (value: string) => {
    setOptimizedChinesePrompt(value)
    setGeneratedEnglishPrompt('')
    setEnglishPromptPreview('')
    setEnglishSourceChinesePrompt('')
    setEnglishByAgentId('')
  }

  const handleDelete = async (id: string) => {
    if (!window.electron) return

    const result = await window.electron.textToImageDelete(id)
    if (result.success) {
      setImages(prev => prev.filter(img => img.id !== id))
    }
  }

  const handleOpenImage = async (filePath: string) => {
    if (window.electron) {
      await window.electron.openPath(filePath)
    }
  }

  const handleCheckAuth = async () => {
    if (!window.electron) return

    const result = await window.electron.textToImageCheckAuth()
    if (result.isAuthenticated) {
      setStatus({ phase: 'idle', message: '已登录 Gemini' })
    } else {
      setStatus({ phase: 'error', message: result.error || '未登录 Gemini，请先准备 Chrome 会话并完成登录' })
    }
  }

  const handleOpenLogin = async () => {
    if (!window.electron) return

    setStatus({ phase: 'generating', message: '准备 Chrome' })
    const result = await window.electron.textToImageOpenLogin()
    if (result.success) {
      setStatus({ phase: 'idle', message: 'Gemini 专用 Chrome 已准备好。首次使用请先在该窗口登录 Google，再回来点“检查登录”。' })
    } else {
      setStatus({ phase: 'error', message: result.error || '准备 Chrome 会话失败' })
    }
  }

  const isLoading = status.phase === 'optimizing' || status.phase === 'generating' || status.phase === 'downloading'
  const primaryButtonLabel = chinesePromptIsFresh ? '生成图片' : '优化并生成图片'

  return (
    <div className="text-to-image-page">
      <div className="tti-page-header">
        <div>
          <button className="tti-back-btn" onClick={onBack}>← 返回主工作台</button>
          <h2>文生图工作台</h2>
          <p>先生成中文优化稿，确认后再自动转成英文提示词发给 Gemini 出图。</p>
        </div>
      </div>

      <div className="tti-page-content">
        <div className="tti-input-section">
          <div className="tti-form-group">
            <label>选择 Agent</label>
            <select
              value={currentAgentId}
              onChange={e => onSelectAgent(e.target.value || null)}
              disabled={isLoading}
            >
              <option value="">-- 请选择 Agent --</option>
              {agents.map(agent => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
            <small>{selectedAgentName ? `当前用于优化与翻译的 Agent：${selectedAgentName}` : '请选择一个负责优化提示词的 Agent。'}</small>
          </div>

          <div className="tti-form-group">
            <label>原始需求</label>
            <textarea
              value={rawDescription}
              onChange={e => setRawDescription(e.target.value)}
              placeholder="输入你想画的内容、风格、场景、构图或用途..."
              disabled={isLoading}
              rows={4}
            />
          </div>

          <div className="tti-form-group">
            <label>中文优化稿</label>
            <textarea
              value={optimizedChinesePrompt}
              onChange={e => handleChinesePromptChange(e.target.value)}
              placeholder="点击“优化提示词”后，这里会出现可继续修改的中文成稿..."
              disabled={isLoading}
              rows={8}
            />
            <small>这份中文稿是主编辑区。你后续修改这里，再点生图时，系统会基于最新中文稿重新生成英文出图提示词。</small>
          </div>

          <div className="tti-form-group">
            <label>发送给 Gemini 的英文提示词预览</label>
            <textarea
              value={englishPromptPreview}
              readOnly
              placeholder="点击“生成图片”后，这里会显示本次实际发给 Gemini 的英文提示词..."
              rows={6}
            />
          </div>

          <div className="tti-button-row">
            <button
              className="tti-btn secondary"
              onClick={handleOptimize}
              disabled={!rawDescription.trim() || !currentAgentId || isLoading}
            >
              优化提示词
            </button>
            <button
              className="tti-btn secondary"
              onClick={handleCheckAuth}
              disabled={isLoading}
            >
              检查登录
            </button>
            <button
              className="tti-btn secondary"
              onClick={handleOpenLogin}
              disabled={isLoading}
            >
              准备 Chrome 会话
            </button>
          </div>

          {status.message && (
            <div className={`tti-status ${status.phase}`}>
              {(status.phase === 'generating' || status.phase === 'optimizing' || status.phase === 'downloading') && (
                <span className="spinner"></span>
              )}
              {status.message}
            </div>
          )}

          <button
            className="tti-btn primary"
            onClick={handleGenerate}
            disabled={isLoading || !rawDescription.trim()}
          >
            {isLoading ? '处理中...' : primaryButtonLabel}
          </button>
        </div>

        <div className="tti-gallery-section">
          <div className="tti-gallery-header">
            <h3>历史图片 ({images.length})</h3>
            <p>生成成功的图片会自动下载回软件并展示在这里。</p>
          </div>
          <div className="tti-gallery">
            {images.length === 0 ? (
              <div className="tti-empty">
                暂无生成的图片
              </div>
            ) : (
              images.map(image => (
                <div key={image.id} className="tti-image-card">
                  <div className="tti-image-wrapper">
                    <img
                      src={`file://${image.filePath}`}
                      alt={image.prompt}
                      onClick={() => handleOpenImage(image.filePath)}
                    />
                    {image.status === 'generating' && (
                      <div className="tti-image-overlay">
                        <span className="spinner"></span>
                        生成中...
                      </div>
                    )}
                    {image.status === 'error' && (
                      <div className="tti-image-overlay error">
                        生成失败
                      </div>
                    )}
                  </div>
                  <div className="tti-image-info">
                    <p className="tti-image-prompt" title={image.prompt}>
                      {image.prompt}
                    </p>
                    <div className="tti-image-actions">
                      <button onClick={() => handleOpenImage(image.filePath)}>打开</button>
                      <button onClick={() => handleDelete(image.id)}>删除</button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
