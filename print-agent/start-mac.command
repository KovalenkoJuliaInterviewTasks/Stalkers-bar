#!/bin/bash
# Stalkers print-agent for macOS: double-click to start.
# Restarts the program automatically if it stops. caffeinate keeps the Mac
# from idle sleep while the program runs (-i idle sleep, -s system sleep on AC power).
cd "$(dirname "$0")"
while true; do
    caffeinate -is node agent.js
    echo "Программа печати остановилась, перезапуск через 5 секунд..."
    sleep 5
done
