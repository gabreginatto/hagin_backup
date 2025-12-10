import { useState, useEffect, useCallback } from 'react'
import { collection, onSnapshot, setDoc, deleteDoc, doc } from 'firebase/firestore'
import { db, firebaseEnabled } from '../config/firebase'
import { useAuth } from '../contexts/AuthContext'
import type { FavoriteItem } from '../utils/favorites'
import {
  getFavorites,
  saveFavorite as saveToLocalStorage,
  removeFavorite as removeFromLocalStorage
} from '../utils/favorites'

export function useFavorites() {
  const { user } = useAuth()
  const [favorites, setFavorites] = useState<FavoriteItem[]>([])

  useEffect(() => {
    // Only use Firestore if Firebase is enabled and user is logged in
    if (firebaseEnabled && db && user) {
      // Firestore realtime listener for logged-in users
      const favoritesRef = collection(db, 'users', user.uid, 'favorites')
      const unsubscribe = onSnapshot(favoritesRef, (snapshot) => {
        const items = snapshot.docs.map(doc => {
          const data = doc.data()
          return {
            id: doc.id,
            ...data,
            type: data.type || 'excerpt' // Migrate old items
          }
        }) as FavoriteItem[]
        // Sort by savedAt descending (newest first)
        items.sort((a, b) => b.savedAt - a.savedAt)
        setFavorites(items)
      })
      return unsubscribe
    } else {
      // localStorage for guests or when Firebase is disabled
      setFavorites(getFavorites())
    }
  }, [user])

  const addFavorite = useCallback(async (item: Omit<FavoriteItem, 'id' | 'savedAt'>) => {
    // Generate ID based on type
    const id = item.type === 'answer'
      ? `answer_${Date.now()}`
      : `${item.file}_${item.start_seconds}`

    const newItem: FavoriteItem = {
      ...item,
      id,
      savedAt: Date.now(),
      type: item.type || 'excerpt'
    }

    if (user) {
      // Firestore
      await setDoc(doc(db, 'users', user.uid, 'favorites', id), newItem)
    } else {
      // localStorage
      saveToLocalStorage(item)
      setFavorites(getFavorites())
    }
    return newItem
  }, [user])

  const removeFavoriteById = useCallback(async (id: string) => {
    if (user) {
      // Firestore
      await deleteDoc(doc(db, 'users', user.uid, 'favorites', id))
    } else {
      // localStorage
      removeFromLocalStorage(id)
      setFavorites(getFavorites())
    }
  }, [user])

  const checkIsFavorite = useCallback((file: string, startSeconds: number) => {
    const id = `${file}_${startSeconds}`
    return favorites.some(f => f.id === id)
  }, [favorites])

  return {
    favorites,
    addFavorite,
    removeFavorite: removeFavoriteById,
    isFavorite: checkIsFavorite
  }
}
