import { useState, useRef, useEffect } from 'react'
import type { SearchResult } from '../api'
import './FeaturedAnswer.css'

interface FeaturedAnswerProps {
  result: SearchResult
}

export default function FeaturedAnswer({ result }: FeaturedAnswerProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const audioRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    // Reset state when result changes
    setIsPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setIsLoading(false)
  }, [result])

  const handlePlayPause = () => {
    if (!audioRef.current || !result.audio_url) return

    if (isPlaying) {
      audioRef.current.pause()
    } else {
      setIsLoading(true)
      audioRef.current.currentTime = result.start_seconds
      audioRef.current.play().catch(() => setIsLoading(false))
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
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const seriesName = result.series || result.file.replace(/\.[^/.]+$/, '').replace(/_/g, ' ')

  return (
    <article className="featured-answer">
      <div className="answer-frame">
        <div className="frame-corner top-left" />
        <div className="frame-corner top-right" />
        <div className="frame-corner bottom-left" />
        <div className="frame-corner bottom-right" />

        <div className="answer-content">
          <div className="answer-badge">Featured Answer</div>

          <blockquote className="answer-text">
            "{result.text}"
          </blockquote>

          <div className="answer-source">
            <span className="source-series">{seriesName}</span>
            <span className="source-time">at {result.start_time}</span>
          </div>

          {result.audio_url && (
            <div className="audio-player">
              <audio
                ref={audioRef}
                src={result.audio_url}
                onPlay={() => { setIsPlaying(true); setIsLoading(false); }}
                onPause={() => setIsPlaying(false)}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
                preload="metadata"
              />

              <button
                className={`play-button ${isPlaying ? 'playing' : ''} ${isLoading ? 'loading' : ''}`}
                onClick={handlePlayPause}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isLoading ? (
                  <span className="play-loading" />
                ) : isPlaying ? (
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" />
                    <rect x="14" y="4" width="4" height="16" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5,3 19,12 5,21" />
                  </svg>
                )}
              </button>

              <div className="player-track">
                <input
                  type="range"
                  className="player-slider"
                  min="0"
                  max={duration || 100}
                  value={currentTime}
                  onChange={handleSeek}
                  disabled={!duration}
                />
                <div
                  className="player-progress"
                  style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
                />
              </div>

              <div className="player-time">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="waveform-decoration">
        {[...Array(12)].map((_, i) => (
          <span key={i} className="wave-bar" style={{ animationDelay: `${i * 0.1}s` }} />
        ))}
      </div>
    </article>
  )
}
