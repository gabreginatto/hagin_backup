import { useState, useCallback, useEffect, useMemo, lazy, Suspense } from 'react'
import './App.css'
import SearchInput from './components/SearchInput'
import ResultList from './components/ResultList'
import { SuggestionChips } from './components/SuggestionChips'
import { AnswerText } from './components/AnswerText'
import { PlaybackHistoryDrawer } from './components/PlaybackHistoryDrawer'
import { GlobalAudioPlayer } from './components/GlobalAudioPlayer'
import { HomePage } from './components/home/HomePage'
import { ChatHistoryDrawer } from './components/ChatHistoryDrawer'

// Lazy load heavy components for better mobile performance
const FlashCourse = lazy(() => import('./components/FlashCourse'))
const LibrarySection = lazy(() => import('./components/LibrarySection').then(m => ({ default: m.LibrarySection })))
const FavoritesSection = lazy(() => import('./components/FavoritesSection').then(m => ({ default: m.FavoritesSection })))
const UserProfile = lazy(() => import('./components/UserProfile').then(m => ({ default: m.UserProfile })))

// Simple loading fallback for lazy components
const LoadingFallback = () => (
  <div className="lazy-loading-fallback">
    <div className="typing-indicator">
      <span></span>
      <span></span>
      <span></span>
    </div>
  </div>
)
import { useFavorites } from './hooks/useFavorites'
import { useRecentQueries } from './hooks/useRecentQueries'
import { useChatHistory } from './hooks/useChatHistory'
import { AudioProvider, useAudio } from './hooks/useAudio'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { searchApi, getAudioUrl } from './api'
import type { SearchResult } from './api'
import { parseShareUrl, clearShareParams } from './utils/share'
import { getRandomSuggestions, filterSuggestions, type TopicSuggestion } from './data/searchSuggestions'

interface ConversationTurn {
  id: string
  query: string
  actualQuery: string // The full query sent to API (includes filter context)
  answer: string | null
  suggestions: string[]
  results: SearchResult[]
  timestamp: Date
  isDeepDive?: boolean
  // Deep dive expansion (shows before cards)
  deepDiveAnswer?: string | null
  deepDiveLoading?: boolean
  // Topic-only search (no user query, just filter)
  isTopicOnly?: boolean
  topicLabel?: string
}

type ViewMode = 'home' | 'search' | 'favorites' | 'profile' | 'library'

