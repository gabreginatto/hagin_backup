// Types for the Home Page components

export interface FeaturedSermon {
  id: string
  title: string
  description: string
  file: string
  durationMinutes: number
  topic?: string
  scriptureRef?: string
}

export interface FilterCategory {
  id: string
  label: string
  icon: string
  description: string
}

export interface PlaybackHistoryItem {
  id: string
  file: string
  title: string
  series?: string
  currentTime: number
  duration: number
  lastPlayedAt: number
  isCompleted: boolean
}

export interface StoredPlaybackHistory {
  version: number
  items: PlaybackHistoryItem[]
  lastUpdated: number
}
