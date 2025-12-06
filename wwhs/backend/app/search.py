"""
Vector search logic using cosine similarity.
"""
import numpy as np
import google.generativeai as genai
from .core import get_embeddings, GEMINI_API_KEY

# Configure Gemini
genai.configure(api_key=GEMINI_API_KEY)


def embed_query(query: str) -> np.ndarray:
    """Create embedding for a search query."""
    result = genai.embed_content(
        model="models/text-embedding-004",
        content=query,
        task_type="retrieval_query",
    )
    return np.array(result["embedding"], dtype=np.float32)


def search(query: str, top_k: int = 5) -> list[dict]:
    """
    Search for similar segments using cosine similarity.

    Returns list of results with text, file, timestamp, and score.
    """
    data = get_embeddings()
    vectors = data["vectors"]

    # Embed the query
    query_vector = embed_query(query)

    # Compute cosine similarity using dot product (vectors are normalized)
    # If not normalized, we'd need: dot / (norm_q * norm_docs)
    scores = np.dot(vectors, query_vector)

    # Get top-K indices
    top_indices = np.argsort(scores)[::-1][:top_k]

    results = []
    for idx in top_indices:
        results.append({
            "text": str(data["texts"][idx]),
            "file": str(data["files"][idx]),
            "start_time": str(data["timestamps"][idx]),
            "start_seconds": float(data["start_seconds"][idx]),
            "series": str(data["series"][idx]),
            "score": float(scores[idx]),
        })

    return results
