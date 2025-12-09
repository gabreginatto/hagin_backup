"""
LLM synthesis using Gemini 2.5 Flash for RAG answers.
"""
import os
import google.generativeai as genai

# Configure Gemini
_model = None


def get_model():
    """Get or create Gemini model (lazy initialization)."""
    global _model
    if _model is None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY not set in environment")
        genai.configure(api_key=api_key)
        _model = genai.GenerativeModel("gemini-2.5-flash")
    return _model


SYSTEM_PROMPT = """You are an AI assistant that answers questions based on Kenneth E. Hagin's teachings.

You will be given relevant excerpts from Hagin's sermons and teachings. Your job is to:
1. Synthesize these excerpts into a thorough, helpful answer
2. Stay faithful to Hagin's actual teachings - don't add your own theological opinions
3. Write in a warm, conversational tone similar to how Hagin spoke to his audiences
4. If the excerpts don't directly address the question, acknowledge this and share what's most relevant
5. Give complete, substantive answers (4-8 sentences) that really explain the concept
6. When Hagin used memorable phrases or illustrations, include them to make the answer engaging

Remember: You're helping people understand what Hagin taught in a conversational way, like you're explaining it to a friend."""


def synthesize_answer(query: str, segments: list[dict]) -> str:
    """
    Use Gemini to synthesize a coherent answer from retrieved segments.

    Args:
        query: The user's question
        segments: List of retrieved segments with 'text', 'file', 'series' keys

    Returns:
        Synthesized answer string
    """
    if not segments:
        return "I couldn't find relevant teachings on that topic."

    # Build context from segments
    context_parts = []
    for i, seg in enumerate(segments[:5], 1):  # Use top 5 segments
        source = seg.get("series", seg.get("file", "Unknown"))
        context_parts.append(f"[{i}] From \"{source}\":\n\"{seg['text']}\"")

    context = "\n\n".join(context_parts)

    prompt = f"""Based on these excerpts from Kenneth Hagin's teachings, answer the following question.

QUESTION: {query}

RELEVANT EXCERPTS:
{context}

Provide a helpful answer based on what Hagin taught. If the excerpts don't directly address the question, say so and share what's most relevant."""

    try:
        model = get_model()
        response = model.generate_content(
            prompt,
            generation_config=genai.GenerationConfig(
                temperature=0.7,
                max_output_tokens=1024,  # Gemini 2.5 Flash needs room for thinking
            ),
        )
        # Gemini 2.5 Flash may return multi-part responses (with "thinking" parts)
        # Try simple accessor first, fall back to manual extraction
        try:
            return response.text.strip()
        except ValueError:
            # Multi-part response - extract text from all parts
            text_parts = []
            for part in response.candidates[0].content.parts:
                if hasattr(part, 'text') and part.text:
                    text_parts.append(part.text)
            return " ".join(text_parts).strip()
    except Exception as e:
        print(f"Gemini synthesis failed: {e}")
        # Fall back to just returning the top segment
        return segments[0]["text"] if segments else "Unable to generate answer."
