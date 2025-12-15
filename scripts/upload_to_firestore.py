#!/usr/bin/env python3
"""
Upload enriched segment data and summaries to Firestore.

This script uploads the enrichment metadata and summaries to Firestore,
enabling queryable filters by topic, scripture, series, etc.

Prerequisites:
    - Enrichment complete: enriched/enriched_metadata.json
    - Summaries complete (optional): summaries/segment_summaries.json
    - Firebase Admin SDK credentials

Usage:
    # Set up credentials (one of these methods):
    export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
    # OR use the GCS service account key from your project

    python scripts/upload_to_firestore.py              # Full upload
    python scripts/upload_to_firestore.py --limit 100  # Test with 100 docs
    python scripts/upload_to_firestore.py --resume     # Resume from checkpoint
    python scripts/upload_to_firestore.py --dry-run    # Show what would be uploaded

Cost estimate: ~$0.15 for 84K writes (one-time)
"""

import os
import json
import argparse
from pathlib import Path
from datetime import datetime

import numpy as np
from dotenv import load_dotenv

load_dotenv()

# =============================================================================
# CONFIGURATION
# =============================================================================

# Paths
SCRIPT_DIR = Path(__file__).parent
PROJECT_DIR = SCRIPT_DIR.parent
CACHE_DIR = PROJECT_DIR / "cache"
ENRICHED_DIR = PROJECT_DIR / "enriched"
SUMMARIES_DIR = PROJECT_DIR / "summaries"

# Input files
ENRICHED_FILE = ENRICHED_DIR / "enriched_metadata.json"
SUMMARIES_FILE = SUMMARIES_DIR / "segment_summaries.json"
NPZ_FILE = CACHE_DIR / "embeddings_windowed.npz"
PROGRESS_FILE = PROJECT_DIR / "firestore_upload_progress.json"

# Firestore settings
FIREBASE_PROJECT_ID = "hagin-480221"
COLLECTION_NAME = "segments"
BATCH_SIZE = 450  # Firestore limit is 500 per batch, leave some margin

# GCS fallback for NPZ
BUCKET_NAME = "hagin-audio-archive"
VECTORS_PREFIX = "vectors/"


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def init_firestore():
    """Initialize Firestore client."""
    try:
        import firebase_admin
        from firebase_admin import credentials, firestore
    except ImportError:
        print("ERROR: firebase-admin not installed")
        print("  pip install firebase-admin")
        return None

    # Check if already initialized
    try:
        app = firebase_admin.get_app()
    except ValueError:
        # Not initialized, do it now
        # Try to use application default credentials or service account
        cred_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")

        if cred_path and Path(cred_path).exists():
            cred = credentials.Certificate(cred_path)
            firebase_admin.initialize_app(cred, {"projectId": FIREBASE_PROJECT_ID})
        else:
            # Try default credentials (works on GCP or with gcloud auth)
            try:
                firebase_admin.initialize_app(options={"projectId": FIREBASE_PROJECT_ID})
            except Exception as e:
                print(f"ERROR: Could not initialize Firebase: {e}")
                print("\nSet up credentials using one of these methods:")
                print("  1. export GOOGLE_APPLICATION_CREDENTIALS='/path/to/service-account.json'")
                print("  2. gcloud auth application-default login")
                return None

    return firestore.client()


def download_npz_if_needed():
    """Download NPZ from GCS if not cached locally."""
    if NPZ_FILE.exists():
        return NPZ_FILE

    print("Downloading NPZ from GCS...")
    from google.cloud import storage
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    for filename in ["embeddings_windowed.npz", "embeddings.npz"]:
        blob = bucket.blob(f"{VECTORS_PREFIX}{filename}")
        if blob.exists():
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            local_path = CACHE_DIR / filename
            blob.download_to_filename(str(local_path))
            print(f"Downloaded: {filename}")
            return local_path

    raise FileNotFoundError("NPZ not found in GCS")


def load_enriched_data() -> dict:
    """Load enrichment metadata."""
    if not ENRICHED_FILE.exists():
        raise FileNotFoundError(
            f"Enriched metadata not found: {ENRICHED_FILE}\n"
            "Run enrichment first: python scripts/enrich_segments.py"
        )

    print(f"Loading enriched data from {ENRICHED_FILE}...")
    with open(ENRICHED_FILE, 'r') as f:
        data = json.load(f)
    print(f"  Loaded {len(data):,} enriched segments")
    return data


