import './TypingIndicator.css'

interface TypingIndicatorProps {
  agentName?: string
}

export default function TypingIndicator({ agentName }: TypingIndicatorProps) {
  return (
    <div className="typing-indicator">
      <span className="typing-icon">🤖</span>
      <span className="typing-text">{agentName || 'Agent'} 正在输入</span>
      <span className="typing-dots">
        <span className="dot"></span>
        <span className="dot"></span>
        <span className="dot"></span>
      </span>
    </div>
  )
}