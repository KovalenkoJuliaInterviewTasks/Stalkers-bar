#!/bin/bash
# Stalkers print-agent for Linux (Ubuntu): manual start in a terminal.
# Restarts the program automatically if it stops. For everyday work install the
# autostart service instead: ./install-linux-service.sh
cd "$(dirname "$0")"
while true; do
    node agent.js
    echo "Программа печати остановилась, перезапуск через 5 секунд..."
    sleep 5
done
