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
    <div className={`global-player ${!isCurrentlyPlaying ? 'paused' : ''}`}>
      {/* Full-width progress bar at top */}
      <div
        className="global-player-progress"
        onClick={handleProgressClick}
      >
        <div
          className="global-player-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Main content area */}
      <div className="global-player-content">
        {/* Left: Artwork + Track Info */}
        <div className="global-player-left">
          <div className="global-player-artwork">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" opacity="0.6">
              <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>
            </svg>
          </div>
          <div className="global-player-info">
            <span className="global-player-track" title={displayName}>
              {displayName}
            </span>
            <span className="global-player-time">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* Center: Playback Controls */}
        <div className="global-player-center">
          {/* Skip Back */}
          <button
            className="global-player-btn global-player-skip"
            onClick={() => skip(-10)}
            title="Skip back 10s"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
            </svg>
          </button>

          {/* Play/Pause - Prominent */}
          <button
            className="global-player-btn global-player-play"
            onClick={() => isCurrentlyPlaying ? pause() : resume()}
          >
            {isCurrentlyPlaying ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z"/>
              </svg>
            )}
          </button>

          {/* Skip Forward */}
          <button
            className="global-player-btn global-player-skip"
            onClick={() => skip(10)}
            title="Skip forward 10s"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
            </svg>
          </button>

          {/* Visualizer bars */}
          {isCurrentlyPlaying && (
            <div className="global-player-visualizer">
              <span className="visualizer-bar"></span>
              <span className="visualizer-bar"></span>
              <span className="visualizer-bar"></span>
              <span className="visualizer-bar"></span>
              <span className="visualizer-bar"></span>
            </div>
          )}
        </div>

        {/* Right: Speed + Close */}
        <div className="global-player-right">
          <button
            className="global-player-btn global-player-speed"
            onClick={cycleSpeed}
            title="Playback speed"
          >
            {playbackRate}x
          </button>
          <button
            className="global-player-btn global-player-close"
            onClick={stop}
            title="Stop"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}
