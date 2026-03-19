import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import type { Agent, SubagentRun, SessionData } from './types'

interface AgentGraphProps {
  agents: Agent[]
  subagentRuns: { [key: string]: SubagentRun }
  sessions: SessionData[]
  selectedAgent: string | null
  onAgentSelect: (agentId: string | null) => void
}

interface NodeData extends d3.SimulationNodeDatum {
  id: string
  name: string
  type: 'agent' | 'subagent'
  model?: string
  parentId?: string
  status?: 'active' | 'idle' | 'busy'
  tokenCount?: number
}

interface LinkData {
  source: string
  target: string
  type: 'subagent' | 'allowed' | 'active'
  value?: number
}

function AgentGraph({ agents, subagentRuns, sessions, selectedAgent, onAgentSelect }: AgentGraphProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 })

  // 计算每个代理的活跃度和 Token 使用
  const agentStats = useRef<Map<string, { tokenCount: number; eventCount: number; lastActive: number; hasRecentActivity: boolean }>>(new Map())

  useEffect(() => {
    const stats = new Map<string, { tokenCount: number; eventCount: number; lastActive: number; hasRecentActivity: boolean }>()

    sessions.forEach(session => {
      if (!stats.has(session.agentId)) {
        stats.set(session.agentId, { tokenCount: 0, eventCount: 0, lastActive: 0, hasRecentActivity: false })
      }
      const stat = stats.get(session.agentId)!
      stat.eventCount += session.events.length

      session.events.forEach(event => {
        const time = new Date(event.timestamp).getTime()
        if (time > stat.lastActive) stat.lastActive = time

        // 估算 token（简单估算：每 4 个字符约 1 个 token）
        if (event.message?.content) {
          event.message.content.forEach(c => {
            if (c.text) stat.tokenCount += Math.ceil(c.text.length / 4)
          })
        }
      })
    })

    // 检查最近 2 分钟内的活动
    const now = Date.now()
    stats.forEach(stat => {
      stat.hasRecentActivity = (now - stat.lastActive) < 120000 // 2 分钟内
    })

    agentStats.current = stats
  }, [sessions])

  // 更新尺寸
  useEffect(() => {
    const updateDimensions = () => {
      if (svgRef.current?.parentElement) {
        const { width, height } = svgRef.current.parentElement.getBoundingClientRect()
        setDimensions({ width, height })
      }
    }

    updateDimensions()
    window.addEventListener('resize', updateDimensions)
    return () => window.removeEventListener('resize', updateDimensions)
  }, [])

  // 构建节点和连接数据
  const nodes: NodeData[] = agents.map(agent => {
    const stats = agentStats.current.get(agent.id)
    return {
      id: agent.id,
      name: agent.name || agent.id,
      type: 'agent' as const,
      model: agent.model,
      status: stats?.hasRecentActivity ? 'active' : 'idle',
      tokenCount: stats?.tokenCount || 0,
    }
  })

  const links: LinkData[] = []

  // 添加子代理关系
  agents.forEach(agent => {
    if (agent.subagents?.allowAgents) {
      agent.subagents.allowAgents.forEach(allowedId => {
        links.push({
          source: agent.id,
          target: allowedId,
          type: 'allowed',
        })
      })
    }
  })

  // 添加运行中的子代理和活跃连接
  Object.values(subagentRuns).forEach(run => {
    const controllerMatch = run.controllerSessionKey?.match(/agent:(\w+):/)
    const childMatch = run.childSessionKey?.match(/agent:(\w+):/)

    if (controllerMatch && childMatch) {
      const controllerId = controllerMatch[1]
      const childId = childMatch[1]

      if (!nodes.find(n => n.id === childId)) {
        nodes.push({
          id: childId,
          name: childId,
          type: 'subagent',
          parentId: controllerId,
          status: run.endedAt ? 'idle' : 'active',
        })
      }

      // 检查是否正在运行中（没有结束时间）
      const isActive = !run.endedAt
      links.push({
        source: controllerId,
        target: childId,
        type: isActive ? 'active' : 'subagent',
        value: isActive ? 3 : 1,
      })
    }
  })

  // 创建力导向模拟
  useEffect(() => {
    if (!svgRef.current || nodes.length === 0) return

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()

    const g = svg.append('g')

    // 创建渐变和滤镜
    const defs = svg.append('defs')

    // 发光滤镜 - 更柔和的效果
    const glowFilter = defs.append('filter')
      .attr('id', 'glow')
      .attr('x', '-50%')
      .attr('y', '-50%')
      .attr('width', '200%')
      .attr('height', '200%')

    glowFilter.append('feGaussianBlur')
      .attr('stdDeviation', '3')
      .attr('result', 'coloredBlur')

    const feMerge = glowFilter.append('feMerge')
    feMerge.append('feMergeNode').attr('in', 'coloredBlur')
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic')

    // 激活状态的强发光效果
    const activeGlowFilter = defs.append('filter')
      .attr('id', 'activeGlow')
      .attr('x', '-50%')
      .attr('y', '-50%')
      .attr('width', '200%')
      .attr('height', '200%')

    activeGlowFilter.append('feGaussianBlur')
      .attr('stdDeviation', '6')
      .attr('result', 'coloredBlur')

    const activeFeMerge = activeGlowFilter.append('feMerge')
    activeFeMerge.append('feMergeNode').attr('in', 'coloredBlur')
    activeFeMerge.append('feMergeNode').attr('in', 'SourceGraphic')
    activeFeMerge.append('feMergeNode').attr('in', 'SourceGraphic')

    // 箭头渐变 - 从蓝到绿
    const arrowGradient = defs.append('linearGradient')
      .attr('id', 'arrowGradient')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '100%')
      .attr('y2', '0%')

    arrowGradient.append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#00d9ff')
      .attr('stop-opacity', '0.8')

    arrowGradient.append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#00ff88')
      .attr('stop-opacity', '0.8')

    // 精致的箭头标记 - 使用更圆润的形状
    ;['allowed', 'subagent', 'active'].forEach(type => {
      const color = type === 'subagent' ? '#ffa502' : type === 'active' ? '#00ff88' : '#00d9ff'

      defs.append('marker')
        .attr('id', `arrow-${type}`)
        .attr('viewBox', '0 -6 12 12')
        .attr('refX', 32)
        .attr('refY', 0)
        .attr('markerWidth', 10)
        .attr('markerHeight', 10)
        .attr('orient', 'auto')
        .append('path')
        .attr('fill', color)
        .attr('fill-opacity', '0.8')
        .attr('d', 'M-2,-5 L10,0 L-2,5 L0,0 Z') // 更精致的箭头形状
    })

    // 力导向配置 - 更稳定的布局
    const simulation = d3.forceSimulation<NodeData>(nodes)
      .force('charge', d3.forceManyBody().strength(-500))
      .force('center', d3.forceCenter(dimensions.width / 2, dimensions.height / 2))
      .force('link', d3.forceLink<NodeData, LinkData>(links)
        .id(d => d.id)
        .distance(200))
      .force('collide', d3.forceCollide().radius(70))
      .alphaDecay(0.02) // 更慢的衰减，让布局更稳定
      .velocityDecay(0.4) // 更高的阻尼，减少晃动

    // 绘制连线 - 使用曲线路径
    const linkElements = g.append('g')
      .selectAll('path')
      .data(links)
      .join('path')
      .attr('class', d => `link ${d.type}`)
      .attr('stroke', d => d.type === 'active' ? '#00ff88' : d.type === 'subagent' ? '#ffa502' : '#00d9ff')
      .attr('stroke-width', d => d.type === 'active' ? 4 : d.type === 'subagent' ? 3 : 2)
      .attr('stroke-dasharray', d => d.type === 'allowed' ? '8,12' : '')
      .attr('fill', 'none')
      .attr('marker-end', d => `url(#arrow-${d.type})`)
      .attr('opacity', d => d.type === 'active' ? 1 : 0.7)

    // 活跃连线添加流动动画
    linkElements.filter(d => d.type === 'active')
      .attr('stroke-dasharray', '20,10')
      .style('animation', 'flow 2s linear infinite')

    // 绘制节点
    const nodeElements = g.append('g')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('class', 'node')
      .call(d3.drag<SVGGElement, NodeData>()
        .on('start', dragstarted as any)
        .on('drag', dragged as any)
        .on('end', dragended as any) as any)
    // @ts-ignore - D3 click handler type incompatibility
    nodeElements.on('click', function(this: SVGGElement, event: any, d: NodeData) {
      if (d.type === 'agent') {
        onAgentSelect(d.id)
      }
    })

    // 节点外圈光晕 - 只有工作状态才显示脉冲动画
    nodeElements.filter(d => d.status === 'active')
      .append('circle')
      .attr('class', 'pulse-ring')
      .attr('r', 35)
      .attr('fill', 'none')
      .attr('stroke', '#00ff88')
      .attr('stroke-width', 2)
      .attr('opacity', 0.8)

    // 第二层脉冲环 - 延迟动画
    nodeElements.filter(d => d.status === 'active')
      .append('circle')
      .attr('class', 'pulse-ring-delayed')
      .attr('r', 35)
      .attr('fill', 'none')
      .attr('stroke', '#00ff88')
      .attr('stroke-width', 2)
      .attr('opacity', 0.6)

    // 节点圆形
    nodeElements.append('circle')
      .attr('r', 30)
      .attr('fill', d => {
        if (d.type === 'subagent') return '#1a1a2e'
        if (d.id === selectedAgent) return '#0d4a5c'
        return '#16213e'
      })
      .attr('stroke', d => {
        if (d.type === 'subagent') return '#ffa502'
        if (d.status === 'active') return '#00ff88'
        return '#00d9ff'
      })
      .attr('stroke-width', d => d.status === 'active' ? 4 : 2.5)
      .attr('filter', d => d.status === 'active' ? 'url(#activeGlow)' : 'url(#glow)')
      .transition()
      .duration(1000)
      .ease(d3.easeBackOut)
      .attr('r', 30)

    // 工作状态指示灯 - 小圆点
    nodeElements.filter(d => d.status === 'active')
      .append('circle')
      .attr('r', 6)
      .attr('cx', 25)
      .attr('cy', -25)
      .attr('fill', '#00ff88')
      .attr('filter', 'url(#activeGlow)')
      .attr('opacity', 0.9)

    // Token 计数环 - 只在有数据时显示
    nodeElements.each(function(d) {
      if (d.tokenCount && d.tokenCount > 500) {
        const circumference = 2 * Math.PI * 36
        const offset = circumference - Math.min(d.tokenCount / 5000, 1) * circumference

        d3.select(this).append('circle')
          .attr('r', 36)
          .attr('fill', 'none')
          .attr('stroke', '#00d9ff')
          .attr('stroke-width', 2)
          .attr('stroke-dasharray', `${circumference} ${circumference}`)
          .attr('stroke-dashoffset', offset)
          .attr('opacity', 0.5)
          .attr('transform', 'rotate(-90)')
          .style('transform-origin', 'center')
      }
    })

    // 节点类型图标 - 使用 Emoji - 在圆圈中心
    nodeElements.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', 5)
      .attr('font-size', '20px')
      .attr('fill', '#fff')
      .text(d => {
        if (d.type === 'subagent') return '🤖'
        if (d.status === 'active') return '💬'
        return '👤'
      })

    // 节点文字 - 紧贴圆圈底部
    nodeElements.append('text')
      .attr('dy', 36)
      .attr('text-anchor', 'middle')
      .text(d => d.name)
      .attr('font-size', '12px')
      .attr('fill', '#fff')
      .attr('opacity', 0.9)
      .attr('text-shadow', '1px 1px 3px rgba(0,0,0,0.8)')

    // 更新位置 - 使用曲线路径
    simulation.on('tick', () => {
      linkElements.attr('d', d => {
        const source = d.source as unknown as NodeData
        const target = d.target as unknown as NodeData
        // 创建平滑的曲线
        const midX = ((source.x || 0) + (target.x || 0)) / 2
        const midY = ((source.y || 0) + (target.y || 0)) / 2
        return `M${source.x || 0},${source.y || 0} Q${midX},${midY} ${target.x || 0},${target.y || 0}`
      })

      nodeElements.attr('transform', d => `translate(${d.x || 0},${d.y || 0})`)

      // 更新脉冲环的位置（如果需要跟随动画）
      nodeElements.selectAll('.pulse-ring')
        .attr('cx', 0)
        .attr('cy', 0)
      nodeElements.selectAll('.pulse-ring-delayed')
        .attr('cx', 0)
        .attr('cy', 0)
    })

    // 拖拽函数
    function dragstarted(event: d3.D3DragEvent<SVGGElement, NodeData, unknown>, d: NodeData) {
      if (!event.active) simulation.alphaTarget(0.3).restart()
      d.fx = d.x
      d.fy = d.y
    }

    function dragged(event: d3.D3DragEvent<SVGGElement, NodeData, unknown>, d: NodeData) {
      d.fx = event.x
      d.fy = event.y
    }

    function dragended(event: d3.D3DragEvent<SVGGElement, NodeData, unknown>, d: NodeData) {
      if (!event.active) simulation.alphaTarget(0)
      d.fx = null
      d.fy = null
    }

    return () => {
      simulation.stop()
    }
  }, [nodes, links, dimensions, selectedAgent, onAgentSelect])

  return (
    <>
      <style>{`
        @keyframes flow {
          0% {
            stroke-dashoffset: 0;
          }
          100% {
            stroke-dashoffset: -30;
          }
        }

        @keyframes pulse {
          0%, 100% {
            r: 35;
            opacity: 0.8;
          }
          50% {
            r: 45;
            opacity: 0.3;
          }
        }

        @keyframes pulse-delayed {
          0%, 100% {
            r: 35;
            opacity: 0.6;
          }
          50% {
            r: 50;
            opacity: 0.2;
          }
        }

        .pulse-ring {
          animation: pulse 2s ease-in-out infinite;
        }

        .pulse-ring-delayed {
          animation: pulse-delayed 2s ease-in-out infinite 0.5s;
        }

        .link {
          transition: stroke-dashoffset 0.3s ease;
        }

        .node {
          cursor: pointer;
        }
      `}</style>
      <svg
        ref={svgRef}
        className="svg-container"
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
      />
    </>
  )
}

export default AgentGraph
