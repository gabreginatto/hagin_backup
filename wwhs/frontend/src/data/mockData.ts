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
    description: 'Browse 500+ topics in 12 categories',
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
// Counts from enriched_metadata_final.json parent_conditions
export const mockTestimonyConditions: TestimonyCondition[] = [
  {
    id: 'general_sickness',
    label: 'Physical Healing',
    icon: '🩹',
    iconBgColor: 'teal',
    storyCount: 10899,
  },
  {
    id: 'life_death',
    label: 'Life & Death Miracles',
    icon: '✨',
    iconBgColor: 'yellow',
    storyCount: 4594,
  },
  {
    id: 'disabilities',
    label: 'Disabilities & Paralysis',
    icon: '🦽',
    iconBgColor: 'indigo',
    storyCount: 3684,
  },
  {
    id: 'blindness_deafness',
    label: 'Blindness & Deafness',
    icon: '👁️',
    iconBgColor: 'purple',
    storyCount: 3516,
  },
  {
    id: 'cancer',
    label: 'Cancer & Terminal Illness',
    icon: '🏥',
    iconBgColor: 'blue',
    storyCount: 3479,
  },
  {
    id: 'financial',
    label: 'Financial Breakthrough',
    icon: '📈',
    iconBgColor: 'green',
    storyCount: 2782,
  },
  {
    id: 'deliverance',
    label: 'Deliverance & Addiction',
    icon: '⛓️',
    iconBgColor: 'amber',
    storyCount: 2565,
  },
  {
    id: 'mental_emotional',
    label: 'Mental & Emotional Health',
    icon: '🧠',
    iconBgColor: 'purple',
    storyCount: 1755,
  },
  {
    id: 'family_marriage',
    label: 'Family & Marriage',
    icon: '💕',
    iconBgColor: 'pink',
    storyCount: 1562,
  },
  {
    id: 'heart_blood',
    label: 'Heart & Blood Conditions',
    icon: '❤️',
    iconBgColor: 'pink',
    storyCount: 1193,
  },
]

// Topic categories for the Topics drawer (12 categories from enrichment)
export const mockTopicCategories: TopicCategory[] = [
  {
    id: 'ministry_leadership',
    label: 'Ministry & Leadership',
    icon: '🏛️',
    iconBgColor: 'purple',
    sermonCount: 1181,
  },
  {
    id: 'gifts_of_the_spirit',
    label: 'Gifts of the Spirit',
    icon: '🎁',
    iconBgColor: 'amber',
    sermonCount: 744,
  },
  {
    id: 'visions_supernatural',
    label: 'Visions & The Supernatural',
    icon: '👁️',
    iconBgColor: 'indigo',
    sermonCount: 647,
  },
  {
    id: 'the_holy_spirit',
    label: 'The Holy Spirit',
    icon: '🕊️',
    iconBgColor: 'blue',
    sermonCount: 615,
  },
  {
    id: 'identity_in_christ',
    label: 'Identity in Christ',
    icon: '🧠',
    iconBgColor: 'teal',
    sermonCount: 426,
  },
  {
    id: 'faith',
    label: 'Faith',
    icon: '🛡️',
    iconBgColor: 'amber',
    sermonCount: 412,
  },
  {
    id: 'demons_deliverance',
    label: 'Demons & Deliverance',
    icon: '⛓️',
    iconBgColor: 'purple',
    sermonCount: 372,
  },
  {
    id: 'the_love_walk',
    label: 'The Love Walk',
    icon: '❤️',
    iconBgColor: 'pink',
    sermonCount: 328,
  },
  {
    id: 'prayer',
    label: 'Prayer',
    icon: '🙏',
    iconBgColor: 'indigo',
    sermonCount: 228,
  },
  {
    id: 'finances_prosperity',
    label: 'Finances & Prosperity',
    icon: '💰',
    iconBgColor: 'green',
    sermonCount: 115,
  },
  {
    id: 'believers_authority',
    label: "The Believer's Authority",
    icon: '⚡',
    iconBgColor: 'yellow',
    sermonCount: 66,
  },
  {
    id: 'healing',
    label: 'Healing',
    icon: '🩺',
    iconBgColor: 'green',
    sermonCount: 57,
  },
]

