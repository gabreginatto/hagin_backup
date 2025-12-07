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
  answer: string | null
  error: string | null
}

function App() {
  const [searchState, setSearchState] = useState<SearchState>({
    loading: false,
    topResult: null,
    similarResults: [],
    answer: null,
    error: null,
  })
  const [hasSearched, setHasSearched] = useState(false)

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) return

    setSearchState(prev => ({ ...prev, loading: true, error: null }))
    setHasSearched(true)

    try {
      // @ts-ignore - The api might have changed slightly but we just want these fields
      const response = await searchApi(query)
      setSearchState({
        loading: false,
        topResult: response.top_result || null,
        similarResults: response.similar_results || [],
        answer: response.answer || null,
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
        <div className="header-content">
          <h1 className="app-title">WWHS</h1>
          <p className="app-subtitle">What Would Hagin Say</p>
        </div>
      </header>

      <main className="app-main">
        <section className="search-section">
          <SearchInput onSearch={handleSearch} loading={searchState.loading} />

          {!hasSearched && (
            <div className="welcome-message">
              <p className="welcome-text">
                Search through Kenneth Hagin's teachings with AI-powered semantic search.
              </p>
              <div className="welcome-hints">
                <button className="hint" onClick={() => handleSearch("What is faith?")}>"What is faith?"</button>
                <button className="hint" onClick={() => handleSearch("How to receive healing")}>"How to receive healing"</button>
                <button className="hint" onClick={() => handleSearch("Authority of the believer")}>"Authority of the believer"</button>
              </div>
            </div>
          )}
        </section>

        {searchState.error && (
          <div className="error-message">
            {searchState.error}
          </div>
        )}

        {searchState.loading && (
          <div className="loading-state">
            <div className="loading-radio">
              {/* Reuse visualizer style for loading? Or just text */}
              <div className="radio-waves">
                <span /><span /><span />
              </div>
            </div>
            <p className="loading-text">Searching Archives...</p>
          </div>
        )}

        {!searchState.loading && searchState.topResult && (
          <>
            <FeaturedAnswer result={searchState.topResult} answer={searchState.answer} />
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
