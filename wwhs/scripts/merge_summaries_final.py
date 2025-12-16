#!/usr/bin/env python3
"""
Merge summaries into enriched metadata for production deployment.

This script combines:
- enriched/enriched_metadata_final.json (topics, scriptures, conditions)
- summaries/segment_summaries.json (AI-generated summaries)

Output: enriched/enriched_metadata_final.json (with summary field added)
"""

import json
from pathlib import Path

# Configuration
SCRIPT_DIR = Path(__file__).parent
PROJECT_DIR = SCRIPT_DIR.parent
ENRICHED_FILE = PROJECT_DIR / "enriched" / "enriched_metadata_final.json"
SUMMARIES_FILE = PROJECT_DIR / "summaries" / "segment_summaries.json"
OUTPUT_FILE = PROJECT_DIR / "enriched" / "enriched_metadata_final.json"  # Overwrite


def main():
    print("=" * 60)
    print("MERGE SUMMARIES INTO ENRICHED METADATA")
    print("=" * 60)

    # Load enriched metadata
    print(f"\n1. Loading enriched metadata from {ENRICHED_FILE}...")
    with open(ENRICHED_FILE, 'r') as f:
        metadata = json.load(f)
    print(f"   Loaded {len(metadata):,} segments")

    # Load summaries
    print(f"\n2. Loading summaries from {SUMMARIES_FILE}...")
    with open(SUMMARIES_FILE, 'r') as f:
        summaries = json.load(f)
    print(f"   Loaded {len(summaries):,} summaries")

    # Merge
    print("\n3. Merging summaries into metadata...")
    merged_count = 0
    missing_count = 0

    for seg_id, meta in metadata.items():
        if seg_id in summaries:
            meta["summary"] = summaries[seg_id].get("summary", "")
            merged_count += 1
        else:
            meta["summary"] = ""
            missing_count += 1

    print(f"   Merged: {merged_count:,} summaries")
    if missing_count > 0:
        print(f"   Missing: {missing_count:,} segments without summaries")

    # Validate sample
    print("\n4. Sample merged record:")
    sample_id = list(metadata.keys())[0]
    sample = metadata[sample_id]
    print(f"   ID: {sample_id}")
    print(f"   Summary: {sample.get('summary', '')[:100]}...")
    print(f"   Topics: {sample.get('parent_topics', [])}")

    # Save
    print(f"\n5. Saving to {OUTPUT_FILE}...")
    with open(OUTPUT_FILE, 'w') as f:
        json.dump(metadata, f)

    # File size
    size_mb = OUTPUT_FILE.stat().st_size / (1024 * 1024)
    print(f"   File size: {size_mb:.1f} MB")

    print("\n" + "=" * 60)
    print("MERGE COMPLETE")
    print("=" * 60)
    print(f"\nNext steps:")
    print(f"  1. Upload to GCS:")
    print(f"     gsutil cp {OUTPUT_FILE} gs://hagin-audio-archive/enriched/")
    print(f"  2. Redeploy backend to Cloud Run")


if __name__ == "__main__":
    main()
