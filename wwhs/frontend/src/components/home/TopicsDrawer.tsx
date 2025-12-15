import type { TopicCategory } from '../../types/home'
import { mockTopicCategories } from '../../data/mockData'
import './TopicsDrawer.css'

interface TopicsDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectTopic: (topic: TopicCategory) => void
}

// Color mapping for icon backgrounds
const colorMap: Record<string, string> = {
  blue: 'rgba(59, 130, 246, 0.2)',
  purple: 'rgba(168, 85, 247, 0.2)',
  amber: 'rgba(245, 158, 11, 0.2)',
  green: 'rgba(34, 197, 94, 0.2)',
  pink: 'rgba(236, 72, 153, 0.2)',
  teal: 'rgba(20, 184, 166, 0.2)',
  yellow: 'rgba(234, 179, 8, 0.2)',
  indigo: 'rgba(99, 102, 241, 0.2)',
}

export function TopicsDrawer({ isOpen, onClose, onSelectTopic }: TopicsDrawerProps) {
  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  return (
    <>
      {/* Backdrop overlay */}
      <div className="topics-backdrop" onClick={handleBackdropClick} />

      {/* Drawer panel */}
      <div className="topics-drawer">
        {/* Drag handle */}
        <div className="drawer-handle-container">
          <div className="drawer-handle" />
        </div>

        {/* Header */}
        <div className="drawer-header">
          <div className="drawer-header-text">
            <h2 className="drawer-title">Browse Topics</h2>
            <p className="drawer-subtitle">Explore teachings by subject.</p>
          </div>
          <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Topic list */}
        <div className="drawer-content">
          {mockTopicCategories.map(topic => (
            <button
              key={topic.id}
              className="topic-card"
              onClick={() => onSelectTopic(topic)}
            >
              <div className="topic-left">
                <div
                  className="topic-icon"
                  style={{ backgroundColor: colorMap[topic.iconBgColor] || 'rgba(255,255,255,0.1)' }}
                >
                  <span className="topic-icon-emoji">{topic.icon}</span>
                </div>
                <span className="topic-label">{topic.label}</span>
              </div>
              <div className="topic-count">
                <span>{topic.sermonCount} sermons</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
