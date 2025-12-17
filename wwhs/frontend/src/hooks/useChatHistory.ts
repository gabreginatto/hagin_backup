import { useState, useEffect, useCallback } from 'react'
import { collection, onSnapshot, setDoc, deleteDoc, doc, query, orderBy, limit } from 'firebase/firestore'
import { db, firebaseEnabled } from '../config/firebase'
import { useAuth } from '../contexts/AuthContext'

// Types
interface ConversationTurn {
  id: string
  query: string
  answer: string | null
  suggestions: string[]
  results: unknown[]
  timestamp: Date
  isDeepDive?: boolean
  deepDiveAnswer?: string | null
  deepDiveLoading?: boolean
  isTopicOnly?: boolean
  topicLabel?: string
}

export interface SavedChat {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  turns: ConversationTurn[]
  turnCount: number
  previewText?: string
}

interface StoredChatHistory {
  version: number
  chats: SavedChat[]
  lastUpdated: number
}

// Constants
const STORAGE_KEY = 'wwhs-chat-history'
const MAX_CHATS = 50
const CHAT_CHANGED_EVENT = 'wwhs-chat-history-changed'
const CURRENT_VERSION = 1

// Helper: Generate chat title from conversation
function generateChatTitle(turns: ConversationTurn[]): string {
  // Try to find first regular query
  const firstQuery = turns.find(t => t.query && !t.isTopicOnly)?.query
  if (firstQuery) {
    return firstQuery.length > 50 ? firstQuery.slice(0, 47) + '...' : firstQuery
  }
  // Fallback for topic-only searches
  const topicTurn = turns.find(t => t.topicLabel)
  if (topicTurn?.topicLabel) {
    return `Browse: ${topicTurn.topicLabel}`
  }
  return 'New Chat'
}

// Helper: Extract preview text from first answer
function extractPreview(turns: ConversationTurn[]): string {
  const firstAnswer = turns.find(t => t.answer)?.answer
  if (firstAnswer) {
    return firstAnswer.length > 80 ? firstAnswer.slice(0, 77) + '...' : firstAnswer
  }
  return ''
}

// Helper: Sanitize conversation for Firestore (convert Dates, remove undefined)
function sanitizeForFirestore(conversation: ConversationTurn[]): unknown[] {
  return conversation.map(turn => {
    const sanitized: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(turn)) {
      if (value === undefined) continue // Skip undefined values
      if (value instanceof Date) {
        sanitized[key] = value.getTime() // Convert Date to timestamp
      } else {
        sanitized[key] = value
      }
    }
    return sanitized
  })
}

