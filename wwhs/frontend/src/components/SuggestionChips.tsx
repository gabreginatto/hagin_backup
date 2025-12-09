import './SuggestionChips.css'

interface SuggestionChipsProps {
  suggestions: string[]
  onSuggestionClick: (suggestion: string, isExpand: boolean) => void
}

export function SuggestionChips({ suggestions, onSuggestionClick }: SuggestionChipsProps) {
  if (!suggestions || suggestions.length === 0) return null

  return (
    <div className="suggestion-chips">
      {suggestions.map((suggestion, index) => {
        const isExpand = suggestion.startsWith('✨')
        return (
          <button
            key={index}
            className={`suggestion-chip ${isExpand ? 'expand' : ''}`}
            onClick={() => onSuggestionClick(suggestion, isExpand)}
          >
            {suggestion}
          </button>
        )
      })}
    </div>
  )
}
