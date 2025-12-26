import type { SearchResult } from '../api'

export type FavoriteType = 'excerpt' | 'answer' | 'sermon' | 'flash_course'

export interface FavoriteItem {
  id: string
  type: FavoriteType
  text: string
  file: string
  start_time: string
  start_seconds: number
  series: string
  savedAt: number
  // Fields for answer type
  query?: string
  title?: string
  relatedResults?: SearchResult[]
  // Fields for sermon type
  duration_minutes?: number
  topic?: string
}

export type { FavoriteItem as default }

const STORAGE_KEY = 'wwhs_favorites'

export function getFavorites(): FavoriteItem[] {
  try {
    const items = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    // Migrate old items that don't have type field
    return items.map((item: FavoriteItem) => ({
      ...item,
      type: item.type || 'excerpt'
    }))
  } catch {
    return []
  }
}

export function saveFavorite(item: Omit<FavoriteItem, 'id' | 'savedAt'>): FavoriteItem {
  const favorites = getFavorites()

  // Generate ID based on type
  let id: string
  if (item.type === 'answer') {
    id = `answer_${Date.now()}`
  } else if (item.type === 'flash_course') {
    id = `flash_course_${Date.now()}`
  } else if (item.type === 'sermon') {
    id = `sermon_${item.file}`
  } else {
    id = `${item.file}_${item.start_seconds}`
  }

  const newItem: FavoriteItem = {
    ...item,
    id,
    savedAt: Date.now()
  }

  // Avoid duplicates (for excerpts and sermons - answers can have same query)
  if ((item.type === 'excerpt' || item.type === 'sermon') && favorites.some(f => f.id === newItem.id)) {
    return newItem
  }

  favorites.unshift(newItem)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites))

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

export function isSermonFavorite(file: string): boolean {
  const id = `sermon_${file}`
  return getFavorites().some(f => f.id === id)
}
