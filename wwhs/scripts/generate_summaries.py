#!/usr/bin/env python3
"""
Generate "Netflix-Style" hooks for sermon segments using deep enrichment data.

FEATURES:
- Model: Gemini 2.5 Flash Lite (Ultra-fast, low cost).
- Context: Uses 'parent_topics', 'specific_condition_ids', AND 'scripture_refs'.
- Style: Enforces direct, punchy writing (no "In this clip...").

Prerequisites:
    - Enrichment must be complete (enriched/enriched_metadata_final.json exists)
    - GEMINI_API_KEY environment variable set

Usage:
    python scripts/generate_summaries.py              # Full run
    python scripts/generate_summaries.py --limit 100  # Test with 100 segments
    python scripts/generate_summaries.py --resume     # Resume from checkpoint
    python scripts/generate_summaries.py --dry-run    # Show cost estimate only

Cost: ~$6.65 for 89K segments using Gemini 2.5 Flash-Lite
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
PROJECT_DIR = SCRIPT_DIR.parent
CACHE_DIR = PROJECT_DIR / "cache"
ENRICHED_DIR = PROJECT_DIR / "enriched"
OUTPUT_DIR = PROJECT_DIR / "summaries"

# Input files - use enriched_metadata_final.json with all stamps
ENRICHED_METADATA_FILE = ENRICHED_DIR / "enriched_metadata_final.json"
NPZ_FILE = PROJECT_DIR / "backend" / "data" / "embeddings_windowed.npz"  # Has texts, ids, etc.

# Output files
SUMMARIES_FILE = OUTPUT_DIR / "segment_summaries.json"
PROGRESS_FILE = OUTPUT_DIR / "summary_progress.json"

# GCS fallback
BUCKET_NAME = "hagin-audio-archive"
VECTORS_PREFIX = "vectors/"

# Model settings
MODEL_NAME = "gemini-2.5-flash-lite"  # $0.075/1M input, $0.30/1M output
MAX_RETRIES = 3
RETRY_DELAY = 2
RATE_LIMIT_DELAY = 0.05  # Fast for Flash Lite

# =============================================================================
# SUMMARY PROMPTS (Context-Aware)
# =============================================================================

# For teaching segments (is_illustration=False)
TEACHING_PROMPT = """You are an editor for a sermon app.
CONTEXT:
- Main Topic: {parent_topic}
- Specific Tags: {specific_topics}
- Scripture Reference: {scripture}

TRANSCRIPT:
"{text}"

TASK:
Write a 2-3 sentence summary (45-50 words).
- State the specific spiritual principle or doctrine being taught.
- Connect to the scripture if relevant.
- Include practical application if mentioned.
- DO NOT start with "In this clip", "Hagin says", or "The speaker". Start directly with the teaching.

Example: "Faith operates by speaking God's Word over your situation, not by begging God in prayer. Mark 11:23 reveals that whatever you say and believe in your heart will come to pass. The key is aligning your confession with Scripture and refusing to waver."

SUMMARY:"""

# For illustration/story segments (is_illustration=True)
ILLUSTRATION_PROMPT = """You are an editor for a sermon app.
CONTEXT:
- Specific Condition: {condition_name}
- Scripture Used: {scripture}

TRANSCRIPT:
"{text}"

TASK:
Write a 2-3 sentence summary of this testimony (45-50 words).
- Explicitly mention the condition (e.g. "{condition_name}") and the outcome.
- If the person stood on a specific verse (like {scripture}), mention it.
- Include key details that make the story compelling.
- NO padding words like "In this clip" or "The speaker shares".

Example: "A woman diagnosed with terminal cancer stood on 1 Peter 2:24 and refused to accept the doctor's report. After weeks of confessing God's Word, she was completely healed and the cancer disappeared."

