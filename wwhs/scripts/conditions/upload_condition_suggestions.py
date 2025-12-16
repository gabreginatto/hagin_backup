#!/usr/bin/env python3
"""
Uploads condition_suggestions to Firestore for type-ahead search autocomplete.
"""

import json
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, firestore

# =============================================================================
# CONFIGURATION
# =============================================================================

SERVICE_ACCOUNT_PATH = Path(__file__).parent.parent.parent / "backend" / "wwhs-backend-key.json"
SUGGESTIONS_PATH = Path(__file__).parent / "condition_suggestions.json"
COLLECTION_NAME = "condition_suggestions"

def main():
    # Initialize Firebase (skip if already initialized)
    try:
        firebase_admin.get_app()
    except ValueError:
        cred = credentials.Certificate(str(SERVICE_ACCOUNT_PATH))
        firebase_admin.initialize_app(cred)

    db = firestore.client()

    # Load suggestions
    print(f"Loading suggestions from {SUGGESTIONS_PATH}...")
    with open(SUGGESTIONS_PATH, 'r') as f:
        suggestions = json.load(f)

    print(f"Found {len(suggestions)} suggestions")

    # Upload to Firestore
    print(f"\nUploading to {COLLECTION_NAME} collection...")
    collection_ref = db.collection(COLLECTION_NAME)

    # Use batch writes for efficiency
    batch = db.batch()
    batch_count = 0
    total_uploaded = 0

    for i, suggestion in enumerate(suggestions):
        # Create document ID from display name
        doc_id = suggestion['display_name'].lower().replace(' ', '_').replace('/', '_')

        doc_data = {
            "display_name": suggestion['display_name'],
            "search_variations": suggestion['search_variations'],
            "parent_category": suggestion['parent_category'],
            "count": suggestion['count']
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

    print(f"\n✅ Uploaded {total_uploaded} condition suggestions to Firestore")

    # Show top 10
    print("\n--- Top 10 suggestions ---")
    for s in suggestions[:10]:
        print(f"  {s['display_name']}: {s['count']:,} ({s['parent_category']})")


if __name__ == "__main__":
    main()
