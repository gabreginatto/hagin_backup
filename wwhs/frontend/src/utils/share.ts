/**
 * Share URL utilities for sharing sermons and audio excerpts
 */

export type ShareType = 'sermon' | 'excerpt'

export interface ShareData {
  type: ShareType
  file: string
  startSeconds?: number
  title?: string
}

/**
 * Generate a shareable URL for a sermon or excerpt
 */
export function generateShareUrl(data: ShareData): string {
  const baseUrl = window.location.origin
  const params = new URLSearchParams()

  params.set('play', data.type)
  params.set('file', data.file)

  if (data.type === 'excerpt' && data.startSeconds !== undefined) {
    params.set('start', String(data.startSeconds))
  }

  if (data.title) {
    params.set('title', data.title)
  }

  return `${baseUrl}?${params.toString()}`
}

/**
 * Parse share data from URL parameters
 */
export function parseShareUrl(): ShareData | null {
  const params = new URLSearchParams(window.location.search)

  const playType = params.get('play')
  const file = params.get('file')

  if (!playType || !file) {
    return null
  }

  if (playType !== 'sermon' && playType !== 'excerpt') {
    return null
  }

  const startSeconds = params.get('start')
  const title = params.get('title')

  return {
    type: playType as ShareType,
    file,
    startSeconds: startSeconds ? parseInt(startSeconds, 10) : undefined,
    title: title || undefined
  }
}

/**
 * Clear share params from URL without page reload
 */
export function clearShareParams(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete('play')
  url.searchParams.delete('file')
  url.searchParams.delete('start')
  url.searchParams.delete('title')
  window.history.replaceState({}, '', url.pathname)
}

/**
 * Share using native share API or copy to clipboard
 * Returns true if shared/copied successfully, false if cancelled
 */
export async function shareContent(data: ShareData): Promise<{ success: boolean; method: 'share' | 'clipboard' }> {
  const url = generateShareUrl(data)
  const title = data.title || 'Kenneth Hagin Teaching'
  const text = data.type === 'sermon'
    ? `Listen to "${title}" from Kenneth Hagin`
    : `Listen to this excerpt from "${title}" by Kenneth Hagin`

  // Try native share API first (mobile)
  if (navigator.share) {
    try {
      await navigator.share({
        title,
        text,
        url
      })
      return { success: true, method: 'share' }
    } catch (err) {
      // User cancelled or share failed
      if ((err as Error).name === 'AbortError') {
        return { success: false, method: 'share' }
      }
      // Fall through to clipboard on other errors
    }
  }

  // Fall back to clipboard
  try {
    await navigator.clipboard.writeText(url)
    return { success: true, method: 'clipboard' }
  } catch (err) {
    console.error('Failed to copy to clipboard:', err)
    return { success: false, method: 'clipboard' }
  }
}
