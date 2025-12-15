import type { TestimonyCondition } from '../../types/home'
import { mockTestimonyConditions } from '../../data/mockData'
import './TestimoniesDrawer.css'

interface TestimoniesDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectCondition: (condition: TestimonyCondition) => void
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
  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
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
          <div className="drawer-header-text">
            <h2 className="drawer-title">Browse Testimonies</h2>
            <p className="drawer-subtitle">Filter stories by condition or need.</p>
          </div>
          <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Condition list */}
        <div className="drawer-content">
          {mockTestimonyConditions.map(condition => (
            <button
              key={condition.id}
              className="condition-card"
              onClick={() => onSelectCondition(condition)}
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
              <div className="condition-count">
                <span>{condition.storyCount} stories</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
