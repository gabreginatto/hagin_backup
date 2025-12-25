import { useState } from 'react'
import { useAudio } from '../../hooks/useAudio'
import { getAudioUrl } from '../../api'
import type { PlaybackHistoryItem } from '../../types/home'
import { formatTimeRemaining, extractTitleFromFilename } from '../../data/mockData'
import './JumpBackIn.css'

interface JumpBackInProps {
  items: PlaybackHistoryItem[]
  onSeeAll?: () => void
}

export function JumpBackIn({ items, onSeeAll }: JumpBackInProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const { play, currentPlayingId, isCurrentlyPlaying } = useAudio()

  const handlePlay = async (item: PlaybackHistoryItem) => {
    if (loadingId) return

    setLoadingId(item.id)
    try {
      const url = await getAudioUrl(item.file)
      await play(`history-${item.id}`, url, item.currentTime, item.file, undefined, 'resume')
    } catch (err) {
      console.error('Failed to play from history:', err)
    } finally {
      setLoadingId(null)
    }
  }

  const isItemPlaying = (item: PlaybackHistoryItem) => {
    return currentPlayingId === `history-${item.id}` && isCurrentlyPlaying
  }

  if (items.length === 0) {
    return (
      <section className="jump-back-in">
        <div className="jump-back-header">
          <h3 className="jump-back-title">Jump Back In</h3>
        </div>
        <div className="jump-back-empty">
          <div className="jump-back-empty-icon">🎧</div>
          <p className="jump-back-empty-text">Start listening to see your history here</p>
        </div>
      </section>
    )
  }

  return (
    <section className="jump-back-in">
      <div className="jump-back-header">
        <h3 className="jump-back-title">Jump Back In</h3>
        {onSeeAll && (
          <button className="jump-back-see-all" onClick={onSeeAll}>
            See All
          </button>
        )}
      </div>

      <div className="jump-back-list">
        {items.slice(0, 5).map((item, index) => {
          const isPlaying = isItemPlaying(item)
          const isLoading = loadingId === item.id
          const isFirst = index === 0

          return (
            <div
              key={item.id}
              className={`jump-back-card ${isFirst ? 'featured' : ''} ${isPlaying ? 'playing' : ''}`}
              onClick={() => handlePlay(item)}
            >
              {/* Glow effect for first/playing item */}
              {(isFirst || isPlaying) && <div className="jump-back-card-glow" />}

              <div className="jump-back-card-inner">
                {/* Thumbnail */}
                <div className="jump-back-thumb">
                  <span className="jump-back-thumb-text">KH</span>
                </div>

                {/* Info */}
                <div className="jump-back-info">
                  <h4 className="jump-back-item-title">
                    {item.title || extractTitleFromFilename(item.file)}
                  </h4>
                  <p className="jump-back-item-meta">
                    {item.series && <span>{item.series}</span>}
                    {item.series && ' • '}
                    <span className={isPlaying ? 'now-playing' : 'time-left'}>
                      {isPlaying ? 'Now playing' : formatTimeRemaining(item.currentTime, item.duration)}
                    </span>
                  </p>
                </div>

                {/* Play button / Equalizer */}
                <div className="jump-back-action">
                  {isLoading ? (
                    <div className="jump-back-spinner" />
                  ) : isPlaying ? (
                    <div className="jump-back-equalizer">
                      <span /><span /><span />
                    </div>
                  ) : (
                    <button className="jump-back-play-btn" aria-label="Play">
                      <svg viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>

              {/* Progress bar for first item */}
              {isFirst && (
                <div className="jump-back-progress">
                  <div
                    className="jump-back-progress-fill"
                    style={{ width: `${(item.currentTime / item.duration) * 100}%` }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
