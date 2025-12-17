import { useState, useMemo, useEffect } from 'react'
import type { BibleBook } from '../../types/home'
import { bibleBooks } from '../../data/mockData'
import './ScriptureDrawer.css'

// Scripture stats type: { "John": { "3": 277, "14": 791 }, ... }
type ScriptureStats = Record<string, Record<string, number>>

interface ScriptureDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectScripture: (bookAbbrev: string, chapter: number) => void
}

export function ScriptureDrawer({ isOpen, onClose, onSelectScripture }: ScriptureDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedBook, setSelectedBook] = useState<BibleBook | null>(bibleBooks.find(b => b.id === 'john') || null)
  const [stats, setStats] = useState<ScriptureStats>({})

  // Load scripture stats on mount
  useEffect(() => {
    fetch('/scripture_stats.json')
      .then(res => res.json())
      .then(data => setStats(data))
      .catch(err => console.error('Failed to load scripture stats:', err))
  }, [])

  // Get total count for a book
  const getBookTotal = (abbrev: string): number => {
    const bookStats = stats[abbrev]
    if (!bookStats) return 0
    return Object.values(bookStats).reduce((sum, count) => sum + count, 0)
  }

  // Get count for a specific chapter
  const getChapterCount = (abbrev: string, chapter: number): number => {
    return stats[abbrev]?.[String(chapter)] || 0
  }

  // Check if book has any content
  const bookHasContent = (abbrev: string): boolean => {
    return getBookTotal(abbrev) > 0
  }

  // Filter books based on search query
  const filteredBooks = useMemo(() => {
    if (!searchQuery.trim()) return bibleBooks
    const query = searchQuery.toLowerCase()
    return bibleBooks.filter(book =>
      book.name.toLowerCase().includes(query)
    )
  }, [searchQuery])

  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  const handleBookSelect = (book: BibleBook) => {
    setSelectedBook(book)
  }

  const handleChapterSelect = (chapter: number) => {
    if (selectedBook) {
      onSelectScripture(selectedBook.abbrev, chapter)
    }
  }

  // Generate chapter numbers array
  const chapters = selectedBook
    ? Array.from({ length: selectedBook.chapters }, (_, i) => i + 1)
    : []

  // Format large numbers (e.g., 1234 -> "1.2k")
  const formatCount = (count: number): string => {
    if (count >= 1000) {
      return (count / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
    }
    return String(count)
  }

  return (
    <>
      {/* Backdrop overlay */}
      <div className="scripture-backdrop" onClick={handleBackdropClick} />

      {/* Drawer panel */}
      <div className="scripture-drawer">
        {/* Drag handle */}
        <div className="drawer-handle-container">
          <div className="drawer-handle" />
        </div>

        {/* Header */}
        <div className="drawer-header">
          <div className="drawer-header-text">
            <h2 className="drawer-title">Browse Scripture</h2>
            <p className="drawer-subtitle">Find teachings by Bible reference.</p>
          </div>
          <button className="drawer-close-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Search bar */}
        <div className="scripture-search-container">
          <div className="scripture-search">
            <svg className="scripture-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              type="text"
              className="scripture-search-input"
              placeholder="Search Genesis, Psalms..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                className="scripture-search-clear"
                onClick={() => setSearchQuery('')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Split view container */}
        <div className="scripture-split-view">
          {/* Books list - left side */}
          <div className="scripture-books-list">
            {filteredBooks.map((book, index) => {
              const isSelected = selectedBook?.id === book.id
              const isFirstNewTestament = book.testament === 'new' &&
                (index === 0 || filteredBooks[index - 1]?.testament === 'old')
              const hasContent = bookHasContent(book.abbrev)
              const bookTotal = getBookTotal(book.abbrev)

              return (
                <div key={book.id}>
                  {isFirstNewTestament && (
                    <div className="testament-divider">
                      <span>New Testament</span>
                    </div>
                  )}
                  {index === 0 && book.testament === 'old' && (
                    <div className="testament-divider">
                      <span>Old Testament</span>
                    </div>
                  )}
                  <button
                    className={`scripture-book-btn ${isSelected ? 'selected' : ''} ${!hasContent ? 'no-content' : ''}`}
                    onClick={() => handleBookSelect(book)}
                  >
                    {isSelected && <div className="book-indicator" />}
                    <span className={isSelected ? 'font-medium' : ''}>{book.name}</span>
                    {hasContent && (
                      <span className="book-count">{formatCount(bookTotal)}</span>
                    )}
                  </button>
                </div>
              )
            })}
          </div>

          {/* Chapters grid - right side */}
          <div className="scripture-chapters-panel">
            {selectedBook && (
              <>
                <div className="chapters-header">
                  <h2>{selectedBook.name}</h2>
                  {getBookTotal(selectedBook.abbrev) > 0 && (
                    <span className="chapters-total">
                      {getBookTotal(selectedBook.abbrev).toLocaleString()} clips
                    </span>
                  )}
                </div>
                <div className="chapters-grid-container">
                  <div className="chapters-grid">
                    {chapters.map(chapter => {
                      const count = getChapterCount(selectedBook.abbrev, chapter)
                      const hasContent = count > 0
                      return (
                        <button
                          key={chapter}
                          className={`chapter-btn ${hasContent ? 'has-content' : 'no-content'}`}
                          onClick={() => handleChapterSelect(chapter)}
                          title={hasContent ? `${count} clips` : 'No clips'}
                        >
                          <span className="chapter-number">{chapter}</span>
                          {hasContent && (
                            <span className="chapter-count">{count}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
