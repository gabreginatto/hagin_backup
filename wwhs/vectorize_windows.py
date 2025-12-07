#!/usr/bin/env python3
"""
Create 90-120 second windows from transcripts and embed with Gemini.

Usage:
    python vectorize_windows.py

Requires:
    - GEMINI_API_KEY environment variable
    - google-cloud-storage, google-generativeai
"""

import os
import json
import time
import logging
import sys
import numpy as np
from pathlib import Path
from google.cloud import storage
import google.generativeai as genai
from concurrent.futures import ThreadPoolExecutor
from dotenv import load_dotenv

load_dotenv()

# Setup logging - writes to both file and console
LOG_FILE = Path(__file__).parent / "vectorize_windows.log"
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

# Config
BUCKET_NAME = "hagin-audio-archive"
TRANSCRIPT_PREFIX = "transcripts_v3_turbo/"
WINDOW_DURATION_SEC = 90  # Target window size (captures full teaching points)
OVERLAP_RATIO = 0.5       # 50% overlap (45s step, ensures no content missed)
BATCH_SIZE = 100          # Gemini batch size
OUTPUT_FILE = Path(__file__).parent / "backend" / "data" / "embeddings_windowed.npz"

# Initialize Gemini
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY not set")
genai.configure(api_key=GEMINI_API_KEY)


def parse_time(ts: str) -> float:
    """Parse HH:MM:SS to seconds."""
    parts = ts.split(":")
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
    elif len(parts) == 2:
        return int(parts[0]) * 60 + float(parts[1])
    return float(ts)


def download_transcripts():
    """Download all transcripts from GCS."""
    logger.info("Downloading transcripts from GCS...")
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    transcripts = []
    blobs = list(bucket.list_blobs(prefix=TRANSCRIPT_PREFIX))
    logger.info(f"Found {len(blobs)} transcript files")

    for i, blob in enumerate(blobs):
        if not blob.name.endswith('.json'):
            continue

        data = json.loads(blob.download_as_text())
        transcripts.append(data)

        if (i + 1) % 100 == 0:
            logger.info(f"  Downloaded {i + 1}/{len(blobs)}")

    logger.info(f"Downloaded {len(transcripts)} transcripts")
    return transcripts


def create_windows(transcripts, window_duration=90, overlap_ratio=0.5):
    """Create time-based windows from segments."""
    logger.info(f"Creating {window_duration}s windows with {int(overlap_ratio*100)}% overlap...")

    windows = []
    step_duration = window_duration * (1 - overlap_ratio)  # 45s step for 50% overlap

    for transcript in transcripts:
        filename = transcript.get("file", "unknown")
        # Remove .mp3.json suffix to get the audio filename
        audio_file = filename.replace(".json", "") if filename.endswith(".json") else filename
        if not audio_file.endswith(".mp3"):
            audio_file = audio_file + ".mp3" if ".mp3" not in audio_file else audio_file

        segments = transcript.get("segments", [])
        if not segments:
            continue

        # Get total duration
        total_duration = transcript.get("duration", 0)
        if not total_duration and segments:
            try:
                total_duration = parse_time(segments[-1].get("end", "0"))
            except:
                total_duration = 3600  # Default 1 hour

        # Create windows
        window_start = 0
        while window_start < total_duration:
            window_end = window_start + window_duration

            # Collect segments in this window
            window_segments = []
            window_text_parts = []

            for seg in segments:
                try:
                    seg_start = parse_time(seg.get("start", "0"))
                    seg_end = parse_time(seg.get("end", "0"))
                except:
                    continue

                # Check if segment overlaps with window
                if seg_start < window_end and seg_end > window_start:
                    window_segments.append(seg)
                    window_text_parts.append(seg.get("text", "").strip())

            if window_text_parts:
                window_text = " ".join(window_text_parts)

                # Get first segment's start time for the window
                first_start = window_segments[0].get("start", "00:00:00") if window_segments else "00:00:00"

                windows.append({
                    "text": window_text,
                    "file": audio_file,
                    "start_time": first_start,
                    "start_seconds": window_start,
                    "duration": min(window_duration, total_duration - window_start),
                    "segment_count": len(window_segments),
                })

            window_start += step_duration

    logger.info(f"Created {len(windows):,} windows")
    return windows


