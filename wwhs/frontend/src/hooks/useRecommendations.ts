/**
 * useRecommendations Hook
 * Fetches personalized hero card recommendations based on user interests
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useFavorites } from './useFavorites'
import { usePlaybackHistory } from './usePlaybackHistory'
import { useChatHistory } from './useChatHistory'
import { useAuth } from '../contexts/AuthContext'
import { searchByTopic, generateTitle, type SearchResult } from '../api'
import {
  extractUserInterests,
  selectDiverseTopics,
  getColdStartTopics,
  hasUserHistory,
} from '../services/interestExtraction'
import type { FeaturedSermon } from '../types/home'

// Cache duration in milliseconds (24 hours)
const CACHE_DURATION = 24 * 60 * 60 * 1000

// Number of recommendations to fetch
const RECOMMENDATION_COUNT = 3

// LocalStorage key prefix for recommendations cache (user-scoped)
const RECOMMENDATIONS_CACHE_KEY_PREFIX = 'wwhs-recommendations-cache'

// Get user-scoped cache key
function getCacheKey(userId: string | null): string {
  return userId ? `${RECOMMENDATIONS_CACHE_KEY_PREFIX}-${userId}` : `${RECOMMENDATIONS_CACHE_KEY_PREFIX}-guest`
}

export interface RecommendedSermon extends FeaturedSermon {
  recommendationReason?: string
}

interface RecommendationsCache {
  recommendations: RecommendedSermon[]
  timestamp: number
  interestHash: string
}

// Load cache from localStorage (user-scoped)
function loadCacheFromStorage(userId: string | null): RecommendationsCache | null {
  try {
    const stored = localStorage.getItem(getCacheKey(userId))
    if (!stored) return null
    return JSON.parse(stored) as RecommendationsCache
  } catch {
    return null
  }
}

// Save cache to localStorage (user-scoped)
function saveCacheToStorage(cache: RecommendationsCache, userId: string | null): void {
  try {
    localStorage.setItem(getCacheKey(userId), JSON.stringify(cache))
  } catch (e) {
    console.warn('Failed to save recommendations cache', e)
  }
}

export interface UseRecommendationsReturn {
  recommendations: RecommendedSermon[]
  isLoading: boolean
  error: Error | null
  refresh: () => void
}

/**
 * Extract title from filename
 */
function extractTitleFromFilename(filename: string): string {
  // Remove extension
  let title = filename.replace(/\.mp3$/i, '')
  // Remove common prefixes like "Kenneth E Hagin - "
  title = title.replace(/^Kenneth E Hagin - /, '')
  // Remove series numbering like "01 ", "Single Messages - 25 - "
  title = title.replace(/^\d+\s*[-–]?\s*/, '')
  title = title.replace(/^[^-]+ - \d+ - /, '')
  // Also handle series prefix like "01 Spiritology - "
  title = title.replace(/^\d+\s+[^-]+ - /, '')
  return title.trim()
}

/**
 * Transform SearchResult to FeaturedSermon format
 */
function toFeaturedSermon(
  result: SearchResult,
  topic: string,
  index: number
): RecommendedSermon {
  // Generate a description from summary or text
  const description = result.summary
    || (result.text.length > 150 ? result.text.slice(0, 147) + '...' : result.text)

  // Format scripture reference if available
  const scriptureRef = result.scripture_ids?.[0]
    ?.replace(/_/g, ' ')
    ?.replace(/(\d+)$/, ' $1')

  return {
    id: `rec-${result.file}-${result.start_seconds}-${index}`,
    title: extractTitleFromFilename(result.file),
    description,
    file: result.file,
    durationMinutes: 45, // Default duration, could be enhanced
    topic: result.parent_topics?.[0] || topic,
    scriptureRef,
    recommendationReason: `Based on your interest in ${topic}`,
  }
}

/**
 * Compute a hash of user interests for cache invalidation
 */
function computeInterestHash(
  favoritesCount: number,
  historyCount: number,
  chatCount: number
): string {
  return `${favoritesCount}-${historyCount}-${chatCount}`
}

