import { useState, useCallback } from 'react'
import './App.css'
import SearchInput from './components/SearchInput'
import FeaturedAnswer from './components/FeaturedAnswer'
import ResultList from './components/ResultList'
import { searchApi } from './api'
import type { SearchResult } from './api'

interface SearchState {
  loading: boolean
  topResult: SearchResult | null
  similarResults: SearchResult[]
  error: string | null
}

function App() {
  const [searchState, setSearchState] = useState<SearchState>({
    loading: false,
    topResult: null,
    similarResults: [],
    error: null,
  })
  const [hasSearched, setHasSearched] = useState(false)

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) return

    setSearchState(prev => ({ ...prev, loading: true, error: null }))
    setHasSearched(true)

    try {
      const response = await searchApi(query)
      setSearchState({
        loading: false,
        topResult: response.top_result,
        similarResults: response.similar_results,
        error: null,
      })
    } catch (err) {
      setSearchState(prev => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Search failed',
      }))
    }
  }, [])

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-ornament left" />
        <div className="header-content">
          <h1 className="app-title">WWHS</h1>
          <p className="app-subtitle">What Would Hagin Say</p>
        </div>
        <div className="header-ornament right" />
      </header>

      <main className="app-main">
        <section className="search-section">
          <SearchInput onSearch={handleSearch} loading={searchState.loading} />

          {!hasSearched && (
            <div className="welcome-message">
              <p className="welcome-text">
                Search through Kenneth Hagin's teachings with AI-powered semantic search.
                Ask any question about faith, healing, or the Word.
              </p>
              <div className="welcome-hints">
                <span className="hint">"What does faith mean?"</span>
                <span className="hint">"How to receive healing"</span>
                <span className="hint">"Authority of the believer"</span>
              </div>
            </div>
          )}
        </section>

        {searchState.error && (
          <div className="error-message">
            <span className="error-icon">⚠</span>
            {searchState.error}
          </div>
        )}

        {searchState.loading && (
          <div className="loading-state">
            <div className="loading-radio">
              <div className="radio-dial" />
              <div className="radio-waves">
                <span /><span /><span />
              </div>
            </div>
            <p className="loading-text">Tuning in to the archives...</p>
          </div>
        )}

        {!searchState.loading && searchState.topResult && (
          <>
            <FeaturedAnswer result={searchState.topResult} />
            {searchState.similarResults.length > 0 && (
              <ResultList results={searchState.similarResults} />
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <p>Powered by faith and vectors</p>
      </footer>
    </div>
  )
}

export default App
