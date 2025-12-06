"""
GCS Signed URL generation for audio streaming.
"""
import os
from datetime import timedelta
from google.cloud import storage
from .core import GCS_BUCKET_NAME

# GCS client (lazily initialized)
_storage_client = None


def get_storage_client():
    """Get or create GCS client."""
    global _storage_client
    if _storage_client is None:
        _storage_client = storage.Client()
    return _storage_client


def generate_signed_url(filename: str, expiration_minutes: int = 60) -> str:
    """
    Generate a signed URL for streaming audio from GCS.

    Args:
        filename: The audio file name in the bucket
        expiration_minutes: How long the URL should be valid

    Returns:
        Signed URL string that can be used directly in audio player
    """
    client = get_storage_client()
    bucket = client.bucket(GCS_BUCKET_NAME)
    blob = bucket.blob(filename)

    url = blob.generate_signed_url(
        version="v4",
        expiration=timedelta(minutes=expiration_minutes),
        method="GET",
    )

    return url


def check_file_exists(filename: str) -> bool:
    """Check if a file exists in the GCS bucket."""
    client = get_storage_client()
    bucket = client.bucket(GCS_BUCKET_NAME)
    blob = bucket.blob(filename)
    return blob.exists()
