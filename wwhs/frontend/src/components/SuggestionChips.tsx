import './SuggestionChips.css'

interface SuggestionChipsProps {
  suggestions: string[]
  onSuggestionClick: (suggestion: string, isExpand: boolean) => void
  onFlashCourse?: () => void
  showFlashCourse?: boolean
}

export function SuggestionChips({ suggestions, onSuggestionClick, onFlashCourse, showFlashCourse = false }: SuggestionChipsProps) {
  if (!suggestions || suggestions.length === 0) return null

  // Separate expand chip from other suggestions
  const expandChip = suggestions.find(s => s.startsWith('✨'))
  const otherChips = suggestions.filter(s => !s.startsWith('✨'))

  return (
    <div className="suggestion-chips">
      {/* Expand button first */}
      {expandChip && (
        <button
          className="suggestion-chip expand"
          onClick={() => onSuggestionClick(expandChip, true)}
        >
          {expandChip}
        </button>
      )}

      {/* Flash Course button right after Expand */}
      {showFlashCourse && onFlashCourse && (
        <button
          className="suggestion-chip flash-course"
          onClick={onFlashCourse}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: 6 }}>
            <path d="M7 2v11h3v9l7-12h-4l4-8z" />
          </svg>
          Flash Course
        </button>
      )}

      {/* Other suggestion chips */}
      {otherChips.map((suggestion, index) => (
        <button
          key={index}
          className="suggestion-chip"
          onClick={() => onSuggestionClick(suggestion, false)}
        >
          {suggestion}
        </button>
      ))}
    </div>
  )
}