def load_summaries() -> dict:
    """Load summaries if available."""
    if not SUMMARIES_FILE.exists():
        print(f"Summaries file not found: {SUMMARIES_FILE}")
        print("  Summaries will be empty. Run generate_summaries.py first if needed.")
        return {}

    print(f"Loading summaries from {SUMMARIES_FILE}...")
    with open(SUMMARIES_FILE, 'r') as f:
        data = json.load(f)
    print(f"  Loaded {len(data):,} summaries")
    return data


def load_transcripts() -> dict:
    """Load transcripts from NPZ file."""
    try:
        npz_path = download_npz_if_needed()
    except Exception as e:
        print(f"Warning: Could not load transcripts: {e}")
        return {}

    print(f"Loading transcripts from {npz_path}...")
    data = np.load(npz_path, allow_pickle=True)

    transcripts = {}
    ids = data['ids']
    texts = data['texts']
    filenames = data['filenames']
    timestamps = data['timestamps_start']
    series = data['series_names'] if 'series_names' in data else ['Unknown'] * len(ids)

    for i in range(len(ids)):
        transcripts[str(ids[i])] = {
            "text": str(texts[i]),
            "file": str(filenames[i]),
            "timestamp": str(timestamps[i]),
            "series": str(series[i]),
        }

    print(f"  Loaded {len(transcripts):,} transcripts")
    return transcripts


def load_progress() -> set:
    """Load set of already uploaded segment IDs."""
    if PROGRESS_FILE.exists():
        with open(PROGRESS_FILE, 'r') as f:
            data = json.load(f)
            return set(data.get("uploaded_ids", []))
    return set()


def save_progress(uploaded_ids: set):
    """Save progress."""
    with open(PROGRESS_FILE, 'w') as f:
        json.dump({
            "uploaded_ids": list(uploaded_ids),
            "count": len(uploaded_ids),
            "last_updated": datetime.now().isoformat(),
        }, f)


def build_document(
    segment_id: str,
    enrichment: dict,
    summary_data: dict,
    transcript_data: dict
) -> dict:
    """Build a Firestore document from all data sources."""

    # Start with transcript data (file, timestamp, series, text)
    doc = {
        "id": segment_id,
        "file": transcript_data.get("file", enrichment.get("file", "")),
        "series": transcript_data.get("series", enrichment.get("series", "")),
        "timestamp": transcript_data.get("timestamp", enrichment.get("timestamp", "")),
        "text": transcript_data.get("text", "")[:5000],  # Limit text size
    }

    # Add enrichment data
    doc["topics"] = enrichment.get("topics", [])
    doc["scripture_refs"] = enrichment.get("scripture_refs", [])
    doc["is_illustration"] = enrichment.get("is_illustration", False)
    doc["suggested_topic"] = enrichment.get("suggested_topic")
    doc["confidence"] = enrichment.get("confidence", 0)

    # Add summary if available
    doc["summary"] = summary_data.get("summary", "")

    # Add metadata
    doc["created_at"] = datetime.now()

    return doc


# =============================================================================
# MAIN UPLOAD FUNCTION
# =============================================================================

