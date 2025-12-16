#!/bin/bash
# =============================================================================
# VM Startup Script for Enrichment Job
# =============================================================================
# This script runs automatically when the VM boots.
# It installs dependencies, downloads data, runs enrichment, and uploads results.
# =============================================================================

exec > >(tee -a /var/log/enrichment.log) 2>&1

echo "========================================"
echo "ENRICHMENT JOB STARTING"
echo "Time: $(date)"
echo "========================================"

# Configuration
BUCKET="hagin-audio-archive"
WORK_DIR="/opt/enrichment"
NPZ_FILE="embeddings_windowed.npz"

# Get API key from metadata
GEMINI_API_KEY=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/attributes/gemini-api-key" -H "Metadata-Flavor: Google")
export GEMINI_API_KEY

if [ -z "$GEMINI_API_KEY" ]; then
    echo "ERROR: Could not get GEMINI_API_KEY from metadata"
    exit 1
fi
echo "Gemini API key loaded from metadata"

# Create work directory
mkdir -p $WORK_DIR
cd $WORK_DIR

# Install system dependencies
echo ""
echo "Installing system dependencies..."
apt-get update -qq
apt-get install -y -qq python3 python3-pip python3-venv

# Create virtual environment
echo ""
echo "Creating Python virtual environment..."
python3 -m venv venv
source venv/bin/activate

# Install Python packages
echo ""
echo "Installing Python packages..."
pip install --quiet numpy google-generativeai google-cloud-storage python-dotenv

# Download NPZ from GCS
echo ""
echo "Downloading NPZ from GCS..."
gsutil cp gs://${BUCKET}/vectors/${NPZ_FILE} ./${NPZ_FILE}
echo "Downloaded: ${NPZ_FILE}"

# Create the topic taxonomy file
echo ""
echo "Creating topic taxonomy..."
cat > topic_taxonomy.py << 'TAXONOMY_EOF'
"""
Expanded Topic Taxonomy for Kenneth Hagin Sermon Archive
"""