export function useRecommendations(): UseRecommendationsReturn {
  const { user } = useAuth()
  const { favorites } = useFavorites()
  const { history: playbackHistory } = usePlaybackHistory()
  const { chats: chatHistory } = useChatHistory()

  // Get user ID for cache scoping
  const userId = user?.uid || null

  // Initialize cache from localStorage using lazy initialization (user-scoped)
  const [recommendations, setRecommendations] = useState<RecommendedSermon[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  // Cache ref to persist across renders
  const cacheRef = useRef<RecommendationsCache | null>(null)

  // Track if we've fetched at least once
  const hasFetchedRef = useRef(false)

  // Track current user ID to detect changes
  const userIdRef = useRef<string | null>(userId)

  // Store data refs to avoid dependency issues
  const dataRef = useRef({ favorites, playbackHistory, chatHistory })
  dataRef.current = { favorites, playbackHistory, chatHistory }

  // Load user-specific cache when user changes
  useEffect(() => {
    // If user changed, reload cache from localStorage
    if (userIdRef.current !== userId) {
      userIdRef.current = userId
      hasFetchedRef.current = false
      const stored = loadCacheFromStorage(userId)
      cacheRef.current = stored
      if (stored) {
        setRecommendations(stored.recommendations)
        // Only skip loading if cache is not expired
        const isExpired = Date.now() - stored.timestamp > CACHE_DURATION
        setIsLoading(isExpired)
      } else {
        setRecommendations([])
        setIsLoading(true)
      }
    } else if (!cacheRef.current) {
      // First mount - load cache for current user
      const stored = loadCacheFromStorage(userId)
      cacheRef.current = stored
      if (stored) {
        setRecommendations(stored.recommendations)
        // Check expiration before marking as fetched
        const isExpired = Date.now() - stored.timestamp > CACHE_DURATION
        if (!isExpired) {
          hasFetchedRef.current = true
          setIsLoading(false)
        } else {
          // Cache expired, show stale data but trigger refetch
          setIsLoading(true)
        }
      }
    }
  }, [userId])

  // Compute interest hash for cache validation
  // Only include favorites and chats (not playback history) to avoid constant refreshes
  // Playback history changes too frequently during normal use
  const interestHash = useMemo(() => {
    return computeInterestHash(
      favorites.length,
      0, // Don't include playbackHistory.length - it changes too often
      chatHistory.length
    )
  }, [favorites.length, chatHistory.length])

  // Fetch recommendations - stable function that reads from refs
  const fetchRecommendations = useCallback(async (forceRefresh = false) => {
    const { favorites, playbackHistory, chatHistory } = dataRef.current

    // Check cache first (unless forcing refresh)
    if (!forceRefresh && cacheRef.current) {
      const cache = cacheRef.current
      const isExpired = Date.now() - cache.timestamp > CACHE_DURATION
      const hashChanged = cache.interestHash !== interestHash

      if (!isExpired && !hashChanged) {
        setRecommendations(cache.recommendations)
        setIsLoading(false)
        return
      }
    }

    setIsLoading(true)
    setError(null)

    try {
      // Check if user has any history
      const hasHistory = hasUserHistory(favorites, playbackHistory, chatHistory)

      let selectedTopics: string[]

      if (hasHistory) {
        // Extract interests from user data
        const interests = extractUserInterests(favorites, playbackHistory, chatHistory)
        selectedTopics = selectDiverseTopics(interests.topics, RECOMMENDATION_COUNT)
      } else {
        // Cold start: random diverse topics
        selectedTopics = getColdStartTopics(RECOMMENDATION_COUNT)
      }

      // Get exclude files from interests
      const interests = extractUserInterests(favorites, playbackHistory, chatHistory)
      const excludeFiles = Array.from(interests.excludeFiles)

      // Fetch one result per topic
      const recommendations: RecommendedSermon[] = []
      const resultsWithTopics: { result: SearchResult; topic: string; index: number }[] = []

      for (let i = 0; i < selectedTopics.length; i++) {
        const topic = selectedTopics[i]
        try {
          const results = await searchByTopic(topic, 1, excludeFiles)
          if (results.length > 0) {
            resultsWithTopics.push({ result: results[0], topic, index: i })
            // Add to exclude to avoid duplicates
            excludeFiles.push(results[0].file)
          }
        } catch (err) {
          console.warn(`Failed to fetch recommendations for topic: ${topic}`, err)
        }
      }

      // Generate catchy titles in parallel
      const titlesPromises = resultsWithTopics.map(async ({ result }) => {
        if (result.summary) {
          try {
            return await generateTitle(result.summary)
          } catch {
            return null // Fall back to extracted title
          }
        }
        return null
      })

      const generatedTitles = await Promise.all(titlesPromises)

      // Create recommendations with generated titles
      for (let i = 0; i < resultsWithTopics.length; i++) {
        const { result, topic, index } = resultsWithTopics[i]
        const sermon = toFeaturedSermon(result, topic, index)
        // Use generated title if available
        if (generatedTitles[i]) {
          sermon.title = generatedTitles[i]
        }
        recommendations.push(sermon)
      }

      // Update cache (both in memory and localStorage, user-scoped)
      const newCache: RecommendationsCache = {
        recommendations,
        timestamp: Date.now(),
        interestHash,
      }
      cacheRef.current = newCache
      saveCacheToStorage(newCache, userIdRef.current)

      setRecommendations(recommendations)
      hasFetchedRef.current = true
    } catch (err) {
      console.error('Failed to fetch recommendations:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch recommendations'))
    } finally {
      setIsLoading(false)
    }
  }, [interestHash])

  // Fetch on mount only - recommendations refresh based on 24-hour cache, not on every user action
  useEffect(() => {
    // Check if we have a valid (non-expired) cache
    const cache = cacheRef.current
    if (cache) {
      const isExpired = Date.now() - cache.timestamp > CACHE_DURATION
      if (!isExpired) {
        // Cache is still valid, mark as fetched and don't refetch
        hasFetchedRef.current = true
        setIsLoading(false)
        return
      }
    }

    // No cache or cache expired, fetch new recommendations
    if (!hasFetchedRef.current) {
      fetchRecommendations()
    }
  }, [fetchRecommendations])

  // Note: Removed the effect that re-fetched on interestHash changes
  // Recommendations should only refresh after 24 hours, not on every favorite/chat/play action

  // Manual refresh function (bypasses cache)
  const refresh = useCallback(() => {
    fetchRecommendations(true)
  }, [fetchRecommendations])

  return {
    recommendations,
    isLoading,
    error,
    refresh,
  }
}
