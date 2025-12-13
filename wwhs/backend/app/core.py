import os
import threading
import numpy as np
import google.generativeai as genai
from pathlib import Path
from functools import lru_cache

# --- CONFIG ---
BASE_DIR = Path(__file__).parent.parent
DATA_PATH = BASE_DIR / "data" / "embeddings_windowed.npz"  # 90s windows with 50% overlap

# Configure Gemini
GENAI_API_KEY = os.getenv("GEMINI_API_KEY")
if GENAI_API_KEY:
    genai.configure(api_key=GENAI_API_KEY)

class VectorStore:
    def __init__(self):
        self.embeddings = None
        self.ids = None
        self.texts = None
        self.filenames = None
        self.timestamps = None
        self.series = None
        self.loaded = False
        self._lock = threading.Lock()  # Thread-safe lazy loading

    def _ensure_loaded(self):
        """Lazy-load vectors on first access (thread-safe)."""
        if self.loaded:
            return True
        with self._lock:
            # Double-check after acquiring lock
            if not self.loaded:
                self.load()
        return self.loaded

    def load(self):
        """Loads the compressed NPZ file into memory."""
        if not DATA_PATH.exists():
            print(f"WARNING: Vectors file not found at {DATA_PATH}")
            return

        print(f"Loading vectors from {DATA_PATH}...")
        data = np.load(DATA_PATH)
        
        # Load int8 embeddings and cast to float32 for calculation
        # We divide by 127 to restore the approximate range [-1, 1]
        self.embeddings = data['embeddings'].astype(np.float32) / 127.0
        
        self.ids = data['ids']
        self.texts = data['texts']
        self.filenames = data['filenames']
        self.timestamps = data['timestamps_start']
        self.series = data['series_names']
        
        self.loaded = True
        print(f"Loaded {len(self.ids)} vectors.")

    def search(self, query_vector: list[float], top_k: int = 5):
        # Lazy-load vectors on first search
        if not self._ensure_loaded():
            return []

        # Convert query to numpy array
        q = np.array(query_vector, dtype=np.float32)
        
        # Compute Cosine Similarity
        # Since vectors are normalized during ingestion, Dot Product == Cosine Similarity
        scores = np.dot(self.embeddings, q)

        # Boost Kenneth E Hagin content by 15%
        # Check for both "kenneth e hagin" and "hagin" in filenames
        filenames_lower = np.char.lower(self.filenames.astype(str))
        is_hagin = (np.char.find(filenames_lower, "kenneth e hagin") != -1) | \
                   (np.char.find(filenames_lower, "hagin") != -1)
        scores = np.where(is_hagin, scores * 1.15, scores)

        # Get top K indices
        # argsort is ascending, so we take the last K and reverse them
        top_indices = np.argsort(scores)[-top_k:][::-1]
        
        results = []
        for idx in top_indices:
            timestamp_val = self.timestamps[idx]
            # Parse timestamp to get start_seconds (format: "HH:MM:SS" or seconds)
            try:
                if isinstance(timestamp_val, (int, float)):
                    start_seconds = float(timestamp_val)
                else:
                    ts_str = str(timestamp_val)
                    if ':' in ts_str:
                        parts = ts_str.split(':')
                        if len(parts) == 3:
                            start_seconds = int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
                        elif len(parts) == 2:
                            start_seconds = int(parts[0]) * 60 + float(parts[1])
                        else:
                            start_seconds = float(ts_str)
                    else:
                        start_seconds = float(ts_str)
            except:
                start_seconds = 0.0

            results.append({
                "text": str(self.texts[idx]),
                "file": str(self.filenames[idx]),
                "start_time": str(timestamp_val),
                "start_seconds": start_seconds,
                "series": str(self.series[idx]),
                "score": float(scores[idx]),
            })

        return results

# Singleton instance
store = VectorStore()