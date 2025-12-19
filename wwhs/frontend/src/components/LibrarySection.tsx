import { useState, useEffect } from 'react'
import { useAudio } from '../hooks/useAudio'
import { useFavorites } from '../hooks/useFavorites'
import { getAudioUrl, sermonSummaryApi, type SermonSummaryResponse } from '../api'
import { shareContent, type ShareData } from '../utils/share'
import './LibrarySection.css'

interface AudioFile {
  file: string
  title: string
  introText: string
}

interface SeriesData {
  name: string
  audioCount: number
  files: AudioFile[]
  year?: string
  topics?: string[]
  guest?: string
}

interface LibraryFilters {
  years: string[]
  topics: string[]
  guests: string[]
}

interface LibraryData {
  series: SeriesData[]
  totalSeries: number
  totalFiles: number
  filters?: LibraryFilters
}

type FilterType = 'year' | 'topic' | 'guest' | null

interface SummaryCache {
  [key: string]: SermonSummaryResponse
}

const LIBRARY_SUMMARIES_KEY = 'wwhs-library-summaries'

function loadLibrarySummaries(): SummaryCache {
  try {
    const stored = localStorage.getItem(LIBRARY_SUMMARIES_KEY)
    return stored ? JSON.parse(stored) : {}
  } catch {
    return {}
  }
}

function saveLibrarySummaries(summaries: SummaryCache) {
  try {
    localStorage.setItem(LIBRARY_SUMMARIES_KEY, JSON.stringify(summaries))
  } catch (err) {
    console.error('Failed to save library summaries:', err)
  }
}

type ViewMode = 'list' | 'detail'

