import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'

interface AudioState {
  isPlaying: boolean
  currentId: string | null
  audio: HTMLAudioElement | null
  playbackRate: number
  currentTime: number
  duration: number
  currentTrackFile: string | null
  currentTrackStartTime: number
}

interface AudioContextValue {
  currentPlayingId: string | null
  isPlaying: (id: string) => boolean
  play: (id: string, url: string, startSeconds?: number, trackFile?: string) => Promise<void>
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

const AudioContext = createContext<AudioContextValue | null>(null)

export function AudioProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AudioState>({
    isPlaying: false,
    currentId: null,
    audio: null,
    playbackRate: 1,
    currentTime: 0,
    duration: 0,
    currentTrackFile: null,
    currentTrackStartTime: 0
  })
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const startTimeRef = useRef<number>(0) // Ref to avoid stale closure in resume
  const needsInitialSeekRef = useRef<boolean>(false) // Flag for one-shot seek on first play

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    startTimeRef.current = 0
    needsInitialSeekRef.current = false
    setState({
      isPlaying: false,
      currentId: null,
      audio: null,
      playbackRate: 1,
      currentTime: 0,
      duration: 0,
      currentTrackFile: null,
      currentTrackStartTime: 0
    })
  }, [])

  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
    }
    setState(prev => ({ ...prev, isPlaying: false }))
  }, [])

  const resume = useCallback(async () => {
    if (audioRef.current) {
      // Re-enable watchdog if we have a start position and we're far from it
      // This handles the case where browser reset currentTime while paused
      if (startTimeRef.current > 0 &&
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

  const play = useCallback(async (id: string, url: string, startSeconds?: number, trackFile?: string) => {
    // If same audio is already loaded, just resume from correct position
    if (state.currentId === id && audioRef.current) {
      // Re-enable watchdog if we have a start position and we're far from it
      if (startTimeRef.current > 0 &&
          Math.abs(audioRef.current.currentTime - startTimeRef.current) > 2) {
        needsInitialSeekRef.current = true
        audioRef.current.currentTime = startTimeRef.current
      }
      await audioRef.current.play()
      setState(prev => ({ ...prev, isPlaying: true }))
      return
    }

    // Stop any currently playing audio
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
    }

    // Create new audio element
    const audio = new Audio(url)
    audioRef.current = audio

    // Apply current playback rate
    audio.playbackRate = state.playbackRate

    // Set up event listeners
    audio.onended = () => {
      setState(prev => ({ ...prev, isPlaying: false }))
    }
    audio.onpause = () => {
      setState(prev => ({ ...prev, isPlaying: false }))
    }
    audio.onplay = () => {
      setState(prev => ({ ...prev, isPlaying: true }))
    }
    audio.ontimeupdate = () => {
      // WATCHDOG: Keep forcing seek until it sticks (handles mobile browser resets)
      if (needsInitialSeekRef.current) {
        const targetTime = startTimeRef.current
        if (targetTime > 0) {
          // If we're far from target, force seek
          if (Math.abs(audio.currentTime - targetTime) > 2) {
            audio.currentTime = targetTime
          }
          // Only clear flag when we're actually AT the target position
          // This proves the seek actually worked
          else if (audio.currentTime >= targetTime - 1) {
            needsInitialSeekRef.current = false
          }
        }
      }
      // Always update UI state
      setState(prev => ({ ...prev, currentTime: audio.currentTime }))
    }
    audio.onloadedmetadata = () => {
      setState(prev => ({ ...prev, duration: audio.duration }))
    }
    // First attempt at seeking when playback starts (belt-and-suspenders with ontimeupdate)
    // Don't clear the flag here - let ontimeupdate verify the seek actually worked
    audio.onplaying = () => {
      if (needsInitialSeekRef.current) {
        const targetTime = startTimeRef.current
        if (targetTime > 0 && Math.abs(audio.currentTime - targetTime) > 2) {
          audio.currentTime = targetTime
        }
        // Flag will be cleared by ontimeupdate when seek is verified
      }
    }

    // Update state and ref
    startTimeRef.current = startSeconds || 0
    // Set flag to seek on first play if we have a start position
    needsInitialSeekRef.current = (startSeconds !== undefined && startSeconds > 0)
    setState(prev => ({
      ...prev,
      currentId: id,
      audio,
      currentTime: startSeconds || 0,
      currentTrackFile: trackFile || null,
      currentTrackStartTime: startSeconds || 0
    }))

    // Try to play - may fail on mobile without user interaction
    try {
      await audio.play()
      setState(prev => ({ ...prev, isPlaying: true }))
    } catch (err) {
      // Autoplay blocked (common on mobile) - user will need to tap play
      console.log('Autoplay blocked, user interaction required')
      setState(prev => ({ ...prev, isPlaying: false }))
    }
  }, [state.currentId, state.playbackRate])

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
