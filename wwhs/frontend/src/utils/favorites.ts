export type { FavoriteItem }

interface FavoriteItem {
  id: string
  text: string
  file: string
  start_time: string
  start_seconds: number
  series: string
  savedAt: number
}

const STORAGE_KEY = 'wwhs_favorites'

export function getFavorites(): FavoriteItem[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
  } catch {
    return []
  }
}

export function saveFavorite(item: Omit<FavoriteItem, 'id' | 'savedAt'>): FavoriteItem {
  const favorites = getFavorites()
  const newItem: FavoriteItem = {
    ...item,
    id: `${item.file}_${item.start_seconds}`,
    savedAt: Date.now()
  }

  // Avoid duplicates
  if (!favorites.some(f => f.id === newItem.id)) {
    favorites.unshift(newItem)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites))
  }

  return newItem
}

export function removeFavorite(id: string): void {
  const favorites = getFavorites().filter(f => f.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites))
}

export function isFavorite(file: string, startSeconds: number): boolean {
  const id = `${file}_${startSeconds}`
  return getFavorites().some(f => f.id === id)
}
