"""
GCS URL generation for audio streaming.
Uses signed URLs with service account for secure audio streaming.
"""
import os
from datetime import timedelta
from urllib.parse import quote
from google.cloud import storage
from google.oauth2 import service_account
from .core import GCS_BUCKET_NAME

# GCS client (lazily initialized)
_storage_client = None
_signing_credentials = None
_credentials_checked = False


def get_storage_client():
    """Get or create GCS client."""
    global _storage_client
    if _storage_client is None:
        _storage_client = storage.Client()
    return _storage_client


def get_signing_credentials():
    """Get service account credentials for signing URLs (lazy load)."""
    global _signing_credentials, _credentials_checked
    if not _credentials_checked:
        _credentials_checked = True
        key_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
        if key_path:
            try:
                _signing_credentials = service_account.Credentials.from_service_account_file(
                    key_path
                )
                print(f"Loaded signing credentials from {key_path}")
            except Exception as e:
                print(f"Could not load service account for signing: {e}")
        else:
            print("Warning: GOOGLE_APPLICATION_CREDENTIALS not set, signed URLs unavailable")
    return _signing_credentials


def generate_signed_url(filename: str, expiration_minutes: int = 60) -> str:
    """
    Generate a URL for streaming audio from GCS.

    Falls back to public URL if signed URL generation fails.

    Args:
        filename: The audio file name in the bucket (at root level)
        expiration_minutes: How long the URL should be valid (for signed URLs)

    Returns:
        URL string that can be used directly in audio player
    """
    # Audio files are at root of bucket (no audio/ prefix)
    blob_path = filename

    # Try signed URL with service account credentials
    signing_creds = get_signing_credentials()
    if signing_creds:
        try:
            client = get_storage_client()
            bucket = client.bucket(GCS_BUCKET_NAME)
            blob = bucket.blob(blob_path)

            url = blob.generate_signed_url(
                version="v4",
                expiration=timedelta(minutes=expiration_minutes),
                method="GET",
                credentials=signing_creds,
            )
            return url
        except Exception as e:
            print(f"Signed URL generation failed: {e}")

    # Fall back to public URL (requires bucket to have public read access)
    encoded_path = quote(blob_path, safe='/')
    return f"https://storage.googleapis.com/{GCS_BUCKET_NAME}/{encoded_path}"


def check_file_exists(filename: str) -> bool:
    """Check if a file exists in the GCS bucket."""
    client = get_storage_client()
    bucket = client.bucket(GCS_BUCKET_NAME)
    blob = bucket.blob(filename)
    return blob.exists()
