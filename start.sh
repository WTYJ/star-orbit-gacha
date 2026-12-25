#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# 1. 找 Node：优先系统 PATH，其次 DeepSeek Harness 自带运行时。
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
  echo "未找到 Node。请先安装 Node.js 20+（推荐 22/24）后再运行本脚本。" >&2
  exit 1
fi
export PATH="$NODE_DIR:$PATH"

# 2. macOS 上若宿主 Node 带 hardened runtime 团队签名，可能无法加载 ad-hoc 签名的 Rollup .node。
#    仅当直接 import('vite') 失败时，在 /tmp 复制一份 ad-hoc 签名副本，绝不修改原文件。
if ! node -e "import('vite').then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
  if command -v codesign >/dev/null 2>&1; then
    TMP_NODE="/tmp/gacha-lab-node-$$"
    cp "$NODE_DIR/node" "$TMP_NODE"
    codesign --force --sign - "$TMP_NODE" >/dev/null 2>&1
    TMP_BIN_DIR="/tmp/gacha-lab-node-bin"
    mkdir -p "$TMP_BIN_DIR"
    ln -sf "$TMP_NODE" "$TMP_BIN_DIR/node"
    export PATH="$TMP_BIN_DIR:$NODE_DIR:$PATH"
  fi
fi

# 3. 若依赖未安装，优先用工作区已配置的 pnpm（pnpm-workspace.yaml 已放行 esbuild）。
if [ ! -f "node_modules/vite/bin/vite.js" ]; then
  PNPM_MJS=""
  for candidate in "$HOME"/.dsh/dsh-runtimes/*/dependencies/pnpm/bin/pnpm.mjs; do
    if [ -f "$candidate" ]; then PNPM_MJS="$candidate"; break; fi
  done
  if [ -n "$PNPM_MJS" ]; then
    node "$PNPM_MJS" install
  elif command -v pnpm >/dev/null 2>&1; then
    pnpm install
  else
    echo "缺少 pnpm，请先运行 corepack enable && corepack prepare pnpm@latest --activate" >&2
    exit 1
  fi
fi

PORT_VALUE="${PORT:-5173}"
echo "启动抽卡模拟器：http://127.0.0.1:${PORT_VALUE}"
exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT_VALUE" --strictPort --open
