const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');

const DEFAULTS = {
  port: 3000,
  host: '0.0.0.0',
  ollamaUrl: 'http://localhost:11434',
  model: 'llama3.2:1b',
  aiTimeoutMs: 45000,
  healthTimeoutMs: 3000,
  tasksFile: './tasks.json'
};

function loadConfig() {
  let fileConfig = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
      fileConfig = JSON.parse(raw);
    } catch (err) {
      console.warn(`[config] Failed to parse config.json, using defaults: ${err.message}`);
    }
  }

  const merged = { ...DEFAULTS, ...fileConfig };

  if (process.env.PORT) {
    const parsedPort = Number(process.env.PORT);
    if (Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535) {
      merged.port = parsedPort;
    }
  }
  if (process.env.HOST) merged.host = process.env.HOST;
  if (process.env.OLLAMA_URL) merged.ollamaUrl = process.env.OLLAMA_URL;
  if (process.env.OLLAMA_MODEL) merged.model = process.env.OLLAMA_MODEL;
  if (process.env.AI_TIMEOUT_MS) {
    const ms = Number(process.env.AI_TIMEOUT_MS);
    if (Number.isFinite(ms) && ms >= 1000) merged.aiTimeoutMs = ms;
  }

  // Enforce non-privileged port >= 1024 per Termux/proot constraint
  if (!Number.isInteger(merged.port) || merged.port < 1024 || merged.port > 65535) {
    console.warn(`[config] Invalid or privileged port (${merged.port}); falling back to 3000.`);
    merged.port = 3000;
  }

  merged.ollamaUrl = String(merged.ollamaUrl).replace(/\/+$/, '');
  merged.tasksPath = path.resolve(ROOT_DIR, merged.tasksFile);

  return merged;
}

module.exports = { loadConfig, ROOT_DIR };
