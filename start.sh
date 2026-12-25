#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
case "${1:-}" in
  --status|status) shift; exec "$SCRIPT_DIR/scripts/server.sh" status "$@" ;;
  --restart|restart) shift; exec "$SCRIPT_DIR/scripts/server.sh" restart "$@" ;;
  --stop|stop) shift; exec "$SCRIPT_DIR/scripts/server.sh" stop "$@" ;;
  -h|--help) exec "$SCRIPT_DIR/scripts/server.sh" help ;;
  *) exec "$SCRIPT_DIR/scripts/server.sh" start "$@" ;;
esac
