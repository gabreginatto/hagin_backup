#!/usr/bin/env python3
"""
Convert hagin_vectors.json to optimized embeddings.npz format.

This script reads the existing JSON file with embeddings and converts it
to a NumPy .npz file for faster loading and vectorized search operations.
"""
import json
import sys
from pathlib import Path
import numpy as np

# Paths
SCRIPT_DIR = Path(__file__).parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent.parent  # wwhs -> Hagin
VECTORS_JSON = PROJECT_ROOT / "vectors" / "hagin_vectors.json"
OUTPUT_FILE = SCRIPT_DIR.parent / "data" / "embeddings.npz"


def parse_timestamp_to_seconds(timestamp: str) -> float:
    """Convert HH:MM:SS or MM:SS timestamp to seconds."""
    if not timestamp:
        return 0.0

    parts = timestamp.split(":")
    if len(parts) == 3:
        h, m, s = parts
        return int(h) * 3600 + int(m) * 60 + float(s)
    elif len(parts) == 2:
        m, s = parts
        return int(m) * 60 + float(s)
    else:
        return 0.0


def main():
    print("=" * 60)
    print("WWHS Data Ingestion")
    print("=" * 60)

    # Check source file
    if not VECTORS_JSON.exists():
        print(f"ERROR: Source file not found: {VECTORS_JSON}")
        print("Make sure you have run vectorize.py first.")
        sys.exit(1)

    print(f"\nReading: {VECTORS_JSON}")

    with open(VECTORS_JSON, "r", encoding="utf-8") as f:
        documents = json.load(f)

    print(f"Found {len(documents)} documents")

    # Extract data into arrays
    texts = []
    files = []
    timestamps = []
    start_seconds = []
    series = []
    embeddings = []

    for doc in documents:
        texts.append(doc.get("text", ""))
        files.append(doc.get("file_name", ""))
        timestamps.append(doc.get("timestamp_start", "00:00:00"))
        start_seconds.append(parse_timestamp_to_seconds(doc.get("timestamp_start", "")))
        series.append(doc.get("series", "Unknown"))
        embeddings.append(doc.get("embedding", []))

    # Convert to numpy arrays
    vectors = np.array(embeddings, dtype=np.float32)
    texts = np.array(texts, dtype=object)
    files = np.array(files, dtype=object)
    timestamps = np.array(timestamps, dtype=object)
    start_seconds = np.array(start_seconds, dtype=np.float32)
    series = np.array(series, dtype=object)

    # Normalize vectors for cosine similarity (so we can use dot product)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    norms[norms == 0] = 1  # Avoid division by zero
    vectors = vectors / norms

    print(f"\nVector shape: {vectors.shape}")
    print(f"Embedding dimension: {vectors.shape[1]}")

    # Ensure output directory exists
    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)

    # Save to .npz
    np.savez_compressed(
        OUTPUT_FILE,
        vectors=vectors,
        texts=texts,
        files=files,
        timestamps=timestamps,
        start_seconds=start_seconds,
        series=series,
    )

    file_size_mb = OUTPUT_FILE.stat().st_size / (1024 * 1024)
    print(f"\nSaved to: {OUTPUT_FILE}")
    print(f"File size: {file_size_mb:.2f} MB")
    print("\nDone!")


if __name__ == "__main__":
    main()
