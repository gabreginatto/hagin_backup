#!/usr/bin/env python3
"""
Uploads condition_categories to Firestore (10 documents for the Testimonies drawer).
"""

import json
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, firestore

# =============================================================================
# CONFIGURATION
# =============================================================================

SERVICE_ACCOUNT_PATH = Path(__file__).parent.parent.parent / "backend" / "wwhs-backend-key.json"
TAXONOMY_PATH = Path(__file__).parent / "condition_taxonomy.json"
COLLECTION_NAME = "condition_categories"

# Category display order and emojis
CATEGORY_CONFIG = [
    {"id": "cancer_terminal_illness", "display_name": "Cancer & Terminal Illness", "emoji": "🎗️", "order": 1},
    {"id": "disabilities_paralysis", "display_name": "Disabilities & Paralysis", "emoji": "🦽", "order": 2},
    {"id": "blindness_deafness", "display_name": "Blindness & Deafness", "emoji": "👁️", "order": 3},
    {"id": "heart_blood_conditions", "display_name": "Heart & Blood Conditions", "emoji": "🫀", "order": 4},
    {"id": "general_sickness_pain", "display_name": "General Sickness & Pain", "emoji": "🩺", "order": 5},
    {"id": "mental_emotional_health", "display_name": "Mental & Emotional Health", "emoji": "🧠", "order": 6},
    {"id": "financial_breakthrough", "display_name": "Financial Breakthrough", "emoji": "📈", "order": 7},
    {"id": "deliverance_addiction", "display_name": "Deliverance & Addiction", "emoji": "⛓️", "order": 8},
    {"id": "family_marriage", "display_name": "Family & Marriage", "emoji": "💔", "order": 9},
    {"id": "life_death_miracles", "display_name": "Life & Death Miracles", "emoji": "⚡", "order": 10},
]


def main():
    # Initialize Firebase
    print(f"Initializing Firebase with {SERVICE_ACCOUNT_PATH}...")
    cred = credentials.Certificate(str(SERVICE_ACCOUNT_PATH))
    firebase_admin.initialize_app(cred)
    db = firestore.client()

    # Load taxonomy for counts
    print(f"Loading taxonomy from {TAXONOMY_PATH}...")
    with open(TAXONOMY_PATH, 'r') as f:
        taxonomy = json.load(f)

    stats = taxonomy.get("stats", {})

    # Upload each category
    print(f"\nUploading to {COLLECTION_NAME} collection...")
    collection_ref = db.collection(COLLECTION_NAME)

    for config in CATEGORY_CONFIG:
        doc_id = config["id"]
        display_name = config["display_name"]
        count = stats.get(display_name, 0)

        doc_data = {
            "id": doc_id,
            "display_name": display_name,
            "emoji": config["emoji"],
            "count": count,
            "order": config["order"]
        }

        collection_ref.document(doc_id).set(doc_data)
        print(f"  {config['emoji']} {display_name}: {count:,} segments")

    print(f"\n✅ Uploaded {len(CATEGORY_CONFIG)} condition categories to Firestore")


if __name__ == "__main__":
    main()
