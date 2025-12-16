#!/usr/bin/env python3
"""
Stamps `specific_condition_ids` field onto illustration segments.
Uses regex word boundaries to avoid false positives (e.g., "ear" in "heart").

This enables type-ahead search: user types "tumor" -> sees "Cancer" cluster
-> filters by specific_condition_ids contains "cancer".
"""

import json
import re
from pathlib import Path

# =============================================================================
# CONFIGURATION
# =============================================================================

CLUSTERS_PATH = Path(__file__).parent / "condition_clusters.json"
ENRICHED_PATH = Path(__file__).parent.parent.parent / "enriched" / "enriched_metadata_final.json"
OUTPUT_PATH = ENRICHED_PATH  # Overwrite with stamped data

# =============================================================================
# REGEX COMPILATION
# =============================================================================

def compile_cluster_patterns(clusters: list) -> dict:
    """
    Pre-compile regex patterns for each cluster with word boundaries.
    Returns dict: cluster_id -> compiled_pattern
    """
    patterns = {}

    for cluster in clusters:
        cluster_id = cluster["id"]
        keywords = cluster["keywords"]

        # Build alternation pattern with word boundaries
        # Sort by length (longest first) to match longer phrases before shorter ones
        sorted_keywords = sorted(keywords, key=len, reverse=True)

        # Escape special regex characters and add word boundaries
        escaped = [re.escape(kw) for kw in sorted_keywords]
        pattern_str = r'\b(' + '|'.join(escaped) + r')'

        # Case-insensitive matching
        patterns[cluster_id] = re.compile(pattern_str, re.IGNORECASE)

    return patterns

def main():
    print("=" * 60)
    print("STAMP SPECIFIC CONDITIONS")
    print("=" * 60)

    # Load clusters
    print(f"\nLoading clusters from {CLUSTERS_PATH}...")
    with open(CLUSTERS_PATH, 'r') as f:
        clusters = json.load(f)
    print(f"Loaded {len(clusters)} clusters")

    # Compile patterns
    print("\nCompiling regex patterns with word boundaries...")
    patterns = compile_cluster_patterns(clusters)
    print(f"Compiled {len(patterns)} patterns")

    # Load enriched metadata
    print(f"\nLoading enriched metadata from {ENRICHED_PATH}...")
    with open(ENRICHED_PATH, 'r') as f:
        segments = json.load(f)
    print(f"Loaded {len(segments)} segments")

    # Count illustrations
    illustrations = {k: v for k, v in segments.items() if v.get("is_illustration")}
    print(f"Found {len(illustrations)} illustrations to stamp")

    # Stamp specific_condition_ids on illustrations
    print("\nStamping specific_condition_ids...")
    stamped_count = 0
    total_matches = 0

    for seg_id, seg_data in segments.items():
        # Only stamp illustrations
        if not seg_data.get("is_illustration"):
            continue

        # Get text to search - use conditions_mentioned and transcript_snippet
        search_text = ""

        # Add conditions_mentioned
        conditions = seg_data.get("conditions_mentioned", [])
        if conditions:
            search_text += " ".join(conditions) + " "

        # Add transcript_snippet if available
        transcript = seg_data.get("transcript_snippet", "")
        if transcript:
            search_text += transcript

        if not search_text:
            continue

        # Match against all cluster patterns
        matched_clusters = []
        for cluster_id, pattern in patterns.items():
            if pattern.search(search_text):
                matched_clusters.append(cluster_id)
                total_matches += 1

        # Stamp if matches found
        if matched_clusters:
            seg_data["specific_condition_ids"] = matched_clusters
            stamped_count += 1

    # Save
    print(f"\nSaving to {OUTPUT_PATH}...")
    with open(OUTPUT_PATH, 'w') as f:
        json.dump(segments, f, indent=2)

    # Stats
    print("\n" + "=" * 60)
    print("RESULTS")
    print("=" * 60)
    print(f"Illustrations stamped: {stamped_count:,} / {len(illustrations):,}")
    print(f"Coverage: {stamped_count / len(illustrations) * 100:.1f}%")
    print(f"Total cluster matches: {total_matches:,}")
    print(f"Average clusters per illustration: {total_matches / stamped_count:.1f}" if stamped_count > 0 else "N/A")

    # Show distribution
    print("\n--- Cluster Match Distribution ---")
    cluster_counts = {}
    for seg_data in segments.values():
        for cluster_id in seg_data.get("specific_condition_ids", []):
            cluster_counts[cluster_id] = cluster_counts.get(cluster_id, 0) + 1

    sorted_counts = sorted(cluster_counts.items(), key=lambda x: x[1], reverse=True)
    for cluster_id, count in sorted_counts:
        # Find display name
        display_name = next((c["display_name"] for c in clusters if c["id"] == cluster_id), cluster_id)
        print(f"  {display_name}: {count:,}")

if __name__ == "__main__":
    main()
