#!/bin/bash
# =============================================================================
# Full Enrichment Pipeline Orchestrator
# =============================================================================
# Runs the complete pipeline in sequence:
#   1. Wait for enrichment VM to complete (if still running)
#   2. Deploy 8 VMs for parallel summary generation
#   3. Wait for all summary VMs to complete
#   4. Merge summary partitions
#   5. Upload everything to Firestore
#
# Usage:
#   ./run_full_pipeline.sh
#
# Prerequisites:
#   - GEMINI_API_KEY environment variable set
#   - gcloud CLI authenticated
#   - Enrichment VM running or enrichment complete in GCS
#
# Total time: ~3-4 hours (after enrichment)
# Total cost: ~$5 (summaries $4.50 + Firestore $0.15)
# =============================================================================

set -e

# Configuration
PROJECT_ID="hagin-480221"
ZONE="us-central1-a"
BUCKET="hagin-audio-archive"
ENRICHMENT_VM="enrichment-vm"
SUMMARY_VM_PREFIX="summary-vm"
NUM_SUMMARY_VMS=8

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$(dirname "$SCRIPT_DIR")")"

log() {
    echo -e "${CYAN}[$(date '+%H:%M:%S')]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[$(date '+%H:%M:%S')] ✓ $1${NC}"
}

log_warn() {
    echo -e "${YELLOW}[$(date '+%H:%M:%S')] ⚠ $1${NC}"
}

log_error() {
    echo -e "${RED}[$(date '+%H:%M:%S')] ✗ $1${NC}"
}

header() {
    echo ""
    echo -e "${BOLD}========================================${NC}"
    echo -e "${BOLD}  $1${NC}"
    echo -e "${BOLD}========================================${NC}"
    echo ""
}

# =============================================================================
# STEP 1: Check/Wait for Enrichment
# =============================================================================
wait_for_enrichment() {
    header "STEP 1: Checking Enrichment Status"

    # Check if enrichment is already complete in GCS
    if gsutil -q stat "gs://${BUCKET}/enriched/enriched_metadata.json" 2>/dev/null; then
        log_success "Enrichment complete! Found gs://${BUCKET}/enriched/enriched_metadata.json"
        return 0
    fi

    # Check if enrichment VM is running
    if ! gcloud compute instances describe $ENRICHMENT_VM --zone=$ZONE --project=$PROJECT_ID &>/dev/null; then
        log_error "Enrichment not complete and VM not running!"
        echo "  Run enrichment first: ./deploy_enrichment.sh"
        exit 1
    fi

    log "Enrichment VM is running. Waiting for completion..."
    log "This may take several hours. You can Ctrl+C and re-run this script later."
    echo ""

    # Poll for completion
    while true; do
        # Check GCS for completion
        if gsutil -q stat "gs://${BUCKET}/enriched/enriched_metadata.json" 2>/dev/null; then
            log_success "Enrichment complete!"
            break
        fi

        # Check if VM still exists
        if ! gcloud compute instances describe $ENRICHMENT_VM --zone=$ZONE --project=$PROJECT_ID &>/dev/null; then
            # VM gone, check if enrichment succeeded
            if gsutil -q stat "gs://${BUCKET}/enriched/enriched_metadata.json" 2>/dev/null; then
                log_success "Enrichment complete!"
                break
            else
                log_error "Enrichment VM disappeared but no results in GCS!"
                exit 1
            fi
        fi

        # Show progress from VM
        PROGRESS=$(gcloud compute ssh $ENRICHMENT_VM --zone=$ZONE --project=$PROJECT_ID \
            --command="tail -1 /var/log/enrichment.log 2>/dev/null | grep -oP 'Progress: \K[^|]+'" 2>/dev/null || echo "...")
        log "Enrichment progress: $PROGRESS"

        sleep 300  # Check every 5 minutes
    done
}