TOPIC_TAXONOMY = {
    "healing": {
        "description": "Divine healing and health",
        "topics": [
            "divine_healing", "healing_testimonies", "healing_scriptures", "faith_for_healing",
            "prayer_for_the_sick", "laying_hands_healing", "healing_in_atonement",
            "overcoming_sickness", "divine_health", "doctors_and_medicine",
        ]
    },
    "faith": {
        "description": "Principles and operation of faith",
        "topics": [
            "faith_principles", "faith_confession", "faith_comes_by_hearing", "faith_vs_hope",
            "faith_in_action", "mountain_moving_faith", "shield_of_faith",
            "measure_of_faith", "faith_for_finances", "faith_rest",
        ]
    },
    "prayer": {
        "description": "Types and practice of prayer",
        "topics": [
            "prayer_principles", "prayer_of_faith", "intercessory_prayer", "praying_in_tongues",
            "prayer_and_fasting", "persistent_prayer", "prayer_of_agreement",
            "prayer_in_jesus_name", "prayer_answered", "spirit_of_prayer",
        ]
    },
    "holy_spirit": {
        "description": "Person and work of the Holy Spirit",
        "topics": [
            "holy_spirit_baptism", "speaking_in_tongues", "gifts_of_the_spirit", "led_by_the_spirit",
            "fruit_of_the_spirit", "holy_spirit_anointing", "holy_spirit_power",
            "inward_witness", "holy_spirit_helper", "spirit_filled_life",
        ]
    },
    "word_of_god": {
        "description": "Authority and application of Scripture",
        "topics": [
            "authority_of_scripture", "meditation_on_word", "word_vs_experience", "rhema_and_logos",
            "acting_on_the_word", "word_in_heart", "word_produces_faith",
            "promises_of_god", "revelation_knowledge", "rightly_dividing",
        ]
    },
    "authority": {
        "description": "Believer's authority and spiritual power",
        "topics": [
            "authority_of_believer", "name_of_jesus", "authority_over_demons", "authority_over_sickness",
            "spiritual_authority", "power_of_god", "power_of_words",
            "anointing_power", "signs_and_wonders", "great_commission",
        ]
    },
    "spiritual_warfare": {
        "description": "Dealing with the enemy",
        "topics": [
            "warfare_principles", "resisting_the_devil", "armor_of_god", "demonic_oppression",
            "deliverance_ministry", "overcoming_fear", "overcoming_temptation",
            "enemy_tactics", "victory_in_christ", "standing_firm",
        ]
    },
    "salvation": {
        "description": "New birth and redemption",
        "topics": [
            "born_again", "redemption_truths", "righteousness_in_christ", "new_creation_realities",
            "blood_of_jesus", "substitutionary_work", "justification",
            "eternal_life", "adoption_as_sons", "assurance_of_salvation",
        ]
    },
    "love": {
        "description": "Walking in love and forgiveness",
        "topics": [
            "gods_love_for_us", "walking_in_love", "forgiveness", "love_never_fails",
            "love_vs_faith", "offense_and_strife", "reconciliation",
            "love_enemies", "compassion_ministry", "unity_believers",
        ]
    },
    "prosperity": {
        "description": "Financial blessing and provision",
        "topics": [
            "prosperity_principles", "tithing", "giving_and_receiving", "debt_freedom",
            "divine_provision", "financial_wisdom", "covenant_prosperity",
            "work_and_diligence", "contentment", "generosity",
        ]
    },
    "ministry": {
        "description": "Ministry gifts and calling",
        "topics": [
            "five_fold_ministry", "pastoral_ministry", "prophetic_ministry", "evangelism",
            "teaching_ministry", "laying_on_of_hands", "ministerial_calling",
            "ministry_preparation", "serving_in_church", "missions",
        ]
    },
    "worship": {
        "description": "Praise, worship, and thanksgiving",
        "topics": [
            "praise_god", "worship_principles", "thanksgiving", "music_and_singing",
            "presence_of_god", "glory_of_god", "reverence_for_god",
            "joy_of_lord", "dancing_shouting", "sacrifice_of_praise",
        ]
    },
    "guidance": {
        "description": "Divine guidance and wisdom",
        "topics": [
            "divine_guidance", "knowing_gods_will", "wisdom_from_above", "discernment",
            "hearing_gods_voice", "dreams_and_visions", "open_and_closed_doors",
            "inner_peace", "godly_counsel", "decision_making",
        ]
    },
    "growth": {
        "description": "Spiritual growth and development",
        "topics": [
            "spiritual_maturity", "renewing_the_mind", "overcoming_flesh", "character_development",
            "sanctification", "discipline", "patience_and_endurance",
            "faithfulness", "humility", "obedience_to_god",
        ]
    },
    "church": {
        "description": "The body of Christ and fellowship",
        "topics": [
            "local_church", "church_growth", "body_of_christ", "fellowship_believers",
            "church_leadership", "church_discipline", "ordinances",
            "church_meetings", "revival", "end_times_church",
        ]
    },
    "testimony": {
        "description": "Personal experiences and testimonies",
        "topics": [
            "personal_testimony", "healing_testimonies", "financial_testimonies", "salvation_testimonies",
            "supernatural_experiences", "answered_prayer", "miracles_witnessed",
            "protection_testimonies", "ministry_experiences", "family_testimonies",
        ]
    },
    "family": {
        "description": "Marriage, family, and relationships",
        "topics": [
            "marriage_principles", "husbands_role", "wives_role", "raising_children",
            "family_altar", "honoring_parents", "singleness",
            "divorce_remarriage", "family_salvation", "godly_home",
        ]
    },
    "eschatology": {
        "description": "End times and prophetic events",
        "topics": [
            "second_coming", "rapture", "tribulation", "millennium",
            "heaven", "judgment", "signs_of_times",
            "antichrist", "prophetic_fulfillment", "eternal_rewards",
        ]
    },
}

def get_all_topics():
    topics = []
    for category in TOPIC_TAXONOMY.values():
        topics.extend(category["topics"])
    return topics

def get_topics_with_categories():
    mapping = {}
    for cat_name, category in TOPIC_TAXONOMY.items():
        for topic in category["topics"]:
            mapping[topic] = cat_name
    return mapping
TAXONOMY_EOF

# Create the enrichment script
echo ""
echo "Creating enrichment script..."
cat > enrich_segments.py << 'ENRICH_EOF'
#!/usr/bin/env python3
"""
Cloud Enrichment Script - Runs on GCP VM
"""

import os
import sys
import json
import time
import logging
from pathlib import Path
from datetime import datetime
from collections import Counter

import numpy as np
import google.generativeai as genai
from google.cloud import storage

from topic_taxonomy import TOPIC_TAXONOMY, get_all_topics

# Logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s | %(levelname)-8s | %(message)s',
    datefmt='%H:%M:%S',
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger(__name__)

# Config
BUCKET_NAME = "hagin-audio-archive"
NPZ_FILE = "embeddings_windowed.npz"
OUTPUT_DIR = Path("/opt/enrichment/output")
MODEL_NAME = "gemini-2.5-flash-lite"
MAX_RETRIES = 3
RETRY_DELAY = 5
RATE_LIMIT_DELAY = 0.5

