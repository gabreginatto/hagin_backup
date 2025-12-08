import { useState } from 'react'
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
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null)
  const [summaries, setSummaries] = useState<Record<string, string>>({})
  const [loadingSummary, setLoadingSummary] = useState<string | null>(null)

  const visibleResults = results.slice(0, visibleCount)
  const hasMore = results.length > visibleCount

  const handleCardExpand = async (cardId: string, result: SearchResult) => {
    // If already expanded, collapse
    if (expandedCardId === cardId) {
      setExpandedCardId(null)
      return
    }

    // Expand the card
    setExpandedCardId(cardId)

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

  return (
    <div className="result-list">
      <h3 className="result-list-title">Results</h3>
      <div className="results-grid">
        {visibleResults.map((result, index) => {
          const cardId = `${result.file}-${result.start_seconds}`
          return (
            <ResultCard
              key={`${cardId}-${index}`}
              result={result}
              isFavorite={isFavorite?.(result.file, result.start_seconds) ?? false}
              onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(result) : undefined}
              isExpanded={expandedCardId === cardId}
              onExpand={() => handleCardExpand(cardId, result)}
              summary={summaries[cardId]}
              loadingSummary={loadingSummary === cardId}
            />
          )
        })}
      </div>
      {hasMore && (
        <button
          className="show-more-btn"
          onClick={() => setVisibleCount(20)}
        >
          Show More Results ({results.length - visibleCount} more)
        </button>
      )}
    </div>
  )
}

interface ResultCardProps {
  result: SearchResult
  isFavorite: boolean
  onToggleFavorite?: () => void
  isExpanded: boolean
  onExpand: () => void
  summary?: string
  loadingSummary: boolean
}

function ResultCard({ result, isFavorite, onToggleFavorite, isExpanded, onExpand, summary, loadingSummary }: ResultCardProps) {
  const [isLoading, setIsLoading] = useState(false)
  const { isPlaying, play, pause, skip, cycleSpeed, playbackRate, currentTime } = useAudio()

  const audioId = `result-${result.file}-${result.start_seconds}`
  const playing = isPlaying(audioId)

  const handlePlay = async (e: React.MouseEvent) => {
    e.stopPropagation()

    if (playing) {
      pause()
      return
    }

    setIsLoading(true)
    try {
      const url = await getAudioUrl(result.file)
      await play(audioId, url, result.start_seconds)
    } catch (err) {
      console.error('Failed to play result:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSkip = (e: React.MouseEvent, seconds: number) => {
    e.stopPropagation()
    skip(seconds)
  }

  const handleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation()
    cycleSpeed()
  }

  const handleCardClick = () => {
    onExpand()
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Clean series name (scraped filenames often have underscores)
  const seriesName = result.file
    .replace('.mp3', '')
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

  const showAdvancedControls = isExpanded || playing

  return (
    <div className={`result-card ${isExpanded ? 'expanded' : ''}`} onClick={handleCardClick}>
      <button
        className={`card-play-button ${playing ? 'playing' : ''}`}
        aria-label={playing ? "Pause" : "Play"}
        onClick={handlePlay}
      >
        {isLoading ? (
          <div className="card-loading" />
        ) : playing ? (
          <svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>
        ) : (
          <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
        )}
      </button>

      <div className="card-content">
        <p className={`card-text ${isExpanded ? 'expanded' : ''}`}>"{result.text}"</p>
        <div className="card-meta">
          <span className="meta-series">{seriesName}</span>
          <span className="meta-time">{formatTime(result.start_seconds)}</span>
          {onToggleFavorite && (
            <FavoriteButton
              isFavorite={isFavorite}
              onToggle={onToggleFavorite}
              size="small"
            />
          )}
        </div>

        {/* Sleek Voice Note Audio Player */}
        {showAdvancedControls && (
          <div className="audio-player-sleek">
            {/* Skip Back 30s */}
            <button
              className="sleek-skip-btn"
              onClick={(e) => handleSkip(e, -30)}
              disabled={!playing}
              aria-label="Skip back 30 seconds"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
                <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
              </svg>
              <span>30</span>
            </button>

            {/* Play/Pause Button */}
            <button
              className={`sleek-play-btn ${playing ? 'playing' : ''}`}
              onClick={handlePlay}
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <div className="sleek-loading" />
              ) : playing ? (
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>

            {/* Skip Forward 30s */}
            <button
              className="sleek-skip-btn"
              onClick={(e) => handleSkip(e, 30)}
              disabled={!playing}
              aria-label="Skip forward 30 seconds"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
                <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
              </svg>
              <span>30</span>
            </button>

            {/* Waveform Visualizer - Hero Element */}
            <div className={`sleek-visualizer ${playing ? 'active' : ''}`}>
              <div className="bar" style={{ height: '35%' }}></div>
              <div className="bar" style={{ height: '55%' }}></div>
              <div className="bar" style={{ height: '75%' }}></div>
              <div className="bar" style={{ height: '45%' }}></div>
              <div className="bar" style={{ height: '90%' }}></div>
              <div className="bar" style={{ height: '60%' }}></div>
              <div className="bar" style={{ height: '80%' }}></div>
              <div className="bar" style={{ height: '50%' }}></div>
              <div className="bar" style={{ height: '95%' }}></div>
              <div className="bar" style={{ height: '65%' }}></div>
              <div className="bar" style={{ height: '85%' }}></div>
              <div className="bar" style={{ height: '40%' }}></div>
              <div className="bar" style={{ height: '70%' }}></div>
              <div className="bar" style={{ height: '55%' }}></div>
              <div className="bar" style={{ height: '30%' }}></div>
            </div>

            {/* Timer */}
            <span className="sleek-time">{formatTime(playing ? currentTime : result.start_seconds)}</span>

            {/* Speed Control */}
            <button
              className="sleek-speed-btn"
              onClick={handleSpeed}
              aria-label={`Playback speed ${playbackRate}x`}
            >
              {playbackRate}x
            </button>
          </div>
        )}

        {/* Summary Section */}
        {isExpanded && (
          <div className="card-summary">
            {loadingSummary ? (
              <div className="summary-loading">
                <div className="summary-shimmer" />
                <div className="summary-shimmer short" />
              </div>
            ) : summary ? (
              <div className="summary-content">
                <span className="summary-label">AI Summary</span>
                <p className="summary-text">{summary}</p>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Expand indicator - hidden when player is showing */}
      {!showAdvancedControls && (
        <div className={`expand-indicator ${isExpanded ? 'expanded' : ''}`}>
          <svg viewBox="0 0 24 24" width="16" height="16">
            <path d="M7 10l5 5 5-5z" fill="currentColor"/>
          </svg>
        </div>
      )}
    </div>
  )
}
