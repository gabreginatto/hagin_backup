import { useState, useRef, useEffect, useCallback } from 'react'
import { useAudio } from '../hooks/useAudio'
import { usePlaybackHistory } from '../hooks/usePlaybackHistory'
import { getAudioUrl } from '../api'
import type { PlaybackHistoryItem } from '../types/home'
import { formatTimeRemaining, extractTitleFromFilename } from '../data/mockData'
import './PlaybackHistoryDrawer.css'

interface PlaybackHistoryDrawerProps {
  isOpen: boolean
  onClose: () => void
}

export function PlaybackHistoryDrawer({ isOpen, onClose }: PlaybackHistoryDrawerProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const { play, currentPlayingId, isCurrentlyPlaying } = useAudio()
  const { getInProgress, getCompleted, remove } = usePlaybackHistory()
  const drawerRef = useRef<HTMLDivElement>(null)

  const inProgressItems = getInProgress()
  const completedItems = getCompleted()

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Handle backdrop click
  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }, [onClose])

  const handlePlay = async (item: PlaybackHistoryItem) => {
    if (loadingId) return

    setLoadingId(item.id)
    try {
      const url = await getAudioUrl(item.file)
      await play(`history-${item.id}`, url, item.currentTime, item.file, {
        title: item.title,
        series: item.series
      }, 'resume')
      onClose() // Close drawer after starting playback
    } catch (err) {
      console.error('Failed to play from history:', err)
    } finally {
      setLoadingId(null)
    }
  }

  const handleRemove = (e: React.MouseEvent, itemId: string) => {
    e.stopPropagation()
    remove(itemId)
  }

  const isItemPlaying = (item: PlaybackHistoryItem) => {
    return currentPlayingId === `history-${item.id}` && isCurrentlyPlaying
  }

  const renderHistoryCard = (item: PlaybackHistoryItem, showProgress: boolean = true) => {
    const isPlaying = isItemPlaying(item)
    const isLoading = loadingId === item.id
    const progress = item.duration > 0 ? (item.currentTime / item.duration) * 100 : 0

    return (
      <div key={item.id} className="history-item-wrapper">
        <div
          className={`history-item ${isPlaying ? 'playing' : ''}`}
          onClick={() => handlePlay(item)}
        >
          {/* Icon/Thumbnail */}
          <div className="history-item-icon">
            {isLoading ? (
              <div className="history-item-spinner" />
            ) : isPlaying ? (
              <div className="history-item-equalizer">
                <span /><span /><span />
              </div>
            ) : (
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </div>

          {/* Content */}
          <div className="history-item-content">
            <h3 className="history-item-title">
              {item.title || extractTitleFromFilename(item.file)}
            </h3>
            <p className="history-item-preview">
              {item.series || 'Kenneth Hagin'}
            </p>
            <div className="history-item-meta">
              <span className={`history-item-time ${isPlaying ? 'playing' : ''}`}>
                {isPlaying ? 'Now playing' : formatTimeRemaining(item.currentTime, item.duration)}
              </span>
              {showProgress && (
                <div className="history-item-progress">
                  <div
                    className="history-item-progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Delete button */}
          <button
            className="history-item-delete-btn"
            onClick={(e) => handleRemove(e, item.id)}
            aria-label="Remove from history"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        </div>
      </div>
    )
  }

  const hasAnyHistory = inProgressItems.length > 0 || completedItems.length > 0

  if (!isOpen) return null

  return (
    <>
      {/* Backdrop */}
      <div className="history-drawer-backdrop" onClick={handleBackdropClick} />

      {/* Drawer */}
      <div className="history-drawer" ref={drawerRef}>
        {/* Drag handle */}
        <div className="history-drawer-handle-container">
          <div className="history-drawer-handle" />
        </div>

        {/* Header */}
        <div className="history-drawer-header">
          <div className="history-drawer-header-text">
            <h2 className="history-drawer-title">Jump Back In</h2>
            <p className="history-drawer-subtitle">Resume your past listens</p>
          </div>
          <button className="history-drawer-close-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Content */}
        {!hasAnyHistory ? (
          <div className="history-drawer-empty">
            <svg className="history-drawer-empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10" />
              <polygon points="10 8 16 12 10 16 10 8" />
            </svg>
            <h3 className="history-drawer-empty-title">No listening history yet</h3>
            <p className="history-drawer-empty-text">
              Start playing audio clips and they'll<br />
              appear here so you can easily resume.
            </p>
          </div>
        ) : (
          <div className="history-drawer-list">
            {/* In Progress Section */}
            {inProgressItems.length > 0 && (
              <>
                <div className="history-drawer-section-label">Continue Listening</div>
                {inProgressItems.map(item => renderHistoryCard(item, true))}
              </>
            )}

            {/* Completed Section */}
            {completedItems.length > 0 && (
              <>
                <div className="history-drawer-section-label">Recently Finished</div>
                {completedItems.map(item => renderHistoryCard(item, false))}
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