function AppContent() {
  const [conversation, setConversation] = useState<ConversationTurn[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('home')
  const [expandedResults, setExpandedResults] = useState<string | null>(null)
  const { favorites, addFavorite, removeFavorite, isFavorite, isAnswerSaved, getAnswerFavoriteId } = useFavorites()
  const { recentQueries, saveQuery } = useRecentQueries()
  const { chats, currentChatId, loadChat, deleteChat, startNewChat, updateCurrentChat } = useChatHistory()
  const { user } = useAuth()
  const { play } = useAudio()
  const [showChatHistory, setShowChatHistory] = useState(false)
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false)
  const [forcePlayerExpanded, setForcePlayerExpanded] = useState(false)
  const [searchFilter, setSearchFilter] = useState<{ type: string; value: string; label: string } | null>(null)
  const [chatHidden, setChatHidden] = useState(false)
  const [pendingAutoSearch, setPendingAutoSearch] = useState<string | null>(null)
  const [flashCourseQuery, setFlashCourseQuery] = useState<{ query: string; history: string[] } | null>(null)

  // Random topic suggestions from taxonomy (memoized to persist across renders)
  const randomSuggestions = useMemo(() => getRandomSuggestions(6), [])

  // Handle shared links on app load
  useEffect(() => {
    const shareData = parseShareUrl()
    if (shareData) {
      // Play the shared audio
      const playSharedAudio = async () => {
        try {
          const url = await getAudioUrl(shareData.file)
          const audioId = shareData.type === 'sermon'
            ? `library-${shareData.file}`
            : `shared-${shareData.file}-${shareData.startSeconds || 0}`
          await play(audioId, url, shareData.startSeconds || 0, shareData.file, undefined, 'share')
          // Force expand the player
          setForcePlayerExpanded(true)
          // Clear the URL params
          clearShareParams()
        } catch (err) {
          console.error('Failed to play shared audio:', err)
        }
      }
      playSharedAudio()
    }
  }, [play])


  // Handle auto-search when selecting a filter from drawers
  useEffect(() => {
    if (pendingAutoSearch && viewMode === 'search') {
      const doSearch = async () => {
        const actualQuery = `Tell me about ${pendingAutoSearch}`
        setLoading(true)
        setError(null)
        try {
          const response = await searchApi(actualQuery, [], false)
          const newTurn: ConversationTurn = {
            id: `turn-${Date.now()}`,
            query: '',
            actualQuery: actualQuery, // Full query for Deep Dive
            answer: response.answer || null,
            suggestions: response.suggestions || [],
            results: response.top_result
              ? [response.top_result, ...(response.similar_results || [])]
              : response.similar_results || [],
            timestamp: new Date(),
            isDeepDive: false,
            isTopicOnly: true,
            topicLabel: pendingAutoSearch,
          }
          setConversation([newTurn])
          setExpandedResults(newTurn.id)
          setChatHidden(true)
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Search failed')
        } finally {
          setLoading(false)
          setPendingAutoSearch(null)
        }
      }
      doSearch()
    }
  }, [pendingAutoSearch, viewMode])

  // Auto-save conversation to chat history
  useEffect(() => {
    if (conversation.length > 0 && viewMode === 'search') {
      updateCurrentChat(conversation)
    }
  }, [conversation, viewMode, updateCurrentChat])

  const queryHistory = conversation.map(turn => turn.actualQuery || turn.query)

  const handleSearch = useCallback(async (query: string, deepDive: boolean = false, topicOnly: boolean = false, topicLabel?: string) => {
    // For topic-only search, use the topic as the query
    let actualQuery = topicOnly && topicLabel ? `Tell me about ${topicLabel}` : query

    // If there's a search filter, combine it with the query
    if (searchFilter && query.trim() && !topicOnly) {
      actualQuery = `${query} about ${searchFilter.label}`
    }

    if (!actualQuery.trim()) return

    // Track if this is a follow-up BEFORE the API call
    const isFollowUp = conversation.length > 0

    setLoading(true)
    setError(null)

    // Don't save topic-only searches to recent queries
    if (!topicOnly) {
      saveQuery(query)
    }

    try {
      const response = await searchApi(actualQuery, queryHistory, deepDive)
      const newTurnId = `turn-${Date.now()}`
      const newTurn: ConversationTurn = {
        id: newTurnId,
        query: topicOnly ? '' : query, // Empty query for topic-only
        actualQuery: actualQuery, // Full query with filter context for Deep Dive
        answer: response.answer || null,
        suggestions: response.suggestions || [],
        results: response.top_result
          ? [response.top_result, ...(response.similar_results || [])]
          : response.similar_results || [],
        timestamp: new Date(),
        isDeepDive: deepDive,
        isTopicOnly: topicOnly,
        topicLabel: topicLabel,
      }
      setConversation(prev => [...prev, newTurn])
      setExpandedResults(newTurnId)

      // Auto-hide chat for topic-only searches, auto-show for regular queries
      if (topicOnly) {
        setChatHidden(true)
      } else {
        setChatHidden(false)
        // Scroll to the new response for follow-up searches
        if (isFollowUp) {
          // Use requestAnimationFrame + setTimeout to ensure DOM has updated
          requestAnimationFrame(() => {
            setTimeout(() => {
              const scrollContainer = document.querySelector('.app-main')
              // Find the last user bubble directly for more precise scrolling
              const userBubbles = document.querySelectorAll('.user-bubble')
              const lastUserBubble = userBubbles[userBubbles.length - 1] as HTMLElement
              if (scrollContainer && lastUserBubble) {
                // Scroll so the user bubble appears just below the header
                // Header + filter row is approximately 120px
                const headerHeight = 120
                const scrollPosition = lastUserBubble.offsetTop - headerHeight
                scrollContainer.scrollTo({
                  top: scrollPosition,
                  behavior: 'smooth'
                })
              }
            }, 100)
          })
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
    } finally {
      setLoading(false)
    }
  }, [queryHistory, saveQuery, searchFilter, conversation.length])

  const handleSuggestionClick = useCallback(async (suggestion: string, isExpand: boolean, originalQuery: string, turnId?: string) => {
    if (isExpand && turnId) {
      // Expand on this topic - update current turn with deep dive answer (before cards)
      // Find the turn to get the actualQuery (includes filter context)
      const turn = conversation.find(t => t.id === turnId)
      const queryForDeepDive = turn?.actualQuery || originalQuery

      // Set loading state for the turn
      setConversation(prev => prev.map(t =>
        t.id === turnId ? { ...t, deepDiveLoading: true } : t
      ))

      try {
        const response = await searchApi(queryForDeepDive, queryHistory, true)
        // Update the turn with deep dive answer
        setConversation(prev => prev.map(t =>
          t.id === turnId ? {
            ...t,
            deepDiveLoading: false,
            deepDiveAnswer: response.answer || null
          } : t
        ))
      } catch (err) {
        console.error('Deep dive failed:', err)
        setConversation(prev => prev.map(t =>
          t.id === turnId ? { ...t, deepDiveLoading: false } : t
        ))
      }
    } else {
      // Send suggestion as NEW query with deep_dive=false
      handleSearch(suggestion, false)
    }
  }, [handleSearch, queryHistory, conversation])

  // Handle citation clicks - play audio from source
  const handleSourceClick = useCallback(async (result: SearchResult) => {
    try {
      // Use same ID format as ResultList so card shows "playing" state
      const audioId = `result-${result.file}-${result.start_seconds}`
      const url = await getAudioUrl(result.file)
      await play(audioId, url, result.start_seconds, result.file, undefined, 'normal')
    } catch (err) {
      console.error('Failed to play source:', err)
    }
  }, [play])

  const handleClearContext = useCallback(() => {
    startNewChat()
    setConversation([])
    setError(null)
    setExpandedResults(null)
    setSearchFilter(null) // Clear any active filter for a clean slate
    setChatHidden(false)
  }, [startNewChat])

  // Handle player expansion changes
  const handlePlayerExpandedChange = useCallback((expanded: boolean) => {
    if (!expanded) {
      // User collapsed the player, clear the force flag
      setForcePlayerExpanded(false)
    }
  }, [])

  // Handle search with filter from drawers - immediately triggers search with chat hidden
  const handleSearchWithFilter = useCallback((filter: { type: string; value: string; label: string }) => {
    startNewChat() // Create a new chat for each filter search
    setConversation([]) // Clear old conversation to prevent auto-save with stale data
    setSearchFilter(filter)
    setViewMode('search')
    // Trigger auto-search via useEffect
    setPendingAutoSearch(filter.label)
  }, [startNewChat])

  // Clear the search filter
  const handleFilterClear = useCallback(() => {
    setSearchFilter(null)
  }, [])

  // Chat history handlers
  const handleLoadChat = useCallback((chatId: string) => {
    const turns = loadChat(chatId)
    if (turns) {
      setConversation(turns)
      setSearchFilter(null) // Clear filter when loading a previous chat
      setShowChatHistory(false)
      setViewMode('search')
      setChatHidden(false)
    }
  }, [loadChat])

  const handleNewChatFromDrawer = useCallback(() => {
    startNewChat()
    setConversation([])
    setSearchFilter(null) // Clear any active filter for a clean slate
    setChatHidden(false)
    setShowChatHistory(false)
    setViewMode('search')
  }, [startNewChat])

  // Handle starting a Flash Course
  const handleStartFlashCourse = useCallback((query: string) => {
    setFlashCourseQuery({
      query,
      history: queryHistory
    })
  }, [queryHistory])

  // Handle type-ahead topic/condition selection - sets filter and triggers search
  const handleTopicSelect = useCallback((topic: TopicSuggestion) => {
    startNewChat() // Create a new chat for each topic selection
    setConversation([]) // Clear old conversation to prevent auto-save with stale data
    const filter = {
      type: topic.type || 'topic',
      value: topic.id,
      label: topic.displayName
    }
    setSearchFilter(filter)
    // Trigger topic-only search
    setPendingAutoSearch(topic.displayName)
  }, [startNewChat])

  return (
    <div className={`app ${viewMode === 'home' ? 'home-view' : ''} ${viewMode === 'favorites' ? 'favorites-view' : ''} ${viewMode === 'library' ? 'library-view' : ''}`}>
      {viewMode !== 'home' && (
      <header className="app-header">
        <div className="header-content">
          <h1 className="app-title" onClick={() => setShowChatHistory(true)} style={{ cursor: 'pointer' }}>WWHS</h1>
          <p className="app-subtitle">{viewMode === 'favorites' ? 'Wisdom Archive' : 'WHAT WOULD HAGIN SAY'}</p>
        </div>
        <div className="header-actions">
          {/* Home Button */}
          <button
            className="home-nav-btn"
            onClick={() => setViewMode('home')}
            title="Home"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" strokeLinecap="round" strokeLinejoin="round" />
              <polyline points="9 22 9 12 15 12 15 22" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {/* Library Button */}
          <button
            className={`library-nav-btn ${viewMode === 'library' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'library' ? 'home' : 'library')}
            title="Library"
          >
            <svg viewBox="0 0 24 24" fill={viewMode === 'library' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </button>
          <button
            className={`favorites-nav-btn ${viewMode === 'favorites' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'favorites' ? 'home' : 'favorites')}
          >
            <svg viewBox="0 0 24 24" fill={viewMode === 'favorites' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
            {favorites.length > 0 && <span className="favorites-count">{favorites.length}</span>}
          </button>
          <button
            className={`profile-nav-btn ${viewMode === 'profile' ? 'active' : ''}`}
            onClick={() => setViewMode(viewMode === 'profile' ? 'home' : 'profile')}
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
        {/* Filter row - spans full width below header content */}
        {viewMode === 'search' && (searchFilter || conversation.length > 0) && (
          <div className="header-filter-row">
            {searchFilter ? (
              <span className="header-filter-chip">
                {searchFilter.label}
                <button className="header-chip-clear" onClick={handleFilterClear} aria-label="Clear filter">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14">
                    <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </span>
            ) : (
              <div />
            )}
            {/* Action buttons - New Chat and Chat Toggle */}
            {conversation.length > 0 && (
              <div className="header-filter-actions">
                <button
                  className="new-chat-btn"
                  onClick={handleClearContext}
                  title="New Chat"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                    <path d="M12 5v14M5 12h14" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  className={`chat-toggle-btn ${chatHidden ? 'hidden-mode' : ''}`}
                  onClick={() => setChatHidden(!chatHidden)}
                  title={chatHidden ? 'Show Chat' : 'Hide Chat'}
                >
                  {chatHidden ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="9" y1="10" x2="15" y2="10" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="3" y1="3" x2="21" y2="21" strokeLinecap="round" />
                    </svg>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      )}

      <main className="app-main">
        {viewMode === 'home' ? (
          <div className="home-container">
            <HomePage
              setViewMode={setViewMode}
              onSearchWithFilter={handleSearchWithFilter}
              onOpenChatHistory={() => setShowChatHistory(true)}
              onSeeAllHistory={() => setShowHistoryDrawer(true)}
              onOpenFlashCourse={(courseQuery) => {
                setFlashCourseQuery({ query: courseQuery, history: [] })
              }}
            />
            <div className="home-player-dock">
              <GlobalAudioPlayer forceExpanded={forcePlayerExpanded} onExpandedChange={handlePlayerExpandedChange} />
            </div>
          </div>
        ) : viewMode === 'profile' ? (
          <Suspense fallback={<LoadingFallback />}>
            <UserProfile />
          </Suspense>
        ) : viewMode === 'library' ? (
          <div className="library-container">
            <Suspense fallback={<LoadingFallback />}>
              <LibrarySection />
            </Suspense>
            <div className="library-player-dock">
              <GlobalAudioPlayer theme="emerald" forceExpanded={forcePlayerExpanded} onExpandedChange={handlePlayerExpandedChange} />
            </div>
          </div>
        ) : viewMode === 'favorites' ? (
          <div className="favorites-container">
            <Suspense fallback={<LoadingFallback />}>
              <FavoritesSection
                favorites={favorites}
                onRemove={removeFavorite}
                onOpenFlashCourse={(courseQuery) => {
                  setFlashCourseQuery({ query: courseQuery, history: [] })
                }}
              />
            </Suspense>
            <div className="favorites-player-dock">
              <GlobalAudioPlayer forceExpanded={forcePlayerExpanded} onExpandedChange={handlePlayerExpandedChange} />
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
                    // Show curated topic suggestions from taxonomy
                    randomSuggestions.map((suggestion) => (
                      <button
                        key={suggestion.id}
                        className="hint"
                        onClick={() => handleSearch(suggestion.displayName)}
                      >
                        {suggestion.displayName}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Conversation thread */}
            <div className="conversation-thread">
              {conversation.map((turn) => (
                <div key={turn.id} className="conversation-turn">
                  {/* User query bubble - hide when chatHidden */}
                  {!chatHidden && (
                    <div className="chat-bubble user-bubble">
                      <span className="bubble-text">
                        {turn.isTopicOnly && turn.topicLabel
                          ? `What else do you want to know about ${turn.topicLabel}?`
                          : turn.query
                        }
                      </span>
                    </div>
                  )}

                  {/* AI response - hide when chatHidden */}
                  {!chatHidden && (
                    <div className="chat-bubble ai-bubble">
                      {turn.answer && (
                        <div className="ai-answer">
                          <AnswerText
                            text={turn.answer}
                            results={turn.results}
                            onSourceClick={handleSourceClick}
                          />

                          {/* Save Answer Button */}
                          {turn.isDeepDive && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                              {(() => {
                                const saved = isAnswerSaved(turn.query)
                                return (
                                  <button
                                    className={`save-answer-btn ${saved ? 'saved' : ''}`}
                                    onClick={() => {
                                      if (saved) {
                                        const favoriteId = getAnswerFavoriteId(turn.query)
                                        if (favoriteId) {
                                          removeFavorite(favoriteId)
                                        }
                                      } else {
                                        addFavorite({
                                          type: 'answer',
                                          text: turn.answer!,
                                          query: turn.query,
                                          file: 'ai_generated',
                                          start_time: '00:00',
                                          start_seconds: 0,
                                          series: 'Deep Dive',
                                          relatedResults: turn.results
                                        })
                                      }
                                    }}
                                    title={saved ? "Remove from saved" : "Save this answer"}
                                  >
                                    <svg viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" width="16" height="16" style={{ marginRight: 6 }}>
                                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                                    </svg>
                                    {saved ? 'Saved' : 'Save Answer'}
                                  </button>
                                )
                              })()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Suggestion Chips - Below answer, above results - hide when chatHidden */}
                  {!chatHidden && turn.suggestions && turn.suggestions.length > 0 && !turn.deepDiveAnswer && (
                    <SuggestionChips
                      suggestions={turn.suggestions}
                      onSuggestionClick={(s, isExpand) => handleSuggestionClick(s, isExpand, turn.query, turn.id)}
                      showFlashCourse={turn.isDeepDive || turn.suggestions.some(s => s.startsWith('✨'))}
                      onFlashCourse={() => handleStartFlashCourse(turn.actualQuery || turn.query)}
                    />
                  )}

                  {/* Deep Dive Answer - appears BEFORE cards when expanded */}
                  {!chatHidden && turn.deepDiveLoading && (
                    <div className="deep-dive-loading">
                      <div className="typing-indicator">
                        <span></span>
                        <span></span>
                        <span></span>
                      </div>
                    </div>
                  )}
                  {!chatHidden && turn.deepDiveAnswer && (
                    <div className="deep-dive-answer">
                      <div className="deep-dive-header">
                        <div className="deep-dive-label">Expanded Answer</div>
                        <button
                          className={`deep-dive-favorite-btn ${isAnswerSaved(turn.query) ? 'active' : ''}`}
                          onClick={() => {
                            if (isAnswerSaved(turn.query)) {
                              const favId = getAnswerFavoriteId(turn.query)
                              if (favId) removeFavorite(favId)
                            } else {
                              addFavorite({
                                type: 'answer',
                                text: turn.deepDiveAnswer || '',
                                file: turn.results[0]?.file || '',
                                start_time: '00:00',
                                start_seconds: 0,
                                series: 'Deep Dive',
                                query: turn.query,
                                title: turn.query,
                                relatedResults: turn.results.slice(0, 5)
                              })
                            }
                          }}
                          aria-label={isAnswerSaved(turn.query) ? 'Remove from favorites' : 'Save to favorites'}
                        >
                          <svg viewBox="0 0 24 24" width="18" height="18" fill={isAnswerSaved(turn.query) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                        </button>
                      </div>
                      <AnswerText
                        text={turn.deepDiveAnswer}
                        results={turn.results}
                        onSourceClick={handleSourceClick}
                      />
                    </div>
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

            </div>

            {/* Fixed Footer: Global Player + Search Input */}
            <div className="fixed-footer">
              <GlobalAudioPlayer forceExpanded={forcePlayerExpanded} onExpandedChange={handlePlayerExpandedChange} />
              <div className="chat-input-container">
                <SearchInput
                  onSearch={handleSearch}
                  onTopicOnlySearch={(topicLabel) => handleSearch('', false, true, topicLabel)}
                  loading={loading}
                  filter={searchFilter}
                  onFilterClear={handleFilterClear}
                  hideInlineFilter={true}
                  onTopicSelect={handleTopicSelect}
                  autoFocus={true}
                />
              </div>
            </div>
          </div>
        )
        }
      </main >

      <footer className="app-footer">
        <p>Powered by faith and vectors</p>
      </footer>

      {/* Chat History Drawer */}
      <ChatHistoryDrawer
        isOpen={showChatHistory}
        onClose={() => setShowChatHistory(false)}
        chats={chats}
        currentChatId={currentChatId}
        onSelectChat={handleLoadChat}
        onDeleteChat={deleteChat}
        onNewChat={handleNewChatFromDrawer}
      />

      {/* Playback History Drawer */}
      <PlaybackHistoryDrawer
        isOpen={showHistoryDrawer}
        onClose={() => setShowHistoryDrawer(false)}
      />

      {/* Flash Course Overlay */}
      {flashCourseQuery && (
        <FlashCourse
          query={flashCourseQuery.query}
          queryHistory={flashCourseQuery.history}
          onClose={() => setFlashCourseQuery(null)}
          onSaveCourse={(courseTitle, courseQuery) => {
            addFavorite({
              type: 'flash_course',
              text: `Flash Course: ${courseTitle}`,
              title: courseTitle,
              query: courseQuery,
              file: 'flash_course',
              start_time: '00:00',
              start_seconds: 0,
              series: 'Flash Course'
            })
          }}
        />
      )}
    </div >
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
