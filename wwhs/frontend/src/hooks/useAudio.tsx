import { createContext, useContext, useState, useCallback, useRef, useEffect, type ReactNode } from 'react'
import { usePlaybackHistory } from './usePlaybackHistory'

interface TrackMetadata {
  title: string
  series?: string
}

// PlaybackIntent determines how playback behaves:
// - 'share': Hard-lock to timestamp, never update history (preserve user's resume position)
// - 'resume': Single seek to saved position, update history normally
// - 'normal': Standard playback, update history normally
type PlaybackIntent = 'share' | 'resume' | 'normal'

interface AudioState {
  isPlaying: boolean
  currentId: string | null
  audio: HTMLAudioElement | null
  playbackRate: number
  currentTime: number
  duration: number
  currentTrackFile: string | null
  currentTrackStartTime: number
  currentTrackMetadata: TrackMetadata | null
}

interface AudioContextValue {
  currentPlayingId: string | null
  isPlaying: (id: string) => boolean
  play: (id: string, url: string, startSeconds?: number, trackFile?: string, metadata?: TrackMetadata, intent?: PlaybackIntent) => Promise<void>
  pause: () => void
  resume: () => void
  stop: () => void
  skip: (seconds: number) => void
  seek: (time: number) => void
  setSpeed: (rate: number) => void
  cycleSpeed: () => void
  playbackRate: number
  currentTime: number
  duration: number
  currentTrackFile: string | null
  currentTrackStartTime: number
  isCurrentlyPlaying: boolean
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2]
const PROGRESS_SAVE_INTERVAL = 10000 // Save progress every 10 seconds

const AudioContext = createContext<AudioContextValue | null>(null)

