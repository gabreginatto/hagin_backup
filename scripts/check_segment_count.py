#!/usr/bin/env python3
"""Quick script to check actual segment count from GCS."""

import numpy as np
from pathlib import Path
from google.cloud import storage

BUCKET_NAME = "hagin-audio-archive"
LOCAL_CACHE = Path(__file__).parent.parent / "cache"
LOCAL_NPZ = LOCAL_CACHE / "embeddings_windowed.npz"


def main():
    # Try local first
    if LOCAL_NPZ.exists():
        print(f"Loading from local cache: {LOCAL_NPZ}")
        data = np.load(LOCAL_NPZ, allow_pickle=True)
    else:
        # Download from GCS
        print(f"Downloading from gs://{BUCKET_NAME}/vectors/embeddings_windowed.npz...")
        LOCAL_CACHE.mkdir(parents=True, exist_ok=True)

        client = storage.Client()
        bucket = client.bucket(BUCKET_NAME)

        # Try windowed first, then regular
        for filename in ["embeddings_windowed.npz", "embeddings.npz"]:
            blob = bucket.blob(f"vectors/{filename}")
            if blob.exists():
                blob.download_to_filename(str(LOCAL_CACHE / filename))
                print(f"Downloaded: {filename}")
                data = np.load(LOCAL_CACHE / filename, allow_pickle=True)
                break
        else:
            print("ERROR: No NPZ file found in GCS")
            return

    # Print stats
    print("\n" + "=" * 50)
    print("SEGMENT COUNT ANALYSIS")
    print("=" * 50)

    print(f"\nArrays in NPZ file:")
    for key in data.files:
        arr = data[key]
        print(f"  {key}: {arr.shape}")

    total_segments = len(data['texts'])
    print(f"\n>>> TOTAL SEGMENTS: {total_segments:,} <<<")

    # Estimate hours
    # With 90s windows and 45s step, each segment represents 45s of unique audio
    unique_seconds = total_segments * 45
    hours = unique_seconds / 3600
    print(f"\nEstimated audio hours: ~{hours:,.0f} hours")
    print(f"  (based on 90s windows with 50% overlap)")

    # Sample some texts to show typical length
    texts = data['texts']
    sample_lengths = [len(str(texts[i])) for i in range(min(100, len(texts)))]
    avg_chars = sum(sample_lengths) / len(sample_lengths)
    avg_words = avg_chars / 5  # rough estimate

    print(f"\nAverage text per segment: ~{avg_words:.0f} words ({avg_chars:.0f} chars)")

    # Cost estimate
    total_words = total_segments * avg_words
    total_tokens = total_words * 1.3

    print(f"\nTotal estimated content:")
    print(f"  Words: ~{total_words/1_000_000:.1f}M")
    print(f"  Tokens: ~{total_tokens/1_000_000:.1f}M")

    print("\n" + "=" * 50)
    print("ENRICHMENT COST ESTIMATE (Gemini 1.5 Flash-8B)")
    print("=" * 50)
    input_cost = (total_tokens / 1_000_000) * 0.0375
    output_tokens = total_segments * 50  # ~50 tokens per JSON response
    output_cost = (output_tokens / 1_000_000) * 0.15
    total_cost = input_cost + output_cost

    print(f"  Input cost:  ${input_cost:.2f}")
    print(f"  Output cost: ${output_cost:.2f}")
    print(f"  TOTAL:       ${total_cost:.2f}")
    print("=" * 50)


if __name__ == "__main__":
    main()
