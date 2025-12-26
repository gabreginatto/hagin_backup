import { useState, useEffect } from 'react'
import type { FavoriteItem } from '../utils/favorites'
import { useAudio } from '../hooks/useAudio'
import { useOfflineStorage } from '../hooks/useOfflineStorage'
import { getAudioUrl, summarizeApi, sermonSummaryApi, type SearchResult } from '../api'
import { shareContent, type ShareData } from '../utils/share'
import { AnswerText } from './AnswerText'
import './FavoritesSection.css'

interface FavoritesSectionProps {
  favorites: FavoriteItem[]
  onRemove: (id: string) => void
  onOpenFlashCourse?: (query: string) => void
}

interface SummaryCache {
  [id: string]: { summary: string; topic: string }
}

type FilterType = 'all' | 'audio' | 'deepdive' | 'sermon'

const SUMMARIES_STORAGE_KEY = 'wwhs-summaries-cache'

function loadSummariesFromStorage(): SummaryCache {
  try {
    const stored = localStorage.getItem(SUMMARIES_STORAGE_KEY)
    return stored ? JSON.parse(stored) : {}
  } catch {
    return {}
  }
}

function saveSummariesToStorage(summaries: SummaryCache) {
  try {
    localStorage.setItem(SUMMARIES_STORAGE_KEY, JSON.stringify(summaries))
  } catch (err) {
    console.error('Failed to save summaries to localStorage:', err)
  }
}

/**
 * Extract full series/file name for card title
 */
function extractFullTitle(series: string, file: string): string {
  const source = series || file
  let name = source.replace(/\.[^/.]+$/, '')
  name = name.replace(/^Kenneth E Hagin\s*-\s*/i, '')
  name = name.replace(/\s+[A-Z]\d+$/i, '')
  if (name.length > 32) {
    name = name.slice(0, 29) + '...'
  }
  return name || 'Teaching'
}

/**
 * Extract transcript preview (first ~150 chars)
 */
function extractTranscriptPreview(text: string): string {
  if (text.length <= 150) return text
  const truncated = text.slice(0, 150)
  const lastSpace = truncated.lastIndexOf(' ')
  return truncated.slice(0, lastSpace > 100 ? lastSpace : 150) + '...'
}

/**
 * Format relative time (e.g., "Added yesterday", "Added 3 days ago")
 */
function formatRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diff = now - timestamp
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) return 'Added today'
  if (days === 1) return 'Added yesterday'
  if (days < 7) return `Added ${days} days ago`
  if (days < 30) return `Added ${Math.floor(days / 7)} week${Math.floor(days / 7) > 1 ? 's' : ''} ago`
  return `Added ${Math.floor(days / 30)} month${Math.floor(days / 30) > 1 ? 's' : ''} ago`
}

/**
 * Estimate read time for text
 */
function estimateReadTime(text: string): string {
  const wordsPerMinute = 200
  const words = text.split(/\s+/).length
  const minutes = Math.ceil(words / wordsPerMinute)
  return `${minutes} min read`
}

