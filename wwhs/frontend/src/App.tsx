import { useState, useCallback } from 'react'
import './App.css'
import SearchInput from './components/SearchInput'
import FeaturedAnswer from './components/FeaturedAnswer'
import ResultList from './components/ResultList'
import { FavoritesSection } from './components/FavoritesSection'
import { useFavorites } from './hooks/useFavorites'
import { AudioProvider } from './hooks/useAudio'
import { searchApi } from './api'
import type { SearchResult } from './api'

interface SearchState {
  loading: boolean
  topResult: SearchResult | null
  similarResults: SearchResult[]
  answer: string | null
  error: string | null
}

type ViewMode = 'search' | 'favorites'

function App() {
  const [searchState, setSearchState] = useState<SearchState>({
    loading: false,
    topResult: null,
    similarResults: [],
    answer: null,
    error: null,
  })
  const [hasSearched, setHasSearched] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('search')
  const [queryHistory, setQueryHistory] = useState<string[]>([])
  const { favorites, addFavorite, removeFavorite, isFavorite } = useFavorites()

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) return

    setSearchState(prev => ({ ...prev, loading: true, error: null }))
    setHasSearched(true)

    try {
      const response = await searchApi(query, queryHistory)
      setSearchState({
        loading: false,
        topResult: response.top_result || null,
        similarResults: response.similar_results || [],
        answer: response.answer || null,
        error: null,
      })
      // Append to query history after successful search
      setQueryHistory(prev => [...prev, query])
    } catch (err) {
      setSearchState(prev => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'Search failed',
      }))
    }
  }, [queryHistory])

  const handleClearContext = useCallback(() => {
    setQueryHistory([])
    setSearchState({ loading: false, topResult: null, similarResults: [], answer: null, error: null })
    setHasSearched(false)
  }, [])

  return (
    <AudioProvider>
    <div className="app">
      <header className="app-header">
        <div className="header-content">
          <h1 className="app-title" onClick={() => setViewMode('search')} style={{ cursor: 'pointer' }}>WWHS</h1>
          <p className="app-subtitle">What Would Hagin Say</p>
        </div>
        <button
          className={`favorites-nav-btn ${viewMode === 'favorites' ? 'active' : ''}`}
          onClick={() => setViewMode(viewMode === 'favorites' ? 'search' : 'favorites')}
        >
          <svg viewBox="0 0 24 24" fill={viewMode === 'favorites' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" width="20" height="20">
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </svg>
          {favorites.length > 0 && <span className="favorites-count">{favorites.length}</span>}
        </button>
      </header>

      <main className="app-main">
        {viewMode === 'favorites' ? (
          <FavoritesSection
            favorites={favorites}
            onRemove={removeFavorite}
          />
        ) : (
          <>
            <section className="search-section">
              <SearchInput
                onSearch={handleSearch}
                loading={searchState.loading}
                queryHistory={queryHistory}
                onClearContext={handleClearContext}
              />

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
                  <div className="radio-waves">
                    <span /><span /><span />
                  </div>
                </div>
                <p className="loading-text">Searching Archives...</p>
              </div>
            )}

            {!searchState.loading && searchState.topResult && (
              <>
                <FeaturedAnswer
                  result={searchState.topResult}
                  answer={searchState.answer}
                  isFavorite={isFavorite(searchState.topResult.file, searchState.topResult.start_seconds)}
                  onToggleFavorite={() => {
                    const r = searchState.topResult!
                    if (isFavorite(r.file, r.start_seconds)) {
                      removeFavorite(`${r.file}_${r.start_seconds}`)
                    } else {
                      addFavorite({
                        text: r.text,
                        file: r.file,
                        start_time: r.start_time,
                        start_seconds: r.start_seconds,
                        series: r.series || r.file.replace(/\.[^/.]+$/, '')
                      })
                    }
                  }}
                />
                {searchState.similarResults.length > 0 && (
                  <ResultList
                    results={searchState.similarResults}
                    isFavorite={isFavorite}
                    onToggleFavorite={(result) => {
                      if (isFavorite(result.file, result.start_seconds)) {
                        removeFavorite(`${result.file}_${result.start_seconds}`)
                      } else {
                        addFavorite({
                          text: result.text,
                          file: result.file,
                          start_time: result.start_time,
                          start_seconds: result.start_seconds,
                          series: result.series || result.file.replace(/\.[^/.]+$/, '')
                        })
                      }
                    }}
                  />
                )}
              </>
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <p>Powered by faith and vectors</p>
      </footer>
    </div>
    </AudioProvider>
  )
}

export default App
