#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Read port, ollamaUrl, and model from config.json using Node (falls back to defaults)
read_config() {
  node -e '
    const fs = require("fs");
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync("config.json", "utf8")); } catch {}
    const port = process.env.PORT || cfg.port || 3000;
    const ollamaUrl = (process.env.OLLAMA_URL || cfg.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
    const model = process.env.OLLAMA_MODEL || cfg.model || "llama3.2:1b";
    console.log([port, ollamaUrl, model].join("|"));
  '
}

IFS='|' read -r APP_PORT OLLAMA_URL OLLAMA_MODEL <<< "$(read_config)"

STARTED_OLLAMA=0
OLLAMA_PID=""
APP_PID=""

cleanup() {
  if [ -n "$APP_PID" ]; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  if [ "$STARTED_OLLAMA" -eq 1 ] && [ -n "$OLLAMA_PID" ]; then
    echo ""
    echo "[start.sh] Stopping Ollama (PID $OLLAMA_PID)..."
    kill "$OLLAMA_PID" 2>/dev/null || true
    wait "$OLLAMA_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

is_ollama_up() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "${OLLAMA_URL}/api/tags" >/dev/null 2>&1
  else
    node -e "fetch('${OLLAMA_URL}/api/tags').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  fi
}

if ! command -v node >/dev/null 2>&1; then
  echo "[start.sh] Error: node is not installed or not in PATH."
  exit 1
fi

if [ ! -d "$SCRIPT_DIR/node_modules/express" ] || [ ! -d "$SCRIPT_DIR/node_modules/cors" ]; then
  echo "[start.sh] Installing npm dependencies..."
  npm install --no-audit --no-fund
fi

if command -v ollama >/dev/null 2>&1; then
  if is_ollama_up; then
    echo "[start.sh] Ollama is already running at ${OLLAMA_URL}."
  else
    echo "[start.sh] Starting ollama serve..."
    nohup ollama serve > "$SCRIPT_DIR/ollama.log" 2>&1 &
    OLLAMA_PID=$!
    STARTED_OLLAMA=1

    echo -n "[start.sh] Waiting for Ollama at ${OLLAMA_URL}"
    for _ in $(seq 1 15); do
      if is_ollama_up; then
        echo " ready!"
        break
      fi
      echo -n "."
      sleep 1
    done
    echo ""
    if ! is_ollama_up; then
      echo "[start.sh] Warning: Ollama is still starting or unreachable (check ollama.log). App will start anyway."
    fi
  fi
else
  echo "[start.sh] Warning: 'ollama' binary not found in PATH. AI features will show offline status."
fi

echo "[start.sh] Starting AI To-Do server on http://localhost:${APP_PORT} (model: ${OLLAMA_MODEL})..."
node "$SCRIPT_DIR/server.js" &
APP_PID=$!
wait "$APP_PID"