export function LibrarySection() {
  const [library, setLibrary] = useState<LibraryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [selectedSeries, setSelectedSeries] = useState<SeriesData | null>(null)
  const [selectedAudio, setSelectedAudio] = useState<{ series: string; file: AudioFile } | null>(null)
  const [summaries, setSummaries] = useState<SummaryCache>(loadLibrarySummaries)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [playLoading, setPlayLoading] = useState(false)
  const [shareToast, setShareToast] = useState<string | null>(null)
  const { play } = useAudio()
  const { addFavorite, removeFavorite, isSermonFavorite } = useFavorites()

  // Filter state
  const [openDropdown, setOpenDropdown] = useState<FilterType>(null)
  const [yearFilter, setYearFilter] = useState<string | null>(null)
  const [topicFilter, setTopicFilter] = useState<string | null>(null)
  const [guestFilter, setGuestFilter] = useState<string | null>(null)

  // Filter series based on search query and dropdown filters
  const filteredLibrary = library ? {
    ...library,
    series: library.series
      .filter(series => {
        // Apply dropdown filters first
        if (yearFilter && series.year !== yearFilter) return false
        if (topicFilter && (!series.topics || !series.topics.includes(topicFilter))) return false
        if (guestFilter && series.guest !== guestFilter) return false
        return true
      })
      .map(series => {
        const query = searchQuery.toLowerCase().trim()
        if (!query) return series

        const seriesMatches = series.name.toLowerCase().includes(query)
        const matchingFiles = series.files.filter(file =>
          file.title.toLowerCase().includes(query) ||
          file.file.toLowerCase().includes(query)
        )

        if (seriesMatches) {
          return series
        } else if (matchingFiles.length > 0) {
          return { ...series, files: matchingFiles, audioCount: matchingFiles.length }
        }
        return null
      })
      .filter((s): s is SeriesData => s !== null)
  } : null

  const hasActiveFilter = yearFilter || topicFilter || guestFilter

  const clearAllFilters = () => {
    setYearFilter(null)
    setTopicFilter(null)
    setGuestFilter(null)
    setOpenDropdown(null)
  }

  // Load library.json on mount
  useEffect(() => {
    fetch('/library.json')
      .then(res => res.json())
      .then(data => {
        setLibrary(data)
        setLoading(false)
      })
      .catch(err => {
        console.error('Failed to load library:', err)
        setLoading(false)
      })
  }, [])

  const handleSeriesClick = (series: SeriesData) => {
    setSelectedSeries(series)
    setViewMode('detail')
    setSearchQuery('')
  }

  const handleBackClick = () => {
    setViewMode('list')
    setSelectedSeries(null)
    setSelectedAudio(null)
  }

  const handleAudioClick = async (series: string, file: AudioFile) => {
    if (selectedAudio?.file.file === file.file) {
      setSelectedAudio(null)
      return
    }

    setSelectedAudio({ series, file })

    const cacheKey = file.file
    if (!summaries[cacheKey]) {
      setLoadingSummary(true)
      try {
        const response = await sermonSummaryApi(file.file)
        const updated = {
          ...summaries,
          [cacheKey]: response
        }
        setSummaries(updated)
        saveLibrarySummaries(updated)
      } catch (err) {
        console.error('Failed to fetch sermon summary:', err)
        const updated = {
          ...summaries,
          [cacheKey]: {
            summary: 'Unable to load summary.',
            topic: '#Teaching',
            duration_minutes: 0,
            segments_sampled: 0,
            total_segments: 0
          }
        }
        setSummaries(updated)
        saveLibrarySummaries(updated)
      } finally {
        setLoadingSummary(false)
      }
    }
  }

  const handlePlay = async () => {
    if (!selectedAudio) return
    setPlayLoading(true)
    try {
      const url = await getAudioUrl(selectedAudio.file.file)
      await play(`library-${selectedAudio.file.file}`, url, 0, selectedAudio.file.file)
    } catch (err) {
      console.error('Failed to play audio:', err)
    } finally {
      setPlayLoading(false)
    }
  }

  const handleToggleFavorite = () => {
    if (!selectedAudio) return

    const summary = summaries[selectedAudio.file.file]
    const isFav = isSermonFavorite(selectedAudio.file.file)

    if (isFav) {
      removeFavorite(`sermon_${selectedAudio.file.file}`)
    } else {
      addFavorite({
        type: 'sermon',
        text: summary?.summary || selectedAudio.file.introText,
        file: selectedAudio.file.file,
        start_time: '00:00',
        start_seconds: 0,
        series: selectedAudio.series,
        duration_minutes: summary?.duration_minutes,
        topic: summary?.topic
      })
    }
  }

  const handleShare = async () => {
    if (!selectedAudio) return

    const shareData: ShareData = {
      type: 'sermon',
      file: selectedAudio.file.file,
      title: selectedAudio.file.title
    }

    const result = await shareContent(shareData)
    if (result.success) {
      setShareToast(result.method === 'clipboard' ? 'Link copied!' : 'Shared!')
      setTimeout(() => setShareToast(null), 2000)
    }
  }

  if (loading) {
    return (
      <div className="library-section">
        <div className="library-loading">
          <div className="library-loading-icon" />
          <span>Loading library...</span>
        </div>
      </div>
    )
  }

  if (!library) {
    return (
      <div className="library-section">
        <div className="library-error">
          <p>Unable to load library. Please try again later.</p>
        </div>
      </div>
    )
  }

  // Detail View - Shows all teachings in a series
  if (viewMode === 'detail' && selectedSeries) {
    return (
      <div className="library-section">
        {/* Back Button */}
        <button className="library-back-button" onClick={handleBackClick}>
          <BackIcon />
          <span>All Series</span>
        </button>

        {/* Series Header */}
        <div className="detail-header">
          <span className="detail-badge">
            <BookIcon /> Series
          </span>
          <h2 className="detail-title">{selectedSeries.name}</h2>
          <p className="detail-count">
            {selectedSeries.audioCount} teaching{selectedSeries.audioCount !== 1 ? 's' : ''}
          </p>
        </div>

        {/* Teachings List */}
        <div className="teachings-list">
          {selectedSeries.files.map((file) => (
            <button
              key={file.file}
              className={`teaching-item ${selectedAudio?.file.file === file.file ? 'selected' : ''}`}
              onClick={() => handleAudioClick(selectedSeries.name, file)}
            >
              <div className="teaching-icon">
                <PlayIcon />
              </div>
              <span className="teaching-title">{file.title}</span>
            </button>
          ))}
        </div>

        {/* Selected Audio Card Modal */}
        {selectedAudio && (
          <div className="audio-card-overlay" onClick={() => setSelectedAudio(null)}>
            <div className="audio-card" onClick={(e) => e.stopPropagation()}>
              <div className="audio-card-actions">
                <button
                  className={`audio-card-heart ${isSermonFavorite(selectedAudio.file.file) ? 'active' : ''}`}
                  onClick={handleToggleFavorite}
                >
                  <HeartIcon filled={isSermonFavorite(selectedAudio.file.file)} />
                </button>
                <button
                  className="audio-card-share"
                  onClick={handleShare}
                  aria-label="Share"
                >
                  <ShareIcon />
                </button>
                <button className="audio-card-close" onClick={() => setSelectedAudio(null)}>
                  <CloseIcon />
                </button>
              </div>

              <div className="audio-card-header">
                <span className="audio-card-badge">
                  <HeadphonesIcon /> Sermon
                </span>
                {summaries[selectedAudio.file.file]?.topic && (
                  <span className="audio-card-topic">{summaries[selectedAudio.file.file].topic}</span>
                )}
              </div>

              <h3 className="audio-card-title">{selectedAudio.file.title}</h3>
              <p className="audio-card-series">
                {selectedAudio.series}
                {summaries[selectedAudio.file.file]?.duration_minutes > 0 && (
                  <span className="audio-card-duration">
                    {' '}• {summaries[selectedAudio.file.file].duration_minutes} min
                  </span>
                )}
              </p>

              <div className="audio-card-divider" />

              {loadingSummary ? (
                <div className="audio-card-skeleton">
                  <div className="skeleton-line" />
                  <div className="skeleton-line" />
                  <div className="skeleton-line short" />
                </div>
              ) : summaries[selectedAudio.file.file] ? (
                <p className="audio-card-summary">
                  {summaries[selectedAudio.file.file].summary}
                </p>
              ) : (
                <p className="audio-card-summary muted">
                  Tap play to begin this teaching from the start.
                </p>
              )}

              <button
                className="audio-card-play"
                onClick={handlePlay}
                disabled={playLoading}
              >
                {playLoading ? (
                  <>
                    <span className="play-spinner" />
                    Loading...
                  </>
                ) : (
                  <>
                    <PlayIcon />
                    Play Sermon
                  </>
                )}
              </button>

              {/* Share Toast */}
              {shareToast && (
                <div className="share-toast">{shareToast}</div>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  // List View - Shows all series
  return (
    <div className="library-section">
      {/* Sticky Header - Search + Filters */}
      <div className="library-sticky-header">
        {/* Search Bar */}
        <div className="library-search">
          <SearchIcon />
          <input
            type="text"
            className="library-search-input"
            placeholder="Search series or teachings..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              className="library-search-clear"
              onClick={() => setSearchQuery('')}
            >
              <CloseIcon />
            </button>
          )}
        </div>

        {/* Filter Dropdowns */}
        <div className="library-filters">
          {/* By Year */}
          <div className="filter-dropdown-wrapper">
            <button
              className={`filter-dropdown-btn year-filter ${yearFilter ? 'active' : ''} ${openDropdown === 'year' ? 'open' : ''}`}
              onClick={() => setOpenDropdown(openDropdown === 'year' ? null : 'year')}
            >
              <CalendarIcon />
              {yearFilter || 'By Year'}
              <ChevronDownIcon />
            </button>
            {openDropdown === 'year' && library?.filters?.years && (
              <div className="filter-dropdown-menu">
                {library.filters.years.map(year => (
                  <button
                    key={year}
                    className={`filter-dropdown-item ${yearFilter === year ? 'selected' : ''}`}
                    onClick={() => {
                      setYearFilter(yearFilter === year ? null : year)
                      setOpenDropdown(null)
                    }}
                  >
                    {year}
                  </button>
                ))}
                {library.filters.years.length > 6 && (
                  <div className="dropdown-scroll-hint">↓ scroll for more</div>
                )}
              </div>
            )}
          </div>

          {/* By Topic */}
          <div className="filter-dropdown-wrapper">
            <button
              className={`filter-dropdown-btn topic-filter ${topicFilter ? 'active' : ''} ${openDropdown === 'topic' ? 'open' : ''}`}
              onClick={() => setOpenDropdown(openDropdown === 'topic' ? null : 'topic')}
            >
              <TagIcon />
              {topicFilter || 'By Topic'}
              <ChevronDownIcon />
            </button>
            {openDropdown === 'topic' && library?.filters?.topics && (
              <div className="filter-dropdown-menu">
                {library.filters.topics.map(topic => (
                  <button
                    key={topic}
                    className={`filter-dropdown-item ${topicFilter === topic ? 'selected' : ''}`}
                    onClick={() => {
                      setTopicFilter(topicFilter === topic ? null : topic)
                      setOpenDropdown(null)
                    }}
                  >
                    {topic}
                  </button>
                ))}
                {library.filters.topics.length > 6 && (
                  <div className="dropdown-scroll-hint">↓ scroll for more</div>
                )}
              </div>
            )}
          </div>

          {/* By Guest */}
          <div className="filter-dropdown-wrapper">
            <button
              className={`filter-dropdown-btn guest-filter ${guestFilter ? 'active' : ''} ${openDropdown === 'guest' ? 'open' : ''}`}
              onClick={() => setOpenDropdown(openDropdown === 'guest' ? null : 'guest')}
            >
              <UserIcon />
              {guestFilter ? guestFilter.split(' ')[0] : 'By Guest'}
              <ChevronDownIcon />
            </button>
            {openDropdown === 'guest' && library?.filters?.guests && (
              <div className="filter-dropdown-menu">
                {library.filters.guests.map(guest => (
                  <button
                    key={guest}
                    className={`filter-dropdown-item ${guestFilter === guest ? 'selected' : ''}`}
                    onClick={() => {
                      setGuestFilter(guestFilter === guest ? null : guest)
                      setOpenDropdown(null)
                    }}
                  >
                    {guest}
                  </button>
                ))}
                {library.filters.guests.length > 6 && (
                  <div className="dropdown-scroll-hint">↓ scroll for more</div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Active Filter Chips */}
        {hasActiveFilter && (
          <div className="library-active-filters">
            {yearFilter && (
              <button className="active-filter-chip" onClick={() => setYearFilter(null)}>
                {yearFilter} <CloseIcon />
              </button>
            )}
            {topicFilter && (
              <button className="active-filter-chip" onClick={() => setTopicFilter(null)}>
                {topicFilter} <CloseIcon />
              </button>
            )}
            {guestFilter && (
              <button className="active-filter-chip" onClick={() => setGuestFilter(null)}>
                {guestFilter} <CloseIcon />
              </button>
            )}
            <button className="clear-all-filters" onClick={clearAllFilters}>
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Header */}
      <div className="library-header">
        <h2>{hasActiveFilter ? 'Filtered Results' : 'All Series'}</h2>
        <span className="library-stats">
          {filteredLibrary?.series.length || 0} Series
        </span>
      </div>

      {/* Search Results Count */}
      {searchQuery && filteredLibrary && (
        <p className="library-search-results">
          {filteredLibrary.series.length === 0
            ? 'No results found'
            : `${filteredLibrary.series.length} series found`}
        </p>
      )}

      {/* Series List */}
      <div className="series-list">
        {(filteredLibrary?.series || []).map((series) => (
          <button
            key={series.name}
            className="series-card"
            onClick={() => handleSeriesClick(series)}
          >
            {/* Glow Effect */}
            <div className="series-glow" />

            <div className="series-card-content">
              <div className="series-card-top">
                <span className="series-badge">
                  <BookIcon /> Series
                </span>
                <span className="series-count-badge">
                  {series.audioCount} teaching{series.audioCount !== 1 ? 's' : ''}
                </span>
              </div>

              <h3 className="series-card-title">{series.name}</h3>

              <div className="series-card-footer">
                <ChevronRightIcon />
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// --- ICONS ---

function SearchIcon() {
  return (
    <svg className="library-search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="8" />
      <path d="M21 21l-4.35-4.35" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  )
}

function BookIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M19 2H6c-1.206 0-3 .799-3 3v14c0 2.201 1.794 3 3 3h15v-2H6.012C5.55 19.988 5 19.806 5 19c0-.101.009-.191.024-.273.112-.576.584-.717.988-.727H21V4a2 2 0 0 0-2-2zm0 9-2-1-2 1V4h4v7z" />
    </svg>
  )
}

function HeadphonesIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
      <path d="M12 1c-4.97 0-9 4.03-9 9v7c0 1.66 1.34 3 3 3h3v-8H5v-2c0-3.87 3.13-7 7-7s7 3.13 7 7v2h-4v8h3c1.66 0 3-1.34 3-3v-7c0-4.97-4.03-9-9-9z" />
    </svg>
  )
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  )
}

function TagIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
      <line x1="7" y1="7" x2="7.01" y2="7" />
    </svg>
  )
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}
