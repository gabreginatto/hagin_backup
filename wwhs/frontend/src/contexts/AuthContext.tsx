import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { auth, googleProvider, firebaseEnabled } from '../config/firebase'

interface AuthContextType {
  user: User | null
  loading: boolean
  firebaseEnabled: boolean
  signInWithGoogle: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(firebaseEnabled) // Only load if Firebase is enabled
  const [authAvailable, setAuthAvailable] = useState(firebaseEnabled)

  useEffect(() => {
    // Skip auth listener if Firebase is not enabled
    if (!firebaseEnabled || !auth) {
      setLoading(false)
      setAuthAvailable(false)
      return
    }

    try {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        setUser(user)
        setLoading(false)
      }, (error) => {
        // Handle auth errors (e.g., invalid API key)
        console.warn('Auth state listener error:', error)
        setLoading(false)
        setAuthAvailable(false)
      })
      return unsubscribe
    } catch (error) {
      console.warn('Failed to set up auth listener:', error)
      setLoading(false)
      setAuthAvailable(false)
    }
  }, [])

  const signInWithGoogle = async () => {
    if (!auth || !googleProvider || !authAvailable) {
      console.warn('Firebase auth not available')
      return
    }
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (error) {
      console.warn('Sign in failed:', error)
    }
  }

  const logout = async () => {
    if (!auth) return
    try {
      await signOut(auth)
    } catch (error) {
      console.warn('Sign out failed:', error)
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, firebaseEnabled: authAvailable, signInWithGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
