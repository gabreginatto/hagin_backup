#!/bin/bash
# =============================================================================
# Startup Script for Summary Generation VM (Parallel)
# =============================================================================
# This runs on each VM at startup. Reads partition info from metadata,
# generates summaries for its segment range, uploads to GCS, then self-deletes.
# =============================================================================

exec > /var/log/summaries.log 2>&1
set -e

echo "========================================"
echo "SUMMARY GENERATION VM - STARTUP"
echo "Time: $(date)"
echo "========================================"

# Get metadata
VM_INDEX=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/vm-index" -H "Metadata-Flavor: Google")
START_IDX=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/start-idx" -H "Metadata-Flavor: Google")
END_IDX=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/end-idx" -H "Metadata-Flavor: Google")
BUCKET=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/bucket" -H "Metadata-Flavor: Google")
GEMINI_API_KEY=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/gemini-api-key" -H "Metadata-Flavor: Google")

echo "VM Index: $VM_INDEX"
echo "Segment range: $START_IDX - $END_IDX"
echo "Bucket: $BUCKET"
echo ""

# Export API key
export GEMINI_API_KEY="$GEMINI_API_KEY"

# Install dependencies
echo "Installing dependencies..."
apt-get update -qq
apt-get install -y -qq python3-pip python3-dev

pip3 install --quiet numpy google-generativeai google-cloud-storage

echo "Dependencies installed."
echo ""

# Create working directory
WORK_DIR="/opt/summaries"
mkdir -p $WORK_DIR
cd $WORK_DIR

# Download required files from GCS
echo "Downloading data from GCS..."
gsutil cp "gs://${BUCKET}/vectors/embeddings_windowed.npz" embeddings_windowed.npz
gsutil cp "gs://${BUCKET}/enriched/enriched_metadata.json" enriched_metadata.json
echo "Downloaded: embeddings_windowed.npz, enriched_metadata.json"
echo ""

# Create the summary generation script
cat > generate_summaries_partition.py << 'PYTHON_SCRIPT'
#!/usr/bin/env python3
"""
Generate summaries for a partition of segments.
Reads START_IDX and END_IDX from environment.
"""
import os
import json
import time
from datetime import datetime

import numpy as np
import google.generativeai as genai
from google.cloud import storage

# Configuration
MODEL_NAME = "gemini-2.5-flash-lite"
RATE_LIMIT_DELAY = 0.3
MAX_RETRIES = 3
RETRY_DELAY = 5

VM_INDEX = int(os.environ.get("VM_INDEX", 0))
START_IDX = int(os.environ.get("START_IDX", 0))
END_IDX = int(os.environ.get("END_IDX", 0))
BUCKET = os.environ.get("BUCKET", "hagin-audio-archive")

# Prompts
TEACHING_PROMPT = """Summarize this sermon teaching in 1-2 sentences (max 30 words).

KNOWN CONTEXT:
- Topics: {topics}
- Scripture: {scripture}

TRANSCRIPT:
"{text}"

Write a direct doctrinal statement. {scripture_instruction}
No "In this segment..." or "The speaker discusses...". Just state the teaching.

SUMMARY:"""

ILLUSTRATION_PROMPT = """Summarize this sermon story/testimony in 1-2 sentences (max 30 words).

KNOWN CONTEXT:
- Topics: {topics}
- Scripture: {scripture}

TRANSCRIPT:
"{text}"

Capture WHO, WHAT happened, and the LESSON. Start with action, not "Hagin tells..."
{scripture_instruction}

SUMMARY:"""

LOW_CONFIDENCE_PROMPT = """Summarize this sermon segment in 1-2 sentences (max 30 words).

TRANSCRIPT:
"{text}"

Write a clear, direct summary of the main point. No preamble.

SUMMARY:"""


def log(msg):
    """Print with timestamp."""
    ts = datetime.now().strftime("%H:%M:%S")
    print(f"{ts} | VM{VM_INDEX} | {msg}", flush=True)


def load_data():
    """Load transcripts and enrichment data."""
    log("Loading NPZ data...")
    npz = np.load("embeddings_windowed.npz", allow_pickle=True)

    ids = npz['ids']
    texts = npz['texts']

    transcripts = {}
    for i in range(len(ids)):
        transcripts[str(ids[i])] = str(texts[i])

    log(f"Loaded {len(transcripts):,} transcripts")

    log("Loading enrichment data...")
    with open("enriched_metadata.json", 'r') as f:
        enriched = json.load(f)
    log(f"Loaded {len(enriched):,} enrichment records")

    return transcripts, enriched


def build_prompt(enrichment: dict, transcript: str) -> str:
    """Build appropriate prompt based on enrichment data."""
    topics = enrichment.get("topics", [])
    scripture_refs = enrichment.get("scripture_refs", [])
    is_illustration = enrichment.get("is_illustration", False)
    confidence = enrichment.get("confidence", 5)

    topics_str = ", ".join(topics) if topics else "general teaching"
    scripture_str = ", ".join(scripture_refs) if scripture_refs else "none mentioned"

    if scripture_refs:
        scripture_instruction = f"Reference {scripture_refs[0]} if central to the point."
    else:
        scripture_instruction = ""

    if confidence < 5:
        return LOW_CONFIDENCE_PROMPT.format(text=transcript[:2500])
    elif is_illustration:
        return ILLUSTRATION_PROMPT.format(
            topics=topics_str,
            scripture=scripture_str,
            text=transcript[:2500],
            scripture_instruction=scripture_instruction
        )
    else:
        return TEACHING_PROMPT.format(
            topics=topics_str,
            scripture=scripture_str,
            text=transcript[:2500],
            scripture_instruction=scripture_instruction
        )


