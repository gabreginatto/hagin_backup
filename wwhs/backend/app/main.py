"""
FastAPI application entry point.
"""
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .search import search
from .storage import generate_signed_url, check_file_exists
from .core import load_embeddings

app = FastAPI(
    title="WWHS API",
    description="What Would Hagin Say - Semantic search through Kenneth Hagin teachings",
    version="1.0.0",
)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure properly for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SearchRequest(BaseModel):
    query: str


class SearchResult(BaseModel):
    text: str
    file: str
    start_time: str
    start_seconds: float
    series: str
    score: float
    audio_url: str | None = None


class SearchResponse(BaseModel):
    top_result: SearchResult | None
    similar_results: list[SearchResult]


@app.on_event("startup")
async def startup():
    """Load embeddings on startup."""
    load_embeddings()


@app.get("/health")
async def health():
    """Health check endpoint."""
    return {"status": "ok"}


@app.post("/api/search", response_model=SearchResponse)
async def api_search(request: SearchRequest):
    """
    Search for relevant Hagin teachings.

    Returns the top result with audio URL and similar results.
    """
    if not request.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")

    try:
        results = search(request.query, top_k=6)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Search failed: {str(e)}")

    if not results:
        return SearchResponse(top_result=None, similar_results=[])

    # Add signed URL to top result
    top = results[0]
    try:
        top["audio_url"] = generate_signed_url(top["file"])
    except Exception:
        top["audio_url"] = None

    # Add signed URLs to similar results too
    similar = []
    for r in results[1:]:
        try:
            r["audio_url"] = generate_signed_url(r["file"])
        except Exception:
            r["audio_url"] = None
        similar.append(SearchResult(**r))

    return SearchResponse(
        top_result=SearchResult(**top),
        similar_results=similar,
    )


@app.get("/api/audio/{filename:path}")
async def get_audio_url(filename: str):
    """
    Get a signed URL for an audio file.

    Returns a URL that can be used directly in an audio player.
    """
    if not check_file_exists(filename):
        raise HTTPException(status_code=404, detail="Audio file not found")

    url = generate_signed_url(filename)
    return {"url": url, "filename": filename}