# =============================================================================
# STEP 2: Deploy Summary VMs
# =============================================================================
deploy_summary_vms() {
    header "STEP 2: Deploying Summary Generation (8 VMs)"

    # Check API key
    if [ -z "$GEMINI_API_KEY" ]; then
        log_error "GEMINI_API_KEY not set!"
        echo "  Run: export GEMINI_API_KEY='your-key-here'"
        exit 1
    fi

    # Calculate segment ranges
    TOTAL_SEGMENTS=89581
    SEGMENTS_PER_VM=$((TOTAL_SEGMENTS / NUM_SUMMARY_VMS))

    log "Creating $NUM_SUMMARY_VMS VMs, ~$SEGMENTS_PER_VM segments each"

    # Clean up any existing VMs
    for i in $(seq 0 $((NUM_SUMMARY_VMS - 1))); do
        VM_NAME="${SUMMARY_VM_PREFIX}-${i}"
        if gcloud compute instances describe $VM_NAME --zone=$ZONE --project=$PROJECT_ID &>/dev/null 2>&1; then
            log "Deleting existing $VM_NAME..."
            gcloud compute instances delete $VM_NAME --zone=$ZONE --project=$PROJECT_ID --quiet &
        fi
    done
    wait

    # Create VMs
    for i in $(seq 0 $((NUM_SUMMARY_VMS - 1))); do
        VM_NAME="${SUMMARY_VM_PREFIX}-${i}"
        START_IDX=$((i * SEGMENTS_PER_VM))
        if [ $i -eq $((NUM_SUMMARY_VMS - 1)) ]; then
            END_IDX=$TOTAL_SEGMENTS
        else
            END_IDX=$(((i + 1) * SEGMENTS_PER_VM))
        fi

        log "Creating $VM_NAME (segments $START_IDX-$END_IDX)..."

        gcloud compute instances create $VM_NAME \
            --project=$PROJECT_ID \
            --zone=$ZONE \
            --machine-type=e2-small \
            --image-family=debian-12 \
            --image-project=debian-cloud \
            --boot-disk-size=20GB \
            --scopes=cloud-platform \
            --metadata=gemini-api-key="$GEMINI_API_KEY",vm-index="$i",start-idx="$START_IDX",end-idx="$END_IDX",bucket="$BUCKET" \
            --metadata-from-file=startup-script="${SCRIPT_DIR}/startup_summaries.sh" \
            --async &
    done
    wait

    log_success "All $NUM_SUMMARY_VMS VMs created!"
}

# =============================================================================
# STEP 3: Wait for Summary VMs
# =============================================================================
wait_for_summaries() {
    header "STEP 3: Waiting for Summary Generation"

    log "Waiting for all 8 VMs to complete..."
    log "Estimated time: ~2.5 hours"
    echo ""

    COMPLETED=0
    while [ $COMPLETED -lt $NUM_SUMMARY_VMS ]; do
        COMPLETED=0

        # Check each partition
        for i in $(seq 0 $((NUM_SUMMARY_VMS - 1))); do
            if gsutil -q stat "gs://${BUCKET}/summaries/.done_partition_${i}" 2>/dev/null; then
                ((COMPLETED++))
            fi
        done

        if [ $COMPLETED -lt $NUM_SUMMARY_VMS ]; then
            # Show status
            RUNNING_VMS=$(gcloud compute instances list --project=$PROJECT_ID \
                --filter="name~${SUMMARY_VM_PREFIX}" --format="value(name)" 2>/dev/null | wc -l | tr -d ' ')

            log "Progress: $COMPLETED/$NUM_SUMMARY_VMS partitions complete | $RUNNING_VMS VMs running"

            # Show sample progress from a running VM
            for i in $(seq 0 $((NUM_SUMMARY_VMS - 1))); do
                VM_NAME="${SUMMARY_VM_PREFIX}-${i}"
                if gcloud compute instances describe $VM_NAME --zone=$ZONE --project=$PROJECT_ID &>/dev/null 2>&1; then
                    PROGRESS=$(gcloud compute ssh $VM_NAME --zone=$ZONE --project=$PROJECT_ID \
                        --command="tail -1 /var/log/summaries.log 2>/dev/null" 2>/dev/null || echo "...")
                    if [ -n "$PROGRESS" ] && [ "$PROGRESS" != "..." ]; then
                        echo "    VM $i: $PROGRESS"
                    fi
                    break
                fi
            done

            sleep 120  # Check every 2 minutes
        fi
    done

    log_success "All $NUM_SUMMARY_VMS partitions complete!"
}

