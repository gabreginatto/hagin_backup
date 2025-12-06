# WWHS - What Would Hagin Say

A semantic search interface for Kenneth Hagin's teachings. Ask any question and get AI-powered answers with direct audio playback at the exact timestamp.

## Features

- **Semantic Search**: Uses Gemini text-embedding-004 for natural language queries
- **Instant Audio Playback**: Click to play the exact moment in the original recording
- **Similar Results**: Browse related passages ranked by relevance
- **Vintage Design**: Warm, analog-inspired UI that feels like tuning into a classic radio

## Architecture

```
wwhs/
├── backend/                 # FastAPI server
│   ├── app/
│   │   ├── core.py         # Vector loading (GCS + local)
│   │   ├── main.py         # API routes
│   │   ├── search.py       # Cosine similarity search
│   │   └── storage.py      # GCS signed URLs
│   ├── data/
│   │   └── embeddings.npz  # Pre-computed vectors
│   └── Dockerfile
│
└── frontend/               # React + Vite + TypeScript
    └── src/
        ├── components/
        │   ├── SearchInput.tsx
        │   ├── FeaturedAnswer.tsx
        │   └── ResultList.tsx
        ├── api.ts
        └── App.tsx
```

## How It Works

1. **User asks a question** → Frontend sends query to `/api/search`
2. **Query embedding** → Backend embeds the question using Gemini
3. **Vector search** → Cosine similarity against 800+ pre-indexed segments
4. **Results returned** → Top result with signed audio URL + similar passages
5. **Audio playback** → Frontend plays audio starting at the exact timestamp

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/search` | Search with `{ "query": "..." }` |
| GET | `/api/audio/{filename}` | Get signed URL for audio file |
| GET | `/health` | Health check |

## Data Pipeline

The search index is built from transcribed audio:

1. **Transcription**: Whisper (large-v3-turbo) on GCP GPU instances
2. **Chunking**: Split into ~30 second segments with timestamps
3. **Embedding**: Gemini text-embedding-004 (768 dimensions)
4. **Storage**: NPZ format for fast loading, metadata in JSON

Output files in GCS:
- `gs://hagin-audio-archive/vectors/embeddings.npz`
- `gs://hagin-audio-archive/vectors/metadata.json`

## Quick Start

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
uvicorn app.main:app --host 0.0.0.0 --port 8080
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
| `GEMINI_API_KEY` | Google Gemini API key for embeddings |
| `GCS_BUCKET_NAME` | GCS bucket with audio files (default: hagin-audio-archive) |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to service account JSON (for GCS) |

## Deployment

### Docker

```bash
cd backend
docker build -t wwhs-backend .
docker run -p 8080:8080 -e GEMINI_API_KEY=... wwhs-backend
```

### Frontend Build

```bash
cd frontend
npm run build
# Serve dist/ with any static file server
```

## Tech Stack

**Backend**
- FastAPI
- NumPy (vectorized search)
- Google Cloud Storage
- Google Generative AI (embeddings)

**Frontend**
- React 18
- TypeScript
- Vite
- CSS (custom vintage theme)

## License

Private project for personal use.
