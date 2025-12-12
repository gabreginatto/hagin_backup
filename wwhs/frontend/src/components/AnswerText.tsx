import { useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import type { SearchResult } from '../api'
import './AnswerText.css'

interface AnswerTextProps {
  text: string
  results: SearchResult[]
  onSourceClick: (result: SearchResult) => void
}

interface TextSegment {
  type: 'text' | 'citation'
  content: string
  index?: number // 1-based source index for citations
}

const MAX_CITATIONS_PER_PARAGRAPH = 3

/**
 * Parses text to extract citation patterns like [1], [2], [3] or grouped [1, 2, 3]
 * Returns array of segments for rendering
 * Limits to MAX_CITATIONS_PER_PARAGRAPH unique citations per paragraph
 */
function parseTextWithCitations(text: string): TextSegment[] {
  // Split by paragraphs (double newline or single newline followed by text)
  const paragraphs = text.split(/\n\n+/)
  const allSegments: TextSegment[] = []

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const paragraph = paragraphs[pIdx]
    if (pIdx > 0) {
      // Add paragraph break
      allSegments.push({ type: 'text', content: '\n\n' })
    }

    const segments: TextSegment[] = []
    const seenCitations = new Set<number>()

    // Match [N] or [N, N, N, ...] where N is 1 or more digits
    const citationRegex = /\[(\d+(?:\s*,\s*\d+)*)\]/g

    let lastIndex = 0
    let match

    while ((match = citationRegex.exec(paragraph)) !== null) {
      // Add text before this citation
      if (match.index > lastIndex) {
        segments.push({
          type: 'text',
          content: paragraph.slice(lastIndex, match.index)
        })
      }

      // Parse all numbers from the citation (handles both [1] and [1, 2, 3])
      const numbersStr = match[1]
      const numbers = numbersStr.split(/\s*,\s*/).map(n => parseInt(n.trim(), 10))

      // Add citation segments, but limit to MAX_CITATIONS_PER_PARAGRAPH unique ones per paragraph
      for (const num of numbers) {
        if (!seenCitations.has(num) && seenCitations.size < MAX_CITATIONS_PER_PARAGRAPH) {
          seenCitations.add(num)
          segments.push({
            type: 'citation',
            content: `[${num}]`,
            index: num // 1-based index
          })
        }
        // Skip duplicate citations or citations beyond the limit
      }

      lastIndex = match.index + match[0].length
    }

    // Add remaining text
    if (lastIndex < paragraph.length) {
      segments.push({
        type: 'text',
        content: paragraph.slice(lastIndex)
      })
    }

    allSegments.push(...segments)
  }

  return allSegments
}

/**
 * SourceCitation - A small, tappable pill showing the source number
 * Orange/amber color to stand out from purple accents and white text
 */
function SourceCitation({
  sourceIndex,
  onClick,
  isValid
}: {
  sourceIndex: number
  onClick: () => void
  isValid: boolean
}) {
  if (!isValid) {
    // Render as plain text if source doesn't exist
    return <span className="source-citation-invalid">[{sourceIndex}]</span>
  }

  return (
    <button
      className="source-citation"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
      title={`Play source ${sourceIndex}`}
      aria-label={`Play audio from source ${sourceIndex}`}
    >
      {sourceIndex}
    </button>
  )
}

/**
 * AnswerText - Renders markdown with clickable source citations
 * Citations appear as orange pills that trigger audio playback
 */
export function AnswerText({ text, results, onSourceClick }: AnswerTextProps) {
  const segments = useMemo(() => parseTextWithCitations(text), [text])

  // Check if we have any citations
  const hasCitations = segments.some(s => s.type === 'citation')

  // If no citations, just render with ReactMarkdown
  if (!hasCitations) {
    return (
      <div className="answer-text-container">
        <ReactMarkdown>{text}</ReactMarkdown>
      </div>
    )
  }

  // Render segments with citations as clickable elements
  return (
    <div className="answer-text-container">
      {segments.map((segment, i) => {
        if (segment.type === 'citation' && segment.index !== undefined) {
          // 1-based to 0-based index
          const resultIndex = segment.index - 1
          const result = results[resultIndex]
          const isValid = !!result

          return (
            <SourceCitation
              key={`citation-${i}`}
              sourceIndex={segment.index}
              isValid={isValid}
              onClick={() => isValid && onSourceClick(result)}
            />
          )
        }

        // Render text segment with markdown
        return (
          <ReactMarkdown key={`text-${i}`} components={{
            // Override paragraph to use span for inline rendering
            p: ({ children }) => <span className="answer-text-inline">{children}</span>
          }}>
            {segment.content}
          </ReactMarkdown>
        )
      })}
    </div>
  )
}
