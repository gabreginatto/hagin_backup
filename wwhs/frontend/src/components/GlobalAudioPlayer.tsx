import { useRef, useCallback } from 'react'
import { useAudio } from '../hooks/useAudio'
import './GlobalAudioPlayer.css'

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function GlobalAudioPlayer() {
  const {
    currentPlayingId,
    isCurrentlyPlaying,
    pause,
    resume,
    stop,
    skip,
    seek,
    currentTime,
    duration,
    currentTrackFile
  } = useAudio()

  const progressRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)

  // Calculate position from event (mouse or touch)
  const getPositionFromEvent = useCallback((e: React.MouseEvent | React.TouchEvent | TouchEvent | MouseEvent) => {
    if (!progressRef.current || !duration) return null
    const rect = progressRef.current.getBoundingClientRect()
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? (e as TouchEvent).changedTouches?.[0]?.clientX : (e as MouseEvent).clientX
    if (clientX === undefined) return null
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width))
    const percentage = x / rect.width
    return percentage * duration
  }, [duration])

  // Handle click/tap on progress bar
  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) return
    const newTime = getPositionFromEvent(e)
    if (newTime !== null) seek(newTime)
  }

  // Handle touch start for dragging
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    isDraggingRef.current = true
    const newTime = getPositionFromEvent(e)
    if (newTime !== null) seek(newTime)

    const handleTouchMove = (moveEvent: TouchEvent) => {
      const time = getPositionFromEvent(moveEvent)
      if (time !== null) seek(time)
    }

    const handleTouchEnd = () => {
      isDraggingRef.current = false
      document.removeEventListener('touchmove', handleTouchMove)
      document.removeEventListener('touchend', handleTouchEnd)
    }

    document.addEventListener('touchmove', handleTouchMove, { passive: true })
    document.addEventListener('touchend', handleTouchEnd)
  }, [getPositionFromEvent, seek])

  // Handle mouse down for dragging (desktop)
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDraggingRef.current = true
    const newTime = getPositionFromEvent(e)
    if (newTime !== null) seek(newTime)

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const time = getPositionFromEvent(moveEvent)
      if (time !== null) seek(time)
    }

    const handleMouseUp = () => {
      isDraggingRef.current = false
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [getPositionFromEvent, seek])

  // Don't render if nothing is playing
  if (!currentPlayingId) return null

  // Extract display name from file path
  const displayName = currentTrackFile
    ? currentTrackFile.replace(/\.mp3$/i, '').split('/').pop() || 'Unknown Track'
    : 'Playing...'

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  return (
    <div className="mini-player-wrapper">
      <div className="mini-player">
        {/* Progress Bar at bottom - with touch/drag support */}
        <div
          ref={progressRef}
          className="mini-player-progress"
          onClick={handleProgressClick}
          onTouchStart={handleTouchStart}
          onMouseDown={handleMouseDown}
        >
          <div
            className="mini-player-progress-fill"
            style={{ width: `${progress}%` }}
          />
          {/* Scrubber handle */}
          <div
            className="mini-player-scrubber"
            style={{ left: `${progress}%` }}
          />
        </div>

        {/* Album Art / Visual */}
        <div className="mini-player-art">
          <HeadphonesIcon />
        </div>

        {/* Track Info */}
        <div className="mini-player-info">
          <p className="mini-player-title">{displayName}</p>
          <p className="mini-player-subtitle">
            Kenneth E. Hagin • {formatTime(currentTime)} / {formatTime(duration)}
          </p>
        </div>

        {/* Controls */}
        <div className="mini-player-controls">
          {/* Skip Back */}
          <button
            className="mini-player-skip"
            onClick={() => skip(-10)}
            aria-label="Skip back 10s"
          >
            <SkipBackIcon />
          </button>

          {/* Skip Forward */}
          <button
            className="mini-player-skip"
            onClick={() => skip(10)}
            aria-label="Skip forward 10s"
          >
            <SkipForwardIcon />
          </button>

          {/* Play/Pause - Primary Button */}
          <button
            className="mini-player-play"
            onClick={() => isCurrentlyPlaying ? pause() : resume()}
            aria-label={isCurrentlyPlaying ? 'Pause' : 'Play'}
          >
            {isCurrentlyPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>

          {/* Close Button */}
          <button
            className="mini-player-close"
            onClick={stop}
            aria-label="Stop"
          >
            <CloseIcon />
          </button>
        </div>
      </div>
    </div>
  )
}

// --- ICONS ---

function HeadphonesIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z" />
    </svg>
  )
}

function SkipBackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
      <text x="12" y="14.5" textAnchor="middle" fontSize="7" fontWeight="bold" fill="currentColor">10</text>
    </svg>
  )
}

function SkipForwardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
      <text x="12" y="14.5" textAnchor="middle" fontSize="7" fontWeight="bold" fill="currentColor">10</text>
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
    </svg>
  )
}