// Helper to extract title from filename
function extractTitleFromFilename(filename: string): string {
  // Remove path and extension
  const name = filename.split('/').pop()?.replace(/\.(mp3|wav|m4a|ogg)$/i, '') || filename
  // Try to extract meaningful title (after " - " pattern often used)
  const parts = name.split(' - ')
  if (parts.length > 1) {
    return parts.slice(1).join(' - ').trim()
  }
  return name
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const { addOrUpdate, updateProgress } = usePlaybackHistory()

  const [state, setState] = useState<AudioState>({
    isPlaying: false,
    currentId: null,
    audio: null,
    playbackRate: 1,
    currentTime: 0,
    duration: 0,
    currentTrackFile: null,
    currentTrackStartTime: 0,
    currentTrackMetadata: null
  })
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const startTimeRef = useRef<number>(0)
  const needsInitialSeekRef = useRef<boolean>(false)
  const lastProgressSaveRef = useRef<number>(0)
  const metadataRef = useRef<TrackMetadata | null>(null)
  const playbackIntentRef = useRef<PlaybackIntent>('normal')
  const historyKeyRef = useRef<string | null>(null)

  // Use refs to access current state in callbacks without adding to dependencies
  // This prevents callbacks from being recreated on every state change
  const stateRef = useRef(state)
  stateRef.current = state

  // Save progress periodically during playback (skip for 'share' intent)
  useEffect(() => {
    if (!state.isPlaying || !state.currentId || !state.currentTrackFile) return
    // Never save progress for share intent - preserve user's previous resume position
    if (playbackIntentRef.current === 'share') return

    const interval = setInterval(() => {
      const now = Date.now()
      if (now - lastProgressSaveRef.current >= PROGRESS_SAVE_INTERVAL) {
        lastProgressSaveRef.current = now
        // Use historyKey for progress updates (file-based, not UI-specific id)
        const key = historyKeyRef.current || state.currentId
        if (key && state.duration > 0) {
          updateProgress(key, state.currentTime, state.duration)
        }
      }
    }, 5000) // Check every 5 seconds

    return () => clearInterval(interval)
  }, [state.isPlaying, state.currentId, state.currentTrackFile, state.currentTime, state.duration, updateProgress])

  const stop = useCallback(() => {
    // Save progress before stopping (skip for share intent)
    const currentState = stateRef.current
    if (playbackIntentRef.current !== 'share') {
      const key = historyKeyRef.current || currentState.currentId
      if (key && currentState.duration > 0) {
        updateProgress(key, currentState.currentTime, currentState.duration)
      }
    }

    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    startTimeRef.current = 0
    needsInitialSeekRef.current = false
    metadataRef.current = null
    playbackIntentRef.current = 'normal'
    historyKeyRef.current = null
    setState({
      isPlaying: false,
      currentId: null,
      audio: null,
      playbackRate: 1,
      currentTime: 0,
      duration: 0,
      currentTrackFile: null,
      currentTrackStartTime: 0,
      currentTrackMetadata: null
    })
  }, [updateProgress])

  const pause = useCallback(() => {
    // Save progress when pausing (skip for share intent)
    const currentState = stateRef.current
    if (playbackIntentRef.current !== 'share') {
      const key = historyKeyRef.current || currentState.currentId
      if (key && currentState.duration > 0) {
        updateProgress(key, currentState.currentTime, currentState.duration)
      }
    }

    if (audioRef.current) {
      audioRef.current.pause()
    }
    setState(prev => ({ ...prev, isPlaying: false }))
  }, [updateProgress])

  const resume = useCallback(async () => {
    if (audioRef.current) {
      // Only enforce forced seek for share intent
      if (playbackIntentRef.current === 'share' && startTimeRef.current > 0 &&
          Math.abs(audioRef.current.currentTime - startTimeRef.current) > 2) {
        needsInitialSeekRef.current = true
        audioRef.current.currentTime = startTimeRef.current
      }
      await audioRef.current.play()
      setState(prev => ({ ...prev, isPlaying: true }))
    }
  }, [])

  const skip = useCallback((seconds: number) => {
    if (audioRef.current) {
      const newTime = Math.max(0, Math.min(audioRef.current.duration, audioRef.current.currentTime + seconds))
      audioRef.current.currentTime = newTime
      setState(prev => ({ ...prev, currentTime: newTime }))
    }
  }, [])

  const seek = useCallback((time: number) => {
    if (audioRef.current) {
      const newTime = Math.max(0, Math.min(audioRef.current.duration || time, time))
      audioRef.current.currentTime = newTime
      setState(prev => ({ ...prev, currentTime: newTime }))
    }
  }, [])

  const setSpeed = useCallback((rate: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate
    }
    setState(prev => ({ ...prev, playbackRate: rate }))
  }, [])

  const cycleSpeed = useCallback(() => {
    setState(prev => {
      const currentIndex = SPEED_OPTIONS.indexOf(prev.playbackRate)
      const nextIndex = (currentIndex + 1) % SPEED_OPTIONS.length
      const newRate = SPEED_OPTIONS[nextIndex]
      if (audioRef.current) {
        audioRef.current.playbackRate = newRate
      }
      return { ...prev, playbackRate: newRate }
    })
  }, [])

  const play = useCallback(async (id: string, url: string, startSeconds?: number, trackFile?: string, metadata?: TrackMetadata, intent: PlaybackIntent = 'normal') => {
    // Use ref to get current state without adding to dependencies
    const currentState = stateRef.current

    // If same audio is already loaded, just resume from correct position
    if (currentState.currentId === id && audioRef.current) {
      // Only use forced seek for share intent
      if (intent === 'share' && startTimeRef.current > 0 &&
          Math.abs(audioRef.current.currentTime - startTimeRef.current) > 2) {
        needsInitialSeekRef.current = true
        audioRef.current.currentTime = startTimeRef.current
      }
      await audioRef.current.play()
      setState(prev => ({ ...prev, isPlaying: true }))
      return
    }

    // Stop any currently playing audio (and save its progress if not share)
    if (audioRef.current) {
      if (playbackIntentRef.current !== 'share') {
        const prevKey = historyKeyRef.current || currentState.currentId
        if (prevKey && currentState.duration > 0) {
          updateProgress(prevKey, currentState.currentTime, currentState.duration)
        }
      }
      audioRef.current.pause()
      audioRef.current.src = ''
    }

    // Store intent and history key for this playback session
    playbackIntentRef.current = intent
    // Use file path as stable history key (same file = same resume position)
    historyKeyRef.current = trackFile || id

    // Create new audio element
    const audio = new Audio(url)
    audioRef.current = audio

    // Apply current playback rate
    audio.playbackRate = currentState.playbackRate

    // Store metadata for history tracking
    const trackMetadata = metadata || {
      title: trackFile ? extractTitleFromFilename(trackFile) : 'Unknown Track'
    }
    metadataRef.current = trackMetadata

    // Set up event listeners
    audio.onended = () => {
      // Save final progress when track ends (skip for share intent)
      if (intent !== 'share') {
        const key = trackFile || id
        if (key) {
          updateProgress(key, audio.duration, audio.duration)
        }
      }
      setState(prev => ({ ...prev, isPlaying: false }))
    }
    audio.onpause = () => {
      setState(prev => ({ ...prev, isPlaying: false }))
    }
    audio.onplay = () => {
      setState(prev => ({ ...prev, isPlaying: true }))
    }
    audio.ontimeupdate = () => {
      // WATCHDOG: Keep forcing seek until it sticks
      if (needsInitialSeekRef.current) {
        const targetTime = startTimeRef.current
        if (targetTime > 0) {
          if (Math.abs(audio.currentTime - targetTime) > 2) {
            audio.currentTime = targetTime
          } else if (audio.currentTime >= targetTime - 1) {
            needsInitialSeekRef.current = false
          }
        }
      }
      setState(prev => ({ ...prev, currentTime: audio.currentTime }))
    }
    audio.onloadedmetadata = () => {
      const duration = audio.duration
      setState(prev => ({ ...prev, duration }))

      // For resume/normal: do a single seek to start position (no watchdog)
      if (intent !== 'share' && startSeconds && startSeconds > 0) {
        audio.currentTime = startSeconds
      }

      // Add to playback history when metadata loads (skip for share - preserve user's position)
      if (intent !== 'share' && trackFile) {
        addOrUpdate({
          id: trackFile, // Use file path as stable history key
          file: trackFile,
          title: trackMetadata.title,
          series: trackMetadata.series,
          currentTime: startSeconds || 0,
          duration
        })
      }
    }
    audio.onplaying = () => {
      if (needsInitialSeekRef.current) {
        const targetTime = startTimeRef.current
        if (targetTime > 0 && Math.abs(audio.currentTime - targetTime) > 2) {
          audio.currentTime = targetTime
        }
      }
    }

    // Update state and refs
    startTimeRef.current = startSeconds || 0
    // Only arm watchdog for share intent (hard-lock to timestamp)
    needsInitialSeekRef.current = (intent === 'share' && startSeconds !== undefined && startSeconds > 0)
    lastProgressSaveRef.current = Date.now()

    setState(prev => ({
      ...prev,
      currentId: id,
      audio,
      currentTime: startSeconds || 0,
      currentTrackFile: trackFile || null,
      currentTrackStartTime: startSeconds || 0,
      currentTrackMetadata: trackMetadata
    }))

    // Try to play
    try {
      await audio.play()
      setState(prev => ({ ...prev, isPlaying: true }))
    } catch (err) {
      console.log('Autoplay blocked, user interaction required')
      setState(prev => ({ ...prev, isPlaying: false }))
    }
  }, [addOrUpdate, updateProgress])

  const isPlaying = useCallback((id: string) => {
    return state.isPlaying && state.currentId === id
  }, [state.isPlaying, state.currentId])

  return (
    <AudioContext.Provider value={{
      currentPlayingId: state.currentId,
      isPlaying,
      play,
      pause,
      resume,
      stop,
      skip,
      seek,
      setSpeed,
      cycleSpeed,
      playbackRate: state.playbackRate,
      currentTime: state.currentTime,
      duration: state.duration,
      currentTrackFile: state.currentTrackFile,
      currentTrackStartTime: state.currentTrackStartTime,
      isCurrentlyPlaying: state.isPlaying
    }}>
      {children}
    </AudioContext.Provider>
  )
}

export function useAudio() {
  const context = useContext(AudioContext)
  if (!context) {
    throw new Error('useAudio must be used within an AudioProvider')
  }
  return context
}
