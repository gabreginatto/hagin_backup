import os
import json
import datetime
from pathlib import Path
from typing import Optional, List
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
from .prompts import BASE_IDENTITY, STANDARD_TASK, DEEP_DIVE_TASK, JSON_FORMAT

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

class SummarizeRequest(BaseModel):
    text: str
    file: str
    start_time: str

# --- ROUTES ---

@app.on_event("startup")
async def startup_event():
    """Load vectors into memory on startup."""
    store.load()

@app.get("/health")
def health_check():
    return {"status": "ok", "vectors_loaded": store.loaded}

@app.post("/api/search")
async def search(request: SearchRequest):
    if not store.loaded:
        raise HTTPException(status_code=503, detail="Search index not ready")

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

        # 2. Search local store
        results = store.search(query_vector, top_k=request.top_k)

        # Format response for frontend
        top_result = results[0] if results else None
        similar_results = results[1:] if len(results) > 1 else []

        # 3. Synthesize answer using Gemini with structured JSON output
        answer = None
        suggestions = []
        if results:
            try:
                # Configure for JSON output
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