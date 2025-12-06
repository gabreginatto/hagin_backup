#!/usr/bin/env python3
"""
Sharded Whisper Transcription Script for GCP T4 Spot Cluster.
Each worker processes 1/N of the files based on WORKER_INDEX.
Supports resume - skips files that already have transcripts.
"""

import os
import math
import json
import time
from pathlib import Path
from google.cloud import storage
from faster_whisper import WhisperModel

# --- CONFIGURATION ---
BUCKET_NAME = "hagin-audio-archive"
OUTPUT_FOLDER = "transcripts_v3_turbo"
MODEL_ID = "deepdml/faster-whisper-large-v3-turbo-ct2"

# WORKER CONFIG (Passed via Environment Variables)
WORKER_INDEX = int(os.environ.get("WORKER_INDEX", 0))
TOTAL_WORKERS = int(os.environ.get("TOTAL_WORKERS", 1))


def format_timestamp(seconds: float) -> str:
    """Format seconds to HH:MM:SS."""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def transcribe_sharded():
    print(f"Worker {WORKER_INDEX + 1}/{TOTAL_WORKERS} Starting...")
    print(f"Bucket: {BUCKET_NAME}")
    print(f"Output folder: {OUTPUT_FOLDER}")

    # 1. Initialize Google Storage
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    # 2. List All Audio Files (Alphabetical Order ensures consistent sharding)
    print("\nListing files from GCS...")
    blobs = list(client.list_blobs(BUCKET_NAME))
    audio_files = sorted([
        b.name for b in blobs
        if b.name.lower().endswith(('.mp3', '.m4a', '.wav', '.flac', '.ogg'))
        and not b.name.startswith(OUTPUT_FOLDER)  # Exclude output folder
    ])

    if not audio_files:
        print("No audio files found!")
        return

    total_files = len(audio_files)
    print(f"Total audio files: {total_files}")

    # 3. Filter to REMAINING files only (those without transcripts)
    print("\nChecking for existing transcripts...")
    remaining_files = []
    for blob_name in audio_files:
        output_filename = f"{OUTPUT_FOLDER}/{blob_name}.json"
        if not bucket.blob(output_filename).exists():
            remaining_files.append(blob_name)

    if not remaining_files:
        print("All files already transcribed! Nothing to do.")
        return

    print(f"Already completed: {total_files - len(remaining_files)}")
    print(f"Remaining to process: {len(remaining_files)}")

    # 4. Calculate My Shard from REMAINING files only
    chunk_size = math.ceil(len(remaining_files) / TOTAL_WORKERS)
    start_idx = WORKER_INDEX * chunk_size
    end_idx = min(start_idx + chunk_size, len(remaining_files))
    my_batch = remaining_files[start_idx:end_idx]

    print(f"\nMy Assignment: {len(my_batch)} files (indices {start_idx + 1} to {end_idx} of remaining)")

    # 5. Load Model (using int8 for faster inference on L4)
    print("\nLoading Whisper Model (this may take a minute)...")
    model = WhisperModel(
        MODEL_ID,
        device="cuda",
        compute_type="int8_float16"  # Faster on L4 GPU
    )
    print("Model loaded successfully!")

    # 6. Processing Loop
    processed = 0
    errors = 0

    for i, blob_name in enumerate(my_batch):
        # Generate output path
        output_filename = f"{OUTPUT_FOLDER}/{blob_name}.json"

        print(f"\n[{i+1}/{len(my_batch)}] Processing: {blob_name}")
        start_time = time.time()

        try:
            # Download to temp file
            temp_local_filename = f"/tmp/temp_audio_{WORKER_INDEX}.mp3"
            blob = bucket.blob(blob_name)
            blob.download_to_filename(temp_local_filename)
            download_time = time.time() - start_time
            print(f"  Downloaded in {download_time:.1f}s")

            # Transcribe (beam_size=1 for speed, still good quality)
            transcribe_start = time.time()
            segments, info = model.transcribe(
                temp_local_filename,
                beam_size=1,  # Faster than beam_size=5
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=500)
            )

            # Format Results (consume generator)
            transcript_data = {
                "file": blob_name,
                "duration": info.duration,
                "segments": []
            }

            for segment in segments:
                transcript_data["segments"].append({
                    "start": format_timestamp(segment.start),
                    "end": format_timestamp(segment.end),
                    "text": segment.text.strip()
                })

            transcribe_time = time.time() - transcribe_start

            # Upload JSON to GCS
            output_blob = bucket.blob(output_filename)
            output_blob.upload_from_string(
                json.dumps(transcript_data, indent=2, ensure_ascii=False),
                content_type="application/json"
            )

            # Cleanup
            os.remove(temp_local_filename)

            total_time = time.time() - start_time
            speed_ratio = info.duration / transcribe_time if transcribe_time > 0 else 0

            print(f"  Transcribed: {len(transcript_data['segments'])} segments")
            print(f"  Audio duration: {format_timestamp(info.duration)}")
            print(f"  Processing time: {total_time:.1f}s (Speed: {speed_ratio:.1f}x realtime)")

            processed += 1

        except Exception as e:
            print(f"  ERROR: {e}")
            errors += 1
            # Try to cleanup
            try:
                os.remove(f"/tmp/temp_audio_{WORKER_INDEX}.mp3")
            except:
                pass

    # Summary
    print("\n" + "=" * 60)
    print(f"Worker {WORKER_INDEX + 1} Complete!")
    print(f"  Processed: {processed}")
    print(f"  Errors: {errors}")
    print("=" * 60)


if __name__ == "__main__":
    transcribe_sharded()
