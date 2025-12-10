const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export interface SearchResult {
  text: string
  file: string
  start_time: string
  start_seconds: number
  series: string
  score: number
  audio_url?: string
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
