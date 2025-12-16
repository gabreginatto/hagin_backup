#!/usr/bin/env python3
"""
Uploads condition_clusters to Firestore for type-ahead search autocomplete.
This replaces the raw condition_suggestions collection.

Collection: condition_clusters
Each document contains:
- id: cluster ID (e.g., "cancer")
- display_name: what shows in type-ahead (e.g., "Cancer")
- parent_category: for drawer filtering
- search_variations: array of keywords that match this cluster
- keywords: the master keywords used for matching
- total_count: total mentions across all variations
"""

import json
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, firestore

# =============================================================================
# CONFIGURATION
# =============================================================================

SERVICE_ACCOUNT_PATH = Path(__file__).parent.parent.parent / "backend" / "wwhs-backend-key.json"
CLUSTERS_PATH = Path(__file__).parent / "condition_clusters.json"
COLLECTION_NAME = "condition_clusters"

def main():
    # Initialize Firebase (skip if already initialized)
    try:
        firebase_admin.get_app()
    except ValueError:
        cred = credentials.Certificate(str(SERVICE_ACCOUNT_PATH))
        firebase_admin.initialize_app(cred)

    db = firestore.client()

    # Load clusters
    print(f"Loading clusters from {CLUSTERS_PATH}...")
    with open(CLUSTERS_PATH, 'r') as f:
        clusters = json.load(f)

    print(f"Found {len(clusters)} clusters")

    # First, delete existing documents in the collection
    print(f"\nClearing existing {COLLECTION_NAME} collection...")
    collection_ref = db.collection(COLLECTION_NAME)
    docs = collection_ref.stream()
    deleted = 0
    for doc in docs:
        doc.reference.delete()
        deleted += 1
    print(f"Deleted {deleted} existing documents")

    # Upload to Firestore
    print(f"\nUploading to {COLLECTION_NAME} collection...")

    # Use batch writes for efficiency
    batch = db.batch()
    batch_count = 0
    total_uploaded = 0

    for cluster in clusters:
        doc_id = cluster["id"]

        doc_data = {
            "id": cluster["id"],
            "display_name": cluster["display_name"],
            "parent_category": cluster["parent_category"],
            "search_variations": cluster["search_variations"],
            "keywords": cluster["keywords"],
            "total_count": cluster["total_count"]
        }

        doc_ref = collection_ref.document(doc_id)
        batch.set(doc_ref, doc_data)
        batch_count += 1

        # Commit every 500 documents (Firestore batch limit)
        if batch_count >= 500:
            batch.commit()
            total_uploaded += batch_count
            print(f"  Uploaded {total_uploaded} documents...")
            batch = db.batch()
            batch_count = 0

    # Commit remaining documents
    if batch_count > 0:
        batch.commit()
        total_uploaded += batch_count

    print(f"\n✅ Uploaded {total_uploaded} condition clusters to Firestore")

    # Show top 10
    print("\n--- Top 10 clusters by count ---")
    sorted_clusters = sorted(clusters, key=lambda x: x["total_count"], reverse=True)
    for c in sorted_clusters[:10]:
        print(f"  {c['display_name']}: {c['total_count']:,} ({c['parent_category']})")
        print(f"    Variations: {len(c['search_variations'])}")


if __name__ == "__main__":
    main()
