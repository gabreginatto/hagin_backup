#!/bin/bash
# =============================================================================
# Startup Script for Summary Generation VM (v2 - 10 VMs)
# =============================================================================
# This runs on each VM at startup. Reads partition info from metadata,
# generates summaries for its segment range, uploads to GCS, then self-deletes.
#
# Key improvements:
# - Uses enriched_metadata_final.json with parent_topics, scripture_ids
# - Better prompts with scripture integration
# - Uses Gemini 2.5 Flash Lite
# - Auto-deletes after completion
# =============================================================================

exec > /var/log/summaries.log 2>&1
set -e

echo "========================================"
echo "SUMMARY GENERATION VM v2 - STARTUP"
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

pip3 install --quiet --break-system-packages numpy google-generativeai google-cloud-storage

echo "Dependencies installed."
echo ""

# Create working directory
WORK_DIR="/opt/summaries"
mkdir -p $WORK_DIR
cd $WORK_DIR

# Download required files from GCS
echo "Downloading data from GCS..."
gsutil cp "gs://${BUCKET}/vectors/embeddings_windowed.npz" embeddings_windowed.npz
gsutil cp "gs://${BUCKET}/enriched/enriched_metadata_final.json" enriched_metadata_final.json
echo "Downloaded: embeddings_windowed.npz, enriched_metadata_final.json"
echo ""

# Create the summary generation script
cat > generate_summaries_partition.py << 'PYTHON_SCRIPT'
#!/usr/bin/env python3
"""
Generate summaries for a partition of segments (v2).
Uses parent_topics, scripture_ids, and specific_condition_ids for better context.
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
RATE_LIMIT_DELAY = 0.05  # Fast for Flash Lite
MAX_RETRIES = 3
RETRY_DELAY = 2

VM_INDEX = int(os.environ.get("VM_INDEX", 0))
START_IDX = int(os.environ.get("START_IDX", 0))
END_IDX = int(os.environ.get("END_IDX", 0))
BUCKET = os.environ.get("BUCKET", "hagin-audio-archive")

# =============================================================================
# IMPROVED PROMPTS with parent_topics and scripture integration
# =============================================================================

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

LOW_CONFIDENCE_PROMPT = """Summarize this sermon segment in 2-3 sentences (45-50 words).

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
    with open("enriched_metadata_final.json", 'r') as f:
        raw_data = json.load(f)

    # Handle list vs dict format
    if isinstance(raw_data, list):
        enriched = {item.get('id', item.get('segment_id', f'w_{i}')): item for i, item in enumerate(raw_data)}
    else:
        enriched = raw_data

    log(f"Loaded {len(enriched):,} enrichment records")

    return transcripts, enriched


def format_condition_name(condition_id):
    """Turns 'heart_condition' into 'Heart Condition'."""
    if not condition_id:
        return "the situation"
    return condition_id.replace("_", " ").title()


def get_best_scripture_string(enrichment):
    """Get the most readable scripture reference."""
    # Try raw references first
    raw_refs = enrichment.get("scripture_refs", [])
    if raw_refs and isinstance(raw_refs, list) and len(raw_refs) > 0:
        return raw_refs[0]
    if raw_refs and isinstance(raw_refs, str):
        return raw_refs

    # Fallback to standardized IDs
    ids = enrichment.get("scripture_ids", [])
    if ids and len(ids) > 0:
        parts = ids[0].split("_")
        if len(parts) == 2:
            return f"{parts[0]} {parts[1]}"
        return ids[0]

    return "None"


def build_prompt(enrichment: dict, transcript: str) -> str:
    """Build appropriate prompt based on enrichment data."""
    # Get parent topics
    parent_topics = enrichment.get("parent_topics", [])
    parent_topic_str = parent_topics[0] if parent_topics else "General Teaching"

    # Get specific topics
    specific_topics = enrichment.get("topics", enrichment.get("specific_topics", []))
    specific_topic_str = ", ".join(specific_topics[:3]) if specific_topics else ""

    # Get scripture
    scripture_str = get_best_scripture_string(enrichment)

    # Get conditions
    is_illustration = enrichment.get("is_illustration", False)
    condition_ids = enrichment.get("specific_condition_ids", [])
    confidence = enrichment.get("confidence", 5)

    text_snippet = transcript[:2500]

    if confidence < 3:
        return LOW_CONFIDENCE_PROMPT.format(text=text_snippet)
    elif is_illustration:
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
        return TEACHING_PROMPT.format(
            parent_topic=parent_topic_str,
            specific_topics=specific_topic_str,
            scripture=scripture_str,
            text=text_snippet
        )


def generate_summary(model, prompt: str) -> dict:
    """Generate summary with retries."""
    for attempt in range(MAX_RETRIES):
        try:
            response = model.generate_content(prompt)
            summary = response.text.strip().strip('"\'')

            # Clean bad starts
            bad_starts = ["In this segment,", "The speaker", "Hagin teaches",
                         "Hagin explains", "This segment", "In this clip"]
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
        json.dump(summaries, f)

    # Upload to GCS
    client = storage.Client()
    bucket = client.bucket(BUCKET)
    blob = bucket.blob(f"summaries/{output_file}")
    blob.upload_from_filename(output_file)
    log(f"Uploaded {output_file} to gs://{BUCKET}/summaries/")


