import { useState } from 'react'
import { type SearchResult, getAudioUrl } from '../api'
import { FavoriteButton } from './FavoriteButton'
import { useAudio } from '../hooks/useAudio'
import './FeaturedAnswer.css'

interface FeaturedAnswerProps {
  result: SearchResult
  answer: string | null
  isFavorite?: boolean
  onToggleFavorite?: () => void
}

export default function FeaturedAnswer({ result, answer, isFavorite = false, onToggleFavorite }: FeaturedAnswerProps) {
  const [isLoading, setIsLoading] = useState(false)
  const { isPlaying, play, pause, skip, cycleSpeed, playbackRate } = useAudio()

  const audioId = `featured-${result.file}-${result.start_seconds}`
  const playing = isPlaying(audioId)

  const handlePlayPause = async () => {
    if (playing) {
      pause()
    } else {
      setIsLoading(true)
      try {
        const url = result.audio_url || await getAudioUrl(result.file)
        await play(audioId, url, result.start_seconds)
      } catch (error) {
        console.error("Playback failed", error)
      } finally {
        setIsLoading(false)
      }
    }
  }

  const formatTime = (seconds: number): string => {
    if (!seconds && seconds !== 0) return "0:00"
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const seriesName = result.series || result.file.replace(/\.[^/.]+$/, '').replace(/_/g, ' ')

  return (
    <article className="featured-answer">
      <div className="answer-frame">
        <div className="answer-header">
          <div className="answer-badge">Featured Answer</div>
          {onToggleFavorite && (
            <FavoriteButton isFavorite={isFavorite} onToggle={onToggleFavorite} />
          )}
        </div>

        <blockquote className="answer-text">
          {answer || `"${result.text}"`}
        </blockquote>

        <div className="answer-source">
          <span className="source-series">{seriesName}</span>
          <span className="source-time">at {result.start_time}</span>
        </div>

        <div className="audio-player">
          {/* Skip Back Button */}
          <button
            className="skip-button"
            onClick={() => skip(-10)}
            disabled={!playing}
            aria-label="Skip back 10 seconds"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
              <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
              <text x="12" y="15" fontSize="7" textAnchor="middle" fill="currentColor">10</text>
            </svg>
          </button>

          <button
            className={`play-button ${playing ? 'playing' : ''}`}
            onClick={handlePlayPause}
            disabled={isLoading}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <div className="button-loading" style={{ width: 24, height: 24, borderTopColor: 'var(--accent)' }} />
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

          {/* Skip Forward Button */}
          <button
            className="skip-button"
            onClick={() => skip(30)}
            disabled={!playing}
            aria-label="Skip forward 30 seconds"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
              <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
              <text x="12" y="15" fontSize="7" textAnchor="middle" fill="currentColor">30</text>
            </svg>
          </button>

          <div className="player-content">
            {/* Visualizer when playing */}
            <div className={`visualizer ${playing ? 'active' : ''}`}>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
            </div>

            <div className="player-info">
              <span className="player-status">{playing ? 'Now Playing' : 'Click to play'}</span>
              <span className="player-start">Starting at {formatTime(result.start_seconds)}</span>
            </div>
          </div>

          {/* Speed Control Button */}
          <button
            className="speed-button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </article>
  )
}
