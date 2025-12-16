#!/bin/bash
# =============================================================================
# Deploy Parallel Summary Generation to 8 GCP VMs
# =============================================================================
# Spins up 8 VMs, each processing ~11,200 segments in parallel.
# Results are saved to GCS and merged when all complete.
#
# Usage:
#   ./deploy_summaries_parallel.sh
#
# Prerequisites:
#   - Enrichment must be complete (gs://hagin-audio-archive/enriched/enriched_metadata.json)
#   - GEMINI_API_KEY environment variable set
#
# Time: ~2.5 hours (vs 20 hours with 1 VM)
# Cost: ~$4.50 total (API: $4, VMs: $0.50)
# =============================================================================

set -e

# Configuration
PROJECT_ID="hagin-480221"
ZONE="us-central1-a"
VM_PREFIX="summary-vm"
MACHINE_TYPE="e2-small"
BUCKET="hagin-audio-archive"
NUM_VMS=8
TOTAL_SEGMENTS=89581

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Parallel Summary Generation (8 VMs)${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "Project:      ${YELLOW}${PROJECT_ID}${NC}"
echo -e "VMs:          ${YELLOW}${NUM_VMS} x ${MACHINE_TYPE}${NC}"
echo -e "Zone:         ${YELLOW}${ZONE}${NC}"
echo -e "Segments:     ${YELLOW}${TOTAL_SEGMENTS}${NC} (~${YELLOW}$((TOTAL_SEGMENTS / NUM_VMS))${NC} per VM)"
echo ""

# Check GEMINI_API_KEY
if [ -z "$GEMINI_API_KEY" ]; then
    echo -e "${RED}ERROR: GEMINI_API_KEY not set${NC}"
    echo "Run: export GEMINI_API_KEY='your-key-here'"
    exit 1
fi
echo -e "${GREEN}Gemini API key found${NC}"

# Check if enrichment is complete
echo ""
echo "Checking if enrichment is complete..."
if ! gsutil -q stat "gs://${BUCKET}/enriched/enriched_metadata.json"; then
    echo -e "${RED}ERROR: Enrichment not complete!${NC}"
    echo "File not found: gs://${BUCKET}/enriched/enriched_metadata.json"
    echo "Wait for enrichment to finish first."
    exit 1
fi
echo -e "${GREEN}Enrichment data found${NC}"

# Calculate segment ranges for each VM
echo ""
echo -e "${CYAN}Segment partitions:${NC}"
SEGMENTS_PER_VM=$((TOTAL_SEGMENTS / NUM_VMS))
RANGES=()
for i in $(seq 0 $((NUM_VMS - 1))); do
    START=$((i * SEGMENTS_PER_VM))
    if [ $i -eq $((NUM_VMS - 1)) ]; then
        END=$TOTAL_SEGMENTS
    else
        END=$(((i + 1) * SEGMENTS_PER_VM))
    fi
    RANGES+=("$START:$END")
    echo "  VM $i: segments $START - $END ($((END - START)) segments)"
done

# Confirm
echo ""
echo -e "${YELLOW}Estimated time: ~2.5 hours${NC}"
echo -e "${YELLOW}Estimated cost: ~$4.50 (API: $4, VMs: $0.50)${NC}"
echo ""
read -p "Create ${NUM_VMS} VMs and start summary generation? [y/N]: " confirm
if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
    echo "Aborted."
    exit 1
fi

# Delete existing VMs if any
echo ""
echo "Cleaning up any existing summary VMs..."
for i in $(seq 0 $((NUM_VMS - 1))); do
    VM_NAME="${VM_PREFIX}-${i}"
    if gcloud compute instances describe $VM_NAME --zone=$ZONE --project=$PROJECT_ID &>/dev/null; then
        echo "  Deleting $VM_NAME..."
        gcloud compute instances delete $VM_NAME --zone=$ZONE --project=$PROJECT_ID --quiet
    fi
done

# Create VMs in parallel
echo ""
echo -e "${GREEN}Creating ${NUM_VMS} VMs...${NC}"

for i in $(seq 0 $((NUM_VMS - 1))); do
    VM_NAME="${VM_PREFIX}-${i}"
    RANGE="${RANGES[$i]}"
    START_IDX=$(echo $RANGE | cut -d: -f1)
    END_IDX=$(echo $RANGE | cut -d: -f2)

    echo "  Creating $VM_NAME (segments $START_IDX-$END_IDX)..."

    gcloud compute instances create $VM_NAME \
        --project=$PROJECT_ID \
        --zone=$ZONE \
        --machine-type=$MACHINE_TYPE \
        --image-family=debian-12 \
        --image-project=debian-cloud \
        --boot-disk-size=20GB \
        --scopes=cloud-platform \
        --metadata=gemini-api-key="$GEMINI_API_KEY",vm-index="$i",start-idx="$START_IDX",end-idx="$END_IDX",bucket="$BUCKET" \
        --metadata-from-file=startup-script=startup_summaries.sh \
        --async &
done

# Wait for all VM creations
wait
echo ""
echo -e "${GREEN}All VMs created!${NC}"

# Wait a moment for VMs to initialize
sleep 10

# Show status
echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Summary Generation Started!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "VMs are initializing and will start processing shortly."
echo ""
echo -e "${YELLOW}Useful commands:${NC}"
echo ""
echo "  # Check progress on all VMs:"
echo "  for i in \$(seq 0 7); do echo \"=== VM \$i ===\"; gcloud compute ssh ${VM_PREFIX}-\$i --zone=${ZONE} --command=\"tail -5 /var/log/summaries.log\" 2>/dev/null; done"
echo ""
echo "  # Watch specific VM:"
echo "  gcloud compute ssh ${VM_PREFIX}-0 --zone=${ZONE} --command=\"tail -f /var/log/summaries.log\""
echo ""
echo "  # Check GCS for completed partitions:"
echo "  gsutil ls gs://${BUCKET}/summaries/"
echo ""
echo "  # When all complete, merge results:"
echo "  python scripts/cloud/merge_summaries.py"
echo ""
echo "  # Delete all VMs:"
echo "  for i in \$(seq 0 7); do gcloud compute instances delete ${VM_PREFIX}-\$i --zone=${ZONE} --quiet & done"
echo ""
echo -e "${GREEN}Results will be saved to:${NC}"
echo "  gs://${BUCKET}/summaries/summaries_partition_0.json"
echo "  gs://${BUCKET}/summaries/summaries_partition_1.json"
echo "  ... (8 files total)"
echo ""
