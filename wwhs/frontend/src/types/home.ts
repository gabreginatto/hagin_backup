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

export interface HeroFlashCourse {
  id: string
  type: 'flash_course'
  title: string
  description: string
  query: string  // Used to open the flash course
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
  _firestoreId?: string  // Internal: safe Firestore document ID (no slashes)
}

export interface StoredPlaybackHistory {
  version: number
  items: PlaybackHistoryItem[]
  lastUpdated: number
}

export interface TestimonyCondition {
  id: string
  label: string
  icon: string           // Emoji icon for display
  iconBgColor: string    // CSS color class (e.g., 'blue', 'purple')
  storyCount: number     // Number of testimonies
}

export interface TopicCategory {
  id: string
  label: string
  icon: string           // Emoji icon for display
  iconBgColor: string    // CSS color class
  sermonCount: number    // Number of sermons on this topic
}

export interface BibleBook {
  id: string
  name: string
  abbrev: string           // Standard abbreviation (e.g., "Gen", "Exod", "Matt", "John")
  chapters: number
  testament: 'old' | 'new'
}
