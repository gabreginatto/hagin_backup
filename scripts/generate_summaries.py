#!/usr/bin/env python3
"""
Generate summaries for sermon segments using pre-extracted enrichment data.

This script runs AFTER enrichment and uses the extracted metadata (topics,
scripture_refs, is_illustration) to generate focused, context-aware summaries.

Prerequisites:
    - Enrichment must be complete (enriched/enriched_metadata.json exists)
    - GEMINI_API_KEY environment variable set

Usage:
    python scripts/generate_summaries.py              # Full run
    python scripts/generate_summaries.py --limit 100  # Test with 100 segments
    python scripts/generate_summaries.py --resume     # Resume from checkpoint
    python scripts/generate_summaries.py --dry-run    # Show cost estimate only

Cost: ~$4 for 84K segments using Gemini 2.5 Flash-Lite
"""

import os
import json
import time
import argparse
from pathlib import Path
from datetime import datetime

import numpy as np
from google.cloud import storage
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

# =============================================================================
# CONFIGURATION
# =============================================================================

# Paths
SCRIPT_DIR = Path(__file__).parent
CACHE_DIR = SCRIPT_DIR.parent / "cache"
ENRICHED_DIR = SCRIPT_DIR.parent / "enriched"
OUTPUT_DIR = SCRIPT_DIR.parent / "summaries"

# Input files
ENRICHED_METADATA_FILE = ENRICHED_DIR / "enriched_metadata.json"
NPZ_FILE = CACHE_DIR / "embeddings_windowed.npz"

# Output files
SUMMARIES_FILE = OUTPUT_DIR / "segment_summaries.json"
PROGRESS_FILE = OUTPUT_DIR / "summary_progress.json"

# GCS fallback
BUCKET_NAME = "hagin-audio-archive"
VECTORS_PREFIX = "vectors/"

# Model settings
MODEL_NAME = "gemini-2.5-flash-lite"  # Cheapest: $0.10/1M input, $0.40/1M output
MAX_RETRIES = 3
RETRY_DELAY = 5
RATE_LIMIT_DELAY = 0.3  # Faster than enrichment since simpler task

# =============================================================================
# SUMMARY PROMPTS (Context-Aware)
# =============================================================================

# For teaching segments (is_illustration=False)
TEACHING_PROMPT = """Summarize this sermon teaching in 1-2 sentences (max 30 words).

KNOWN CONTEXT:
- Topics: {topics}
- Scripture: {scripture}

TRANSCRIPT:
"{text}"

Write a direct doctrinal statement. {scripture_instruction}
No "In this segment..." or "The speaker discusses...". Just state the teaching.

SUMMARY:"""

# For illustration/story segments (is_illustration=True)
ILLUSTRATION_PROMPT = """Summarize this sermon story/testimony in 1-2 sentences (max 30 words).

KNOWN CONTEXT:
- Topics: {topics}
- Scripture: {scripture}

TRANSCRIPT:
"{text}"

Capture WHO, WHAT happened, and the LESSON. Start with action, not "Hagin tells..."
{scripture_instruction}

SUMMARY:"""