# Topics
PREDEFINED_TOPICS = get_all_topics()

def format_topics_for_prompt():
    lines = []
    for cat_name, cat_data in TOPIC_TAXONOMY.items():
        topics_str = ", ".join(cat_data["topics"])
        lines.append(f"  {cat_name.upper()}: {topics_str}")
    return "\n".join(lines)

TOPICS_LIST = format_topics_for_prompt()

ENRICHMENT_PROMPT = '''Analyze this sermon transcript segment and extract metadata.

TOPIC TAXONOMY (select 1-4 topics that best apply from these categories):
{topics_list}

SEGMENT TEXT:
"""{text}"""

Return a JSON object with these fields:
1. "topics": Array of 1-4 topics from the taxonomy above. Pick the most specific matching topics.
2. "primary_category": The main category this segment belongs to (e.g., "healing", "faith", "prayer").
3. "suggested_topic": If the content has a strong theme NOT covered by the 180 predefined topics, suggest ONE new topic (lowercase, underscore-separated). Otherwise null.
4. "scripture_refs": Array of Bible references mentioned (e.g., ["John 3:16", "Romans 8:28"]). Empty array if none.
5. "is_illustration": true if this contains a personal story, testimony, or illustrative example.
6. "conditions_mentioned": Array of specific conditions, diseases, situations, or life circumstances discussed (e.g., ["cancer", "heart_disease", "financial_debt", "depression", "divorce", "death_of_spouse"]). Be specific. Empty array if none mentioned.
7. "confidence": Your confidence in this classification from 1-10.

Return ONLY valid JSON, no markdown formatting or explanation.'''


def load_segments(npz_path):
    logger.info(f"Loading segments from {npz_path}...")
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

    logger.info(f"Loaded {len(segments):,} segments")
    return segments


def enrich_segment(model, segment, segment_num, total_segments):
    segment_id = segment.get('id', f"idx_{segment['index']}")

    logger.info(f"[{segment_num:,}/{total_segments:,}] Processing: {segment_id}")

    prompt = ENRICHMENT_PROMPT.format(
        topics_list=TOPICS_LIST,
        text=segment['text'][:3000]
    )

    for attempt in range(MAX_RETRIES):
        try:
            start_time = time.time()
            response = model.generate_content(prompt)
            api_time = time.time() - start_time
            result_text = response.text.strip()

            if result_text.startswith("```"):
                lines = result_text.split("\n")
                result_text = "\n".join(lines[1:-1])
            result_text = result_text.strip()

            result = json.loads(result_text)

            valid_topics = [t for t in result.get("topics", []) if t in PREDEFINED_TOPICS]
            primary_cat = result.get("primary_category", "")
            suggested = result.get("suggested_topic")
            scriptures = result.get("scripture_refs", [])
            is_illust = result.get("is_illustration", False)
            conditions = result.get("conditions_mentioned", [])

            logger.info(f"    ✓ {api_time:.1f}s | {primary_cat} | {valid_topics}")

            return {
                "success": True,
                "topics": valid_topics,
                "primary_category": primary_cat,
                "suggested_topic": suggested,
                "scripture_refs": scriptures,
                "is_illustration": is_illust,
                "conditions_mentioned": conditions,
                "confidence": result.get("confidence", 5),
            }

        except json.JSONDecodeError as e:
            logger.warning(f"    JSON error (attempt {attempt+1})")
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue
        except Exception as e:
            error_str = str(e)
            if "429" in error_str or "quota" in error_str.lower():
                wait_time = RETRY_DELAY * (attempt + 1) * 2
                logger.warning(f"    Rate limited, waiting {wait_time}s...")
                time.sleep(wait_time)
                continue
            logger.warning(f"    Error (attempt {attempt+1}): {error_str[:50]}")
            if attempt < MAX_RETRIES - 1:
                time.sleep(RETRY_DELAY)
                continue

    return {
        "success": False,
        "error": "Max retries exceeded",
        "topics": [],
        "primary_category": "",
        "suggested_topic": None,
        "scripture_refs": [],
        "is_illustration": False,
        "conditions_mentioned": [],
        "confidence": 0,
    }


def upload_to_gcs(local_path, gcs_path):
    logger.info(f"Uploading {local_path} to gs://{BUCKET_NAME}/{gcs_path}")
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)
    blob = bucket.blob(gcs_path)
    blob.upload_from_filename(str(local_path))
    logger.info(f"Uploaded successfully")


