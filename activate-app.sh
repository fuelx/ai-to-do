#!/usr/bin/env bash
set -euo pipefail

# Resolve symlinks so /usr/local/bin/ai-todo works from any directory
SOURCE="${BASH_SOURCE[0]}"
while [ -L "$SOURCE" ]; do
  DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_DIR="$(cd -P "$(dirname "$SOURCE")" && pwd)"
cd "$SCRIPT_DIR"

SERVER_PID_FILE="$SCRIPT_DIR/.server.pid"
OLLAMA_PID_FILE="$SCRIPT_DIR/.ollama.pid"
SERVER_LOG="$SCRIPT_DIR/server.log"
OLLAMA_LOG="$SCRIPT_DIR/ollama.log"

read_config() {
  node -e '
    const fs = require("fs");
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync("config.json", "utf8")); } catch {}
    const port = process.env.PORT || cfg.port || 3000;
    const host = process.env.HOST || cfg.host || "0.0.0.0";
    const ollamaUrl = (process.env.OLLAMA_URL || cfg.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
    const model = process.env.OLLAMA_MODEL || cfg.model || "llama3.2:1b";
    console.log([port, host, ollamaUrl, model].join("|"));
  '
}

IFS='|' read -r APP_PORT APP_HOST OLLAMA_URL OLLAMA_MODEL <<< "$(read_config)"
BASE_URL="http://127.0.0.1:${APP_PORT}"

http_ok() {
  local url="$1"
  local timeout="${2:-2}"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time "$timeout" "$url" >/dev/null 2>&1
  else
    node -e "
      const c = new AbortController();
      setTimeout(() => c.abort(), ${timeout} * 1000);
      fetch('${url}', { signal: c.signal }).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1));
    "
  fi
}

http_get() {
  local url="$1"
  local timeout="${2:-3}"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time "$timeout" "$url"
  else
    node -e "
      const c = new AbortController();
      setTimeout(() => c.abort(), ${timeout} * 1000);
      fetch('${url}', { signal: c.signal })
        .then(async r => { if (!r.ok) process.exit(1); console.log(await r.text()); })
        .catch(() => process.exit(1));
    "
  fi
}

is_pid_running() {
  local pid="$1"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

stop_pid_file() {
  local pid_file="$1"
  local label="$2"
  if [ -f "$pid_file" ]; then
    local pid
    pid="$(cat "$pid_file" 2>/dev/null || true)"
    if is_pid_running "$pid"; then
      kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 10); do
        if ! is_pid_running "$pid"; then
          break
        fi
        sleep 0.3
      done
      if is_pid_running "$pid"; then
        kill -9 "$pid" 2>/dev/null || true
      fi
      echo "[ai-todo] Stopped $label (PID $pid)"
    fi
    rm -f "$pid_file"
  fi
}

launch_bg() {
  local log_file="$1"
  shift
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$@" > "$log_file" 2>&1 </dev/null &
  else
    nohup "$@" > "$log_file" 2>&1 </dev/null &
  fi
}

start_services() {
  local foreground="${1:-false}"

  if ! command -v node >/dev/null 2>&1; then
    echo "[ai-todo] Error: node is not installed or not in PATH." >&2
    exit 1
  fi

  if [ ! -d "$SCRIPT_DIR/node_modules/express" ] || [ ! -d "$SCRIPT_DIR/node_modules/cors" ]; then
    echo "[ai-todo] Installing npm dependencies..."
    npm install --no-audit --no-fund
  fi

  # 1. Ensure Ollama API is active
  if command -v ollama >/dev/null 2>&1; then
    if http_ok "${OLLAMA_URL}/api/tags" 2; then
      echo "[1/3] Ollama API already active at ${OLLAMA_URL}"
    else
      echo "[1/3] Starting Ollama API (ollama serve)..."
      launch_bg "$OLLAMA_LOG" ollama serve
      echo $! > "$OLLAMA_PID_FILE"
      for _ in $(seq 1 20); do
        if http_ok "${OLLAMA_URL}/api/tags" 2; then
          break
        fi
        sleep 1
      done
      if http_ok "${OLLAMA_URL}/api/tags" 2; then
        echo "[1/3] Ollama API ready at ${OLLAMA_URL}"
      else
        echo "[1/3] Warning: Ollama did not respond in 20s (check $OLLAMA_LOG); continuing."
      fi
    fi
  else
    echo "[1/3] Warning: 'ollama' binary not found in PATH; AI endpoints will report offline."
  fi

  # 2. Ensure AI To-Do Express server is active
  if http_ok "${BASE_URL}/api/health" 2; then
    echo "[2/3] AI To-Do API server already active on port ${APP_PORT}"
  elif [ "$foreground" = "true" ]; then
    echo "[2/3] Starting AI To-Do API server in foreground on ${APP_HOST}:${APP_PORT}..."
    exec node "$SCRIPT_DIR/server.js"
  else
    echo "[2/3] Starting AI To-Do API server on ${APP_HOST}:${APP_PORT}..."
    launch_bg "$SERVER_LOG" node "$SCRIPT_DIR/server.js"
    echo $! > "$SERVER_PID_FILE"
    for _ in $(seq 1 20); do
      if http_ok "${BASE_URL}/api/health" 2; then
        break
      fi
      sleep 0.5
    done
    if ! http_ok "${BASE_URL}/api/health" 2; then
      echo "[2/3] Error: AI To-Do server failed to start. Check $SERVER_LOG:" >&2
      tail -n 20 "$SERVER_LOG" >&2 || true
      exit 1
    fi
    echo "[2/3] AI To-Do API server started (PID $(cat "$SERVER_PID_FILE"))"
  fi

  # 3. Verify all endpoints needed by the Android app
  echo "[3/3] Verifying API endpoints..."
  local health_json
  health_json="$(http_get "${BASE_URL}/api/health" 4)"
  http_ok "${BASE_URL}/api/tasks" 3
  http_ok "${BASE_URL}/" 3

  node -e '
    const h = JSON.parse(process.argv[1]);
    const o = h.ollama || {};
    console.log("  • Server:       http://localhost:" + h.port + " (ok=" + h.ok + ")");
    console.log("  • Ollama:       " + h.ollamaUrl + " (reachable=" + o.reachable + ")");
    console.log("  • AI Model:     " + o.modelConfigured + " (available=" + o.modelAvailable + ")");
  ' "$health_json"

  echo "  • Active APIs:  /api/health, /api/tasks, /api/tasks/import, /api/ai/parse, /api/ai/breakdown, /api/ai/plan"
  echo "  • Logs:         $SERVER_LOG | $OLLAMA_LOG"
  echo ""
  if [ "${2:-}" != "--no-launch" ]; then
    launch_android_app
  else
    echo "Ready! Open the AI To-Do Android app (server URL: http://localhost:${APP_PORT})."
  fi
}

