# WWHS - What Would Hagin Say

<p align="center">
  <img src="https://img.shields.io/badge/React-18.x-61DAFB?style=flat-square&logo=react" alt="React">
  <img src="https://img.shields.io/badge/FastAPI-0.100+-009688?style=flat-square&logo=fastapi" alt="FastAPI">
  <img src="https://img.shields.io/badge/Gemini-AI-4285F4?style=flat-square&logo=google" alt="Gemini">
  <img src="https://img.shields.io/badge/Firebase-Hosting-FFCA28?style=flat-square&logo=firebase" alt="Firebase">
  <img src="https://img.shields.io/badge/Cloud%20Run-Deployed-4285F4?style=flat-square&logo=google-cloud" alt="Cloud Run">
</p>

A semantic search application for Kenneth Hagin's audio teachings. Ask any question in natural language and get AI-synthesized answers with direct audio playback at the exact timestamp where the topic is discussed.

**Live Demo:** [https://hagin-480221.web.app](https://hagin-480221.web.app)

---

## Features

### Core Search Experience
- **Semantic Search**: Natural language queries across 870K+ indexed audio segments using Gemini text-embedding-004
- **AI-Synthesized Answers**: Gemini 2.5 Flash Lite generates conversational answers from retrieved passages
- **Instant Audio Playback**: Click to play the exact moment in the original recording via GCS signed URLs
- **Contextual Query Refinement**: Multi-turn conversations maintain context, automatically combining query history

### Deep Dive Mode
- **Expandable Answers**: Click "Expand on this topic" to get detailed, structured explanations
- **Clickable Source Citations**: Citations like `[1]`, `[2]` in expanded answers are interactive - tap to play that source
- **Source Number Badges**: Each result card displays its source number for easy visual reference

### Follow-up Suggestions
- **AI-Generated Suggestions**: Story teasers, clip recommendations, and related topics
- **Smart Chip UI**: Horizontal scrollable suggestion pills below each answer

### User Features
- **Favorites System**: Save passages with heart button, synced to Firebase Firestore when signed in
- **Google Sign-In**: Firebase Authentication for cross-device favorites sync
- **Guest Mode**: Works without sign-in using local storage
- **Recent Queries**: Quick access to your search history

### Audio Player
- **Global Audio Player**: Persistent player in footer with waveform visualization
- **Playback Controls**: Play/pause, skip ±10s, playback speed (1x, 1.25x, 1.5x, 2x)
- **Visual Feedback**: Playing cards show animated equalizer bars

### Mobile-First Design
- **iOS-Inspired UI**: Dark theme with blur effects and smooth animations
- **Chat-Style Interface**: Conversation thread with user queries and AI responses
- **Horizontal Carousel**: Swipeable result cards with snap scrolling
- **Safe Area Support**: Proper handling of notches and home indicators

---

## Architecture

```
wwhs/
├── backend/                      # FastAPI server (Cloud Run)
│   ├── app/
│   │   ├── main.py              # API routes, CORS, GCS signed URLs
│   │   ├── core.py              # VectorStore - int8 quantized vectors, cosine similarity
│   │   ├── prompts.py           # LLM prompt templates (standard/deep dive modes)
│   │   ├── llm.py               # Gemini integration for answer synthesis
│   │   └── storage.py           # GCS helpers
│   ├── data/
│   │   └── embeddings.npz       # Pre-computed int8 vectors (874K segments, ~70MB)
│   └── wwhs-backend-key.json    # Service account for signed URLs
│
├── frontend/                     # React + Vite + TypeScript (Firebase Hosting)
│   └── src/
│       ├── components/
│       │   ├── SearchInput.tsx      # Search bar with iOS keyboard toolbar
│       │   ├── ResultList.tsx       # Horizontal carousel with source badges
│       │   ├── AnswerText.tsx       # Markdown + clickable citations
│       │   ├── SuggestionChips.tsx  # Follow-up suggestion pills
│       │   ├── GlobalAudioPlayer.tsx# Persistent audio player
│       │   ├── FavoritesSection.tsx # Saved passages view
│       │   └── UserProfile.tsx      # Auth & account management
│       ├── hooks/
│       │   ├── useAudio.tsx         # Global audio state management
│       │   ├── useFavorites.ts      # Firestore/localStorage sync
│       │   └── useRecentQueries.ts  # Search history
│       ├── contexts/
│       │   └── AuthContext.tsx      # Firebase Auth provider
│       ├── config/
│       │   └── firebase.ts          # Firebase initialization
│       └── api.ts                   # Backend API client
│
└── CLAUDE.md                     # Development instructions for Claude Code
```

---

## How It Works

### Search Flow

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  User asks  │────▶│   Embed     │────▶│   Vector    │────▶│  Synthesize │
│  question   │     │   query     │     │   search    │     │   answer    │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
                          │                    │                    │
                    Gemini text-         Dot product          Gemini 2.5
                    embedding-004        vs 874K vectors      Flash Lite
```

1. **User submits query** → Frontend sends to `/api/search` with optional query history
2. **Query refinement** → If multi-turn, Gemini combines query history into optimized search
3. **Query embedding** → Gemini text-embedding-004 generates 768-dim vector
4. **Vector search** → Dot product against 874K pre-indexed segments (int8 quantized)
5. **Answer synthesis** → Gemini 2.5 Flash Lite generates answer + suggestions as JSON
6. **Results returned** → Answer, suggestions, top result + similar passages
7. **Audio playback** → Frontend fetches signed URL and plays at exact timestamp

### Deep Dive Mode

When user clicks "Expand on this topic":
1. Same query sent with `deep_dive=true`
2. Backend uses 20 sources instead of 5 for context
3. Different prompt template for detailed, structured response
4. AI includes `[1]`, `[2]` citations referencing sources
5. Frontend renders citations as clickable orange pills
6. Clicking citation plays corresponding audio source

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/search` | Search with query, history, deep_dive flag |
| `GET` | `/api/audio/{filename}` | Get 1-hour signed URL for audio file |
| `POST` | `/api/summarize` | Generate AI summary for a specific passage |
| `GET` | `/health` | Health check with vector load status |

### Search Request

```json
{
  "query": "How do I release my faith?",
  "query_history": ["faith", "healing"],
  "top_k": 20,
  "deep_dive": false
}
```

### Search Response

```json
{
  "answer": "Faith is released by speaking...",
  "suggestions": ["Hear the wheelchair story", "How he explains healing"],
  "top_result": { "text": "...", "file": "...", "start_seconds": 1234 },
  "similar_results": [...]
}
```

---

## Data Pipeline

The search index is built from transcribed audio:

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Audio     │────▶│  Transcribe │────▶│   Chunk     │────▶│   Embed     │
│   Files     │     │  (Whisper)  │     │  (~30 sec)  │     │  (Gemini)   │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
                                                                   │
                                                                   ▼
                                                           ┌─────────────┐
                                                           │  Quantize   │
                                                           │  (int8)     │
                                                           └─────────────┘
```

1. **Transcription**: Whisper large-v3-turbo on GCP GPU instances (L4/T4)
2. **Chunking**: Split into ~30 second segments preserving sentence boundaries
3. **Embedding**: Gemini text-embedding-004 (768 dimensions)
4. **Quantization**: float32 → int8 for 4x storage reduction
5. **Storage**: NPZ format with embeddings, texts, filenames, timestamps, series names

**Audio Storage**: GCS bucket `gs://hagin-audio-archive/`

---

## Tech Stack

### Backend
- **FastAPI** - High-performance Python API framework
- **NumPy** - Vectorized cosine similarity search
- **Google Cloud Storage** - Audio files with signed URLs
- **Google Generative AI** - Gemini for embeddings and LLM
- **Cloud Run** - Serverless container deployment

### Frontend
- **React 18** - UI framework with hooks
- **TypeScript** - Type-safe development
- **Vite** - Fast build tooling
- **Firebase** - Authentication + Firestore + Hosting
- **react-markdown** - Markdown rendering with custom components

### Infrastructure
- **Cloud Run** - Backend API (auto-scaling, 0 to 3 instances)
- **Firebase Hosting** - Frontend CDN with multi-site support
- **Firestore** - User favorites storage
- **Secret Manager** - API keys and service account credentials

---

## Deployment

### Production URLs
- **Frontend**: https://hagin-480221.web.app
- **Test Site**: https://wwhs-test.web.app
- **Backend API**: https://wwhs-backend-420748690524.us-central1.run.app

### Deploy Backend (Cloud Run)

```bash
cd backend
gcloud run deploy wwhs-backend \
  --source . \
  --region us-central1 \
  --platform managed \
  --allow-unauthenticated \
  --memory 2Gi \
  --service-account wwhs-backend@hagin-480221.iam.gserviceaccount.com \
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,GCS_SA_KEY=gcs-sa-key:latest" \
  --project=hagin-480221
```

### Deploy Frontend (Firebase)

```bash
cd frontend
npm run build
firebase deploy --only hosting:test --project hagin-480221  # Test site
firebase deploy --only hosting:production --project hagin-480221  # Production
```

---

## Local Development

### Prerequisites
- Node.js 18+
- Python 3.10+
- Google Cloud SDK
- Firebase CLI

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Create .env file
echo "GEMINI_API_KEY=your-key-here" > .env

# Run server
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Frontend

```bash
cd frontend
npm install

# Create .env.local for local development
echo "VITE_API_URL=http://localhost:8000" > .env.local

npm run dev
```

Visit `http://localhost:5173`

---

## Environment Variables

### Backend
| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google Gemini API key for embeddings and LLM |
| `GCS_BUCKET_NAME` | GCS bucket with audio files (default: `hagin-audio-archive`) |
| `GCS_SA_KEY` | Service account JSON for signed URLs (via Secret Manager) |

### Frontend
| Variable | Description |
|----------|-------------|
| `VITE_API_URL` | Backend API URL |
| `VITE_FIREBASE_*` | Firebase configuration (API key, project ID, etc.) |

---

## Project Structure Details

### Key Components

| Component | Purpose |
|-----------|---------|
| `SearchInput` | iOS-style search bar with keyboard toolbar |
| `ResultList` | Horizontal carousel with infinite scroll |
| `AnswerText` | Markdown renderer with clickable `[1]` citations |
| `SuggestionChips` | Horizontal scrollable follow-up suggestions |
| `GlobalAudioPlayer` | Persistent bottom player with waveform |
| `FavoritesSection` | Saved passages with floating player |

### Custom Hooks

| Hook | Purpose |
|------|---------|
| `useAudio` | Global audio state, playback controls |
| `useFavorites` | Firestore/localStorage sync for favorites |
| `useRecentQueries` | Search history management |

### Backend Modules

| Module | Purpose |
|--------|---------|
| `main.py` | FastAPI app, routes, CORS configuration |
| `core.py` | VectorStore class, cosine similarity search |
| `prompts.py` | LLM prompt templates for different modes |
| `llm.py` | Gemini integration helpers |

---

## Design System

### Colors
```css
--bg: #000000
--surface-primary: #121212
--surface-secondary: #1E1E1E
--accent: #0A84FF (iOS Blue)
--text-white: #FFFFFF
--text-gray: #8E8E93
```

### Citation Color
- **Orange/Amber** (`#fbbf24`) - Distinct from purple accent and blue links

### Typography
- **Font**: Inter with SF Pro fallbacks
- **Weights**: 400 (normal), 500 (medium), 600 (semibold), 700 (bold), 800 (extra-bold)

---

## License

Private project for personal use.

---

## Credits

- **Audio Content**: Kenneth E. Hagin Ministries
- **AI Models**: Google Gemini (embeddings + LLM)
- **Transcription**: OpenAI Whisper large-v3-turbo
- **Development**: Built with Claude Code