# =============================================================================
# STEP 4: Merge Summaries
# =============================================================================
merge_summaries() {
    header "STEP 4: Merging Summary Partitions"

    cd "$PROJECT_DIR"

    # Install dependencies if needed
    pip3 install --quiet google-cloud-storage 2>/dev/null || true

    log "Running merge script..."
    python3 scripts/cloud/merge_summaries.py

    log_success "Summaries merged!"
}

# =============================================================================
# STEP 5: Upload to Firestore
# =============================================================================
upload_to_firestore() {
    header "STEP 5: Uploading to Firestore"

    cd "$PROJECT_DIR"

    # Check if we have the required files
    if [ ! -f "enriched/enriched_metadata.json" ]; then
        log "Downloading enrichment data from GCS..."
        mkdir -p enriched
        gsutil cp "gs://${BUCKET}/enriched/enriched_metadata.json" enriched/
    fi

    if [ ! -f "summaries/segment_summaries.json" ]; then
        log "Downloading summaries from GCS..."
        mkdir -p summaries
        gsutil cp "gs://${BUCKET}/summaries/segment_summaries.json" summaries/
    fi

    # Install dependencies
    pip3 install --quiet firebase-admin google-cloud-storage numpy python-dotenv 2>/dev/null || true

    # Set credentials if not set
    if [ -z "$GOOGLE_APPLICATION_CREDENTIALS" ]; then
        if [ -f "backend/wwhs-backend-key.json" ]; then
            export GOOGLE_APPLICATION_CREDENTIALS="$PROJECT_DIR/backend/wwhs-backend-key.json"
            log "Using service account: backend/wwhs-backend-key.json"
        else
            log_warn "GOOGLE_APPLICATION_CREDENTIALS not set"
            log_warn "Firestore upload may fail. Set credentials and re-run:"
            echo "  export GOOGLE_APPLICATION_CREDENTIALS='/path/to/service-account.json'"
            echo "  python scripts/upload_to_firestore.py"
            return 1
        fi
    fi

    log "Uploading to Firestore..."
    python3 scripts/upload_to_firestore.py --resume

    log_success "Firestore upload complete!"
}

# =============================================================================
# MAIN
# =============================================================================
main() {
    echo ""
    echo -e "${GREEN}╔════════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║                                                            ║${NC}"
    echo -e "${GREEN}║          WWHS ENRICHMENT PIPELINE ORCHESTRATOR             ║${NC}"
    echo -e "${GREEN}║                                                            ║${NC}"
    echo -e "${GREEN}╚════════════════════════════════════════════════════════════╝${NC}"
    echo ""
    echo "This script will run the complete enrichment pipeline:"
    echo ""
    echo "  1. Wait for enrichment to complete (if still running)"
    echo "  2. Deploy 8 VMs for parallel summary generation (~2.5h)"
    echo "  3. Wait for all summaries to complete"
    echo "  4. Merge summary partitions"
    echo "  5. Upload to Firestore"
    echo ""
    echo -e "Estimated time: ${YELLOW}~3 hours${NC} (after enrichment)"
    echo -e "Estimated cost: ${YELLOW}~\$5${NC} (API + VMs + Firestore)"
    echo ""

    read -p "Start the pipeline? [y/N]: " confirm
    if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
        echo "Aborted."
        exit 0
    fi

    START_TIME=$(date +%s)

    # Run pipeline
    wait_for_enrichment
    deploy_summary_vms
    wait_for_summaries
    merge_summaries
    upload_to_firestore

    END_TIME=$(date +%s)
    DURATION=$((END_TIME - START_TIME))
    HOURS=$((DURATION / 3600))
    MINUTES=$(((DURATION % 3600) / 60))

    header "PIPELINE COMPLETE!"

    echo -e "${GREEN}Total time: ${HOURS}h ${MINUTES}m${NC}"
    echo ""
    echo "Results:"
    echo "  - Enrichment: gs://${BUCKET}/enriched/enriched_metadata.json"
    echo "  - Summaries:  gs://${BUCKET}/summaries/segment_summaries.json"
    echo "  - Firestore:  hagin-480221 / segments collection"
    echo ""
    echo "Your sermon segments are now searchable by:"
    echo "  - Topics (180 categories)"
    echo "  - Scripture references"
    echo "  - Series/file"
    echo "  - Illustrations vs teachings"
    echo "  - Conditions mentioned"
    echo ""
}

main "$@"
