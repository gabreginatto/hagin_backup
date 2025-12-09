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
    cycleSpeed,
    playbackRate,
    currentTime,
    duration,
    currentTrackFile
  } = useAudio()

  // Don't render if nothing is playing
  if (!currentPlayingId) return null

  // Extract display name from file path
  const displayName = currentTrackFile
    ? currentTrackFile.replace(/\.mp3$/i, '').split('/').pop() || 'Unknown Track'
    : 'Playing...'

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0

  const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const percentage = clickX / rect.width
    const newTime = percentage * duration
    seek(newTime)
  }

  return (
    <div className="docked-player">
      {/* Left: Play/Pause Button */}
      <button
        className="player-play-btn"
        onClick={() => isCurrentlyPlaying ? pause() : resume()}
        aria-label={isCurrentlyPlaying ? 'Pause' : 'Play'}
      >
        {isCurrentlyPlaying ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z"/>
          </svg>
        )}
      </button>

      {/* Center: Waveform/Progress Area */}
      <div className="player-center">
        {/* Track title - small */}
        <span className="player-title" title={displayName}>
          {displayName}
        </span>

        {/* Waveform Progress Bar */}
        <div className="player-waveform" onClick={handleProgressClick}>
          {/* Background bars (static) */}
          <div className="waveform-bars">
            {Array.from({ length: 40 }).map((_, i) => {
              const barProgress = ((i + 1) / 40) * 100
              const isActive = barProgress <= progress
              // Create varied heights for visual interest
              const heights = [0.3, 0.5, 0.8, 1, 0.9, 0.6, 0.7, 1, 0.5, 0.4]
              const height = heights[i % heights.length]
              return (
                <div
                  key={i}
                  className={`waveform-bar ${isActive ? 'active' : ''} ${isCurrentlyPlaying && isActive ? 'playing' : ''}`}
                  style={{ '--bar-height': height } as React.CSSProperties}
                />
              )
            })}
          </div>

          {/* Time display */}
          <div className="player-time">
            {formatTime(currentTime)} / {formatTime(duration)}
          </div>
        </div>
      </div>

      {/* Right: Speed + Skip + Close */}
      <div className="player-controls">
        <button
          className="player-skip-btn"
          onClick={() => skip(-10)}
          aria-label="Skip back 10s"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
          </svg>
        </button>

        <button
          className="player-skip-btn"
          onClick={() => skip(10)}
          aria-label="Skip forward 10s"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
          </svg>
        </button>

        <button
          className="player-speed-btn"
          onClick={cycleSpeed}
          aria-label="Playback speed"
        >
          {playbackRate}x
        </button>

        <button
          className="player-close-btn"
          onClick={stop}
          aria-label="Stop"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
          </svg>
        </button>
      </div>
    </div>
  )
}
