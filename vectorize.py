#!/usr/bin/env python3
"""
Vectorize transcripts for semantic search using Vertex AI.
Supports incremental processing - only vectorizes new segments.
Outputs to .npz format for fast loading in the webapp.
"""

import json
import logging
import sys
import numpy as np
from pathlib import Path
from datetime import datetime
from typing import Optional
from google.cloud import storage
import vertexai
from vertexai.language_models import TextEmbeddingModel

from config import (
    GCP_PROJECT_ID,
    GCP_LOCATION,
    GCS_BUCKET_NAME,
    GCS_TRANSCRIPTS_PREFIX,
    GCS_VECTORS_PREFIX,
    TRANSCRIPTS_DIR,
)

# Setup logging - writes to both file and console
LOG_FILE = Path(__file__).parent / "vectorize.log"
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s | %(levelname)s | %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S',
    handlers=[
        logging.FileHandler(LOG_FILE, mode='w'),  # Overwrite each run
        logging.StreamHandler(sys.stdout)
    ]
)
logger = logging.getLogger(__name__)

# Force unbuffered output
sys.stdout.reconfigure(line_buffering=True)

# Initialize Vertex AI
vertexai.init(project=GCP_PROJECT_ID, location=GCP_LOCATION)

# Output directory for vectors (local)
VECTORS_DIR = Path(__file__).parent / "vectors"
VECTORS_DIR.mkdir(exist_ok=True)

# File paths
LOCAL_NPZ_FILE = VECTORS_DIR / "embeddings.npz"
LOCAL_METADATA_FILE = VECTORS_DIR / "metadata.json"
PROCESSED_IDS_FILE = VECTORS_DIR / "processed_ids.json"


def load_processed_ids() -> set:
    """Load set of already processed segment IDs."""
    if PROCESSED_IDS_FILE.exists():
        with open(PROCESSED_IDS_FILE, "r") as f:
            return set(json.load(f))
    return set()


def save_processed_ids(ids: set):
    """Save processed segment IDs for incremental updates."""
    with open(PROCESSED_IDS_FILE, "w") as f:
        json.dump(list(ids), f)


def load_transcripts_from_local() -> list[dict]:
    """Load all transcript files from local directory and flatten segments."""
    documents = []
    transcript_files = list(TRANSCRIPTS_DIR.rglob("*.json"))

    print(f"Found {len(transcript_files)} transcript files locally")

    for transcript_file in transcript_files:
        with open(transcript_file, "r", encoding="utf-8") as f:
            data = json.load(f)

        file_name = data.get("file", transcript_file.stem)
        # Remove .mp3.json or similar extensions
        if file_name.endswith(".mp3"):
            file_name = file_name

        # Extract series name from folder structure or filename
        parts = str(transcript_file.relative_to(TRANSCRIPTS_DIR)).split("/")
        series = parts[0] if len(parts) > 1 else "Unknown Series"

        for i, segment in enumerate(data.get("segments", [])):
            text = segment.get("text", "").strip()
            if not text or len(text) < 20:
                continue

            doc = {
                "id": f"{file_name}_{i}",
                "text": text,
                "file_name": file_name,
                "series": series,
                "timestamp_start": segment.get("start", "00:00:00"),
                "timestamp_end": segment.get("end", ""),
                "segment_index": i,
            }
            documents.append(doc)

    return documents


def load_transcripts_from_gcs() -> list[dict]:
    """Load transcripts directly from GCS bucket."""
    logger.info("Connecting to GCS...")
    client = storage.Client(project=GCP_PROJECT_ID)
    bucket = client.bucket(GCS_BUCKET_NAME)

    documents = []
    logger.info(f"Listing blobs from gs://{GCS_BUCKET_NAME}/{GCS_TRANSCRIPTS_PREFIX}...")
    blobs = list(bucket.list_blobs(prefix=GCS_TRANSCRIPTS_PREFIX))
    json_blobs = [b for b in blobs if b.name.endswith(".json")]

    total_files = len(json_blobs)
    logger.info(f"Found {total_files} transcript files in GCS")

    for idx, blob in enumerate(json_blobs, 1):
        try:
            short_name = blob.name.split("/")[-1]
            logger.info(f"[{idx}/{total_files}] Loading: {short_name}")

            content = blob.download_as_string()
            data = json.loads(content)

            file_name = data.get("file", blob.name.split("/")[-1].replace(".json", ""))

            # Extract series from path
            path_parts = blob.name.replace(GCS_TRANSCRIPTS_PREFIX, "").split("/")
            series = path_parts[0] if len(path_parts) > 1 else "Unknown Series"

            segments_count = 0
            for i, segment in enumerate(data.get("segments", [])):
                text = segment.get("text", "").strip()
                if not text or len(text) < 20:
                    continue

                doc = {
                    "id": f"{file_name}_{i}",
                    "text": text,
                    "file_name": file_name,
                    "series": series,
                    "timestamp_start": segment.get("start", "00:00:00"),
                    "timestamp_end": segment.get("end", ""),
                    "segment_index": i,
                }
                documents.append(doc)
                segments_count += 1

            logger.info(f"[{idx}/{total_files}] Loaded {segments_count} segments from {short_name}")

        except Exception as e:
            logger.error(f"[{idx}/{total_files}] ERROR loading {blob.name}: {e}")
            continue

    logger.info(f"Finished loading. Total documents: {len(documents)}")
    return documents


