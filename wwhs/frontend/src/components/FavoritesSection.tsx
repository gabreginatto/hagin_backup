import { useState } from 'react'
import type { FavoriteItem } from '../utils/favorites'
import { useAudio } from '../hooks/useAudio'
import { getAudioUrl, summarizeApi, type SearchResult } from '../api'
import { AnswerText } from './AnswerText'
import './FavoritesSection.css'

interface FavoritesSectionProps {
  favorites: FavoriteItem[]
  onRemove: (id: string) => void
}

// Cache for summaries to avoid re-fetching
interface SummaryCache {
  [id: string]: { summary: string; topic: string }
}

/**
 * Extract a clean, short series name from filename or series field
 * "Kenneth E Hagin - Now Faith Is - 01 - Part 01 A116" -> "Now Faith Is"
 */
function extractSeriesName(series: string, file: string): string {
  const source = series || file

  // Remove file extension
  let name = source.replace(/\.[^/.]+$/, '')

  // Try to extract series name pattern: "Kenneth E Hagin - SERIES NAME - ##"
  const haginMatch = name.match(/Kenneth E Hagin\s*-\s*([^-]+)/i)
  if (haginMatch) {
    name = haginMatch[1].trim()
    // Remove trailing " - ##" patterns and "Series" suffix
    name = name.replace(/\s*-\s*\d+.*$/, '').trim()
    name = name.replace(/\s+Series$/i, '').trim()
  }

  // Truncate if still too long
  if (name.length > 24) {
    name = name.slice(0, 21) + '...'
  }

  return name || 'Teaching'
}

/**
 * Extract a clean title from the text content
 */
function extractTitle(text: string): string {
  // Get first sentence or first 80 chars
  const firstSentence = text.split(/[.!?]/)[0]
  if (firstSentence && firstSentence.length <= 80) {
    return firstSentence.trim()
  }
  return text.slice(0, 77).trim() + '...'
}

