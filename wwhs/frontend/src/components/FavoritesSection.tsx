import { useState, useEffect } from 'react'
import type { FavoriteItem } from '../utils/favorites'
import { useAudio } from '../hooks/useAudio'
import { getAudioUrl, summarizeApi, type SearchResult } from '../api'
import { AnswerText } from './AnswerText'
import './FavoritesSection.css'

interface FavoritesSectionProps {
  favorites: FavoriteItem[]
  onRemove: (id: string) => void
}

interface SummaryCache {
  [id: string]: { summary: string; topic: string }
}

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
 * "Kenneth E Hagin - How To Possess Your Healing - 04" -> "How To Possess Your Healing - 4"
 */
function extractFullTitle(series: string, file: string): string {
  const source = series || file
  let name = source.replace(/\.[^/.]+$/, '') // Remove extension

  // Remove "Kenneth E Hagin - " prefix
  name = name.replace(/^Kenneth E Hagin\s*-\s*/i, '')

  // Clean up trailing codes like "A116"
  name = name.replace(/\s+[A-Z]\d+$/i, '')

  // Truncate if too long
  if (name.length > 45) {
    name = name.slice(0, 42) + '...'
  }

  return name || 'Teaching'
}

/**
 * Extract short series name for badge
 */
function extractSeriesBadge(series: string, file: string): string {
  const source = series || file
  let name = source.replace(/\.[^/.]+$/, '')
  const haginMatch = name.match(/Kenneth E Hagin\s*-\s*([^-]+)/i)
  if (haginMatch) {
    name = haginMatch[1].trim()
    name = name.replace(/\s+Series$/i, '').trim()
  }
  if (name.length > 20) {
    name = name.slice(0, 17) + '...'
  }
  return name || 'Teaching'
}

/**
 * Extract transcript preview (first ~150 chars)
 */
function extractTranscriptPreview(text: string): string {
  if (text.length <= 150) return text
  // Find a good break point (end of sentence or word)
  const truncated = text.slice(0, 150)
  const lastSpace = truncated.lastIndexOf(' ')
  return truncated.slice(0, lastSpace > 100 ? lastSpace : 150) + '...'
}

export function FavoritesSection({ favorites, onRemove }: FavoritesSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<SummaryCache>(loadSummariesFromStorage)
  const [loadingId, setLoadingId] = useState<string | null>(null)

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
    // For answer type, just toggle
    if (item.type === 'answer') {
      setExpandedId(expandedId === item.id ? null : item.id)
      return
    }

    // Toggle Excerpt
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
        <h2>Your Wisdom Archive</h2>
        <div className="favorites-empty">
          <p>No saved teachings yet. Tap the heart to start your collection.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="favorites-section">
      <h2>Your Wisdom Archive ({favorites.length})</h2>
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

// --- EXCERPT CARD ---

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

  const fullTitle = extractFullTitle(item.series, item.file)
  const transcriptPreview = extractTranscriptPreview(item.text)

  return (
    <div className={`favorite-card type-excerpt ${isExpanded ? 'expanded' : ''}`}>
      {/* THE SPINE */}
      <div className="card-shine" onClick={onExpand}>
        <div className="accent-pill" />
        <div className="card-header-content">
          <div className="badge-row">
            <span className="series-badge">AUDIO</span>
            {summary?.topic && <span className="topic-tag">{summary.topic}</span>}
          </div>
          <p className="preview-text">{fullTitle}</p>
        </div>
        <ChevronIcon className="chevron-icon" />
      </div>

      {/* THE REVELATION */}
      <div className="card-body">
        <div className="card-content-inner">
          <div className="meta-row">
            <span className="time-stamp">@{item.start_time}</span>
          </div>

          {isLoading ? (
            <div className="skeleton-pulse">
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
            </div>
          ) : summary ? (
            <p className="summary-text">{summary.summary}</p>
          ) : null}

          {/* Transcript Preview */}
          <blockquote className="transcript-quote">
            <p>"{transcriptPreview}"</p>
          </blockquote>

          <div className="action-bar">
            <button
              className="play-action-btn"
              onClick={handlePlay}
              disabled={isPlayLoading}
            >
              {isPlayLoading ? "Loading..." : playing ? "Stop Playback" : "▶ Play Excerpt"}
            </button>

            <button className="remove-btn" onClick={(e) => { e.stopPropagation(); onRemove(); }}>
              <TrashIcon />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// --- ANSWER CARD ---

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

  const queryText = item.query || item.title || "Deep Dive Insight"

  return (
    <div className={`favorite-card type-answer ${isExpanded ? 'expanded' : ''}`}>
      {/* THE SPINE */}
      <div className="card-shine" onClick={onExpand}>
        <div className="accent-pill" />
        <div className="card-header-content">
          <span className="series-badge" style={{ color: '#A855F7' }}>DEEP DIVE</span>
          <p className="preview-text">{queryText}</p>
        </div>
        <ChevronIcon className="chevron-icon" />
      </div>

      {/* THE REVELATION */}
      <div className="card-body">
        <div className="card-content-inner">
          <div className="answer-content">
            <AnswerText
              text={item.text}
              results={item.relatedResults || []}
              onSourceClick={handleSourceClick}
            />
          </div>

          <div className="action-bar">
            <span /> {/* Spacer */}
            <button className="remove-btn-labeled" onClick={(e) => { e.stopPropagation(); onRemove(); }}>
              <TrashIcon />
              <span>Remove</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}
