import type { FeaturedSermon, FilterCategory, PlaybackHistoryItem, TestimonyCondition, TopicCategory } from '../types/home'

// Featured Sermons for "Sermon of the Day" carousel
// Using real filenames from the archive
export const mockFeaturedSermons: FeaturedSermon[] = [
  {
    id: 'featured-1',
    title: 'The Authority of the Believer',
    description: 'Discover the spiritual authority that belongs to every born-again believer through Jesus Christ.',
    file: 'Kenneth E Hagin - Single Messages - 25 - How To Write Your Own Ticket With God.mp3',
    durationMinutes: 45,
    topic: 'Faith',
  },
  {
    id: 'featured-2',
    title: 'The Spirit of Man',
    description: 'Understanding the human spirit and how it relates to the Holy Spirit.',
    file: '01 Spiritology - The Spirit of Man  - Kenneth E Hagin.mp3',
    durationMinutes: 52,
    topic: 'Holy Spirit',
  },
  {
    id: 'featured-3',
    title: 'My Personal Testimony',
    description: 'Kenneth E Hagin shares his powerful testimony of healing and salvation.',
    file: 'Kenneth E Hagin - Single Messages - 33 - My Personal Testimony.mp3',
    durationMinutes: 38,
    topic: 'Testimony',
    scriptureRef: 'Mark 11:23-24',
  },
]

// Quick Filter Categories
export const mockFilterCategories: FilterCategory[] = [
  {
    id: 'scripture',
    label: 'Scripture',
    icon: '📖',
    description: 'Browse by Bible references',
  },
  {
    id: 'topics',
    label: 'Topics',
    icon: '🔥',
    description: 'Browse 180 topics in 18 categories',
  },
  {
    id: 'stories',
    label: 'Stories',
    icon: '🗣️',
    description: 'Personal testimonies and illustrations',
  },
]

// Sample playback history for development testing
export const mockPlaybackHistory: PlaybackHistoryItem[] = [
  {
    id: 'history-1',
    file: 'Kenneth E Hagin - Single Messages - 25 - How To Write Your Own Ticket With God.mp3',
    title: 'How To Write Your Own Ticket With God',
    series: 'Single Messages',
    currentTime: 1980, // 33 minutes in
    duration: 2700, // 45 minutes total
    lastPlayedAt: Date.now() - 1000 * 60 * 30, // 30 minutes ago
    isCompleted: false,
  },
  {
    id: 'history-2',
    file: '01 Spiritology - The Spirit of Man  - Kenneth E Hagin.mp3',
    title: 'The Spirit of Man',
    series: 'Spiritology',
    currentTime: 1200, // 20 minutes in
    duration: 3120, // 52 minutes total
    lastPlayedAt: Date.now() - 1000 * 60 * 60 * 24 * 2, // 2 days ago
    isCompleted: false,
  },
  {
    id: 'history-3',
    file: 'Kenneth E Hagin - Single Messages - 33 - My Personal Testimony.mp3',
    title: 'My Personal Testimony',
    series: 'Single Messages',
    currentTime: 720, // 12 minutes in
    duration: 2280, // 38 minutes total
    lastPlayedAt: Date.now() - 1000 * 60 * 60 * 24 * 5, // 5 days ago
    isCompleted: false,
  },
]

// Testimony conditions for the Stories drawer
export const mockTestimonyConditions: TestimonyCondition[] = [
  {
    id: 'cancer',
    label: 'Cancer & Tumors',
    icon: '🏥',
    iconBgColor: 'blue',
    storyCount: 42,
  },
  {
    id: 'depression',
    label: 'Depression & Anxiety',
    icon: '🧠',
    iconBgColor: 'purple',
    storyCount: 18,
  },
  {
    id: 'addiction',
    label: 'Addiction Deliverance',
    icon: '⛓️',
    iconBgColor: 'amber',
    storyCount: 31,
  },
  {
    id: 'financial',
    label: 'Financial Breakthrough',
    icon: '📈',
    iconBgColor: 'green',
    storyCount: 120,
  },
  {
    id: 'relationships',
    label: 'Marriage & Relationships',
    icon: '💕',
    iconBgColor: 'pink',
    storyCount: 45,
  },
  {
    id: 'healing',
    label: 'Physical Healing',
    icon: '🩹',
    iconBgColor: 'teal',
    storyCount: 89,
  },
  {
    id: 'faith',
    label: 'Growing in Faith',
    icon: '✨',
    iconBgColor: 'yellow',
    storyCount: 156,
  },
  {
    id: 'salvation',
    label: 'Salvation Stories',
    icon: '🙏',
    iconBgColor: 'indigo',
    storyCount: 67,
  },
]

// Topic categories for the Topics drawer
export const mockTopicCategories: TopicCategory[] = [
  {
    id: 'faith',
    label: 'Faith & Believing',
    icon: '🔥',
    iconBgColor: 'amber',
    sermonCount: 245,
  },
  {
    id: 'healing',
    label: 'Divine Healing',
    icon: '💪',
    iconBgColor: 'green',
    sermonCount: 189,
  },
  {
    id: 'holy-spirit',
    label: 'Holy Spirit',
    icon: '🕊️',
    iconBgColor: 'blue',
    sermonCount: 156,
  },
  {
    id: 'authority',
    label: 'Authority of the Believer',
    icon: '👑',
    iconBgColor: 'purple',
    sermonCount: 98,
  },
  {
    id: 'prayer',
    label: 'Prayer & Intercession',
    icon: '🙏',
    iconBgColor: 'indigo',
    sermonCount: 134,
  },
  {
    id: 'word',
    label: 'The Word of God',
    icon: '📖',
    iconBgColor: 'teal',
    sermonCount: 167,
  },
  {
    id: 'prosperity',
    label: 'Prosperity & Provision',
    icon: '💰',
    iconBgColor: 'yellow',
    sermonCount: 112,
  },
  {
    id: 'spiritual-growth',
    label: 'Spiritual Growth',
    icon: '🌱',
    iconBgColor: 'green',
    sermonCount: 203,
  },
  {
    id: 'love',
    label: 'Love & Relationships',
    icon: '❤️',
    iconBgColor: 'pink',
    sermonCount: 78,
  },
  {
    id: 'ministry',
    label: 'Ministry & Calling',
    icon: '⭐',
    iconBgColor: 'amber',
    sermonCount: 145,
  },
]

// Helper to format time remaining
export function formatTimeRemaining(currentTime: number, duration: number): string {
  const remainingSeconds = Math.max(0, duration - currentTime)
  const minutes = Math.floor(remainingSeconds / 60)
  if (minutes < 60) {
    return `${minutes}m left`
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return `${hours}h ${mins}m left`
}

// Helper to format duration
export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} mins`
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

// Helper to extract title from filename
export function extractTitleFromFilename(filename: string): string {
  // Remove extension
  let title = filename.replace(/\.mp3$/i, '')
  // Remove common prefixes like "Kenneth E Hagin - "
  title = title.replace(/^Kenneth E Hagin - /, '')
  // Remove series numbering like "01 ", "Single Messages - 25 - "
  title = title.replace(/^\d+\s*[-–]?\s*/, '')
  title = title.replace(/^[^-]+ - \d+ - /, '')
  return title.trim()
}
