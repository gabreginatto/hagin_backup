import { useState, useEffect, useCallback } from 'react'

const STORAGE_KEY = 'wwhs_recent_queries'
const MAX_QUERIES = 15

export function useRecentQueries() {
  const [recentQueries, setRecentQueries] = useState<string[]>([])

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        setRecentQueries(JSON.parse(stored))
      }
    } catch (e) {
      console.warn('Failed to load recent queries:', e)
    }
  }, [])

  // Save a new query
  const saveQuery = useCallback((query: string) => {
    setRecentQueries(prev => {
      // Remove duplicates and add new query at the start
      const filtered = prev.filter(q => q.toLowerCase() !== query.toLowerCase())
      const updated = [query, ...filtered].slice(0, MAX_QUERIES)

      // Persist to localStorage
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
      } catch (e) {
        console.warn('Failed to save recent queries:', e)
      }

      return updated
    })
  }, [])

  return { recentQueries, saveQuery }
}
