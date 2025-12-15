import { useState, useCallback, useEffect } from 'react'
import type { PlaybackHistoryItem, StoredPlaybackHistory } from '../types/home'

const STORAGE_KEY = 'wwhs-playback-history'
const MAX_HISTORY_ITEMS = 50
const COMPLETION_THRESHOLD = 0.9 // 90% played = completed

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
    // Version migration could go here in the future
    return parsed
  } catch {
    console.warn('Failed to load playback history from localStorage')
    return DEFAULT_HISTORY
  }
}

function saveToStorage(history: StoredPlaybackHistory): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history))
  } catch (e) {
    console.warn('Failed to save playback history to localStorage', e)
  }
}

export interface UsePlaybackHistoryReturn {
  history: PlaybackHistoryItem[]
  addOrUpdate: (item: Omit<PlaybackHistoryItem, 'lastPlayedAt'>) => void
  updateProgress: (id: string, currentTime: number, duration: number) => void
  remove: (id: string) => void
  getInProgress: () => PlaybackHistoryItem[]
  getCompleted: () => PlaybackHistoryItem[]
  clearAll: () => void
}

export function usePlaybackHistory(): UsePlaybackHistoryReturn {
  const [history, setHistory] = useState<PlaybackHistoryItem[]>(() => {
    return loadFromStorage().items
  })

  // Persist to localStorage whenever history changes
  useEffect(() => {
    const stored: StoredPlaybackHistory = {
      version: 1,
      items: history,
      lastUpdated: Date.now(),
    }
    saveToStorage(stored)
  }, [history])

  const addOrUpdate = useCallback((item: Omit<PlaybackHistoryItem, 'lastPlayedAt'>) => {
    setHistory(prev => {
      const existingIndex = prev.findIndex(h => h.id === item.id)
      const newItem: PlaybackHistoryItem = {
        ...item,
        lastPlayedAt: Date.now(),
        isCompleted: item.duration > 0 && item.currentTime / item.duration >= COMPLETION_THRESHOLD,
      }

      let updated: PlaybackHistoryItem[]
      if (existingIndex >= 0) {
        // Update existing item and move to front
        updated = [
          newItem,
          ...prev.filter((_, i) => i !== existingIndex),
        ]
      } else {
        // Add new item at front
        updated = [newItem, ...prev]
      }

      // Limit to max items
      return updated.slice(0, MAX_HISTORY_ITEMS)
    })
  }, [])

  const updateProgress = useCallback((id: string, currentTime: number, duration: number) => {
    setHistory(prev => {
      const existingIndex = prev.findIndex(h => h.id === id)
      if (existingIndex < 0) return prev

      const existing = prev[existingIndex]
      const isCompleted = duration > 0 && currentTime / duration >= COMPLETION_THRESHOLD

      // Only update if there's a meaningful change
      if (Math.abs(existing.currentTime - currentTime) < 5 && existing.isCompleted === isCompleted) {
        return prev
      }

      const updated = [...prev]
      updated[existingIndex] = {
        ...existing,
        currentTime,
        duration,
        isCompleted,
        lastPlayedAt: Date.now(),
      }
      return updated
    })
  }, [])

  const remove = useCallback((id: string) => {
    setHistory(prev => prev.filter(h => h.id !== id))
  }, [])

  const getInProgress = useCallback(() => {
    return history
      .filter(h => !h.isCompleted && h.currentTime > 0)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
  }, [history])

  const getCompleted = useCallback(() => {
    return history
      .filter(h => h.isCompleted)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
  }, [history])

  const clearAll = useCallback(() => {
    setHistory([])
  }, [])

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
