#!/bin/bash
# Master Orchestration Script for Distributed Whisper Transcription
# This script automates the entire process: VM creation, setup, and job execution

set -e  # Exit on error

# Configuration
PROJECT="hagin-480221"
ZONE="us-central1-a"
MACHINE_TYPE="g2-standard-4"
BOOT_DISK_SIZE="100GB"
NUM_WORKERS=1
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_header() {
    echo ""
    echo -e "${BLUE}=========================================${NC}"
    echo -e "${BLUE}$1${NC}"
    echo -e "${BLUE}=========================================${NC}"
}

print_status() {
    echo -e "${GREEN}[✓]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[!]${NC} $1"
}

print_error() {
    echo -e "${RED}[✗]${NC} $1"
}

# Check if gcloud is configured
check_prerequisites() {
    print_header "Checking Prerequisites"

    # Check gcloud
    if ! command -v gcloud &> /dev/null; then
        print_error "gcloud CLI not found. Please install Google Cloud SDK."
        exit 1
    fi
    print_status "gcloud CLI found"

    # Set project
    gcloud config set project $PROJECT 2>/dev/null
    print_status "Project set to $PROJECT"

    # Check if scripts exist
    if [ ! -f "$SCRIPT_DIR/transcribe_sharded.py" ]; then
        print_error "transcribe_sharded.py not found in $SCRIPT_DIR"
        exit 1
    fi
    print_status "Transcription script found"

    if [ ! -f "$SCRIPT_DIR/setup_worker.sh" ]; then
        print_error "setup_worker.sh not found in $SCRIPT_DIR"
        exit 1
    fi
    print_status "Setup script found"
}

# Create the VMs
create_vms() {
    print_header "Creating $NUM_WORKERS On-Demand VMs with L4 GPUs"

    for i in $(seq 1 $NUM_WORKERS); do
        VM_NAME="whisper-worker-$i"
        echo ""
        echo "Creating $VM_NAME..."

        # Check if VM already exists
        if gcloud compute instances describe $VM_NAME --zone=$ZONE &>/dev/null; then
            print_warning "$VM_NAME already exists, skipping creation"
            continue
        fi

        gcloud compute instances create $VM_NAME \
            --zone=$ZONE \
            --machine-type=$MACHINE_TYPE \
            --accelerator=type=nvidia-l4,count=1 \
            --boot-disk-size=$BOOT_DISK_SIZE \
            --boot-disk-type=pd-ssd \
            --image-family=pytorch-2-7-cu128-ubuntu-2204-nvidia-570 \
            --image-project=deeplearning-platform-release \
            --maintenance-policy=TERMINATE \
            --scopes=https://www.googleapis.com/auth/cloud-platform \
            --metadata="install-nvidia-driver=True"

        print_status "$VM_NAME created"
    done

    # Wait for VMs to be ready
    echo ""
    echo "Waiting 60 seconds for VMs to fully initialize..."
    sleep 60
}

# Setup workers (copy scripts and install dependencies)
setup_workers() {
    print_header "Setting Up Workers"

    for i in $(seq 1 $NUM_WORKERS); do
        VM_NAME="whisper-worker-$i"
        echo ""
        echo "Setting up $VM_NAME..."

        # Copy scripts to VM
        echo "  Copying scripts..."
        gcloud compute scp "$SCRIPT_DIR/transcribe_sharded.py" "$SCRIPT_DIR/setup_worker.sh" \
            $VM_NAME:~ --zone=$ZONE

        # Run setup script
        echo "  Running setup (this takes ~3 minutes for model download)..."
        gcloud compute ssh $VM_NAME --zone=$ZONE --command="chmod +x ~/setup_worker.sh && ~/setup_worker.sh"

        print_status "$VM_NAME setup complete"
    done
}

# Start transcription jobs
start_jobs() {
    print_header "Starting Transcription Jobs"

    for i in $(seq 1 $NUM_WORKERS); do
        VM_NAME="whisper-worker-$i"
        WORKER_INDEX=$((i - 1))
        echo ""
        echo "Starting job on $VM_NAME (Worker Index: $WORKER_INDEX)..."

        gcloud compute ssh $VM_NAME --zone=$ZONE --command="
            cd ~ && \
            export WORKER_INDEX=$WORKER_INDEX && \
            export TOTAL_WORKERS=$NUM_WORKERS && \
            nohup python3 transcribe_sharded.py > worker.log 2>&1 &
            echo 'Job started with PID:' \$!
        "

        print_status "Job started on $VM_NAME"
    done

    echo ""
    print_status "All jobs started!"
}

