import { useState, useCallback, useEffect, useRef } from 'react'
import { collection, onSnapshot, setDoc, deleteDoc, doc, query, orderBy, limit } from 'firebase/firestore'
import { db, firebaseEnabled } from '../config/firebase'
import { useAuth } from '../contexts/AuthContext'
import type { PlaybackHistoryItem, StoredPlaybackHistory } from '../types/home'

const STORAGE_KEY = 'wwhs-playback-history'
const MAX_HISTORY_ITEMS = 50
const COMPLETION_THRESHOLD = 0.9 // 90% played = completed
const HISTORY_CHANGED_EVENT = 'wwhs-playback-history-changed'

// Generate safe Firestore document ID (no slashes - external IDs may contain file paths)
function generateFirestoreId(): string {
  return `ph_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
}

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

  // Use ref to access history in callbacks without adding to dependencies
  // This prevents callbacks from being recreated on every history change
  const historyRef = useRef<PlaybackHistoryItem[]>([])
  useEffect(() => {
    historyRef.current = history
  }, [history])

  // Load history based on auth state
  useEffect(() => {
    if (firebaseEnabled && db && user) {
      // Firestore realtime listener for logged-in users
      const historyCollectionRef = collection(db, 'users', user.uid, 'playbackHistory')
      const q = query(historyCollectionRef, orderBy('lastPlayedAt', 'desc'), limit(MAX_HISTORY_ITEMS))

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const firestoreItems = snapshot.docs.map(docSnap => {
          const data = docSnap.data()
          return {
            id: data.id || docSnap.id,  // Use original ID from data, fallback to doc ID
            _firestoreId: docSnap.id,   // Keep track of Firestore doc ID for updates/deletes
            file: data.file || '',
            title: data.title || '',
            series: data.series,
            currentTime: data.currentTime || 0,
            duration: data.duration || 0,
            lastPlayedAt: data.lastPlayedAt || Date.now(),
            isCompleted: data.isCompleted || false,
          } as PlaybackHistoryItem
        })

        // Dedupe items by file (keep most recent)
        // Use item.id as fallback key if file is empty to prevent collapse
        const dedupeByFile = (items: PlaybackHistoryItem[]): PlaybackHistoryItem[] => {
          const seen = new Map<string, PlaybackHistoryItem>()
          for (const item of items) {
            // Use file as key, but fall back to id if file is empty
            const key = item.file || item.id
            if (!key) continue // Skip items with neither file nor id
            const existing = seen.get(key)
            if (!existing || item.lastPlayedAt > existing.lastPlayedAt) {
              seen.set(key, item)
            }
          }
          return Array.from(seen.values())
        }

        const dedupedFirestoreItems = dedupeByFile(firestoreItems)

        // Check for localStorage items that need to be migrated to Firestore
        // Dedupe by FILE (not id) to avoid duplicates when same sermon played from different segments
        const localItems = loadFromStorage().items
        // Dedupe localStorage items first to avoid writing duplicates
        const dedupedLocalItems = dedupeByFile(localItems)
        const firestoreFiles = new Set(dedupedFirestoreItems.map(item => item.file || item.id))
        const itemsToMigrate = dedupedLocalItems.filter(item => {
          const key = item.file || item.id
          return key && !firestoreFiles.has(key)
        })

        if (itemsToMigrate.length > 0) {
          // Merge: show all items immediately (Firestore + localStorage items not yet in Firestore)
          const merged = dedupeByFile([...dedupedFirestoreItems, ...itemsToMigrate])
            .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
            .slice(0, MAX_HISTORY_ITEMS)
          setHistory(merged)

          // Migrate localStorage items to Firestore in the background
          // This will trigger another snapshot with the migrated items
          itemsToMigrate.forEach(item => {
            const firestoreId = generateFirestoreId()
            // Clean undefined values before saving to Firestore
            const cleanItem = Object.fromEntries(
              Object.entries({ ...item, _firestoreId: firestoreId }).filter(([_, v]) => v !== undefined)
            )
            setDoc(doc(db, 'users', user.uid, 'playbackHistory', firestoreId), cleanItem)
              .catch(err => console.error('Failed to migrate item to Firestore:', err))
          })
        } else {
          // No migration needed, just use deduped Firestore items
          setHistory(dedupedFirestoreItems)
        }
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

    // Check if item already exists by FILE (not id) to avoid duplicates when playing same sermon from different segments
    // Use ref to avoid dependency
    const existingItem = historyRef.current.find(h => h.file === item.file)
    const firestoreId = existingItem?._firestoreId || generateFirestoreId()

    const newItem: PlaybackHistoryItem = {
      ...item,
      lastPlayedAt: now,
      isCompleted,
      _firestoreId: firestoreId,
    }

    if (firebaseEnabled && db && user) {
      // Firestore - use safe generated ID (not item.id which may contain slashes)
      try {
        // Clean undefined values before saving to Firestore
        const cleanItem = Object.fromEntries(
          Object.entries(newItem).filter(([_, v]) => v !== undefined)
        )
        await setDoc(doc(db, 'users', user.uid, 'playbackHistory', firestoreId), cleanItem)
      } catch (error) {
        console.error('Failed to save to Firestore:', error)
        // Fall through to localStorage
      }
    }

    // Always update localStorage as backup
    setHistory(prev => {
      // Find by FILE (not id) to avoid duplicates
      const existingIndex = prev.findIndex(h => h.file === item.file)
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

      // Save to Firestore if enabled (use _firestoreId, not external id)
      if (firebaseEnabled && db && user && existing._firestoreId) {
        // Clean undefined values before saving to Firestore
        const cleanItem = Object.fromEntries(
          Object.entries(updatedItem).filter(([_, v]) => v !== undefined)
        )
        setDoc(doc(db, 'users', user.uid, 'playbackHistory', existing._firestoreId), cleanItem).catch(error => {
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
    // Find item to get its _firestoreId - use ref to avoid dependency
    const itemToRemove = historyRef.current.find(h => h.id === id)

    if (firebaseEnabled && db && user && itemToRemove?._firestoreId) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'playbackHistory', itemToRemove._firestoreId))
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
      // Delete all items from Firestore (use _firestoreId) - use ref to avoid dependency
      for (const item of historyRef.current) {
        if (item._firestoreId) {
          try {
            await deleteDoc(doc(db, 'users', user.uid, 'playbackHistory', item._firestoreId))
          } catch (error) {
            console.error('Failed to delete item from Firestore:', error)
          }
        }
      }
    }

    setHistory([])
    saveToStorage([])
    window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))
  }, [user])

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
