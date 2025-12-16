import os
import json
import threading
import numpy as np
import google.generativeai as genai
from pathlib import Path
from functools import lru_cache
from typing import Optional, List
from google.cloud import storage
from google.oauth2 import service_account

# --- CONFIG ---
BASE_DIR = Path(__file__).parent.parent
DATA_PATH = BASE_DIR / "data" / "embeddings_windowed.npz"  # 90s windows with 50% overlap
ENRICHED_DATA_PATH = BASE_DIR / "data" / "enriched_metadata_final.json"  # Enrichment data with parent_topics
BUCKET_NAME = "hagin-audio-archive"
GCS_ENRICHED_PATH = "enriched/enriched_metadata_final.json"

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
        # Enrichment data: segment_id -> parent_topics
        self.enrichment_data = {}
        self.enrichment_loaded = False

    def _ensure_loaded(self):
        """Lazy-load vectors on first access (thread-safe)."""
        if self.loaded:
            return True
        with self._lock:
            # Double-check after acquiring lock
            if not self.loaded:
                self.load()
        return self.loaded

    def _load_enrichment_data(self):
        """Load enrichment data with parent_topics for topic filtering."""
        if self.enrichment_loaded:
            return

        # Try local file first
        if ENRICHED_DATA_PATH.exists():
            print(f"Loading enrichment data from {ENRICHED_DATA_PATH}...")
            with open(ENRICHED_DATA_PATH, 'r') as f:
                data = json.load(f)
            self.enrichment_data = data
            self.enrichment_loaded = True
            print(f"Loaded enrichment data for {len(data)} segments")
            return

        # Try downloading from GCS
        try:
            print(f"Downloading enrichment data from GCS...")
            gcs_sa_key_json = os.getenv("GCS_SA_KEY")
            if gcs_sa_key_json:
                key_data = json.loads(gcs_sa_key_json)
                credentials = service_account.Credentials.from_service_account_info(key_data)
                client = storage.Client(credentials=credentials)
            else:
                client = storage.Client()

            bucket = client.bucket(BUCKET_NAME)
            blob = bucket.blob(GCS_ENRICHED_PATH)

            if blob.exists():
                # Download to memory
                content = blob.download_as_string()
                data = json.loads(content)
                self.enrichment_data = data
                self.enrichment_loaded = True
                print(f"Loaded enrichment data for {len(data)} segments from GCS")

                # Cache locally for faster startup
                ENRICHED_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
                with open(ENRICHED_DATA_PATH, 'w') as f:
                    json.dump(data, f)
                print(f"Cached enrichment data to {ENRICHED_DATA_PATH}")
            else:
                print(f"WARNING: Enrichment data not found in GCS")
        except Exception as e:
            print(f"WARNING: Could not load enrichment data: {e}")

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

        # Also load enrichment data for topic filtering
        self._load_enrichment_data()

    def _get_segment_id(self, idx: int) -> str:
        """Generate a segment ID from index that matches enrichment data keys."""
        # The enrichment data uses "w_0", "w_1", etc. as keys
        return f"w_{idx}"

    def _has_parent_topic(self, idx: int, topic: str) -> bool:
        """Check if a segment has the specified parent topic."""
        if not self.enrichment_loaded:
            return True  # If no enrichment data, allow all

        seg_id = self._get_segment_id(idx)
        seg_data = self.enrichment_data.get(seg_id, {})
        parent_topics = seg_data.get("parent_topics", [])
        return topic in parent_topics

    def _has_parent_condition(self, idx: int, condition: str) -> bool:
        """Check if a segment has the specified parent condition (for testimonies)."""
        if not self.enrichment_loaded:
            return True  # If no enrichment data, allow all

        seg_id = self._get_segment_id(idx)
        seg_data = self.enrichment_data.get(seg_id, {})
        parent_conditions = seg_data.get("parent_conditions", [])
        return condition in parent_conditions

    def _has_specific_condition(self, idx: int, condition_id: str) -> bool:
        """Check if a segment has the specified specific condition ID (for type-ahead)."""
        if not self.enrichment_loaded:
            return True  # If no enrichment data, allow all

        seg_id = self._get_segment_id(idx)
        seg_data = self.enrichment_data.get(seg_id, {})
        specific_conditions = seg_data.get("specific_condition_ids", [])
        return condition_id in specific_conditions

    def _has_scripture(self, idx: int, scripture_id: str) -> bool:
        """Check if a segment has the specified scripture ID (e.g., 'John_3')."""
        if not self.enrichment_loaded:
            return True  # If no enrichment data, allow all

        seg_id = self._get_segment_id(idx)
        seg_data = self.enrichment_data.get(seg_id, {})
        scripture_ids = seg_data.get("scripture_ids", [])
        return scripture_id in scripture_ids

    def search(self, query_vector: list[float], top_k: int = 5, topic_filter: Optional[str] = None, condition_filter: Optional[str] = None, specific_condition: Optional[str] = None, scripture: Optional[str] = None):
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

        # If topic filter is specified, apply it
        if topic_filter and self.enrichment_loaded:
            # Create a mask for segments that have the specified parent topic
            topic_mask = np.array([self._has_parent_topic(i, topic_filter) for i in range(len(scores))])
            # Set scores to -inf for segments that don't match the topic
            scores = np.where(topic_mask, scores, -np.inf)

        # If condition filter is specified, apply it (for testimonies drawer)
        if condition_filter and self.enrichment_loaded:
            # Create a mask for segments that have the specified parent condition
            condition_mask = np.array([self._has_parent_condition(i, condition_filter) for i in range(len(scores))])
            # Set scores to -inf for segments that don't match the condition
            scores = np.where(condition_mask, scores, -np.inf)

        # If specific condition filter is specified, apply it (for type-ahead search)
        if specific_condition and self.enrichment_loaded:
            # Create a mask for segments that have the specified specific condition ID
            specific_mask = np.array([self._has_specific_condition(i, specific_condition) for i in range(len(scores))])
            # Set scores to -inf for segments that don't match
            scores = np.where(specific_mask, scores, -np.inf)

        # If scripture filter is specified, apply it (for scripture drawer)
        if scripture and self.enrichment_loaded:
            # Create a mask for segments that have the specified scripture ID
            scripture_mask = np.array([self._has_scripture(i, scripture) for i in range(len(scores))])
            # Set scores to -inf for segments that don't match
            scores = np.where(scripture_mask, scores, -np.inf)

        # Get top K indices
        # argsort is ascending, so we take the last K and reverse them
        top_indices = np.argsort(scores)[-top_k:][::-1]

        results = []
        for idx in top_indices:
            # Skip results with -inf score (filtered out)
            if scores[idx] == -np.inf:
                continue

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

            # Get enrichment data for this segment
            seg_id = self._get_segment_id(idx)
            seg_enrichment = self.enrichment_data.get(seg_id, {})

            results.append({
                "text": str(self.texts[idx]),
                "file": str(self.filenames[idx]),
                "start_time": str(timestamp_val),
                "start_seconds": start_seconds,
                "series": str(self.series[idx]),
                "score": float(scores[idx]),
                # Summary from enrichment data
                "summary": seg_enrichment.get("summary", ""),
                # Topic and filter metadata
                "parent_topics": seg_enrichment.get("parent_topics", []),
                "parent_conditions": seg_enrichment.get("parent_conditions", []),
                "specific_condition_ids": seg_enrichment.get("specific_condition_ids", []),
                "scripture_ids": seg_enrichment.get("scripture_ids", []),
            })

        return results

# Singleton instance
store = VectorStore()