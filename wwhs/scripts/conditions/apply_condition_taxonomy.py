#!/usr/bin/env python3
"""
Condition Consolidation Pipeline - Step 2
Stamps `parent_conditions` field onto segments in enriched_metadata_final.json

This uses the same keyword matching logic as normalize_conditions.py
to ensure consistency.
"""

import json
from pathlib import Path

# =============================================================================
# CONFIGURATION
# =============================================================================

INPUT_METADATA = Path(__file__).parent.parent.parent / "enriched" / "enriched_metadata_final.json"
OUTPUT_METADATA = INPUT_METADATA  # Overwrite in place

# THE 10 CORE CATEGORIES (keyword partial matching)
# Must match normalize_conditions.py exactly
CATEGORY_MAP = {
    "Cancer & Terminal Illness": [
        "cancer", "tumor", "malignan", "leukemia", "dying", "terminal",
        "coma", "deathbed", "incurable"
    ],
    "Disabilities & Paralysis": [
        "paraly", "palsi", "lame", "cripple", "polio", "arthritis", "walk", "limb",
        "wheelchair", "spine", "back", "leg", "arm", "club foot", "deformed"
    ],
    "Blindness & Deafness": [
        "blind", "sight", "eye", "vision", "deaf", "hearing", "ear", "mute", "dumb"
    ],
    "Heart & Blood Conditions": [
        "heart", "blood", "diabetes", "sugar", "pressure", "stroke", "artery",
        "vein", "cardiac", "hemorrhage", "leukemia", "anemia"
    ],
    "General Sickness & Pain": [
        "sick", "disease", "pain", "fever", "flu", "weakness", "illness",
        "body", "stomach", "kidney", "liver", "lung", "internal", "growth",
        "infection", "virus", "plague", "infirmit", "headache", "ache",
        "epilep", "seizure", "asthma", "allerg"
    ],
    "Mental & Emotional Health": [
        "depress", "anxi", "fear", "worry", "mental", "mind", "insan",
        "crazy", "nervous", "suicid", "torment", "bipolar", "schizo", "panic",
        "hate", "anger", "bitter", "emotion", "stress"
    ],
    "Financial Breakthrough": [
        "debt", "money", "financ", "povert", "lack", "broke", "business",
        "job", "rent", "bill", "economy", "bankrupt", "provision", "recession"
    ],
    "Deliverance & Addiction": [
        "demon", "oppress", "possess", "spirit", "drug", "alcohol", "drunk",
        "smoke", "addict", "occult", "witch", "evil", "satan", "unclean",
        "bondage", "deliver", "sin"
    ],
    "Family & Marriage": [
        "marri", "marital", "divorce", "spouse", "husband", "wife", "child", "son",
        "daughter", "parent", "mother", "father", "family", "adulter",
        "rebellious", "unsaved", "household", "home", "relationship"
    ],
    "Life & Death Miracles": [
        "death", "dead", "died", "kill", "accident", "crash", "drown",
        "resurrect", "protect", "safe", "gun", "war", "storm"
    ]
}


def get_category(condition_text: str) -> str:
    """Returns parent category for a condition using keyword partial matching."""
    text = condition_text.lower().strip()
    for category, keywords in CATEGORY_MAP.items():
        if any(k in text for k in keywords):
            return category
    return "Uncategorized"


def main():
    print(f"Loading metadata from {INPUT_METADATA}...")
    with open(INPUT_METADATA, 'r') as f:
        segments = json.load(f)

    print(f"Loaded {len(segments)} segments")

    stamped_count = 0
    total_with_conditions = 0

    illustrations_count = 0

    print("Stamping parent_conditions (illustrations only)...")
    for seg_id, seg in segments.items():
        # Only stamp illustrations/stories - these are the testimonies
        if not seg.get("is_illustration"):
            seg["parent_conditions"] = []  # Empty for non-illustrations
            continue

        illustrations_count += 1
        conditions = seg.get("conditions_mentioned", [])

        if not conditions:
            seg["parent_conditions"] = []
            continue

        total_with_conditions += 1
        found_parents = set()

        for raw_condition in conditions:
            if not raw_condition or raw_condition == "General":
                continue

            category = get_category(raw_condition)
            if category != "Uncategorized":
                found_parents.add(category)

        # Stamp the parent_conditions field
        seg["parent_conditions"] = sorted(list(found_parents))

        if found_parents:
            stamped_count += 1

    # Save back to file
    print(f"\nSaving to {OUTPUT_METADATA}...")
    with open(OUTPUT_METADATA, 'w') as f:
        json.dump(segments, f, separators=(',', ':'))  # Compact JSON for file size

    print(f"\n✅ Done!")
    print(f"   Total segments: {len(segments):,}")
    print(f"   Illustrations (is_illustration=True): {illustrations_count:,}")
    print(f"   Illustrations with conditions: {total_with_conditions:,}")
    print(f"   Illustrations with parent_conditions: {stamped_count:,} ({stamped_count*100/total_with_conditions:.1f}%)")

    # Verify a sample
    print(f"\n--- Sample verification ---")
    sample_count = 0
    for seg_id, seg in segments.items():
        if seg.get("parent_conditions"):
            print(f"   {seg_id}:")
            print(f"     conditions_mentioned: {seg.get('conditions_mentioned', [])}")
            print(f"     parent_conditions: {seg.get('parent_conditions', [])}")
            sample_count += 1
            if sample_count >= 3:
                break


if __name__ == "__main__":
    main()
