const { OllamaError, extractJsonFromText } = require('./ollama');

function normalizeModelName(model) {
  return String(model || '')
    .trim()
    .replace(/^models\//i, '');
}

function pickRecommendedModel(models, preferred) {
  const cleanPref = normalizeModelName(preferred);
  if (cleanPref && models.includes(cleanPref)) return cleanPref;

  const preferredOrder = [
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-2.5-pro',
    'gemini-1.5-pro'
  ];
  for (const candidate of preferredOrder) {
    if (models.includes(candidate)) return candidate;
  }

  const flashLike = models.find((m) => /flash|hydrogen|lite/i.test(m) && !/embedding|tts|image|audio/i.test(m));
  if (flashLike) return flashLike;

  const geminiLike = models.find((m) => /^gemini/i.test(m) && !/embedding|tts|image|audio/i.test(m));
  return geminiLike || models[0] || cleanPref || 'gemini-3.8-flash';
}

class GeminiClient {
  constructor(config) {
    this.apiKey = config.geminiApiKey || '';
    this.model = normalizeModelName(config.geminiModel || 'gemini-3.8-flash');
    this.aiTimeoutMs = config.aiTimeoutMs || 60000;
    this.healthTimeoutMs = config.healthTimeoutMs || 5000;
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
    const rawModel = modelOverride && String(modelOverride).trim()
      ? String(modelOverride).trim()
      : this.model;
    return { key, model: normalizeModelName(rawModel) || 'gemini-3.8-flash' };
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

  async listModels(apiKeyOverride) {
    const { key } = this.resolveEffective(apiKeyOverride);
    if (!key) {
      throw new OllamaError(
        'MISSING_KEY',
        'Gemini API key is not configured.',
        503
      );
    }

    const res = await this.fetchWithTimeout(
      `${this.baseUrl}/models?pageSize=100`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': key }
      },
      this.healthTimeoutMs
    );

    if (!res.ok) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || '';
      } catch {
        detail = '';
      }

      if (res.status === 400 || res.status === 401 || res.status === 403 || /api key/i.test(detail)) {
        throw new OllamaError(
          'INVALID_KEY',
          detail || 'Gemini API key was rejected. Check your key in AI Setup.',
          401
        );
      }

      throw new OllamaError(
        'GEMINI_ERROR',
        `Gemini models endpoint returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`,
        res.status >= 400 && res.status < 600 ? res.status : 502
      );
    }

    const data = await res.json();
    const rawList = Array.isArray(data.models) ? data.models : [];
    const models = rawList
      .filter((m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => normalizeModelName(m.name))
      .filter(Boolean);

    return Array.from(new Set(models));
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
        availableModels: [],
        recommendedModel: model,
        latencyMs: 0,
        error: 'Gemini API key is not set. Open AI Setup in the app to pass your key.'
      };
    }

    try {
      const availableModels = await this.listModels(key);
      const exactMatch = availableModels.includes(model);
      const recommendedModel = pickRecommendedModel(availableModels, model);
      const hasAnyModel = availableModels.length > 0;

      return {
        configured: true,
        keyHint: this.getKeyHint(key),
        reachable: true,
        modelConfigured: exactMatch ? model : recommendedModel,
        requestedModel: model,
        requestedModelAvailable: exactMatch,
        modelAvailable: hasAnyModel,
        availableModels,
        recommendedModel,
        latencyMs: Date.now() - startedAt,
        error: hasAnyModel
          ? null
          : 'API key is valid, but no generateContent models were returned for this account.'
      };
    } catch (err) {
      return {
        configured: true,
        keyHint: this.getKeyHint(key),
        reachable: err.code === 'INVALID_KEY',
        modelConfigured: model,
        modelAvailable: false,
        availableModels: [],
        recommendedModel: model,
        latencyMs: Date.now() - startedAt,
        error: err.message
      };
    }
  }

  async postGenerateContent({ key, model, system, prompt }) {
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
        maxOutputTokens: 700,
        responseMimeType: 'application/json'
      }
    };

    return this.fetchWithTimeout(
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

    let usedModel = model;
    let res = await this.postGenerateContent({ key, model: usedModel, system, prompt });

    // If requested model returns 404, auto-discover live models for this key and retry once
    if (res.status === 404) {
      try {
        const availableModels = await this.listModels(key);
        const fallbackModel = pickRecommendedModel(availableModels, '');
        if (fallbackModel && fallbackModel !== usedModel && availableModels.includes(fallbackModel)) {
          usedModel = fallbackModel;
          res = await this.postGenerateContent({ key, model: usedModel, system, prompt });
        }
      } catch {
        // Fall through to normal error handling below
      }
    }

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
          detail || 'Gemini rejected the API key. Check your key in AI Setup.',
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
          `Gemini model "${usedModel}" was not found. Open AI Setup to load available models for your key.`,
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
    return {
      data: extractJsonFromText(text),
      model: usedModel
    };
  }
}

module.exports = { GeminiClient, normalizeModelName, pickRecommendedModel };
