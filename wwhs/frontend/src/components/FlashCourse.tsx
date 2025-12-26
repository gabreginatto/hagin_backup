import { useState, useEffect } from 'react'
import './FlashCourse.css'
import { flashCourseApi, getAudioUrl, type FlashCard, type FlashCourseResponse, type SearchResult } from '../api'
import { useAudio } from '../hooks/useAudio'
import { useFavorites } from '../hooks/useFavorites'
import { FavoriteButton } from './FavoriteButton'

interface FlashCourseProps {
  query: string
  queryHistory?: string[]
  onClose: () => void
  onSaveCourse?: (courseTitle: string, query: string) => void
}

export default function FlashCourse({ query, queryHistory, onClose, onSaveCourse }: FlashCourseProps) {
  const [courseData, setCourseData] = useState<FlashCourseResponse | null>(null)
  const [currentCardIndex, setCurrentCardIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)
  const [audioLoading, setAudioLoading] = useState(false)

  const { play, isPlaying, pause, currentTime, duration, currentPlayingId } = useAudio()
  const { isFavorite, toggleFavorite } = useFavorites()

  // Fetch flash course data on mount
  useEffect(() => {
    const fetchCourse = async () => {
      try {
        setLoading(true)
        setError(null)
        const data = await flashCourseApi(query, queryHistory)
        setCourseData(data)
      } catch (err) {
        console.error('Flash course error:', err)
        setError(err instanceof Error ? err.message : 'Failed to generate course')
      } finally {
        setLoading(false)
      }
    }

    fetchCourse()
  }, [query, queryHistory])

  const currentCard = courseData?.cards[currentCardIndex]
  const currentResult = courseData?.results[currentCard?.result_index ?? 0]
  const totalCards = courseData?.cards.length ?? 0

  // Calculate progress for current card's audio (90-second segments)
  const SEGMENT_DURATION = 90 // seconds
  const currentAudioId = currentResult ? `flash-${currentResult.file}-${currentResult.start_seconds}` : null
  const isCurrentCardPlaying = currentAudioId && isPlaying(currentAudioId)

  // Calculate progress relative to segment start (not full sermon)
  const segmentStartTime = currentResult?.start_seconds ?? 0
  const elapsedInSegment = isCurrentCardPlaying ? Math.max(0, currentTime - segmentStartTime) : 0
  const progressPercent = isCurrentCardPlaying
    ? Math.min(100, (elapsedInSegment / SEGMENT_DURATION) * 100)
    : 0

  const handleNext = () => {
    if (currentCardIndex < totalCards - 1) {
      setCurrentCardIndex(prev => prev + 1)
    } else {
      setCompleted(true)
    }
  }

  const handlePrev = () => {
    if (currentCardIndex > 0) {
      setCurrentCardIndex(prev => prev - 1)
    }
  }

  const handlePlay = async () => {
    if (!currentResult) return

    const audioId = `flash-${currentResult.file}-${currentResult.start_seconds}`

    if (isPlaying(audioId)) {
      pause()
      return
    }

    setAudioLoading(true)
    try {
      const url = await getAudioUrl(currentResult.file)
      await play(audioId, url, currentResult.start_seconds, currentResult.file, {
        title: currentCard?.title ?? 'Flash Course',
        series: currentResult.series
      })
    } catch (err) {
      console.error('Failed to play:', err)
    } finally {
      setAudioLoading(false)
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handleSaveCourse = () => {
    if (courseData && onSaveCourse) {
      onSaveCourse(courseData.course_title, query)
    }
    onClose()
  }

  // Loading state
  if (loading) {
    return (
      <div className="flash-course-overlay">
        <div className="flash-course-loading">
          <div className="loading-spinner" />
          <p>Creating your learning experience...</p>
          <p className="loading-query">"{query}"</p>
        </div>
      </div>
    )
  }

  // Error state
  if (error) {
    return (
      <div className="flash-course-overlay">
        <div className="flash-course-error">
          <h3>Oops!</h3>
          <p>{error}</p>
          <button className="flash-course-btn" onClick={onClose}>
            Go Back
          </button>
        </div>
      </div>
    )
  }

  // Completion state
  if (completed) {
    return (
      <div className="flash-course-overlay">
        <div className="flash-course-complete">
          <div className="complete-icon">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="currentColor">
              <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
            </svg>
          </div>
          <h2>Course Complete!</h2>
          <p className="complete-topic">{courseData?.course_title}</p>
          <p className="complete-stats">You completed {totalCards} lessons</p>

          <div className="complete-actions">
            <button className="flash-course-btn primary" onClick={handleSaveCourse}>
              Save to Favorites
            </button>
            <button className="flash-course-btn secondary" onClick={onClose}>
              Start New Search
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Main course view
  return (
    <div className="flash-course-overlay">
      <div className="flash-course-container">
        {/* Header */}
        <div className="flash-course-header">
          <button className="flash-close-btn" onClick={onClose} aria-label="Close">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          </button>
          <div className="flash-course-title">
            <span className="course-label">Flash Course</span>
            <h1>{courseData?.course_title}</h1>
          </div>
          <div className="flash-progress-text">
            {currentCardIndex + 1} of {totalCards}
          </div>
        </div>

        {/* Card */}
        {currentCard && currentResult && (
          <div className="flash-card">
            <div className="flash-card-content">
              <h2 className="flash-card-title">{currentCard.title}</h2>

              <p className="flash-card-teaching">{currentCard.teaching}</p>

              {currentCard.quote && (
                <blockquote className="flash-card-quote">
                  "{currentCard.quote}"
                </blockquote>
              )}

              {currentCard.scripture_ids.length > 0 && (
                <div className="flash-card-scriptures">
                  {currentCard.scripture_ids.map((id, i) => (
                    <span key={i} className="scripture-tag">
                      {id.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Audio Player */}
            <div className="flash-card-audio">
              <button
                className={`flash-play-btn ${isCurrentCardPlaying ? 'playing' : ''}`}
                onClick={handlePlay}
                disabled={audioLoading}
                style={isCurrentCardPlaying ? { '--progress': `${progressPercent}%` } as React.CSSProperties : undefined}
              >
                {/* Progress bar fill */}
                {isCurrentCardPlaying && (
                  <div className="flash-play-progress" style={{ width: `${progressPercent}%` }} />
                )}
                <span className="flash-play-content">
                  {audioLoading ? (
                    <div className="mini-spinner" />
                  ) : isCurrentCardPlaying ? (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
                      </svg>
                      <span>{formatTime(elapsedInSegment)} / {formatTime(SEGMENT_DURATION)}</span>
                    </>
                  ) : (
                    <>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8 5v14l11-7z"/>
                      </svg>
                      <span>Listen [{formatTime(currentResult.start_seconds)}]</span>
                    </>
                  )}
                </span>
              </button>

              {/* Favorite Button */}
              <FavoriteButton
                isFavorite={isFavorite(currentResult.file, currentResult.start_seconds)}
                onToggle={() => toggleFavorite(currentResult)}
                size="medium"
              />
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flash-navigation">
          <button
            className="flash-nav-btn prev"
            onClick={handlePrev}
            disabled={currentCardIndex === 0}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>
            </svg>
            Previous
          </button>

          {/* Progress Dots */}
          <div className="flash-progress-dots">
            {courseData?.cards.map((_, idx) => (
              <button
                key={idx}
                className={`progress-dot ${idx === currentCardIndex ? 'active' : ''} ${idx < currentCardIndex ? 'completed' : ''}`}
                onClick={() => setCurrentCardIndex(idx)}
                aria-label={`Go to card ${idx + 1}`}
              />
            ))}
          </div>

          <button
            className="flash-nav-btn next"
            onClick={handleNext}
          >
            {currentCardIndex === totalCards - 1 ? 'Complete' : 'Next'}
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
              <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}
