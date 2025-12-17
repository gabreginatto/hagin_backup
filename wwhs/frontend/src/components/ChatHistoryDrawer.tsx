import { useRef, useEffect, useCallback } from 'react'
import { SavedChat, formatRelativeTime } from '../hooks/useChatHistory'
import './ChatHistoryDrawer.css'

interface ChatHistoryDrawerProps {
  isOpen: boolean
  onClose: () => void
  chats: SavedChat[]
  currentChatId: string | null
  onSelectChat: (chatId: string) => void
  onDeleteChat: (chatId: string) => void
  onNewChat: () => void
}

// Helper to determine chat type from title
function getChatType(title: string): 'scripture' | 'topic' | 'testimony' | 'search' {
  if (title.startsWith('Browse:')) {
    const content = title.slice(7).trim()
    // Check for scripture patterns (book names with numbers)
    if (/^(Gen|Exo|Lev|Num|Deu|Jos|Jdg|Rut|1 Sam|2 Sam|1 Kgs|2 Kgs|1 Chr|2 Chr|Ezr|Neh|Est|Job|Psa|Pro|Ecc|Son|Isa|Jer|Lam|Eze|Dan|Hos|Joe|Amo|Oba|Jon|Mic|Nah|Hab|Zep|Hag|Zec|Mal|Mat|Mar|Luk|Joh|Act|Rom|1 Cor|2 Cor|Gal|Eph|Php|Col|1 The|2 The|1 Tim|2 Tim|Tit|Phm|Heb|Jas|1 Pet|2 Pet|1 Joh|2 Joh|3 Joh|Jud|Rev)/i.test(content)) {
      return 'scripture'
    }
    // Check for testimony conditions
    if (/healing|cancer|financial|marriage|depression|addiction|anxiety|miracle/i.test(content)) {
      return 'testimony'
    }
    return 'topic'
  }
  return 'search'
}

// Icon components for each type
function ChatIcon({ type }: { type: 'scripture' | 'topic' | 'testimony' | 'search' }) {
  switch (type) {
    case 'scripture':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 6v12M8 12h8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'topic':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 2L2 7l10 5 10-5-10-5z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M2 17l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M2 12l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'testimony':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
  }
}

export function ChatHistoryDrawer({
  isOpen,
  onClose,
  chats,
  currentChatId,
  onSelectChat,
  onDeleteChat,
  onNewChat
}: ChatHistoryDrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null)

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Handle backdrop click
  const handleBackdropClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }, [onClose])

  // Handle chat selection
  const handleSelectChat = useCallback((chatId: string) => {
    onSelectChat(chatId)
    onClose()
  }, [onSelectChat, onClose])

  // Handle delete
  const handleDelete = useCallback((e: React.MouseEvent, chatId: string) => {
    e.stopPropagation()
    onDeleteChat(chatId)
  }, [onDeleteChat])

  // Handle new chat
  const handleNewChat = useCallback(() => {
    onNewChat()
  }, [onNewChat])

  if (!isOpen) return null

  return (
    <>
      {/* Backdrop */}
      <div className="chat-history-backdrop" onClick={handleBackdropClick} />

      {/* Drawer */}
      <div className="chat-history-drawer" ref={drawerRef}>
        {/* Drag handle */}
        <div className="chat-history-handle-container">
          <div className="chat-history-handle" />
        </div>

        {/* Header */}
        <div className="chat-history-header">
          <div className="chat-history-header-text">
            <h2 className="chat-history-title">Chat History</h2>
            <p className="chat-history-subtitle">Continue a previous conversation.</p>
          </div>
          <button className="chat-history-close-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* New Chat Button */}
        <button className="chat-history-new-btn" onClick={handleNewChat}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Start New Conversation
        </button>

        {/* Chat list */}
        {chats.length > 0 ? (
          <div className="chat-history-list">
            {chats.map((chat) => {
              const chatType = getChatType(chat.title)
              return (
                <div key={chat.id} className="chat-item-wrapper">
                  <div
                    className={`chat-item ${chat.id === currentChatId ? 'active' : ''}`}
                    onClick={() => handleSelectChat(chat.id)}
                  >
                    {/* Icon */}
                    <div className={`chat-item-icon ${chatType}`}>
                      <ChatIcon type={chatType} />
                    </div>

                    {/* Content */}
                    <div className="chat-item-content">
                      <h3 className="chat-item-title">{chat.title}</h3>
                      {chat.previewText && (
                        <p className="chat-item-preview">{chat.previewText}</p>
                      )}
                      <div className="chat-item-meta">
                        <span className="chat-item-time">
                          {formatRelativeTime(chat.updatedAt)}
                        </span>
                        <span className="chat-item-count">
                          {chat.turnCount} {chat.turnCount === 1 ? 'message' : 'messages'}
                        </span>
                      </div>
                    </div>

                    {/* Delete button */}
                    <button
                      className="chat-item-delete-btn"
                      onClick={(e) => handleDelete(e, chat.id)}
                      aria-label="Delete chat"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          /* Empty state */
          <div className="chat-history-empty">
            <svg className="chat-history-empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h3 className="chat-history-empty-title">No conversations yet</h3>
            <p className="chat-history-empty-text">
              Your search history will appear here.<br />
              Start a conversation to see it saved.
            </p>
          </div>
        )}
      </div>
    </>
  )
}
