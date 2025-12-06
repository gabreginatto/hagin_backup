# Whisper Transcription on GCP Spot GPU

Transcribe ~1,050 hours of audio using 1 NVIDIA T4 Spot VM.

**Target Cost:** ~$2.00
**Target Time:** ~6 hours

## Prerequisites

### 1. Request GPU Quota (REQUIRED FIRST)

You need to request T4 GPU quota before creating VMs:

1. Go to: https://console.cloud.google.com/iam-admin/quotas?project=hagin-480221
2. Filter by: `nvidia-tesla-t4`
3. Select the row for `us-central1` region
4. Click "Edit Quotas"
5. Request limit: `1`
6. Add justification: "Batch audio transcription project using Whisper model"
7. Submit and wait for approval (usually 24-48 hours)

Alternatively, use the CLI:
```bash
gcloud compute regions describe us-central1 --format="value(quotas)" | grep -i gpu
```

### 2. Verify GCS Bucket

Confirm your audio files are in the bucket:
```bash
gsutil ls gs://hagin-audio-archive/ | head -10
gsutil du -sh gs://hagin-audio-archive/
```

## Usage

### Full Automated Deployment

Once GPU quota is approved, run:
```bash
cd gcp_whisper_cluster
./orchestrate.sh deploy
```

This will:
1. Create 3 T4 Spot VMs
2. Install dependencies and download Whisper model
3. Start transcription jobs on all workers

### Monitor Progress

```bash
./orchestrate.sh status
```

Or check GCS directly:
```bash
gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/ | wc -l
```

### Handle Preemption

If a Spot VM gets preempted (stopped by GCP):
```bash
./orchestrate.sh restart
```

This restarts stopped VMs and resumes transcription (script auto-skips completed files).

### Cleanup (IMPORTANT!)

When transcription is complete, **DELETE VMs IMMEDIATELY** to stop billing:
```bash
./orchestrate.sh cleanup
```

## Post-Transcription

After all transcripts are in GCS:

1. Download transcripts:
   ```bash
   gsutil -m cp -r gs://hagin-audio-archive/transcripts_v3_turbo/ ../transcripts/
   ```

2. Run vectorization:
   ```bash
   cd ..
   source venv/bin/activate
   python vectorize.py vectorize
   ```

3. Test search:
   ```bash
   python vectorize.py search -q "faith and healing" -k 5
   ```

## Cost Breakdown

| Resource | Rate | Duration | Cost |
|----------|------|----------|------|
| T4 Spot VM (x3) | $0.08/hr | 6 hrs | $1.44 |
| Boot Disk (100GB x3) | ~$0.04/hr | 6 hrs | $0.24 |
| Network Egress | Minimal | - | ~$0.10 |
| **Total** | | | **~$1.78** |

## Troubleshooting

### "QUOTA_EXCEEDED" Error
GPU quota not approved yet. Check quota status in Cloud Console.

### VM Gets Preempted Frequently
Spot VMs can be preempted when demand is high. The script has resume capability - just run `./orchestrate.sh restart`.

### Transcription Errors
Check worker logs:
```bash
gcloud compute ssh whisper-worker-1 --zone=us-central1-a --command="tail -50 ~/worker.log"
```

### Verify Completion
```bash
# Count files in bucket
gsutil ls gs://hagin-audio-archive/*.mp3 | wc -l
# Count completed transcripts
gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/*.json | wc -l
```
