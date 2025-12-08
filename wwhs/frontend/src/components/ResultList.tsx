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
  return (
    <div className="result-list">
      <h3 className="result-list-title">More Results</h3>
      <div className="results-grid">
        {results.map((result, index) => (
          <ResultCard
            key={`${result.file}-${index}`}
            result={result}
            isFavorite={isFavorite?.(result.file, result.start_seconds) ?? false}
            onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(result) : undefined}
          />
        ))}
      </div>
    </div>
  )
}

interface ResultCardProps {
  result: SearchResult
  isFavorite: boolean
  onToggleFavorite?: () => void
}

function ResultCard({ result, isFavorite, onToggleFavorite }: ResultCardProps) {
  const [isLoading, setIsLoading] = useState(false)
  const { isPlaying, play, pause } = useAudio()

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

  return (
    <div className="result-card" onClick={handlePlay}> {/* Make whole card clickable */}
      <button
        className={`card-play-button ${playing ? 'playing' : ''}`}
        aria-label={playing ? "Pause" : "Play"}
      // No onClick here, letting the parent div handle it for bigger touch target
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
        <p className="card-text">"{result.text}"</p>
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
      </div>
    </div>
  )
}
