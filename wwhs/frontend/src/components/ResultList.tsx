import { useState } from 'react'
import './ResultList.css'
import { getAudioUrl, type SearchResult } from '../api'
import { FavoriteButton } from './FavoriteButton'
import { useAudio } from '../hooks/useAudio'

interface ResultListProps {
  results: SearchResult[]
  isFavorite?: (file: string, startSeconds: number) => boolean
  onToggleFavorite?: (result: SearchResult) => void
}

export default function ResultList({ results, isFavorite, onToggleFavorite }: ResultListProps) {
  const [visibleCount, setVisibleCount] = useState(5)
  const [expandedResult, setExpandedResult] = useState<{ result: SearchResult; index: number } | null>(null)
  const { play, isPlaying } = useAudio()

  const visibleResults = results.slice(0, visibleCount)
  const hasMore = results.length > visibleCount

  const handleLoadMore = () => {
    setVisibleCount(prev => prev + 5)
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

  const handleExpand = (result: SearchResult, index: number) => {
    setExpandedResult({ result, index })
  }

  const handleClosePopup = () => {
    setExpandedResult(null)
  }

  return (
    <div className="result-list">
      <h3 className="result-list-title">Results</h3>

      {/* Vertical Feed */}
      <div className="results-feed">
        {visibleResults.map((result, index) => {
          const audioId = `result-${result.file}-${result.start_seconds}`
          const playing = isPlaying(audioId)

          return (
            <ResultCard
              key={`${result.file}-${result.start_seconds}-${index}`}
              result={result}
              sourceIndex={index + 1}
              isPlaying={playing}
              isFavorite={isFavorite?.(result.file, result.start_seconds) ?? false}
              onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(result) : undefined}
              onPlay={() => handleCardPlay(result)}
              onExpand={() => handleExpand(result, index + 1)}
            />
          )
        })}
        {/* Load More button */}
        {hasMore && (
          <button className="load-more-btn" onClick={handleLoadMore}>
            Load More
          </button>
        )}
      </div>

      {/* Detail Popup Modal */}
      {expandedResult && (
        <DetailPopup
          result={expandedResult.result}
          sourceIndex={expandedResult.index}
          onClose={handleClosePopup}
          onPlay={() => handleCardPlay(expandedResult.result)}
          isPlaying={isPlaying(`result-${expandedResult.result.file}-${expandedResult.result.start_seconds}`)}
          isFavorite={isFavorite?.(expandedResult.result.file, expandedResult.result.start_seconds) ?? false}
          onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(expandedResult.result) : undefined}
        />
      )}
    </div>
  )
}

interface ResultCardProps {
  result: SearchResult
  sourceIndex: number
  isPlaying: boolean
  isFavorite: boolean
  onToggleFavorite?: () => void
  onPlay: () => void
  onExpand: () => void
}

function ResultCard({
  result,
  sourceIndex,
  isPlaying,
  isFavorite,
  onToggleFavorite,
  onPlay,
  onExpand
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

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Clean series name - extract meaningful title
  const seriesName = result.series || (result.file || '')
    .replace('.mp3', '')
    .replace(/Kenneth E Hagin - /gi, '')
    .replace(/ - \d+/g, '') || 'Teaching'

  return (
    <div
      className={`feed-card ${isPlaying ? 'playing' : ''}`}
      onClick={onExpand}
    >
      {/* Header Row */}
      <div className="feed-card-header">
        <span className="clip-badge">Clip {sourceIndex}</span>
        <span className="card-meta">Kenneth E. Hagin</span>
      </div>

      {/* Title */}
      <h3 className="feed-card-title">{seriesName}</h3>

      {/* Summary Preview - 2 lines */}
      <p className="feed-card-summary">
        {result.summary || result.text?.slice(0, 200) || ''}
      </p>

      {/* Footer */}
      <div className="feed-card-footer">
        <span className="card-time">{formatTime(result.start_seconds || 0)}</span>
        <div className="card-actions">
          {/* Favorite Button */}
          {onToggleFavorite && (
            <FavoriteButton
              isFavorite={isFavorite}
              onToggle={onToggleFavorite}
              size="small"
            />
          )}

          {/* Play Button */}
          <button
            className={`play-btn ${isPlaying ? 'playing' : ''}`}
            onClick={handlePlay}
            aria-label={isPlaying ? 'Playing' : 'Play clip'}
          >
            {isLoading ? (
              <div className="btn-loading" />
            ) : isPlaying ? (
              <div className="btn-playing-indicator">
                <span className="playing-bar" />
                <span className="playing-bar" />
                <span className="playing-bar" />
              </div>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

/* Detail Popup Modal */
interface DetailPopupProps {
  result: SearchResult
  sourceIndex: number
  onClose: () => void
  onPlay: () => void
  isPlaying: boolean
  isFavorite: boolean
  onToggleFavorite?: () => void
}

function DetailPopup({
  result,
  sourceIndex,
  onClose,
  onPlay,
  isPlaying,
  isFavorite,
  onToggleFavorite
}: DetailPopupProps) {
  const [isLoading, setIsLoading] = useState(false)

  const handlePlay = async () => {
    if (isPlaying) return

    setIsLoading(true)
    try {
      await onPlay()
    } finally {
      setIsLoading(false)
    }
  }

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Clean series name
  const seriesName = result.series || (result.file || '')
    .replace('.mp3', '')
    .replace(/Kenneth E Hagin - /gi, '')
    .replace(/ - \d+/g, '') || 'Teaching'

  // Get topic tag if available
  const topicTag = result.parent_topics?.[0]

  return (
    <div className="popup-backdrop" onClick={handleBackdropClick}>
      <div className="detail-popup" onClick={(e) => e.stopPropagation()}>
        {/* Action Buttons - Top Right */}
        <div className="popup-actions">
          {onToggleFavorite && (
            <button
              className={`popup-action-btn ${isFavorite ? 'favorite-active' : ''}`}
              onClick={onToggleFavorite}
              aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </button>
          )}
          <button className="popup-close" onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          </button>
        </div>

        {/* Header Badges */}
        <div className="popup-header">
          <span className="clip-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: 4 }}>
              <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>
            </svg>
            Clip {sourceIndex}
          </span>
          {topicTag && (
            <span className="popup-topic-tag">#{topicTag.toLowerCase()}</span>
          )}
        </div>

        {/* Title */}
        <h2 className="popup-title">{seriesName}</h2>

        {/* Subtitle with timestamp */}
        <p className="popup-subtitle">
          Kenneth E. Hagin • <span className="popup-duration">{formatTime(result.start_seconds || 0)}</span>
        </p>

        {/* Full Summary */}
        <div className="popup-summary">
          <p>{result.summary || result.text || ''}</p>
        </div>

        {/* Full Width Play Button */}
        <button
          className={`popup-play-btn ${isPlaying ? 'playing' : ''}`}
          onClick={handlePlay}
        >
          {isLoading ? (
            <div className="btn-loading" />
          ) : isPlaying ? (
            <>
              <div className="btn-playing-indicator">
                <span className="playing-bar" />
                <span className="playing-bar" />
                <span className="playing-bar" />
              </div>
              <span>Playing</span>
            </>
          ) : (
            <>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>Play Clip</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