def generate_summary(model, prompt: str) -> dict:
    """Generate summary with retries."""
    for attempt in range(MAX_RETRIES):
        try:
            response = model.generate_content(prompt)
            summary = response.text.strip().strip('"\'')

            # Clean bad starts
            bad_starts = ["In this segment,", "The speaker", "Hagin teaches",
                         "Hagin explains", "This segment"]
            for bad in bad_starts:
                if summary.startswith(bad):
                    summary = summary[len(bad):].strip().lstrip(",").strip()

            if summary:
                summary = summary[0].upper() + summary[1:]

            return {"success": True, "summary": summary}

        except Exception as e:
            if "429" in str(e) or "quota" in str(e).lower():
                wait_time = RETRY_DELAY * (attempt + 1) * 2
                log(f"Rate limited, waiting {wait_time}s...")
                time.sleep(wait_time)
                continue
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue
            return {"success": False, "summary": "", "error": str(e)}

    return {"success": False, "summary": "", "error": "Max retries exceeded"}


def upload_results(summaries: dict, output_file: str):
    """Upload results to GCS."""
    # Save locally first
    with open(output_file, 'w') as f:
        json.dump(summaries, f, indent=2)

    # Upload to GCS
    client = storage.Client()
    bucket = client.bucket(BUCKET)
    blob = bucket.blob(f"summaries/{output_file}")
    blob.upload_from_filename(output_file)
    log(f"Uploaded {output_file} to gs://{BUCKET}/summaries/")


def main():
    log("=" * 60)
    log(f"SUMMARY GENERATION - PARTITION {VM_INDEX}")
    log(f"Segments: {START_IDX} to {END_IDX} ({END_IDX - START_IDX:,} total)")
    log("=" * 60)

    # Configure API
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        log("ERROR: GEMINI_API_KEY not set!")
        return
    genai.configure(api_key=api_key)

    # Load data
    transcripts, enriched = load_data()

    # Get segment IDs for this partition
    all_ids = sorted(enriched.keys(), key=lambda x: int(x.split('_')[1]))
    partition_ids = all_ids[START_IDX:END_IDX]

    log(f"Processing {len(partition_ids):,} segments")

    # Initialize model
    model = genai.GenerativeModel(MODEL_NAME)

    # Process segments
    summaries = {}
    start_time = time.time()
    success_count = 0
    fail_count = 0

    for i, seg_id in enumerate(partition_ids):
        # Progress every 50
        if i % 50 == 0:
            elapsed = time.time() - start_time
            rate = i / elapsed if elapsed > 0 else 0
            remaining = len(partition_ids) - i
            eta = remaining / rate if rate > 0 else 0
            log(f"[{i:,}/{len(partition_ids):,}] Rate: {rate:.1f}/s | ETA: {eta/60:.1f}m | OK: {success_count} | Fail: {fail_count}")

        enrichment = enriched.get(seg_id, {})
        transcript = transcripts.get(seg_id, "")

        if not transcript:
            fail_count += 1
            continue

        prompt = build_prompt(enrichment, transcript)
        result = generate_summary(model, prompt)

        if result["success"]:
            summaries[seg_id] = {
                "summary": result["summary"],
                "topics": enrichment.get("topics", []),
                "is_illustration": enrichment.get("is_illustration", False),
            }
            success_count += 1
        else:
            summaries[seg_id] = {"summary": "", "error": result.get("error", "Unknown")}
            fail_count += 1

        # Checkpoint every 500
        if (i + 1) % 500 == 0:
            upload_results(summaries, f"summaries_partition_{VM_INDEX}.json")
            log(f"[Checkpoint saved - {len(summaries)} summaries]")

        time.sleep(RATE_LIMIT_DELAY)

    # Final upload
    upload_results(summaries, f"summaries_partition_{VM_INDEX}.json")

    elapsed = time.time() - start_time
    log("=" * 60)
    log("PARTITION COMPLETE")
    log(f"Processed: {len(partition_ids):,}")
    log(f"Success: {success_count:,} | Failed: {fail_count:,}")
    log(f"Time: {elapsed/60:.1f} minutes")
    log(f"Rate: {len(partition_ids)/elapsed:.1f}/s")
    log("=" * 60)

    # Signal completion
    client = storage.Client()
    bucket = client.bucket(BUCKET)
    blob = bucket.blob(f"summaries/.done_partition_{VM_INDEX}")
    blob.upload_from_string(f"Completed at {datetime.now().isoformat()}")
    log(f"Marked partition {VM_INDEX} as complete")


if __name__ == "__main__":
    main()
PYTHON_SCRIPT

echo "Created summary generation script."
echo ""

# Run the script
echo "========================================"
echo "STARTING SUMMARY GENERATION"
echo "Time: $(date)"
echo "========================================"

export VM_INDEX="$VM_INDEX"
export START_IDX="$START_IDX"
export END_IDX="$END_IDX"
export BUCKET="$BUCKET"

python3 generate_summaries_partition.py

echo ""
echo "========================================"
echo "SUMMARY GENERATION COMPLETE"
echo "Time: $(date)"
echo "========================================"

# Self-delete VM
echo "Self-deleting VM in 60 seconds..."
sleep 60

VM_NAME=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/name" -H "Metadata-Flavor: Google")
ZONE=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/zone" -H "Metadata-Flavor: Google" | cut -d'/' -f4)

gcloud compute instances delete $VM_NAME --zone=$ZONE --quiet
