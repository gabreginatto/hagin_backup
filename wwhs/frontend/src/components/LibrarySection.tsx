import { useState, useEffect } from 'react'
import { useAudio } from '../hooks/useAudio'
import { getAudioUrl, sermonSummaryApi, type SermonSummaryResponse } from '../api'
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
}

interface LibraryData {
  series: SeriesData[]
  totalSeries: number
  totalFiles: number
}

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

export function LibrarySection() {
  const [library, setLibrary] = useState<LibraryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedSeries, setExpandedSeries] = useState<string | null>(null)
  const [selectedAudio, setSelectedAudio] = useState<{ series: string; file: AudioFile } | null>(null)
  const [summaries, setSummaries] = useState<SummaryCache>(loadLibrarySummaries)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [playLoading, setPlayLoading] = useState(false)
  const { play } = useAudio()

  // Filter series and files based on search query
  const filteredLibrary = library ? {
    ...library,
    series: library.series
      .map(series => {
        const query = searchQuery.toLowerCase().trim()
        if (!query) return series

        // Check if series name matches
        const seriesMatches = series.name.toLowerCase().includes(query)

        // Filter files that match
        const matchingFiles = series.files.filter(file =>
          file.title.toLowerCase().includes(query) ||
          file.file.toLowerCase().includes(query)
        )

        // Include series if name matches OR has matching files
        if (seriesMatches) {
          return series // Show all files if series name matches
        } else if (matchingFiles.length > 0) {
          return { ...series, files: matchingFiles, audioCount: matchingFiles.length }
        }
        return null
      })
      .filter((s): s is SeriesData => s !== null)
  } : null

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

  const handleSeriesClick = (seriesName: string) => {
    if (expandedSeries === seriesName) {
      setExpandedSeries(null)
      setSelectedAudio(null)
    } else {
      setExpandedSeries(seriesName)
      setSelectedAudio(null)
    }
  }

  const handleAudioClick = async (series: string, file: AudioFile) => {
    // Toggle off if same audio clicked
    if (selectedAudio?.file.file === file.file) {
      setSelectedAudio(null)
      return
    }

    setSelectedAudio({ series, file })

    // Fetch summary if not cached - uses new sermon-summary API
    // This samples from beginning, middle, and end for comprehensive overview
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

  return (
    <>
      {/* Search Bar - Fixed/Docked below app header */}
      <div className="library-search-dock">
        <div className="library-search">
          <div className="library-search-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="18" height="18">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
          </div>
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
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="library-section">
        {/* Header */}
        <div className="library-header">
          <div className="library-header-content">
            <h2>Hagin Library</h2>
            <p className="library-stats">
              {library.totalSeries} Series • {library.totalFiles} Teachings
            </p>
          </div>
          <div className="library-header-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="32" height="32">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M8 7h8M8 11h6" strokeLinecap="round" />
            </svg>
          </div>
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
          <div
            key={series.name}
            className={`series-item ${expandedSeries === series.name ? 'expanded' : ''}`}
          >
            {/* Series Header */}
            <button
              className="series-header"
              onClick={() => handleSeriesClick(series.name)}
            >
              <div className="series-indicator" />
              <div className="series-info">
                <span className="series-name">{series.name}</span>
                <span className="series-count">{series.audioCount} teaching{series.audioCount !== 1 ? 's' : ''}</span>
              </div>
              <ChevronIcon className="series-chevron" />
            </button>

            {/* Audio Files List */}
            <div className="audio-list">
              {series.files.map((file) => (
                <button
                  key={file.file}
                  className={`audio-item ${selectedAudio?.file.file === file.file ? 'selected' : ''}`}
                  onClick={() => handleAudioClick(series.name, file)}
                >
                  <div className="audio-icon">
                    <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14">
                      <polygon points="5 3 19 12 5 21 5 3" />
                    </svg>
                  </div>
                  <span className="audio-title">{file.title}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Selected Audio Card */}
      {selectedAudio && (
        <div className="audio-card-overlay" onClick={() => setSelectedAudio(null)}>
          <div className="audio-card" onClick={(e) => e.stopPropagation()}>
            <button className="audio-card-close" onClick={() => setSelectedAudio(null)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            <div className="audio-card-header">
              <span className="audio-card-badge">SERMON</span>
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
                  <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Play Sermon
                </>
              )}
            </button>
          </div>
        </div>
      )}
      </div>
    </>
  )
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}
