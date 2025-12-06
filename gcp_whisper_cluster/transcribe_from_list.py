#!/usr/bin/env python3
"""
Simple Whisper Transcription Script - reads files from a pre-computed list.
No dynamic checking - just processes the files in the list.
"""

import os
import sys
import json
import time
from pathlib import Path
from google.cloud import storage
from faster_whisper import WhisperModel

# --- CONFIGURATION ---
BUCKET_NAME = "hagin-audio-archive"
OUTPUT_FOLDER = "transcripts_v3_turbo"
MODEL_ID = "deepdml/faster-whisper-large-v3-turbo-ct2"

# Get file list from command line argument
if len(sys.argv) < 2:
    print("Usage: python transcribe_from_list.py <file_list.txt>")
    sys.exit(1)

FILE_LIST_PATH = sys.argv[1]


def format_timestamp(seconds: float) -> str:
    """Format seconds to HH:MM:SS."""
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def main():
    print(f"Reading file list from: {FILE_LIST_PATH}")

    # Read file list
    with open(FILE_LIST_PATH, 'r') as f:
        my_files = [line.strip() for line in f if line.strip()]

    print(f"Files to process: {len(my_files)}")
    print(f"Bucket: {BUCKET_NAME}")
    print(f"Output folder: {OUTPUT_FOLDER}")

    # Initialize Google Storage
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    # Load Model
    print("\nLoading Whisper Model (this may take a minute)...")
    model = WhisperModel(
        MODEL_ID,
        device="cuda",
        compute_type="int8_float16"
    )
    print("Model loaded successfully!")

    # Processing Loop
    processed = 0
    errors = 0
    worker_id = os.path.basename(FILE_LIST_PATH).replace('.txt', '')

    for i, blob_name in enumerate(my_files):
        output_filename = f"{OUTPUT_FOLDER}/{blob_name}.json"

        print(f"\n[{i+1}/{len(my_files)}] Processing: {blob_name}")
        start_time = time.time()

        try:
            # Download to temp file
            temp_local_filename = f"/tmp/temp_audio_{worker_id}.mp3"
            blob = bucket.blob(blob_name)
            blob.download_to_filename(temp_local_filename)
            download_time = time.time() - start_time
            print(f"  Downloaded in {download_time:.1f}s")

            # Transcribe
            transcribe_start = time.time()
            segments, info = model.transcribe(
                temp_local_filename,
                beam_size=1,
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=500)
            )

            # Format Results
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
            try:
                os.remove(f"/tmp/temp_audio_{worker_id}.mp3")
            except:
                pass

    # Summary
    print("\n" + "=" * 60)
    print(f"Complete!")
    print(f"  Processed: {processed}")
    print(f"  Errors: {errors}")
    print("=" * 60)


if __name__ == "__main__":
    main()
