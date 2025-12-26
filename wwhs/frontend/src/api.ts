const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export interface SearchResult {
  text: string
  file: string
  start_time: string
  start_seconds: number
  series: string
  score: number
  audio_url?: string
  // Enrichment fields
  summary?: string
  parent_topics?: string[]
  parent_conditions?: string[]
  specific_condition_ids?: string[]
  scripture_ids?: string[]
}

export interface SearchResponse {
  answer: string | null  // LLM-synthesized answer
  suggestions: string[]  // AI-generated follow-up suggestions
  top_result: SearchResult | null
  similar_results: SearchResult[]
}

export async function searchApi(
  query: string,
  queryHistory?: string[],
  deepDive: boolean = false
): Promise<SearchResponse> {
  const response = await fetch(`${API_BASE}/api/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      query_history: queryHistory,
      top_k: 20,
      deep_dive: deepDive
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Search failed' }))
    throw new Error(error.detail || 'Search failed')
  }

  return response.json()
}

export async function getAudioUrl(filename: string): Promise<string> {
  const response = await fetch(`${API_BASE}/api/audio/${encodeURIComponent(filename)}`)

  if (!response.ok) {
    throw new Error('Failed to get audio URL')
  }

  const data = await response.json()
  return data.url
}

export async function summarizeApi(text: string, file: string, startTime: string): Promise<{ summary: string; topic: string }> {
  const response = await fetch(`${API_BASE}/api/summarize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text,
      file,
      start_time: startTime
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Summarize failed' }))
    throw new Error(error.detail || 'Summarize failed')
  }

  return response.json()
}

export interface SermonSummaryResponse {
  summary: string
  topic: string
  duration_minutes: number
  segments_sampled: number
  total_segments: number
}

export async function sermonSummaryApi(filename: string): Promise<SermonSummaryResponse> {
  const response = await fetch(`${API_BASE}/api/sermon-summary`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ filename }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Sermon summary failed' }))
    throw new Error(error.detail || 'Sermon summary failed')
  }

  return response.json()
}

export interface TranscriptSegment {
  text: string
  start_seconds: number
  start_time: string
}

export interface TranscriptResponse {
  filename: string
  segments: TranscriptSegment[]
  total_segments: number
}

export async function transcriptApi(filename: string): Promise<TranscriptResponse> {
  const response = await fetch(`${API_BASE}/api/transcript`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ filename }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Transcript fetch failed' }))
    throw new Error(error.detail || 'Transcript fetch failed')
  }

  return response.json()
}

/**
 * Search by topic for hero card recommendations
 * Returns search results filtered by topic
 */
export async function searchByTopic(
  topic: string,
  limit: number = 3,
  excludeFiles: string[] = []
): Promise<SearchResult[]> {
  const response = await fetch(`${API_BASE}/api/search`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: topic, // Use topic as query for semantic relevance
      top_k: limit + excludeFiles.length + 10, // Request extra to filter
      topic: topic, // Filter by topic
    }),
  })

  if (!response.ok) {
    throw new Error('Failed to search by topic')
  }

  const data: SearchResponse = await response.json()

  // Combine top_result and similar_results
  const allResults: SearchResult[] = []
  if (data.top_result) {
    allResults.push(data.top_result)
  }
  allResults.push(...data.similar_results)

  // Filter out excluded files and dedupe by file
  const excludeSet = new Set(excludeFiles)
  const seenFiles = new Set<string>()
  const filtered: SearchResult[] = []

  for (const result of allResults) {
    if (excludeSet.has(result.file)) continue
    if (seenFiles.has(result.file)) continue
    seenFiles.add(result.file)
    filtered.push(result)
    if (filtered.length >= limit) break
  }

  return filtered
}

/**
 * Generate a catchy title from a summary using Gemini
 */
export async function generateTitle(summary: string): Promise<string> {
  const response = await fetch(`${API_BASE}/api/generate-title`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ summary }),
  })

  if (!response.ok) {
    throw new Error('Failed to generate title')
  }

  const data = await response.json()
  return data.title
}

// Flash Course types and API
export interface FlashCard {
  title: string              // Chapter title (e.g., "The Role of Faith")
  teaching: string           // ~100 word expanded teaching
  quote: string              // Key quote from the clip
  scripture_ids: string[]    // Scripture references from enrichment
  result_index: number       // Which result to reference (0-indexed)
}

export interface FlashCourseResponse {
  course_title: string       // Main topic title
  cards: FlashCard[]         // 5 cards
  results: SearchResult[]    // Audio sources for playback
}

/**
 * Generate a Flash Course - a structured learning experience with swipeable flash cards
 */
export async function flashCourseApi(
  query: string,
  queryHistory?: string[]
): Promise<FlashCourseResponse> {
  const response = await fetch(`${API_BASE}/api/flash-course`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      query_history: queryHistory,
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Flash course generation failed' }))
    throw new Error(error.detail || 'Flash course generation failed')
  }

  return response.json()
}
