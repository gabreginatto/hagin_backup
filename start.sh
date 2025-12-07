#!/bin/bash

# Kill background processes on exit
trap "kill 0" EXIT

echo "Starting WWHS (What Would Hagin Say)..."

# Check for credentials
if [ ! -f "credentials.json" ]; then
    echo "⚠️  WARNING: credentials.json not found in root. Audio playback might fail."
fi

# Start Backend
echo "🚀 Starting Backend (FastAPI)..."
cd wwhs/backend
if [ ! -d "venv" ]; then
    echo "Creating Python virtual environment..."
    python3 -m venv venv
fi
source venv/bin/activate
pip install -r requirements.txt > /dev/null 2>&1
uvicorn app.main:app --reload --port 8000 &
BACKEND_PID=$!

# Wait a moment for backend
sleep 2

# Start Frontend
echo "🚀 Starting Frontend (Vite)..."
cd ../frontend
if [ ! -d "node_modules" ]; then
    echo "Installing Node modules..."
    npm install > /dev/null 2>&1
fi
npm run dev -- --open &
FRONTEND_PID=$!

echo "✅ App is running!"
echo "Backend: http://localhost:8000"
echo "Frontend: http://localhost:5173"
echo "Press Ctrl+C to stop."

wait