def create_embeddings_batch(texts: list[str], model: TextEmbeddingModel) -> list[list[float]]:
    """Create embeddings for a batch of texts using Vertex AI."""
    embeddings = model.get_embeddings(texts)
    return [e.values for e in embeddings]


def load_existing_vectors() -> tuple[np.ndarray, list[dict], set]:
    """Load existing vectors and metadata if they exist."""
    if LOCAL_NPZ_FILE.exists() and LOCAL_METADATA_FILE.exists():
        data = np.load(LOCAL_NPZ_FILE)
        embeddings = data["embeddings"]

        with open(LOCAL_METADATA_FILE, "r") as f:
            metadata = json.load(f)

        processed_ids = load_processed_ids()
        print(f"Loaded {len(metadata)} existing vectors")
        return embeddings, metadata, processed_ids

    return np.array([]), [], set()


def vectorize_transcripts(
    source: str = "local",
    batch_size: int = 100,
    upload_to_gcs: bool = True
):
    """
    Vectorize transcripts incrementally and save to .npz format.

    Args:
        source: "local" to read from TRANSCRIPTS_DIR, "gcs" to read from bucket
        batch_size: Number of texts to embed per API call (max 250 for Vertex AI)
        upload_to_gcs: Whether to upload results to GCS after processing
    """
    logger.info("=" * 60)
    logger.info("Kenneth Hagin Transcripts - Vertex AI Vectorizer")
    logger.info("=" * 60)
    logger.info(f"Project: {GCP_PROJECT_ID}")
    logger.info(f"Location: {GCP_LOCATION}")
    logger.info(f"Source: {source}")
    logger.info(f"Log file: {LOG_FILE}")
    logger.info("=" * 60)

    # Load existing vectors for incremental processing
    logger.info("Loading existing vectors (if any)...")
    existing_embeddings, existing_metadata, processed_ids = load_existing_vectors()

    # Load documents from source
    logger.info(f"Loading transcripts from {source}...")
    if source == "gcs":
        all_documents = load_transcripts_from_gcs()
    else:
        all_documents = load_transcripts_from_local()

    logger.info(f"Found {len(all_documents)} total segments")

    # Filter to only new documents
    new_documents = [doc for doc in all_documents if doc["id"] not in processed_ids]
    logger.info(f"New segments to vectorize: {len(new_documents)}")
    logger.info(f"Already processed segments: {len(processed_ids)}")

    if not new_documents:
        logger.info("No new documents to process!")
        if upload_to_gcs and LOCAL_NPZ_FILE.exists():
            upload_vectors_to_gcs()
        return

    # Initialize Vertex AI embedding model
    logger.info("Initializing Vertex AI text-embedding-004 model...")
    model = TextEmbeddingModel.from_pretrained("text-embedding-004")
    logger.info("Model loaded successfully")

    # Process in batches
    logger.info(f"Creating embeddings (batch size: {batch_size})...")
    new_embeddings = []
    new_metadata = []

    # Vertex AI has a limit of 250 texts per batch
    batch_size = min(batch_size, 250)
    total_batches = (len(new_documents) + batch_size - 1) // batch_size

    for batch_num, i in enumerate(range(0, len(new_documents), batch_size), 1):
        batch = new_documents[i:i + batch_size]
        texts = [doc["text"] for doc in batch]

        # Log batch info
        first_doc = batch[0]
        last_doc = batch[-1]
        logger.info(f"[Batch {batch_num}/{total_batches}] Embedding {len(batch)} segments...")
        logger.info(f"  First: {first_doc['file_name']} segment {first_doc['segment_index']}")
        logger.info(f"  Last: {last_doc['file_name']} segment {last_doc['segment_index']}")

        try:
            embeddings = create_embeddings_batch(texts, model)

            for doc, embedding in zip(batch, embeddings):
                new_embeddings.append(embedding)
                # Store metadata without embedding (embedding is in numpy array)
                meta = {k: v for k, v in doc.items()}
                new_metadata.append(meta)
                processed_ids.add(doc["id"])

            logger.info(f"[Batch {batch_num}/{total_batches}] Done. Total embedded so far: {len(new_embeddings)}")

        except Exception as e:
            logger.error(f"[Batch {batch_num}/{total_batches}] ERROR: {e}")
            # Save progress on error
            logger.info("Saving progress after error...")
            save_processed_ids(processed_ids)
            continue

    # Combine with existing vectors
    logger.info("Combining with existing vectors...")
    if len(existing_embeddings) > 0:
        all_embeddings = np.vstack([existing_embeddings, np.array(new_embeddings, dtype=np.float32)])
        all_metadata = existing_metadata + new_metadata
    else:
        all_embeddings = np.array(new_embeddings, dtype=np.float32)
        all_metadata = new_metadata

    # Save to .npz format
    logger.info(f"Saving {len(all_metadata)} vectors to {LOCAL_NPZ_FILE}...")
    np.savez_compressed(
        LOCAL_NPZ_FILE,
        embeddings=all_embeddings
    )
    logger.info("Vectors saved")

    # Save metadata separately (JSON for readability)
    logger.info(f"Saving metadata to {LOCAL_METADATA_FILE}...")
    with open(LOCAL_METADATA_FILE, "w", encoding="utf-8") as f:
        json.dump(all_metadata, f, ensure_ascii=False)
    logger.info("Metadata saved")

    # Save processed IDs for incremental updates
    save_processed_ids(processed_ids)
    logger.info(f"Processed IDs saved ({len(processed_ids)} total)")

    # Calculate file sizes
    npz_size = LOCAL_NPZ_FILE.stat().st_size / (1024 * 1024)
    meta_size = LOCAL_METADATA_FILE.stat().st_size / (1024 * 1024)

    logger.info("=" * 60)
    logger.info("VECTORIZATION COMPLETE")
    logger.info("=" * 60)
    logger.info(f"Total segments: {len(all_metadata)}")
    logger.info(f"New segments added: {len(new_metadata)}")
    logger.info(f"Embedding dimensions: {all_embeddings.shape[1]}")
    logger.info(f"embeddings.npz size: {npz_size:.2f} MB")
    logger.info(f"metadata.json size: {meta_size:.2f} MB")

    if upload_to_gcs:
        upload_vectors_to_gcs()

    return all_embeddings, all_metadata


