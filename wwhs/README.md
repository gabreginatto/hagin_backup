# WWHS - What Would Hagin Say

A semantic search interface for Kenneth Hagin's teachings. Ask any question and get AI-powered answers with direct audio playback at the exact timestamp.

## Features

- **Semantic Search**: Uses Gemini text-embedding-004 for natural language queries across 870K+ indexed segments
- **Instant Audio Playback**: Click to play the exact moment in the original recording via GCS signed URLs
- **Similar Results**: Browse related passages ranked by cosine similarity
- **Mobile-First Design**: Dark, modern UI optimized for mobile with iOS-inspired styling

## Architecture

```
wwhs/
├── backend/                 # FastAPI server (port 8000)
│   ├── app/
│   │   ├── core.py         # VectorStore - loads NPZ, cosine similarity search
│   │   ├── main.py         # API routes, GCS signed URLs with service account
│   │   └── storage.py      # GCS helpers
│   ├── data/
│   │   └── embeddings.npz  # Pre-computed int8 vectors (874K segments)
│   └── wwhs-backend-key.json  # Service account for signed URLs
│
└── frontend/               # React + Vite + TypeScript (port 5173)
    └── src/
        ├── components/
        │   ├── SearchInput.tsx    # Search bar with loading state
        │   ├── FeaturedAnswer.tsx # Top result with audio player
        │   └── ResultList.tsx     # Grid of similar results
        ├── api.ts                 # API client
        └── App.tsx
```

## How It Works

1. **User asks a question** → Frontend sends query to `/api/search`
2. **Query embedding** → Backend embeds the question using Gemini text-embedding-004
3. **Vector search** → Dot product against 874K pre-indexed segments (int8 quantized)
4. **Results returned** → Top result + similar passages with metadata
5. **Audio playback** → Frontend fetches signed URL and plays at exact timestamp

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/search` | Search with `{ "query": "...", "top_k": 5 }` |
| GET | `/api/audio/{filename}` | Get 1-hour signed URL for audio file |
| GET | `/health` | Health check with vector load status |

## Data Pipeline

The search index is built from transcribed audio:

1. **Transcription**: Whisper large-v3-turbo on GCP GPU instances
2. **Chunking**: Split into ~30 second segments with timestamps
3. **Embedding**: Gemini text-embedding-004 (768 dimensions)
4. **Quantization**: float32 → int8 for 4x storage reduction
5. **Storage**: NPZ format with embeddings, texts, filenames, timestamps, series names

Audio files stored in GCS bucket: `gs://hagin-audio-archive/`

## Quick Start

```bash
# From project root
./start.sh
```

Or manually:

### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Set environment variables
cp .env.example .env
# Edit .env with your GEMINI_API_KEY

# Run server
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Visit `http://localhost:5173`

## Environment Variables

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google Gemini API key for query embeddings |
| `GCS_BUCKET_NAME` | GCS bucket with audio files (default: hagin-audio-archive) |

Backend uses `wwhs-backend-key.json` service account for generating signed URLs.

## Deployment

Frontend deployed to Firebase Hosting: https://hagin-archive.web.app

### Docker (Backend)

```bash
cd backend
docker build -t wwhs-backend .
docker run -p 8000:8000 -e GEMINI_API_KEY=... wwhs-backend
```

### Frontend Build

```bash
cd frontend
npm run build
firebase deploy --only hosting
```

## Tech Stack

**Backend**
- FastAPI
- NumPy (vectorized cosine similarity)
- Google Cloud Storage (signed URLs)
- Google Generative AI (text-embedding-004)

**Frontend**
- React 18
- TypeScript
- Vite
- TailwindCSS + custom dark theme

## License

Private project for personal use.
