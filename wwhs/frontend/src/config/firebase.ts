import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import type { FirebaseApp } from 'firebase/app'
import type { Auth } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: "hagin-480221.firebaseapp.com",
  projectId: "hagin-480221",
  storageBucket: "hagin-480221.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
}

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
let googleProvider: GoogleAuthProvider | null = null
let firebaseEnabled = false

// Only initialize Firebase if API key is present and valid
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY

if (apiKey && apiKey !== 'undefined' && apiKey.length > 10) {
  try {
    app = initializeApp(firebaseConfig)
    auth = getAuth(app)
    db = getFirestore(app)
    googleProvider = new GoogleAuthProvider()
    firebaseEnabled = true
  } catch (error) {
    console.warn('Firebase initialization failed:', error)
    // App will work without Firebase - favorites use localStorage
    firebaseEnabled = false
  }
}

export { auth, db, googleProvider, firebaseEnabled }
