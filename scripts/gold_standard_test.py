#!/usr/bin/env python3
"""
Gold Standard Test: Compare cheap vs expensive models for metadata extraction.

This script:
1. Takes 20 random sermon segments
2. Runs them through Gemini 1.5 Flash-8B (cheap: ~$0.001)
3. Runs them through Gemini 2.0 Pro (expensive: ~$0.05)
4. Outputs results to CSV for comparison

If the cheap model gets 19/20 right, you just saved hundreds of dollars.

Usage:
    export GEMINI_API_KEY="your-key"
    python scripts/gold_standard_test.py
"""

import os
import json
import random
import csv
import time
from pathlib import Path
from datetime import datetime

import numpy as np
from google.cloud import storage
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

# Config
BUCKET_NAME = "hagin-audio-archive"
VECTORS_PREFIX = "vectors/"
NPZ_FILENAME = "embeddings_windowed.npz"
LOCAL_CACHE = Path(__file__).parent.parent / "cache"
LOCAL_NPZ = LOCAL_CACHE / NPZ_FILENAME
SAMPLE_SIZE = 20
OUTPUT_DIR = Path(__file__).parent.parent / "results"

# Models to compare
CHEAP_MODEL = "gemini-1.5-flash-8b"  # ~$0.0375/1M input tokens
EXPENSIVE_MODEL = "gemini-2.0-flash"  # ~$0.10/1M input tokens (using flash as proxy for pro pricing comparison)

# The extraction prompt (same for both models)
EXTRACTION_PROMPT = """Analyze this sermon transcript segment and extract the following metadata.

SEGMENT TEXT:
"{text}"

Extract and return a JSON object with these fields:
1. "scripture_refs": Array of Bible references mentioned (e.g., ["John 3:16", "Romans 8:28"]). Empty array if none.
2. "topics": Array of 1-3 main topics from this list: ["faith", "healing", "prayer", "finances", "authority", "salvation", "holy_spirit", "love", "wisdom", "prosperity", "confession", "spiritual_warfare", "obedience", "grace"]. Pick the most relevant.
3. "is_illustration": Boolean - true if this segment contains a personal story, anecdote, or illustrative example.
4. "confidence": Your confidence in this extraction from 1-10.

Return ONLY valid JSON, no markdown formatting."""


def download_npz_from_gcs():
    """Download NPZ file from GCS if not cached locally."""
    LOCAL_CACHE.mkdir(parents=True, exist_ok=True)

    if LOCAL_NPZ.exists():
        print(f"Using cached NPZ: {LOCAL_NPZ}")
        return LOCAL_NPZ

    print(f"Downloading from gs://{BUCKET_NAME}/{VECTORS_PREFIX}{NPZ_FILENAME}...")
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)
    blob = bucket.blob(f"{VECTORS_PREFIX}{NPZ_FILENAME}")

    if not blob.exists():
        # Try alternative path
        alt_path = f"{VECTORS_PREFIX}embeddings.npz"
        blob = bucket.blob(alt_path)
        if not blob.exists():
            raise FileNotFoundError(f"NPZ not found in GCS at {VECTORS_PREFIX}")

    blob.download_to_filename(str(LOCAL_NPZ))
    print(f"Downloaded to {LOCAL_NPZ}")
    return LOCAL_NPZ


def load_random_segments(npz_path: Path, n: int = 20) -> list[dict]:
    """Load N random segments from the NPZ file."""
    print(f"Loading segments from {npz_path}...")
    data = np.load(npz_path, allow_pickle=True)

    # Get array lengths
    texts = data['texts']
    total = len(texts)
    print(f"Total segments available: {total}")

    # Random sample
    indices = random.sample(range(total), min(n, total))

    segments = []
    for idx in indices:
        segments.append({
            "index": idx,
            "text": str(texts[idx]),
            "file": str(data['filenames'][idx]) if 'filenames' in data else "unknown",
            "series": str(data['series_names'][idx]) if 'series_names' in data else "unknown",
        })

    return segments


