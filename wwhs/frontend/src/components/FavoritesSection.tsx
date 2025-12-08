import { useState } from 'react'
import type { FavoriteItem } from '../utils/favorites'
import { FavoriteButton } from './FavoriteButton'
import { useAudio } from '../hooks/useAudio'
import { getAudioUrl } from '../api'
import './FavoritesSection.css'

interface FavoritesSectionProps {
  favorites: FavoriteItem[]
  onRemove: (id: string) => void
}

export function FavoritesSection({ favorites, onRemove }: FavoritesSectionProps) {
  if (favorites.length === 0) {
    return (
      <div className="favorites-section">
        <h2>Saved Teachings</h2>
        <div className="favorites-empty">
          <p>No favorites yet. Click the heart icon on any result to save it here.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="favorites-section">
      <h2>Saved Teachings ({favorites.length})</h2>
      <div className="favorites-list">
        {favorites.map((item) => (
          <FavoriteCard
            key={item.id}
            item={item}
            onRemove={() => onRemove(item.id)}
          />
        ))}
      </div>
    </div>
  )
}

interface FavoriteCardProps {
  item: FavoriteItem
  onRemove: () => void
}

function FavoriteCard({ item, onRemove }: FavoriteCardProps) {
  const [isLoading, setIsLoading] = useState(false)
  const { isPlaying, play, pause } = useAudio()

  const audioId = `favorite-${item.id}`
  const playing = isPlaying(audioId)

  const handlePlay = async () => {
    if (playing) {
      pause()
      return
    }

    setIsLoading(true)
    try {
      const url = await getAudioUrl(item.file)
      await play(audioId, url, item.start_seconds)
    } catch (err) {
      console.error('Failed to play favorite:', err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="favorite-card">
      <div className="favorite-header">
        <span className="favorite-series">{item.series}</span>
        <FavoriteButton
          isFavorite={true}
          onToggle={onRemove}
          size="small"
        />
      </div>
      <p className="favorite-text">{item.text.slice(0, 200)}...</p>
      <div className="favorite-footer">
        <span className="favorite-time">@ {item.start_time}</span>
        <button
          className={`play-btn ${playing ? 'playing' : ''}`}
          onClick={handlePlay}
          disabled={isLoading}
        >
          {isLoading ? (
            <span className="loading-spinner" />
          ) : playing ? (
            <>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
              Stop
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              Play
            </>
          )}
        </button>
      </div>
    </div>
  )
}
