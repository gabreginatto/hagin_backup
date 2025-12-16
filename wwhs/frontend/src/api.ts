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
