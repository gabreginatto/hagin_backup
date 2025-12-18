/**
 * Interest Extraction Service
 * Extracts user interests from favorites, playback history, and chat history
 * to power personalized hero card recommendations.
 */

import type { FavoriteItem } from '../hooks/useFavorites'
import type { PlaybackHistoryItem } from '../types/home'
import type { SavedChat } from '../hooks/useChatHistory'

// Topic scoring weights - higher = stronger signal
const WEIGHTS = {
  FAVORITE_SERMON: 15,
  FAVORITE_EXCERPT: 12,
  FAVORITE_ANSWER: 10,
  COMPLETED_PLAYBACK: 12,
  IN_PROGRESS_PLAYBACK: 3,
  TOPIC_ONLY_SEARCH: 8,
  RECENT_QUERY: 4,
}

// Map topic IDs (from mockTopicCategories) to their labels (used in search)
const TOPIC_ID_TO_LABEL: Record<string, string> = {
  'ministry_leadership': 'Ministry & Leadership',
  'gifts_of_the_spirit': 'Gifts of the Spirit',
  'visions_supernatural': 'Visions & The Supernatural',
  'the_holy_spirit': 'The Holy Spirit',
  'identity_in_christ': 'Identity in Christ',
  'faith': 'Faith',
  'demons_deliverance': 'Demons & Deliverance',
  'the_love_walk': 'The Love Walk',
  'prayer': 'Prayer',
  'finances_prosperity': 'Finances & Prosperity',
  'believers_authority': "The Believer's Authority",
  'healing': 'Healing',
}

// Reverse mapping: label to ID
const TOPIC_LABEL_TO_ID: Record<string, string> = Object.fromEntries(
  Object.entries(TOPIC_ID_TO_LABEL).map(([id, label]) => [label.toLowerCase(), id])
)

// Group topics into categories for diversity selection
const TOPIC_CATEGORIES: Record<string, string[]> = {
  foundation: ['Faith', 'Prayer', 'Identity in Christ'],
  spiritual: ['The Holy Spirit', 'Gifts of the Spirit', 'Visions & The Supernatural'],
  application: ['Healing', 'Finances & Prosperity', 'Demons & Deliverance'],
  living: ['The Love Walk', 'Ministry & Leadership', "The Believer's Authority"],
}

// All available topics for cold start
const ALL_TOPICS = Object.values(TOPIC_ID_TO_LABEL)

export interface TopicScore {
  topic: string
  score: number
}

export interface UserInterests {
  topics: TopicScore[]
  excludeFiles: Set<string>
}

/**
 * Normalize a topic string to match our standard labels
 */
function normalizeTopic(topic: string): string | null {
  if (!topic) return null

  const lower = topic.toLowerCase().trim()

  // Direct match with label
  const directMatch = ALL_TOPICS.find(t => t.toLowerCase() === lower)
  if (directMatch) return directMatch

  // Match by ID
  const byId = TOPIC_ID_TO_LABEL[lower.replace(/\s+/g, '_')]
  if (byId) return byId

  // Partial match
  const partialMatch = ALL_TOPICS.find(t =>
    t.toLowerCase().includes(lower) || lower.includes(t.toLowerCase())
  )
  if (partialMatch) return partialMatch

  return null
}

/**
 * Extract topics from a FavoriteItem
 */
function extractTopicsFromFavorite(favorite: FavoriteItem): string[] {
  const topics: string[] = []

  // From sermon topic field
  if (favorite.type === 'sermon' && favorite.topic) {
    const normalized = normalizeTopic(favorite.topic)
    if (normalized) topics.push(normalized)
  }

  // From related results (answer type)
  if (favorite.relatedResults) {
    for (const result of favorite.relatedResults) {
      const parentTopics = (result as { parent_topics?: string[] }).parent_topics
      if (parentTopics) {
        for (const topic of parentTopics) {
          const normalized = normalizeTopic(topic)
          if (normalized) topics.push(normalized)
        }
      }
    }
  }

  return topics
}

/**
 * Infer topic from series name (basic heuristic)
 */
function inferTopicFromSeries(series: string): string | null {
  if (!series) return null

  const lower = series.toLowerCase()

  // Simple keyword matching
  if (lower.includes('spirit') || lower.includes('holy ghost')) return 'The Holy Spirit'
  if (lower.includes('faith')) return 'Faith'
  if (lower.includes('heal')) return 'Healing'
  if (lower.includes('pray')) return 'Prayer'
  if (lower.includes('love')) return 'The Love Walk'
  if (lower.includes('prosper') || lower.includes('financ')) return 'Finances & Prosperity'
  if (lower.includes('demon') || lower.includes('deliver')) return 'Demons & Deliverance'
  if (lower.includes('gift')) return 'Gifts of the Spirit'
  if (lower.includes('vision') || lower.includes('supernatural')) return 'Visions & The Supernatural'
  if (lower.includes('authority') || lower.includes('believer')) return "The Believer's Authority"
  if (lower.includes('identity') || lower.includes('christ')) return 'Identity in Christ'
  if (lower.includes('ministry') || lower.includes('leader')) return 'Ministry & Leadership'

  return null
}

