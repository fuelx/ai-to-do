const { OllamaError, extractJsonFromText } = require('./ollama');

class GeminiClient {
  constructor(config) {
    this.apiKey = config.geminiApiKey || '';
    this.model = config.geminiModel || 'gemini-2.5-flash';
    this.aiTimeoutMs = config.aiTimeoutMs || 45000;
    this.healthTimeoutMs = config.healthTimeoutMs || 3000;
    this.baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
  }

  isConfigured(overrideKey) {
    const key = overrideKey !== undefined && String(overrideKey).trim()
      ? String(overrideKey).trim()
      : this.apiKey;
    return Boolean(key && key.trim());
  }

  resolveEffective(apiKeyOverride, modelOverride) {
    const key = apiKeyOverride && String(apiKeyOverride).trim()
      ? String(apiKeyOverride).trim()
      : String(this.apiKey || '').trim();
    const model = modelOverride && String(modelOverride).trim()
      ? String(modelOverride).trim()
      : this.model;
    return { key, model };
  }

  getKeyHint(key) {
    const k = String(key || '').trim();
    if (!k) return null;
    if (k.length <= 8) return '****';
    return `${k.slice(0, 4)}...${k.slice(-4)}`;
  }

  async fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new OllamaError(
          'TIMEOUT',
          `Gemini timed out after ${Math.round(timeoutMs / 1000)}s.`,
          504
        );
      }
      throw new OllamaError(
        'OFFLINE',
        'Cannot reach Gemini API. Check internet connectivity.',
        503
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async checkHealth({ apiKeyOverride, modelOverride } = {}) {
    const startedAt = Date.now();
    const { key, model } = this.resolveEffective(apiKeyOverride, modelOverride);

    if (!key) {
      return {
        configured: false,
        keyHint: null,
        reachable: false,
        modelConfigured: model,
        modelAvailable: false,
        latencyMs: 0,
        error: 'Gemini API key is not set. Open AI Setup in the app to pass your key.'
      };
    }

    try {
      const url = `${this.baseUrl}/models/${encodeURIComponent(model)}`;
      const res = await this.fetchWithTimeout(
        url,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': key }
        },
        this.healthTimeoutMs
      );

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return {
          configured: true,
          keyHint: this.getKeyHint(key),
          reachable: true,
          modelConfigured: model,
          modelAvailable: false,
          latencyMs: Date.now() - startedAt,
          error: 'Gemini API key was rejected. Check your key in AI Setup.'
        };
      }

      if (!res.ok) {
        return {
          configured: true,
          keyHint: this.getKeyHint(key),
          reachable: false,
          modelConfigured: model,
          modelAvailable: false,
          latencyMs: Date.now() - startedAt,
          error: `Gemini responded with HTTP ${res.status}`
        };
      }

      return {
        configured: true,
        keyHint: this.getKeyHint(key),
        reachable: true,
        modelConfigured: model,
        modelAvailable: true,
        latencyMs: Date.now() - startedAt,
        error: null
      };
    } catch (err) {
      return {
        configured: true,
        keyHint: this.getKeyHint(key),
        reachable: false,
        modelConfigured: model,
        modelAvailable: false,
        latencyMs: Date.now() - startedAt,
        error: err.message
      };
    }
  }

  async generateStrictJson({ system, prompt, apiKeyOverride, modelOverride }) {
    const { key, model } = this.resolveEffective(apiKeyOverride, modelOverride);
    if (!key) {
      throw new OllamaError(
        'MISSING_KEY',
        'Gemini API key is not configured. Open AI Setup in the app to enter your key.',
        503
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const payload = {
      systemInstruction: {
        parts: [{ text: system }]
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 600,
        responseMimeType: 'application/json'
      }
    };

    const res = await this.fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify(payload)
      },
      this.aiTimeoutMs
    );

    if (!res.ok) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || '';
      } catch {
        detail = await res.text().catch(() => '');
      }

      if (res.status === 401 || res.status === 403 || /api key/i.test(detail)) {
        throw new OllamaError(
          'INVALID_KEY',
          'Gemini rejected the API key. Check GEMINI_API_KEY in .env.',
          401
        );
      }
      if (res.status === 429) {
        throw new OllamaError(
          'RATE_LIMIT',
          'Gemini rate limit reached. Try again shortly or switch to Ollama.',
          429
        );
      }
      if (res.status === 404) {
        throw new OllamaError(
          'MODEL_NOT_FOUND',
          `Gemini model "${this.model}" was not found.`,
          503
        );
      }

      throw new OllamaError(
        'GEMINI_ERROR',
        `Gemini error (${res.status}): ${detail || 'Unexpected response'}`,
        502
      );
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p) => p?.text || '').join('')
      : '';
    return extractJsonFromText(text);
  }
}

module.exports = { GeminiClient };