export function FavoritesSection({ favorites, onRemove, onOpenFlashCourse }: FavoritesSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<SummaryCache>(loadSummariesFromStorage)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filter, setFilter] = useState<FilterType>('all')
  const [shareToast, setShareToast] = useState<string | null>(null)
  const { isDownloaded, removeDownload, getOfflineUrl } = useOfflineStorage()

  // Filter favorites based on search and type
  const filteredFavorites = favorites.filter(item => {
    const matchesSearch = searchQuery === '' ||
      item.text.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.query?.toLowerCase().includes(searchQuery.toLowerCase())) ||
      item.series?.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesFilter = filter === 'all' ||
      (filter === 'audio' && item.type === 'excerpt') ||
      (filter === 'deepdive' && (item.type === 'answer' || item.type === 'flash_course')) ||
      (filter === 'sermon' && item.type === 'sermon')

    return matchesSearch && matchesFilter
  })

  // Count by type
  const audioCount = favorites.filter(f => f.type === 'excerpt').length
  const deepDiveCount = favorites.filter(f => f.type === 'answer' || f.type === 'flash_course').length
  const sermonCount = favorites.filter(f => f.type === 'sermon').length

  // Pre-fetch summaries for excerpt favorites that aren't cached
  useEffect(() => {
    const excerptFavorites = favorites.filter(f => f.type !== 'answer')
    const uncachedFavorites = excerptFavorites.filter(item => !summaries[item.id])

    if (uncachedFavorites.length === 0) return

    uncachedFavorites.forEach(async (item) => {
      try {
        const response = await summarizeApi(item.text, item.file, item.start_time)
        setSummaries(prev => {
          const updated = {
            ...prev,
            [item.id]: { summary: response.summary, topic: response.topic }
          }
          saveSummariesToStorage(updated)
          return updated
        })
      } catch (err) {
        console.error('Failed to pre-fetch summary:', err)
        setSummaries(prev => {
          const updated = {
            ...prev,
            [item.id]: { summary: 'Unable to load summary.', topic: '#Teaching' }
          }
          saveSummariesToStorage(updated)
          return updated
        })
      }
    })
  }, [favorites, summaries])

  const handleExpand = async (item: FavoriteItem) => {
    if (item.type === 'answer') {
      setExpandedId(expandedId === item.id ? null : item.id)
      return
    }

    if (expandedId === item.id) {
      setExpandedId(null)
      return
    }

    setExpandedId(item.id)

    if (!summaries[item.id]) {
      setLoadingId(item.id)
      try {
        const response = await summarizeApi(item.text, item.file, item.start_time)
        setSummaries(prev => ({
          ...prev,
          [item.id]: { summary: response.summary, topic: response.topic }
        }))
      } catch (err) {
        console.error('Failed to fetch summary:', err)
        setSummaries(prev => ({
          ...prev,
          [item.id]: { summary: 'Unable to load summary.', topic: '#Teaching' }
        }))
      } finally {
        setLoadingId(null)
      }
    }
  }

  const handleShare = async (item: FavoriteItem) => {
    const shareData: ShareData = {
      type: item.type === 'sermon' ? 'sermon' : 'excerpt',
      file: item.file,
      startSeconds: item.type === 'sermon' ? undefined : item.start_seconds,
      title: extractFullTitle(item.series, item.file)
    }

    const result = await shareContent(shareData)
    if (result.success) {
      setShareToast(result.method === 'clipboard' ? 'Link copied!' : 'Shared!')
      setTimeout(() => setShareToast(null), 2000)
    }
  }

  return (
    <div className="favorites-section">
      {/* Sticky Header - Search + Filters */}
      <div className="favorites-sticky-header">
        {/* Search Bar */}
        <div className="favorites-search">
          <SearchIcon />
          <input
            type="text"
            className="favorites-search-input"
            placeholder="Search saved excerpts..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button className="search-clear" onClick={() => setSearchQuery('')}>
              <CloseIcon />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="favorites-filters">
          <button
            className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          <button
            className={`filter-pill ${filter === 'audio' ? 'active' : ''}`}
            onClick={() => setFilter('audio')}
          >
            <span className="filter-dot teal" />
            Audio {audioCount > 0 && <span className="filter-count">({audioCount})</span>}
          </button>
          <button
            className={`filter-pill ${filter === 'deepdive' ? 'active' : ''}`}
            onClick={() => setFilter('deepdive')}
          >
            <span className="filter-dot purple" />
            Deep Dive {deepDiveCount > 0 && <span className="filter-count">({deepDiveCount})</span>}
          </button>
          <button
            className={`filter-pill ${filter === 'sermon' ? 'active' : ''}`}
            onClick={() => setFilter('sermon')}
          >
            <span className="filter-dot emerald" />
            Sermons {sermonCount > 0 && <span className="filter-count">({sermonCount})</span>}
          </button>
        </div>
      </div>

      {/* Section Header */}
      <div className="favorites-header">
        <h2>Recent Favorites</h2>
        <span className="favorites-count-label">{filteredFavorites.length} Items</span>
      </div>

      {/* Empty State */}
      {filteredFavorites.length === 0 ? (
        <div className="favorites-empty">
          {favorites.length === 0 ? (
            <>
              <div className="empty-icon">
                <HeartIcon />
              </div>
              <p>No saved teachings yet.</p>
              <p className="empty-hint">Tap the heart to start your collection.</p>
            </>
          ) : (
            <>
              <div className="empty-icon">
                <SearchIcon />
              </div>
              <p>No matches found.</p>
              <p className="empty-hint">Try a different search or filter.</p>
            </>
          )}
        </div>
      ) : (
        <div className="favorites-list">
          {filteredFavorites.map((item) => (
            item.type === 'flash_course' ? (
              <FlashCourseCard
                key={item.id}
                item={item}
                isExpanded={expandedId === item.id}
                onExpand={() => setExpandedId(expandedId === item.id ? null : item.id)}
                onOpen={() => onOpenFlashCourse?.(item.query || '')}
                onRemove={() => onRemove(item.id)}
              />
            ) : item.type === 'answer' ? (
              <DeepDiveCard
                key={item.id}
                item={item}
                isExpanded={expandedId === item.id}
                onExpand={() => handleExpand(item)}
                onRemove={() => onRemove(item.id)}
              />
            ) : item.type === 'sermon' ? (
              <SermonCard
                key={item.id}
                item={item}
                isExpanded={expandedId === item.id}
                onExpand={() => setExpandedId(expandedId === item.id ? null : item.id)}
                onRemove={() => onRemove(item.id)}
                onShare={() => handleShare(item)}
                isDownloaded={isDownloaded(item.file)}
                onRemoveDownload={async () => {
                  if (window.confirm('Remove this sermon from offline storage?')) {
                    await removeDownload(item.file)
                  }
                }}
                getOfflineUrl={getOfflineUrl}
              />
            ) : (
              <AudioCard
                key={item.id}
                item={item}
                isExpanded={expandedId === item.id}
                isLoading={loadingId === item.id}
                summary={summaries[item.id]}
                onExpand={() => handleExpand(item)}
                onRemove={() => onRemove(item.id)}
                onShare={() => handleShare(item)}
                isDownloaded={isDownloaded(item.file)}
                onRemoveDownload={async () => {
                  if (window.confirm('Remove this sermon from offline storage?')) {
                    await removeDownload(item.file)
                  }
                }}
                getOfflineUrl={getOfflineUrl}
              />
            )
          ))}
        </div>
      )}

      {/* Share Toast */}
      {shareToast && (
        <div className="share-toast">{shareToast}</div>
      )}
    </div>
  )
}

