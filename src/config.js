const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
const LOCAL_CONFIG_PATH = path.join(ROOT_DIR, 'config.local.json');
const ENV_PATH = path.join(ROOT_DIR, '.env');

const DEFAULTS = {
  port: 3000,
  host: '0.0.0.0',
  aiProvider: 'auto',
  ollamaUrl: 'http://localhost:11434',
  model: 'llama3.2:1b',
  geminiModel: 'gemini-3.8-flash',
  aiTimeoutMs: 60000,
  ollamaTimeoutMs: 180000,
  healthTimeoutMs: 5000,
  tasksFile: './tasks.json',
  archiveFile: './archive.json'
};

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn(`[config] Failed to read .env: ${err.message}`);
  }
}

function readJsonOptional(filePath, label) {
  if (!fs.existsSync(filePath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    console.warn(`[config] Failed to parse ${label}: ${err.message}`);
    return {};
  }
}

function normalizeProvider(value) {
  if (typeof value !== 'string') return 'auto';
  const v = value.trim().toLowerCase();
  return v === 'gemini' || v === 'ollama' ? v : 'auto';
}

function loadConfig() {
  loadDotEnv(ENV_PATH);

  const fileConfig = readJsonOptional(CONFIG_PATH, 'config.json');
  const localConfig = readJsonOptional(LOCAL_CONFIG_PATH, 'config.local.json');
  const merged = { ...DEFAULTS, ...fileConfig, ...localConfig };

  if (process.env.PORT) {
    const parsedPort = Number(process.env.PORT);
    if (Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535) {
      merged.port = parsedPort;
    }
  }
  if (process.env.HOST) merged.host = process.env.HOST;
  if (process.env.AI_PROVIDER) merged.aiProvider = process.env.AI_PROVIDER;
  if (process.env.OLLAMA_URL) merged.ollamaUrl = process.env.OLLAMA_URL;
  if (process.env.OLLAMA_MODEL) merged.model = process.env.OLLAMA_MODEL;
  if (process.env.GEMINI_MODEL) merged.geminiModel = process.env.GEMINI_MODEL;
  if (process.env.AI_TIMEOUT_MS) {
    const ms = Number(process.env.AI_TIMEOUT_MS);
    if (Number.isFinite(ms) && ms >= 1000) merged.aiTimeoutMs = ms;
  }
  if (process.env.OLLAMA_TIMEOUT_MS) {
    const ms = Number(process.env.OLLAMA_TIMEOUT_MS);
    if (Number.isFinite(ms) && ms >= 1000) merged.ollamaTimeoutMs = ms;
  }

  // Never keep secrets in tracked config.json; read from env or untracked config.local.json
  const envGeminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  merged.geminiApiKey = String(envGeminiKey || localConfig.geminiApiKey || '').trim();

  // Enforce non-privileged port >= 1024 per Termux/proot constraint
  if (!Number.isInteger(merged.port) || merged.port < 1024 || merged.port > 65535) {
    console.warn(`[config] Invalid or privileged port (${merged.port}); falling back to 3000.`);
    merged.port = 3000;
  }

  merged.aiProvider = normalizeProvider(merged.aiProvider);
  merged.ollamaUrl = String(merged.ollamaUrl).replace(/\/+$/, '');
  merged.tasksPath = path.resolve(ROOT_DIR, merged.tasksFile);
  merged.archivePath = path.resolve(ROOT_DIR, merged.archiveFile);

  return merged;
}

module.exports = { loadConfig, normalizeProvider, ROOT_DIR };