def upload_vectors_to_gcs():
    """Upload vectors and metadata to GCS."""
    logger.info(f"Uploading vectors to gs://{GCS_BUCKET_NAME}/{GCS_VECTORS_PREFIX}...")

    client = storage.Client(project=GCP_PROJECT_ID)
    bucket = client.bucket(GCS_BUCKET_NAME)

    # Upload .npz file
    logger.info("Uploading embeddings.npz...")
    npz_blob = bucket.blob(f"{GCS_VECTORS_PREFIX}embeddings.npz")
    npz_blob.upload_from_filename(str(LOCAL_NPZ_FILE))
    logger.info("Uploaded: embeddings.npz")

    # Upload metadata
    logger.info("Uploading metadata.json...")
    meta_blob = bucket.blob(f"{GCS_VECTORS_PREFIX}metadata.json")
    meta_blob.upload_from_filename(str(LOCAL_METADATA_FILE))
    logger.info("Uploaded: metadata.json")

    logger.info(f"Vectors available at:")
    logger.info(f"  gs://{GCS_BUCKET_NAME}/{GCS_VECTORS_PREFIX}embeddings.npz")
    logger.info(f"  gs://{GCS_BUCKET_NAME}/{GCS_VECTORS_PREFIX}metadata.json")


def download_vectors_from_gcs():
    """Download vectors from GCS to local directory."""
    print(f"Downloading vectors from gs://{GCS_BUCKET_NAME}/{GCS_VECTORS_PREFIX}...")

    client = storage.Client(project=GCP_PROJECT_ID)
    bucket = client.bucket(GCS_BUCKET_NAME)

    # Download .npz file
    npz_blob = bucket.blob(f"{GCS_VECTORS_PREFIX}embeddings.npz")
    if npz_blob.exists():
        npz_blob.download_to_filename(str(LOCAL_NPZ_FILE))
        print(f"  Downloaded: embeddings.npz")

    # Download metadata
    meta_blob = bucket.blob(f"{GCS_VECTORS_PREFIX}metadata.json")
    if meta_blob.exists():
        meta_blob.download_to_filename(str(LOCAL_METADATA_FILE))
        print(f"  Downloaded: metadata.json")

    # Download processed IDs if exists
    ids_blob = bucket.blob(f"{GCS_VECTORS_PREFIX}processed_ids.json")
    if ids_blob.exists():
        ids_blob.download_to_filename(str(PROCESSED_IDS_FILE))
        print(f"  Downloaded: processed_ids.json")


