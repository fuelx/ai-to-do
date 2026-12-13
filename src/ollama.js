class OllamaError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'OllamaError';
    this.code = code;
    this.status = status;
  }
}

function extractJsonFromText(text) {
  if (typeof text !== 'string') {
    throw new OllamaError('INVALID_JSON', 'Model returned an empty response.', 502);
  }

  const trimmed = text.trim();
  if (!trimmed) {
    throw new OllamaError('INVALID_JSON', 'Model returned an empty response.', 502);
  }

  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Try extracting the outermost JSON object or array
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch {
        // fall through
      }
    }
    throw new OllamaError(
      'INVALID_JSON',
      'Model did not return valid JSON. Please try again.',
      502
    );
  }
}

class OllamaClient {
  constructor(config) {
    this.baseUrl = config.ollamaUrl;
    this.model = config.model;
    this.aiTimeoutMs = config.ollamaTimeoutMs || config.aiTimeoutMs || 180000;
    this.healthTimeoutMs = config.healthTimeoutMs || 5000;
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
          `Ollama timed out after ${Math.round(timeoutMs / 1000)}s. The device may be busy loading the model.`,
          504
        );
      }
      throw new OllamaError(
        'OFFLINE',
        `Cannot reach Ollama at ${this.baseUrl}. Make sure "ollama serve" is running.`,
        503
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async checkHealth() {
    const startedAt = Date.now();
    try {
      const res = await this.fetchWithTimeout(
        `${this.baseUrl}/api/tags`,
        { method: 'GET' },
        this.healthTimeoutMs
      );

      if (!res.ok) {
        return {
          reachable: false,
          modelConfigured: this.model,
          modelAvailable: false,
          models: [],
          latencyMs: Date.now() - startedAt,
          error: `Ollama responded with HTTP ${res.status}`
        };
      }

      const data = await res.json();
      const models = Array.isArray(data.models)
        ? data.models.map((m) => m.name).filter(Boolean)
        : [];
      const modelAvailable = models.some(
        (name) => name === this.model || name.startsWith(`${this.model}:`)
      );

      return {
        reachable: true,
        modelConfigured: this.model,
        modelAvailable,
        models,
        latencyMs: Date.now() - startedAt,
        error: modelAvailable
          ? null
          : `Model "${this.model}" is not pulled yet. Run: ollama pull ${this.model}`
      };
    } catch (err) {
      return {
        reachable: false,
        modelConfigured: this.model,
        modelAvailable: false,
        models: [],
        latencyMs: Date.now() - startedAt,
        error: err.message
      };
    }
  }

  async generateStrictJson({ system, prompt, schema }) {
    const payload = {
      model: this.model,
      stream: false,
      format: schema || 'json',
      options: {
        temperature: 0.1,
        num_predict: 350
      },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt }
      ]
    };

    const res = await this.fetchWithTimeout(
      `${this.baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      this.aiTimeoutMs
    );

    if (!res.ok) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = errJson.error || '';
      } catch {
        detail = await res.text().catch(() => '');
      }

      if (res.status === 404 || /not found/i.test(detail)) {
        throw new OllamaError(
          'MODEL_NOT_FOUND',
          `Model "${this.model}" not found in Ollama. Run: ollama pull ${this.model}`,
          503
        );
      }

      throw new OllamaError(
        'OLLAMA_ERROR',
        `Ollama error (${res.status}): ${detail || 'Unexpected response'}`,
        502
      );
    }

    const data = await res.json();
    const content = data?.message?.content ?? data?.response ?? '';
    return extractJsonFromText(content);
  }
}

module.exports = { OllamaClient, OllamaError, extractJsonFromText };
