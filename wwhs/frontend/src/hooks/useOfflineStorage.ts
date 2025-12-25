import { useState, useEffect, useCallback, useRef } from 'react'
import { openDB, type IDBPDatabase } from 'idb'

const DB_NAME = 'wwhs-offline'
const DB_VERSION = 1
const STORE_NAME = 'sermons'

interface DownloadedSermon {
  file: string           // File path (primary key)
  blob: Blob            // The audio data
  size: number          // File size in bytes
  downloadedAt: number  // Timestamp
  title: string         // Display title
  series?: string       // Series name
}

interface DownloadMetadata {
  title: string
  series?: string
}

// Initialize the database
async function initDB(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'file' })
      }
    },
  })
}

// Singleton database instance
let dbPromise: Promise<IDBPDatabase> | null = null
function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = initDB()
  }
  return dbPromise
}

// Custom event for cross-component sync
const OFFLINE_CHANGED_EVENT = 'wwhs-offline-changed'

export function useOfflineStorage() {
  const [downloadedFiles, setDownloadedFiles] = useState<Set<string>>(new Set())
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const blobUrlCache = useRef<Map<string, string>>(new Map())

  // Load downloaded files list on mount
  useEffect(() => {
    async function loadDownloadedFiles() {
      try {
        const db = await getDB()
        const keys = await db.getAllKeys(STORE_NAME)
        setDownloadedFiles(new Set(keys as string[]))
      } catch (err) {
        console.error('Failed to load offline files:', err)
      }
    }
    loadDownloadedFiles()

    // Listen for changes from other components
    const handleChange = () => loadDownloadedFiles()
    window.addEventListener(OFFLINE_CHANGED_EVENT, handleChange)
    return () => window.removeEventListener(OFFLINE_CHANGED_EVENT, handleChange)
  }, [])

  // Check if a file is downloaded
  const isDownloaded = useCallback((file: string): boolean => {
    return downloadedFiles.has(file)
  }, [downloadedFiles])

  // Get offline blob URL for a file
  const getOfflineUrl = useCallback(async (file: string): Promise<string | null> => {
    // Check cache first
    if (blobUrlCache.current.has(file)) {
      return blobUrlCache.current.get(file)!
    }

    try {
      const db = await getDB()
      const sermon = await db.get(STORE_NAME, file) as DownloadedSermon | undefined
      if (sermon?.blob) {
        const url = URL.createObjectURL(sermon.blob)
        blobUrlCache.current.set(file, url)
        return url
      }
    } catch (err) {
      console.error('Failed to get offline URL:', err)
    }
    return null
  }, [])

  // Download a sermon
  const downloadSermon = useCallback(async (
    file: string,
    url: string,
    metadata: DownloadMetadata
  ): Promise<boolean> => {
    if (isDownloading) return false

    setIsDownloading(true)
    setDownloadProgress(0)

    try {
      // Fetch with progress tracking
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const contentLength = response.headers.get('content-length')
      const total = contentLength ? parseInt(contentLength, 10) : 0

      if (!response.body) {
        throw new Error('No response body')
      }

      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let received = 0

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        chunks.push(value)
        received += value.length

        if (total > 0) {
          setDownloadProgress(Math.round((received / total) * 100))
        }
      }

      // Combine chunks into blob
      const blob = new Blob(chunks, { type: 'audio/mpeg' })

      // Store in IndexedDB
      const db = await getDB()
      const sermon: DownloadedSermon = {
        file,
        blob,
        size: blob.size,
        downloadedAt: Date.now(),
        title: metadata.title,
        series: metadata.series
      }
      await db.put(STORE_NAME, sermon)

      // Update state
      setDownloadedFiles(prev => new Set([...prev, file]))

      // Notify other components
      window.dispatchEvent(new Event(OFFLINE_CHANGED_EVENT))

      return true
    } catch (err) {
      console.error('Failed to download sermon:', err)
      return false
    } finally {
      setIsDownloading(false)
      setDownloadProgress(null)
    }
  }, [isDownloading])

  // Remove a downloaded sermon
  const removeDownload = useCallback(async (file: string): Promise<boolean> => {
    try {
      const db = await getDB()
      await db.delete(STORE_NAME, file)

      // Revoke blob URL if cached
      const cachedUrl = blobUrlCache.current.get(file)
      if (cachedUrl) {
        URL.revokeObjectURL(cachedUrl)
        blobUrlCache.current.delete(file)
      }

      // Update state
      setDownloadedFiles(prev => {
        const next = new Set(prev)
        next.delete(file)
        return next
      })

      // Notify other components
      window.dispatchEvent(new Event(OFFLINE_CHANGED_EVENT))

      return true
    } catch (err) {
      console.error('Failed to remove download:', err)
      return false
    }
  }, [])

  // Get total storage used
  const getStorageUsed = useCallback(async (): Promise<number> => {
    try {
      const db = await getDB()
      const sermons = await db.getAll(STORE_NAME) as DownloadedSermon[]
      return sermons.reduce((total, s) => total + s.size, 0)
    } catch (err) {
      console.error('Failed to get storage used:', err)
      return 0
    }
  }, [])

  return {
    downloadSermon,
    isDownloaded,
    getOfflineUrl,
    removeDownload,
    downloadedFiles,
    downloadProgress,
    isDownloading,
    getStorageUsed
  }
}
