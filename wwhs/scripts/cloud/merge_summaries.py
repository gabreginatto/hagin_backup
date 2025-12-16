#!/usr/bin/env python3
"""
Merge summary partitions from parallel VM processing.

Downloads all partition files from GCS, merges them into a single file,
and uploads the final result.

Usage:
    python scripts/cloud/merge_summaries.py
    python scripts/cloud/merge_summaries.py --check   # Just check completion status
"""

import os
import json
import argparse
from pathlib import Path

from google.cloud import storage

# Configuration
BUCKET_NAME = "hagin-audio-archive"
NUM_PARTITIONS = 8
OUTPUT_FILE = "segment_summaries.json"

# Local paths
SCRIPT_DIR = Path(__file__).parent
PROJECT_DIR = SCRIPT_DIR.parent.parent
SUMMARIES_DIR = PROJECT_DIR / "summaries"


def check_completion():
    """Check how many partitions are complete."""
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    completed = []
    pending = []

    for i in range(NUM_PARTITIONS):
        done_blob = bucket.blob(f"summaries/.done_partition_{i}")
        if done_blob.exists():
            completed.append(i)
        else:
            pending.append(i)

    return completed, pending


def download_partitions():
    """Download all partition files from GCS."""
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    SUMMARIES_DIR.mkdir(parents=True, exist_ok=True)

    partitions = {}
    for i in range(NUM_PARTITIONS):
        blob = bucket.blob(f"summaries/summaries_partition_{i}.json")
        if not blob.exists():
            print(f"  WARNING: Partition {i} not found!")
            continue

        local_path = SUMMARIES_DIR / f"summaries_partition_{i}.json"
        blob.download_to_filename(str(local_path))

        with open(local_path, 'r') as f:
            data = json.load(f)

        partitions[i] = data
        print(f"  Partition {i}: {len(data):,} summaries")

    return partitions


def merge_partitions(partitions: dict) -> dict:
    """Merge all partitions into a single dict."""
    merged = {}
    for i in sorted(partitions.keys()):
        merged.update(partitions[i])
    return merged


def upload_merged(merged: dict):
    """Save locally and upload to GCS."""
    # Save locally
    local_path = SUMMARIES_DIR / OUTPUT_FILE
    with open(local_path, 'w', encoding='utf-8') as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)
    print(f"\nSaved locally: {local_path}")

    # Upload to GCS
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)
    blob = bucket.blob(f"summaries/{OUTPUT_FILE}")
    blob.upload_from_filename(str(local_path))
    print(f"Uploaded to: gs://{BUCKET_NAME}/summaries/{OUTPUT_FILE}")


def main():
    parser = argparse.ArgumentParser(description="Merge summary partitions")
    parser.add_argument("--check", action="store_true", help="Just check completion status")
    args = parser.parse_args()

    print("=" * 60)
    print("MERGE SUMMARY PARTITIONS")
    print("=" * 60)

    # Check completion
    print("\nChecking partition completion...")
    completed, pending = check_completion()

    print(f"\n  Completed: {len(completed)}/{NUM_PARTITIONS}")
    if completed:
        print(f"    Partitions: {completed}")
    if pending:
        print(f"  Pending: {pending}")

    if args.check:
        return

    if pending:
        print(f"\nWARNING: {len(pending)} partitions not complete!")
        response = input("Merge anyway with available partitions? [y/N]: ")
        if response.lower() != 'y':
            print("Aborted. Wait for all partitions to complete.")
            return

    # Download partitions
    print("\nDownloading partitions...")
    partitions = download_partitions()

    if not partitions:
        print("ERROR: No partitions downloaded!")
        return

    # Merge
    print(f"\nMerging {len(partitions)} partitions...")
    merged = merge_partitions(partitions)

    # Stats
    success_count = sum(1 for v in merged.values() if v.get("summary"))
    fail_count = sum(1 for v in merged.values() if not v.get("summary"))

    print(f"\n  Total summaries: {len(merged):,}")
    print(f"  Successful: {success_count:,}")
    print(f"  Failed/Empty: {fail_count:,}")

    # Upload
    print("\nUploading merged file...")
    upload_merged(merged)

    print("\n" + "=" * 60)
    print("MERGE COMPLETE")
    print("=" * 60)
    print(f"\nFinal file: gs://{BUCKET_NAME}/summaries/{OUTPUT_FILE}")
    print(f"Total summaries: {len(merged):,}")


if __name__ == "__main__":
    main()
