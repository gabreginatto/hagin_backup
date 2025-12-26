import { useState, useMemo } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { usePlaybackHistory } from '../../hooks/usePlaybackHistory'
import { useFavorites } from '../../hooks/useFavorites'
import { useRecommendations } from '../../hooks/useRecommendations'
import { mockFeaturedSermons, mockFilterCategories } from '../../data/mockData'
import { SermonOfTheDay } from './SermonOfTheDay'
import { QuickFilterButtons } from './QuickFilterButtons'
import { JumpBackIn } from './JumpBackIn'
import { HomeSearchBar } from './HomeSearchBar'
import { TestimoniesDrawer } from './TestimoniesDrawer'
import { TopicsDrawer } from './TopicsDrawer'
import { ScriptureDrawer } from './ScriptureDrawer'
import type { TestimonyCondition, TopicCategory, HeroFlashCourse } from '../../types/home'
import './HomePage.css'

type ViewMode = 'home' | 'search' | 'favorites' | 'profile' | 'library' | 'history'

interface SearchFilter {
  type: string
  value: string
  label: string
}

interface HomePageProps {
  setViewMode: (mode: ViewMode) => void
  onSearchWithFilter?: (filter: SearchFilter) => void
  onOpenChatHistory?: () => void
  onSeeAllHistory?: () => void
  onOpenFlashCourse?: (query: string) => void
}

export function HomePage({ setViewMode, onSearchWithFilter, onOpenChatHistory, onSeeAllHistory, onOpenFlashCourse }: HomePageProps) {
  const { user } = useAuth()
  const { getInProgress } = usePlaybackHistory()
  const { favorites } = useFavorites()
  const { recommendations, isLoading: isLoadingRecommendations } = useRecommendations()
  const [showTestimoniesDrawer, setShowTestimoniesDrawer] = useState(false)
  const [showTopicsDrawer, setShowTopicsDrawer] = useState(false)
  const [showScriptureDrawer, setShowScriptureDrawer] = useState(false)

  // Get real playback history, limited to 3 items for home page
  const inProgressItems = getInProgress().slice(0, 3)

  // Use personalized recommendations if available, fallback to mock data
  const heroSermons = recommendations.length > 0 ? recommendations : mockFeaturedSermons

  // Convert flash course favorites to hero items
  const flashCourseHeroItems: HeroFlashCourse[] = useMemo(() => {
    return favorites
      .filter(f => f.type === 'flash_course')
      .slice(0, 3) // Limit to 3 most recent
      .map(f => ({
        id: f.id,
        type: 'flash_course' as const,
        title: f.title || 'Flash Course',
        description: `A structured learning experience exploring "${f.query || 'faith'}" through Kenneth Hagin's teachings.`,
        query: f.query || ''
      }))
  }, [favorites])

  const handleFilterSelect = (categoryId: string) => {
    if (categoryId === 'stories') {
      setShowTestimoniesDrawer(true)
    } else if (categoryId === 'topics') {
      setShowTopicsDrawer(true)
    } else if (categoryId === 'scripture') {
      setShowScriptureDrawer(true)
    } else {
      // Placeholder - will navigate to browse views when implemented
      console.log(`Filter selected: ${categoryId}`)
    }
  }

  const handleConditionSelect = (condition: TestimonyCondition) => {
    setShowTestimoniesDrawer(false)
    // Navigate to search with the condition as a filter
    if (onSearchWithFilter) {
      onSearchWithFilter({
        type: 'testimony',
        value: condition.id,
        label: condition.label,
      })
    } else {
      // Fallback: just navigate to search
      setViewMode('search')
    }
  }

  const handleTopicSelect = (topic: TopicCategory) => {
    setShowTopicsDrawer(false)
    // Navigate to search with the topic as a filter
    if (onSearchWithFilter) {
      onSearchWithFilter({
        type: 'topic',
        value: topic.id,
        label: topic.label,
      })
    } else {
      // Fallback: just navigate to search
      setViewMode('search')
    }
  }

  const handleScriptureSelect = (bookAbbrev: string, chapter: number) => {
    setShowScriptureDrawer(false)
    // Navigate to search with the scripture reference as a filter
    if (onSearchWithFilter) {
      onSearchWithFilter({
        type: 'scripture',
        value: `${bookAbbrev}-${chapter}`,
        label: `${bookAbbrev} ${chapter}`,
      })
    } else {
      // Fallback: just navigate to search
      setViewMode('search')
    }
  }

  const handleSeeAllHistory = () => {
    if (onSeeAllHistory) {
      onSeeAllHistory()
    } else {
      setViewMode('history')
    }
  }

  const handleSearchTap = () => {
    setViewMode('search')
  }

  return (
    <div className="home-page">
      {/* Header */}
      <header className="home-header">
        <h1 className="home-logo" onClick={onOpenChatHistory} style={{ cursor: 'pointer' }}>WWHS</h1>
        <div className="home-header-actions">
          {/* Library Button */}
          <button
            className="home-nav-btn"
            onClick={() => setViewMode('library')}
            title="Library"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </button>
          {/* Favorites Button */}
          <button
            className="home-nav-btn"
            onClick={() => setViewMode('favorites')}
            title="Favorites"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
            {favorites.length > 0 && <span className="home-nav-badge">{favorites.length}</span>}
          </button>
          {/* Profile Button */}
          <button
            className="home-nav-btn home-profile-btn"
            onClick={() => setViewMode('profile')}
            title="Profile"
          >
            {user?.photoURL ? (
              <img src={user.photoURL} alt="" className="home-nav-avatar" />
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="home-content">
        <SermonOfTheDay
          sermons={heroSermons}
          flashCourses={flashCourseHeroItems}
          isLoadingRecommendations={isLoadingRecommendations}
          onOpenFlashCourse={onOpenFlashCourse}
        />

        <QuickFilterButtons
          categories={mockFilterCategories}
          onFilterSelect={handleFilterSelect}
        />

        <JumpBackIn
          items={inProgressItems}
          onSeeAll={handleSeeAllHistory}
        />
      </main>

      {/* Fixed Search Bar */}
      <HomeSearchBar onTap={handleSearchTap} />

      {/* Testimonies Drawer */}
      <TestimoniesDrawer
        isOpen={showTestimoniesDrawer}
        onClose={() => setShowTestimoniesDrawer(false)}
        onSelectCondition={handleConditionSelect}
      />

      {/* Topics Drawer */}
      <TopicsDrawer
        isOpen={showTopicsDrawer}
        onClose={() => setShowTopicsDrawer(false)}
        onSelectTopic={handleTopicSelect}
      />

      {/* Scripture Drawer */}
      <ScriptureDrawer
        isOpen={showScriptureDrawer}
        onClose={() => setShowScriptureDrawer(false)}
        onSelectScripture={handleScriptureSelect}
      />
    </div>
  )
}
