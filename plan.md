# Distributed Whisper Transcription Cluster on GCP Spot GPUs

## 🎯 Objective

Transcribe ~1,050 hours of audio files stored in Google Cloud Storage using 3 parallel NVIDIA T4 Spot instances running `faster-whisper-large-v3-turbo`.

| Metric | Value |
|--------|-------|
| Target Cost | ~$2.00 |
| Target Time | ~6 hours |
| Workers | 3 x T4 Spot VMs |
| Model | faster-whisper-large-v3-turbo |

## Prerequisites

- [x] Google Cloud Project with Billing Enabled (Project: `hagin-480221`)
- [ ] Quota Approval for 4+ Preemptible NVIDIA T4 GPUs in `us-central1`
- [x] Source Audio in GCS Bucket (`gs://hagin-audio-archive` - 1,050 files, 26GB)

---

## 🛠️ Phase 1: Infrastructure Setup

### 1.1 Set Project
```bash
gcloud config set project hagin-480221
```

### 1.2 Create 3 Spot VMs with T4 GPUs

**Worker 1:**
```bash
gcloud compute instances create whisper-worker-1 \
    --zone=us-central1-a \
    --machine-type=n1-standard-4 \
    --accelerator=type=nvidia-tesla-t4,count=1 \
    --boot-disk-size=100GB \
    --boot-disk-type=pd-ssd \
    --image-family=pytorch-2-0-cu118 \
    --image-project=deeplearning-platform-release \
    --maintenance-policy=TERMINATE \
    --scopes=https://www.googleapis.com/auth/cloud-platform \
    --metadata="install-nvidia-driver=True,proxy-mode=project_editors" \
    --preemptible
```

**Worker 2:**
```bash
gcloud compute instances create whisper-worker-2 \
    --zone=us-central1-a \
    --machine-type=n1-standard-4 \
    --accelerator=type=nvidia-tesla-t4,count=1 \
    --boot-disk-size=100GB \
    --boot-disk-type=pd-ssd \
    --image-family=pytorch-2-0-cu118 \
    --image-project=deeplearning-platform-release \
    --maintenance-policy=TERMINATE \
    --scopes=https://www.googleapis.com/auth/cloud-platform \
    --metadata="install-nvidia-driver=True,proxy-mode=project_editors" \
    --preemptible
```

**Worker 3:**
```bash
gcloud compute instances create whisper-worker-3 \
    --zone=us-central1-a \
    --machine-type=n1-standard-4 \
    --accelerator=type=nvidia-tesla-t4,count=1 \
    --boot-disk-size=100GB \
    --boot-disk-type=pd-ssd \
    --image-family=pytorch-2-0-cu118 \
    --image-project=deeplearning-platform-release \
    --maintenance-policy=TERMINATE \
    --scopes=https://www.googleapis.com/auth/cloud-platform \
    --metadata="install-nvidia-driver=True,proxy-mode=project_editors" \
    --preemptible
```

**Why these settings:**
- `preemptible`: Triggers ~$0.08/hr Spot pricing
- `pytorch-2-0-cu118`: CUDA drivers + Python pre-installed
- `scopes`: Gives VM permission to read/write GCS buckets

---

## 💻 Phase 2: Environment Setup (Run on ALL 3 Workers)

SSH into each VM and run:

```bash
# 1. Update and Install Dependencies
sudo apt-get update
sudo apt-get install -y ffmpeg

# 2. Install Python Libraries
pip install faster-whisper google-cloud-storage

# 3. Create Local Directories
mkdir -p transcription_workspace/model
mkdir -p transcription_workspace/output
cd transcription_workspace

# 4. Pre-Download the Model
python3 -c "from faster_whisper import WhisperModel; model = WhisperModel('deepdml/faster-whisper-large-v3-turbo-ct2', device='cuda', compute_type='float16', download_root='./model')"
```

---

## 🧠 Phase 3: Create the Transcription Script

Create `transcribe_sharded.py` on all 3 VMs:

