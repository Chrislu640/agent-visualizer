import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electron', {
  getAgents: () => ipcRenderer.invoke('get-agents'),
  getSubagentRuns: () => ipcRenderer.invoke('get-subagent-runs'),
  getSessions: () => ipcRenderer.invoke('get-sessions'),
  getGatewayLogs: (lines?: number) => ipcRenderer.invoke('get-gateway-logs', lines),
  watchLogs: () => ipcRenderer.invoke('watch-logs'),
  getDeviceIdentity: () => ipcRenderer.invoke('get-device-identity'),
  onLogChanged: (callback: (data: { path: string }) => void) => {
    ipcRenderer.on('log-changed', (_, data) => callback(data))
  },
  // 打开本地文件或目录
  openPath: (path: string) => ipcRenderer.invoke('open-path', path),
  // 在 Finder 中显示
  showInFinder: (path: string) => ipcRenderer.invoke('show-in-finder', path),

  // ========== 代理管理 API ==========
  // 创建代理
  createAgent: (config: {
    name: string
    model?: string
    workspace?: string
    parentAgentId?: string
  }) => ipcRenderer.invoke('create-agent', config),
  // 更新代理
  updateAgent: (agentId: string, updates: {
    name?: string
    model?: string
    workspace?: string
  }) => ipcRenderer.invoke('update-agent', agentId, updates),
  // 删除代理
  deleteAgent: (agentId: string) => ipcRenderer.invoke('delete-agent', agentId),
  // 添加子代理关系
  addSubagent: (parentId: string, childId: string) => ipcRenderer.invoke('add-subagent', parentId, childId),
  // 移除子代理关系
  removeSubagent: (parentId: string, childId: string) => ipcRenderer.invoke('remove-subagent', parentId, childId),

  // ========== 代理文档 API ==========
  // 获取可用模型列表
  getAvailableModels: () => ipcRenderer.invoke('get-available-models'),
  // 获取代理文档列表
  getAgentDocuments: (agentId: string) => ipcRenderer.invoke('get-agent-documents', agentId),
  // 读取代理文档
  getAgentDocument: (agentId: string, docName: string) => ipcRenderer.invoke('get-agent-document', agentId, docName),
  // 写入代理文档
  setAgentDocument: (agentId: string, docName: string, content: string) => ipcRenderer.invoke('set-agent-document', agentId, docName, content),

  // ========== 文生图 API ==========
  // 优化提示词
  textToImageOptimize: (agentId: string, description: string) => ipcRenderer.invoke('text-to-image:optimize', agentId, description),
  // 执行图片生成
  textToImageGenerate: (prompt: string, originalDescription: string) => ipcRenderer.invoke('text-to-image:generate', prompt, originalDescription),
  // 获取历史图片列表
  textToImageList: () => ipcRenderer.invoke('text-to-image:list'),
  // 删除图片
  textToImageDelete: (id: string) => ipcRenderer.invoke('text-to-image:delete', id),
  // 检查 Gemini 登录状态
  textToImageCheckAuth: () => ipcRenderer.invoke('text-to-image:check-auth'),
  // 准备受控 Chrome 会话
  textToImageOpenLogin: () => ipcRenderer.invoke('text-to-image:open-login'),
  // 监听进度更新
  onTextToImageProgress: (callback: (message: string) => void) => {
    const listener = (_: any, message: string) => callback(message)
    ipcRenderer.on('text-to-image:progress', listener)
    return () => ipcRenderer.removeListener('text-to-image:progress', listener)
  },
})