def search(query: str, top_k: int = 5):
    """Search the vectorized transcripts using Vertex AI."""

    # Load vectors
    if not LOCAL_NPZ_FILE.exists():
        print("No vectors found locally. Downloading from GCS...")
        download_vectors_from_gcs()

    if not LOCAL_NPZ_FILE.exists():
        print("No vectors found. Run vectorize first.")
        return []

    print("Loading vectors...")
    data = np.load(LOCAL_NPZ_FILE)
    embeddings = data["embeddings"]

    with open(LOCAL_METADATA_FILE, "r") as f:
        metadata = json.load(f)

    # Create query embedding using Vertex AI
    print("Creating query embedding...")
    model = TextEmbeddingModel.from_pretrained("text-embedding-004")
    query_embedding = model.get_embeddings([query])[0].values
    query_vector = np.array(query_embedding)

    # Calculate cosine similarities using vectorized operations
    print("Searching...")
    # Normalize vectors for cosine similarity
    embeddings_norm = embeddings / np.linalg.norm(embeddings, axis=1, keepdims=True)
    query_norm = query_vector / np.linalg.norm(query_vector)

    # Dot product of normalized vectors = cosine similarity
    similarities = np.dot(embeddings_norm, query_norm)

    # Get top-k indices
    top_indices = np.argsort(similarities)[::-1][:top_k]

    # Build results
    results = []
    for idx in top_indices:
        doc = metadata[idx]
        results.append({
            "score": float(similarities[idx]),
            "file_name": doc["file_name"],
            "series": doc["series"],
            "timestamp": doc["timestamp_start"],
            "text": doc["text"][:300] + "..." if len(doc["text"]) > 300 else doc["text"]
        })

    return results


def print_search_results(results: list[dict]):
    """Pretty print search results."""
    print("\n" + "=" * 60)
    print("SEARCH RESULTS")
    print("=" * 60)

    for i, r in enumerate(results, 1):
        print(f"\n[{i}] Score: {r['score']:.3f}")
        print(f"    Series: {r['series']}")
        print(f"    File: {r['file_name']}")
        print(f"    Skip to: {r['timestamp']}")
        print(f"    Text: {r['text']}")


def stats():
    """Show statistics about current vectors."""
    if not LOCAL_NPZ_FILE.exists():
        print("No local vectors found. Downloading from GCS...")
        download_vectors_from_gcs()

    if not LOCAL_NPZ_FILE.exists():
        print("No vectors found anywhere.")
        return

    data = np.load(LOCAL_NPZ_FILE)
    embeddings = data["embeddings"]

    with open(LOCAL_METADATA_FILE, "r") as f:
        metadata = json.load(f)

    processed_ids = load_processed_ids()

    # Get unique files
    unique_files = set(doc["file_name"] for doc in metadata)
    unique_series = set(doc["series"] for doc in metadata)

    npz_size = LOCAL_NPZ_FILE.stat().st_size / (1024 * 1024)
    meta_size = LOCAL_METADATA_FILE.stat().st_size / (1024 * 1024)

    print("\n" + "=" * 60)
    print("VECTOR DATABASE STATISTICS")
    print("=" * 60)
    print(f"Total segments: {len(metadata)}")
    print(f"Unique audio files: {len(unique_files)}")
    print(f"Unique series: {len(unique_series)}")
    print(f"Embedding dimensions: {embeddings.shape[1]}")
    print(f"embeddings.npz size: {npz_size:.2f} MB")
    print(f"metadata.json size: {meta_size:.2f} MB")
    print(f"Processed IDs tracked: {len(processed_ids)}")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Vectorize and search transcripts using Vertex AI")
    parser.add_argument("action", choices=["vectorize", "search", "upload", "download", "stats"],
                       help="Action to perform")
    parser.add_argument("--source", "-s", choices=["local", "gcs"], default="local",
                       help="Source for transcripts: 'local' or 'gcs' (default: local)")
    parser.add_argument("--query", "-q", type=str, help="Search query")
    parser.add_argument("--top", "-k", type=int, default=5, help="Number of results")
    parser.add_argument("--no-upload", action="store_true", help="Skip uploading to GCS after vectorization")

    args = parser.parse_args()

    if args.action == "vectorize":
        vectorize_transcripts(
            source=args.source,
            upload_to_gcs=not args.no_upload
        )
    elif args.action == "search":
        if not args.query:
            print("Please provide a query with --query or -q")
        else:
            results = search(args.query, args.top)
            print_search_results(results)
    elif args.action == "upload":
        upload_vectors_to_gcs()
    elif args.action == "download":
        download_vectors_from_gcs()
    elif args.action == "stats":
        stats()
