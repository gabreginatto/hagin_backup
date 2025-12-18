import { useState, useCallback, useEffect } from 'react'
import { collection, onSnapshot, setDoc, deleteDoc, doc, query, orderBy, limit } from 'firebase/firestore'
import { db, firebaseEnabled } from '../config/firebase'
import { useAuth } from '../contexts/AuthContext'
import type { PlaybackHistoryItem, StoredPlaybackHistory } from '../types/home'

const STORAGE_KEY = 'wwhs-playback-history'
const MAX_HISTORY_ITEMS = 50
const COMPLETION_THRESHOLD = 0.9 // 90% played = completed
const HISTORY_CHANGED_EVENT = 'wwhs-playback-history-changed'

const DEFAULT_HISTORY: StoredPlaybackHistory = {
  version: 1,
  items: [],
  lastUpdated: Date.now(),
}

function loadFromStorage(): StoredPlaybackHistory {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return DEFAULT_HISTORY

    const parsed = JSON.parse(stored) as StoredPlaybackHistory
    return parsed
  } catch {
    console.warn('Failed to load playback history from localStorage')
    return DEFAULT_HISTORY
  }
}

function saveToStorage(items: PlaybackHistoryItem[]): void {
  try {
    const history: StoredPlaybackHistory = {
      version: 1,
      items: items.slice(0, MAX_HISTORY_ITEMS),
      lastUpdated: Date.now(),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history))
  } catch (e) {
    console.warn('Failed to save playback history to localStorage', e)
  }
}

export interface UsePlaybackHistoryReturn {
  history: PlaybackHistoryItem[]
  addOrUpdate: (item: Omit<PlaybackHistoryItem, 'lastPlayedAt' | 'isCompleted'>) => void
  updateProgress: (id: string, currentTime: number, duration: number) => void
  remove: (id: string) => void
  getInProgress: () => PlaybackHistoryItem[]
  getCompleted: () => PlaybackHistoryItem[]
  clearAll: () => void
}

export function usePlaybackHistory(): UsePlaybackHistoryReturn {
  const { user } = useAuth()
  const [history, setHistory] = useState<PlaybackHistoryItem[]>([])

  // Load history based on auth state
  useEffect(() => {
    if (firebaseEnabled && db && user) {
      // Firestore realtime listener for logged-in users
      const historyRef = collection(db, 'users', user.uid, 'playbackHistory')
      const q = query(historyRef, orderBy('lastPlayedAt', 'desc'), limit(MAX_HISTORY_ITEMS))

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const items = snapshot.docs.map(doc => {
          const data = doc.data()
          return {
            id: doc.id,
            file: data.file || '',
            title: data.title || '',
            series: data.series,
            currentTime: data.currentTime || 0,
            duration: data.duration || 0,
            lastPlayedAt: data.lastPlayedAt || Date.now(),
            isCompleted: data.isCompleted || false,
          } as PlaybackHistoryItem
        })
        setHistory(items)
      }, (error) => {
        console.error('Firestore playback history error:', error)
        // Fallback to localStorage on error
        setHistory(loadFromStorage().items)
      })

      return unsubscribe
    } else {
      // localStorage for guests
      setHistory(loadFromStorage().items)

      // Listen for changes from other hook instances
      const handleHistoryChange = () => {
        setHistory(loadFromStorage().items)
      }
      window.addEventListener(HISTORY_CHANGED_EVENT, handleHistoryChange)
      return () => window.removeEventListener(HISTORY_CHANGED_EVENT, handleHistoryChange)
    }
  }, [user])

  const addOrUpdate = useCallback(async (item: Omit<PlaybackHistoryItem, 'lastPlayedAt' | 'isCompleted'>) => {
    const now = Date.now()
    const isCompleted = item.duration > 0 && item.currentTime / item.duration >= COMPLETION_THRESHOLD

    const newItem: PlaybackHistoryItem = {
      ...item,
      lastPlayedAt: now,
      isCompleted,
    }

    if (firebaseEnabled && db && user) {
      // Firestore - use item.id as document ID
      try {
        await setDoc(doc(db, 'users', user.uid, 'playbackHistory', item.id), newItem)
      } catch (error) {
        console.error('Failed to save to Firestore:', error)
        // Fall through to localStorage
      }
    }

    // Always update localStorage as backup
    setHistory(prev => {
      const existingIndex = prev.findIndex(h => h.id === item.id)
      let updated: PlaybackHistoryItem[]

      if (existingIndex >= 0) {
        // Update existing item and move to front
        updated = [newItem, ...prev.filter((_, i) => i !== existingIndex)]
      } else {
        // Add new item at front
        updated = [newItem, ...prev]
      }

      // Limit to max items
      updated = updated.slice(0, MAX_HISTORY_ITEMS)
      saveToStorage(updated)
      window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))
      return updated
    })
  }, [user])

  const updateProgress = useCallback(async (id: string, currentTime: number, duration: number) => {
    const isCompleted = duration > 0 && currentTime / duration >= COMPLETION_THRESHOLD
    const now = Date.now()

    setHistory(prev => {
      const existingIndex = prev.findIndex(h => h.id === id)
      if (existingIndex < 0) return prev

      const existing = prev[existingIndex]

      // Only update if there's a meaningful change (at least 5 seconds difference)
      if (Math.abs(existing.currentTime - currentTime) < 5 && existing.isCompleted === isCompleted) {
        return prev
      }

      const updatedItem: PlaybackHistoryItem = {
        ...existing,
        currentTime,
        duration,
        isCompleted,
        lastPlayedAt: now,
      }

      // Save to Firestore if enabled
      if (firebaseEnabled && db && user) {
        setDoc(doc(db, 'users', user.uid, 'playbackHistory', id), updatedItem).catch(error => {
          console.error('Failed to update progress in Firestore:', error)
        })
      }

      const updated = [...prev]
      updated[existingIndex] = updatedItem
      saveToStorage(updated)
      window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))
      return updated
    })
  }, [user])

  const remove = useCallback(async (id: string) => {
    if (firebaseEnabled && db && user) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'playbackHistory', id))
      } catch (error) {
        console.error('Failed to delete from Firestore:', error)
      }
    }

    setHistory(prev => {
      const updated = prev.filter(h => h.id !== id)
      saveToStorage(updated)
      window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))
      return updated
    })
  }, [user])

  const getInProgress = useCallback(() => {
    return history
      .filter(h => !h.isCompleted)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
  }, [history])

  const getCompleted = useCallback(() => {
    return history
      .filter(h => h.isCompleted)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
  }, [history])

  const clearAll = useCallback(async () => {
    if (firebaseEnabled && db && user) {
      // Delete all items from Firestore
      for (const item of history) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'playbackHistory', item.id))
        } catch (error) {
          console.error('Failed to delete item from Firestore:', error)
        }
      }
    }

    setHistory([])
    saveToStorage([])
    window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))
  }, [user, history])

  return {
    history,
    addOrUpdate,
    updateProgress,
    remove,
    getInProgress,
    getCompleted,
    clearAll,
  }
}
