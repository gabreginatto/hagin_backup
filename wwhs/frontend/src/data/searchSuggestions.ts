// Search suggestions from curated topic taxonomy and testimony conditions
// Full datasets: 866 topics + 1,485 conditions = 2,351 total suggestions

import topicData from './topicSuggestions.json'
import conditionData from './conditionSuggestions.json'

export interface TopicSuggestion {
  id: string
  displayName: string
  category: string
  count: number
  searchTerms: string[]
  type?: 'topic' | 'condition'
  icon?: string
}

// Transform topic JSON to our interface
export const topicSuggestions: TopicSuggestion[] = topicData.suggestions.map((item: {
  id: string
  display_name: string
  search_variations: string[]
  parent_category: string
  count: number
}) => ({
  id: item.id,
  displayName: item.display_name,
  category: item.parent_category,
  count: item.count,
  searchTerms: item.search_variations,
  type: 'topic' as const,
}))

// Category icon mapping for conditions
const conditionCategoryIcons: Record<string, string> = {
  'General Sickness & Pain': '🩹',
  'Life & Death Miracles': '✨',
  'Cancer & Terminal Illness': '🏥',
  'Disabilities & Paralysis': '🦽',
  'Blindness & Deafness': '👁️',
  'Financial Breakthrough': '📈',
  'Deliverance & Addiction': '⛓️',
  'Mental & Emotional Health': '🧠',
  'Family & Marriage': '💕',
  'Heart & Blood Conditions': '❤️',
}

// Transform condition JSON to our interface
export const conditionSuggestions: TopicSuggestion[] = (conditionData as Array<{
  display_name: string
  search_variations: string[]
  parent_category: string
  count: number
}>).map((item, index) => ({
  id: `condition_${index}`,
  displayName: item.display_name,
  category: item.parent_category,
  count: item.count,
  searchTerms: item.search_variations,
  type: 'condition' as const,
  icon: conditionCategoryIcons[item.parent_category] || '🩹',
}))

// Categories for grouping
export const topicCategories = [
  'Faith',
  'Healing',
  'The Holy Spirit',
  'Prayer',
  "The Believer's Authority",
  'Gifts of the Spirit',
  'Visions & The Supernatural',
  'Demons & Deliverance',
  'Finances & Prosperity',
  'Ministry & Leadership',
  'Identity in Christ',
  'The Love Walk',
]

// Get random suggestions for welcome screen
export function getRandomSuggestions(count: number = 6): TopicSuggestion[] {
  const shuffled = [...topicSuggestions].sort(() => Math.random() - 0.5)
  return shuffled.slice(0, count)
}

// Get suggestions by category
export function getSuggestionsByCategory(category: string): TopicSuggestion[] {
  return topicSuggestions.filter(s => s.category === category)
}

// Search/filter suggestions based on user input (searches both topics and conditions)
export function filterSuggestions(query: string, limit: number = 8): TopicSuggestion[] {
  if (!query || query.length < 2) return []

  const lowerQuery = query.toLowerCase()

  // Filter topics
  const matchingTopics = topicSuggestions
    .filter(s =>
      s.displayName.toLowerCase().includes(lowerQuery) ||
      s.searchTerms.some(term => term.toLowerCase().includes(lowerQuery))
    )

  // Filter conditions
  const matchingConditions = conditionSuggestions
    .filter(s =>
      s.displayName.toLowerCase().includes(lowerQuery) ||
      s.searchTerms.some(term => term.toLowerCase().includes(lowerQuery))
    )

  // Combine and sort by count (most content first), then limit
  return [...matchingTopics, ...matchingConditions]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}

// Get top suggestions (most content)
export function getTopSuggestions(count: number = 10): TopicSuggestion[] {
  return topicSuggestions.slice(0, count)
}

// Map drawer labels to JSON parent_category values (for conditions)
const conditionLabelToCategory: Record<string, string> = {
  'Physical Healing': 'General Sickness & Pain',
  'Life & Death Miracles': 'Life & Death Miracles',
  'Disabilities & Paralysis': 'Disabilities & Paralysis',
  'Blindness & Deafness': 'Blindness & Deafness',
  'Cancer & Terminal Illness': 'Cancer & Terminal Illness',
  'Financial Breakthrough': 'Financial Breakthrough',
  'Deliverance & Addiction': 'Deliverance & Addiction',
  'Mental & Emotional Health': 'Mental & Emotional Health',
  'Family & Marriage': 'Family & Marriage',
  'Heart & Blood Conditions': 'Heart & Blood Conditions',
}

// Get conditions by parent category label (for TestimoniesDrawer drill-down)
export function getConditionsByParent(parentLabel: string): TopicSuggestion[] {
  const category = conditionLabelToCategory[parentLabel] || parentLabel
  return conditionSuggestions
    .filter(s => s.category === category)
    .sort((a, b) => b.count - a.count)
}

// Get topics by parent category (for TopicsDrawer drill-down)
export function getTopicsByParent(parentLabel: string): TopicSuggestion[] {
  return topicSuggestions
    .filter(s => s.category === parentLabel)
    .sort((a, b) => b.count - a.count)
}
