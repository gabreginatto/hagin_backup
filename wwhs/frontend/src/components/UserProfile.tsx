import { useAuth } from '../contexts/AuthContext'
import { useFavorites } from '../hooks/useFavorites'
import './UserProfile.css'

export function UserProfile() {
  const { user, loading, firebaseEnabled, signInWithGoogle, logout } = useAuth()
  const { favorites } = useFavorites()

  if (loading) {
    return (
      <div className="user-profile">
        <div className="profile-loading" />
      </div>
    )
  }

  // Show guest mode message when Firebase is not available
  if (!firebaseEnabled) {
    return (
      <div className="user-profile">
        <div className="profile-card">
          <div className="profile-icon-wrapper">
            <svg className="profile-icon" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
            </svg>
          </div>
          <h2 className="profile-title">Guest Mode</h2>
          <p className="profile-subtitle">Your favorites are saved locally on this device</p>
          <div className="favorites-stat">
            <span className="stat-number">{favorites.length}</span>
            <span className="stat-label">Saved Favorites</span>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="user-profile">
        <div className="profile-card">
          <div className="profile-icon-wrapper">
            <svg className="profile-icon" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
            </svg>
          </div>
          <h2 className="profile-title">Save your favorites forever</h2>
          <p className="profile-subtitle">Sign in to sync favorites across all your devices</p>
          <button className="google-signin-btn" onClick={signInWithGoogle}>
            <svg className="google-icon" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            Sign in with Google
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="user-profile">
      <div className="profile-card signed-in">
        <img
          src={user.photoURL || undefined}
          alt=""
          className="user-avatar"
        />
        <div className="user-info">
          <span className="user-name">{user.displayName}</span>
          <span className="user-email">{user.email}</span>
        </div>
        <div className="favorites-stat">
          <span className="stat-number">{favorites.length}</span>
          <span className="stat-label">Saved Favorites</span>
        </div>
        <button className="signout-btn" onClick={logout}>Sign Out</button>
      </div>
    </div>
  )
}
