import { useState, useRef, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { KeyboardEvent } from 'react'
import { filterSuggestions, type TopicSuggestion } from '../data/searchSuggestions'
import './SearchInput.css'

interface SearchFilter {
  type: string
  value: string
  label: string
}

interface SearchInputProps {
  onSearch: (query: string) => void
  onTopicOnlySearch?: (topicLabel: string) => void
  loading: boolean
  filter?: SearchFilter | null
  onFilterClear?: () => void
  hideInlineFilter?: boolean
  onTopicSelect?: (topic: TopicSuggestion) => void
  autoFocus?: boolean
}

export default function SearchInput({ onSearch, onTopicOnlySearch, loading, filter, onFilterClear, hideInlineFilter, onTopicSelect, autoFocus }: SearchInputProps) {
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<TopicSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const [dropdownPos, setDropdownPos] = useState({ bottom: 0, left: 0, width: 0 })
  const inputRef = useRef<HTMLInputElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const suggestionsRef = useRef<HTMLDivElement>(null)

  // Filter suggestions as user types (disabled when a filter is already active)
  useEffect(() => {
    // Don't show type-ahead suggestions when a filter is active
    if (filter != null) {
      setSuggestions([])
      setShowSuggestions(false)
      return
    }

    if (query.length >= 2) {
      const filtered = filterSuggestions(query, 6)
      setSuggestions(filtered)
      setShowSuggestions(filtered.length > 0)
      setHighlightedIndex(-1)
    } else {
      setSuggestions([])
      setShowSuggestions(false)
    }
  }, [query, filter])

  // Update dropdown position when showing
  useEffect(() => {
    if (showSuggestions && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect()
      setDropdownPos({
        bottom: window.innerHeight - rect.top + 8,
        left: rect.left,
        width: rect.width,
      })
    }
  }, [showSuggestions, suggestions])

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        suggestionsRef.current &&
        !suggestionsRef.current.contains(e.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(e.target as Node)
      ) {
        setShowSuggestions(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Auto-focus input when autoFocus prop is true (e.g., coming from home page)
  useEffect(() => {
    if (autoFocus && inputRef.current) {
      // Small delay to ensure view transition is complete
      const timer = setTimeout(() => {
        inputRef.current?.focus()
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [autoFocus])

  const handleSuggestionSelect = useCallback((suggestion: TopicSuggestion) => {
    setShowSuggestions(false)
    setQuery('')
    if (onTopicSelect) {
      onTopicSelect(suggestion)
    } else {
      // Default: search for the topic
      onSearch(suggestion.displayName)
    }
    inputRef.current?.blur()
  }, [onTopicSelect, onSearch])

  const handleSearch = useCallback(() => {
    if (loading) return

    if (query.trim()) {
      // Normal search with query
      onSearch(query.trim())
      setQuery('')
      inputRef.current?.blur()
    } else if (filter && onTopicOnlySearch) {
      // Topic-only search: filter exists but no query
      onTopicOnlySearch(filter.label)
      inputRef.current?.blur()
    }
  }, [query, loading, onSearch, onTopicOnlySearch, filter])

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedIndex(prev =>
          prev < suggestions.length - 1 ? prev + 1 : 0
        )
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedIndex(prev =>
          prev > 0 ? prev - 1 : suggestions.length - 1
        )
      } else if (e.key === 'Enter' && highlightedIndex >= 0) {
        e.preventDefault()
        handleSuggestionSelect(suggestions[highlightedIndex])
        return
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setShowSuggestions(false)
        return
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      setShowSuggestions(false)
      handleSearch()
    }
  }

  return (
    <div className="search-form">
      <div className="search-input-wrapper" ref={wrapperRef}>
        <div className="search-container">
        {filter && !hideInlineFilter && (
          <span className="inline-filter-chip">
            {filter.label}
            {onFilterClear && (
              <button className="inline-chip-clear" onClick={onFilterClear} aria-label="Clear filter">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="12" height="12">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          className="search-input"
          placeholder="Ask a question..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="sentences"
          spellCheck={false}
          enterKeyHint="search"
        />
        <button
          type="button"
          className="search-button"
          disabled={loading || (!query.trim() && !filter)}
          onClick={handleSearch}
          aria-label="Search"
        >
          {loading ? (
            <span className="button-loading" />
          ) : (
            <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
          )}
        </button>
        </div>

      </div>

      {/* Type-ahead suggestions dropdown - rendered as portal to escape overflow */}
      {/* Never show suggestions when a filter is active */}
      {showSuggestions && suggestions.length > 0 && !filter && createPortal(
        <div
          className="suggestions-dropdown"
          ref={suggestionsRef}
          data-portal="true"
          style={{
            position: 'fixed',
            bottom: `${dropdownPos.bottom}px`,
            left: `${dropdownPos.left}px`,
            width: `${dropdownPos.width}px`,
            zIndex: 9999,
          }}
        >
          {suggestions.map((suggestion, index) => (
            <button
              key={suggestion.id}
              className={`suggestion-item ${index === highlightedIndex ? 'highlighted' : ''} ${suggestion.type === 'condition' ? 'condition-item' : ''}`}
              onClick={() => handleSuggestionSelect(suggestion)}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              <span className="suggestion-name">
                {suggestion.icon && <span className="suggestion-icon">{suggestion.icon}</span>}
                {suggestion.displayName}
              </span>
              <span className="suggestion-category">{suggestion.category}</span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  )
}
