# Hagin Audio Archive

A complete pipeline for transcribing, vectorizing, and searching Kenneth Hagin's audio teachings. Includes distributed GPU transcription on GCP, semantic embeddings with Gemini, and a vintage-themed search webapp.

## Project Overview

```
Hagin/
├── audio/                    # Local audio files (from Google Drive)
├── gcp_whisper_cluster/      # Distributed transcription on GCP GPUs
├── vectorize.py              # Generate embeddings from transcripts
├── wwhs/                     # "What Would Hagin Say" webapp
│   ├── backend/              # FastAPI + semantic search
│   └── frontend/             # React + vintage UI
└── vectors/                  # Local vector cache
```

## Pipeline Stages

### 1. Audio Collection
Audio files are stored in Google Drive and synced to `gs://hagin-audio-archive/audio/`.

### 2. Transcription (GCP Whisper Cluster)
Distributed transcription using Whisper large-v3-turbo on GCP GPU instances.

```bash
cd gcp_whisper_cluster

# Deploy workers (creates L4 GPU instances)
./orchestrate.sh deploy

# Check status
./orchestrate.sh status

# View logs
./orchestrate.sh logs

# Stop workers
./orchestrate.sh stop
```

**Output:** `gs://hagin-audio-archive/transcripts_v3_turbo/*.json`

Each transcript JSON contains:
```json
{
  "file": "sermon_name.mp3",
  "segments": [
    {"start": 0.0, "end": 30.5, "text": "..."},
    ...
  ]
}
```

### 3. Vectorization
Generate embeddings using Gemini text-embedding-004:

```bash
python vectorize.py
```

**Output:**
- `gs://hagin-audio-archive/vectors/embeddings.npz` - NumPy array (N x 768)
- `gs://hagin-audio-archive/vectors/metadata.json` - Segment info

### 4. Web Application (WWHS)
Semantic search interface with audio playback.

```bash
# Backend
cd wwhs/backend
source venv/bin/activate
uvicorn app.main:app --port 8080

# Frontend
cd wwhs/frontend
npm run dev
```

Visit `http://localhost:5173`

## GCS Bucket Structure

```
gs://hagin-audio-archive/
├── audio/                     # Source MP3 files
├── transcripts_v3_turbo/      # Whisper output JSONs
└── vectors/
    ├── embeddings.npz         # Vector embeddings
    ├── metadata.json          # Segment metadata
    └── processed_ids.json     # Tracking file
```

## Environment Setup

### Prerequisites
- Python 3.11+
- Node.js 18+
- Google Cloud SDK (`gcloud`)
- GCP project with Compute Engine API enabled

### Environment Variables

Create `.env` in the root:
```bash
GEMINI_API_KEY=your-api-key
GCS_BUCKET_NAME=hagin-audio-archive
```

### Install Dependencies

```bash
# Root (vectorization)
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Backend
cd wwhs/backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Frontend
cd wwhs/frontend
npm install
```

## Key Components

### GCP Whisper Cluster (`gcp_whisper_cluster/`)

| File | Description |
|------|-------------|
| `orchestrate.sh` | Main deployment script (deploy, stop, status, logs) |
| `setup_worker.sh` | Worker initialization (installs Whisper, CUDA) |
| `transcribe_sharded.py` | Distributed transcription worker |
| `transcribe_from_list.py` | Process specific file list |

### Vectorization (`vectorize.py`)

- Processes transcripts from GCS
- Chunks into ~30 second segments
- Generates 768-dim embeddings via Gemini
- Normalizes vectors for cosine similarity
- Uploads to GCS in NPZ format

### WWHS Webapp (`wwhs/`)

**Backend:**
- FastAPI with `/api/search` and `/api/audio/{file}` endpoints
- Loads vectors from GCS (falls back to local)
- Generates signed URLs for audio streaming

**Frontend:**
- React + TypeScript + Vite
- Vintage radio/library aesthetic
- Featured answer with audio player
- Similar results grid

## API Reference

### POST /api/search
```json
{
  "query": "What is faith?"
}
```

Response:
```json
{
  "top_result": {
    "text": "Faith is...",
    "file": "faith_series_01.mp3",
    "start_time": "12:34",
    "start_seconds": 754.0,
    "score": 0.89,
    "audio_url": "https://storage.googleapis.com/..."
  },
  "similar_results": [...]
}
```

### GET /api/audio/{filename}
Returns signed URL for audio file streaming.

## Tech Stack

| Component | Technology |
|-----------|------------|
| Transcription | Whisper large-v3-turbo, CUDA, GCP L4 GPUs |
| Embeddings | Gemini text-embedding-004 |
| Vector Storage | NumPy NPZ format |
| Backend | FastAPI, Python |
| Frontend | React, TypeScript, Vite |
| Cloud Storage | Google Cloud Storage |
| Audio Streaming | GCS Signed URLs |

## Development

### Run Transcription Locally
```bash
# Single file
python backup_scripts/transcribe_chunked.py --file "path/to/audio.mp3"
```

### Regenerate Vectors
```bash
python vectorize.py --force  # Re-process all transcripts
```

### Build Frontend for Production
```bash
cd wwhs/frontend
npm run build
# Output in dist/
```

## Monitoring

### Check Transcription Progress
```bash
# Count completed transcripts
gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/ | wc -l

# View worker logs
gcloud compute ssh whisper-worker-1 --command="tail -f ~/worker.log"
```

### Check Vector Count
```bash
gsutil cat gs://hagin-audio-archive/vectors/metadata.json | python -c "import json,sys; print(len(json.load(sys.stdin)))"
```

## License

Private project for personal use.
