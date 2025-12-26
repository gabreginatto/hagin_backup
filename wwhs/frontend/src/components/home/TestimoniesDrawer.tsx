import { useState, useEffect } from 'react'
import type { TestimonyCondition } from '../../types/home'
import { mockTestimonyConditions } from '../../data/mockData'
import { getConditionsByParent, type TopicSuggestion } from '../../data/searchSuggestions'
import './TestimoniesDrawer.css'

interface TestimoniesDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectCondition: (condition: TestimonyCondition) => void
}

interface SubconditionSelection {
  id: string
  displayName: string
  count: number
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

export function TestimoniesDrawer({ isOpen, onClose, onSelectCondition }: TestimoniesDrawerProps) {
  const [selectedParent, setSelectedParent] = useState<TestimonyCondition | null>(null)
  const [subconditions, setSubconditions] = useState<TopicSuggestion[]>([])

  // Reset state when drawer closes
  useEffect(() => {
    if (!isOpen) {
      setSelectedParent(null)
      setSubconditions([])
    }
  }, [isOpen])

  // Load subconditions when parent is selected
  useEffect(() => {
    if (selectedParent) {
      const conditions = getConditionsByParent(selectedParent.label)
      setSubconditions(conditions)
    }
  }, [selectedParent])

  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const handleParentClick = (condition: TestimonyCondition) => {
    setSelectedParent(condition)
  }

  const handleBack = () => {
    setSelectedParent(null)
  }

  const handleSubconditionSelect = (subcondition: TopicSuggestion) => {
    // Create a TestimonyCondition-like object for the subcondition
    onSelectCondition({
      id: subcondition.id,
      label: subcondition.displayName,
      icon: selectedParent?.icon || '🩹',
      iconBgColor: selectedParent?.iconBgColor || 'teal',
      storyCount: subcondition.count,
    })
  }

  return (
    <>
      {/* Backdrop overlay */}
      <div className="testimonies-backdrop" onClick={handleBackdropClick} />

      {/* Drawer panel */}
      <div className="testimonies-drawer">
        {/* Drag handle */}
        <div className="drawer-handle-container">
          <div className="drawer-handle" />
        </div>

        {/* Header */}
        <div className="drawer-header">
          {selectedParent ? (
            <>
              <button className="drawer-back-btn" onClick={handleBack}>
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
                <h2 className="drawer-title">Browse Testimonies</h2>
                <p className="drawer-subtitle">Filter stories by condition or need.</p>
              </div>
              <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </>
          )}
        </div>

        {/* Subcategory header when viewing subconditions */}
        {selectedParent && (
          <div className="subcategory-header">
            <div
              className="subcategory-header-icon"
              style={{ backgroundColor: colorMap[selectedParent.iconBgColor] || 'rgba(255,255,255,0.1)' }}
            >
              <span className="condition-icon-emoji">{selectedParent.icon}</span>
            </div>
            <div className="subcategory-header-text">
              <h3 className="subcategory-header-title">{selectedParent.label}</h3>
              <p className="subcategory-header-subtitle">Select a specific condition</p>
            </div>
          </div>
        )}

        {/* Content - either parent categories or subconditions */}
        <div className={`drawer-content ${selectedParent ? 'drawer-content-slide' : ''}`}>
          {selectedParent ? (
            // Subconditions list
            subconditions.map(subcondition => (
              <button
                key={subcondition.id}
                className="subcategory-item"
                onClick={() => handleSubconditionSelect(subcondition)}
              >
                <span className="subcategory-label">{subcondition.displayName}</span>
                <div className="subcategory-right">
                  <span className="subcategory-count">{subcondition.count.toLocaleString()}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" className="subcategory-arrow">
                    <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </button>
            ))
          ) : (
            // Parent categories list
            mockTestimonyConditions.map(condition => (
              <button
                key={condition.id}
                className="condition-card"
                onClick={() => handleParentClick(condition)}
              >
                <div className="condition-left">
                  <div
                    className="condition-icon"
                    style={{ backgroundColor: colorMap[condition.iconBgColor] || 'rgba(255,255,255,0.1)' }}
                  >
                    <span className="condition-icon-emoji">{condition.icon}</span>
                  </div>
                  <span className="condition-label">{condition.label}</span>
                </div>
                <div className="condition-right">
                  <span className="condition-count">{condition.storyCount.toLocaleString()} stories</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" className="condition-arrow">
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
