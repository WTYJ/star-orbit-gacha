#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
./start.sh
echo ""
echo "服务已在后台运行，可以安全关闭此终端窗口。"
echo "如需退出服务：双击「一键退出.command」、点击页面右上角「退出服务」或运行 ./stop.sh。"
sleep 2
