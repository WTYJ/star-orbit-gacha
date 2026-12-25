#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

RUNTIME_DIR="$ROOT_DIR/.runtime"
PID_FILE="$RUNTIME_DIR/server.pid"
PORT_FILE="$RUNTIME_DIR/server.port"
LOG_FILE="$RUNTIME_DIR/server.log"
ADHOC_NODE="/tmp/gacha-lab-node-runtime"

mkdir -p "$RUNTIME_DIR"

find_node_bin() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  for candidate in \
    "$HOME"/.dsh/dsh-runtimes/*/dependencies/node/bin/node \
    /opt/homebrew/bin/node \
    /usr/local/bin/node; do
    if [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

resolve_runtime_node() {
  local raw_node
  if ! raw_node="$(find_node_bin)"; then
    echo "错误：未找到 Node.js，请先安装 Node.js 20+（推荐 22/24）。" >&2
    exit 1
  fi
  export PATH="$(dirname "$raw_node"):$PATH"

  # 复用单个临时 ad-hoc 签名副本（避免每次启动重复复制 120MB 并堆积 /tmp 残留）
  if ! "$raw_node" -e "import('vite').then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    if command -v codesign >/dev/null 2>&1; then
      local src_size dst_size
      src_size="$(stat -f%z "$raw_node" 2>/dev/null || echo 0)"
      dst_size="$(stat -f%z "$ADHOC_NODE" 2>/dev/null || echo -1)"
      if [ ! -x "$ADHOC_NODE" ] || [ "$src_size" != "$dst_size" ]; then
        cp "$raw_node" "$ADHOC_NODE"
        codesign --force --sign - "$ADHOC_NODE" >/dev/null 2>&1
      fi
      echo "$ADHOC_NODE"
      return 0
    fi
  fi
  echo "$raw_node"
}

ensure_dependencies() {
  local node_bin="$1"
  if [ -f "$ROOT_DIR/node_modules/vite/bin/vite.js" ]; then
    return 0
  fi
  echo "检测到依赖尚未安装，正在自动安装…"
  local pnpm_mjs=""
  for candidate in "$HOME"/.dsh/dsh-runtimes/*/dependencies/pnpm/bin/pnpm.mjs; do
    if [ -f "$candidate" ]; then pnpm_mjs="$candidate"; break; fi
  done
  if [ -n "$pnpm_mjs" ]; then
    "$node_bin" "$pnpm_mjs" install
  elif command -v pnpm >/dev/null 2>&1; then
    pnpm install
  else
    echo "错误：缺少 pnpm，请先安装依赖（pnpm install）。" >&2
    exit 1
  fi
}

is_pid_running() {
  local pid="$1"
  [ -n "$pid" ] && kill -0 "$pid" >/dev/null 2>&1
}

read_saved_pid() {
  [ -f "$PID_FILE" ] && tr -d '[:space:]' < "$PID_FILE" || true
}

read_saved_port() {
  [ -f "$PORT_FILE" ] && tr -d '[:space:]' < "$PORT_FILE" || true
}

is_port_busy() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi
  return 1
}

find_available_port() {
  local preferred="$1"
  local port="$preferred"
  local max_port=$((preferred + 20))
  while [ "$port" -le "$max_port" ]; do
    if ! is_port_busy "$port"; then
      echo "$port"
      return 0
    fi
    port=$((port + 1))
  done
  echo "$preferred"
}

open_browser_url() {
  local url="$1"
  if command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 || true
  fi
}

wait_for_http() {
  local url="$1"
  local pid="$2"
  local node_bin="$3"
  local attempts=0
  while [ "$attempts" -lt 80 ]; do
    if ! is_pid_running "$pid"; then
      return 1
    fi
    if command -v curl >/dev/null 2>&1; then
      if curl -fsS --max-time 1 "$url" >/dev/null 2>&1; then
        return 0
      fi
    else
      if "$node_bin" -e "fetch('$url').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
        return 0
      fi
    fi
    sleep 0.25
    attempts=$((attempts + 1))
  done
  return 1
}

cmd_status() {
  local pid port
  pid="$(read_saved_pid)"
  port="$(read_saved_port)"
  if is_pid_running "$pid"; then
    echo "星轨工坊正在运行"
    echo "  地址：http://127.0.0.1:${port:-5173}"
    echo "  PID ：$pid"
    echo "  日志：$LOG_FILE"
    return 0
  else
    rm -f "$PID_FILE" "$PORT_FILE"
    echo "星轨工坊当前未运行。"
    return 1
  fi
}

kill_pid_gracefully() {
  local pid="$1"
  if ! is_pid_running "$pid"; then
    return 0
  fi
  if command -v pkill >/dev/null 2>&1; then
    pkill -TERM -P "$pid" >/dev/null 2>&1 || true
  fi
  kill -TERM "$pid" >/dev/null 2>&1 || true

  local waited=0
  while is_pid_running "$pid" && [ "$waited" -lt 25 ]; do
    sleep 0.2
    waited=$((waited + 1))
  done
  if is_pid_running "$pid"; then
    if command -v pkill >/dev/null 2>&1; then
      pkill -KILL -P "$pid" >/dev/null 2>&1 || true
    fi
    kill -KILL "$pid" >/dev/null 2>&1 || true
  fi
}

