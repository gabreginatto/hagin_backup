/**
 * useRecommendations Hook
 * Fetches personalized hero card recommendations based on user interests
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useFavorites } from './useFavorites'
import { usePlaybackHistory } from './usePlaybackHistory'
import { useChatHistory } from './useChatHistory'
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

export interface RecommendedSermon extends FeaturedSermon {
  recommendationReason?: string
}

interface RecommendationsCache {
  recommendations: RecommendedSermon[]
  timestamp: number
  interestHash: string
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
  const { favorites } = useFavorites()
  const { history: playbackHistory } = usePlaybackHistory()
  const { chats: chatHistory } = useChatHistory()

  const [recommendations, setRecommendations] = useState<RecommendedSermon[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  // Cache ref to persist across renders
  const cacheRef = useRef<RecommendationsCache | null>(null)

  // Track if we've fetched at least once
  const hasFetchedRef = useRef(false)

  // Store data refs to avoid dependency issues
  const dataRef = useRef({ favorites, playbackHistory, chatHistory })
  dataRef.current = { favorites, playbackHistory, chatHistory }

  // Compute interest hash for cache validation
  const interestHash = useMemo(() => {
    return computeInterestHash(
      favorites.length,
      playbackHistory.length,
      chatHistory.length
    )
  }, [favorites.length, playbackHistory.length, chatHistory.length])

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

      // Update cache
      cacheRef.current = {
        recommendations,
        timestamp: Date.now(),
        interestHash,
      }

      setRecommendations(recommendations)
      hasFetchedRef.current = true
    } catch (err) {
      console.error('Failed to fetch recommendations:', err)
      setError(err instanceof Error ? err : new Error('Failed to fetch recommendations'))
    } finally {
      setIsLoading(false)
    }
  }, [interestHash])

  // Fetch on mount
  useEffect(() => {
    if (!hasFetchedRef.current) {
      fetchRecommendations()
    }
  }, [fetchRecommendations])

  // Re-fetch when interest hash changes (user data changed)
  useEffect(() => {
    if (hasFetchedRef.current) {
      fetchRecommendations()
    }
  }, [interestHash, fetchRecommendations])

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
