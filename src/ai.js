const { normalizeProvider } = require('./config');

class AiRouter {
  constructor({ config, ollamaClient, geminiClient }) {
    this.defaultProvider = normalizeProvider(config.aiProvider);
    this.ollama = ollamaClient;
    this.gemini = geminiClient;
  }

  resolveProvider(requestedProvider, geminiKeyOverride) {
    const mode = requestedProvider ? normalizeProvider(requestedProvider) : this.defaultProvider;
    if (mode === 'gemini') return 'gemini';
    if (mode === 'ollama') return 'ollama';
    return this.gemini.isConfigured(geminiKeyOverride) ? 'gemini' : 'ollama';
  }

  async checkHealth(requestedProvider, { geminiKeyOverride, geminiModelOverride } = {}) {
    const [geminiStatus, ollamaStatus] = await Promise.all([
      this.gemini.checkHealth({
        apiKeyOverride: geminiKeyOverride,
        modelOverride: geminiModelOverride
      }),
      this.ollama.checkHealth()
    ]);

    const activeProvider = this.resolveProvider(requestedProvider, geminiKeyOverride);
    return {
      activeProvider,
      defaultProvider: this.defaultProvider,
      gemini: geminiStatus,
      ollama: ollamaStatus
    };
  }

  async generateStrictJson({
    system,
    prompt,
    schema,
    provider,
    geminiKeyOverride,
    geminiModelOverride
  }) {
    const selected = this.resolveProvider(provider, geminiKeyOverride);
    if (selected === 'gemini') {
      const effectiveModel = geminiModelOverride && String(geminiModelOverride).trim()
        ? String(geminiModelOverride).trim()
        : this.gemini.model;
      const result = await this.gemini.generateStrictJson({
        system,
        prompt,
        apiKeyOverride: geminiKeyOverride,
        modelOverride: effectiveModel
      });
      return { data: result.data, provider: 'gemini', model: result.model || effectiveModel };
    }
    const data = await this.ollama.generateStrictJson({ system, prompt, schema });
    return { data, provider: 'ollama', model: this.ollama.model };
  }
}

module.exports = { AiRouter };