def extract_with_model(model_name: str, text: str) -> dict:
    """Run extraction with a specific model."""
    model = genai.GenerativeModel(model_name)
    prompt = EXTRACTION_PROMPT.format(text=text[:2000])  # Limit text length

    try:
        response = model.generate_content(prompt)
        result_text = response.text.strip()

        # Clean up markdown if present
        if result_text.startswith("```"):
            result_text = result_text.split("```")[1]
            if result_text.startswith("json"):
                result_text = result_text[4:]
        result_text = result_text.strip()

        # Parse JSON
        result = json.loads(result_text)
        return {
            "success": True,
            "scripture_refs": result.get("scripture_refs", []),
            "topics": result.get("topics", []),
            "is_illustration": result.get("is_illustration", False),
            "confidence": result.get("confidence", 0),
            "raw": result_text
        }
    except json.JSONDecodeError as e:
        return {
            "success": False,
            "error": f"JSON parse error: {e}",
            "raw": result_text if 'result_text' in dir() else ""
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "raw": ""
        }


def run_comparison(segments: list[dict]) -> list[dict]:
    """Run both models on all segments and compare."""
    results = []

    for i, seg in enumerate(segments, 1):
        print(f"\n[{i}/{len(segments)}] Processing segment {seg['index']}...")
        print(f"  Text preview: {seg['text'][:100]}...")

        # Run cheap model
        print(f"  Running {CHEAP_MODEL}...")
        start = time.time()
        cheap_result = extract_with_model(CHEAP_MODEL, seg['text'])
        cheap_time = time.time() - start
        print(f"    Done in {cheap_time:.2f}s")

        # Small delay to avoid rate limiting
        time.sleep(0.5)

        # Run expensive model
        print(f"  Running {EXPENSIVE_MODEL}...")
        start = time.time()
        expensive_result = extract_with_model(EXPENSIVE_MODEL, seg['text'])
        expensive_time = time.time() - start
        print(f"    Done in {expensive_time:.2f}s")

        # Compare results
        match_scripture = set(cheap_result.get("scripture_refs", [])) == set(expensive_result.get("scripture_refs", []))
        match_topics = set(cheap_result.get("topics", [])) == set(expensive_result.get("topics", []))
        match_illustration = cheap_result.get("is_illustration") == expensive_result.get("is_illustration")

        results.append({
            "segment_index": seg['index'],
            "file": seg['file'],
            "series": seg['series'],
            "text_preview": seg['text'][:200],

            # Cheap model results
            "cheap_scripture": ", ".join(cheap_result.get("scripture_refs", [])),
            "cheap_topics": ", ".join(cheap_result.get("topics", [])),
            "cheap_illustration": cheap_result.get("is_illustration", ""),
            "cheap_confidence": cheap_result.get("confidence", ""),
            "cheap_success": cheap_result.get("success", False),
            "cheap_time": round(cheap_time, 2),

            # Expensive model results
            "expensive_scripture": ", ".join(expensive_result.get("scripture_refs", [])),
            "expensive_topics": ", ".join(expensive_result.get("topics", [])),
            "expensive_illustration": expensive_result.get("is_illustration", ""),
            "expensive_confidence": expensive_result.get("confidence", ""),
            "expensive_success": expensive_result.get("success", False),
            "expensive_time": round(expensive_time, 2),

            # Comparison
            "match_scripture": match_scripture,
            "match_topics": match_topics,
            "match_illustration": match_illustration,
            "full_match": match_scripture and match_topics and match_illustration,
        })

        # Progress indicator
        if results[-1]["full_match"]:
            print(f"  ✓ MATCH")
        else:
            print(f"  ✗ MISMATCH - scripture:{match_scripture}, topics:{match_topics}, illustration:{match_illustration}")

        # Rate limiting between segments
        time.sleep(1)

    return results


