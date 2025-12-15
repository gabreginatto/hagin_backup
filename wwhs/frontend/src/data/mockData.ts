import type { FeaturedSermon, FilterCategory, PlaybackHistoryItem, TestimonyCondition, TopicCategory, BibleBook } from '../types/home'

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

// Bible books with chapter counts
export const bibleBooks: BibleBook[] = [
  // Old Testament (39 books)
  { id: 'genesis', name: 'Genesis', chapters: 50, testament: 'old' },
  { id: 'exodus', name: 'Exodus', chapters: 40, testament: 'old' },
  { id: 'leviticus', name: 'Leviticus', chapters: 27, testament: 'old' },
  { id: 'numbers', name: 'Numbers', chapters: 36, testament: 'old' },
  { id: 'deuteronomy', name: 'Deuteronomy', chapters: 34, testament: 'old' },
  { id: 'joshua', name: 'Joshua', chapters: 24, testament: 'old' },
  { id: 'judges', name: 'Judges', chapters: 21, testament: 'old' },
  { id: 'ruth', name: 'Ruth', chapters: 4, testament: 'old' },
  { id: '1-samuel', name: '1 Samuel', chapters: 31, testament: 'old' },
  { id: '2-samuel', name: '2 Samuel', chapters: 24, testament: 'old' },
  { id: '1-kings', name: '1 Kings', chapters: 22, testament: 'old' },
  { id: '2-kings', name: '2 Kings', chapters: 25, testament: 'old' },
  { id: '1-chronicles', name: '1 Chronicles', chapters: 29, testament: 'old' },
  { id: '2-chronicles', name: '2 Chronicles', chapters: 36, testament: 'old' },
  { id: 'ezra', name: 'Ezra', chapters: 10, testament: 'old' },
  { id: 'nehemiah', name: 'Nehemiah', chapters: 13, testament: 'old' },
  { id: 'esther', name: 'Esther', chapters: 10, testament: 'old' },
  { id: 'job', name: 'Job', chapters: 42, testament: 'old' },
  { id: 'psalms', name: 'Psalms', chapters: 150, testament: 'old' },
  { id: 'proverbs', name: 'Proverbs', chapters: 31, testament: 'old' },
  { id: 'ecclesiastes', name: 'Ecclesiastes', chapters: 12, testament: 'old' },
  { id: 'song-of-solomon', name: 'Song of Solomon', chapters: 8, testament: 'old' },
  { id: 'isaiah', name: 'Isaiah', chapters: 66, testament: 'old' },
  { id: 'jeremiah', name: 'Jeremiah', chapters: 52, testament: 'old' },
  { id: 'lamentations', name: 'Lamentations', chapters: 5, testament: 'old' },
  { id: 'ezekiel', name: 'Ezekiel', chapters: 48, testament: 'old' },
  { id: 'daniel', name: 'Daniel', chapters: 12, testament: 'old' },
  { id: 'hosea', name: 'Hosea', chapters: 14, testament: 'old' },
  { id: 'joel', name: 'Joel', chapters: 3, testament: 'old' },
  { id: 'amos', name: 'Amos', chapters: 9, testament: 'old' },
  { id: 'obadiah', name: 'Obadiah', chapters: 1, testament: 'old' },
  { id: 'jonah', name: 'Jonah', chapters: 4, testament: 'old' },
  { id: 'micah', name: 'Micah', chapters: 7, testament: 'old' },
  { id: 'nahum', name: 'Nahum', chapters: 3, testament: 'old' },
  { id: 'habakkuk', name: 'Habakkuk', chapters: 3, testament: 'old' },
  { id: 'zephaniah', name: 'Zephaniah', chapters: 3, testament: 'old' },
  { id: 'haggai', name: 'Haggai', chapters: 2, testament: 'old' },
  { id: 'zechariah', name: 'Zechariah', chapters: 14, testament: 'old' },
  { id: 'malachi', name: 'Malachi', chapters: 4, testament: 'old' },
  // New Testament (27 books)
  { id: 'matthew', name: 'Matthew', chapters: 28, testament: 'new' },
  { id: 'mark', name: 'Mark', chapters: 16, testament: 'new' },
  { id: 'luke', name: 'Luke', chapters: 24, testament: 'new' },
  { id: 'john', name: 'John', chapters: 21, testament: 'new' },
  { id: 'acts', name: 'Acts', chapters: 28, testament: 'new' },
  { id: 'romans', name: 'Romans', chapters: 16, testament: 'new' },
  { id: '1-corinthians', name: '1 Corinthians', chapters: 16, testament: 'new' },
  { id: '2-corinthians', name: '2 Corinthians', chapters: 13, testament: 'new' },
  { id: 'galatians', name: 'Galatians', chapters: 6, testament: 'new' },
  { id: 'ephesians', name: 'Ephesians', chapters: 6, testament: 'new' },
  { id: 'philippians', name: 'Philippians', chapters: 4, testament: 'new' },
  { id: 'colossians', name: 'Colossians', chapters: 4, testament: 'new' },
  { id: '1-thessalonians', name: '1 Thessalonians', chapters: 5, testament: 'new' },
  { id: '2-thessalonians', name: '2 Thessalonians', chapters: 3, testament: 'new' },
  { id: '1-timothy', name: '1 Timothy', chapters: 6, testament: 'new' },
  { id: '2-timothy', name: '2 Timothy', chapters: 4, testament: 'new' },
  { id: 'titus', name: 'Titus', chapters: 3, testament: 'new' },
  { id: 'philemon', name: 'Philemon', chapters: 1, testament: 'new' },
  { id: 'hebrews', name: 'Hebrews', chapters: 13, testament: 'new' },
  { id: 'james', name: 'James', chapters: 5, testament: 'new' },
  { id: '1-peter', name: '1 Peter', chapters: 5, testament: 'new' },
  { id: '2-peter', name: '2 Peter', chapters: 3, testament: 'new' },
  { id: '1-john', name: '1 John', chapters: 5, testament: 'new' },
  { id: '2-john', name: '2 John', chapters: 1, testament: 'new' },
  { id: '3-john', name: '3 John', chapters: 1, testament: 'new' },
  { id: 'jude', name: 'Jude', chapters: 1, testament: 'new' },
  { id: 'revelation', name: 'Revelation', chapters: 22, testament: 'new' },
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
