const { OllamaError, extractJsonFromText } = require('./ollama');

class GeminiClient {
  constructor(config) {
    this.apiKey = config.geminiApiKey || '';
    this.model = config.geminiModel || 'gemini-2.5-flash';
    this.aiTimeoutMs = config.aiTimeoutMs || 45000;
    this.healthTimeoutMs = config.healthTimeoutMs || 3000;
    this.baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiKey.trim());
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

  async checkHealth() {
    const startedAt = Date.now();
    if (!this.isConfigured()) {
      return {
        configured: false,
        reachable: false,
        modelConfigured: this.model,
        modelAvailable: false,
        latencyMs: 0,
        error: 'GEMINI_API_KEY is not set in .env or environment.'
      };
    }

    try {
      const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}`;
      const res = await this.fetchWithTimeout(
        url,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': this.apiKey }
        },
        this.healthTimeoutMs
      );

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return {
          configured: true,
          reachable: true,
          modelConfigured: this.model,
          modelAvailable: false,
          latencyMs: Date.now() - startedAt,
          error: 'Gemini API key was rejected. Check GEMINI_API_KEY in .env.'
        };
      }

      if (!res.ok) {
        return {
          configured: true,
          reachable: false,
          modelConfigured: this.model,
          modelAvailable: false,
          latencyMs: Date.now() - startedAt,
          error: `Gemini responded with HTTP ${res.status}`
        };
      }

      return {
        configured: true,
        reachable: true,
        modelConfigured: this.model,
        modelAvailable: true,
        latencyMs: Date.now() - startedAt,
        error: null
      };
    } catch (err) {
      return {
        configured: true,
        reachable: false,
        modelConfigured: this.model,
        modelAvailable: false,
        latencyMs: Date.now() - startedAt,
        error: err.message
      };
    }
  }

  async generateStrictJson({ system, prompt }) {
    if (!this.isConfigured()) {
      throw new OllamaError(
        'MISSING_KEY',
        'Gemini API key is not configured. Add GEMINI_API_KEY to .env (untracked).',
        503
      );
    }

    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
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
          'x-goog-api-key': this.apiKey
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
