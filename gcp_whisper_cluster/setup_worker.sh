#!/bin/bash
# Setup script for Whisper transcription worker VM
# Run this on each VM after creation

set -e  # Exit on error

echo "=========================================="
echo "Setting up Whisper Transcription Worker"
echo "=========================================="

# 1. Update system and install ffmpeg
echo ""
echo "[1/5] Installing system dependencies..."
sudo apt-get update -qq
sudo apt-get install -y ffmpeg

# 2. Install Python libraries
echo ""
echo "[2/5] Installing Python libraries..."
pip install --quiet faster-whisper google-cloud-storage tqdm

# 3. Create workspace
echo ""
echo "[3/5] Creating workspace..."
mkdir -p ~/transcription_workspace
cd ~/transcription_workspace

# 4. Download the transcription script from local machine
# (This will be copied by the orchestrator)
echo ""
echo "[4/5] Transcription script should be copied by orchestrator..."

# 5. Pre-download the Whisper model
echo ""
echo "[5/5] Pre-downloading Whisper model (this takes ~2 minutes)..."
python3 -c "
from faster_whisper import WhisperModel
print('Downloading model...')
model = WhisperModel('deepdml/faster-whisper-large-v3-turbo-ct2', device='cuda', compute_type='float16')
print('Model downloaded and loaded successfully!')
"

echo ""
echo "=========================================="
echo "Setup Complete!"
echo "=========================================="
echo ""
echo "To start transcription, run:"
echo "  export WORKER_INDEX=<0, 1, or 2>"
echo "  export TOTAL_WORKERS=3"
echo "  nohup python3 transcribe_sharded.py > worker.log 2>&1 &"
echo ""
