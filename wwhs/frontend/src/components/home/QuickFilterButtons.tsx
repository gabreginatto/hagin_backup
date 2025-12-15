import type { FilterCategory } from '../../types/home'
import './QuickFilterButtons.css'

interface QuickFilterButtonsProps {
  categories: FilterCategory[]
  onFilterSelect?: (categoryId: string) => void
}

export function QuickFilterButtons({ categories, onFilterSelect }: QuickFilterButtonsProps) {
  const handleClick = (categoryId: string) => {
    if (onFilterSelect) {
      onFilterSelect(categoryId)
    } else {
      // Placeholder - will be connected to browse views later
      console.log(`Filter selected: ${categoryId}`)
    }
  }

  return (
    <section className="quick-filters">
      <div className="quick-filters-scroll">
        {categories.map((category) => (
          <button
            key={category.id}
            className="filter-chip"
            onClick={() => handleClick(category.id)}
            title={category.description}
          >
            <span className="filter-chip-icon">{category.icon}</span>
            <span className="filter-chip-label">{category.label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
