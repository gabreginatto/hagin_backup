import { useState, useRef, useCallback } from 'react'
import type { KeyboardEvent } from 'react'
import './SearchInput.css'

interface SearchInputProps {
  onSearch: (query: string) => void
  loading: boolean
}

export default function SearchInput({ onSearch, loading }: SearchInputProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const handleSearch = useCallback(() => {
    if (query.trim() && !loading) {
      onSearch(query.trim())
      setQuery('')
      // Blur input to dismiss keyboard on mobile
      inputRef.current?.blur()
    }
  }, [query, loading, onSearch])

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSearch()
    }
  }

  return (
    <div className="search-form">
      <div className="search-container">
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
          disabled={loading || !query.trim()}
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
  )
}
