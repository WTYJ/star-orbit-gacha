#!/usr/bin/env bash
# 复用与 start.sh 一致的本机 Node 运行时查找逻辑，用于运行 dev / test / build。
set -euo pipefail

NODE_DIR=""
if command -v node >/dev/null 2>&1; then
  NODE_DIR="$(dirname "$(command -v node)")"
else
  for candidate in "$HOME"/.dsh/dsh-runtimes/*/dependencies/node/bin/node /usr/local/bin/node /opt/homebrew/bin/node; do
    if [ -x "$candidate" ]; then
      NODE_DIR="$(dirname "$candidate")"
      break
    fi
  done
fi

if [ -z "$NODE_DIR" ]; then
  echo "未找到 Node。请先安装 Node.js 20+（推荐 22/24）。" >&2
  exit 1
fi
export PATH="$NODE_DIR:$PATH"

if ! node -e "import('vite').then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
  if command -v codesign >/dev/null 2>&1; then
    TMP_NODE="/tmp/gacha-lab-node-$$"
    cp "$NODE_DIR/node" "$TMP_NODE"
    codesign --force --sign - "$TMP_NODE" >/dev/null 2>&1
    trap 'rm -f "$TMP_NODE"' EXIT
    exec "$TMP_NODE" "$@"
  fi
fi

exec node "$@"