/**
 * Extract user interests from all data sources
 */
export function extractUserInterests(
  favorites: FavoriteItem[],
  playbackHistory: PlaybackHistoryItem[],
  chatHistory: SavedChat[]
): UserInterests {
  const topicScores = new Map<string, number>()
  const excludeFiles = new Set<string>()

  // Helper to add score
  const addScore = (topic: string, score: number) => {
    const current = topicScores.get(topic) || 0
    topicScores.set(topic, current + score)
  }

  // 1. Extract from favorites (highest weight)
  for (const fav of favorites) {
    // Track files to exclude
    if (fav.file) excludeFiles.add(fav.file)

    // Get topics from favorite
    const topics = extractTopicsFromFavorite(fav)
    const weight = fav.type === 'sermon'
      ? WEIGHTS.FAVORITE_SERMON
      : fav.type === 'excerpt'
        ? WEIGHTS.FAVORITE_EXCERPT
        : WEIGHTS.FAVORITE_ANSWER

    for (const topic of topics) {
      addScore(topic, weight)
    }
  }

  // 2. Extract from playback history
  for (const item of playbackHistory) {
    // Track files to exclude
    excludeFiles.add(item.file)

    // Infer topic from series
    const topic = inferTopicFromSeries(item.series || '')
    if (topic) {
      const weight = item.isCompleted
        ? WEIGHTS.COMPLETED_PLAYBACK
        : WEIGHTS.IN_PROGRESS_PLAYBACK
      addScore(topic, weight)
    }
  }

  // 3. Extract from chat history
  for (const chat of chatHistory) {
    for (const turn of chat.turns) {
      // Topic-only searches have explicit topic labels
      if (turn.isTopicOnly && turn.topicLabel) {
        const normalized = normalizeTopic(turn.topicLabel)
        if (normalized) {
          addScore(normalized, WEIGHTS.TOPIC_ONLY_SEARCH)
        }
      }

      // Regular queries - try to extract topic keywords
      if (turn.query && !turn.isTopicOnly) {
        const topic = inferTopicFromQuery(turn.query)
        if (topic) {
          addScore(topic, WEIGHTS.RECENT_QUERY)
        }
      }
    }
  }

  // Sort by score
  const topics = Array.from(topicScores.entries())
    .map(([topic, score]) => ({ topic, score }))
    .sort((a, b) => b.score - a.score)

  return { topics, excludeFiles }
}

/**
 * Try to extract a topic from a search query
 */
function inferTopicFromQuery(query: string): string | null {
  if (!query) return null

  const lower = query.toLowerCase()

  // Check for topic keywords in query
  for (const [_id, label] of Object.entries(TOPIC_ID_TO_LABEL)) {
    if (lower.includes(label.toLowerCase())) {
      return label
    }
  }

  // Simple keyword matching
  return inferTopicFromSeries(query)
}

/**
 * Select diverse topics from scored list
 * Ensures we don't show 3 cards from the same category
 */
export function selectDiverseTopics(
  topicScores: TopicScore[],
  count: number = 3
): string[] {
  if (topicScores.length === 0) {
    return getColdStartTopics(count)
  }

  const selected: string[] = []
  const usedCategories = new Set<string>()

  // Find which category a topic belongs to
  const getCategoryForTopic = (topic: string): string | null => {
    for (const [category, topics] of Object.entries(TOPIC_CATEGORIES)) {
      if (topics.includes(topic)) return category
    }
    return null
  }

  // First pass: select from different categories
  for (const { topic } of topicScores) {
    if (selected.length >= count) break

    const category = getCategoryForTopic(topic)
    if (category && !usedCategories.has(category)) {
      selected.push(topic)
      usedCategories.add(category)
    }
  }

  // Second pass: fill remaining slots if needed
  if (selected.length < count) {
    for (const { topic } of topicScores) {
      if (selected.length >= count) break
      if (!selected.includes(topic)) {
        selected.push(topic)
      }
    }
  }

  // If still not enough, add from cold start
  if (selected.length < count) {
    const coldStart = getColdStartTopics(count - selected.length)
    for (const topic of coldStart) {
      if (!selected.includes(topic)) {
        selected.push(topic)
      }
      if (selected.length >= count) break
    }
  }

  return selected.slice(0, count)
}

/**
 * Get random diverse topics for cold start (no user history)
 */
export function getColdStartTopics(count: number = 3): string[] {
  // Popular/foundational topics for new users
  const popularTopics = [
    'Faith',
    'The Holy Spirit',
    'Healing',
    'Prayer',
    'Gifts of the Spirit',
    'Identity in Christ',
  ]

  // Shuffle using Fisher-Yates
  const shuffled = [...popularTopics]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled.slice(0, count)
}

/**
 * Check if user has any history
 */
export function hasUserHistory(
  favorites: FavoriteItem[],
  playbackHistory: PlaybackHistoryItem[],
  chatHistory: SavedChat[]
): boolean {
  return favorites.length > 0 || playbackHistory.length > 0 || chatHistory.length > 0
}
