import { useState, useEffect, useCallback } from 'react'
import type { FavoriteItem } from '../utils/favorites'
import {
  getFavorites,
  saveFavorite,
  removeFavorite,
  isFavorite
} from '../utils/favorites'

export function useFavorites() {
  const [favorites, setFavorites] = useState<FavoriteItem[]>([])

  // Load on mount
  useEffect(() => {
    setFavorites(getFavorites())
  }, [])

  const addFavorite = useCallback((item: Omit<FavoriteItem, 'id' | 'savedAt'>) => {
    const newItem = saveFavorite(item)
    setFavorites(getFavorites())
    return newItem
  }, [])

  const removeFavoriteById = useCallback((id: string) => {
    removeFavorite(id)
    setFavorites(getFavorites())
  }, [])

  const checkIsFavorite = useCallback((file: string, startSeconds: number) => {
    return isFavorite(file, startSeconds)
  }, [])

  return {
    favorites,
    addFavorite,
    removeFavorite: removeFavoriteById,
    isFavorite: checkIsFavorite
  }
}
