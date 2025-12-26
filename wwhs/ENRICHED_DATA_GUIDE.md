# WWHS Enriched Data Guide

## Overview

This guide documents the enriched segment data architecture for the WWHS (What Would Hagin Say) application. The enrichment system transforms raw audio transcripts into semantically tagged, searchable, and filterable segments that power advanced features like topic filtering, scripture search, condition-based testimonies, and Flash Cards learning experiences.

---

## Data Architecture

### 1. Raw Data Layer

**Source**: Audio files in Google Cloud Storage (`gs://hagin-audio-archive/`)

**Transcription**: Whisper large-v3-turbo on GCP GPU instances

**Raw Segments**: 874,580 individual segments from Kenneth Hagin's teachings

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Unique identifier: `{filename}_{segment_index}` |
| `text` | string | Transcribed text content |
| `file_name` | string | Audio filename (MP3) |
| `series` | string | Series/teaching name |
| `timestamp_start` | string | Start time (HH:MM:SS) |
| `timestamp_end` | string | End time (HH:MM:SS) |
| `segment_index` | int | Sequential index within file |

### 2. Windowed Embeddings Layer

**Purpose**: Optimize for semantic search by creating overlapping context windows

**Processing**:
- 90-second windows with 50% overlap
- L2 normalization for cosine similarity
- Int8 quantization (4x storage reduction)

**Output**: `embeddings_windowed.npz` (89,581 windowed segments)

| Array | Shape | Type | Description |
|-------|-------|------|-------------|
| `embeddings` | (89581, 768) | int8 | Quantized vectors |
| `texts` | (89581,) | string | Segment text |
| `filenames` | (89581,) | string | Audio files |
| `timestamps_start` | (89581,) | string | Start times |
| `series_names` | (89581,) | string | Series names |
| `ids` | (89581,) | string | Window IDs (w_0, w_1, ...) |

### 3. Enrichment Layer (Firestore)

**Purpose**: Add semantic metadata for filtering, categorization, and enhanced features

**Storage**: `enriched_metadata_final.json` (cached locally, source in Firestore)

**Schema per segment** (keyed by window ID like "w_0"):

```json
{
  "w_12345": {
    "summary": "Brother Hagin teaches about the power of speaking God's Word over your circumstances. He emphasizes that faith is released through words and that we must believe we receive when we pray.",

    "parent_topics": ["Faith", "Prayer", "Healing"],

    "parent_conditions": ["Cancer & Terminal Illness", "Chronic Pain"],

    "specific_condition_ids": ["cancer", "tumor", "back_pain", "arthritis"],

    "scripture_ids": ["Mark_11_24", "John_15_7", "Heb_11_1"],

    "has_story": true,

    "story_type": "healing_testimony"
  }
}
```

---

## Enrichment Fields Explained

### `summary` (string)
Pre-computed 2-3 sentence summary of the segment's main teaching point. Generated via Gemini LLM during enrichment pipeline.

**Use Cases**:
- Quick preview in search results
- Card content for Flash Cards
- Favorites display

### `parent_topics` (string[])
High-level topic categories. Limited to 8 canonical topics:
- Authority
- Events
- Faith
- Healing
- Holy Spirit
- Love
- Prayer
- Prophecy

**Use Cases**:
- Topic drawer filtering
- Flash Cards chapter clustering
- Content categorization

### `parent_conditions` (string[])
Medical/life condition categories for testimonies and healing teachings:
- Cancer & Terminal Illness
- Chronic Pain
- Mental Health
- Heart & Cardiovascular
- Diabetes & Metabolic
- Respiratory
- Accidents & Injuries
- Family & Relationships
- Financial & Provision

**Use Cases**:
- Testimonies drawer filtering
- Condition-specific search
- Healing testimony discovery

### `specific_condition_ids` (string[])
Granular condition identifiers for precise matching:
- Examples: `cancer`, `lung_cancer`, `back_pain`, `depression`, `anxiety`
- Snake_case format for programmatic use
- Maps to user-friendly display names in suggestions

**Use Cases**:
- Type-ahead autocomplete matching
- Precise condition filtering
- Related testimonies discovery

### `scripture_ids` (string[])
Bible references mentioned or relevant to the segment:
- Format: `{Book}_{Chapter}` or `{Book}_{Chapter}_{Verse}`
- Examples: `John_3`, `Mark_11_24`, `Heb_11_1`

**Use Cases**:
- Scripture drawer filtering
- Display scripture tags on cards
- Cross-reference Bible teachings

### `has_story` (boolean)
Indicates if segment contains a personal testimony or story.

### `story_type` (string, optional)
Category of story if present:
- `healing_testimony`
- `faith_victory`
- `personal_experience`
- `historical_account`

---

## Feature Integration

### 1. Topic Filtering (Topics Drawer)

```python
# Backend: core.py
def _has_parent_topic(self, idx: int, topic: str) -> bool:
    seg_id = self._get_segment_id(idx)
    seg_data = self.enrichment_data.get(seg_id, {})
    parent_topics = seg_data.get("parent_topics", [])
    return topic in parent_topics
```

**Flow**: User selects "Healing" -> Backend filters vectors by parent_topic -> Returns only healing-related segments