# For low-confidence segments
LOW_CONFIDENCE_PROMPT = """Summarize this sermon segment in 1-2 sentences (max 30 words).

TRANSCRIPT:
"{text}"

Write a clear, direct summary of the main point. No preamble.

SUMMARY:"""


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def setup_directories():
    """Create necessary directories."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def download_npz_if_needed():
    """Download NPZ from GCS if not cached locally."""
    if NPZ_FILE.exists():
        return NPZ_FILE

    print(f"Downloading NPZ from GCS...")
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    for filename in ["embeddings_windowed.npz", "embeddings.npz"]:
        blob = bucket.blob(f"{VECTORS_PREFIX}{filename}")
        if blob.exists():
            local_path = CACHE_DIR / filename
            blob.download_to_filename(str(local_path))
            print(f"Downloaded: {filename}")
            return local_path

    raise FileNotFoundError("NPZ not found in GCS")


def load_enriched_metadata() -> dict:
    """Load the enrichment data."""
    if not ENRICHED_METADATA_FILE.exists():
        raise FileNotFoundError(
            f"Enriched metadata not found at {ENRICHED_METADATA_FILE}\n"
            "Run enrichment first: python scripts/enrich_segments.py"
        )

    print(f"Loading enriched metadata from {ENRICHED_METADATA_FILE}...")
    with open(ENRICHED_METADATA_FILE, 'r') as f:
        data = json.load(f)
    print(f"Loaded {len(data):,} enriched segments")
    return data


def load_transcripts(npz_path: Path) -> dict:
    """Load transcripts from NPZ file, indexed by segment ID."""
    print(f"Loading transcripts from {npz_path}...")
    data = np.load(npz_path, allow_pickle=True)

    transcripts = {}
    ids = data['ids']
    texts = data['texts']

    for i in range(len(ids)):
        transcripts[str(ids[i])] = str(texts[i])

    print(f"Loaded {len(transcripts):,} transcripts")
    return transcripts


def load_progress() -> dict:
    """Load progress from previous run."""
    if PROGRESS_FILE.exists():
        with open(PROGRESS_FILE, 'r') as f:
            return json.load(f)
    return {"processed_ids": [], "summaries": {}}


def save_progress(progress: dict):
    """Save current progress."""
    with open(PROGRESS_FILE, 'w') as f:
        json.dump(progress, f)


def save_summaries(summaries: dict):
    """Save summaries to JSON."""
    with open(SUMMARIES_FILE, 'w', encoding='utf-8') as f:
        json.dump(summaries, f, ensure_ascii=False, indent=2)
    print(f"Saved {len(summaries):,} summaries to {SUMMARIES_FILE}")


def build_prompt(enrichment: dict, transcript: str) -> str:
    """Build the appropriate prompt based on enrichment data."""
    topics = enrichment.get("topics", [])
    scripture_refs = enrichment.get("scripture_refs", [])
    is_illustration = enrichment.get("is_illustration", False)
    confidence = enrichment.get("confidence", 5)

    # Format context
    topics_str = ", ".join(topics) if topics else "general teaching"
    scripture_str = ", ".join(scripture_refs) if scripture_refs else "none mentioned"

    # Scripture instruction
    if scripture_refs:
        scripture_instruction = f"Reference {scripture_refs[0]} if central to the point."
    else:
        scripture_instruction = ""

    # Choose prompt based on segment type
    if confidence < 5:
        # Low confidence - use simpler prompt
        return LOW_CONFIDENCE_PROMPT.format(text=transcript[:2500])
    elif is_illustration:
        # Story/testimony
        return ILLUSTRATION_PROMPT.format(
            topics=topics_str,
            scripture=scripture_str,
            text=transcript[:2500],
            scripture_instruction=scripture_instruction
        )
    else:
        # Teaching/doctrine
        return TEACHING_PROMPT.format(
            topics=topics_str,
            scripture=scripture_str,
            text=transcript[:2500],
            scripture_instruction=scripture_instruction
        )


def generate_summary(model, prompt: str) -> dict:
    """Generate a summary using the LLM."""
    for attempt in range(MAX_RETRIES):
        try:
            response = model.generate_content(prompt)
            summary = response.text.strip()

            # Clean up common issues
            summary = summary.strip('"\'')

            # Remove common preambles if they snuck in
            bad_starts = [
                "In this segment,",
                "The speaker",
                "Hagin teaches",
                "Hagin explains",
                "This segment",
            ]
            for bad in bad_starts:
                if summary.startswith(bad):
                    summary = summary[len(bad):].strip()
                    if summary.startswith(","):
                        summary = summary[1:].strip()

            # Capitalize first letter
            if summary:
                summary = summary[0].upper() + summary[1:]

            return {
                "success": True,
                "summary": summary,
            }

        except Exception as e:
            if "429" in str(e) or "quota" in str(e).lower():
                wait_time = RETRY_DELAY * (attempt + 1) * 2
                print(f"  Rate limited, waiting {wait_time}s...")
                time.sleep(wait_time)
                continue
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue
            return {
                "success": False,
                "summary": "",
                "error": str(e),
            }

    return {
        "success": False,
        "summary": "",
        "error": "Max retries exceeded",
    }


def estimate_cost(num_segments: int) -> dict:
    """Estimate API cost."""
    # Simpler prompts than enrichment
    input_tokens = num_segments * 350  # ~300 transcript + ~50 prompt
    output_tokens = num_segments * 40  # ~30 words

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
# MAIN SUMMARY GENERATION
# =============================================================================

def run_summary_generation(
    enriched_data: dict,
    transcripts: dict,
    resume: bool = False,
    limit: int = None
):
    """Generate summaries for all segments."""

    # Load progress if resuming
    if resume:
        progress = load_progress()
        processed_ids = set(progress.get("processed_ids", []))
        summaries = progress.get("summaries", {})
        print(f"Resuming: {len(processed_ids):,} already processed")
    else:
        processed_ids = set()
        summaries = {}

    # Get segment IDs to process
    all_ids = list(enriched_data.keys())
    ids_to_process = [id for id in all_ids if id not in processed_ids]

    # Apply limit
    if limit:
        ids_to_process = ids_to_process[:limit]

    if not ids_to_process:
        print("No segments to process!")
        return summaries

    # Cost estimate
    cost = estimate_cost(len(ids_to_process))
    print(f"\nCost Estimate for {len(ids_to_process):,} segments:")
    print(f"  Input:  ${cost['input_cost']:.2f}")
    print(f"  Output: ${cost['output_cost']:.2f}")
    print(f"  Total:  ${cost['total_cost']:.2f}")

    # Confirm for large runs
    if len(ids_to_process) > 100 and not resume:
        response = input(f"\nProceed with {len(ids_to_process):,} segments? [y/N]: ")
        if response.lower() != 'y':
            print("Aborted.")
            return summaries

    # Initialize model
    print(f"\nInitializing {MODEL_NAME}...")
    model = genai.GenerativeModel(MODEL_NAME)

    # Process segments
    start_time = time.time()
    save_interval = 100
    success_count = 0
    fail_count = 0

    print(f"\nGenerating summaries for {len(ids_to_process):,} segments...")
    print("-" * 60)

    for i, seg_id in enumerate(ids_to_process):
        # Progress
        if (i + 1) % 20 == 0 or i == 0:
            elapsed = time.time() - start_time
            rate = (i + 1) / elapsed if elapsed > 0 else 0
            eta = (len(ids_to_process) - i - 1) / rate if rate > 0 else 0
            print(f"[{i+1:,}/{len(ids_to_process):,}] "
                  f"Rate: {rate:.1f}/s | ETA: {eta/60:.1f}m | "
                  f"Success: {success_count} | Fail: {fail_count}")

        # Get data
        enrichment = enriched_data.get(seg_id, {})
        transcript = transcripts.get(seg_id, "")

        if not transcript:
            fail_count += 1
            continue

        # Build prompt using enrichment context
        prompt = build_prompt(enrichment, transcript)

        # Generate summary
        result = generate_summary(model, prompt)

        if result["success"]:
            summaries[seg_id] = {
                "summary": result["summary"],
                "topics": enrichment.get("topics", []),
                "is_illustration": enrichment.get("is_illustration", False),
            }
            success_count += 1
        else:
            summaries[seg_id] = {
                "summary": "",
                "error": result.get("error", "Unknown error"),
            }
            fail_count += 1

        processed_ids.add(seg_id)

        # Save progress
        if (i + 1) % save_interval == 0:
            progress = {
                "processed_ids": list(processed_ids),
                "summaries": summaries,
                "last_updated": datetime.now().isoformat(),
            }
            save_progress(progress)
            print(f"  [Checkpoint saved]")

        # Rate limiting
        time.sleep(RATE_LIMIT_DELAY)

    # Final save
    elapsed = time.time() - start_time

    progress = {
        "processed_ids": list(processed_ids),
        "summaries": summaries,
        "completed": True,
        "completed_at": datetime.now().isoformat(),
    }
    save_progress(progress)
    save_summaries(summaries)

    # Summary
    print("\n" + "=" * 60)
    print("SUMMARY GENERATION COMPLETE")
    print("=" * 60)
    print(f"Total processed: {len(ids_to_process):,}")
    print(f"Successful:      {success_count:,} ({100*success_count/len(ids_to_process):.1f}%)")
    print(f"Failed:          {fail_count:,}")
    print(f"Time elapsed:    {elapsed/60:.1f} minutes")
    print(f"Rate:            {len(ids_to_process)/elapsed:.1f} segments/second")
    print(f"\nOutput saved to: {SUMMARIES_FILE}")
    print("=" * 60)

    # Show some examples
    print("\nSample Summaries:")
    print("-" * 60)
    sample_ids = list(summaries.keys())[:5]
    for seg_id in sample_ids:
        data = summaries[seg_id]
        if data.get("summary"):
            topics = ", ".join(data.get("topics", []))
            print(f"\n[{topics}] {'📖 ' if data.get('is_illustration') else ''}")
            print(f"  {data['summary']}")

    return summaries


# =============================================================================
# MAIN
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="Generate summaries using enrichment data")
    parser.add_argument("--resume", action="store_true", help="Resume from checkpoint")
    parser.add_argument("--limit", type=int, help="Process only first N segments")
    parser.add_argument("--dry-run", action="store_true", help="Show cost estimate only")
    args = parser.parse_args()

    # Check API key
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("ERROR: GEMINI_API_KEY not set")
        return

    genai.configure(api_key=api_key)

    print("=" * 60)
    print("SUMMARY GENERATION (Using Enrichment Data)")
    print(f"Model: {MODEL_NAME}")
    print("=" * 60)

    # Setup
    setup_directories()

    # Load enriched metadata
    try:
        enriched_data = load_enriched_metadata()
    except FileNotFoundError as e:
        print(f"ERROR: {e}")
        return

    # Load transcripts
    try:
        npz_path = download_npz_if_needed()
        transcripts = load_transcripts(npz_path)
    except Exception as e:
        print(f"ERROR loading transcripts: {e}")
        return

    # Dry run
    if args.dry_run:
        cost = estimate_cost(len(enriched_data))
        print(f"\nDry run - Cost estimate for {len(enriched_data):,} segments:")
        print(f"  Input:  ${cost['input_cost']:.2f}")
        print(f"  Output: ${cost['output_cost']:.2f}")
        print(f"  TOTAL:  ${cost['total_cost']:.2f}")
        return

    # Run generation
    run_summary_generation(
        enriched_data,
        transcripts,
        resume=args.resume,
        limit=args.limit
    )


if __name__ == "__main__":
    main()
