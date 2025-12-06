"""
Core configuration and vector loading logic.
Supports loading from local files or GCS.
"""
import os
import json
import tempfile
from pathlib import Path
from io import BytesIO
import numpy as np
from dotenv import load_dotenv
from google.cloud import storage

load_dotenv()

# Configuration
GCS_BUCKET_NAME = os.getenv("GCS_BUCKET_NAME", "hagin-audio-archive")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
DATA_DIR = Path(__file__).parent.parent / "data"

# GCS paths for vectors
GCS_VECTORS_PREFIX = "vectors/"
GCS_EMBEDDINGS_FILE = f"{GCS_VECTORS_PREFIX}embeddings.npz"
GCS_METADATA_FILE = f"{GCS_VECTORS_PREFIX}metadata.json"

# Local fallback paths
LOCAL_EMBEDDINGS_FILE = DATA_DIR / "embeddings.npz"

# Global state for loaded embeddings
_embeddings_cache = None
_storage_client = None


def get_storage_client():
    """Get or create a GCS storage client."""
    global _storage_client
    if _storage_client is None:
        _storage_client = storage.Client()
    return _storage_client


def download_from_gcs(blob_name: str) -> bytes:
    """Download a file from GCS and return its contents."""
    client = get_storage_client()
    bucket = client.bucket(GCS_BUCKET_NAME)
    blob = bucket.blob(blob_name)
    return blob.download_as_bytes()


def load_embeddings_from_gcs():
    """Load embeddings from GCS (embeddings.npz + metadata.json)."""
    print("Loading embeddings from GCS...")

    # Download embeddings.npz
    embeddings_bytes = download_from_gcs(GCS_EMBEDDINGS_FILE)
    embeddings_data = np.load(BytesIO(embeddings_bytes))
    vectors = embeddings_data["vectors"]

    # Download metadata.json
    metadata_bytes = download_from_gcs(GCS_METADATA_FILE)
    metadata = json.loads(metadata_bytes.decode("utf-8"))

    # Build arrays from metadata
    n_segments = len(metadata)
    texts = np.array([m["text"] for m in metadata])
    files = np.array([m["file"] for m in metadata])
    timestamps = np.array([m["start_time"] for m in metadata])
    start_seconds = np.array([m["start_seconds"] for m in metadata], dtype=np.float32)
    series = np.array([m.get("series", "") for m in metadata])

    print(f"Loaded {len(vectors)} embeddings from GCS")

    return {
        "vectors": vectors,
        "texts": texts,
        "files": files,
        "timestamps": timestamps,
        "start_seconds": start_seconds,
        "series": series,
    }


def load_embeddings_from_local():
    """Load embeddings from local .npz file (legacy format)."""
    if not LOCAL_EMBEDDINGS_FILE.exists():
        raise FileNotFoundError(
            f"Embeddings file not found at {LOCAL_EMBEDDINGS_FILE}. "
            "Run ingest.py first or ensure GCS vectors are available."
        )

    print("Loading embeddings from local file...")
    data = np.load(LOCAL_EMBEDDINGS_FILE, allow_pickle=True)

    result = {
        "vectors": data["vectors"],
        "texts": data["texts"],
        "files": data["files"],
        "timestamps": data["timestamps"],
        "start_seconds": data["start_seconds"],
        "series": data["series"],
    }

    print(f"Loaded {len(result['vectors'])} embeddings from local file")
    return result


def load_embeddings():
    """
    Load embeddings, preferring GCS if available, falling back to local.
    Caches result for reuse.
    """
    global _embeddings_cache

    if _embeddings_cache is not None:
        return _embeddings_cache

    # Try GCS first
    try:
        _embeddings_cache = load_embeddings_from_gcs()
        return _embeddings_cache
    except Exception as e:
        print(f"Failed to load from GCS: {e}")
        print("Falling back to local embeddings...")

    # Fall back to local
    _embeddings_cache = load_embeddings_from_local()
    return _embeddings_cache


def get_embeddings():
    """Get cached embeddings, loading if necessary."""
    return load_embeddings()
