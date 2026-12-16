#!/bin/bash
# Stalkers print-agent for Linux (Ubuntu): installs a systemd service, so the
# program starts with the computer (no login needed) and restarts if it stops.
#
#   ./install-linux-service.sh           — install or update the service and start it
#   ./install-linux-service.sh --remove  — stop and remove the service
#
# Run as the normal user (not with sudo): the script asks for the password itself
# and the service runs as this user.
set -e

SERVICE=stalkers-print
UNIT=/etc/systemd/system/$SERVICE.service
DIR="$(cd "$(dirname "$0")" && pwd)"

if [ "$(id -u)" = "0" ]; then
    echo "Запустите без sudo: ./install-linux-service.sh (пароль скрипт спросит сам)."
    exit 1
fi

if [ "$1" = "--remove" ]; then
    sudo systemctl disable --now "$SERVICE" 2>/dev/null || true
    sudo rm -f "$UNIT"
    sudo systemctl daemon-reload
    echo "Автозапуск программы печати удалён."
    exit 0
fi

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
    echo "Не найден Node.js. Установите его (инструкция, шаг 1) и запустите скрипт снова."
    exit 1
fi
if [ ! -f "$DIR/config.json" ]; then
    echo "Нет файла $DIR/config.json. Создайте его (инструкция, шаг 3) и запустите скрипт снова."
    exit 1
fi
if [ ! -d "$DIR/node_modules" ]; then
    echo "Программа не установлена. Выполните в этой папке: npm install"
    exit 1
fi

# Waits for the network at boot; restarts 5 s after any stop.
# Logs go to the system journal: journalctl -u stalkers-print -f
sudo tee "$UNIT" >/dev/null <<EOF
[Unit]
Description=Stalkers print-agent (печать чеков)
Wants=network-online.target
After=network-online.target

[Service]
User=$(id -un)
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/agent.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable "$SERVICE" >/dev/null 2>&1
sudo systemctl restart "$SERVICE"
sleep 3
echo
echo "Готово: программа печати запущена и будет стартовать вместе с компьютером."
echo "Сообщения программы:  journalctl -u $SERVICE -f   (выход — Ctrl+C)"
echo "Перезапуск:           sudo systemctl restart $SERVICE"
echo "Остановка:            sudo systemctl stop $SERVICE"
echo
journalctl -u "$SERVICE" -n 10 --no-pager -o cat 2>/dev/null || sudo journalctl -u "$SERVICE" -n 10 --no-pager -o cat
