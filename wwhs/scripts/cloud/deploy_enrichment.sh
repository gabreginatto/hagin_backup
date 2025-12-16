#!/bin/bash
# =============================================================================
# Deploy Enrichment Job to GCP VM
# =============================================================================
# This script creates a small VM that runs the enrichment job and saves
# results to GCS. The VM auto-deletes when done.
#
# Usage:
#   ./deploy_enrichment.sh
#
# Monitor:
#   gcloud compute ssh enrichment-vm --zone=us-central1-a --command="tail -f /var/log/enrichment.log"
#
# Cost: ~$5 total (API: $4.50, VM: $0.62)
# =============================================================================

set -e

# Configuration
PROJECT_ID="hagin-480221"
ZONE="us-central1-a"
VM_NAME="enrichment-vm"
MACHINE_TYPE="e2-small"  # 2GB RAM, $0.0168/hour
BUCKET="hagin-audio-archive"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Deploying Enrichment Job to GCP VM${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo -e "Project:  ${YELLOW}${PROJECT_ID}${NC}"
echo -e "VM:       ${YELLOW}${VM_NAME}${NC}"
echo -e "Type:     ${YELLOW}${MACHINE_TYPE}${NC} (2GB RAM)"
echo -e "Zone:     ${YELLOW}${ZONE}${NC}"
echo -e "Bucket:   ${YELLOW}gs://${BUCKET}${NC}"
echo ""

# Check if GEMINI_API_KEY is set
if [ -z "$GEMINI_API_KEY" ]; then
    echo -e "${RED}ERROR: GEMINI_API_KEY environment variable not set${NC}"
    echo "Please run: export GEMINI_API_KEY='your-key-here'"
    exit 1
fi

echo -e "${GREEN}Gemini API key found${NC}"
echo ""

# Check if VM already exists
if gcloud compute instances describe $VM_NAME --zone=$ZONE --project=$PROJECT_ID &>/dev/null; then
    echo -e "${YELLOW}VM '$VM_NAME' already exists. Delete it first?${NC}"
    read -p "Delete and recreate? [y/N]: " confirm
    if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
        echo "Deleting existing VM..."
        gcloud compute instances delete $VM_NAME --zone=$ZONE --project=$PROJECT_ID --quiet
    else
        echo "Aborted."
        exit 1
    fi
fi

echo -e "${GREEN}Creating VM with startup script...${NC}"

# Create the VM with startup script
gcloud compute instances create $VM_NAME \
    --project=$PROJECT_ID \
    --zone=$ZONE \
    --machine-type=$MACHINE_TYPE \
    --image-family=debian-12 \
    --image-project=debian-cloud \
    --boot-disk-size=20GB \
    --scopes=cloud-platform \
    --metadata=gemini-api-key="$GEMINI_API_KEY" \
    --metadata-from-file=startup-script=startup_enrichment.sh

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  VM Created Successfully!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "The enrichment job is starting. It will take ~37 hours."
echo ""
echo -e "${YELLOW}Useful commands:${NC}"
echo ""
echo "  # Watch live progress:"
echo "  gcloud compute ssh $VM_NAME --zone=$ZONE --command=\"tail -f /var/log/enrichment.log\""
echo ""
echo "  # Check if still running:"
echo "  gcloud compute ssh $VM_NAME --zone=$ZONE --command=\"pgrep -f enrich_segments.py\""
echo ""
echo "  # SSH into VM:"
echo "  gcloud compute ssh $VM_NAME --zone=$ZONE"
echo ""
echo "  # Check results in GCS:"
echo "  gsutil ls gs://${BUCKET}/enriched/"
echo ""
echo "  # Delete VM when done:"
echo "  gcloud compute instances delete $VM_NAME --zone=$ZONE --quiet"
echo ""
echo -e "${GREEN}Results will be saved to:${NC}"
echo "  gs://${BUCKET}/enriched/enriched_metadata.json"
echo "  gs://${BUCKET}/enriched/discovered_topics.json"
echo ""