def save_results(results: list[dict], output_path: Path):
    """Save results to CSV."""
    output_path.parent.mkdir(parents=True, exist_ok=True)

    fieldnames = [
        "segment_index", "file", "series", "text_preview",
        "cheap_scripture", "cheap_topics", "cheap_illustration", "cheap_confidence", "cheap_success", "cheap_time",
        "expensive_scripture", "expensive_topics", "expensive_illustration", "expensive_confidence", "expensive_success", "expensive_time",
        "match_scripture", "match_topics", "match_illustration", "full_match"
    ]

    with open(output_path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)

    print(f"\nResults saved to: {output_path}")


def print_summary(results: list[dict]):
    """Print a summary of the comparison."""
    total = len(results)
    full_matches = sum(1 for r in results if r["full_match"])
    scripture_matches = sum(1 for r in results if r["match_scripture"])
    topic_matches = sum(1 for r in results if r["match_topics"])
    illustration_matches = sum(1 for r in results if r["match_illustration"])

    cheap_success = sum(1 for r in results if r["cheap_success"])
    expensive_success = sum(1 for r in results if r["expensive_success"])

    avg_cheap_time = sum(r["cheap_time"] for r in results) / total
    avg_expensive_time = sum(r["expensive_time"] for r in results) / total

    print("\n" + "=" * 60)
    print("GOLD STANDARD TEST RESULTS")
    print("=" * 60)
    print(f"\nModels compared:")
    print(f"  CHEAP:     {CHEAP_MODEL}")
    print(f"  EXPENSIVE: {EXPENSIVE_MODEL}")
    print(f"\nSample size: {total} segments")
    print(f"\nSuccess rate:")
    print(f"  Cheap model:     {cheap_success}/{total} ({100*cheap_success/total:.0f}%)")
    print(f"  Expensive model: {expensive_success}/{total} ({100*expensive_success/total:.0f}%)")
    print(f"\nAgreement rate (cheap vs expensive):")
    print(f"  Scripture refs:  {scripture_matches}/{total} ({100*scripture_matches/total:.0f}%)")
    print(f"  Topics:          {topic_matches}/{total} ({100*topic_matches/total:.0f}%)")
    print(f"  Illustrations:   {illustration_matches}/{total} ({100*illustration_matches/total:.0f}%)")
    print(f"  FULL MATCH:      {full_matches}/{total} ({100*full_matches/total:.0f}%)")
    print(f"\nAverage response time:")
    print(f"  Cheap model:     {avg_cheap_time:.2f}s")
    print(f"  Expensive model: {avg_expensive_time:.2f}s")
    print("\n" + "=" * 60)

    if full_matches >= 18:  # 90%+ match
        print("✓ RECOMMENDATION: Use the CHEAP model! Results are nearly identical.")
        print(f"  Estimated savings: $100+ on 874K segments")
    elif full_matches >= 15:  # 75%+ match
        print("⚠ RECOMMENDATION: Cheap model is decent but has some differences.")
        print("  Review the CSV to see if the differences matter for your use case.")
    else:
        print("✗ RECOMMENDATION: Consider using the expensive model.")
        print("  The cheap model shows significant differences in extraction quality.")

    print("=" * 60)


def main():
    # Check API key
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("ERROR: GEMINI_API_KEY environment variable not set")
        print("  export GEMINI_API_KEY='your-key-here'")
        return

    genai.configure(api_key=api_key)

    print("=" * 60)
    print("GOLD STANDARD TEST")
    print("Comparing cheap vs expensive models for metadata extraction")
    print("=" * 60)

    # Download/load NPZ
    try:
        npz_path = download_npz_from_gcs()
    except Exception as e:
        print(f"ERROR loading NPZ: {e}")
        return

    # Load random segments
    segments = load_random_segments(npz_path, SAMPLE_SIZE)
    print(f"Selected {len(segments)} random segments for testing")

    # Run comparison
    print("\nStarting model comparison...")
    results = run_comparison(segments)

    # Save results
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    output_path = OUTPUT_DIR / f"gold_standard_results_{timestamp}.csv"
    save_results(results, output_path)

    # Print summary
    print_summary(results)


if __name__ == "__main__":
    main()
