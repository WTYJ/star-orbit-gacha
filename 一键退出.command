#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
./stop.sh
echo ""
echo "服务清理完成，本窗口可直接关闭。"
sleep 2
