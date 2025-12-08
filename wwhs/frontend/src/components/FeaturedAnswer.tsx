import { useState, useRef, useEffect } from 'react'
import { type SearchResult, getAudioUrl } from '../api'
import { FavoriteButton } from './FavoriteButton'
import './FeaturedAnswer.css'

interface FeaturedAnswerProps {
  result: SearchResult
  answer: string | null
  isFavorite?: boolean
  onToggleFavorite?: () => void
}

export default function FeaturedAnswer({ result, answer, isFavorite = false, onToggleFavorite }: FeaturedAnswerProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [audioUrl, setAudioUrl] = useState<string | undefined>(result.audio_url)
  const audioRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    // Reset state when result changes
    setIsPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setIsLoading(false)
    setAudioUrl(result.audio_url)
  }, [result])

  const handlePlayPause = async () => {
    if (!audioRef.current) return

    if (isPlaying) {
      audioRef.current.pause()
    } else {
      setIsLoading(true)
      try {
        if (!audioUrl && result.file) {
          const url = await getAudioUrl(result.file)
          setAudioUrl(url)

          if (audioRef.current) {
            audioRef.current.src = url
            // Wait for the audio to be ready before seeking
            await new Promise((resolve) => {
              const onCanPlay = () => {
                audioRef.current?.removeEventListener('canplay', onCanPlay)
                resolve(true)
              }
              audioRef.current?.addEventListener('canplay', onCanPlay)
            })
          }
        }

        if (audioRef.current) {
          // Check if we need to seek (initial play)
          if (audioRef.current.currentTime === 0 && result.start_seconds) {
            audioRef.current.currentTime = result.start_seconds
          }
          await audioRef.current.play()
        }
      } catch (error) {
        console.error("Playback failed", error)
        setIsLoading(false)
      }
    }
  }

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime)
    }
  }

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration)
      setIsLoading(false)
    }
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    if (audioRef.current) {
      audioRef.current.currentTime = time
      setCurrentTime(time)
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
          <audio
            ref={audioRef}
            src={audioUrl}
            onPlay={() => { setIsPlaying(true); setIsLoading(false); }}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={handleLoadedMetadata}
            onEnded={() => setIsPlaying(false)}
            preload="metadata"
          />

          <button
            className={`play-button ${isPlaying ? 'playing' : ''}`}
            onClick={handlePlayPause}
            disabled={isLoading && !isPlaying} // Only disable if loading and not playing (initial load)
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoading ? (
              <div className="button-loading" style={{ width: 24, height: 24, borderTopColor: 'var(--accent)' }} />
            ) : isPlaying ? (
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

          <div className="player-content">
            {/* Visualizer when playing */}
            <div className={`visualizer ${isPlaying ? 'active' : ''}`}>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
            </div>

            <div className="player-track">
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={handleSeek}
                className="player-slider"
              />
              <div
                className="player-progress"
                style={{ width: `${(currentTime / (duration || 1)) * 100}%` }}
              />
            </div>
            <div className="player-time">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}
