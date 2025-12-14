#!/usr/bin/env python3
"""
Enrich sermon segments with topics, scripture references, and illustrations.

Uses Gemini 2.5 Flash-Lite for cost-effective classification (~$4 for 84K segments).

Features:
- Predefined topic taxonomy for consistent filtering
- Topic discovery for long-tail cases
- Scripture reference extraction
- Illustration/story detection
- Incremental progress saving (can resume if interrupted)
- Batch processing with rate limiting

Usage:
    export GEMINI_API_KEY="your-key"
    python scripts/enrich_segments.py

    # Resume from last checkpoint
    python scripts/enrich_segments.py --resume

    # Process only first N segments (for testing)
    python scripts/enrich_segments.py --limit 100
"""

import os
import json
import time
import random
import argparse
from pathlib import Path
from datetime import datetime
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed

import numpy as np
from google.cloud import storage
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

# =============================================================================
# CONFIGURATION
# =============================================================================

# GCS Settings
BUCKET_NAME = "hagin-audio-archive"
VECTORS_PREFIX = "vectors/"
NPZ_FILENAME = "embeddings_windowed.npz"

# Local paths
SCRIPT_DIR = Path(__file__).parent
CACHE_DIR = SCRIPT_DIR.parent / "cache"
OUTPUT_DIR = SCRIPT_DIR.parent / "enriched"
LOCAL_NPZ = CACHE_DIR / NPZ_FILENAME
PROGRESS_FILE = OUTPUT_DIR / "enrichment_progress.json"
OUTPUT_FILE = OUTPUT_DIR / "enriched_metadata.json"
DISCOVERED_TOPICS_FILE = OUTPUT_DIR / "discovered_topics.json"

# Model settings
MODEL_NAME = "gemini-2.5-flash-lite"  # Cheapest option: $0.10/1M input, $0.40/1M output
BATCH_SIZE = 10  # Segments per batch (to handle rate limits)
MAX_RETRIES = 3
RETRY_DELAY = 5  # seconds
RATE_LIMIT_DELAY = 0.5  # seconds between API calls

# =============================================================================
# PREDEFINED TOPIC TAXONOMY
# =============================================================================

PREDEFINED_TOPICS = [
    "faith",              # The God-kind of faith, believing, trust
    "healing",            # Divine healing, health, sickness
    "prayer",             # How to pray, intercession, petition
    "authority",          # Believer's authority, dominion, power
    "holy_spirit",        # Baptism, gifts, leading, anointing
    "salvation",          # Born again, redemption, new birth
    "prosperity",         # Financial blessing, abundance, provision
    "confession",         # Positive confession, words, speaking faith
    "spiritual_warfare",  # Demons, devil, standing against enemy
    "love",               # God's love, walking in love, agape
    "wisdom",             # Guidance, decision making, knowledge
    "obedience",          # Following God, submission, faithfulness
    "grace",              # Unmerited favor, righteousness
    "word_of_god",        # Bible, scripture, revelation, rhema
    "name_of_jesus",      # Power in the name, authority of the name
    "anointing",          # The anointing, tangible presence, power
]

TOPICS_LIST = ", ".join(PREDEFINED_TOPICS)

# =============================================================================
# ENRICHMENT PROMPT
# =============================================================================

