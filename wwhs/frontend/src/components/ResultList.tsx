import { useState, useRef, useEffect } from 'react'
import './ResultList.css'
import { getAudioUrl, summarizeApi, type SearchResult } from '../api'
import { FavoriteButton } from './FavoriteButton'
import { useAudio } from '../hooks/useAudio'

interface ResultListProps {
  results: SearchResult[]
  isFavorite?: (file: string, startSeconds: number) => boolean
  onToggleFavorite?: (result: SearchResult) => void
}

export default function ResultList({ results, isFavorite, onToggleFavorite }: ResultListProps) {
  const [visibleCount, setVisibleCount] = useState(10)
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<Record<string, string>>({})
  const [loadingSummary, setLoadingSummary] = useState<string | null>(null)
  const { play, isPlaying } = useAudio()

  const carouselRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const visibleResults = results.slice(0, visibleCount)
  const hasMore = results.length > visibleCount

  // IntersectionObserver for infinite scroll
  useEffect(() => {
    if (!sentinelRef.current || !hasMore) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore) {
          setVisibleCount(prev => prev + 10)
        }
      },
      {
        threshold: 0.5,
        root: carouselRef.current
      }
    )

    observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [hasMore, visibleCount])

  // Find the selected result for the detail tray
  const selectedResult = selectedSummaryId
    ? visibleResults.find(r => `${r.file}-${r.start_seconds}` === selectedSummaryId)
    : null

  const handleInfoClick = async (cardId: string, result: SearchResult) => {
    // Toggle tray: if same card, close it
    if (selectedSummaryId === cardId) {
      setSelectedSummaryId(null)
      return
    }

    // Open tray for this card
    setSelectedSummaryId(cardId)

    // Fetch summary if not cached
    if (!summaries[cardId]) {
      setLoadingSummary(cardId)
      try {
        const response = await summarizeApi(result.text, result.file, result.start_time)
        setSummaries(prev => ({ ...prev, [cardId]: response.summary }))
      } catch (err) {
        console.error('Failed to get summary:', err)
        setSummaries(prev => ({ ...prev, [cardId]: 'Failed to load summary.' }))
      } finally {
        setLoadingSummary(null)
      }
    }
  }

  const handleCardPlay = async (result: SearchResult) => {
    const audioId = `result-${result.file}-${result.start_seconds}`

    // If already playing this one, don't do anything (global player handles pause)
    if (isPlaying(audioId)) return

    try {
      const url = await getAudioUrl(result.file)
      await play(audioId, url, result.start_seconds, result.file)
    } catch (err) {
      console.error('Failed to play result:', err)
    }
  }

  return (
    <div className="result-list">
      <h3 className="result-list-title">Results</h3>

      {/* Horizontal Carousel */}
      <div className="results-carousel" ref={carouselRef}>
        {visibleResults.map((result, index) => {
          const cardId = `${result.file}-${result.start_seconds}`
          const audioId = `result-${result.file}-${result.start_seconds}`
          const playing = isPlaying(audioId)

          return (
            <ResultCard
              key={`${cardId}-${index}`}
              result={result}
              sourceIndex={index + 1}
              isPlaying={playing}
              isSelected={selectedSummaryId === cardId}
              isFavorite={isFavorite?.(result.file, result.start_seconds) ?? false}
              onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(result) : undefined}
              onPlay={() => handleCardPlay(result)}
              onInfo={() => handleInfoClick(cardId, result)}
            />
          )
        })}
        {/* Sentinel element for infinite scroll */}
        {hasMore && (
          <div
            ref={sentinelRef}
            className="scroll-sentinel"
            aria-hidden="true"
          />
        )}
      </div>

      {/* Detail Tray - Shows AI Summary below carousel */}
      {selectedSummaryId && selectedResult && (
        <div className="summary-tray">
          <div className="tray-header">
            <span className="tray-label">AI Summary</span>
            <button
              className="tray-close"
              onClick={() => setSelectedSummaryId(null)}
              aria-label="Close summary"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
              </svg>
            </button>
          </div>
          <div className="tray-content">
            {loadingSummary === selectedSummaryId ? (
              <div className="summary-loading">
                <div className="summary-shimmer" />
                <div className="summary-shimmer short" />
              </div>
            ) : summaries[selectedSummaryId] ? (
              <p className="tray-text">{summaries[selectedSummaryId]}</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

interface ResultCardProps {
  result: SearchResult
  sourceIndex: number
  isPlaying: boolean
  isSelected: boolean
  isFavorite: boolean
  onToggleFavorite?: () => void
  onPlay: () => void
  onInfo: () => void
}

function ResultCard({
  result,
  sourceIndex,
  isPlaying,
  isSelected,
  isFavorite,
  onToggleFavorite,
  onPlay,
  onInfo
}: ResultCardProps) {
  const [isLoading, setIsLoading] = useState(false)

  const handlePlay = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isPlaying) return // Global player handles pause

    setIsLoading(true)
    try {
      await onPlay()
    } finally {
      setIsLoading(false)
    }
  }

  const handleInfo = (e: React.MouseEvent) => {
    e.stopPropagation()
    onInfo()
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Clean series name
  const seriesName = result.file
    .replace('.mp3', '')
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

  return (
    <div
      className={`carousel-card ${isPlaying ? 'playing' : ''} ${isSelected ? 'selected' : ''}`}
      onClick={handlePlay}
    >
      {/* Source Number Badge */}
      <div className="card-source-badge">{sourceIndex}</div>

      {/* Series Badge */}
      <div className="card-badge">{seriesName}</div>

      {/* Summary or Quote Text */}
      <p className="card-quote">{result.summary || `"${result.text.slice(0, 200)}..."`}</p>

      {/* Bottom Row: Time + Actions */}
      <div className="card-footer">
        <span className="card-time">{formatTime(result.start_seconds)}</span>
        <div className="card-actions">
          {/* Info Button */}
          <button
            className={`card-action-btn ${isSelected ? 'active' : ''}`}
            onClick={handleInfo}
            aria-label="Show AI summary"
            title="AI Summary"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z"/>
            </svg>
          </button>

          {/* Favorite Button */}
          {onToggleFavorite && (
            <FavoriteButton
              isFavorite={isFavorite}
              onToggle={onToggleFavorite}
              size="small"
            />
          )}
        </div>
      </div>

      {/* Play Overlay */}
      <div className="card-play-overlay">
        {isLoading ? (
          <div className="card-loading" />
        ) : isPlaying ? (
          <div className="card-playing-indicator">
            <span className="playing-bar" />
            <span className="playing-bar" />
            <span className="playing-bar" />
          </div>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </div>
    </div>
  )
}
