import { useState, useEffect } from 'react'
import { useAudio } from '../../hooks/useAudio'
import { getAudioUrl } from '../../api'
import type { FeaturedSermon, HeroFlashCourse } from '../../types/home'
import { formatDuration } from '../../data/mockData'
import './SermonOfTheDay.css'

type HeroItem = FeaturedSermon | HeroFlashCourse

function isFlashCourse(item: HeroItem): item is HeroFlashCourse {
  return 'type' in item && item.type === 'flash_course'
}

interface SermonOfTheDayProps {
  sermons: FeaturedSermon[]
  flashCourses?: HeroFlashCourse[]
  isLoadingRecommendations?: boolean
  onOpenFlashCourse?: (query: string) => void
}

export function SermonOfTheDay({ sermons, flashCourses = [], isLoadingRecommendations = false, onOpenFlashCourse }: SermonOfTheDayProps) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const { play, currentPlayingId, isCurrentlyPlaying } = useAudio()

  // Combine flash courses (first) with sermons
  const allItems: HeroItem[] = [...flashCourses, ...sermons]

  const currentItem = allItems[currentIndex]
  const currentIsFlashCourse = currentItem && isFlashCourse(currentItem)
  const currentSermon = currentIsFlashCourse ? null : (currentItem as FeaturedSermon)
  const currentFlashCourse = currentIsFlashCourse ? (currentItem as HeroFlashCourse) : null
  const isThisPlaying = currentSermon && currentPlayingId === `featured-${currentSermon?.id}` && isCurrentlyPlaying

  // Auto-rotate carousel every 8 seconds (only if not playing)
  useEffect(() => {
    if (isThisPlaying || allItems.length <= 1) return

    const timer = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % allItems.length)
    }, 8000)

    return () => clearInterval(timer)
  }, [allItems.length, isThisPlaying])

  const handlePlay = async () => {
    if (!currentSermon || isLoading) return

    setIsLoading(true)
    try {
      const url = await getAudioUrl(currentSermon.file)
      await play(`featured-${currentSermon.id}`, url, 0, currentSermon.file)
    } catch (err) {
      console.error('Failed to play featured sermon:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const goToSlide = (index: number) => {
    setCurrentIndex(index)
  }

  const goToPrev = () => {
    setCurrentIndex(prev => (prev - 1 + allItems.length) % allItems.length)
  }

  const goToNext = () => {
    setCurrentIndex(prev => (prev + 1) % allItems.length)
  }

  const handleFlashCourseClick = () => {
    if (currentFlashCourse && onOpenFlashCourse) {
      onOpenFlashCourse(currentFlashCourse.query)
    }
  }

  // Check if this is a personalized recommendation (has recommendationReason)
  const isPersonalized = currentSermon && 'recommendationReason' in currentSermon

  if (!currentItem) return null

  // Show loading skeleton while fetching recommendations
  if (isLoadingRecommendations) {
    return (
      <section className="sermon-of-day">
        <div className="sermon-card sermon-card-loading">
          <div className="sermon-card-bg" />
          <div className="sermon-card-texture" />
          <div className="sermon-card-content">
            <div className="sermon-card-header">
              <span className="sermon-badge">
                <span className="sermon-badge-dot sermon-badge-dot-pulse" />
                Loading recommendations...
              </span>
            </div>
            <div className="sermon-card-body">
              <div className="sermon-title-skeleton" />
              <div className="sermon-description-skeleton" />
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="sermon-of-day">
      <div className={`sermon-card ${currentIsFlashCourse ? 'flash-course-hero' : ''}`} onClick={currentIsFlashCourse ? handleFlashCourseClick : undefined}>
        {/* Animated gradient background */}
        <div className={`sermon-card-bg ${currentIsFlashCourse ? 'flash-course-bg' : ''}`} />

        {/* Waveform texture overlay */}
        <div className="sermon-card-texture" />

        {/* Content */}
        <div className="sermon-card-content">
          <div className="sermon-card-header">
            {currentIsFlashCourse ? (
              <span className="sermon-badge flash-course-badge">
                <svg viewBox="0 0 24 24" fill="currentColor" width="12" height="12">
                  <path d="M7 2v11h3v9l7-12h-4l4-8z" />
                </svg>
                Flash Course
              </span>
            ) : (
              <span className="sermon-badge">
                <span className="sermon-badge-dot" />
                {isPersonalized ? 'For You' : 'Sermon of the Day'}
              </span>
            )}
          </div>

          <div className="sermon-card-body">
            <h2 className="sermon-title">{currentItem.title}</h2>
            <p className="sermon-description">{currentItem.description}</p>
          </div>

          <div className="sermon-card-footer">
            {currentIsFlashCourse ? (
              <button
                className="sermon-play-btn flash-course-start"
                onClick={handleFlashCourseClick}
                aria-label="Start Flash Course"
              >
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </button>
            ) : (
              <button
                className={`sermon-play-btn ${isThisPlaying ? 'playing' : ''} ${isLoading ? 'loading' : ''}`}
                onClick={handlePlay}
                disabled={isLoading}
                aria-label={isThisPlaying ? 'Now playing' : 'Play sermon'}
              >
                {isLoading ? (
                  <span className="sermon-play-spinner" />
                ) : isThisPlaying ? (
                  <span className="sermon-equalizer">
                    <span /><span /><span />
                  </span>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>
            )}
            <div className="sermon-meta">
              {currentIsFlashCourse ? (
                <span className="sermon-topic flash-course-tap">Tap to start learning</span>
              ) : currentSermon && (
                <>
                  <span className="sermon-duration">{formatDuration(currentSermon.durationMinutes)}</span>
                  {currentSermon.topic && (
                    <span className="sermon-topic">#{currentSermon.topic}</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Navigation arrows */}
        {allItems.length > 1 && (
          <>
            <button
              className="sermon-nav-btn sermon-nav-prev"
              onClick={(e) => { e.stopPropagation(); goToPrev(); }}
              aria-label="Previous sermon"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              className="sermon-nav-btn sermon-nav-next"
              onClick={(e) => { e.stopPropagation(); goToNext(); }}
              aria-label="Next sermon"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </>
        )}

        {/* Carousel dots */}
        {allItems.length > 1 && (
          <div className="sermon-carousel-dots" onClick={(e) => e.stopPropagation()}>
            {allItems.map((_, index) => (
              <button
                key={index}
                className={`sermon-dot ${index === currentIndex ? 'active' : ''}`}
                onClick={() => goToSlide(index)}
                aria-label={`Go to sermon ${index + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
