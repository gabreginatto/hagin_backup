#!/bin/bash
# Retry loop to create L4 GPU VM

max_attempts=30
attempt=0

while [ $attempt -lt $max_attempts ]; do
  for zone in us-central1-a us-central1-b us-central1-c; do
    attempt=$((attempt + 1))
    echo "Attempt $attempt: Trying $zone..."

    if gcloud compute instances create whisper-worker-1 \
      --zone=$zone \
      --machine-type=g2-standard-4 \
      --accelerator=type=nvidia-l4,count=1 \
      --boot-disk-size=100GB \
      --boot-disk-type=pd-ssd \
      --image-family=pytorch-2-7-cu128-ubuntu-2204-nvidia-570 \
      --image-project=deeplearning-platform-release \
      --maintenance-policy=TERMINATE \
      --scopes=https://www.googleapis.com/auth/cloud-platform \
      --metadata=install-nvidia-driver=True 2>&1; then
      echo "SUCCESS! whisper-worker-1 created in $zone"
      echo "WORKING_ZONE=$zone"
      exit 0
    else
      echo "Failed in $zone, waiting 10 seconds..."
      sleep 10
    fi
  done
done

echo "Failed after $max_attempts attempts"
exit 1