cmd_stop() {
  local pid port stopped=0
  pid="$(read_saved_pid)"
  port="$(read_saved_port)"

  if is_pid_running "$pid"; then
    echo "正在停止星轨工坊（PID: ${pid}）…"
    kill_pid_gracefully "$pid"
    stopped=1
  fi

  # 兜底检查记录端口上是否仍有本项目的 vite 监听进程（绝不误杀其他应用）
  if [ -n "$port" ] && command -v lsof >/dev/null 2>&1; then
    local listen_pids
    listen_pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)"
    for lp in $listen_pids; do
      local cmdline
      cmdline="$(ps -p "$lp" -o command= 2>/dev/null || true)"
      if [[ "$cmdline" == *"vite.js"* ]] && [[ "$cmdline" == *"$ROOT_DIR"* || "$cmdline" == *"gacha-lab-node"* || "$cmdline" == *"node_modules/vite"* ]]; then
        kill_pid_gracefully "$lp"
        stopped=1
      fi
    done
  fi

  rm -f "$PID_FILE" "$PORT_FILE" "$ADHOC_NODE"

  if [ "$stopped" -eq 1 ]; then
    echo "✓ 星轨工坊已安全退出。"
  else
    echo "星轨工坊当前未在运行，无需退出。"
  fi
}

cmd_start() {
  local foreground=0
  local auto_open=1
  local preview=0
  local requested_port="${PORT:-5173}"

  while [ "$#" -gt 0 ]; do
    case "$1" in
      --fg|--foreground) foreground=1 ;;
      --no-open) auto_open=0 ;;
      --preview) preview=1 ;;
      --port)
        shift
        requested_port="${1:-5173}"
        ;;
      --port=*)
        requested_port="${1#*=}"
        ;;
      *)
        echo "未知参数：$1" >&2
        exit 1
        ;;
    esac
    shift
  done

  # 幂等检查：若已在运行则直接提示并打开浏览器
  local existing_pid existing_port
  existing_pid="$(read_saved_pid)"
  existing_port="$(read_saved_port)"
  if is_pid_running "$existing_pid"; then
    local existing_url="http://127.0.0.1:${existing_port:-5173}"
    echo "✓ 星轨工坊已在运行（PID: ${existing_pid}）"
    echo "  访问地址：$existing_url"
    if [ "$auto_open" -eq 1 ]; then
      open_browser_url "$existing_url"
    fi
    return 0
  fi
  rm -f "$PID_FILE" "$PORT_FILE"

  local node_bin
  node_bin="$(resolve_runtime_node)"
  ensure_dependencies "$node_bin"

  local port
  port="$(find_available_port "$requested_port")"
  if [ "$port" != "$requested_port" ]; then
    echo "提示：端口 $requested_port 已被占用，自动切换至可用端口 $port。"
  fi

  local vite_args=("$ROOT_DIR/node_modules/vite/bin/vite.js")
  if [ "$preview" -eq 1 ]; then
    if [ ! -f "$ROOT_DIR/dist/index.html" ]; then
      echo "未检测到 dist 构建产物，正在自动构建…"
      "$node_bin" "$ROOT_DIR/node_modules/vite/bin/vite.js" build
    fi
    vite_args+=("preview")
  fi
  vite_args+=(--host 127.0.0.1 --port "${port}" --strictPort)

  local url="http://127.0.0.1:${port}"

  if [ "$foreground" -eq 1 ]; then
    echo "前台启动星轨工坊：${url}（按 Ctrl+C 退出）"
    trap 'rm -f "$PID_FILE" "$PORT_FILE"' EXIT
    echo "$$" > "$PID_FILE"
    echo "${port}" > "$PORT_FILE"
    if [ "$auto_open" -eq 1 ]; then
      (sleep 1.2 && open_browser_url "$url") &
    fi
    exec env GACHA_LOCAL_CONTROL=1 "$node_bin" "${vite_args[@]}"
  fi

  : > "$LOG_FILE"
  nohup env GACHA_LOCAL_CONTROL=1 "$node_bin" "${vite_args[@]}" > "$LOG_FILE" 2>&1 < /dev/null &
  local bg_pid=$!
  echo "$bg_pid" > "$PID_FILE"
  echo "${port}" > "$PORT_FILE"

  echo "正在启动星轨工坊（端口 ${port}）…"
  if wait_for_http "$url" "$bg_pid" "$node_bin"; then
    echo "✓ 星轨工坊已启动！"
    echo "  访问地址：$url"
    echo "  后台 PID：$bg_pid"
    echo "  日志文件：$LOG_FILE"
    echo "  退出方式：运行 ./stop.sh、双击「一键退出.command」或点击页面右上角「退出服务」"
    if [ "$auto_open" -eq 1 ]; then
      open_browser_url "$url"
    fi
    return 0
  else
    echo "✗ 启动失败，最近日志如下：" >&2
    tail -n 25 "$LOG_FILE" >&2 || true
    kill_pid_gracefully "$bg_pid"
    rm -f "$PID_FILE" "$PORT_FILE"
    exit 1
  fi
}

ACTION="${1:-start}"
shift || true

case "$ACTION" in
  start) cmd_start "$@" ;;
  stop) cmd_stop "$@" ;;
  status) cmd_status "$@" ;;
  restart)
    cmd_stop
    cmd_start "$@"
    ;;
  -h|--help|help)
    cat <<'EOF'
用法：
  ./start.sh [选项]         后台一键启动并自动打开浏览器（幂等）
  ./stop.sh                 一键安全停止后台服务
  ./scripts/server.sh status   查看运行状态
  ./scripts/server.sh restart  一键重启服务

start.sh 可选参数：
  --fg / --foreground       前台运行（直接看实时日志，Ctrl+C 退出）
  --no-open                 启动后不自动打开浏览器
  --preview                 以生产构建 dist 预览模式启动
  --port <端口>             指定端口（默认 5173，被占用时自动顺延）
EOF
    ;;
  *)
    # 兼容直接传给 start.sh 的参数（如 ./start.sh --fg）
    cmd_start "$ACTION" "$@"
    ;;
esac
