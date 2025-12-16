#!/bin/bash
# =============================================================================
# Deploy Parallel Summary Generation to 10 GCP VMs
# =============================================================================
# Spins up 10 VMs, each processing ~8,958 segments in parallel.
# Results are saved to GCS and merged when all complete.
#
# Usage:
#   ./deploy_summaries_10vm.sh
#
# Prerequisites:
#   - Enrichment must be complete (gs://hagin-audio-archive/enriched/enriched_metadata_final.json)
#   - GEMINI_API_KEY environment variable set
#
# Time: ~1 hour (with 10 parallel VMs)
# Cost: ~$6.65 total (API: $6.34, VMs: $0.30)
# =============================================================================

set -e

# Configuration
PROJECT_ID="hagin-480221"
ZONE="us-central1-a"
VM_PREFIX="summary-vm"
MACHINE_TYPE="e2-small"
BUCKET="hagin-audio-archive"
NUM_VMS=10
TOTAL_SEGMENTS=89581

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Parallel Summary Generation (10 VMs)${NC}"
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
echo -e "${GREEN}✓ Gemini API key found${NC}"

# Check if enrichment is complete (use enriched_metadata_final.json)
echo ""
echo "Checking if enrichment is complete..."
if ! gsutil -q stat "gs://${BUCKET}/enriched/enriched_metadata_final.json"; then
    echo -e "${RED}ERROR: Enrichment not complete!${NC}"
    echo "File not found: gs://${BUCKET}/enriched/enriched_metadata_final.json"
    echo "Upload it first: gsutil cp enriched/enriched_metadata_final.json gs://${BUCKET}/enriched/"
    exit 1
fi
echo -e "${GREEN}✓ Enrichment data found${NC}"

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
echo -e "${YELLOW}Estimated time: ~1 hour${NC}"
echo -e "${YELLOW}Estimated cost: ~\$6.65 (API: \$6.34, VMs: \$0.30)${NC}"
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

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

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
        --metadata-from-file=startup-script="${SCRIPT_DIR}/startup_summaries_v2.sh" \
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
echo "VMs will AUTO-DELETE after completing their partition."
echo ""
echo -e "${YELLOW}Useful commands:${NC}"
echo ""
echo "  # Check progress on all VMs:"
echo "  for i in \$(seq 0 9); do echo \"=== VM \$i ===\"; gcloud compute ssh ${VM_PREFIX}-\$i --zone=${ZONE} --command=\"tail -5 /var/log/summaries.log\" 2>/dev/null; done"
echo ""
echo "  # Watch specific VM:"
echo "  gcloud compute ssh ${VM_PREFIX}-0 --zone=${ZONE} --command=\"tail -f /var/log/summaries.log\""
echo ""
echo "  # Check GCS for completed partitions:"
echo "  gsutil ls gs://${BUCKET}/summaries/.done_partition_*"
echo ""
echo "  # When all 10 complete, merge results:"
echo "  python scripts/cloud/merge_summaries_10.py"
echo ""
echo "  # Manual delete all VMs (if needed):"
echo "  for i in \$(seq 0 9); do gcloud compute instances delete ${VM_PREFIX}-\$i --zone=${ZONE} --quiet & done"
echo ""
echo -e "${GREEN}Results will be saved to:${NC}"
echo "  gs://${BUCKET}/summaries/summaries_partition_0.json"
echo "  gs://${BUCKET}/summaries/summaries_partition_1.json"
echo "  ... (10 files total)"
echo ""
