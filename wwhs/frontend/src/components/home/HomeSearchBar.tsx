import './HomeSearchBar.css'

interface HomeSearchBarProps {
  onTap: () => void
}

export function HomeSearchBar({ onTap }: HomeSearchBarProps) {
  return (
    <div className="home-search-bar">
      <div className="home-search-gradient" />
      <button className="home-search-input" onClick={onTap}>
        <span className="home-search-placeholder">Ask a tough question...</span>
        <div className="home-search-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
        </div>
      </button>
    </div>
  )
}