// Helper: Format relative time
export function formatRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diff = now - timestamp

  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`

  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  })
}

// localStorage helpers
function loadFromLocalStorage(): SavedChat[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (!stored) return []
    const data: StoredChatHistory = JSON.parse(stored)
    // Sort by updatedAt descending
    return data.chats.sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    console.warn('Failed to load chat history from localStorage')
    return []
  }
}

function saveToLocalStorage(chats: SavedChat[]) {
  try {
    const data: StoredChatHistory = {
      version: CURRENT_VERSION,
      chats: chats.slice(0, MAX_CHATS),
      lastUpdated: Date.now()
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch (err) {
    console.error('Failed to save chat history to localStorage:', err)
  }
}

export function useChatHistory() {
  const { user } = useAuth()
  const [chats, setChats] = useState<SavedChat[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)

  // Load chats on mount or auth change
  useEffect(() => {
    if (firebaseEnabled && db && user) {
      // Firestore realtime listener for logged-in users
      const chatHistoryRef = collection(db, 'users', user.uid, 'chatHistory')
      const q = query(chatHistoryRef, orderBy('updatedAt', 'desc'), limit(MAX_CHATS))

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const items = snapshot.docs.map(doc => {
          const data = doc.data()
          return {
            id: doc.id,
            title: data.title || 'Untitled',
            createdAt: data.createdAt || Date.now(),
            updatedAt: data.updatedAt || Date.now(),
            turns: data.turns || [],
            turnCount: data.turnCount || 0,
            previewText: data.previewText || ''
          } as SavedChat
        })
        setChats(items)
      }, (error) => {
        console.error('Firestore chat history error:', error)
        // Fallback to localStorage on error
        setChats(loadFromLocalStorage())
      })

      return unsubscribe
    } else {
      // localStorage for guests
      setChats(loadFromLocalStorage())

      // Listen for changes from other hook instances
      const handleChange = () => {
        setChats(loadFromLocalStorage())
      }
      window.addEventListener(CHAT_CHANGED_EVENT, handleChange)
      return () => window.removeEventListener(CHAT_CHANGED_EVENT, handleChange)
    }
  }, [user])

  // Start a new chat (generate new unique ID immediately)
  const startNewChat = useCallback(() => {
    const newId = `chat-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    setCurrentChatId(newId)
  }, [])

  // Update or create chat from conversation
  const updateCurrentChat = useCallback(async (conversation: ConversationTurn[]) => {
    if (conversation.length === 0) return

    const now = Date.now()

    if (firebaseEnabled && db && user) {
      // Firestore mode - try to save, fall back to localStorage on error
      try {
        const sanitizedTurns = sanitizeForFirestore(conversation)
        if (currentChatId) {
          // Update existing chat
          const chatRef = doc(db, 'users', user.uid, 'chatHistory', currentChatId)
          await setDoc(chatRef, {
            title: generateChatTitle(conversation),
            updatedAt: now,
            turns: sanitizedTurns,
            turnCount: conversation.length,
            previewText: extractPreview(conversation)
          }, { merge: true })
        } else {
          // Create new chat with unique ID
          const newId = `chat-${now}-${Math.random().toString(36).substr(2, 9)}`
          const chatRef = doc(db, 'users', user.uid, 'chatHistory', newId)
          await setDoc(chatRef, {
            title: generateChatTitle(conversation),
            createdAt: now,
            updatedAt: now,
            turns: sanitizedTurns,
            turnCount: conversation.length,
            previewText: extractPreview(conversation)
          })
          setCurrentChatId(newId)
        }
        return // Success, exit early
      } catch (error) {
        console.warn('Firestore save failed, falling back to localStorage:', error)
        // Fall through to localStorage mode
      }
    }

    // localStorage mode (also used as fallback when Firestore fails)
    setChats(prev => {
        let updated: SavedChat[]

        if (currentChatId) {
          // Update existing chat
          const existingIndex = prev.findIndex(c => c.id === currentChatId)
          if (existingIndex >= 0) {
            const existing = prev[existingIndex]
            // Check if actually changed
            if (existing.turnCount === conversation.length) {
              const lastExisting = existing.turns[existing.turns.length - 1]
              const lastNew = conversation[conversation.length - 1]
              if (lastExisting?.id === lastNew?.id) {
                return prev // No change
              }
            }
            updated = [...prev]
            updated[existingIndex] = {
              ...existing,
              title: generateChatTitle(conversation),
              updatedAt: now,
              turns: conversation,
              turnCount: conversation.length,
              previewText: extractPreview(conversation)
            }
            // Move to front
            const [movedItem] = updated.splice(existingIndex, 1)
            updated.unshift(movedItem)
          } else {
            // Chat not found, create new
            const newChat: SavedChat = {
              id: currentChatId,
              title: generateChatTitle(conversation),
              createdAt: now,
              updatedAt: now,
              turns: conversation,
              turnCount: conversation.length,
              previewText: extractPreview(conversation)
            }
            updated = [newChat, ...prev].slice(0, MAX_CHATS)
          }
        } else {
          // Create new chat with unique ID
          const newId = `chat-${now}-${Math.random().toString(36).substr(2, 9)}`
          const newChat: SavedChat = {
            id: newId,
            title: generateChatTitle(conversation),
            createdAt: now,
            updatedAt: now,
            turns: conversation,
            turnCount: conversation.length,
            previewText: extractPreview(conversation)
          }
          setCurrentChatId(newId)
          updated = [newChat, ...prev].slice(0, MAX_CHATS)
        }

        saveToLocalStorage(updated)
        window.dispatchEvent(new Event(CHAT_CHANGED_EVENT))
        return updated
      })
  }, [user, currentChatId])

  // Load a chat by ID
  const loadChat = useCallback((chatId: string): ConversationTurn[] | null => {
    const chat = chats.find(c => c.id === chatId)
    if (chat) {
      setCurrentChatId(chatId)
      return chat.turns
    }
    return null
  }, [chats])

  // Delete a chat
  const deleteChat = useCallback(async (chatId: string) => {
    if (firebaseEnabled && db && user) {
      // Firestore mode
      await deleteDoc(doc(db, 'users', user.uid, 'chatHistory', chatId))
    } else {
      // localStorage mode
      setChats(prev => {
        const updated = prev.filter(c => c.id !== chatId)
        saveToLocalStorage(updated)
        window.dispatchEvent(new Event(CHAT_CHANGED_EVENT))
        return updated
      })
    }

    // Clear currentChatId if deleting current chat
    if (chatId === currentChatId) {
      setCurrentChatId(null)
    }
  }, [user, currentChatId])

  // Get chat by ID
  const getChatById = useCallback((chatId: string): SavedChat | undefined => {
    return chats.find(c => c.id === chatId)
  }, [chats])

  return {
    chats,
    currentChatId,
    startNewChat,
    updateCurrentChat,
    loadChat,
    deleteChat,
    getChatById
  }
}