```python
import os
import math
import json
import time
from pathlib import Path
from google.cloud import storage
from faster_whisper import WhisperModel

# --- CONFIGURATION ---
BUCKET_NAME = "hagin-audio-archive"
OUTPUT_FOLDER = "transcripts_v3_turbo"
MODEL_PATH = "./model"

# WORKER CONFIG (Passed via Environment Variables)
WORKER_INDEX = int(os.environ.get("WORKER_INDEX", 0))
TOTAL_WORKERS = int(os.environ.get("TOTAL_WORKERS", 1))

def format_timestamp(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"

def transcribe_sharded():
    print(f"🚀 Worker {WORKER_INDEX + 1}/{TOTAL_WORKERS} Starting...")

    # 1. Initialize Google Storage
    client = storage.Client()
    bucket = client.bucket(BUCKET_NAME)

    # 2. List All Audio Files (Alphabetical Order ensures consistent sharding)
    print("Listing files from GCS...")
    blobs = list(client.list_blobs(BUCKET_NAME))
    audio_files = sorted([b.name for b in blobs if b.name.lower().endswith(('.mp3', '.m4a', '.wav'))])

    # 3. Calculate My Shard
    total_files = len(audio_files)
    chunk_size = math.ceil(total_files / TOTAL_WORKERS)
    start_idx = WORKER_INDEX * chunk_size
    end_idx = min(start_idx + chunk_size, total_files)
    my_batch = audio_files[start_idx:end_idx]

    print(f"📊 Total Files: {total_files}")
    print(f"👉 My Assignment: Files {start_idx} to {end_idx} ({len(my_batch)} files)")

    # 4. Load Model
    print("🧠 Loading Whisper Model...")
    model = WhisperModel(MODEL_PATH, device="cuda", compute_type="float16")

    # 5. Processing Loop
    for i, blob_name in enumerate(my_batch):
        output_filename = f"{OUTPUT_FOLDER}/{blob_name}.json"

        # CHECK: Does output already exist? (Resume Capability)
        if bucket.blob(output_filename).exists():
            print(f"⏭️ Skipping {blob_name} (Already Exists)")
            continue

        print(f"🎧 Processing [{i+1}/{len(my_batch)}]: {blob_name}")
        start_time = time.time()

        try:
            # Download to temp file
            temp_local_filename = "temp_audio.mp3"
            blob = bucket.blob(blob_name)
            blob.download_to_filename(temp_local_filename)

            # Transcribe
            segments, info = model.transcribe(
                temp_local_filename,
                beam_size=5,
                vad_filter=True,
                vad_parameters=dict(min_silence_duration_ms=500)
            )

            # Format Results
            transcript_data = {
                "file": blob_name,
                "duration": info.duration,
                "segments": []
            }

            for segment in segments:
                transcript_data["segments"].append({
                    "start": format_timestamp(segment.start),
                    "end": format_timestamp(segment.end),
                    "text": segment.text.strip()
                })

            # Upload JSON to GCS
            output_blob = bucket.blob(output_filename)
            output_blob.upload_from_string(
                json.dumps(transcript_data, indent=2, ensure_ascii=False),
                content_type="application/json"
            )

            # Cleanup
            os.remove(temp_local_filename)

            duration = time.time() - start_time
            print(f"✅ Done in {duration:.1f}s (Speed: {info.duration/duration:.1f}x)")

        except Exception as e:
            print(f"❌ ERROR on {blob_name}: {e}")

if __name__ == "__main__":
    transcribe_sharded()
```

---

## 🚀 Phase 4: Execution

Start the job on each worker using `nohup`:

**On Worker 1:**
```bash
export WORKER_INDEX=0
export TOTAL_WORKERS=3
nohup python3 transcribe_sharded.py > worker1.log 2>&1 &
```

**On Worker 2:**
```bash
export WORKER_INDEX=1
export TOTAL_WORKERS=3
nohup python3 transcribe_sharded.py > worker2.log 2>&1 &
```

**On Worker 3:**
```bash
export WORKER_INDEX=2
export TOTAL_WORKERS=3
nohup python3 transcribe_sharded.py > worker3.log 2>&1 &
```

---

## 🛡️ Phase 5: Monitoring & Cleanup

### Check Progress
```bash
tail -f worker1.log
```

### If Spot VM Gets Preempted
1. Go to Cloud Console -> Compute Engine
2. Select stopped VM -> Click **Start/Resume**
3. SSH in and re-run the Phase 4 command for that worker
4. Script automatically resumes from where it left off

### When Finished
1. Verify all JSONs:
   ```bash
   gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/ | wc -l
   ```

2. **DELETE VMs IMMEDIATELY** to stop billing:
   ```bash
   gcloud compute instances delete whisper-worker-1 whisper-worker-2 whisper-worker-3 --zone=us-central1-a
   ```

---

## 📊 Cost Breakdown

| Resource | Rate | Duration | Cost |
|----------|------|----------|------|
| T4 Spot VM (x3) | $0.08/hr | 6 hrs | $1.44 |
| Boot Disk (100GB x3) | ~$0.04/hr | 6 hrs | $0.24 |
| Network Egress | Minimal | - | ~$0.10 |
| **Total** | | | **~$1.78** |

---

## 🔧 Implementation Steps (What Claude Will Do)

1. **Check GPU Quota** - Verify T4 quota in us-central1
2. **Create VMs** - Run the 3 gcloud commands
3. **Setup Script** - Create `transcribe_sharded.py` locally
4. **Upload Script** - Copy to each VM via gcloud scp
5. **Run Setup** - Execute environment setup on each VM
6. **Start Jobs** - Run the nohup commands on each worker
7. **Monitor** - Check progress periodically
8. **Cleanup** - Delete VMs when complete

---

## Post-Transcription: Vectorization

After transcripts are complete in `gs://hagin-audio-archive/transcripts_v3_turbo/`:

1. Download transcripts locally:
   ```bash
   gsutil -m cp -r gs://hagin-audio-archive/transcripts_v3_turbo/ transcripts/
   ```

2. Run vectorization:
   ```bash
   python vectorize.py vectorize
   ```

3. Test search:
   ```bash
   python vectorize.py search -q "faith and healing" -k 5
   ```