// --- AUDIO CARD ---

interface AudioCardProps {
  item: FavoriteItem
  isExpanded: boolean
  isLoading: boolean
  summary?: { summary: string; topic: string }
  onExpand: () => void
  onRemove: () => void
  onShare: () => void
  isDownloaded: boolean
  onRemoveDownload: () => void
  getOfflineUrl: (file: string) => Promise<string | null>
}

function AudioCard({
  item,
  isExpanded,
  isLoading,
  summary,
  onExpand,
  onRemove,
  onShare,
  isDownloaded,
  onRemoveDownload,
  getOfflineUrl
}: AudioCardProps) {
  const [isPlayLoading, setIsPlayLoading] = useState(false)
  const { isPlaying, play, pause } = useAudio()

  const audioId = `favorite-${item.id}`
  const playing = isPlaying(audioId)

  const handlePlay = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (playing) {
      pause()
      return
    }
    setIsPlayLoading(true)
    try {
      // Check offline cache first, then fall back to network
      const offlineUrl = await getOfflineUrl(item.file)
      const url = offlineUrl || await getAudioUrl(item.file)
      await play(audioId, url, item.start_seconds, item.file)
    } catch (err) {
      console.error('Failed to play favorite:', err)
    } finally {
      setIsPlayLoading(false)
    }
  }

  const fullTitle = extractFullTitle(item.series, item.file)
  const transcriptPreview = extractTranscriptPreview(item.text)
  const relativeTime = formatRelativeTime(item.savedAt)

  return (
    <div className={`favorite-card audio-card ${isExpanded ? 'expanded' : ''}`}>
      {/* Glow Effect */}
      <div className="card-glow audio-glow" />

      {/* Card Header - Always Visible */}
      <div className="card-header" onClick={onExpand}>
        <div className="card-header-top">
          <div className="badge-row">
            <span className="card-badge audio-badge">
              <HeadphonesIcon /> Audio
            </span>
            {summary?.topic && (
              <span className="tag-pill">{summary.topic}</span>
            )}
          </div>
          <div className="card-actions">
            {isDownloaded && (
              <button
                className="favorite-downloaded"
                onClick={(e) => { e.stopPropagation(); onRemoveDownload(); }}
                aria-label="Available offline - tap to remove"
              >
                <DownloadedIcon />
              </button>
            )}
            <button
              className="favorite-share"
              onClick={(e) => { e.stopPropagation(); onShare(); }}
              aria-label="Share"
            >
              <ShareIcon />
            </button>
            <button
              className="favorite-heart active"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <HeartFilledIcon />
            </button>
          </div>
        </div>

        <h3 className="card-title">{fullTitle}</h3>

        {!isExpanded && (
          <p className="card-description">
            {summary ? summary.summary.slice(0, 100) + '...' : extractTranscriptPreview(item.text).slice(0, 80) + '...'}
          </p>
        )}

        <div className="card-expand-hint">
          <ChevronIcon className={`expand-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`card-body ${isExpanded ? 'expanded' : ''}`}>
        <div className="card-body-inner">
          {isLoading ? (
            <div className="skeleton-block">
              <div className="skeleton-line" />
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ) : summary ? (
            <p className="card-summary">{summary.summary}</p>
          ) : null}

          {/* Quote Block */}
          <div className="quote-block audio-quote">
            <p>"{transcriptPreview}"</p>
          </div>

          {/* Footer */}
          <div className="card-footer">
            <div className="sermon-meta">
              <span className="card-time-badge">{relativeTime}</span>
              <span className="sermon-duration">
                <TimerIcon />
                {item.start_time}
              </span>
            </div>
            <button
              className="play-button-sermon audio-play"
              onClick={handlePlay}
              disabled={isPlayLoading}
            >
              {isPlayLoading ? (
                <LoadingSpinner />
              ) : playing ? (
                <PauseIcon />
              ) : (
                <PlayIcon />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// --- DEEP DIVE CARD ---

interface DeepDiveCardProps {
  item: FavoriteItem
  isExpanded: boolean
  onExpand: () => void
  onRemove: () => void
}

function DeepDiveCard({ item, isExpanded, onExpand, onRemove }: DeepDiveCardProps) {
  const { play } = useAudio()

  const handleSourceClick = async (result: SearchResult) => {
    try {
      const url = await getAudioUrl(result.file)
      await play(`answer-source-${result.file}-${result.start_seconds}`, url, result.start_seconds, result.file)
    } catch (err) {
      console.error('Failed to play source:', err)
    }
  }

  const queryText = item.query || item.title || "Deep Dive Insight"
  const readTime = estimateReadTime(item.text)
  const relativeTime = formatRelativeTime(item.savedAt)

  return (
    <div className={`favorite-card deepdive-card ${isExpanded ? 'expanded' : ''}`}>
      {/* Glow Effect */}
      <div className="card-glow deepdive-glow" />

      {/* Card Header - Always Visible */}
      <div className="card-header" onClick={onExpand}>
        <div className="card-header-top">
          <div className="badge-row">
            <span className="card-badge deepdive-badge">
              <BookIcon /> Deep Dive
            </span>
            <span className="card-time-badge">{relativeTime}</span>
          </div>
          <div className="card-actions">
            <button
              className="favorite-heart active"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <HeartFilledIcon />
            </button>
          </div>
        </div>

        <h3 className="card-title">{queryText}</h3>

        {!isExpanded && (
          <p className="card-description">
            {item.text.slice(0, 120).replace(/\*\*/g, '').replace(/\[[\d,\s]+\]/g, '')}...
          </p>
        )}

        <div className="card-expand-hint">
          <ChevronIcon className={`expand-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`card-body ${isExpanded ? 'expanded' : ''}`}>
        <div className="card-body-inner">
          <div className="answer-content">
            <AnswerText
              text={item.text}
              results={item.relatedResults || []}
              onSourceClick={handleSourceClick}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="deepdive-footer">
          <span className="read-time">{readTime}</span>
          <button
            className="remove-action"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
          >
            <TrashIcon />
            Remove
          </button>
        </div>
      </div>
    </div>
  )
}