def main():
    log("=" * 60)
    log(f"SUMMARY GENERATION v2 - PARTITION {VM_INDEX}")
    log(f"Segments: {START_IDX} to {END_IDX} ({END_IDX - START_IDX:,} total)")
    log("=" * 60)

    # Configure API
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        log("ERROR: GEMINI_API_KEY not set!")
        return
    genai.configure(api_key=api_key)
    log(f"✓ Gemini API configured (model: {MODEL_NAME})")

    # Load data
    transcripts, enriched = load_data()

    # Get segment IDs for this partition
    all_ids = sorted(enriched.keys(), key=lambda x: int(x.split('_')[1]) if '_' in x else 0)
    partition_ids = all_ids[START_IDX:END_IDX]

    log(f"Processing {len(partition_ids):,} segments")

    # Estimate cost for this partition
    est_input_tokens = len(partition_ids) * 785
    est_output_tokens = len(partition_ids) * 40
    est_cost = (est_input_tokens * 0.075 + est_output_tokens * 0.30) / 1_000_000
    log(f"Estimated cost for this partition: ${est_cost:.2f}")

    # Initialize model
    log(f"Initializing model: {MODEL_NAME}")
    model = genai.GenerativeModel(MODEL_NAME)
    log("✓ Model initialized")

    # Process segments
    summaries = {}
    start_time = time.time()
    success_count = 0
    fail_count = 0
    errors_by_type = {}

    log("")
    log("Starting summary generation...")
    log("-" * 40)

    for i, seg_id in enumerate(partition_ids):
        # More frequent progress for first 20 segments (verify it's working)
        if i < 20 or i % 100 == 0:
            elapsed = time.time() - start_time
            rate = i / elapsed if elapsed > 0 else 0
            remaining = len(partition_ids) - i
            eta = remaining / rate if rate > 0 else 0
            pct = (i / len(partition_ids)) * 100
            log(f"[{i:,}/{len(partition_ids):,}] ({pct:.1f}%) | Rate: {rate:.1f}/s | ETA: {eta/60:.1f}m | ✓{success_count} ✗{fail_count}")

        enrichment = enriched.get(seg_id, {})
        transcript = transcripts.get(seg_id, "")

        if not transcript:
            fail_count += 1
            errors_by_type["no_transcript"] = errors_by_type.get("no_transcript", 0) + 1
            if i < 10:
                log(f"  ⚠ {seg_id}: No transcript found")
            continue

        prompt = build_prompt(enrichment, transcript)
        result = generate_summary(model, prompt)

        if result["success"]:
            summary_text = result["summary"]
            summaries[seg_id] = {
                "summary": summary_text,
                "parent_topics": enrichment.get("parent_topics", []),
                "is_illustration": enrichment.get("is_illustration", False),
            }
            success_count += 1

            # Show first 5 summaries to verify quality
            if i < 5:
                topic = enrichment.get("parent_topics", ["?"])[0] if enrichment.get("parent_topics") else "General"
                log(f"  ✓ [{topic}] {summary_text[:80]}...")
        else:
            error_msg = result.get("error", "Unknown")
            summaries[seg_id] = {"summary": "", "error": error_msg}
            fail_count += 1

            # Track error types
            error_type = "rate_limit" if "429" in error_msg else "api_error" if "API" in error_msg else "other"
            errors_by_type[error_type] = errors_by_type.get(error_type, 0) + 1

            # Log first few errors in detail
            if fail_count <= 5:
                log(f"  ✗ {seg_id}: {error_msg[:100]}")

        # Checkpoint every 500 (not 100, to reduce GCS writes)
        if (i + 1) % 500 == 0:
            upload_results(summaries, f"summaries_partition_{VM_INDEX}.json")
            log(f"  💾 Checkpoint saved ({len(summaries):,} summaries)")

        time.sleep(RATE_LIMIT_DELAY)

    # Final upload
    log("")
    log("-" * 40)
    log("Uploading final results...")
    upload_results(summaries, f"summaries_partition_{VM_INDEX}.json")

    elapsed = time.time() - start_time
    success_rate = (success_count / len(partition_ids)) * 100 if partition_ids else 0

    log("")
    log("=" * 60)
    log("PARTITION COMPLETE")
    log("=" * 60)
    log(f"  Processed:    {len(partition_ids):,} segments")
    log(f"  Success:      {success_count:,} ({success_rate:.1f}%)")
    log(f"  Failed:       {fail_count:,}")
    log(f"  Time:         {elapsed/60:.1f} minutes")
    log(f"  Rate:         {len(partition_ids)/elapsed:.1f} segments/sec")
    log(f"  Actual cost:  ~${est_cost:.2f}")

    if errors_by_type:
        log(f"  Errors breakdown: {errors_by_type}")

    log("=" * 60)

    # Signal completion
    client = storage.Client()
    bucket = client.bucket(BUCKET)
    completion_info = {
        "partition": VM_INDEX,
        "completed_at": datetime.now().isoformat(),
        "segments": len(partition_ids),
        "success": success_count,
        "failed": fail_count,
        "time_minutes": round(elapsed/60, 1),
        "errors": errors_by_type
    }
    blob = bucket.blob(f"summaries/.done_partition_{VM_INDEX}")
    blob.upload_from_string(json.dumps(completion_info, indent=2))
    log(f"✓ Marked partition {VM_INDEX} as complete")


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
echo "Self-deleting VM in 30 seconds..."
sleep 30

VM_NAME=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/name" -H "Metadata-Flavor: Google")
ZONE=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/zone" -H "Metadata-Flavor: Google" | cut -d'/' -f4)

echo "Deleting VM: $VM_NAME in zone: $ZONE"
gcloud compute instances delete $VM_NAME --zone=$ZONE --quiet
