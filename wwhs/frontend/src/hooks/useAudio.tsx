import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react'

interface AudioState {
  isPlaying: boolean
  currentId: string | null
  audio: HTMLAudioElement | null
}

interface AudioContextValue {
  currentPlayingId: string | null
  isPlaying: (id: string) => boolean
  play: (id: string, url: string, startSeconds?: number) => Promise<void>
  pause: () => void
  stop: () => void
}

const AudioContext = createContext<AudioContextValue | null>(null)

export function AudioProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AudioState>({
    isPlaying: false,
    currentId: null,
    audio: null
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
      audio: null
    })
  }, [])

  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
    }
    setState(prev => ({ ...prev, isPlaying: false }))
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

    // Set start time if provided
    if (startSeconds !== undefined) {
      audio.currentTime = startSeconds
    }

    // Update state and play
    setState({
      isPlaying: true,
      currentId: id,
      audio
    })

    await audio.play()
  }, [state.currentId])

  const isPlaying = useCallback((id: string) => {
    return state.isPlaying && state.currentId === id
  }, [state.isPlaying, state.currentId])

  return (
    <AudioContext.Provider value={{
      currentPlayingId: state.currentId,
      isPlaying,
      play,
      pause,
      stop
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
