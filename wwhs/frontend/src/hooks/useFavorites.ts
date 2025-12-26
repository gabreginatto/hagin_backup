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

// Custom event name for localStorage favorites changes
const FAVORITES_CHANGED_EVENT = 'wwhs-favorites-changed'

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

      // Listen for changes from other hook instances
      const handleFavoritesChange = () => {
        setFavorites(getFavorites())
      }
      window.addEventListener(FAVORITES_CHANGED_EVENT, handleFavoritesChange)
      return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, handleFavoritesChange)
    }
  }, [user])

  const addFavorite = useCallback(async (item: Omit<FavoriteItem, 'id' | 'savedAt'>) => {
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
      savedAt: Date.now(),
      type: item.type || 'excerpt'
    }

    if (firebaseEnabled && db && user) {
      // Firestore
      await setDoc(doc(db, 'users', user.uid, 'favorites', id), newItem)
    } else {
      // localStorage
      saveToLocalStorage(item)
      setFavorites(getFavorites())
      // Notify other hook instances
      window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT))
    }
    return newItem
  }, [user, firebaseEnabled])

  const removeFavoriteById = useCallback(async (id: string) => {
    if (firebaseEnabled && db && user) {
      // Firestore
      await deleteDoc(doc(db, 'users', user.uid, 'favorites', id))
    } else {
      // localStorage
      removeFromLocalStorage(id)
      setFavorites(getFavorites())
      // Notify other hook instances
      window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT))
    }
  }, [user, firebaseEnabled])

  const checkIsFavorite = useCallback((file: string, startSeconds: number) => {
    const id = `${file}_${startSeconds}`
    return favorites.some(f => f.id === id)
  }, [favorites])

  const checkIsSermonFavorite = useCallback((file: string) => {
    const id = `sermon_${file}`
    return favorites.some(f => f.id === id)
  }, [favorites])

  const checkIsAnswerSaved = useCallback((query: string) => {
    return favorites.some(f => f.type === 'answer' && f.query === query)
  }, [favorites])

  const getAnswerFavoriteId = useCallback((query: string) => {
    const found = favorites.find(f => f.type === 'answer' && f.query === query)
    return found?.id
  }, [favorites])

  return {
    favorites,
    addFavorite,
    removeFavorite: removeFavoriteById,
    isFavorite: checkIsFavorite,
    isSermonFavorite: checkIsSermonFavorite,
    isAnswerSaved: checkIsAnswerSaved,
    getAnswerFavoriteId
  }
}
