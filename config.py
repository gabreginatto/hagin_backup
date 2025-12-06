import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

# Paths
BASE_DIR = Path(__file__).parent
AUDIO_DIR = BASE_DIR / "audio"
TRANSCRIPTS_DIR = BASE_DIR / "transcripts"
PROGRESS_FILE = BASE_DIR / "progress.json"
CREDENTIALS_FILE = BASE_DIR / "credentials.json"
TOKEN_FILE = BASE_DIR / "token.json"

# Create directories if they don't exist
AUDIO_DIR.mkdir(exist_ok=True)
TRANSCRIPTS_DIR.mkdir(exist_ok=True)

# API Keys
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
DRIVE_FOLDER_ID = os.getenv("DRIVE_FOLDER_ID", "0By9L7pZkEaISMW9uNTVWLXdxU2s")

# Parallelism
MAX_PARALLEL_TRANSCRIPTIONS = int(os.getenv("MAX_PARALLEL_TRANSCRIPTIONS", "5"))

# Supported audio formats
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".wma"}

# Gemini pricing (per 1M tokens)
PRICING = {
    "audio_input": 0.30,  # per 1M tokens
    "text_output": 0.40,  # per 1M tokens
    "tokens_per_second": 32,  # audio tokens per second
}

# Google Drive API scopes
SCOPES = ["https://www.googleapis.com/auth/drive.readonly"]

# GCP Settings
GCP_PROJECT_ID = os.getenv("GCP_PROJECT_ID", "hagin-480221")
GCP_LOCATION = os.getenv("GCP_LOCATION", "us-central1")
GCS_BUCKET_NAME = os.getenv("GCS_BUCKET_NAME", "hagin-audio-archive")
GCS_TRANSCRIPTS_PREFIX = "transcripts_v3_turbo/"
GCS_VECTORS_PREFIX = "vectors/"
