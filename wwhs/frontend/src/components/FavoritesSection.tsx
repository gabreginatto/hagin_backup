import type { FavoriteItem } from '../utils/favorites'
import { FavoriteButton } from './FavoriteButton'
import './FavoritesSection.css'

interface FavoritesSectionProps {
  favorites: FavoriteItem[]
  onRemove: (id: string) => void
  onPlay: (item: FavoriteItem) => void
}

export function FavoritesSection({ favorites, onRemove, onPlay }: FavoritesSectionProps) {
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
          <div key={item.id} className="favorite-card">
            <div className="favorite-header">
              <span className="favorite-series">{item.series}</span>
              <FavoriteButton
                isFavorite={true}
                onToggle={() => onRemove(item.id)}
                size="small"
              />
            </div>
            <p className="favorite-text">{item.text.slice(0, 200)}...</p>
            <div className="favorite-footer">
              <span className="favorite-time">@ {item.start_time}</span>
              <button className="play-btn" onClick={() => onPlay(item)}>
                Play
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