SUMMARY:"""

# For low-confidence segments
LOW_CONFIDENCE_PROMPT = """Summarize this sermon segment in 2-3 sentences (45-50 words).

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
            "Run enrichment first or ensure enriched_metadata_final.json exists"
        )

    print(f"Loading enriched metadata from {ENRICHED_METADATA_FILE}...")
    with open(ENRICHED_METADATA_FILE, 'r') as f:
        raw_data = json.load(f)

    # Handle list vs dict format
    if isinstance(raw_data, list):
        data = {item.get('id', item.get('segment_id', f'w_{i}')): item for i, item in enumerate(raw_data)}
    else:
        data = raw_data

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


def format_condition_name(condition_id: str) -> str:
    """Turns 'heart_condition' into 'Heart Condition'."""
    if not condition_id:
        return "the situation"
    return condition_id.replace("_", " ").title()


def get_best_scripture_string(enrichment: dict) -> str:
    """
    Get the most readable scripture reference.
    Priority:
    1. 'scripture_refs' (Raw text like 'Mark 11:23')
    2. 'scripture_ids' (Normalized IDs like 'Mark_11')
    """
    # Try raw references first (best for LLM context)
    raw_refs = enrichment.get("scripture_refs", [])
    if raw_refs and isinstance(raw_refs, list) and len(raw_refs) > 0:
        return raw_refs[0]
    if raw_refs and isinstance(raw_refs, str):
        return raw_refs

    # Fallback to standardized IDs (e.g. Mark_11)
    ids = enrichment.get("scripture_ids", [])
    if ids and len(ids) > 0:
        # Convert Mark_11 to "Mark 11" for readability
        parts = ids[0].split("_")
        if len(parts) == 2:
            return f"{parts[0]} {parts[1]}"
        return ids[0]

    return "None"


def build_prompt(enrichment: dict, transcript: str) -> str:
    """Build the appropriate prompt based on enrichment data."""
    # Get parent topics (from enrichment pipeline)
    parent_topics = enrichment.get("parent_topics", [])
    parent_topic_str = parent_topics[0] if parent_topics else "General Teaching"

    # Get specific topics for tags
    specific_topics = enrichment.get("topics", enrichment.get("specific_topics", []))
    specific_topic_str = ", ".join(specific_topics[:3]) if specific_topics else ""

    # Get scripture (using the new helper)
    scripture_str = get_best_scripture_string(enrichment)

    # Get conditions for testimonies
    is_illustration = enrichment.get("is_illustration", False)
    condition_ids = enrichment.get("specific_condition_ids", [])
    confidence = enrichment.get("confidence", 5)

    # Clean transcript (limit to 2500 chars)
    text_snippet = transcript[:2500]

    # Choose prompt based on segment type
    if confidence < 3:
        # Very low confidence - use simpler prompt
        return LOW_CONFIDENCE_PROMPT.format(text=text_snippet)
    elif is_illustration:
        # Story/testimony - use condition-focused prompt
        if condition_ids:
            cond_name = format_condition_name(condition_ids[0])
        else:
            cond_name = "a difficult situation"

        return ILLUSTRATION_PROMPT.format(
            condition_name=cond_name,
            scripture=scripture_str,
            text=text_snippet
        )
    else:
        # Teaching/doctrine - use topic-focused prompt
        return TEACHING_PROMPT.format(
            parent_topic=parent_topic_str,
            specific_topics=specific_topic_str,
            scripture=scripture_str,
            text=text_snippet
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
    """Estimate API cost for Gemini 2.5 Flash Lite."""
    # 160 tokens prompt + 625 tokens transcript (2500 chars / 4)
    input_tokens = num_segments * 785
    output_tokens = num_segments * 40  # ~25 words summary

    # Gemini 2.5 Flash Lite pricing
    input_cost = (input_tokens / 1_000_000) * 0.075
    output_cost = (output_tokens / 1_000_000) * 0.30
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

    # Confirm for large runs (skip if --yes flag or running on VM)
    if len(ids_to_process) > 1000 and not resume and os.isatty(0):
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