ENRICHMENT_PROMPT = '''Analyze this sermon transcript segment and extract metadata.

PREDEFINED TOPICS (select 1-3 that best apply):
{topics_list}

SEGMENT TEXT:
"""{text}"""

Return a JSON object with these fields:
1. "topics": Array of 1-3 topics from the predefined list above that best match this content.
2. "suggested_topic": If the content has a strong theme NOT well-covered by the predefined topics, suggest ONE new topic (lowercase, underscore-separated). Otherwise null.
3. "scripture_refs": Array of Bible references mentioned (e.g., ["John 3:16", "Romans 8:28"]). Empty array if none found.
4. "is_illustration": true if this segment contains a personal story, testimony, anecdote, or illustrative example. false otherwise.
5. "confidence": Your confidence in this classification from 1-10.

Return ONLY valid JSON, no markdown formatting or explanation.'''


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def setup_directories():
    """Create necessary directories."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def download_npz_from_gcs():
    """Download NPZ file from GCS if not cached locally."""
    if LOCAL_NPZ.exists():
        print(f"Using cached NPZ: {LOCAL_NPZ}")
        return LOCAL_NPZ

    print(f"Downloading from gs://{BUCKET_NAME}/{VECTORS_PREFIX}{NPZ_FILENAME}...")
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    # Try windowed first, then regular
    for filename in [NPZ_FILENAME, "embeddings.npz"]:
        blob = bucket.blob(f"{VECTORS_PREFIX}{filename}")
        if blob.exists():
            local_path = CACHE_DIR / filename
            blob.download_to_filename(str(local_path))
            print(f"Downloaded: {filename}")
            return local_path

    raise FileNotFoundError(f"NPZ not found in GCS at {VECTORS_PREFIX}")


def load_segments(npz_path: Path) -> list[dict]:
    """Load all segments from the NPZ file."""
    print(f"Loading segments from {npz_path}...")
    data = np.load(npz_path, allow_pickle=True)

    segments = []
    texts = data['texts']
    filenames = data['filenames']
    series = data['series_names'] if 'series_names' in data else ['Unknown'] * len(texts)
    timestamps = data['timestamps_start'] if 'timestamps_start' in data else ['00:00:00'] * len(texts)
    ids = data['ids'] if 'ids' in data else [f"seg_{i}" for i in range(len(texts))]

    for i in range(len(texts)):
        segments.append({
            "index": i,
            "id": str(ids[i]),
            "text": str(texts[i]),
            "file": str(filenames[i]),
            "series": str(series[i]),
            "timestamp": str(timestamps[i]),
        })

    print(f"Loaded {len(segments):,} segments")
    return segments


def load_progress() -> dict:
    """Load progress from previous run."""
    if PROGRESS_FILE.exists():
        with open(PROGRESS_FILE, 'r') as f:
            return json.load(f)
    return {"processed_indices": [], "enriched_data": {}}


def save_progress(progress: dict):
    """Save current progress."""
    with open(PROGRESS_FILE, 'w') as f:
        json.dump(progress, f)


def save_enriched_metadata(enriched_data: dict):
    """Save enriched metadata to JSON."""
    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        json.dump(enriched_data, f, ensure_ascii=False, indent=2)
    print(f"Saved enriched metadata to {OUTPUT_FILE}")


def enrich_segment(model, segment: dict) -> dict:
    """Enrich a single segment using the LLM."""
    prompt = ENRICHMENT_PROMPT.format(
        topics_list=TOPICS_LIST,
        text=segment['text'][:3000]  # Limit text length
    )

    for attempt in range(MAX_RETRIES):
        try:
            response = model.generate_content(prompt)
            result_text = response.text.strip()

            # Clean up markdown if present
            if result_text.startswith("```"):
                lines = result_text.split("\n")
                # Remove first and last lines (```json and ```)
                result_text = "\n".join(lines[1:-1])
            result_text = result_text.strip()

            # Parse JSON
            result = json.loads(result_text)

            # Validate and normalize topics
            valid_topics = [t for t in result.get("topics", []) if t in PREDEFINED_TOPICS]

            return {
                "success": True,
                "topics": valid_topics,
                "suggested_topic": result.get("suggested_topic"),
                "scripture_refs": result.get("scripture_refs", []),
                "is_illustration": result.get("is_illustration", False),
                "confidence": result.get("confidence", 5),
            }

        except json.JSONDecodeError as e:
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue
            return {
                "success": False,
                "error": f"JSON parse error: {e}",
                "topics": [],
                "suggested_topic": None,
                "scripture_refs": [],
                "is_illustration": False,
                "confidence": 0,
            }
        except Exception as e:
            if "429" in str(e) or "quota" in str(e).lower():
                # Rate limit - wait longer
                wait_time = RETRY_DELAY * (attempt + 1) * 2
                print(f"  Rate limited, waiting {wait_time}s...")
                time.sleep(wait_time)
                continue
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue
            return {
                "success": False,
                "error": str(e),
                "topics": [],
                "suggested_topic": None,
                "scripture_refs": [],
                "is_illustration": False,
                "confidence": 0,
            }

    return {
        "success": False,
        "error": "Max retries exceeded",
        "topics": [],
        "suggested_topic": None,
        "scripture_refs": [],
        "is_illustration": False,
        "confidence": 0,
    }


def analyze_discovered_topics(enriched_data: dict) -> dict:
    """Analyze discovered topics and return summary."""
    suggested_topics = []

    for seg_id, data in enriched_data.items():
        if data.get("suggested_topic"):
            suggested_topics.append(data["suggested_topic"])

    # Count occurrences
    topic_counts = Counter(suggested_topics)

    # Categorize by frequency
    analysis = {
        "total_suggested": len(suggested_topics),
        "unique_topics": len(topic_counts),
        "high_frequency": [],  # 100+ occurrences
        "medium_frequency": [],  # 20-99 occurrences
        "low_frequency": [],  # 5-19 occurrences
        "rare": [],  # <5 occurrences
        "all_topics": dict(topic_counts.most_common()),
    }

    for topic, count in topic_counts.most_common():
        entry = {"topic": topic, "count": count}
        if count >= 100:
            analysis["high_frequency"].append(entry)
        elif count >= 20:
            analysis["medium_frequency"].append(entry)
        elif count >= 5:
            analysis["low_frequency"].append(entry)
        else:
            analysis["rare"].append(entry)

    return analysis


def print_summary(enriched_data: dict, elapsed_time: float):
    """Print enrichment summary."""
    total = len(enriched_data)
    successful = sum(1 for d in enriched_data.values() if d.get("success", False))
    failed = total - successful

    # Topic distribution
    topic_counts = Counter()
    for data in enriched_data.values():
        for topic in data.get("topics", []):
            topic_counts[topic] += 1

    # Scripture stats
    segments_with_scripture = sum(1 for d in enriched_data.values() if d.get("scripture_refs"))
    total_scriptures = sum(len(d.get("scripture_refs", [])) for d in enriched_data.values())

    # Illustration stats
    illustrations = sum(1 for d in enriched_data.values() if d.get("is_illustration"))

    # Discovered topics
    discovered = analyze_discovered_topics(enriched_data)

    print("\n" + "=" * 70)
    print("ENRICHMENT COMPLETE")
    print("=" * 70)

    print(f"\nProcessing Stats:")
    print(f"  Total segments:     {total:,}")
    print(f"  Successful:         {successful:,} ({100*successful/total:.1f}%)")
    print(f"  Failed:             {failed:,}")
    print(f"  Time elapsed:       {elapsed_time/60:.1f} minutes")
    print(f"  Segments/second:    {total/elapsed_time:.1f}")

    print(f"\nContent Analysis:")
    print(f"  Segments with scripture refs: {segments_with_scripture:,} ({100*segments_with_scripture/total:.1f}%)")
    print(f"  Total scripture references:   {total_scriptures:,}")
    print(f"  Illustrations/stories:        {illustrations:,} ({100*illustrations/total:.1f}%)")

    print(f"\nPredefined Topic Distribution:")
    for topic, count in topic_counts.most_common(10):
        pct = 100 * count / total
        bar = "█" * int(pct / 2)
        print(f"  {topic:20s} {count:6,} ({pct:5.1f}%) {bar}")

    print(f"\nDiscovered Topics:")
    print(f"  Total suggestions:  {discovered['total_suggested']:,}")
    print(f"  Unique topics:      {discovered['unique_topics']:,}")

    if discovered['high_frequency']:
        print(f"\n  HIGH FREQUENCY (100+ occurrences) - Consider adding to taxonomy:")
        for entry in discovered['high_frequency'][:10]:
            print(f"    {entry['topic']:25s} {entry['count']:,}")

    if discovered['medium_frequency']:
        print(f"\n  MEDIUM FREQUENCY (20-99 occurrences):")
        for entry in discovered['medium_frequency'][:10]:
            print(f"    {entry['topic']:25s} {entry['count']:,}")

    print("\n" + "=" * 70)

    # Save discovered topics analysis
    with open(DISCOVERED_TOPICS_FILE, 'w') as f:
        json.dump(discovered, f, indent=2)
    print(f"Discovered topics analysis saved to {DISCOVERED_TOPICS_FILE}")


def estimate_cost(num_segments: int):
    """Estimate API cost for enrichment."""
    # Average ~280 tokens input per segment (90s of speech)
    # Average ~50 tokens output per segment (JSON response)
    input_tokens = num_segments * 280
    output_tokens = num_segments * 50

    # Gemini 2.5 Flash-Lite pricing
    input_cost = (input_tokens / 1_000_000) * 0.10
    output_cost = (output_tokens / 1_000_000) * 0.40
    total_cost = input_cost + output_cost

    return {
        "input_tokens": input_tokens,
        "output_tokens": output_tokens,
        "input_cost": input_cost,
        "output_cost": output_cost,
        "total_cost": total_cost,
    }


# =============================================================================
# MAIN ENRICHMENT FUNCTION
# =============================================================================

def run_enrichment(segments: list[dict], resume: bool = False, limit: int = None):
    """Run the enrichment process."""

    # Load progress if resuming
    if resume:
        progress = load_progress()
        processed_indices = set(progress.get("processed_indices", []))
        enriched_data = progress.get("enriched_data", {})
        print(f"Resuming from checkpoint: {len(processed_indices):,} already processed")
    else:
        processed_indices = set()
        enriched_data = {}

    # Filter to unprocessed segments
    segments_to_process = [s for s in segments if s["index"] not in processed_indices]

    # Apply limit if specified
    if limit:
        segments_to_process = segments_to_process[:limit]

    if not segments_to_process:
        print("No segments to process!")
        return enriched_data

    # Estimate cost
    cost_estimate = estimate_cost(len(segments_to_process))
    print(f"\nCost Estimate for {len(segments_to_process):,} segments:")
    print(f"  Input tokens:  {cost_estimate['input_tokens']:,} (${cost_estimate['input_cost']:.2f})")
    print(f"  Output tokens: {cost_estimate['output_tokens']:,} (${cost_estimate['output_cost']:.2f})")
    print(f"  Total cost:    ${cost_estimate['total_cost']:.2f}")

    # Confirm before proceeding (only for large runs)
    if len(segments_to_process) > 100 and not resume:
        response = input(f"\nProceed with enrichment of {len(segments_to_process):,} segments? [y/N]: ")
        if response.lower() != 'y':
            print("Aborted.")
            return enriched_data

    # Initialize model
    print(f"\nInitializing {MODEL_NAME}...")
    model = genai.GenerativeModel(MODEL_NAME)

    # Process segments
    start_time = time.time()
    save_interval = 100  # Save progress every N segments

    print(f"\nProcessing {len(segments_to_process):,} segments...")
    print("-" * 50)

    for i, segment in enumerate(segments_to_process):
        # Progress indicator
        if (i + 1) % 10 == 0 or i == 0:
            elapsed = time.time() - start_time
            rate = (i + 1) / elapsed if elapsed > 0 else 0
            eta = (len(segments_to_process) - i - 1) / rate if rate > 0 else 0
            print(f"[{i+1:,}/{len(segments_to_process):,}] "
                  f"Rate: {rate:.1f}/s | ETA: {eta/60:.1f}m | "
                  f"Segment: {segment['id'][:30]}...")

        # Enrich segment
        result = enrich_segment(model, segment)

        # Store result
        enriched_data[segment['id']] = {
            "index": segment['index'],
            "file": segment['file'],
            "series": segment['series'],
            "timestamp": segment['timestamp'],
            **result
        }
        processed_indices.add(segment['index'])

        # Save progress periodically
        if (i + 1) % save_interval == 0:
            progress = {
                "processed_indices": list(processed_indices),
                "enriched_data": enriched_data,
                "last_updated": datetime.now().isoformat(),
            }
            save_progress(progress)
            print(f"  [Checkpoint saved: {len(processed_indices):,} segments]")

        # Rate limiting
        time.sleep(RATE_LIMIT_DELAY)

    # Final save
    elapsed_time = time.time() - start_time

    progress = {
        "processed_indices": list(processed_indices),
        "enriched_data": enriched_data,
        "completed": True,
        "completed_at": datetime.now().isoformat(),
    }
    save_progress(progress)
    save_enriched_metadata(enriched_data)

    # Print summary
    print_summary(enriched_data, elapsed_time)

    return enriched_data


# =============================================================================
# MAIN
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="Enrich sermon segments with metadata")
    parser.add_argument("--resume", action="store_true", help="Resume from last checkpoint")
    parser.add_argument("--limit", type=int, help="Process only first N segments (for testing)")
    parser.add_argument("--dry-run", action="store_true", help="Show cost estimate without processing")
    args = parser.parse_args()

    # Check API key
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("ERROR: GEMINI_API_KEY environment variable not set")
        print("  export GEMINI_API_KEY='your-key-here'")
        return

    genai.configure(api_key=api_key)

    print("=" * 70)
    print("SERMON SEGMENT ENRICHMENT")
    print(f"Model: {MODEL_NAME}")
    print(f"Predefined topics: {len(PREDEFINED_TOPICS)}")
    print("=" * 70)

    # Setup
    setup_directories()

    # Download/load NPZ
    try:
        npz_path = download_npz_from_gcs()
    except Exception as e:
        print(f"ERROR loading NPZ: {e}")
        return

    # Load segments
    segments = load_segments(npz_path)

    # Dry run - just show estimates
    if args.dry_run:
        cost = estimate_cost(len(segments))
        print(f"\nDry run - Cost estimate for {len(segments):,} segments:")
        print(f"  Input:  ${cost['input_cost']:.2f}")
        print(f"  Output: ${cost['output_cost']:.2f}")
        print(f"  TOTAL:  ${cost['total_cost']:.2f}")
        return

    # Run enrichment
    run_enrichment(segments, resume=args.resume, limit=args.limit)


if __name__ == "__main__":
    main()
