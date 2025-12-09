import { useState, useCallback, useRef, useEffect } from 'react'
import './App.css'
import SearchInput from './components/SearchInput'
import ResultList from './components/ResultList'
import { FavoritesSection } from './components/FavoritesSection'
import { GlobalAudioPlayer } from './components/GlobalAudioPlayer'
import { useFavorites } from './hooks/useFavorites'
import { AudioProvider } from './hooks/useAudio'
import { searchApi } from './api'
import type { SearchResult } from './api'

interface ConversationTurn {
  id: string
  query: string
  answer: string | null
  results: SearchResult[]
  timestamp: Date
}

type ViewMode = 'search' | 'favorites'

function App() {
  const [conversation, setConversation] = useState<ConversationTurn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('search')
  const [expandedResults, setExpandedResults] = useState<string | null>(null)
  const { favorites, addFavorite, removeFavorite, isFavorite } = useFavorites()
  const conversationEndRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (conversationEndRef.current) {
      conversationEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [conversation, loading])

  const queryHistory = conversation.map(turn => turn.query)

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) return

    setLoading(true)
    setError(null)

    try {
      const response = await searchApi(query, queryHistory)
      const newTurn: ConversationTurn = {
        id: `turn-${Date.now()}`,
        query,
        answer: response.answer || null,
        results: response.top_result
          ? [response.top_result, ...(response.similar_results || [])]
          : response.similar_results || [],
        timestamp: new Date(),
      }
      setConversation(prev => [...prev, newTurn])
      setExpandedResults(newTurn.id) // Auto-expand latest results
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [queryHistory])

  const handleClearContext = useCallback(() => {
    setConversation([])
    setError(null)
    setExpandedResults(null)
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
          <div className="chat-container">
            {/* Welcome message when no conversation */}
            {conversation.length === 0 && !loading && (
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

            {/* Conversation thread */}
            <div className="conversation-thread">
              {conversation.map((turn) => (
                <div key={turn.id} className="conversation-turn">
                  {/* User query bubble */}
                  <div className="chat-bubble user-bubble">
                    <span className="bubble-text">{turn.query}</span>
                  </div>

                  {/* AI response */}
                  <div className="chat-bubble ai-bubble">
                    {turn.answer && (
                      <p className="ai-answer">{turn.answer}</p>
                    )}

                    {/* Sources toggle */}
                    {turn.results.length > 0 && (
                      <button
                        className={`sources-toggle ${expandedResults === turn.id ? 'expanded' : ''}`}
                        onClick={() => setExpandedResults(expandedResults === turn.id ? null : turn.id)}
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
                          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                        </svg>
                        <span>{turn.results.length} sources</span>
                        <svg className="chevron" viewBox="0 0 24 24" width="16" height="16">
                          <path d="M7 10l5 5 5-5z" fill="currentColor"/>
                        </svg>
                      </button>
                    )}
                  </div>

                  {/* Expandable results */}
                  {expandedResults === turn.id && turn.results.length > 0 && (
                    <div className="turn-results">
                      <ResultList
                        results={turn.results}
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
                    </div>
                  )}
                </div>
              ))}

              {/* Loading state */}
              {loading && (
                <div className="conversation-turn">
                  <div className="chat-bubble ai-bubble loading">
                    <div className="typing-indicator">
                      <span></span>
                      <span></span>
                      <span></span>
                    </div>
                  </div>
                </div>
              )}

              {/* Error state */}
              {error && (
                <div className="error-message">
                  {error}
                </div>
              )}

              <div ref={conversationEndRef} />
            </div>

            {/* Fixed Footer: Global Player + Search Input */}
            <div className="fixed-footer">
              <GlobalAudioPlayer />
              <div className="chat-input-container">
                <SearchInput
                  onSearch={handleSearch}
                  loading={loading}
                  queryHistory={queryHistory}
                  onClearContext={handleClearContext}
                />
              </div>
            </div>
          </div>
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