export function FavoritesSection({ favorites, onRemove }: FavoritesSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<SummaryCache>({})
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const handleExpand = async (item: FavoriteItem) => {
    // For answer type favorites, just toggle
    if (item.type === 'answer') {
      setExpandedId(expandedId === item.id ? null : item.id)
      return
    }

    // Toggle if clicking same card
    if (expandedId === item.id) {
      setExpandedId(null)
      return
    }

    setExpandedId(item.id)

    // Fetch summary if not cached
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

  if (favorites.length === 0) {
    return (
      <div className="favorites-section">
        <div className="favorites-header">
          <h2>Saved Teachings</h2>
        </div>
        <div className="favorites-empty">
          <div className="empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <p className="empty-title">No saved teachings yet</p>
          <p className="empty-subtitle">Tap the heart icon on any teaching to save it here</p>
        </div>
      </div>
    )
  }

  return (
    <div className="favorites-section">
      <div className="favorites-header">
        <h2>Saved Teachings</h2>
        <span className="favorites-count">{favorites.length}</span>
      </div>
      <div className="favorites-list">
        {favorites.map((item) => (
          item.type === 'answer' ? (
            <AnswerFavoriteCard
              key={item.id}
              item={item}
              isExpanded={expandedId === item.id}
              onExpand={() => handleExpand(item)}
              onRemove={() => onRemove(item.id)}
            />
          ) : (
            <ExcerptFavoriteCard
              key={item.id}
              item={item}
              isExpanded={expandedId === item.id}
              isLoading={loadingId === item.id}
              summary={summaries[item.id]}
              onExpand={() => handleExpand(item)}
              onRemove={() => onRemove(item.id)}
            />
          )
        ))}
      </div>
    </div>
  )
}

// ============================================================================
// EXCERPT FAVORITE CARD (Audio clips)
// ============================================================================

interface ExcerptFavoriteCardProps {
  item: FavoriteItem
  isExpanded: boolean
  isLoading: boolean
  summary?: { summary: string; topic: string }
  onExpand: () => void
  onRemove: () => void
}

function ExcerptFavoriteCard({
  item,
  isExpanded,
  isLoading,
  summary,
  onExpand,
  onRemove
}: ExcerptFavoriteCardProps) {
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
      const url = await getAudioUrl(item.file)
      await play(audioId, url, item.start_seconds)
    } catch (err) {
      console.error('Failed to play favorite:', err)
    } finally {
      setIsPlayLoading(false)
    }
  }

  const seriesName = extractSeriesName(item.series, item.file)
  const titlePreview = extractTitle(item.text)

  return (
    <div className={`favorite-card ${isExpanded ? 'expanded' : ''}`}>
      {/* Collapsed Header */}
      <div className="favorite-card-header" onClick={onExpand}>
        <div className="favorite-card-info">
          <span className="favorite-series-badge">{seriesName}</span>
          <p className="favorite-title">{titlePreview}</p>
        </div>
        <div className="favorite-card-actions">
          <span className="favorite-timestamp">{item.start_time}</span>
          <ChevronIcon className={`favorite-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`favorite-expanded-content ${isExpanded ? 'show' : ''}`}>
        {/* AI Summary Section */}
        {isLoading ? (
          <div className="favorite-skeleton">
            <div className="skeleton-line" />
            <div className="skeleton-line short" />
          </div>
        ) : summary ? (
          <div className="favorite-insight">
            <span className="insight-tag">{summary.topic}</span>
            <p className="insight-text">{summary.summary}</p>
          </div>
        ) : null}

        {/* Full Quote */}
        <blockquote className="favorite-quote">
          <p>"{item.text}"</p>
        </blockquote>

        {/* Action Bar */}
        <div className="favorite-action-bar">
          <button
            className={`favorite-play-btn ${playing ? 'playing' : ''}`}
            onClick={handlePlay}
            disabled={isPlayLoading}
          >
            {isPlayLoading ? (
              <span className="btn-spinner" />
            ) : playing ? (
              <>
                <PauseIcon />
                <span>Pause</span>
              </>
            ) : (
              <>
                <PlayIcon />
                <span>Listen</span>
              </>
            )}
          </button>

          <button
            className="favorite-remove-btn"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            aria-label="Remove from favorites"
          >
            <TrashIcon />
            <span>Remove</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// ANSWER FAVORITE CARD (Deep Dive answers)
// ============================================================================

interface AnswerFavoriteCardProps {
  item: FavoriteItem
  isExpanded: boolean
  onExpand: () => void
  onRemove: () => void
}

function AnswerFavoriteCard({ item, isExpanded, onExpand, onRemove }: AnswerFavoriteCardProps) {
  const { play } = useAudio()

  const handleSourceClick = async (result: SearchResult) => {
    try {
      const url = await getAudioUrl(result.file)
      await play(`answer-source-${result.file}-${result.start_seconds}`, url, result.start_seconds)
    } catch (err) {
      console.error('Failed to play source:', err)
    }
  }

  const queryPreview = item.query
    ? (item.query.length > 60 ? item.query.slice(0, 57) + '...' : item.query)
    : 'Deep Dive Answer'

  return (
    <div className={`favorite-card answer-type ${isExpanded ? 'expanded' : ''}`}>
      {/* Collapsed Header */}
      <div className="favorite-card-header" onClick={onExpand}>
        <div className="favorite-card-info">
          <span className="favorite-series-badge answer">Deep Dive</span>
          <p className="favorite-title">{queryPreview}</p>
        </div>
        <div className="favorite-card-actions">
          <ChevronIcon className={`favorite-chevron ${isExpanded ? 'rotated' : ''}`} />
        </div>
      </div>

      {/* Expanded Content */}
      <div className={`favorite-expanded-content ${isExpanded ? 'show' : ''}`}>
        {item.query && (
          <div className="answer-query">
            <span className="query-label">Question:</span>
            <span className="query-text">{item.query}</span>
          </div>
        )}

        <div className="favorite-answer-body">
          <AnswerText
            text={item.text}
            results={item.relatedResults || []}
            onSourceClick={handleSourceClick}
          />
        </div>

        {/* Action Bar */}
        <div className="favorite-action-bar">
          <div className="action-spacer" />
          <button
            className="favorite-remove-btn"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            aria-label="Remove from favorites"
          >
            <TrashIcon />
            <span>Remove</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// ICONS
// ============================================================================

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <path d="M8 5v14l11-7z" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}
