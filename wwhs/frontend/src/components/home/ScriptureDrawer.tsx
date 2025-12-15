import { useState, useMemo } from 'react'
import type { BibleBook } from '../../types/home'
import { bibleBooks } from '../../data/mockData'
import './ScriptureDrawer.css'

interface ScriptureDrawerProps {
  isOpen: boolean
  onClose: () => void
  onSelectScripture: (bookAbbrev: string, chapter: number) => void
}

export function ScriptureDrawer({ isOpen, onClose, onSelectScripture }: ScriptureDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedBook, setSelectedBook] = useState<BibleBook | null>(bibleBooks.find(b => b.id === 'john') || null)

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
                    className={`scripture-book-btn ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleBookSelect(book)}
                  >
                    {isSelected && <div className="book-indicator" />}
                    <span className={isSelected ? 'font-medium' : ''}>{book.name}</span>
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
                </div>
                <div className="chapters-grid-container">
                  <div className="chapters-grid">
                    {chapters.map(chapter => (
                      <button
                        key={chapter}
                        className="chapter-btn"
                        onClick={() => handleChapterSelect(chapter)}
                      >
                        {chapter}
                      </button>
                    ))}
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
