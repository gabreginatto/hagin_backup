#!/usr/bin/env python3
"""Merge 10 summary partition files from GCS into final output."""
import json
from google.cloud import storage

BUCKET = "hagin-audio-archive"
NUM_PARTITIONS = 10

def main():
    client = storage.Client()
    bucket = client.bucket(BUCKET)

    # Check completion
    print("Checking partition completion...")
    for i in range(NUM_PARTITIONS):
        blob = bucket.blob(f"summaries/.done_partition_{i}")
        if not blob.exists():
            print(f"❌ Partition {i} not complete!")
            return
        print(f"✓ Partition {i} complete")

    # Merge all partitions
    print(f"\nMerging {NUM_PARTITIONS} partitions...")
    all_summaries = {}

    for i in range(NUM_PARTITIONS):
        blob = bucket.blob(f"summaries/summaries_partition_{i}.json")
        data = json.loads(blob.download_as_string())
        all_summaries.update(data)
        print(f"  Partition {i}: {len(data):,} summaries")

    print(f"\nTotal: {len(all_summaries):,} summaries")

    # Save merged file
    with open("segment_summaries.json", 'w') as f:
        json.dump(all_summaries, f)

    # Upload to GCS
    blob = bucket.blob("summaries/segment_summaries.json")
    blob.upload_from_filename("segment_summaries.json")
    print(f"✅ Uploaded to gs://{BUCKET}/summaries/segment_summaries.json")

if __name__ == "__main__":
    main()