### 2. Scripture Search (Scripture Drawer)

```python
# Backend: core.py
def _has_scripture(self, idx: int, scripture_id: str) -> bool:
    seg_id = self._get_segment_id(idx)
    seg_data = self.enrichment_data.get(seg_id, {})
    scripture_ids = seg_data.get("scripture_ids", [])
    return scripture_id in scripture_ids
```

**Flow**: User selects "Mark 11" -> Backend filters by scripture_id -> Returns segments mentioning Mark 11

### 3. Type-Ahead Conditions

```python
# Backend: core.py
def _has_specific_condition(self, idx: int, condition_id: str) -> bool:
    seg_id = self._get_segment_id(idx)
    seg_data = self.enrichment_data.get(seg_id, {})
    specific_conditions = seg_data.get("specific_condition_ids", [])
    return condition_id in specific_conditions
```

**Flow**: User types "lung cancer" -> Matches to `lung_cancer` ID -> Filters segments with that condition

### 4. Flash Cards

```python
# Cluster by parent_topics for chapter selection
def select_chapters(results: List[SearchResult]) -> List[dict]:
    topic_groups = defaultdict(list)
    for i, r in enumerate(results):
        primary_topic = r.get('parent_topics', ['General'])[0]
        topic_groups[primary_topic].append((i, r))

    # Pick best from each topic cluster
    chapters = []
    for topic, clips in topic_groups.items():
        best_clip = max(clips, key=lambda x: x[1]['score'])
        chapters.append({
            'topic': topic,
            'result_index': best_clip[0],
            'result': best_clip[1],
            'summary': best_clip[1].get('summary', ''),
            'scriptures': best_clip[1].get('scripture_ids', [])
        })

    return sorted(chapters, key=lambda x: x['result']['score'], reverse=True)[:5]
```

---

## Enrichment Pipeline

### Step 1: Segment Extraction
```python
# Split audio transcript into ~30 second chunks
segments = split_transcript(transcript, max_duration=30)
```

### Step 2: Embedding Generation
```python
# Gemini text-embedding-004
embedding = genai.embed_content(
    model="models/text-embedding-004",
    content=segment.text,
    task_type="retrieval_document"
)
```

### Step 3: LLM Enrichment (per segment)
```python
prompt = f"""
Analyze this teaching segment and extract:
1. A 2-3 sentence summary
2. Parent topics (from: Faith, Healing, Holy Spirit, Prayer, Love, Authority, Events, Prophecy)
3. Any medical conditions mentioned (with parent category and specific ID)
4. Scripture references (Book_Chapter format)
5. Whether it contains a personal story/testimony

Segment: {segment.text}

Output JSON: {{
  "summary": "...",
  "parent_topics": [...],
  "parent_conditions": [...],
  "specific_condition_ids": [...],
  "scripture_ids": [...],
  "has_story": true/false,
  "story_type": "..." or null
}}
```

### Step 4: Storage
```python
# Save to Firestore (source of truth)
db.collection('segments').document(segment_id).set(enrichment_data)

# Export to JSON for backend caching
with open('enriched_metadata_final.json', 'w') as f:
    json.dump(all_enrichments, f)

# Upload to GCS for Cloud Run access
bucket.blob('enriched/enriched_metadata_final.json').upload_from_filename(...)
```

---

## Future Enrichment Ideas

### 1. Semantic Tags
- Key concepts: `faith_confession`, `patience`, `authority_of_believer`
- Teaching styles: `expository`, `testimonial`, `prophetic`

### 2. Speaker Detection
- Guest speakers vs. Kenneth Hagin
- Co-teaching sessions

### 3. Audio Quality Scoring
- Clarity rating (1-5)
- Background noise level
- Recording quality

### 4. Cross-Reference Network
- Links between related segments
- Teaching progression chains
- Prerequisite concepts

### 5. Timestamp Accuracy
- Word-level alignment
- Precise clip boundaries

### 6. Sentiment/Tone Analysis
- Teaching: instructional, encouraging, warning
- Emotional peaks for highlight detection

---

## Best Practices for Future Enrichment

1. **Batch Processing**: Run enrichment in batches to manage API costs
2. **Incremental Updates**: Track which segments are enriched, only process new ones
3. **Validation**: Spot-check LLM outputs for accuracy
4. **Caching**: Always cache enrichment data locally for fast startup
5. **Versioning**: Include version in enrichment schema for migrations
6. **Fallbacks**: Handle missing enrichment gracefully (empty arrays, not errors)

---

## File Locations

| File | Location | Purpose |
|------|----------|---------|
| Raw metadata | `backend/data/raw_metadata.json` | Original segment data |
| Embeddings | `backend/data/embeddings_windowed.npz` | Vector search index |
| Enrichment | `backend/data/enriched_metadata_final.json` | Local cache |
| GCS Enrichment | `gs://hagin-audio-archive/enriched/enriched_metadata_final.json` | Cloud source |
| Library | `frontend/dist/library.json` | Series-level metadata |
| Scripture Stats | `frontend/dist/scripture_stats.json` | Bible reference counts |

---

*This guide serves as documentation for the WWHS enrichment architecture and as a template for future audio/text enrichment projects.*