# Monitor progress
monitor_progress() {
    print_header "Monitoring Progress"
    echo ""
    echo "Checking output count in GCS bucket..."

    count=$(gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/*.json 2>/dev/null | wc -l || echo "0")
    echo "Transcripts completed: $count"

    echo ""
    echo "To monitor individual workers, run:"
    for i in $(seq 1 $NUM_WORKERS); do
        echo "  gcloud compute ssh whisper-worker-$i --zone=$ZONE --command='tail -f ~/worker.log'"
    done
}

# Check worker status
check_status() {
    print_header "Checking Worker Status"

    for i in $(seq 1 $NUM_WORKERS); do
        VM_NAME="whisper-worker-$i"
        echo ""
        echo "=== $VM_NAME ==="

        # Check if VM is running
        STATUS=$(gcloud compute instances describe $VM_NAME --zone=$ZONE --format="value(status)" 2>/dev/null || echo "NOT_FOUND")
        echo "VM Status: $STATUS"

        if [ "$STATUS" = "RUNNING" ]; then
            # Check job status
            gcloud compute ssh $VM_NAME --zone=$ZONE --command="
                if pgrep -f 'transcribe_sharded.py' > /dev/null; then
                    echo 'Job Status: RUNNING'
                    echo 'Last 5 log lines:'
                    tail -5 ~/worker.log 2>/dev/null || echo '(no log yet)'
                else
                    echo 'Job Status: NOT RUNNING'
                    echo 'Last 10 log lines:'
                    tail -10 ~/worker.log 2>/dev/null || echo '(no log yet)'
                fi
            " 2>/dev/null || echo "Could not connect to VM"
        fi
    done

    echo ""
    echo "GCS Output Count:"
    gsutil ls gs://hagin-audio-archive/transcripts_v3_turbo/*.json 2>/dev/null | wc -l || echo "0"
}

# Cleanup - delete all VMs
cleanup() {
    print_header "Cleaning Up - Deleting VMs"

    echo "This will delete all worker VMs to stop billing."
    read -p "Are you sure? (y/N): " confirm

    if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
        for i in $(seq 1 $NUM_WORKERS); do
            VM_NAME="whisper-worker-$i"
            echo "Deleting $VM_NAME..."
            gcloud compute instances delete $VM_NAME --zone=$ZONE --quiet 2>/dev/null || true
        done
        print_status "All VMs deleted"
    else
        echo "Cleanup cancelled"
    fi
}

# Restart preempted workers
restart_workers() {
    print_header "Restarting Stopped Workers"

    for i in $(seq 1 $NUM_WORKERS); do
        VM_NAME="whisper-worker-$i"
        STATUS=$(gcloud compute instances describe $VM_NAME --zone=$ZONE --format="value(status)" 2>/dev/null || echo "NOT_FOUND")

        if [ "$STATUS" = "TERMINATED" ] || [ "$STATUS" = "STOPPED" ]; then
            echo "Starting $VM_NAME..."
            gcloud compute instances start $VM_NAME --zone=$ZONE
            print_status "$VM_NAME started"
        elif [ "$STATUS" = "RUNNING" ]; then
            print_warning "$VM_NAME already running"
        else
            print_error "$VM_NAME status: $STATUS"
        fi
    done

    echo ""
    echo "Waiting 30 seconds for VMs to boot..."
    sleep 30

    # Restart jobs on restarted VMs
    start_jobs
}

# Show usage
usage() {
    echo "Distributed Whisper Transcription Orchestrator"
    echo ""
    echo "Usage: $0 <command>"
    echo ""
    echo "Commands:"
    echo "  deploy      - Full deployment: create VMs, setup, and start jobs"
    echo "  create      - Create VMs only"
    echo "  setup       - Setup workers (copy scripts, install deps)"
    echo "  start       - Start transcription jobs"
    echo "  status      - Check status of all workers"
    echo "  monitor     - Show monitoring commands"
    echo "  restart     - Restart stopped/preempted workers and resume jobs"
    echo "  cleanup     - Delete all VMs (STOP BILLING)"
    echo ""
    echo "Typical workflow:"
    echo "  1. $0 deploy     # Full automated deployment"
    echo "  2. $0 status     # Check progress periodically"
    echo "  3. $0 restart    # If any worker gets preempted"
    echo "  4. $0 cleanup    # When done, delete VMs"
}

# Main
case "${1:-}" in
    deploy)
        check_prerequisites
        create_vms
        setup_workers
        start_jobs
        echo ""
        print_header "Deployment Complete!"
        echo ""
        echo "Your transcription worker is now running!"
        echo ""
        echo "Next steps:"
        echo "  1. Monitor progress: $0 status"
        echo "  2. If worker gets preempted: $0 restart"
        echo "  3. When done: $0 cleanup (IMPORTANT - stops billing!)"
        echo ""
        echo "Expected completion time: ~18 hours (1 worker)"
        echo "Expected cost: ~\$1.50"
        ;;
    create)
        check_prerequisites
        create_vms
        ;;
    setup)
        check_prerequisites
        setup_workers
        ;;
    start)
        start_jobs
        ;;
    status)
        check_status
        ;;
    monitor)
        monitor_progress
        ;;
    restart)
        restart_workers
        ;;
    cleanup)
        cleanup
        ;;
    *)
        usage
        exit 1
        ;;
esac
