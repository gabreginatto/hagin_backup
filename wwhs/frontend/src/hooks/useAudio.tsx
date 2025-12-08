import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'

interface AudioState {
  isPlaying: boolean
  currentId: string | null
  audio: HTMLAudioElement | null
  playbackRate: number
  currentTime: number
  duration: number
}

interface AudioContextValue {
  currentPlayingId: string | null
  isPlaying: (id: string) => boolean
  play: (id: string, url: string, startSeconds?: number) => Promise<void>
  pause: () => void
  stop: () => void
  skip: (seconds: number) => void
  setSpeed: (rate: number) => void
  cycleSpeed: () => void
  playbackRate: number
  currentTime: number
  duration: number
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
    duration: 0
  })
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
      audioRef.current = null
    }
    setState({
      isPlaying: false,
      currentId: null,
      audio: null,
      playbackRate: 1,
      currentTime: 0,
      duration: 0
    })
  }, [])

  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
    }
    setState(prev => ({ ...prev, isPlaying: false }))
  }, [])

  const skip = useCallback((seconds: number) => {
    if (audioRef.current) {
      const newTime = Math.max(0, Math.min(audioRef.current.duration, audioRef.current.currentTime + seconds))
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

  const play = useCallback(async (id: string, url: string, startSeconds?: number) => {
    // If same audio is playing, just resume
    if (state.currentId === id && audioRef.current) {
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
      setState(prev => ({ ...prev, currentTime: audio.currentTime }))
    }
    audio.onloadedmetadata = () => {
      setState(prev => ({ ...prev, duration: audio.duration }))
    }

    // Set start time if provided
    if (startSeconds !== undefined) {
      audio.currentTime = startSeconds
    }

    // Update state and play
    setState(prev => ({
      ...prev,
      isPlaying: true,
      currentId: id,
      audio,
      currentTime: startSeconds || 0
    }))

    await audio.play()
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
      stop,
      skip,
      setSpeed,
      cycleSpeed,
      playbackRate: state.playbackRate,
      currentTime: state.currentTime,
      duration: state.duration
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