// Bible books with chapter counts and standard abbreviations
export const bibleBooks: BibleBook[] = [
  // Old Testament (39 books)
  { id: 'genesis', name: 'Genesis', abbrev: 'Gen', chapters: 50, testament: 'old' },
  { id: 'exodus', name: 'Exodus', abbrev: 'Exod', chapters: 40, testament: 'old' },
  { id: 'leviticus', name: 'Leviticus', abbrev: 'Lev', chapters: 27, testament: 'old' },
  { id: 'numbers', name: 'Numbers', abbrev: 'Num', chapters: 36, testament: 'old' },
  { id: 'deuteronomy', name: 'Deuteronomy', abbrev: 'Deut', chapters: 34, testament: 'old' },
  { id: 'joshua', name: 'Joshua', abbrev: 'Josh', chapters: 24, testament: 'old' },
  { id: 'judges', name: 'Judges', abbrev: 'Judg', chapters: 21, testament: 'old' },
  { id: 'ruth', name: 'Ruth', abbrev: 'Ruth', chapters: 4, testament: 'old' },
  { id: '1-samuel', name: '1 Samuel', abbrev: '1 Sam', chapters: 31, testament: 'old' },
  { id: '2-samuel', name: '2 Samuel', abbrev: '2 Sam', chapters: 24, testament: 'old' },
  { id: '1-kings', name: '1 Kings', abbrev: '1 Kgs', chapters: 22, testament: 'old' },
  { id: '2-kings', name: '2 Kings', abbrev: '2 Kgs', chapters: 25, testament: 'old' },
  { id: '1-chronicles', name: '1 Chronicles', abbrev: '1 Chr', chapters: 29, testament: 'old' },
  { id: '2-chronicles', name: '2 Chronicles', abbrev: '2 Chr', chapters: 36, testament: 'old' },
  { id: 'ezra', name: 'Ezra', abbrev: 'Ezra', chapters: 10, testament: 'old' },
  { id: 'nehemiah', name: 'Nehemiah', abbrev: 'Neh', chapters: 13, testament: 'old' },
  { id: 'esther', name: 'Esther', abbrev: 'Esth', chapters: 10, testament: 'old' },
  { id: 'job', name: 'Job', abbrev: 'Job', chapters: 42, testament: 'old' },
  { id: 'psalms', name: 'Psalms', abbrev: 'Ps', chapters: 150, testament: 'old' },
  { id: 'proverbs', name: 'Proverbs', abbrev: 'Prov', chapters: 31, testament: 'old' },
  { id: 'ecclesiastes', name: 'Ecclesiastes', abbrev: 'Eccl', chapters: 12, testament: 'old' },
  { id: 'song-of-solomon', name: 'Song of Solomon', abbrev: 'Song', chapters: 8, testament: 'old' },
  { id: 'isaiah', name: 'Isaiah', abbrev: 'Isa', chapters: 66, testament: 'old' },
  { id: 'jeremiah', name: 'Jeremiah', abbrev: 'Jer', chapters: 52, testament: 'old' },
  { id: 'lamentations', name: 'Lamentations', abbrev: 'Lam', chapters: 5, testament: 'old' },
  { id: 'ezekiel', name: 'Ezekiel', abbrev: 'Ezek', chapters: 48, testament: 'old' },
  { id: 'daniel', name: 'Daniel', abbrev: 'Dan', chapters: 12, testament: 'old' },
  { id: 'hosea', name: 'Hosea', abbrev: 'Hos', chapters: 14, testament: 'old' },
  { id: 'joel', name: 'Joel', abbrev: 'Joel', chapters: 3, testament: 'old' },
  { id: 'amos', name: 'Amos', abbrev: 'Amos', chapters: 9, testament: 'old' },
  { id: 'obadiah', name: 'Obadiah', abbrev: 'Obad', chapters: 1, testament: 'old' },
  { id: 'jonah', name: 'Jonah', abbrev: 'Jonah', chapters: 4, testament: 'old' },
  { id: 'micah', name: 'Micah', abbrev: 'Mic', chapters: 7, testament: 'old' },
  { id: 'nahum', name: 'Nahum', abbrev: 'Nah', chapters: 3, testament: 'old' },
  { id: 'habakkuk', name: 'Habakkuk', abbrev: 'Hab', chapters: 3, testament: 'old' },
  { id: 'zephaniah', name: 'Zephaniah', abbrev: 'Zeph', chapters: 3, testament: 'old' },
  { id: 'haggai', name: 'Haggai', abbrev: 'Hag', chapters: 2, testament: 'old' },
  { id: 'zechariah', name: 'Zechariah', abbrev: 'Zech', chapters: 14, testament: 'old' },
  { id: 'malachi', name: 'Malachi', abbrev: 'Mal', chapters: 4, testament: 'old' },
  // New Testament (27 books)
  { id: 'matthew', name: 'Matthew', abbrev: 'Matt', chapters: 28, testament: 'new' },
  { id: 'mark', name: 'Mark', abbrev: 'Mark', chapters: 16, testament: 'new' },
  { id: 'luke', name: 'Luke', abbrev: 'Luke', chapters: 24, testament: 'new' },
  { id: 'john', name: 'John', abbrev: 'John', chapters: 21, testament: 'new' },
  { id: 'acts', name: 'Acts', abbrev: 'Acts', chapters: 28, testament: 'new' },
  { id: 'romans', name: 'Romans', abbrev: 'Rom', chapters: 16, testament: 'new' },
  { id: '1-corinthians', name: '1 Corinthians', abbrev: '1 Cor', chapters: 16, testament: 'new' },
  { id: '2-corinthians', name: '2 Corinthians', abbrev: '2 Cor', chapters: 13, testament: 'new' },
  { id: 'galatians', name: 'Galatians', abbrev: 'Gal', chapters: 6, testament: 'new' },
  { id: 'ephesians', name: 'Ephesians', abbrev: 'Eph', chapters: 6, testament: 'new' },
  { id: 'philippians', name: 'Philippians', abbrev: 'Phil', chapters: 4, testament: 'new' },
  { id: 'colossians', name: 'Colossians', abbrev: 'Col', chapters: 4, testament: 'new' },
  { id: '1-thessalonians', name: '1 Thessalonians', abbrev: '1 Thess', chapters: 5, testament: 'new' },
  { id: '2-thessalonians', name: '2 Thessalonians', abbrev: '2 Thess', chapters: 3, testament: 'new' },
  { id: '1-timothy', name: '1 Timothy', abbrev: '1 Tim', chapters: 6, testament: 'new' },
  { id: '2-timothy', name: '2 Timothy', abbrev: '2 Tim', chapters: 4, testament: 'new' },
  { id: 'titus', name: 'Titus', abbrev: 'Titus', chapters: 3, testament: 'new' },
  { id: 'philemon', name: 'Philemon', abbrev: 'Phlm', chapters: 1, testament: 'new' },
  { id: 'hebrews', name: 'Hebrews', abbrev: 'Heb', chapters: 13, testament: 'new' },
  { id: 'james', name: 'James', abbrev: 'Jas', chapters: 5, testament: 'new' },
  { id: '1-peter', name: '1 Peter', abbrev: '1 Pet', chapters: 5, testament: 'new' },
  { id: '2-peter', name: '2 Peter', abbrev: '2 Pet', chapters: 3, testament: 'new' },
  { id: '1-john', name: '1 John', abbrev: '1 John', chapters: 5, testament: 'new' },
  { id: '2-john', name: '2 John', abbrev: '2 John', chapters: 1, testament: 'new' },
  { id: '3-john', name: '3 John', abbrev: '3 John', chapters: 1, testament: 'new' },
  { id: 'jude', name: 'Jude', abbrev: 'Jude', chapters: 1, testament: 'new' },
  { id: 'revelation', name: 'Revelation', abbrev: 'Rev', chapters: 22, testament: 'new' },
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