def upload_to_firestore(
    db,
    enriched_data: dict,
    summaries: dict,
    transcripts: dict,
    resume: bool = False,
    limit: int = None,
    dry_run: bool = False
):
    """Upload all segment data to Firestore."""

    # Load progress if resuming
    if resume:
        uploaded_ids = load_progress()
        print(f"Resuming: {len(uploaded_ids):,} already uploaded")
    else:
        uploaded_ids = set()

    # Get IDs to upload
    all_ids = list(enriched_data.keys())
    ids_to_upload = [id for id in all_ids if id not in uploaded_ids]

    # Apply limit
    if limit:
        ids_to_upload = ids_to_upload[:limit]

    if not ids_to_upload:
        print("No segments to upload!")
        return

    print(f"\nSegments to upload: {len(ids_to_upload):,}")
    print(f"Estimated cost: ${len(ids_to_upload) * 0.0000018:.2f} (writes)")

    if dry_run:
        print("\n[DRY RUN] Would upload these documents:")
        for seg_id in ids_to_upload[:5]:
            doc = build_document(
                seg_id,
                enriched_data.get(seg_id, {}),
                summaries.get(seg_id, {}),
                transcripts.get(seg_id, {})
            )
            print(f"\n  {seg_id}:")
            print(f"    topics: {doc['topics']}")
            print(f"    scripture: {doc['scripture_refs']}")
            print(f"    summary: {doc['summary'][:80]}..." if doc['summary'] else "    summary: (none)")
        print(f"\n  ... and {len(ids_to_upload) - 5} more")
        return

    # Confirm for large uploads
    if len(ids_to_upload) > 1000 and not resume:
        response = input(f"\nUpload {len(ids_to_upload):,} documents to Firestore? [y/N]: ")
        if response.lower() != 'y':
            print("Aborted.")
            return

    # Upload in batches
    collection = db.collection(COLLECTION_NAME)
    total_batches = (len(ids_to_upload) + BATCH_SIZE - 1) // BATCH_SIZE

    print(f"\nUploading in {total_batches} batches (batch size: {BATCH_SIZE})...")
    print("-" * 60)

    start_time = datetime.now()
    success_count = 0
    error_count = 0

    for batch_num in range(total_batches):
        batch_start = batch_num * BATCH_SIZE
        batch_end = min(batch_start + BATCH_SIZE, len(ids_to_upload))
        batch_ids = ids_to_upload[batch_start:batch_end]

        # Create Firestore batch
        batch = db.batch()

        for seg_id in batch_ids:
            doc = build_document(
                seg_id,
                enriched_data.get(seg_id, {}),
                summaries.get(seg_id, {}),
                transcripts.get(seg_id, {})
            )
            doc_ref = collection.document(seg_id)
            batch.set(doc_ref, doc)

        # Commit batch
        try:
            batch.commit()
            success_count += len(batch_ids)
            uploaded_ids.update(batch_ids)

            # Progress update
            elapsed = (datetime.now() - start_time).total_seconds()
            rate = success_count / elapsed if elapsed > 0 else 0
            eta = (len(ids_to_upload) - success_count) / rate if rate > 0 else 0

            print(f"[Batch {batch_num + 1}/{total_batches}] "
                  f"Uploaded: {success_count:,} | "
                  f"Rate: {rate:.0f}/s | "
                  f"ETA: {eta/60:.1f}m")

            # Save progress every 10 batches
            if (batch_num + 1) % 10 == 0:
                save_progress(uploaded_ids)

        except Exception as e:
            print(f"[Batch {batch_num + 1}] ERROR: {e}")
            error_count += len(batch_ids)

    # Final progress save
    save_progress(uploaded_ids)

    # Summary
    elapsed = (datetime.now() - start_time).total_seconds()
    print("\n" + "=" * 60)
    print("UPLOAD COMPLETE")
    print("=" * 60)
    print(f"Total uploaded:  {success_count:,}")
    print(f"Errors:          {error_count:,}")
    print(f"Time elapsed:    {elapsed/60:.1f} minutes")
    print(f"Rate:            {success_count/elapsed:.0f} docs/second")
    print(f"\nFirestore collection: {COLLECTION_NAME}")
    print(f"Firebase project: {FIREBASE_PROJECT_ID}")
    print("=" * 60)


def create_indexes_info():
    """Print information about recommended Firestore indexes."""
    print("\n" + "=" * 60)
    print("RECOMMENDED FIRESTORE INDEXES")
    print("=" * 60)
    print("""
Create these composite indexes in Firebase Console for optimal queries:

1. Topics + Series filter:
   Collection: segments
   Fields: topics (Array), series (Ascending)

2. Scripture + Topics filter:
   Collection: segments
   Fields: scripture_refs (Array), topics (Array)

3. Illustrations by topic:
   Collection: segments
   Fields: is_illustration (Ascending), topics (Array)

To create indexes:
1. Go to: https://console.firebase.google.com/project/hagin-480221/firestore/indexes
2. Click "Add Index"
3. Enter the fields above

Or use Firebase CLI:
  firebase deploy --only firestore:indexes
""")
    print("=" * 60)


# =============================================================================
# MAIN
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="Upload enriched data to Firestore")
    parser.add_argument("--resume", action="store_true", help="Resume from checkpoint")
    parser.add_argument("--limit", type=int, help="Upload only first N documents")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be uploaded")
    parser.add_argument("--show-indexes", action="store_true", help="Show recommended indexes")
    args = parser.parse_args()

    if args.show_indexes:
        create_indexes_info()
        return

    print("=" * 60)
    print("FIRESTORE UPLOAD")
    print(f"Project: {FIREBASE_PROJECT_ID}")
    print(f"Collection: {COLLECTION_NAME}")
    print("=" * 60)

    # Initialize Firestore
    if not args.dry_run:
        db = init_firestore()
        if not db:
            return
    else:
        db = None

    # Load data
    try:
        enriched_data = load_enriched_data()
    except FileNotFoundError as e:
        print(f"ERROR: {e}")
        return

    summaries = load_summaries()
    transcripts = load_transcripts()

    # Upload
    upload_to_firestore(
        db,
        enriched_data,
        summaries,
        transcripts,
        resume=args.resume,
        limit=args.limit,
        dry_run=args.dry_run
    )

    # Show index recommendations
    if not args.dry_run:
        create_indexes_info()


if __name__ == "__main__":
    main()
