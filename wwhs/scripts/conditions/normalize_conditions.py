#!/usr/bin/env python3
"""
Condition Consolidation Pipeline - Step 1
Categorizes 7,913 messy conditions into 10 clean parent categories using keyword matching.

Output files:
1. condition_taxonomy.json - For drawer buttons (category -> segment IDs + counts)
2. condition_suggestions.json - For search bar autocomplete
"""

import json
from pathlib import Path
from collections import defaultdict

# =============================================================================
# CONFIGURATION
# =============================================================================

INPUT_METADATA = Path(__file__).parent.parent.parent / "enriched" / "enriched_metadata_final.json"
OUTPUT_TAXONOMY = Path(__file__).parent / "condition_taxonomy.json"
OUTPUT_SUGGESTIONS = Path(__file__).parent / "condition_suggestions.json"

# THE 10 CORE CATEGORIES (keyword partial matching)
# Order matters - more specific categories first to avoid false matches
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

# Emoji mapping for each category
CATEGORY_EMOJIS = {
    "Cancer & Terminal Illness": "🎗️",
    "Disabilities & Paralysis": "🦽",
    "Blindness & Deafness": "👁️",
    "Heart & Blood Conditions": "🫀",
    "General Sickness & Pain": "🩺",
    "Mental & Emotional Health": "🧠",
    "Financial Breakthrough": "📈",
    "Deliverance & Addiction": "⛓️",
    "Family & Marriage": "💔",
    "Life & Death Miracles": "⚡"
}


def get_category(condition_text: str) -> str:
    """Returns parent category for a condition using keyword partial matching."""
    text = condition_text.lower().strip()
    # Check in order - more specific categories first
    for category, keywords in CATEGORY_MAP.items():
        if any(k in text for k in keywords):
            return category
    return "Uncategorized"


def main():
    print(f"Loading metadata from {INPUT_METADATA}...")
    with open(INPUT_METADATA, 'r') as f:
        segments = json.load(f)  # Dict with segment IDs as keys

    print(f"Loaded {len(segments)} segments")

    taxonomy = defaultdict(list)      # category -> [segment_ids]
    search_counts = defaultdict(int)  # condition_name -> count
    search_parents = {}               # condition_name -> parent_category
    segments_with_parent = 0
    total_with_conditions = 0
    uncategorized_samples = []

    illustrations_count = 0

    print("Categorizing conditions (illustrations only)...")
    for seg_id, seg in segments.items():
        # Only process illustrations/stories - these are the testimonies
        if not seg.get("is_illustration"):
            continue

        illustrations_count += 1

        # Get conditions_mentioned array
        conditions = seg.get("conditions_mentioned", [])
        if not conditions:
            continue

        total_with_conditions += 1
        found_parents = set()

        for raw_condition in conditions:
            if not raw_condition or raw_condition == "General":
                continue

            # 1. Assign Parent Category
            category = get_category(raw_condition)

            if category != "Uncategorized":
                found_parents.add(category)

                # 2. Build Search Index
                clean_term = raw_condition.replace("_", " ").strip().title()
                search_counts[clean_term] += 1
                search_parents[clean_term] = category
            else:
                # Track uncategorized for debugging
                if len(uncategorized_samples) < 50:
                    uncategorized_samples.append(raw_condition)

        # Add segment to each parent category bucket
        for parent in found_parents:
            taxonomy[parent].append(seg_id)

        if found_parents:
            segments_with_parent += 1

    # --- OUTPUT 1: Taxonomy for Drawer ---
    taxonomy_out = {
        "categories": {k: v for k, v in taxonomy.items()},
        "stats": {k: len(v) for k, v in taxonomy.items()},
        "emojis": CATEGORY_EMOJIS
    }

    with open(OUTPUT_TAXONOMY, 'w') as f:
        json.dump(taxonomy_out, f, indent=2)

    print(f"\n✅ Saved Taxonomy: {OUTPUT_TAXONOMY}")
    print(f"   Categories: {len(taxonomy_out['categories'])}")
    print("\n   Counts by category:")
    for cat, count in sorted(taxonomy_out['stats'].items(), key=lambda x: -x[1]):
        emoji = CATEGORY_EMOJIS.get(cat, "")
        print(f"   {emoji} {cat}: {count:,} segments")

    # --- OUTPUT 2: Search Suggestions ---
    suggestions = []
    for term, count in search_counts.items():
        if count >= 2:  # Noise filter
            suggestions.append({
                "display_name": term,
                "search_variations": [term.lower()],
                "parent_category": search_parents[term],
                "count": count
            })

    suggestions.sort(key=lambda x: x['count'], reverse=True)

    with open(OUTPUT_SUGGESTIONS, 'w') as f:
        json.dump(suggestions, f, indent=2)

    print(f"\n✅ Saved Suggestions: {OUTPUT_SUGGESTIONS}")
    print(f"   Total search terms: {len(suggestions)}")

    # --- Summary ---
    print(f"\n--- Summary ---")
    print(f"Total segments: {len(segments):,}")
    print(f"Illustrations (is_illustration=True): {illustrations_count:,}")
    print(f"Illustrations with conditions: {total_with_conditions:,} ({total_with_conditions*100/illustrations_count:.1f}%)")
    print(f"Illustrations with parent_conditions: {segments_with_parent:,} ({segments_with_parent*100/total_with_conditions:.1f}% of those with conditions)")

    if uncategorized_samples:
        print(f"\n--- Uncategorized samples (first 20) ---")
        for sample in uncategorized_samples[:20]:
            print(f"   {sample}")


if __name__ == "__main__":
    main()
