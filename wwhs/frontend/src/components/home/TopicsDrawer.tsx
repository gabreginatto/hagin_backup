import { useState, useEffect } from 'react'
import type { TopicCategory } from '../../types/home'
import { mockTopicCategories } from '../../data/mockData'
import { getTopicsByParent, type TopicSuggestion } from '../../data/searchSuggestions'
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
  const [selectedParent, setSelectedParent] = useState<TopicCategory | null>(null)
  const [subtopics, setSubtopics] = useState<TopicSuggestion[]>([])

  // Reset state when drawer closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedParent(null)
      setSubtopics([])
    }
  }, [isOpen])

  // Load subtopics when parent is selected
  useEffect(() => {
    if (selectedParent) {
      const topics = getTopicsByParent(selectedParent.label)
      setSubtopics(topics)
    }
  }, [selectedParent])

  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const handleParentClick = (topic: TopicCategory) => {
    setSelectedParent(topic)
  }

  const handleBack = () => {
    setSelectedParent(null)
  }

  const handleSubtopicSelect = (subtopic: TopicSuggestion) => {
    // Create a TopicCategory-like object for the subtopic
    onSelectTopic({
      id: subtopic.id,
      label: subtopic.displayName,
      icon: selectedParent?.icon || '🔥',
      iconBgColor: selectedParent?.iconBgColor || 'amber',
      sermonCount: subtopic.count,
    })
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
          {selectedParent ? (
            <>
              <button className="topics-back-btn" onClick={handleBack}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Back
              </button>
              <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </>
          ) : (
            <>
              <div className="drawer-header-text">
                <h2 className="drawer-title">Browse Topics</h2>
                <p className="drawer-subtitle">Explore teachings by subject.</p>
              </div>
              <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </>
          )}
        </div>

        {/* Subtopic header when viewing subtopics */}
        {selectedParent && (
          <div className="subtopic-header">
            <div
              className="subtopic-header-icon"
              style={{ backgroundColor: colorMap[selectedParent.iconBgColor] || 'rgba(255,255,255,0.1)' }}
            >
              <span className="topic-icon-emoji">{selectedParent.icon}</span>
            </div>
            <div className="subtopic-header-text">
              <h3 className="subtopic-header-title">{selectedParent.label}</h3>
              <p className="subtopic-header-subtitle">Select a specific topic</p>
            </div>
          </div>
        )}

        {/* Content - either parent categories or subtopics */}
        <div className={`drawer-content ${selectedParent ? 'topics-content-slide' : ''}`}>
          {selectedParent ? (
            // Subtopics list
            subtopics.map(subtopic => (
              <button
                key={subtopic.id}
                className="subtopic-item"
                onClick={() => handleSubtopicSelect(subtopic)}
              >
                <span className="subtopic-label">{subtopic.displayName}</span>
                <div className="subtopic-right">
                  <span className="subtopic-count">{subtopic.count.toLocaleString()}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" className="subtopic-arrow">
                    <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </button>
            ))
          ) : (
            // Parent categories list
            mockTopicCategories.map(topic => (
              <button
                key={topic.id}
                className="topic-card"
                onClick={() => handleParentClick(topic)}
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
                <div className="topic-right">
                  <span className="topic-count">{topic.sermonCount.toLocaleString()} sermons</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" className="topic-arrow">
                    <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  )
}
