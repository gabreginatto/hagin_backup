import { useState, useCallback, useRef, useEffect } from 'react'
import './App.css'
import SearchInput from './components/SearchInput'
import ResultList from './components/ResultList'
import { SuggestionChips } from './components/SuggestionChips'
import { AnswerText } from './components/AnswerText'
import { FavoritesSection } from './components/FavoritesSection'
import { GlobalAudioPlayer } from './components/GlobalAudioPlayer'
import { UserProfile } from './components/UserProfile'
import { useFavorites } from './hooks/useFavorites'
import { useRecentQueries } from './hooks/useRecentQueries'
import { AudioProvider, useAudio } from './hooks/useAudio'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { searchApi, getAudioUrl } from './api'
import type { SearchResult } from './api'

interface ConversationTurn {
  id: string
  query: string
  answer: string | null
  suggestions: string[]
  results: SearchResult[]
  timestamp: Date
  isDeepDive?: boolean
}

type ViewMode = 'search' | 'favorites' | 'profile'

function AppContent() {
  const [conversation, setConversation] = useState<ConversationTurn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('search')
  const [expandedResults, setExpandedResults] = useState<string | null>(null)
  const { favorites, addFavorite, removeFavorite, isFavorite } = useFavorites()
  const { recentQueries, saveQuery } = useRecentQueries()
  const { user } = useAuth()
  const { play } = useAudio()
  const conversationEndRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (conversationEndRef.current) {
      conversationEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [conversation, loading])

  const queryHistory = conversation.map(turn => turn.query)

  const handleSearch = useCallback(async (query: string, deepDive: boolean = false) => {
    if (!query.trim()) return

    setLoading(true)
    setError(null)
    saveQuery(query) // Save to recent queries

    try {
      const response = await searchApi(query, queryHistory, deepDive)
      const newTurn: ConversationTurn = {
        id: `turn-${Date.now()}`,
        query,
        answer: response.answer || null,
        suggestions: response.suggestions || [],
        results: response.top_result
          ? [response.top_result, ...(response.similar_results || [])]
          : response.similar_results || [],
        timestamp: new Date(),
        isDeepDive: deepDive,
      }
      setConversation(prev => [...prev, newTurn])
      setExpandedResults(newTurn.id) // Auto-expand latest results
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [queryHistory, saveQuery])

  const handleSuggestionClick = useCallback((suggestion: string, isExpand: boolean, originalQuery: string) => {
    if (isExpand) {
      // Re-send SAME query with deep_dive=true
      handleSearch(originalQuery, true)
    } else {
      // Send suggestion as NEW query with deep_dive=false
      handleSearch(suggestion, false)
    }
  }, [handleSearch])

  // Handle citation clicks - play audio from source
  const handleSourceClick = useCallback(async (result: SearchResult) => {
    try {
      // Use same ID format as ResultList so card shows "playing" state
      const audioId = `result-${result.file}-${result.start_seconds}`
      const url = await getAudioUrl(result.file)
      await play(audioId, url, result.start_seconds, result.file)
    } catch (err) {
      console.error('Failed to play source:', err)
    }
  }, [play])

  const handleClearContext = useCallback(() => {
    setConversation([])
    setError(null)
    setExpandedResults(null)
  }, [])

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-content">
          <h1 className="app-title" onClick={() => setViewMode('search')} style={{ cursor: 'pointer' }}>WWHS</h1>
          <p className="app-subtitle">What Would Hagin Say</p>
        </div>
        <div className="header-actions">
          {/* New Chat Button - only show when there's a conversation */}
          {conversation.length > 0 && viewMode === 'search' && (
            <button
              className="new-chat-btn"
              onClick={handleClearContext}
              title="New Chat"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <button
            className={`favorites-nav-btn ${viewMode === 'favorites' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'favorites' ? 'search' : 'favorites')}
          >
            <svg viewBox="0 0 24 24" fill={viewMode === 'favorites' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
            {favorites.length > 0 && <span className="favorites-count">{favorites.length}</span>}
          </button>
          <button
            className={`profile-nav-btn ${viewMode === 'profile' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'profile' ? 'search' : 'profile')}
          >
            {user?.photoURL ? (
              <img src={user.photoURL} alt="" className="nav-avatar" />
            ) : (
              <svg viewBox="0 0 24 24" fill={viewMode === 'profile' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <main className="app-main">
        {viewMode === 'profile' ? (
          <UserProfile />
        ) : viewMode === 'favorites' ? (
          <div className="favorites-container">
            <FavoritesSection
              favorites={favorites}
              onRemove={removeFavorite}
            />
            <div className="favorites-player-dock">
              <GlobalAudioPlayer />
            </div>
          </div>
        ) : (
          <div className="chat-container">
            {/* Welcome message when no conversation */}
            {conversation.length === 0 && !loading && (
              <div className="welcome-message">
                <p className="welcome-text">
                  Search through Kenneth Hagin's teachings with AI-powered semantic search.
                </p>
                <div className="welcome-hints">
                  {recentQueries.length > 0 ? (
                    // Show recent queries if available
                    recentQueries.map((query, index) => (
                      <button key={index} className="hint" onClick={() => handleSearch(query)}>"{query}"</button>
                    ))
                  ) : (
                    // Show default hints for new users
                    <>
                      <button className="hint" onClick={() => handleSearch("What is faith?")}>What is faith?</button>
                      <button className="hint" onClick={() => handleSearch("How to receive healing")}>How to receive healing</button>
                      <button className="hint" onClick={() => handleSearch("Authority of the believer")}>Authority of the believer</button>
                    </>
                  )}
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
                      <div className="ai-answer">
                        <AnswerText
                          text={turn.answer}
                          results={turn.results}
                          onSourceClick={handleSourceClick}
                        />
                        {/* Save Answer Button for Deep Dive - below answer text */}
                        {turn.isDeepDive && (
                          <button
                            className="save-answer-btn"
                            onClick={() => addFavorite({
                              type: 'answer',
                              text: turn.answer || '',
                              query: turn.query,
                              relatedResults: turn.results,
                              // Required fields with defaults for answer type
                              file: '',
                              start_time: '',
                              start_seconds: 0,
                              series: 'Deep Dive'
                            })}
                            title="Save this answer"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                            </svg>
                            Save Answer
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Suggestion Chips - Below answer, above results */}
                  {turn.suggestions && turn.suggestions.length > 0 && (
                    <SuggestionChips
                      suggestions={turn.suggestions}
                      onSuggestionClick={(s, isExpand) => handleSuggestionClick(s, isExpand, turn.query)}
                    />
                  )}

                  {/* Results - always show */}
                  {turn.results.length > 0 && (
                    <div className="turn-results">
                      <ResultList
                        results={turn.results}
                        isFavorite={isFavorite}
                        onToggleFavorite={(result) => {
                          if (isFavorite(result.file, result.start_seconds)) {
                            removeFavorite(`${result.file}_${result.start_seconds}`)
                          } else {
                            addFavorite({
                              type: 'excerpt',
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
  )
}

function App() {
  return (
    <AuthProvider>
      <AudioProvider>
        <AppContent />
      </AudioProvider>
    </AuthProvider>
  )
}

export default App
