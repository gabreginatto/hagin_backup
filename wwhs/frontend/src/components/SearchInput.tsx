import { useState } from 'react'
import type { FormEvent } from 'react'
import './SearchInput.css'

interface SearchInputProps {
  onSearch: (query: string) => void
  loading: boolean
  queryHistory?: string[]
  onClearContext?: () => void
}

export default function SearchInput({ onSearch, loading, queryHistory, onClearContext }: SearchInputProps) {
  const [query, setQuery] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (query.trim() && !loading) {
      onSearch(query.trim())
      setQuery('')  // Clear input after search
    }
  }

  const hasContext = queryHistory && queryHistory.length > 0

  return (
    <form className="search-form" onSubmit={handleSubmit}>
      {hasContext && (
        <div className="context-chips">
          {queryHistory.map((q, i) => (
            <span key={i} className="context-chip">{q}</span>
          ))}
          <button
            type="button"
            onClick={onClearContext}
            className="clear-context"
            aria-label="Start new search"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          </button>
        </div>
      )}
      <div className="search-container">
        <input
          type="text"
          className="search-input"
          placeholder={hasContext ? "Refine your search..." : "Ask a question..."}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={loading}
          autoFocus
        />
        <button
          type="submit"
          className="search-button"
          disabled={loading || !query.trim()}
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
    </form>
  )
}
