import { useState } from 'react'
import type { FormEvent } from 'react'
import './SearchInput.css'

interface SearchInputProps {
  onSearch: (query: string) => void
  loading: boolean
}

export default function SearchInput({ onSearch, loading }: SearchInputProps) {
  const [query, setQuery] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (query.trim() && !loading) {
      onSearch(query.trim())
    }
  }

  return (
    <form className="search-form" onSubmit={handleSubmit}>
      <div className="search-container">
        <input
          type="text"
          className="search-input"
          placeholder="Ask a question..."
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