// --- FLASH COURSE CARD ---

interface FlashCourseCardProps {
  item: FavoriteItem
  isExpanded: boolean
  onExpand: () => void
  onOpen: () => void
  onRemove: () => void
}

function FlashCourseCard({ item, isExpanded, onExpand, onOpen, onRemove }: FlashCourseCardProps) {
  const relativeTime = formatRelativeTime(item.savedAt)
  const courseTitle = item.title || 'Flash Course'
  const queryTopic = item.query || 'faith and healing'

  // Generate a descriptive summary for the course
  const courseSummary = `A structured learning experience exploring "${queryTopic}" through Kenneth Hagin's teachings. This Flash Course presents key insights in easy-to-digest lessons with audio clips from Brother Hagin's sermons.`

  return (
    <div className={`favorite-card deepdive-card flash-course-card ${isExpanded ? 'expanded' : ''}`}>
      {/* Glow Effect */}
      <div className="card-glow flash-course-glow" />

      {/* Card Header - Always Visible */}
      <div className="card-header" onClick={onExpand}>
        <div className="card-header-top">
          <div className="badge-row">
            <span className="card-badge flash-course-badge">
              <FlashIcon /> Flash Course
            </span>
            <span className="card-time-badge">{relativeTime}</span>
          </div>
          <div className="card-actions">
            <button
              className="favorite-heart active"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <HeartFilledIcon />
            </button>
          </div>
        </div>

        <h3 className="card-title">{courseTitle}</h3>

        {!isExpanded && (
          <p className="card-description">
            {courseSummary.slice(0, 100)}...
          </p>
        )}

        <div className="card-expand-hint">
          <ChevronIcon className={`expand-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`card-body ${isExpanded ? 'expanded' : ''}`}>
        <div className="card-body-inner">
          <p className="card-summary">{courseSummary}</p>

          {/* Topic Highlight */}
          <div className="flash-course-topic">
            <span className="topic-label">Topic:</span>
            <span className="topic-value">{queryTopic}</span>
          </div>

          {/* Footer with Start Learning Button */}
          <div className="flash-course-footer">
            <button
              className="start-learning-btn"
              onClick={(e) => { e.stopPropagation(); onOpen(); }}
            >
              <PlayButtonIcon />
              Start Learning
            </button>
            <button
              className="remove-action"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <TrashIcon />
              Remove
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function FlashIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M7 2v11h3v9l7-12h-4l4-8z" />
    </svg>
  )
}

// --- SERMON CARD ---

interface SermonCardProps {
  item: FavoriteItem
  isExpanded: boolean
  onExpand: () => void
  onRemove: () => void
  onShare: () => void
  isDownloaded: boolean
  onRemoveDownload: () => void
  getOfflineUrl: (file: string) => Promise<string | null>
}

function SermonCard({ item, isExpanded, onExpand, onRemove, onShare, isDownloaded, onRemoveDownload, getOfflineUrl }: SermonCardProps) {
  const [isPlayLoading, setIsPlayLoading] = useState(false)
  const [isLoadingSummary, setIsLoadingSummary] = useState(false)
  const [summary, setSummary] = useState<{ text: string; topic: string } | null>(
    item.text ? { text: item.text, topic: item.topic || '' } : null
  )
  const { isPlaying, play, pause } = useAudio()

  const audioId = `library-${item.file}`
  const playing = isPlaying(audioId)

  // Fetch summary when expanded if not available
  useEffect(() => {
    if (isExpanded && !summary && !isLoadingSummary) {
      setIsLoadingSummary(true)
      sermonSummaryApi(item.file)
        .then(response => {
          setSummary({ text: response.summary, topic: response.topic })
        })
        .catch(err => {
          console.error('Failed to fetch sermon summary:', err)
          setSummary({ text: 'Unable to load summary.', topic: '' })
        })
        .finally(() => {
          setIsLoadingSummary(false)
        })
    }
  }, [isExpanded, summary, isLoadingSummary, item.file])

  const handlePlay = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (playing) {
      pause()
      return
    }
    setIsPlayLoading(true)
    try {
      // Check offline cache first, then fall back to network
      const offlineUrl = await getOfflineUrl(item.file)
      const url = offlineUrl || await getAudioUrl(item.file)
      await play(audioId, url, 0, item.file)
    } catch (err) {
      console.error('Failed to play sermon:', err)
    } finally {
      setIsPlayLoading(false)
    }
  }

  const fullTitle = extractFullTitle(item.series, item.file)
  const relativeTime = formatRelativeTime(item.savedAt)
  const displayTopic = summary?.topic || item.topic

  return (
    <div className={`favorite-card sermon-card ${isExpanded ? 'expanded' : ''}`}>
      {/* Glow Effect */}
      <div className="card-glow sermon-glow" />

      {/* Card Header - Always Visible */}
      <div className="card-header" onClick={onExpand}>
        <div className="card-header-top">
          <div className="badge-row">
            <span className="card-badge sermon-badge">
              <LibraryIcon /> Sermon
            </span>
            {displayTopic && (
              <span className="tag-pill emerald-tag">{displayTopic}</span>
            )}
          </div>
          <div className="card-actions">
            {isDownloaded && (
              <button
                className="favorite-downloaded"
                onClick={(e) => { e.stopPropagation(); onRemoveDownload(); }}
                aria-label="Available offline - tap to remove"
              >
                <DownloadedIcon />
              </button>
            )}
            <button
              className="favorite-share"
              onClick={(e) => { e.stopPropagation(); onShare(); }}
              aria-label="Share"
            >
              <ShareIcon />
            </button>
            <button
              className="favorite-heart active"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <HeartFilledIcon />
            </button>
          </div>
        </div>

        <h3 className="card-title">{fullTitle}</h3>

        {!isExpanded && (
          <p className="card-description">
            {summary?.text ? summary.text.slice(0, 100) + '...' : item.text ? item.text.slice(0, 100) + '...' : 'Tap to view summary...'}
          </p>
        )}

        <div className="card-expand-hint">
          <ChevronIcon className={`expand-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`card-body ${isExpanded ? 'expanded' : ''}`}>
        <div className="card-body-inner">
          {isLoadingSummary ? (
            <div className="skeleton-block">
              <div className="skeleton-line" />
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ) : (
            <p className="card-summary">{summary?.text || 'No summary available.'}</p>
          )}

          {/* Footer */}
          <div className="card-footer">
            <div className="sermon-meta">
              <span className="card-time-badge">{relativeTime}</span>
              {item.duration_minutes && item.duration_minutes > 0 && (
                <span className="sermon-duration">
                  <TimerIcon />
                  {item.duration_minutes} min
                </span>
              )}
            </div>
            <button
              className="play-button-sermon"
              onClick={handlePlay}
              disabled={isPlayLoading}
            >
              {isPlayLoading ? (
                <LoadingSpinner />
              ) : playing ? (
                <PauseIcon />
              ) : (
                <PlayIcon />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// --- ICONS ---

function SearchIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="8" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function HeartIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  )
}

function HeartFilledIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  )
}

function HeadphonesIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z" />
    </svg>
  )
}

function BookIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M19 2H6c-1.206 0-3 .799-3 3v14c0 2.201 1.794 3 3 3h15v-2H6.012C5.55 19.988 5 19.806 5 19c0-.101.009-.191.024-.273.112-.576.584-.717.988-.727H21V4a2 2 0 0 0-2-2zm0 9-2-1-2 1V4h4v7z" />
    </svg>
  )
}

function PlayButtonIcon() {
  return (
    <svg className="icon play-icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  )
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={`icon ${className || ''}`} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <rect x="6" y="4" width="4" height="16" />
      <rect x="14" y="4" width="4" height="16" />
    </svg>
  )
}

function TimerIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm4.2 14.2L11 13V7h1.5v5.2l4.5 2.7-.8 1.3z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}

function LoadingSpinner() {
  return (
    <svg className="icon spinner" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round" />
    </svg>
  )
}

function LibraryIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  )
}

function DownloadedIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" strokeWidth="1.5">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" fill="none" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}
