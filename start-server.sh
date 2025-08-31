#!/bin/bash

echo "🚀 Starting FlowForge Record POC Server on port 3002..."

# Kill any existing process on port 3002
echo "🔍 Checking for existing processes on port 3002..."
EXISTING_PID=$(lsof -ti:3002)

if [ ! -z "$EXISTING_PID" ]; then
    echo "❌ Found existing process $EXISTING_PID on port 3002. Killing it..."
    kill -9 $EXISTING_PID
    echo "✅ Killed existing process"
    sleep 2
else
    echo "✅ Port 3002 is available"
fi

# Start the server
echo "🚀 Starting server..."
npm run dev