def main():
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        logger.error("GEMINI_API_KEY not set")
        return

    genai.configure(api_key=api_key)

    logger.info("=" * 70)
    logger.info("CLOUD ENRICHMENT JOB")
    logger.info(f"Model: {MODEL_NAME}")
    logger.info(f"Topics: {len(PREDEFINED_TOPICS)}")
    logger.info("=" * 70)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Load segments
    segments = load_segments(NPZ_FILE)
    total = len(segments)

    # Check for existing progress
    progress_file = OUTPUT_DIR / "progress.json"
    if progress_file.exists():
        with open(progress_file) as f:
            progress = json.load(f)
        processed_indices = set(progress.get("processed_indices", []))
        enriched_data = progress.get("enriched_data", {})
        logger.info(f"Resuming: {len(processed_indices):,} already done")
    else:
        processed_indices = set()
        enriched_data = {}

    segments_to_process = [s for s in segments if s["index"] not in processed_indices]

    if not segments_to_process:
        logger.info("All segments already processed!")
        return

    logger.info(f"Remaining: {len(segments_to_process):,} segments")

    # Initialize model
    model = genai.GenerativeModel(MODEL_NAME)

    # Process
    start_time = time.time()
    save_interval = 100

    for i, segment in enumerate(segments_to_process):
        segment_num = len(processed_indices) + i + 1

        result = enrich_segment(model, segment, segment_num, total)

        enriched_data[segment['id']] = {
            "index": segment['index'],
            "file": segment['file'],
            "series": segment['series'],
            "timestamp": segment['timestamp'],
            **result
        }
        processed_indices.add(segment['index'])

        # Progress every 10
        if (i + 1) % 10 == 0:
            elapsed = time.time() - start_time
            rate = (i + 1) / elapsed if elapsed > 0 else 0
            remaining = len(segments_to_process) - i - 1
            eta = remaining / rate if rate > 0 else 0
            logger.info(f"Progress: {segment_num:,}/{total:,} | {rate:.2f}/s | ETA: {eta/3600:.1f}h")

        # Save checkpoint
        if (i + 1) % save_interval == 0:
            progress = {
                "processed_indices": list(processed_indices),
                "enriched_data": enriched_data,
                "last_updated": datetime.now().isoformat(),
            }
            with open(progress_file, 'w') as f:
                json.dump(progress, f)
            logger.info(f"Checkpoint saved: {len(processed_indices):,}")

            # Upload checkpoint to GCS
            upload_to_gcs(progress_file, "enriched/progress.json")

        time.sleep(RATE_LIMIT_DELAY)

    # Final save
    elapsed = time.time() - start_time
    logger.info(f"Completed in {elapsed/3600:.1f} hours")

    # Save final results
    output_file = OUTPUT_DIR / "enriched_metadata.json"
    with open(output_file, 'w') as f:
        json.dump(enriched_data, f, indent=2)

    # Upload to GCS
    upload_to_gcs(output_file, "enriched/enriched_metadata.json")

    # Analyze discovered topics
    discovered = Counter()
    for data in enriched_data.values():
        if data.get("suggested_topic"):
            discovered[data["suggested_topic"]] += 1

    discovered_file = OUTPUT_DIR / "discovered_topics.json"
    with open(discovered_file, 'w') as f:
        json.dump(dict(discovered.most_common()), f, indent=2)
    upload_to_gcs(discovered_file, "enriched/discovered_topics.json")

    logger.info("=" * 70)
    logger.info("ENRICHMENT COMPLETE")
    logger.info(f"Total processed: {len(enriched_data):,}")
    logger.info(f"Discovered topics: {len(discovered)}")
    logger.info("Results uploaded to GCS")
    logger.info("=" * 70)


if __name__ == "__main__":
    main()
ENRICH_EOF

# Create output directory
mkdir -p $WORK_DIR/output

# Run the enrichment
echo ""
echo "========================================"
echo "STARTING ENRICHMENT"
echo "Time: $(date)"
echo "========================================"
echo ""

cd $WORK_DIR
source venv/bin/activate
python3 enrich_segments.py

echo ""
echo "========================================"
echo "ENRICHMENT COMPLETE"
echo "Time: $(date)"
echo "========================================"

# Optional: Self-terminate VM when done
# Uncomment the following line to auto-delete the VM when enrichment is done:
# gcloud compute instances delete $(hostname) --zone=$(curl -s "http://metadata.google.internal/computeMetadata/v1/instance/zone" -H "Metadata-Flavor: Google" | cut -d/ -f4) --quiet
