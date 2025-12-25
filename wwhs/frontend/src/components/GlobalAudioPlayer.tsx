import { useState, useRef, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useAudio } from '../hooks/useAudio'
import { useFavorites } from '../hooks/useFavorites'
import { useOfflineStorage } from '../hooks/useOfflineStorage'
import { transcriptApi, type TranscriptSegment, getAudioUrl } from '../api'
import { shareContent, type ShareData } from '../utils/share'
import './GlobalAudioPlayer.css'

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

// Cache for transcripts
const transcriptCache: Record<string, TranscriptSegment[]> = {}

type PlayerTheme = 'blue' | 'emerald'

interface GlobalAudioPlayerProps {
  theme?: PlayerTheme
  forceExpanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
}

export function GlobalAudioPlayer({ theme = 'blue', forceExpanded, onExpandedChange }: GlobalAudioPlayerProps) {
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
    currentTrackFile,
    currentTrackStartTime
  } = useAudio()

  const { addFavorite, removeFavorite, isFavorite, isSermonFavorite } = useFavorites()
  const { downloadSermon, isDownloaded, removeDownload, downloadProgress, isDownloading } = useOfflineStorage()

  const [isExpanded, setIsExpanded] = useState(false)
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([])
  const [loadingTranscript, setLoadingTranscript] = useState(false)
  const [currentSegmentIndex, setCurrentSegmentIndex] = useState(0)
  const [shareToast, setShareToast] = useState<string | null>(null)
  const [downloadToast, setDownloadToast] = useState<string | null>(null)

  const progressRef = useRef<HTMLDivElement>(null)
  const transcriptRef = useRef<HTMLDivElement>(null)
  const isDraggingRef = useRef(false)

  // Handle forceExpanded prop
  useEffect(() => {
    if (forceExpanded !== undefined) {
      setIsExpanded(forceExpanded)
    }
  }, [forceExpanded])

  // Notify parent of expansion changes
  const handleSetExpanded = useCallback((expanded: boolean) => {
    setIsExpanded(expanded)
    onExpandedChange?.(expanded)
  }, [onExpandedChange])

  // Fetch transcript when track changes or player expands
  useEffect(() => {
    if (!currentTrackFile) {
      setTranscript([])
      return
    }

    // Check cache first
    if (transcriptCache[currentTrackFile]) {
      setTranscript(transcriptCache[currentTrackFile])
      return
    }

    // Only fetch when expanded to save API calls
    if (!isExpanded) return

    setLoadingTranscript(true)
    transcriptApi(currentTrackFile)
      .then(response => {
        transcriptCache[currentTrackFile] = response.segments
        setTranscript(response.segments)
      })
      .catch(err => {
        console.error('Failed to fetch transcript:', err)
        setTranscript([])
      })
      .finally(() => {
        setLoadingTranscript(false)
      })
  }, [currentTrackFile, isExpanded])

  // Find current segment based on playback time
  useEffect(() => {
    if (transcript.length === 0) return

    let index = 0
    for (let i = 0; i < transcript.length; i++) {
      if (transcript[i].start_seconds <= currentTime) {
        index = i
      } else {
        break
      }
    }
    setCurrentSegmentIndex(index)
  }, [currentTime, transcript])

  // Smooth scroll to keep current segment at top of view
  useEffect(() => {
    if (!transcriptRef.current || transcript.length === 0 || !isExpanded) return

    const container = transcriptRef.current
    const currentEl = container.querySelector(`[data-segment-index="${currentSegmentIndex}"]`) as HTMLElement

    if (currentEl) {
      // Align segment start with top of visible area (with small padding)
      const scrollTarget = currentEl.offsetTop - 60 // 60px accounts for fade area padding

      container.scrollTo({
        top: Math.max(0, scrollTarget),
        behavior: 'smooth'
      })
    }
  }, [currentSegmentIndex, transcript, isExpanded])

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

  // Determine if this is a sermon (from library) or an excerpt
  const isSermon = currentPlayingId?.startsWith('library-')

  // Check if current track is favorited
  const isCurrentFavorited = currentTrackFile
    ? isSermon
      ? isSermonFavorite(currentTrackFile)
      : isFavorite(currentTrackFile, currentTrackStartTime)
    : false

  // Format start time for excerpt favorites
  const formatStartTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Toggle favorite
  const handleToggleFavorite = () => {
    if (!currentTrackFile) return

    if (isCurrentFavorited) {
      // Remove favorite
      const id = isSermon
        ? `sermon_${currentTrackFile}`
        : `${currentTrackFile}_${currentTrackStartTime}`
      removeFavorite(id)
    } else {
      // Add favorite
      if (isSermon) {
        addFavorite({
          type: 'sermon',
          text: displayName,
          file: currentTrackFile,
          start_time: '00:00',
          start_seconds: 0,
          series: displayName
        })
      } else {
        addFavorite({
          type: 'excerpt',
          text: displayName,
          file: currentTrackFile,
          start_time: formatStartTime(currentTrackStartTime),
          start_seconds: currentTrackStartTime,
          series: displayName
        })
      }
    }
  }

  // Handle share
  const handleShare = async () => {
    if (!currentTrackFile) return

    const shareData: ShareData = {
      type: isSermon ? 'sermon' : 'excerpt',
      file: currentTrackFile,
      startSeconds: isSermon ? undefined : currentTrackStartTime,
      title: displayName
    }

    const result = await shareContent(shareData)
    if (result.success) {
      setShareToast(result.method === 'clipboard' ? 'Link copied!' : 'Shared!')
      setTimeout(() => setShareToast(null), 2000)
    }
  }

  // Check if current sermon is downloaded
  const isCurrentDownloaded = currentTrackFile ? isDownloaded(currentTrackFile) : false

  // Handle download for offline
  const handleDownload = async () => {
    if (!currentTrackFile) return

    if (isCurrentDownloaded) {
      // Already downloaded - confirm and remove
      if (window.confirm('Remove this sermon from offline storage?')) {
        const success = await removeDownload(currentTrackFile)
        if (success) {
          setDownloadToast('Removed from offline')
          setTimeout(() => setDownloadToast(null), 2000)
        }
      }
    } else {
      // Download the sermon
      setDownloadToast('Downloading...')
      try {
        const url = await getAudioUrl(currentTrackFile)
        const success = await downloadSermon(currentTrackFile, url, {
          title: displayName,
          series: displayName
        })
        if (success) {
          // Auto-add to favorites as sermon
          if (!isSermonFavorite(currentTrackFile)) {
            addFavorite({
              type: 'sermon',
              text: displayName,
              file: currentTrackFile,
              start_time: '00:00',
              start_seconds: 0,
              series: displayName
            })
          }
          setDownloadToast('Downloaded for offline!')
          setTimeout(() => setDownloadToast(null), 2000)
        } else {
          setDownloadToast('Download failed')
          setTimeout(() => setDownloadToast(null), 2000)
        }
      } catch (err) {
        console.error('Download error:', err)
        setDownloadToast('Download failed')
        setTimeout(() => setDownloadToast(null), 2000)
      }
    }
  }

  // Expanded Full-Screen Player (rendered via portal to escape parent constraints)
  if (isExpanded) {
    return createPortal(
      <div className={`expanded-player ${theme === 'emerald' ? 'theme-emerald' : ''}`}>
        {/* Header */}
        <header className="expanded-header">
          <button className="expanded-collapse-btn" onClick={() => handleSetExpanded(false)}>
            <ChevronDownIcon />
          </button>
          <div className="expanded-header-center">
            <span className="expanded-header-label">Now Playing</span>
            <span className="expanded-header-source">WWHS Archive</span>
          </div>
          <div className="expanded-header-actions">
            <button
              className={`expanded-heart-btn ${isCurrentFavorited ? 'active' : ''}`}
              onClick={handleToggleFavorite}
              aria-label={isCurrentFavorited ? 'Remove from favorites' : 'Add to favorites'}
            >
              <HeartIcon filled={isCurrentFavorited} />
            </button>
            <button
              className="expanded-share-btn"
              onClick={handleShare}
              aria-label="Share"
            >
              <ShareIcon />
            </button>
            <button className="expanded-more-btn" onClick={stop}>
              <CloseIcon />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <div className="expanded-content">
          {/* Transcript Area */}
          <div className="expanded-transcript-container">
            <div className="transcript-fade-top" />
            <div className="transcript-fade-bottom" />
            <div
              ref={transcriptRef}
              className="transcript-scroll"
            >
              {loadingTranscript ? (
                <div className="transcript-loading">
                  <div className="transcript-skeleton" />
                  <div className="transcript-skeleton short" />
                  <div className="transcript-skeleton" />
                  <div className="transcript-skeleton short" />
                  <div className="transcript-skeleton" />
                </div>
              ) : transcript.length > 0 ? (
                <div className="transcript-continuous">
                  {transcript.map((segment, index) => (
                    <span
                      key={index}
                      data-segment-index={index}
                      className={`transcript-sentence ${index === currentSegmentIndex ? 'current' : ''} ${index < currentSegmentIndex ? 'past' : ''}`}
                      onClick={() => seek(segment.start_seconds)}
                    >
                      {segment.text}{' '}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="transcript-empty">
                  <GraphicEqIcon />
                  <p>Loading transcript...</p>
                </div>
              )}
            </div>
          </div>

          {/* Track Info */}
          <div className="expanded-track-info">
            <h1 className="expanded-track-title">{displayName}</h1>
            <p className="expanded-track-author">Kenneth E. Hagin</p>
          </div>

          {/* Progress Bar */}
          <div className="expanded-progress-container">
            <div
              ref={progressRef}
              className="expanded-progress"
              onClick={handleProgressClick}
              onTouchStart={handleTouchStart}
              onMouseDown={handleMouseDown}
            >
              <div className="expanded-progress-track">
                <div
                  className="expanded-progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div
                className="expanded-progress-thumb"
                style={{ left: `${progress}%` }}
              />
            </div>
            <div className="expanded-progress-times">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Main Controls */}
          <div className="expanded-controls">
            <button className="expanded-control-secondary" onClick={() => skip(-10)}>
              <Replay10Icon />
            </button>
            <button
              className="expanded-control-play"
              onClick={() => isCurrentlyPlaying ? pause() : resume()}
            >
              {isCurrentlyPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button className="expanded-control-secondary" onClick={() => skip(30)}>
              <Forward30Icon />
            </button>
          </div>

          {/* Bottom Controls */}
          <div className="expanded-bottom-controls">
            <button className="expanded-speed-btn" onClick={cycleSpeed}>
              <SpeedIcon />
              <span>{playbackRate}x</span>
            </button>
            <button
              className={`expanded-download-btn ${isCurrentDownloaded ? 'downloaded' : ''}`}
              onClick={handleDownload}
              disabled={isDownloading}
              aria-label={isCurrentDownloaded ? 'Remove offline download' : 'Download for offline'}
            >
              {isDownloading ? (
                <span className="download-progress-text">{downloadProgress ?? 0}%</span>
              ) : (
                <DownloadIcon filled={isCurrentDownloaded} />
              )}
            </button>
          </div>
        </div>

        {/* Share Toast */}
        {shareToast && (
          <div className="share-toast">{shareToast}</div>
        )}

        {/* Download Toast */}
        {downloadToast && (
          <div className="share-toast">{downloadToast}</div>
        )}
      </div>,
      document.body
    )
  }

  // Mini Player (collapsed)
  return (
    <div className={`mini-player-wrapper ${theme === 'emerald' ? 'theme-emerald' : ''}`}>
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
          <div
            className="mini-player-scrubber"
            style={{ left: `${progress}%` }}
          />
        </div>

        {/* Expand Button */}
        <button
          className="mini-player-expand"
          onClick={() => handleSetExpanded(true)}
          aria-label="Expand player"
        >
          <ChevronUpIcon />
        </button>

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
            {isCurrentlyPlaying ? <PauseIconSmall /> : <PlayIconSmall />}
          </button>

          {/* Close Button */}
          <button
            className="mini-player-close"
            onClick={stop}
            aria-label="Stop"
          >
            <CloseIconSmall />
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
    </svg>
  )
}

function SkipForwardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
    </svg>
  )
}

function PlayIconSmall() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function PauseIconSmall() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
    </svg>
  )
}

function CloseIconSmall() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
    </svg>
  )
}

// Expanded player icons
function ChevronUpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
      <path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6 1.41 1.41z"/>
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
      <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
    </svg>
  )
}

function GraphicEqIcon() {
  return (
    <svg viewBox="0 0 24 24" width="40" height="40" fill="currentColor">
      <path d="M7 18h2V6H7v12zm4 4h2V2h-2v20zm-8-8h2v-4H3v4zm12 4h2V6h-2v12zm4-8v4h2v-4h-2z"/>
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="48" height="48" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="48" height="48" fill="currentColor">
      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
    </svg>
  )
}

function Replay10Icon() {
  return (
    <svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor">
      <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
    </svg>
  )
}

function Forward30Icon() {
  return (
    <svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor">
      <path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/>
    </svg>
  )
}

function SpeedIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <path d="M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z"/>
    </svg>
  )
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  )
}

function DownloadIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}