def embed_batch(texts, task_type="retrieval_document"):
    """Embed a batch of texts with Gemini."""
    try:
        result = genai.embed_content(
            model="models/text-embedding-004",
            content=texts,
            task_type=task_type
        )
        return result['embedding']
    except Exception as e:
        logger.error(f"Embedding error: {e}")
        time.sleep(5)  # Rate limit backoff
        return embed_batch(texts, task_type)  # Retry


def embed_windows(windows, batch_size=100):
    """Embed all windows with Gemini API."""
    logger.info(f"Embedding {len(windows):,} windows with Gemini...")

    all_embeddings = []
    total_batches = (len(windows) + batch_size - 1) // batch_size

    for i in range(0, len(windows), batch_size):
        batch = windows[i:i + batch_size]
        texts = [w["text"] for w in batch]

        embeddings = embed_batch(texts)
        all_embeddings.extend(embeddings)

        batch_num = i // batch_size + 1
        if batch_num % 10 == 0 or batch_num == total_batches:
            logger.info(f"[Batch {batch_num}/{total_batches}] {len(all_embeddings):,} embeddings")

        # Small delay to respect rate limits
        time.sleep(0.1)

    return np.array(all_embeddings, dtype=np.float32)


def save_embeddings(windows, embeddings, output_path):
    """Save embeddings in NPZ format."""
    logger.info(f"Saving to {output_path}...")

    # Quantize to int8 for storage efficiency
    embeddings_int8 = (embeddings * 127).astype(np.int8)

    # Extract metadata
    ids = np.array([f"w_{i}" for i in range(len(windows))])
    texts = np.array([w["text"] for w in windows])
    filenames = np.array([w["file"] for w in windows])
    timestamps_start = np.array([w["start_time"] for w in windows])

    # Derive series names from filenames
    series_names = []
    for f in filenames:
        # Extract series name (everything after the last " - " before ".mp3")
        name = str(f).replace(".mp3", "")
        if " - Kenneth E Hagin" in name:
            name = name.split(" - Kenneth E Hagin")[0]
        elif " - Kenneth Hagin" in name:
            name = name.split(" - Kenneth Hagin")[0]
        series_names.append(name)
    series_names = np.array(series_names)

    # Save
    output_path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        output_path,
        embeddings=embeddings_int8,
        ids=ids,
        texts=texts,
        filenames=filenames,
        timestamps_start=timestamps_start,
        series_names=series_names,
    )

    file_size = output_path.stat().st_size / (1024 * 1024)
    logger.info(f"Saved {len(windows):,} embeddings ({file_size:.1f} MB)")


def main():
    start_time = time.time()

    logger.info("=" * 60)
    logger.info("WWHS Windowed Embeddings - Gemini Vectorizer")
    logger.info("=" * 60)
    logger.info(f"Window duration: {WINDOW_DURATION_SEC}s")
    logger.info(f"Overlap ratio: {int(OVERLAP_RATIO*100)}%")
    logger.info(f"Output file: {OUTPUT_FILE}")
    logger.info(f"Log file: {LOG_FILE}")
    logger.info("=" * 60)

    # 1. Download transcripts
    transcripts = download_transcripts()

    # 2. Create windows
    windows = create_windows(
        transcripts,
        window_duration=WINDOW_DURATION_SEC,
        overlap_ratio=OVERLAP_RATIO
    )

    # Show some stats
    durations = [w["duration"] for w in windows]
    logger.info("Window stats:")
    logger.info(f"  Total: {len(windows):,}")
    logger.info(f"  Avg duration: {sum(durations)/len(durations):.1f}s")
    logger.info(f"  Avg segments per window: {sum(w['segment_count'] for w in windows)/len(windows):.1f}")

    # 3. Embed with Gemini
    embeddings = embed_windows(windows, batch_size=BATCH_SIZE)

    # 4. Save
    save_embeddings(windows, embeddings, OUTPUT_FILE)

    elapsed = time.time() - start_time
    logger.info("=" * 60)
    logger.info("VECTORIZATION COMPLETE")
    logger.info("=" * 60)
    logger.info(f"Done in {elapsed/60:.1f} minutes")

    # Cost estimate
    cost = len(windows) * 0.000025  # $0.025 per 1000 embeddings
    logger.info(f"Estimated Gemini API cost: ${cost:.2f}")


if __name__ == "__main__":
    main()