launch_android_app() {
  if command -v am >/dev/null 2>&1; then
    echo "[4/4] Launching AI To-Do Android app (com.local.aitodo)..."
    if am start --user 0 -n com.local.aitodo/.MainActivity >/dev/null 2>&1; then
      echo "  • App launched! (server URL: http://localhost:${APP_PORT})"
    else
      echo "  • Could not auto-launch com.local.aitodo (is it installed?). Open AI To-Do manually."
    fi
  else
    echo "Ready! Open the AI To-Do Android app (server URL: http://localhost:${APP_PORT})."
  fi
}

stop_services() {
  local stop_all="${1:-}"
  stop_pid_file "$SERVER_PID_FILE" "AI To-Do server"
  # Also stop any stray server.js started without pidfile (e.g. start.sh)
  local stray_pids
  stray_pids="$(pgrep -f "node ${SCRIPT_DIR}/server\.js" 2>/dev/null || true)"
  if [ -n "$stray_pids" ]; then
    echo "$stray_pids" | xargs -r kill 2>/dev/null || true
    echo "[ai-todo] Stopped running server.js ($stray_pids)"
  fi

  if [ "$stop_all" = "--all" ]; then
    stop_pid_file "$OLLAMA_PID_FILE" "Ollama"
    local ollama_pids
    ollama_pids="$(pgrep -x ollama 2>/dev/null || true)"
    if [ -n "$ollama_pids" ]; then
      echo "$ollama_pids" | xargs -r kill 2>/dev/null || true
      echo "[ai-todo] Stopped Ollama ($ollama_pids)"
    fi
  else
    stop_pid_file "$OLLAMA_PID_FILE" "Ollama (managed)"
  fi
}

show_status() {
  echo "=== AI To-Do App Status ==="
  if http_ok "${BASE_URL}/api/health" 3; then
    local health_json
    health_json="$(http_get "${BASE_URL}/api/health" 3)"
    node -e '
      const h = JSON.parse(process.argv[1]);
      const o = h.ollama || {};
      console.log("Server:   ONLINE  (http://localhost:" + h.port + ")");
      console.log("Ollama:   " + (o.reachable ? "ONLINE " : "OFFLINE") + " (" + h.ollamaUrl + ")");
      console.log("Model:    " + o.modelConfigured + " (" + (o.modelAvailable ? "available" : "NOT PULLED") + ")");
    ' "$health_json"
  else
    echo "Server:   OFFLINE (http://localhost:${APP_PORT})"
    if http_ok "${OLLAMA_URL}/api/tags" 2; then
      echo "Ollama:   ONLINE  (${OLLAMA_URL})"
    else
      echo "Ollama:   OFFLINE (${OLLAMA_URL})"
    fi
  fi
}

ACTION="${1:-start}"
case "$ACTION" in
  start)
    start_services false "${2:-}"
    ;;
  --no-launch)
    start_services false "--no-launch"
    ;;
  -f|--foreground|foreground)
    start_services true "--no-launch"
    ;;
  open|launch)
    launch_android_app
    ;;
  stop)
    stop_services "${2:-}"
    ;;
  restart)
    stop_services "${2:-}"
    sleep 0.5
    start_services false "${2:-}"
    ;;
  status)
    show_status
    ;;
  logs)
    tail -n 40 -f "$SERVER_LOG" "$OLLAMA_LOG"
    ;;
  *)
    echo "Usage: $(basename "$0") [start|--no-launch|-f|--foreground|open|stop|stop --all|restart|status|logs]"
    exit 1
    ;;
esac
