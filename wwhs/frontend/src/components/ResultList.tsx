import { useState } from 'react'
import { getAudioUrl } from '../api'
import type { SearchResult } from '../api'
import './ResultList.css'

interface ResultListProps {
  results: SearchResult[]
}

export default function ResultList({ results }: ResultListProps) {
  return (
    <section className="result-list">
      <h2 className="result-list-title">
        <span className="title-line" />
        Similar Passages
        <span className="title-line" />
      </h2>

      <div className="results-grid">
        {results.map((result, index) => (
          <ResultCard key={`${result.file}-${result.start_seconds}`} result={result} index={index} />
        ))}
      </div>
    </section>
  )
}

interface ResultCardProps {
  result: SearchResult
  index: number
}

function ResultCard({ result, index }: ResultCardProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)

  const seriesName = result.series || result.file.replace(/\.[^/.]+$/, '').replace(/_/g, ' ')
  const relevancePercent = Math.round(result.score * 100)

  const handlePlay = async () => {
    if (isPlaying && audio) {
      audio.pause()
      setIsPlaying(false)
      return
    }

    if (audioUrl && audio) {
      audio.currentTime = result.start_seconds
      audio.play()
      setIsPlaying(true)
      return
    }

    setIsLoading(true)
    try {
      const url = await getAudioUrl(result.file)
      setAudioUrl(url)

      const newAudio = new Audio(url)
      newAudio.currentTime = result.start_seconds
      newAudio.addEventListener('ended', () => setIsPlaying(false))
      newAudio.addEventListener('pause', () => setIsPlaying(false))
      setAudio(newAudio)

      await newAudio.play()
      setIsPlaying(true)
    } catch (err) {
      console.error('Failed to load audio:', err)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <article
      className="result-card"
      style={{ animationDelay: `${index * 0.1}s` }}
    >
      <div className="card-relevance">
        <span className="relevance-value">{relevancePercent}%</span>
        <span className="relevance-label">match</span>
      </div>

      <p className="card-text">{result.text}</p>

      <div className="card-meta">
        <span className="meta-series">{seriesName}</span>
        <span className="meta-time">{result.start_time}</span>
      </div>

      <button
        className={`card-play-button ${isPlaying ? 'playing' : ''}`}
        onClick={handlePlay}
        disabled={isLoading}
        aria-label={isPlaying ? 'Pause' : 'Play this passage'}
      >
        {isLoading ? (
          <span className="card-loading" />
        ) : isPlaying ? (
          <>
            <svg viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
            Pause
          </>
        ) : (
          <>
            <svg viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5,3 19,12 5,21" />
            </svg>
            Listen
          </>
        )}
      </button>
    </article>
  )
}
