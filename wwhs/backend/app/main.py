import os
import json
import datetime
from pathlib import Path
from typing import Optional, List
import numpy as np
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from google.cloud import storage
from google.oauth2 import service_account
import google.generativeai as genai
from dotenv import load_dotenv

# Load .env FIRST before anything else
load_dotenv()

# Configure Gemini with API key IMMEDIATELY (before ADC can interfere)
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
else:
    print("WARNING: GEMINI_API_KEY not set - search will fail!")

from .core import store
from .prompts import BASE_IDENTITY, STANDARD_TASK, DEEP_DIVE_TASK, JSON_FORMAT, FLASH_COURSE_CARD
from collections import defaultdict

app = FastAPI(title="WWHS API")

# --- CORS ---
# Allow requests from localhost (dev) and your future Firebase domain
origins = [
    "http://localhost:5173",  # Vite dev server
    "http://localhost:5174",
    "http://localhost:5175",
    "http://localhost:3000",
    "https://hagin-480221.web.app",
    "https://hagin-480221.firebaseapp.com",
    "https://wwhs-test.web.app",  # Test site
    "https://wwhs-test.firebaseapp.com",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- GCS CONFIG ---
BUCKET_NAME = os.getenv("GCS_BUCKET_NAME", "hagin-audio-archive")
BASE_DIR = Path(__file__).parent.parent
SERVICE_ACCOUNT_KEY = BASE_DIR / "wwhs-backend-key.json"

# Initialize storage client with service account for signed URLs
storage_client = None
try:
    # First try: Load from GCS_SA_KEY env var (set via Secret Manager in Cloud Run)
    gcs_sa_key_json = os.getenv("GCS_SA_KEY")
    if gcs_sa_key_json:
        key_data = json.loads(gcs_sa_key_json)
        credentials = service_account.Credentials.from_service_account_info(key_data)
        storage_client = storage.Client(credentials=credentials)
        print("GCS client initialized with service account from Secret Manager")
    # Second try: Load from local file (for local development)
    elif SERVICE_ACCOUNT_KEY.exists():
        credentials = service_account.Credentials.from_service_account_file(str(SERVICE_ACCOUNT_KEY))
        storage_client = storage.Client(credentials=credentials)
        print(f"GCS client initialized with service account file: {SERVICE_ACCOUNT_KEY}")
    else:
        storage_client = storage.Client()
        print("GCS client initialized with ADC (signed URLs may not work)")
except Exception as e:
    print(f"Warning: Could not init GCS client: {e}")
    storage_client = None

# --- MODELS ---
class SearchRequest(BaseModel):
    query: str
    query_history: Optional[List[str]] = None  # Full chain: ["faith", "healing"]
    top_k: int = 20
    deep_dive: bool = False  # Toggle for detailed mode
    topic: Optional[str] = None  # Parent topic filter (e.g., "Faith", "Healing")
    condition: Optional[str] = None  # Parent condition filter (e.g., "Cancer & Terminal Illness")
    specific_condition: Optional[str] = None  # Specific condition ID from type-ahead (e.g., "cancer")
    scripture: Optional[str] = None  # Scripture ID from drawer (e.g., "John_3", "Mark_11")

class SummarizeRequest(BaseModel):
    text: str
    file: str
    start_time: str

class SermonSummaryRequest(BaseModel):
    filename: str  # The audio file to summarize

class TranscriptRequest(BaseModel):
    filename: str  # The audio file to get transcript for

class GenerateTitleRequest(BaseModel):
    summary: str  # The summary text to generate a title from

class FlashCourseRequest(BaseModel):
    query: str
    query_history: Optional[List[str]] = None

class FlashCard(BaseModel):
    title: str              # Chapter title (e.g., "The Role of Faith")
    teaching: str           # ~100 word expanded teaching
    quote: str              # Key quote from the clip
    scripture_ids: List[str]  # Scripture references from enrichment
    result_index: int       # Which result to reference (0-indexed)

class FlashCourseResponse(BaseModel):
    course_title: str             # Main topic title
    cards: List[FlashCard]        # 5 cards
    results: List[dict]           # Audio sources for playback

# --- ROUTES ---

@app.on_event("startup")
async def startup_event():
    """Startup hook - vectors are lazy-loaded on first search request."""
    print("Server ready - vectors will load on first search request")

@app.get("/health")
def health_check():
    return {"status": "ok", "vectors_loaded": store.loaded}

@app.post("/api/search")
async def search(request: SearchRequest):
    # Vectors are lazy-loaded on first search - no need to check here

    try:
        # 0. Handle query refinement if there's history
        search_query = request.query
        if request.query_history and len(request.query_history) > 0:
            try:
                rewriter = genai.GenerativeModel('gemini-2.5-flash-lite')
                history_text = " -> ".join(f'"{q}"' for q in request.query_history)
                prompt = f"""You are a search query optimizer for a sermon archive.
The user has been refining their search with this chain:
{history_text} -> "{request.query}"

Combine these into a single, concise keyword search query.
Example:
  Chain: "faith" -> "healing" -> "back pain"
  Output: "faith healing back pain"

Output only the new query string, nothing else."""

                rewrite_response = rewriter.generate_content(prompt)
                search_query = rewrite_response.text.strip().strip('"')
                print(f"Query rewrite: {history_text} + '{request.query}' -> '{search_query}'")
            except Exception as e:
                print(f"Query rewrite failed, using fallback: {e}")
                search_query = " ".join(request.query_history + [request.query])

        # 1. Embed the query using Gemini
        result = genai.embed_content(
            model="models/text-embedding-004",
            content=search_query,
            task_type="retrieval_query"
        )
        query_vector = result['embedding']

        # 2. Search local store (with optional topic/condition/scripture filter)
        results = store.search(
            query_vector,
            top_k=request.top_k,
            topic_filter=request.topic,
            condition_filter=request.condition,
            specific_condition=request.specific_condition,
            scripture=request.scripture
        )

        # Format response for frontend
        top_result = results[0] if results else None
        similar_results = results[1:] if len(results) > 1 else []

        # 3. Synthesize answer using Gemini with structured JSON output
        answer = None
        suggestions = []
        if results:
            try:
                # Use different models for standard vs deep dive
                if request.deep_dive:
                    # Deep Dive: Use Gemini 2.5 Flash with dynamic thinking for better reasoning
                    generation_config = genai.GenerationConfig(
                        response_mime_type="application/json",
                        temperature=0.7,
                    )
                    model = genai.GenerativeModel(
                        'gemini-2.5-flash',
                        generation_config=generation_config
                    )
                else:
                    # Standard: Use Gemini 2.5 Flash Lite for speed and cost efficiency
                    generation_config = genai.GenerationConfig(
                        response_mime_type="application/json",
                        temperature=0.7,
                    )
                    model = genai.GenerativeModel('gemini-2.5-flash-lite', generation_config=generation_config)

                # Build context - use more results for deep dive
                context_limit = 20 if request.deep_dive else 5
                context_parts = []
                for i, r in enumerate(results[:context_limit], 1):
                    source = r.get('file', '').replace('.mp3', '')
                    context_parts.append(f"[Source {i}: {source}]\n{r['text']}")
                context = "\n\n".join(context_parts)

                # Build prompt based on mode
                task_prompt = DEEP_DIVE_TASK if request.deep_dive else STANDARD_TASK
                system_prompt = BASE_IDENTITY + task_prompt + JSON_FORMAT

                prompt = f"""{system_prompt}

Question: {request.query}

Teaching excerpts:
{context}"""

                response = model.generate_content(prompt)

                # Parse JSON response
                try:
                    import json
                    response_data = json.loads(response.text)
                    answer = response_data.get("answer", "")
                    suggestions = response_data.get("suggestions", [])

                    # Add "Expand" option for standard mode (not deep dive)
                    if not request.deep_dive and suggestions:
                        suggestions = ["✨ Expand on this topic"] + suggestions
                except json.JSONDecodeError:
                    # Fallback: use raw text as answer
                    answer = response.text
                    suggestions = []

            except Exception as e:
                print(f"LLM synthesis error: {e}")
                # Continue without answer if LLM fails

        return {
            "answer": answer,
            "suggestions": suggestions,
            "top_result": top_result,
            "similar_results": similar_results
        }

    except Exception as e:
        print(f"Search error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/audio/{filename:path}")
async def get_audio_url(filename: str):
    """Generates a signed URL for the audio file."""
    if not storage_client:
        raise HTTPException(status_code=500, detail="Storage service unavailable")

    try:
        bucket = storage_client.bucket(BUCKET_NAME)
        # Audio files are at the root of the bucket
        blob = bucket.blob(filename)

        # Generate signed URL valid for 1 hour
        url = blob.generate_signed_url(
            version="v4",
            expiration=datetime.timedelta(hours=1),
            method="GET"
        )

        return {"url": url}

    except Exception as e:
        print(f"Audio URL error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/summarize")
async def summarize_excerpt(request: SummarizeRequest):
    """Generate a summary of an audio excerpt using Gemini."""
    try:
        model = genai.GenerativeModel('gemini-2.5-flash-lite')

        prompt = f"""Summarize this audio excerpt from a Kenneth Hagin teaching and provide a topic hashtag.

Excerpt from "{request.file}" at {request.start_time}:
"{request.text}"

Respond with valid JSON only, no markdown:
{{"summary": "2-3 sentence summary of the main teaching point", "topic": "#SingleWordTopic"}}"""

        response = model.generate_content(prompt)
        response_text = response.text.strip()

        # Parse JSON response
        import json
        try:
            # Remove markdown code blocks if present
            if response_text.startswith("```"):
                response_text = response_text.split("```")[1]
                if response_text.startswith("json"):
                    response_text = response_text[4:]
                response_text = response_text.strip()

            result = json.loads(response_text)
            return {
                "summary": result.get("summary", response_text),
                "topic": result.get("topic", "#Teaching")
            }
        except json.JSONDecodeError:
            # Fallback if JSON parsing fails
            return {"summary": response_text, "topic": "#Teaching"}

    except Exception as e:
        print(f"Summarize error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/sermon-summary")
async def summarize_sermon(request: SermonSummaryRequest):
    """
    Generate a comprehensive summary of an entire sermon by sampling
    segments from the beginning, middle, and end.

    This is more token-efficient than using the full transcript while
    still capturing the overall content and themes.
    """
    # Lazy-load vectors if needed
    if not store._ensure_loaded():
        raise HTTPException(status_code=503, detail="Failed to load search index")

    try:
        # Find all segments for this file
        filename = request.filename

        # Get indices of all segments matching this file
        file_mask = store.filenames == filename
        matching_indices = np.where(file_mask)[0]

        if len(matching_indices) == 0:
            raise HTTPException(status_code=404, detail="Audio file not found in index")

        # Sort by timestamp to ensure correct order
        # Parse timestamps to seconds for sorting
        def parse_timestamp(ts):
            try:
                ts_str = str(ts)
                if ':' in ts_str:
                    parts = ts_str.split(':')
                    if len(parts) == 3:
                        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
                    elif len(parts) == 2:
                        return int(parts[0]) * 60 + float(parts[1])
                return float(ts_str)
            except:
                return 0.0

        timestamps_seconds = [parse_timestamp(store.timestamps[i]) for i in matching_indices]
        sorted_pairs = sorted(zip(matching_indices, timestamps_seconds), key=lambda x: x[1])
        sorted_indices = [pair[0] for pair in sorted_pairs]

        total_segments = len(sorted_indices)
        print(f"Found {total_segments} segments for {filename}")

        # Sample segments: beginning, middle, end (2-3 from each section)
        # This captures intro, main teaching points, and conclusion
        sampled_indices = []

        if total_segments <= 6:
            # For short sermons, use all segments
            sampled_indices = sorted_indices
        else:
            # Beginning: first 2 segments (intro/thesis)
            sampled_indices.extend(sorted_indices[:2])

            # Middle: 2-3 segments from the middle (main content)
            mid_start = total_segments // 3
            mid_end = 2 * total_segments // 3
            middle_indices = sorted_indices[mid_start:mid_end]
            if len(middle_indices) >= 3:
                # Sample evenly from middle
                step = len(middle_indices) // 3
                sampled_indices.extend([middle_indices[step], middle_indices[2*step]])
            elif len(middle_indices) > 0:
                sampled_indices.append(middle_indices[len(middle_indices)//2])

            # End: last 2 segments (conclusion/summary)
            sampled_indices.extend(sorted_indices[-2:])

        # Build context from sampled segments
        context_parts = []
        for i, idx in enumerate(sampled_indices):
            section = "INTRO" if i < 2 else ("MIDDLE" if i < len(sampled_indices) - 2 else "CONCLUSION")
            text = str(store.texts[idx])
            context_parts.append(f"[{section}]\n{text}")

        context = "\n\n".join(context_parts)

        # Calculate approximate sermon duration
        if len(sorted_pairs) > 0:
            duration_seconds = sorted_pairs[-1][1]  # Last segment timestamp
            duration_minutes = int(duration_seconds // 60)
        else:
            duration_minutes = 0

        # Generate summary with Gemini
        model = genai.GenerativeModel('gemini-2.5-flash-lite')

        prompt = f"""Summarize this Kenneth Hagin sermon based on excerpts from the beginning, middle, and end.

Sermon file: "{filename}"
Approximate duration: {duration_minutes} minutes
Number of segments sampled: {len(sampled_indices)} of {total_segments}

Excerpts:
{context}

Provide:
1. A 3-4 sentence summary capturing the main theme and key teaching points
2. A single-word topic hashtag (e.g., #Faith, #Healing, #Prayer)

Respond with valid JSON only:
{{"summary": "Your summary here", "topic": "#Topic"}}"""

        response = model.generate_content(prompt)
        response_text = response.text.strip()

        # Parse JSON response
        try:
            # Remove markdown code blocks if present
            if response_text.startswith("```"):
                response_text = response_text.split("```")[1]
                if response_text.startswith("json"):
                    response_text = response_text[4:]
                response_text = response_text.strip()

            result = json.loads(response_text)
            return {
                "summary": result.get("summary", response_text),
                "topic": result.get("topic", "#Teaching"),
                "duration_minutes": duration_minutes,
                "segments_sampled": len(sampled_indices),
                "total_segments": total_segments
            }
        except json.JSONDecodeError:
            return {
                "summary": response_text,
                "topic": "#Teaching",
                "duration_minutes": duration_minutes,
                "segments_sampled": len(sampled_indices),
                "total_segments": total_segments
            }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Sermon summary error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/transcript")
async def get_transcript(request: TranscriptRequest):
    """
    Get the full transcript for an audio file, returning all segments
    sorted by timestamp for live transcript display.
    """
    # Lazy-load vectors if needed
    if not store._ensure_loaded():
        raise HTTPException(status_code=503, detail="Failed to load search index")

    try:
        filename = request.filename

        # Get indices of all segments matching this file
        file_mask = store.filenames == filename
        matching_indices = np.where(file_mask)[0]

        if len(matching_indices) == 0:
            raise HTTPException(status_code=404, detail="Audio file not found in index")

        # Parse timestamp to seconds
        def parse_timestamp(ts):
            try:
                ts_str = str(ts)
                if ':' in ts_str:
                    parts = ts_str.split(':')
                    if len(parts) == 3:
                        return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
                    elif len(parts) == 2:
                        return int(parts[0]) * 60 + float(parts[1])
                return float(ts_str)
            except:
                return 0.0

        # Build segments with timestamps
        segments = []
        for idx in matching_indices:
            start_seconds = parse_timestamp(store.timestamps[idx])
            segments.append({
                "text": str(store.texts[idx]),
                "start_seconds": start_seconds,
                "start_time": str(store.timestamps[idx])
            })

        # Sort by timestamp
        segments.sort(key=lambda x: x["start_seconds"])

        return {
            "filename": filename,
            "segments": segments,
            "total_segments": len(segments)
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Transcript error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/generate-title")
async def generate_title(request: GenerateTitleRequest):
    """
    Generate a catchy, engaging title from a sermon excerpt summary.
    Used for hero card recommendations.
    """
    try:
        model = genai.GenerativeModel('gemini-2.5-flash-lite')

        prompt = f"""Generate a short, catchy title (3-5 words max, under 35 characters) for this sermon excerpt.

Summary: "{request.summary}"

Requirements:
- MUST be under 35 characters total
- 3-5 words maximum
- Engaging and intriguing
- Capture the main insight
- No quotes or punctuation

Good examples (notice how short):
- "Faith That Moves Mountains"
- "Your Healing Belongs to You"
- "The Power of Speaking Faith"
- "Walking in Divine Health"

Output only the title, nothing else."""

        response = model.generate_content(prompt)
        title = response.text.strip().strip('"').strip("'")

        # Strictly enforce max length for card display
        if len(title) > 40:
            # Try to cut at last space before limit
            cut_title = title[:37]
            last_space = cut_title.rfind(' ')
            if last_space > 20:
                title = cut_title[:last_space] + "..."
            else:
                title = cut_title + "..."

        return {"title": title}

    except Exception as e:
        print(f"Generate title error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/flash-course")
async def flash_course(request: FlashCourseRequest):
    """
    Generate a Flash Course - a structured learning experience with 5 swipeable
    flash cards, each containing a ~100 word teaching with one audio reference.

    Uses enrichment data (parent_topics) to cluster results and pick diverse chapters.
    """
    try:
        # 0. Handle query refinement if there's history
        search_query = request.query
        if request.query_history and len(request.query_history) > 0:
            try:
                rewriter = genai.GenerativeModel('gemini-2.5-flash-lite')
                history_text = " -> ".join(f'"{q}"' for q in request.query_history)
                prompt = f"""You are a search query optimizer for a sermon archive.
The user has been refining their search with this chain:
{history_text} -> "{request.query}"

Combine these into a single, concise keyword search query.
Output only the new query string, nothing else."""

                rewrite_response = rewriter.generate_content(prompt)
                search_query = rewrite_response.text.strip().strip('"')
            except Exception as e:
                print(f"Query rewrite failed: {e}")
                search_query = " ".join(request.query_history + [request.query])

        # 1. Embed the query
        result = genai.embed_content(
            model="models/text-embedding-004",
            content=search_query,
            task_type="retrieval_query"
        )
        query_vector = result['embedding']

        # 2. Search for top 20 results
        results = store.search(query_vector, top_k=20)

        if not results:
            raise HTTPException(status_code=404, detail="No results found for this topic")

        # 3. Select chapters by clustering on parent_topics
        chapters = select_flash_chapters(results)

        if len(chapters) == 0:
            raise HTTPException(status_code=404, detail="Could not generate course chapters")

        # 4. Generate flash cards for each chapter using LLM
        cards = []
        model = genai.GenerativeModel(
            'gemini-2.5-flash-lite',
            generation_config=genai.GenerationConfig(
                response_mime_type="application/json",
                temperature=0.7,
            )
        )

        for chapter in chapters:
            result_data = chapter['result']
            result_index = chapter['result_index']

            # Build prompt with summary and transcript
            prompt = f"""{FLASH_COURSE_CARD}

Topic: {chapter['topic']}
Pre-computed summary: {result_data.get('summary', 'No summary available')}
Transcript: {result_data.get('text', '')}"""

            try:
                response = model.generate_content(prompt)
                card_data = json.loads(response.text)

                cards.append({
                    "title": card_data.get("title", chapter['topic']),
                    "teaching": card_data.get("teaching", result_data.get('summary', '')),
                    "quote": card_data.get("quote", ""),
                    "scripture_ids": result_data.get("scripture_ids", []),
                    "result_index": result_index
                })
            except Exception as e:
                print(f"Card generation error for chapter {chapter['topic']}: {e}")
                # Fallback: use pre-computed summary
                cards.append({
                    "title": chapter['topic'],
                    "teaching": result_data.get('summary', result_data.get('text', '')[:200]),
                    "quote": "",
                    "scripture_ids": result_data.get("scripture_ids", []),
                    "result_index": result_index
                })

        # 5. Generate course title
        course_title = search_query.title()

        return {
            "course_title": course_title,
            "cards": cards,
            "results": results  # Include all results for audio playback
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"Flash course error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def select_flash_chapters(results: List[dict], max_chapters: int = 5) -> List[dict]:
    """
    Group results by parent_topics and pick the best clip from each cluster.
    This ensures diversity across different teaching aspects.
    """
    # Group by primary topic (first in parent_topics list)
    topic_groups = defaultdict(list)
    for i, r in enumerate(results):
        parent_topics = r.get('parent_topics', [])
        primary_topic = parent_topics[0] if parent_topics else 'General'
        topic_groups[primary_topic].append((i, r))

    # Pick highest-scoring clip from each topic group
    chapters = []
    for topic, clips in topic_groups.items():
        best_clip = max(clips, key=lambda x: x[1]['score'])
        chapters.append({
            'topic': topic,
            'result_index': best_clip[0],
            'result': best_clip[1]
        })

    # Sort by score and take top N
    chapters.sort(key=lambda x: x['result']['score'], reverse=True)
    return chapters[:max_chapters]